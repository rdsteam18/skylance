import { BoxGeometry, SphereGeometry, MeshBasicMaterial, Mesh, Vector3, InstancedMesh, Matrix4 } from 'three'
import { disposeObject } from './ResourceTracker.js'
import { PerspectiveCamera, Scene, PCFShadowMap, SRGBColorSpace, MathUtils, UnsignedByteType } from 'three'
import { WebGPURenderer } from 'three/webgpu'
import { ResourceTracker } from './ResourceTracker.js'

export const STEP = 1 / 60
export const MAX_DELTA = 0.05

// RAF timestamps are in milliseconds. Physics and rendering use seconds.
export function createFixedLoop({ step, render }) {
  let last = null
  let remainder = 0
  let frameId = null
  let running = false

  function reset() {
    last = null
    remainder = 0
  }

  function frame(now) {
    if (!Number.isFinite(now)) return
    const delta = last === null ? 0 : Math.min(Math.max((now - last) / 1000, 0), MAX_DELTA)
    last = now
    remainder += delta
    while (remainder + 1e-12 >= STEP) {
      remainder = Math.max(0, remainder - STEP)
      step(STEP)
    }
    render(remainder / STEP, delta, now)
  }

  function tick(now) {
    if (!running) return
    try {
      frame(now)
    } catch (error) {
      stop()
      throw error
    }
    if (running) frameId = requestAnimationFrame(tick)
  }

  function start() {
    if (running) return
    reset()
    running = true
    document.addEventListener('visibilitychange', reset)
    frameId = requestAnimationFrame(tick)
  }

  function stop() {
    if (running) {
      running = false
      cancelAnimationFrame(frameId)
      document.removeEventListener('visibilitychange', reset)
    }
    reset()
  }

  return { frame, start, stop, reset }
}





export const DESTINATIONS = Object.freeze(['Outpost', 'Stables', 'Highway', 'Train', 'Boss Arena'])

// Sources are actual collision meshes, THREE.Box3 or THREE.Sphere instances.
// The provider can change as chunks load or destructibles break apart.
export function createCollisionOverlay(scene, getColliders) {
  const material = new MeshBasicMaterial({
    color: 0x55ffcd, wireframe: true, depthTest: false, depthWrite: false,
    transparent: true, opacity: 0.75, toneMapped: false,
  })
  const cube = new BoxGeometry()
  const ball = new SphereGeometry(1, 12, 8)
  const meshes = new Map()
  const center = new Vector3()
  const size = new Vector3()
  const transform = new Matrix4()
  const boxes = new InstancedMesh(cube,material,256)
  boxes.name='Collision boxes'
  boxes.frustumCulled=false
  boxes.renderOrder=10000
  boxes.raycast=()=>{}
  boxes.visible=false
  scene.add(boxes)
  let enabled = false

  function clear() {
    boxes.visible=false
    for (const mesh of meshes.values()) mesh.removeFromParent()
    meshes.clear()
  }

  function sync() {
    if (!enabled) return
    const active = getColliders()
    for (const [source, mesh] of meshes) {
      if (!active.has(source)) {
        mesh.removeFromParent()
        meshes.delete(source)
      }
    }
    let count=0
    for (const source of active) {
      if (source.isBox3 && count<boxes.instanceMatrix.count) {
        source.getCenter(center)
        source.getSize(size)
        transform.makeScale(size.x,size.y,size.z).setPosition(center)
        boxes.setMatrixAt(count++,transform)
        continue
      }
      const geometry = source.isBox3 ? cube : source.isSphere ? ball : source.geometry
      if (!geometry) continue
      let overlay = meshes.get(source)
      if (!overlay) {
        overlay = new Mesh(geometry, material)
        overlay.name = 'Collision wireframe'
        overlay.matrixAutoUpdate = false
        overlay.renderOrder = 10000
        overlay.raycast = () => {}
        meshes.set(source, overlay)
        scene.add(overlay)
      }
      overlay.geometry = geometry
      if (source.isBox3 || source.isSphere) {
        if (source.isBox3) {
          source.getCenter(center)
          source.getSize(size)
        } else {
          center.copy(source.center)
          size.setScalar(source.radius)
        }
        overlay.matrix.makeScale(size.x, size.y, size.z).setPosition(center)
      } else {
        source.updateWorldMatrix(true, false)
        overlay.matrix.copy(source.matrixWorld)
      }
      overlay.matrixWorldNeedsUpdate = true
    }
    boxes.count=count
    boxes.visible=count>0
    boxes.instanceMatrix.needsUpdate=true
  }
  return {
    sync,
    setEnabled(value) { enabled = value; if (!value) clear() },
    dispose() {
      enabled = false
      clear()
      // Source mesh geometry belongs to the game.
      disposeObject([boxes, ball, material])
    },
  }
}

