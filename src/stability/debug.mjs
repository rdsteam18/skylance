import { BoxGeometry, SphereGeometry, MeshBasicMaterial, Mesh, Vector3 } from 'three'
import { disposeObject } from './dispose.mjs'

export const DESTINATIONS = Object.freeze([
  'Outpost',
  'Stables',
  'Highway',
  'Showroom Fleet',
  'Train',
  'Boss Arena',
  'Ashfall Valley',
  'Unstuck Player',
  'Your House (Village)',
  'Castle Gatehouse',
  'Act 2: Aetherwind',
  'Act 2: Sea Shrine Boss',
  'Act 3: Citadel Breach',
  'Act 3: Final Boss (Lycagon)',
])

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
  let enabled = false

  function clear() {
    for (const mesh of meshes.values()) mesh.removeFromParent()
    meshes.clear()
  }

  function sync() {
    if (!enabled) return
    const active = new Set(getColliders?.() || [])
    for (const [source, mesh] of meshes) {
      if (!active.has(source)) {
        mesh.removeFromParent()
        meshes.delete(source)
      }
    }
    for (const source of active) {
      if (!source) continue
      if (source.isBox3 && source.isEmpty?.()) continue
      if (source.isSphere && (!Number.isFinite(source.radius) || source.radius <= 0)) continue
      if (!source.isBox3 && !source.isSphere && !source.matrixWorld) continue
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
        if (typeof source.updateWorldMatrix === 'function') source.updateWorldMatrix(true, false)
        overlay.matrix.copy(source.matrixWorld)
      }
      overlay.matrixWorldNeedsUpdate = true
    }
  }
  return {
    sync,
    setEnabled(value) { enabled = !!value; if (!enabled) clear() },
    dispose() {
      enabled = false
      clear()
      // Source mesh geometry belongs to the game.
      disposeObject([cube, ball, material])
    },
  }
}

export function createDebugDrawer({ teleport, setWireframes, setQuality, setPBRMode, parent = document.body }) {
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
      .tiers, .pbr { display: flex; gap: 4px; margin: 6px 0 12px; }
      .tiers button, .pbr button { flex: 1; padding: 6px 4px; font-size: 12px; }
      small { color: #ffc76a; display: block; }
      input { accent-color: #8afad3; vertical-align: middle; }
    </style>
    <section>
      <header><strong>Developer tools</strong><button aria-label="Close">×</button></header>
      <output>Measuring FPS and draw calls…</output>
      Graphics tier
      <div class="tiers"></div>
      PBR inspector
      <div class="pbr"></div>
      Quick teleport
      <nav></nav>
      <label><input type="checkbox"> Collision wireframes</label>
      <small role="status"></small>
    </section>`
  const status = root.querySelector('small')
  const stats = root.querySelector('output')
  const toggle = root.querySelector('input')
  if (setQuality) {
    const tiersEl = root.querySelector('.tiers')
    for (const [val, label] of [['-1', 'Auto'], ['0', 'Pot'], ['1', 'Low'], ['2', 'Med'], ['3', 'Ult']]) {
      const b = document.createElement('button')
      b.textContent = label
      b.onclick = () => {
        setQuality(Number(val))
        status.textContent = 'Quality set to ' + label
      }
      tiersEl.append(b)
    }
  }
  if (setPBRMode) {
    const pbrEl = root.querySelector('.pbr')
    for (const [val, label] of [['full', 'Full'], ['albedo', 'Albedo'], ['normal', 'Normal'], ['roughness', 'Rough']]) {
      const b = document.createElement('button')
      b.textContent = label
      b.onclick = () => {
        setPBRMode(val)
        status.textContent = 'PBR view: ' + label
      }
      pbrEl.append(b)
    }
  }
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
  toggle.onchange = () => setWireframes?.(toggle.checked)
  root.querySelector('header button').onclick = () => { host.hidden = true }
  for (const type of ['pointerdown', 'mousedown', 'click', 'wheel', 'touchstart', 'touchmove']) {
    host.addEventListener(type, event => event.stopPropagation())
  }
  function keydown(event) {
    const target = event.composedPath?.()[0] ?? event.target
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey ||
        target?.isContentEditable || target?.matches?.('textarea, select, input:not([type=checkbox])')) return
    if (['Backquote', 'BracketLeft'].includes(event.code) || ['~', '`', '['].includes(event.key)) {
      host.hidden = !host.hidden
      if (!host.hidden) { try { document.exitPointerLock?.() } catch {} }
    } else if (!host.hidden && event.key === 'Escape') {
      host.hidden = true
    } else return
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  let last = null
  let frames = 0
  window.addEventListener('keydown', keydown, true)
  parent.append(host)
  return {
    show(open = true) { host.hidden = !open },
    sample(now, calls, extra = '') {
      if (!Number.isFinite(now)) return
      if (last === null || now - last > 1500) {
        last = now
        frames = 0
        return
      }
      frames++
      if (now - last < 400) return
      const fps = Math.round(frames * 1000 / (now - last))
      if (!host.hidden) stats.textContent = fps + ' FPS · ' + calls + ' draw calls' + (extra ? ' · ' + extra : '')
      last = now
      frames = 0
    },
    dispose() {
      window.removeEventListener('keydown', keydown, true)
      if (toggle.checked) setWireframes?.(false)
      host.remove()
    },
  }
}
