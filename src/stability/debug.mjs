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

export function createDebugDrawer({
  teleport,
  setWireframes,
  setQuality,
  setPBRMode,
  getChunkStats,
  setChunkViewDistance,
  setChunkBorders,
  getOcclusionStats,
  setOcclusionEnabled,
  getPerfStats,
  parent = document.body,
}) {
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
      output { display: block; color: #8afad3; font: 13px monospace; margin: 12px 0; }
      nav { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin: 7px 0 14px; }
      nav button:last-child { grid-column: 1/-1; }
      .tiers, .pbr { display: flex; gap: 4px; margin: 6px 0 12px; }
      .tiers button, .pbr button { flex: 1; padding: 6px 4px; font-size: 12px; }
      .chunks { margin: 10px 0 12px; padding: 9px 10px; border-radius: 8px;
        border: 1px solid #46ede444; background: #0c1724; font-size: 12px; }
      .chunks strong { color: #46ede4; display: block; margin-bottom: 4px; }
      .chunks .cstat, .chunks .ostat, .chunks .pstat { font-family: monospace; color: #e2f5ff; margin-bottom: 6px; white-space: pre-line; font-size: 11px; line-height: 1.45; }
      .chunks input[type=range] { width: 100%; margin: 4px 0; }
      .chunks label { display: block; margin-top: 4px; }
      small { color: #ffc76a; display: block; }
      input { accent-color: #8afad3; vertical-align: middle; }
    </style>
    <section>
      <header><strong>Developer tools</strong><button aria-label="Close">×</button></header>
      <output>Measuring FPS and draw calls…</output>
      <div class="chunks" hidden>
        <strong>Chunk streaming & perf</strong>
        <div class="cstat">Active: — · Queued: —</div>
        <label>Render distance: <b class="cdist">2</b> chunks
          <input type="range" class="crange" min="1" max="5" step="1" value="2">
        </label>
        <label><input type="checkbox" class="cborders"> Chunk borders (F3+G)</label>
        <div class="ostat" hidden>Occlusion: —</div>
        <label class="olabel" hidden><input type="checkbox" class="cocc" checked> Occlusion culling</label>
        <div class="pstat" hidden></div>
      </div>
      Graphics tier
      <div class="tiers"></div>
      PBR inspector
      <div class="pbr"></div>
      Quick teleport
      <nav></nav>
      <label><input type="checkbox" class="cwire"> Collision wireframes</label>
      <small role="status"></small>
    </section>`
  const status = root.querySelector('small')
  const stats = root.querySelector('output')
  const toggle = root.querySelector('.cwire')
  const chunkBox = root.querySelector('.chunks')
  const chunkStat = root.querySelector('.cstat')
  const chunkRange = root.querySelector('.crange')
  const chunkDistLbl = root.querySelector('.cdist')
  const chunkBorders = root.querySelector('.cborders')
  const occStat = root.querySelector('.ostat')
  const occLabel = root.querySelector('.olabel')
  const occToggle = root.querySelector('.cocc')
  const perfStat = root.querySelector('.pstat')

  if (getChunkStats || setChunkViewDistance || setChunkBorders || getOcclusionStats || setOcclusionEnabled || getPerfStats) {
    chunkBox.hidden = false
    chunkRange.oninput = () => {
      const v = Number(chunkRange.value)
      chunkDistLbl.textContent = String(v)
      setChunkViewDistance?.(v)
      status.textContent = 'Render distance: ' + v + ' chunks'
    }
    chunkBorders.onchange = () => {
      setChunkBorders?.(chunkBorders.checked)
      status.textContent = 'Chunk borders: ' + (chunkBorders.checked ? 'ON' : 'OFF')
    }
  }
  if (getOcclusionStats || setOcclusionEnabled) {
    occStat.hidden = false
    occLabel.hidden = false
    occToggle.onchange = () => {
      setOcclusionEnabled?.(occToggle.checked)
      status.textContent = 'Occlusion culling: ' + (occToggle.checked ? 'ON' : 'OFF')
      refreshChunks()
    }
  }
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
  let f3Held = false
  function keyup(event) {
    if (event.code === 'F3') f3Held = false
  }
  function refreshChunks() {
    if (getChunkStats) {
      const cs = getChunkStats()
      if (cs) {
        chunkStat.textContent = `(${cs.cx},${cs.cz}) · Active: ${cs.activeChunks} (R1:${cs.ring1} R2:${cs.ring2}) · Queued: ${cs.queuedChunks}`
        if (document.activeElement !== chunkRange) {
          chunkRange.value = String(cs.viewDistance)
          chunkDistLbl.textContent = String(cs.viewDistance)
        }
        chunkBorders.checked = !!cs.showBorders
      }
    }
    if (getOcclusionStats) {
      const os = getOcclusionStats()
      if (os) {
        occStat.textContent = os.enabled
          ? `Occlusion: ${os.visible}/${os.total} vis (F:${os.frustumCulled} W:${os.wallOccluded} · ${os.ms}ms)`
          : `Occlusion: OFF (${os.total} targets)`
        occToggle.checked = !!os.enabled
      }
    }
    if (getPerfStats) {
      const ps = getPerfStats()
      if (ps) {
        perfStat.hidden = false
        const lines = []
        if (ps.vat) lines.push(`VAT: ${ps.vat.realBones} bones + ${ps.vat.vatBatched} batch (${ps.vat.drawCalls}dc · F-cull:${ps.vat.frustumCulled})`)
        if (ps.grid) lines.push(`Grid: ${ps.grid.entries} actors (${ps.grid.cellSize}m cells)`)
        if (ps.flow) lines.push(`Flow: ${ps.flow.gridSize}² · ${ps.flow.rebuilds} builds (${ps.flow.lastMs}ms)`)
        if (ps.lod) lines.push(`LOD tris: ${ps.lod.trianglesBefore} → ${ps.lod.trianglesAfter} (-${ps.lod.savedPercent}% · ${ps.lod.usingLow}/${ps.lod.entries} low)`)
        if (ps.pool) lines.push(`Pool: ${ps.pool.inUse} used / ${ps.pool.available} free (${ps.pool.reused} reused)`)
        if (ps.shaders) lines.push(`Shaders: ${ps.shaders.compiledCount}/${ps.shaders.uniqueMaterials} warm (${ps.shaders.ms}ms)`)
        if (ps.voices) lines.push(`Voices: ${ps.voices.active}/${ps.voices.max} (stolen:${ps.voices.stolen} far:${ps.voices.culledFar})`)
        if (ps.forest) lines.push(`Forest: ${ps.forest.count} low-poly (${ps.forest.drawCalls}dc)`)
        if (ps.anim) lines.push(`Anim: IK=${ps.anim.pelvisOffset?.toFixed?.(2) ?? 0}m · slope L:${ps.anim.leftSlopeDeg?.toFixed?.(0) ?? 0}° R:${ps.anim.rightSlopeDeg?.toFixed?.(0) ?? 0}° · head:${ps.anim.headYawDeg?.toFixed?.(0) ?? 0}° · cape:${ps.anim.capeTipLag?.toFixed?.(2) ?? 0}m`)
        perfStat.textContent = lines.join('\n')
      }
    }
  }
  function keydown(event) {
    const target = event.composedPath?.()[0] ?? event.target
    if (event.code === 'F3') {
      f3Held = true
      return
    }
    if (f3Held && event.code === 'KeyG' && setChunkBorders) {
      chunkBorders.checked = !chunkBorders.checked
      setChunkBorders(chunkBorders.checked)
      status.textContent = 'Chunk borders: ' + (chunkBorders.checked ? 'ON' : 'OFF')
      event.preventDefault()
      event.stopImmediatePropagation()
      return
    }
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey ||
        target?.isContentEditable || target?.matches?.('textarea, select, input:not([type=checkbox]):not([type=range])')) return
    if (['Backquote', 'BracketLeft'].includes(event.code) || ['~', '`', '['].includes(event.key)) {
      host.hidden = !host.hidden
      if (!host.hidden) {
        refreshChunks()
        try { document.exitPointerLock?.() } catch {}
      }
    } else if (!host.hidden && event.key === 'Escape') {
      host.hidden = true
    } else return
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  let last = null
  let frames = 0
  window.addEventListener('keydown', keydown, true)
  window.addEventListener('keyup', keyup, true)
  parent.append(host)
  return {
    show(open = true) {
      host.hidden = !open
      if (open) refreshChunks()
    },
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
      if (!host.hidden) {
        stats.textContent = fps + ' FPS · ' + calls + ' draw calls' + (extra ? ' · ' + extra : '')
        refreshChunks()
      }
      last = now
      frames = 0
    },
    dispose() {
      window.removeEventListener('keydown', keydown, true)
      window.removeEventListener('keyup', keyup, true)
      if (toggle.checked) setWireframes?.(false)
      if (chunkBorders.checked) setChunkBorders?.(false)
      host.remove()
    },
  }
}