export function createDebugDrawer({ teleport, setWireframes, parent = document.body }) {
  const host = document.createElement('aside')
  host.setAttribute('aria-label', 'Developer tools')
  host.hidden = true
  host.dataset.gameDebug = ''
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = `
    <style>
      :host { position: fixed; top: max(14px, env(safe-area-inset-top)); right: 14px;
        z-index: 2147483600; pointer-events: auto; width: min(290px, calc(100vw - 28px));
        font: 14px/1.45 system-ui,sans-serif; color: #f1f5f9; }
      :host([hidden]) { display: none !important; }
      section { border-radius: 14px; border: 1px solid #ffffff30; background: #101926f5;
        padding: 16px; max-height: calc(100dvh - 72px); overflow: auto; }
      header { display: flex; justify-content: space-between; align-items: center; }
      button { background: #263546; color: inherit; border: 1px solid #526478;
        padding: 9px; border-radius: 7px; font: inherit; cursor: pointer; }
      button:hover,button:focus-visible { background: #395169; }
      header button { padding: 3px 9px; }
      output { display: block; color: #8afad3; font: 14px monospace; margin: 14px 0; }
      nav { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin: 7px 0 14px; }
      nav button:last-child { grid-column: 1/-1; }
      small { color: #ffc76a; display: block; }
      input { accent-color: #8afad3; vertical-align: middle; }
    </style>
    <section>
      <header><strong>Developer tools</strong><button aria-label="Close">×</button></header>
      <output>Measuring FPS and draw calls…</output>
      Quick teleport
      <nav></nav>
      <label><input type="checkbox"> Collision wireframes</label>
      <small role="status"></small>
    </section>`
  const status = root.querySelector('small')
  const stats = root.querySelector('output')
  const toggle = root.querySelector('input')
  for (const name of DESTINATIONS) {
    const button = document.createElement('button')
    button.textContent = name
    button.onclick = () => {
      try {
        teleport(name)
        status.textContent = 'Moved to ' + name
      } catch (error) {
        status.textContent = error.message
      }
    }
    root.querySelector('nav').append(button)
  }
  toggle.onchange = () => setWireframes(toggle.checked)
  root.querySelector('header button').onclick = () => { host.hidden = true }
  for (const type of ['pointerdown', 'mousedown', 'click', 'wheel', 'touchstart', 'touchmove']) {
    host.addEventListener(type, event => event.stopPropagation())
  }
  function keydown(event) {
    const target = event.composedPath()[0]
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey ||
        target.isContentEditable || target.matches?.('textarea, select, input:not([type=checkbox])')) return
    if (['Backquote', 'BracketLeft'].includes(event.code) || ['~', '`', '['].includes(event.key)) {
      host.hidden = !host.hidden
    } else if (!host.hidden && event.key === 'Escape') {
      host.hidden = true
    } else return
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  let last = null
  let frames = 0
  let peak = 0
  window.addEventListener('keydown', keydown, true)
  parent.append(host)
  return {
    show(open = true) { host.hidden = !open },
    sample(now, calls) {
      peak = Math.max(calls,peak)
      if (last === null || now - last > 1500) {
        last = now
        frames = 0
        return
      }
      frames++
      if (now - last < 400) return
      const fps = Math.round(frames * 1000 / (now - last))
      if (!host.hidden) stats.textContent = fps + ' FPS · ' + calls + ' draw calls · peak ' + peak
      last = now
      frames = 0
    },
    dispose() {
      window.removeEventListener('keydown', keydown, true)
      if (toggle.checked) setWireframes(false)
      host.remove()
    },
  }
}

export class Engine {
  #events = new AbortController()
  #off = []
  #disposed = false
  #lastSample = null
  #frames = 0
  #fast = 0

  constructor(canvas, state) {
    this.canvas = canvas
    this.state = state
    this.bus = state.bus
    this.scene = new Scene()
    this.camera = new PerspectiveCamera(56, 1, 0.08, 500)
    this.resources = new ResourceTracker()
    this.resources.track(this.scene)
    this.colliders = new Set()
    const limited = (navigator.hardwareConcurrency || 8) <= 4 ||
      (navigator.deviceMemory || 8) <= 4 || matchMedia('(pointer:coarse)').matches
    this.tier = limited ? 'Mobile' : 'Ultra'
    this.maxDPR = Math.min(devicePixelRatio || 1, limited ? 1.25 : 2)
    this.scale = 1
    const renderer = this.renderer = new WebGPURenderer({
      canvas, alpha: false, antialias: !limited,
      colorBufferType: UnsignedByteType, forceWebGL: !navigator.gpu ||
        new URLSearchParams(location.search).get('backend') === 'webgl',
    })
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = PCFShadowMap
    renderer.outputColorSpace = SRGBColorSpace
    renderer.info.autoReset = false

    this.overlay = createCollisionOverlay(this.scene, () => this.colliders)
    this.drawer = createDebugDrawer({
      teleport: name => {
        const request = { name, position: null }
        this.bus.emit('teleport:resolve', request)
        if (!request.position) throw new Error('No destination registered for ' + name)
        state.relocate(request.position)
      },
      setWireframes: this.overlay.setEnabled,
    })
    this.#off.push(
      this.bus.on('debug:open', () => this.drawer.show()),
      this.bus.on('resource:expire', object => this.resources.expire(object)),
      this.bus.on('change', ({ action }) => {
        if (action === 'teleport') this.loop.reset()
      }),
    )

    const frame = {alpha:0,delta:0,now:0,handled:false}
    this.loop = createFixedLoop({
      step: dt => {
        this.bus.emit('controls:step', dt)
        this.bus.emit('simulation:step', dt)
      },
      render: (alpha, delta, now) => {
        frame.alpha=alpha
        frame.delta=delta
        frame.now=now
        frame.handled=false
        this.bus.emit('camera:frame', frame)
        this.bus.emit('scene:frame', frame)
        this.resources.flush()
        this.overlay.sync()
        renderer.info.reset()
        this.bus.emit('render:pass', frame)
        if (!frame.handled) renderer.render(this.scene, this.camera)
        this.drawer.sample(now, renderer.info.render.drawCalls)
        this.#profile(now)
        this.bus.emit('hud:frame', frame)
      },
    })

    const options = { signal: this.#events.signal }
    window.addEventListener('resize', () => this.resize(), options)
    document.addEventListener('visibilitychange', () => { this.#lastSample = null }, options)
    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault()
      this.loop.stop()
      this.bus.emit('engine:lost')
    }, options)
    canvas.addEventListener('webglcontextrestored', () => {
      this.resize()
      this.bus.emit('engine:restored')
      this.loop.start()
    }, options)
  }

  #profile(now) {
    if (this.#lastSample === null || now - this.#lastSample > 3000) {
      this.#lastSample = now
      this.#frames = 0
      return
    }
    this.#frames++
    const elapsed = now - this.#lastSample
    if (elapsed < 1600) return
    const fps = 1000 * this.#frames / elapsed
    this.#frames = 0
    this.#lastSample = now
    this.#fast = fps > 57 ? this.#fast + 1 : 0
    // Hysteresis prevents changes every few frames near the budget.
    const change = fps < 55 ? -0.1 : this.#fast >= 3 ? 0.06 : 0
    const scale = MathUtils.clamp(this.scale + change, 0.55, 1)
    if (scale !== this.scale) {
      this.#fast = 0
      this.scale = scale
      this.resize()
    }
  }

  resize() {
    const w = Math.max(1, this.canvas.clientWidth)
    const h = Math.max(1, this.canvas.clientHeight)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    const dpr = Math.min(this.maxDPR, Math.sqrt(3400000 / (w * h))) * this.scale
    this.renderer.setDrawingBufferSize(w, h, dpr)
    this.state.updateHUD({ tier: this.tier, resolution: Math.round(this.scale * 100) })
    this.bus.emit('engine:resize', { w, h, dpr, tier: this.tier })
  }

  async start() {
    if (this.#disposed) throw new Error('Engine has been disposed')
    await this.renderer.init()
    this.resize()
    this.state.updateHUD({ backend: this.renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2' })
    this.bus.emit('loading', [0.36, 'Shaping the valley'])
    this.bus.emit('engine:ready', {
      scene: this.scene, camera: this.camera, renderer: this.renderer,
      colliders: this.colliders, resources: this.resources, tier: this.tier,
    })
    this.bus.emit('loading', [0.78, 'Warming shaders'])
    const first = { delta: 0, alpha: 0, now: performance.now() }
    this.bus.emit('camera:frame', first)
    this.bus.emit('scene:frame', first)
    const tasks=[]
    this.bus.emit('engine:warmup',tasks)
    for (const task of tasks) await task()
    this.overlay.setEnabled(true)
    this.overlay.sync()
    // Include effects and initially off-camera rigs before gameplay. Restore
    // culling even if compilation is interrupted by a lost GPU context.
    const culled = []
    this.scene.traverse(object=>{
      if(object.frustumCulled && (object.isMesh || object.isSprite)) {
        object.frustumCulled=false
        culled.push(object)
      }
    })
    this.scene.updateMatrixWorld()
    this.camera.updateMatrixWorld()
    try {
      await this.renderer.compileAsync(this.scene, this.camera)
    } finally {
      for(const object of culled) object.frustumCulled=true
      this.overlay.setEnabled(false)
    }
    this.renderer.render(this.scene, this.camera)
    this.bus.emit('loading', [1, 'Ready'])
    this.loop.start()
  }

  dispose() {
    if (this.#disposed) return
    this.#disposed = true
    this.loop.stop()
    this.#events.abort()
    this.bus.emit('engine:dispose')
    this.#off.forEach(off => off())
    this.drawer.dispose()
    this.overlay.dispose()
    this.colliders.clear()
    this.resources.dispose()
    this.renderer.dispose()
  }
}
