import { V, min, max, clamp, PI, TAU, cos, sin, distance } from '../core/kit.js'
import { paths, rail, road, coast, sites, arena, ramp, spawn } from '../world/layout.js'
import { BOSS_ARENAS } from '../world/WorldExpansion.js'
import { VILLAGE_STATIONS } from '../world/VillageArchitect.js'
import { ground, noise } from '../world/terrain.js'
import { icon } from './icons.js'
const types = {
  gem: 'Story objective',
  horse: 'Stables',
  car: 'Garage',
  train: 'Train station',
  flag: 'Side activities',
  sword: 'Boss arena',
  home: 'Village / Camp',
}
const gold = '#ffd568',
  blue = '#46ede4'
const VIEW_CENTER_X = -115,
  VIEW_CENTER_Z = -139,
  VIEW_W = 560,
  VIEW_H = 624
const MIN_SCALE = 0.78,
  MAX_SCALE = 6
const TRAIN_STATIONS = [
  { pos: V(13, 0, 72), name: 'Firstia Outpost Station', color: 'white', express: false },
  {
    pos: V(VILLAGE_STATIONS[0].x, 0, VILLAGE_STATIONS[0].z),
    name: 'Firstia Grand Station',
    color: gold,
    express: true,
  },
  {
    pos: V(VILLAGE_STATIONS[1].x, 0, VILLAGE_STATIONS[1].z),
    name: 'Aetherwind Station',
    color: gold,
    express: true,
  },
  {
    pos: V(VILLAGE_STATIONS[2].x, 0, VILLAGE_STATIONS[2].z),
    name: 'Tidewatch Station',
    color: gold,
    express: true,
  },
  { pos: ramp, name: 'Highland Ramp Depot', color: 'white', express: false },
  { pos: V(2, 0, -354), name: 'Northern Ruins Halt', color: 'white', express: false },
]
const REGION_LABELS = [
  // Priority 1: major landmarks & settlements (always shown)
  { label: 'FIRSTIA OUTPOST', x: -12, z: 92, prio: 1 },
  { label: 'ROYAL CASTLE', x: -220, z: -220, prio: 1 },
  { label: 'WEST VILLAGE', x: -220, z: -30, prio: 1 },
  { label: 'AETHERWIND MILL', x: -72, z: -155, prio: 1 },
  { label: 'TIDEWATCH HARBOR', x: 68, z: -104, prio: 1 },
  { label: 'RABITUZA CITADEL', x: -85, z: -330, prio: 1 },
  { label: 'ASHFALL VALLEY ☠', x: -435, z: -135, prio: 1 },
  { label: 'FRONTIER KEEP', x: -320, z: 66, prio: 1 },
  { label: 'ANCIENT RUINS', x: -27, z: -395, prio: 1 },
  // Priority 2: scenic & route regions (hidden when zoomed far out to avoid clutter)
  { label: 'GOLDEN PLAINS', x: -68, z: 7, prio: 2 },
  { label: 'SUNKEN GORGE', x: -96, z: -230, prio: 2 },
  { label: 'MOONLIT SHRINE', x: 88, z: -280, prio: 2 },
  { label: 'COASTAL ROAD', x: 86, z: -117, prio: 2 },
  { label: 'RAILWAY BRIDGE', x: -15, z: -278, prio: 2 },
]
const WATER_LABELS = [
  { label: 'EMERALD LAKE', x: -56, z: -54 },
  { label: 'AZURE LAKE', x: 44, z: -6 },
  { label: 'SILVER RIVER', x: 102, z: -24 },
]
const QUICK_FOCUS_TARGETS = [
  { id: 'player', label: 'Player', accent: blue, zoom: 2.05 },
  { id: 'firstia', label: 'Firstia', x: -12, z: 102, zoom: 1.95, accent: gold },
  { id: 'castle', label: 'Castle', x: -220, z: -220, zoom: 2.2, accent: '#b7c7ff' },
  { id: 'west', label: 'West Village', x: -220, z: -30, zoom: 1.9, accent: '#a8e6a3' },
  { id: 'lakes', label: 'Lakes', x: 10, z: -30, zoom: 1.85, accent: '#7ce8ff' },
  { id: 'aetherwind', label: 'Aetherwind', x: -72, z: -142, zoom: 2.25, accent: gold },
  { id: 'tidewatch', label: 'Tidewatch', x: 78, z: -90, zoom: 2.2, accent: '#7ce8ff' },
  { id: 'rabituza', label: 'Rabituza', x: -85, z: -312, zoom: 2.3, accent: '#e084ff' },
  { id: 'ashfall', label: 'Ashfall', x: -435, z: -135, zoom: 2.0, accent: '#ff7060' },
]
const markers = Object.fromEntries(
  Object.keys(types).map((k) => {
    const img = new Image()
    img.src =
      'data:image/svg+xml;charset=utf-8,' +
      encodeURIComponent(
        icon(k)
          .replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"')
          .replaceAll('currentColor', 'white'),
      )
    return [k, img]
  }),
)
const x0 = -640,
  z0 = -470,
  W = 854,
  H = 660,
  S = 3,
  STEP = 2,
  WATER_Y = -1.65

function injectMapStyles() {
  if (document.getElementById('skylance-map-ux-css')) return
  const style = document.createElement('style')
  style.id = 'skylance-map-ux-css'
  style.textContent = `
    #mapQuickFocus {
      position: absolute;
      left: 12px;
      right: 68px;
      bottom: max(12px, env(safe-area-inset-bottom, 0px));
      display: flex;
      align-items: center;
      gap: 6px;
      overflow-x: auto;
      overflow-y: hidden;
      scrollbar-width: none;
      padding: 4px 2px;
      z-index: 4;
      pointer-events: none;
      -webkit-overflow-scrolling: touch;
    }
    #mapQuickFocus::-webkit-scrollbar {
      display: none;
    }
    #mapQuickFocus button {
      pointer-events: auto;
      flex: 0 0 auto;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 11px;
      min-height: 30px;
      border-radius: 999px;
      border: 1px solid rgba(220, 236, 250, 0.24);
      background: rgba(11, 20, 30, 0.84);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      color: #ecf4fc;
      font: 600 12px/1 "Barlow Condensed", Inter, sans-serif;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      white-space: nowrap;
      cursor: pointer;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.35);
      transition: background 120ms ease, border-color 120ms ease, transform 90ms ease;
    }
    #mapQuickFocus button:hover,
    #mapQuickFocus button:focus-visible {
      background: rgba(24, 44, 64, 0.94);
      border-color: rgba(110, 232, 240, 0.72);
      outline: none;
    }
    #mapQuickFocus button:active {
      transform: scale(0.96);
    }
    #mapQuickFocus button.active {
      background: rgba(22, 54, 72, 0.96);
      border-color: #46ede4;
      color: #ffffff;
      box-shadow: 0 0 0 1px rgba(70, 237, 228, 0.35), 0 3px 12px rgba(0, 0, 0, 0.45);
    }
    #mapQuickFocus button .mfDot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      flex: 0 0 auto;
      box-shadow: 0 0 6px currentColor;
    }
    #mapZoomControls {
      position: absolute;
      right: 12px;
      bottom: max(12px, env(safe-area-inset-bottom, 0px));
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 5px;
      z-index: 4;
    }
    #mapZoomControls button {
      width: 44px;
      height: 36px;
      padding: 0;
      margin: 0;
      border-radius: 8px;
      border: 1px solid rgba(220, 236, 250, 0.28);
      background: rgba(11, 20, 30, 0.86);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      color: #f2f8ff;
      font: 700 20px/1 Inter, system-ui, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.36);
      transition: background 120ms ease, border-color 120ms ease, transform 90ms ease;
    }
    #mapZoomControls button.fitAll {
      height: 30px;
      font: 700 10px/1 "Barlow Condensed", Inter, sans-serif;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: #ffd568;
    }
    #mapZoomControls button:hover,
    #mapZoomControls button:focus-visible {
      background: rgba(24, 44, 64, 0.95);
      border-color: rgba(255, 213, 104, 0.72);
      outline: none;
    }
    #mapZoomControls button:active {
      transform: scale(0.94);
    }
    #mapZoomLevel {
      text-align: center;
      font: 600 10px/1 "Barlow Condensed", Inter, sans-serif;
      letter-spacing: 0.04em;
      color: rgba(226, 239, 250, 0.86);
      background: rgba(9, 16, 24, 0.78);
      border: 1px solid rgba(220, 236, 250, 0.16);
      border-radius: 5px;
      padding: 3px 4px;
      pointer-events: none;
    }
    #mapCompass {
      position: absolute;
      top: 14px;
      right: 14px;
      width: 34px;
      height: 34px;
      border-radius: 50%;
      border: 1px solid rgba(220, 236, 250, 0.28);
      background: rgba(11, 20, 30, 0.8);
      backdrop-filter: blur(6px);
      -webkit-backdrop-filter: blur(6px);
      color: #f4f9ff;
      font: 700 11px/1 Inter, sans-serif;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 1px;
      pointer-events: none;
      z-index: 3;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.32);
    }
    #mapCompass span {
      display: block;
      width: 0;
      height: 0;
      border-left: 4px solid transparent;
      border-right: 4px solid transparent;
      border-bottom: 6px solid #ffd568;
    }
    #mapTip {
      z-index: 6;
    }
    @media (max-width: 680px) {
      #mapQuickFocus {
        left: max(8px, env(safe-area-inset-left, 0px));
        right: calc(max(8px, env(safe-area-inset-right, 0px)) + 52px);
        bottom: max(8px, env(safe-area-inset-bottom, 0px));
        gap: 5px;
      }
      #mapQuickFocus button {
        padding: 5px 9px;
        min-height: 28px;
        font-size: 11px;
      }
      #mapZoomControls {
        right: max(8px, env(safe-area-inset-right, 0px));
        bottom: max(8px, env(safe-area-inset-bottom, 0px));
        gap: 4px;
      }
      #mapZoomControls button {
        width: 40px;
        height: 34px;
        font-size: 19px;
      }
      #mapZoomControls button.fitAll {
        height: 28px;
        font-size: 9.5px;
      }
      #mapCompass {
        top: max(10px, env(safe-area-inset-top, 0px));
        right: max(10px, env(safe-area-inset-right, 0px));
        width: 30px;
        height: 30px;
        font-size: 10px;
      }
    }
  `
  document.head.append(style)
}

function pillPath(c, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2)
  c.beginPath()
  c.moveTo(x + rad, y)
  c.lineTo(x + w - rad, y)
  c.quadraticCurveTo(x + w, y, x + w, y + rad)
  c.lineTo(x + w, y + h - rad)
  c.quadraticCurveTo(x + w, y + h, x + w - rad, y + h)
  c.lineTo(x + rad, y + h)
  c.quadraticCurveTo(x, y + h, x, y + h - rad)
  c.lineTo(x, y + rad)
  c.quadraticCurveTo(x, y, x + rad, y)
  c.closePath()
}

function raster(blocks) {
  const base = document.createElement('canvas')
  base.width = W * S
  base.height = H * S
  const c = base.getContext('2d')
  c.scale(S, S)
  c.translate(-x0, -z0)
  // Deep ocean base
  c.fillStyle = '#0d1b28'
  c.fillRect(x0, z0, W, H)
  const nx = Math.ceil(W / STEP)
  const nz = Math.ceil(H / STEP)
  const heights = new Float32Array(nx * nz)
  const isLand = new Uint8Array(nx * nz)
  heights.fill(-9)
  for (let j = 0; j < nz; j++) {
    const z = z0 + j * STEP
    const maxLandX = coast(z) - 3
    const maxSampleX = Math.min(x0 + W, maxLandX + 26)
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * STEP
      if (x >= maxSampleX) break
      const idx = i + j * nx
      const h = ground(x, z)
      heights[idx] = h
      if (x < maxLandX && h >= WATER_Y) {
        isLand[idx] = 1
        // Subtle olive-slate elevation shading so roads, rails, and bright labels stand out cleanly
        const v = 50 + Math.floor((h + noise(x * 1.27, z * 1.27) * 9 + 6) / 2.4) * 3
        const elev = clamp((h - 1) * 0.08, 0, 1)
        const r = clamp(Math.round(v - 2 + elev * 8), 32, 118)
        const g = clamp(Math.round(v + 9 + elev * 6), 42, 128)
        const b = clamp(Math.round(v + 6 + elev * 4), 40, 120)
        c.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')'
        c.fillRect(x, z, STEP + 0.12, STEP + 0.12)
      } else if (h < WATER_Y) {
        const shallow = clamp((h + 5.6) / 3.95, 0, 1)
        if (x < maxLandX) {
          // Inland swimmable lakes & Silver River — brighter turquoise-azure for instant clarity
          const rCol = Math.round(18 + shallow * 20)
          const gCol = Math.round(68 + shallow * 58)
          const bCol = Math.round(98 + shallow * 56)
          c.fillStyle = 'rgb(' + rCol + ',' + gCol + ',' + bCol + ')'
        } else {
          // Coastal ocean shallows blending cleanly into deep navy
          const rCol = Math.round(14 + shallow * 16)
          const gCol = Math.round(30 + shallow * 46)
          const bCol = Math.round(46 + shallow * 54)
          c.fillStyle = 'rgb(' + rCol + ',' + gCol + ',' + bCol + ')'
        }
        c.fillRect(x, z, STEP + 0.12, STEP + 0.12)
      }
    }
  }
  // Crisp shoreline contour highlight along every land/water transition
  for (let j = 1; j < nz - 1; j++) {
    const z = z0 + j * STEP
    for (let i = 1; i < nx - 1; i++) {
      const idx = i + j * nx
      const land = isLand[idx]
      const x = x0 + i * STEP
      if (!land) {
        if (isLand[idx - 1] || isLand[idx + 1] || isLand[idx - nx] || isLand[idx + nx]) {
          c.fillStyle = 'rgba(130, 234, 248, 0.58)'
          c.fillRect(x, z, STEP + 0.12, STEP + 0.12)
        }
      } else if (!isLand[idx - 1] || !isLand[idx + 1] || !isLand[idx - nx] || !isLand[idx + nx]) {
        c.fillStyle = 'rgba(206, 218, 198, 0.30)'
        c.fillRect(x, z, STEP + 0.12, STEP + 0.12)
      }
    }
  }
  function path(line, w, color, dash = []) {
    c.beginPath()
    c.lineCap = 'round'
    c.lineJoin = 'round'
    for (let [x, z] of line) c.lineTo(x, z)
    c.lineWidth = w
    c.strokeStyle = color
    c.setLineDash(dash)
    c.stroke()
    c.setLineDash([])
  }
  // Primary and secondary roads: warm stone-ivory with crisp dark casing
  for (let p of paths) path(p, p === paths[0] ? 9.4 : 6.0, '#121b24')
  for (let p of paths) path(p, p === paths[0] ? 5.6 : 3.4, p === paths[0] ? '#dfd4b8' : '#c6c2b4')
  if (paths[0]) path(paths[0], 0.9, 'rgba(30, 38, 48, 0.36)', [4, 5])
  for (let b of blocks) {
    const w = b.max.x - b.min.x,
      d = b.max.z - b.min.z
    if (w < 1) continue
    c.fillStyle = '#8b9094'
    c.fillRect(b.min.x, b.min.z, w, d)
    c.strokeStyle = '#1b222a'
    c.lineWidth = 0.75
    c.strokeRect(b.min.x, b.min.z, w, d)
  }
  // Tidewatch Harbor ocean pier & Moonlit Sea Shrine causeway footprints
  c.fillStyle = '#a06e44'
  c.fillRect(74, -87.2, 70, 4.4)
  c.strokeStyle = '#24180f'
  c.lineWidth = 0.65
  c.strokeRect(74, -87.2, 70, 4.4)
  c.fillStyle = '#6c636c'
  c.fillRect(85.4, -248, 5.2, 23)
  // Freight railway: cool steel-slate track clearly separated from warm roads
  const line = rail.getSpacedPoints(300).map((p) => [p.x, p.z])
  path(line, 3.8, '#0e161f')
  path(line, 1.8, 'rgba(202, 224, 242, 0.48)')
  path(line, 1.5, '#f2f7fc', [1.8, 2.8])
  // Frontier Express passenger railway connecting all 3 villages: unmistakable gold track
  const expr = [
    [-12, 132],
    [-56, 128],
    [-102, 20],
    [-72, -135],
    [-12, -155],
    [68, -85],
    [74, 42],
    [48, 128],
    [-12, 132],
  ]
  path(expr, 4.0, '#141922')
  path(expr, 1.4, 'rgba(255, 213, 104, 0.46)')
  path(expr, 2.0, gold, [3.2, 2.8])
  for (const ba of BOSS_ARENAS) {
    c.beginPath()
    c.arc(ba.x, ba.z, ba.id === 'tombguard' ? 19 : 14, 0, TAU)
    c.fillStyle = 'rgba(14, 22, 32, 0.36)'
    c.fill()
    c.strokeStyle = '#' + ba.color.toString(16).padStart(6, '0')
    c.lineWidth = 2.8
    c.stroke()
  }
  // Firstia Grand Town cobblestone plaza footprint
  c.fillStyle = '#636870'
  c.fillRect(-31, 56, 34, 32)
  c.strokeStyle = '#202730'
  c.lineWidth = 0.9
  c.strokeRect(-31, 56, 34, 32)
  c.beginPath()
  c.arc(-14, 72, 4.4, 0, TAU)
  c.fillStyle = '#4ad2f0'
  c.fill()
  // 31-house western village footprint & connecting road
  c.fillStyle = '#587042'
  c.fillRect(-310, -120, 180, 180)
  c.strokeStyle = 'rgba(164, 198, 126, 0.4)'
  c.lineWidth = 1.4
  c.strokeRect(-310, -120, 180, 180)
  c.strokeStyle = '#cbb38a'
  c.lineWidth = 4.6
  c.beginPath()
  c.moveTo(-220, -120)
  c.lineTo(-220, -152)
  c.stroke()
  // Castle Stage 1 moat, walls & south drawbridge footprint
  c.fillStyle = '#246f8e'
  c.fillRect(-283, -288, 126, 136)
  c.strokeStyle = 'rgba(130, 232, 248, 0.55)'
  c.lineWidth = 1.2
  c.strokeRect(-283, -288, 126, 136)
  c.fillStyle = '#737980'
  c.fillRect(-272, -277, 104, 114)
  c.strokeStyle = '#232933'
  c.lineWidth = 1.1
  c.strokeRect(-272, -277, 104, 114)
  c.fillStyle = '#be9a68'
  c.fillRect(-223.6, -163.5, 7.2, 13)
  // Frontier Keep footprint
  c.fillStyle = '#867e6d'
  c.fillRect(-344, 42, 48, 48)
  c.strokeStyle = '#26231d'
  c.lineWidth = 1
  c.strokeRect(-344, 42, 48, 48)
  return base
}
export class TacticalMap {
  filters = new Set(Object.keys(types))
  scale = 1
  offset = V()
  countEls = {}
  focusFlash = null
  activeFocusId = ''
  focusButtons = new Map()
  zoomLabelEl = null
  constructor(game) {
    this.game = game
    injectMapStyles()
    this.base = raster(game.blocks)
    this.mini = document.getElementById('minimap')
    this.full = document.getElementById('fullmap')
    const legend = document.getElementById('legend')
    for (let [id, title] of Object.entries(types)) {
      const btn = document.createElement('button')
      btn.innerHTML = icon(id) + '<span>' + title + '</span><b>' + this.markerCount(id) + '</b>'
      this.countEls[id] = btn.querySelector('b')
      btn.onclick = () => {
        if (this.filters.has(id)) this.filters.delete(id)
        else this.filters.add(id)
        btn.classList.toggle('off', !this.filters.has(id))
      }
      legend.append(btn)
    }
    const map = this.full
    const mapArea = map.parentElement
    map.style.touchAction = 'none'
    const tooltip = document.createElement('div')
    tooltip.id = 'mapTip'
    tooltip.style.pointerEvents = 'none'
    tooltip.hidden = true
    mapArea.append(tooltip)
    // Remove any duplicate UX overlays if TacticalMap is re-initialized
    mapArea.querySelector('#mapQuickFocus')?.remove()
    mapArea.querySelector('#mapZoomControls')?.remove()
    mapArea.querySelector('#mapCompass')?.remove()

    const compass = document.createElement('div')
    compass.id = 'mapCompass'
    compass.setAttribute('aria-hidden', 'true')
    compass.innerHTML = '<span></span>N'
    mapArea.append(compass)

    const getScale = (b) => this.worldScale || min(b.width / VIEW_W, b.height / VIEW_H) * this.scale
    const clampOffset = () => {
      this.offset.x = clamp(this.offset.x, x0 - VIEW_CENTER_X, x0 + W - VIEW_CENTER_X)
      this.offset.z = clamp(this.offset.z, z0 - VIEW_CENTER_Z, z0 + H - VIEW_CENTER_Z)
    }
    const syncZoomLabel = () => {
      if (this.zoomLabelEl) this.zoomLabelEl.textContent = this.scale.toFixed(1) + '×'
    }
    const setActiveFocus = (id) => {
      this.activeFocusId = id
      for (const [k, btn] of this.focusButtons) btn.classList.toggle('active', k === id)
    }
    const jumpTo = (tx, tz, zoom = 2, focusId = '') => {
      const b = map.getBoundingClientRect()
      this.scale = clamp(zoom, MIN_SCALE, MAX_SCALE)
      if (b.width && b.height) this.worldScale = min(b.width / VIEW_W, b.height / VIEW_H) * this.scale
      this.offset.set(tx - VIEW_CENTER_X, 0, tz - VIEW_CENTER_Z)
      clampOffset()
      setActiveFocus(focusId)
      this.focusFlash = { x: tx, z: tz, t0: performance.now() }
      syncZoomLabel()
    }
    const fitAll = () => {
      const b = map.getBoundingClientRect()
      this.scale = 1
      if (b.width && b.height) this.worldScale = min(b.width / VIEW_W, b.height / VIEW_H)
      this.offset.set(0, 0, 0)
      setActiveFocus('')
      this.focusFlash = null
      syncZoomLabel()
    }
    const zoomBy = (factor) => {
      const b = map.getBoundingClientRect()
      this.scale = clamp(this.scale * factor, MIN_SCALE, MAX_SCALE)
      if (b.width && b.height) this.worldScale = min(b.width / VIEW_W, b.height / VIEW_H) * this.scale
      clampOffset()
      syncZoomLabel()
    }

    // Floating quick-focus jump buttons for instant 1-tap navigation
    const quickBar = document.createElement('div')
    quickBar.id = 'mapQuickFocus'
    quickBar.setAttribute('role', 'toolbar')
    quickBar.setAttribute('aria-label', 'Quick map locations')
    for (const target of QUICK_FOCUS_TARGETS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.innerHTML =
        '<i class="mfDot" style="background:' +
        target.accent +
        ';color:' +
        target.accent +
        '"></i>' +
        target.label
      btn.onclick = (e) => {
        e.stopPropagation()
        if (target.id === 'player') {
          jumpTo(game.pos.x, game.pos.z, target.zoom, target.id)
        } else {
          jumpTo(target.x, target.z, target.zoom, target.id)
        }
        game.sound?.play?.('latch')
      }
      this.focusButtons.set(target.id, btn)
      quickBar.append(btn)
    }
    mapArea.append(quickBar)

    // Floating Zoom + / - / Fit All buttons for phone & mouse
    const zoomWrap = document.createElement('div')
    zoomWrap.id = 'mapZoomControls'
    const btnIn = document.createElement('button')
    btnIn.type = 'button'
    btnIn.textContent = '+'
    btnIn.title = 'Zoom in'
    btnIn.setAttribute('aria-label', 'Zoom in')
    btnIn.onclick = (e) => {
      e.stopPropagation()
      zoomBy(1.35)
    }
    const zoomLbl = document.createElement('div')
    zoomLbl.id = 'mapZoomLevel'
    zoomLbl.textContent = '1.0×'
    this.zoomLabelEl = zoomLbl
    const btnOut = document.createElement('button')
    btnOut.type = 'button'
    btnOut.textContent = '−'
    btnOut.title = 'Zoom out'
    btnOut.setAttribute('aria-label', 'Zoom out')
    btnOut.onclick = (e) => {
      e.stopPropagation()
      zoomBy(1 / 1.35)
    }
    const btnFit = document.createElement('button')
    btnFit.type = 'button'
    btnFit.className = 'fitAll'
    btnFit.textContent = 'Fit All'
    btnFit.title = 'Fit entire map'
    btnFit.setAttribute('aria-label', 'Fit entire map')
    btnFit.onclick = (e) => {
      e.stopPropagation()
      fitAll()
      game.sound?.play?.('latch')
    }
    zoomWrap.append(btnIn, zoomLbl, btnOut, btnFit)
    mapArea.append(zoomWrap)

    const screenToWorld = (clientX, clientY) => {
      const b = map.getBoundingClientRect(),
        k = getScale(b)
      return {
        b,
        k,
        x: (clientX - b.left - b.width / 2) / k + VIEW_CENTER_X + this.offset.x,
        z: (clientY - b.top - b.height / 2) / k + VIEW_CENTER_Z + this.offset.z,
      }
    }
    const findPoint = (e) => {
      const { b, k, x, z } = screenToWorld(e.clientX, e.clientY)
      const hits = []
      if (this.filters.has('flag')) {
        for (const p of sites) {
          const d = distance(p, { x, z })
          if (d * k < 14) {
            hits.push({
              x: p.x,
              z: p.z,
              d,
              text:
                p.name +
                ' · ' +
                (game.done.includes(p.id)
                  ? 'Complete'
                  : {
                      horse: 'Horse trial',
                      car: 'Car trial',
                      bike: 'Bike trial',
                      smash: 'Demolition',
                      bounty: 'Elite hunt',
                      vista: 'Drone scan',
                    }[p.id]),
            })
          }
        }
      }
      if (this.filters.has('sword')) {
        for (const ba of BOSS_ARENAS) {
          const d = distance(ba, { x, z })
          if (d * k < 14) hits.push({ x: ba.x, z: ba.z, d, text: ba.name + ' · Boss arena' })
        }
      }
      if (this.filters.has('home')) {
        for (const vs of VILLAGE_STATIONS) {
          const d = distance(vs, { x, z })
          if (d * k < 14) hits.push({ x: vs.x, z: vs.z, d, text: vs.name + ' · Village' })
        }
      }
      if (this.filters.has('train')) {
        const showHome = this.filters.has('home')
        const ox = showHome ? 11 / k : 0
        const oy = showHome ? -7 / k : 0
        for (const st of TRAIN_STATIONS) {
          const tx = st.pos.x + (st.express ? ox : 0)
          const tz = st.pos.z + (st.express ? oy : 0)
          const d = distance({ x: tx, z: tz }, { x, z })
          if (d * k < 14) {
            hits.push({
              x: st.pos.x,
              z: st.pos.z,
              d: d + 0.5,
              text: st.name + (st.express ? ' · Express rail' : ' · Freight rail'),
            })
          }
        }
      }
      if (this.filters.has('gem')) {
        if (game.goal) {
          const d = distance(game.goal, { x, z })
          if (d * k < 15) {
            hits.push({ x: game.goal.x, z: game.goal.z, d: d - 0.5, text: 'Active story objective' })
          }
        }
        if (game.waypoint) {
          const d = distance(game.waypoint, { x, z })
          if (d * k < 15) {
            hits.push({
              x: game.waypoint.x,
              z: game.waypoint.z,
              d: d - 0.2,
              text: 'Custom waypoint',
            })
          }
        }
      }
      const nearest = hits.sort((l, r) => l.d - r.d)[0]
      tooltip.hidden = !nearest
      if (nearest) {
        tooltip.textContent = nearest.text
        tooltip.style.left = clamp(e.clientX - b.left, 108, max(108, b.width - 108)) + 'px'
        tooltip.style.top = max(48, e.clientY - b.top - 20) + 'px'
      }
      return nearest || { x, z }
    }
    map.onpointerleave = () => (tooltip.hidden = true)
    const pointers = new Map()
    let start = null
    let pinch = null
    map.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        const { x: wx, z: wz, b } = screenToWorld(e.clientX, e.clientY)
        const nextScale = clamp(this.scale * Math.exp(-e.deltaY * 0.0017), MIN_SCALE, MAX_SCALE)
        const baseK = min(b.width / VIEW_W, b.height / VIEW_H)
        const nextK = baseK * nextScale
        this.scale = nextScale
        this.worldScale = nextK
        this.offset.x = wx - VIEW_CENTER_X - (e.clientX - b.left - b.width / 2) / nextK
        this.offset.z = wz - VIEW_CENTER_Z - (e.clientY - b.top - b.height / 2) / nextK
        clampOffset()
        setActiveFocus('')
        syncZoomLabel()
      },
      { passive: false },
    )
    map.onpointerdown = (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      map.setPointerCapture(e.pointerId)
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pointers.size === 1) {
        start = { x: e.clientX, y: e.clientY, orig: this.offset.clone(), moved: false }
        pinch = null
      } else if (pointers.size === 2) {
        const [p1, p2] = [...pointers.values()]
        pinch = {
          dist: max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
          scale: this.scale,
          midX: (p1.x + p2.x) * 0.5,
          midY: (p1.y + p2.y) * 0.5,
          orig: this.offset.clone(),
        }
        start = null
      }
    }
    map.onpointermove = (e) => {
      if (pointers.has(e.pointerId)) {
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      }
      if (pinch && pointers.size === 2) {
        const [p1, p2] = [...pointers.values()]
        const dist = max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y))
        const b = map.getBoundingClientRect()
        const k = getScale(b)
        const midX = (p1.x + p2.x) * 0.5
        const midY = (p1.y + p2.y) * 0.5
        this.scale = clamp(pinch.scale * (dist / pinch.dist), MIN_SCALE, MAX_SCALE)
        this.worldScale = min(b.width / VIEW_W, b.height / VIEW_H) * this.scale
        this.offset.x = pinch.orig.x - (midX - pinch.midX) / k
        this.offset.z = pinch.orig.z - (midY - pinch.midY) / k
        clampOffset()
        setActiveFocus('')
        syncZoomLabel()
        return
      }
      if (!start) {
        findPoint(e)
        return
      }
      const b = map.getBoundingClientRect()
      const k = getScale(b)
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 5) {
        start.moved = true
        setActiveFocus('')
      }
      this.offset.x = start.orig.x - (e.clientX - start.x) / k
      this.offset.z = start.orig.z - (e.clientY - start.y) / k
      clampOffset()
    }
    const endPointer = (e, allowTap) => {
      pointers.delete(e.pointerId)
      if (pointers.size < 2) pinch = null
      if (
        allowTap &&
        start &&
        !start.moved &&
        Math.hypot(start.x - e.clientX, start.y - e.clientY) < 6
      ) {
        const { x, z } = findPoint(e)
        const clampedX = clamp(x, x0, x0 + W)
        const clampedZ = clamp(z, z0, z0 + H)
        game.waypoint = V(clampedX, max(0, ground(clampedX, clampedZ)), clampedZ)
        game.sound.play('clear')
        this.syncLegendCounts()
      }
      if (pointers.size === 0) start = null
    }
    map.onpointerup = (e) => endPointer(e, true)
    map.onpointercancel = (e) => endPointer(e, false)
    document.getElementById('clear').onclick = () => {
      game.waypoint = null
      this.syncLegendCounts()
    }
    document.getElementById('center').onclick = () => {
      fitAll()
    }
  }
  markerCount(id) {
    const game = this.game
    switch (id) {
      case 'gem':
        return (game.goal ? 1 : 0) + (game.waypoint ? 1 : 0)
      case 'horse':
        return game.rides?.length ? 1 : 0
      case 'car':
        return max(0, (game.rides?.length || 0) - 1)
      case 'train':
        return TRAIN_STATIONS.length
      case 'flag':
        return sites.length
      case 'sword':
        return BOSS_ARENAS.length
      case 'home':
        return VILLAGE_STATIONS.length
      default:
        return 0
    }
  }
  syncLegendCounts() {
    for (const id of Object.keys(types)) {
      const el = this.countEls[id]
      if (el) el.textContent = String(this.markerCount(id))
    }
  }
  paint(big = false, targetCanvas = null) {
    const game = this.game,
      canvas = targetCanvas || (big ? this.full : this.mini),
      { pos, cam, goal, waypoint } = game
    if (!canvas) return
    const w = Math.max(
      0,
      Math.round(canvas.clientWidth || (targetCanvas ? canvas.width / 2 : 0)),
    )
    const h = Math.max(
      0,
      Math.round(canvas.clientHeight || (targetCanvas ? canvas.height / 2 : 0)),
    )
    if (!w || !h) return
    if (canvas.width !== w * 2 || canvas.height !== h * 2) {
      canvas.width = w * 2
      canvas.height = h * 2
    }
    const nowMs = performance.now()
    const pulseT = nowMs * 0.001
    const c = canvas.getContext('2d'),
      k = big ? min(w / VIEW_W, h / VIEW_H) * this.scale : w / 102
    if (big) {
      this.worldScale = k
      if (this.zoomLabelEl) this.zoomLabelEl.textContent = this.scale.toFixed(1) + '×'
      this.syncLegendCounts()
    }
    const center = big
        ? V(VIEW_CENTER_X + this.offset.x, 0, VIEW_CENTER_Z + this.offset.z)
        : pos,
      yaw = big ? 0 : cam.yaw
    c.setTransform(2, 0, 0, 2, w, h)
    c.fillStyle = '#0d1b28'
    c.fillRect(-w / 2, -h / 2, w, h)
    c.save()
    c.rotate(-yaw)
    c.scale(k, k)
    c.translate(-center.x, -center.z)
    c.drawImage(this.base, x0, z0, W, H)
    c.strokeStyle = 'rgba(220, 236, 255, 0.08)'
    c.lineWidth = 0.68 / k
    for (let n = -640; n <= 280; n += 40) {
      c.beginPath()
      c.moveTo(n, -470)
      c.lineTo(n, 200)
      c.stroke()
    }
    for (let n = -480; n <= 200; n += 40) {
      c.beginPath()
      c.moveTo(-640, n)
      c.lineTo(220, n)
      c.stroke()
    }
    const cm = game.chunkManager
    if (cm?.showBorders) {
      const cs = cm.chunkSize || 96
      c.strokeStyle = 'rgba(70, 237, 228, 0.45)'
      c.lineWidth = 1.15 / k
      for (let n = Math.floor(-640 / cs) * cs; n <= 288; n += cs) {
        c.beginPath()
        c.moveTo(n, -480)
        c.lineTo(n, 288)
        c.stroke()
      }
      for (let n = Math.floor(-480 / cs) * cs; n <= 288; n += cs) {
        c.beginPath()
        c.moveTo(-672, n)
        c.lineTo(288, n)
        c.stroke()
      }
      c.fillStyle = 'rgba(255, 213, 104, 0.14)'
      c.strokeStyle = gold
      c.lineWidth = 2.0 / k
      c.fillRect(cm.playerCx * cs, cm.playerCz * cs, cs, cs)
      c.strokeRect(cm.playerCx * cs, cm.playerCz * cs, cs, cs)
    }
    for (let [target, color] of [
      [goal, gold],
      [waypoint, blue],
    ]) {
      if (!target) continue
      c.beginPath()
      c.moveTo(pos.x, pos.z)
      if (game.aboard && !waypoint) c.lineTo(target.x, target.z)
      else if (
        abs(pos.x - road(pos.z)) < 33 &&
        abs(target.x - road(target.z)) < 39 &&
        abs(pos.z - target.z) > 10
      ) {
        const d = Math.sign(target.z - pos.z)
        for (let z = pos.z + d * 3; abs(z - target.z) > 3; z += d * 3) c.lineTo(road(z), z)
      }
      c.lineTo(target.x, target.z)
      c.lineCap = 'round'
      c.lineJoin = 'round'
      c.strokeStyle = 'rgba(10, 16, 24, 0.78)'
      c.lineWidth = 6.2 / k
      c.stroke()
      c.strokeStyle = color
      c.lineWidth = 3.0 / k
      c.stroke()
      c.save()
      c.setLineDash([7 / k, 7 / k])
      c.lineDashOffset = -(pulseT * 18) / k
      c.strokeStyle = 'rgba(255, 255, 255, 0.55)'
      c.lineWidth = 1.15 / k
      c.stroke()
      c.restore()
    }
    c.restore()
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    if (big && game.dayNight?.isNight) {
      c.fillStyle = 'rgba(16, 12, 34, 0.22)'
      c.fillRect(-w / 2, -h / 2, w, h)
    }
    // Draw transient focus ring when jumping via quick-focus pill
    if (big && this.focusFlash) {
      const elapsed = (nowMs - this.focusFlash.t0) * 0.001
      if (elapsed > 1.4) {
        this.focusFlash = null
      } else {
        const fx = (this.focusFlash.x - center.x) * k
        const fy = (this.focusFlash.z - center.z) * k
        const p = elapsed / 1.4
        const alpha = (1 - p) * 0.85
        c.save()
        c.strokeStyle = 'rgba(255, 255, 255, ' + alpha.toFixed(3) + ')'
        c.lineWidth = 2.4
        c.beginPath()
        c.arc(fx, fy, 12 + p * 44, 0, TAU)
        c.stroke()
        c.strokeStyle = 'rgba(70, 237, 228, ' + (alpha * 0.75).toFixed(3) + ')'
        c.lineWidth = 1.5
        c.beginPath()
        c.arc(fx, fy, 6 + p * 26, 0, TAU)
        c.stroke()
        c.restore()
      }
    }
    const drawPulseRing = (x, y, colorRgb, baseRadius, phaseOffset, bigMode) => {
      const phase = (pulseT * 0.75 + phaseOffset) % 1
      const ringR = baseRadius + phase * (bigMode ? 17 : 10)
      const alpha = (1 - phase) * (1 - phase) * (bigMode ? 0.68 : 0.52)
      c.beginPath()
      c.arc(x, y, ringR, 0, TAU)
      c.strokeStyle = 'rgba(' + colorRgb + ', ' + alpha.toFixed(3) + ')'
      c.lineWidth = bigMode ? 2.2 : 1.6
      c.stroke()
      // Subtle static halo behind icon
      c.beginPath()
      c.arc(x, y, baseRadius + (bigMode ? 4 : 2.5), 0, TAU)
      c.fillStyle = 'rgba(' + colorRgb + ', 0.22)'
      c.fill()
    }
    const marker = (id, v, color, limit = false, ox = 0, oy = 0, pulseRgb = null, phaseOff = 0) => {
      if (!v || !this.filters.has(id)) return
      let x = k * (v.x - center.x),
        y = k * (v.z - center.z)
      const d = Math.hypot(x, y)
      if (!big && d > w * 0.425) {
        if (!limit) return
        x *= (w * 0.425) / d
        y *= (w * 0.425) / d
      }
      c.save()
      c.rotate(-yaw)
      c.translate(x + ox, y + oy)
      c.rotate(yaw)
      const radius = big ? 12 : 9
      if (pulseRgb) drawPulseRing(0, 0, pulseRgb, radius, phaseOff, big)
      c.beginPath()
      c.arc(0, 0, radius, 0, TAU)
      c.fillStyle = '#0e1722'
      c.fill()
      c.lineWidth = pulseRgb ? 2.1 : 1.65
      c.strokeStyle = color
      c.stroke()
      if (markers[id].naturalWidth)
        c.drawImage(markers[id], -radius * 0.76, -radius * 0.76, radius * 1.52, radius * 1.52)
      c.restore()
    }
    for (let s of sites) marker('flag', s, game.done.includes(s.id) ? '#70767e' : blue)
    for (const vs of VILLAGE_STATIONS) marker('home', vs, '#f5f4ee')
    // Offset Express station badges slightly when village icons are visible so neither is occluded
    const showHome = this.filters.has('home')
    const badgeOx = showHome ? (big ? 11 : 8) : 0
    const badgeOy = showHome ? (big ? -7 : -5) : 0
    for (const st of TRAIN_STATIONS) {
      marker('train', st.pos, st.color, false, st.express ? badgeOx : 0, st.express ? badgeOy : 0)
    }
    if (game.rides?.[0]?.root?.position) marker('horse', game.rides[0].root.position, '#faf5dc')
    for (let v of game.rides?.slice(1) || []) marker('car', v.root.position, 'white')
    for (const ba of BOSS_ARENAS) {
      marker('sword', ba, '#' + ba.color.toString(16).padStart(6, '0'))
    }
    marker('gem', goal, gold, true, 0, 0, '255, 213, 104', 0)
    marker('gem', waypoint, blue, true, 0, 0, '70, 237, 228', 0.45)

    // High-contrast pill labels drawn above terrain/roads/markers with overlap avoidance
    if (big) {
      const placedBoxes = [
        // Avoid covering the top-left .mapTitle block
        { x1: -w / 2, y1: -h / 2, x2: -w / 2 + min(230, w * 0.56), y2: -h / 2 + 88 },
        // Avoid covering bottom quick-focus & zoom controls
        { x1: -w / 2, y1: h / 2 - 58, x2: w / 2, y2: h / 2 },
        // Avoid covering top-right compass badge
        { x1: w / 2 - 58, y1: -h / 2, x2: w / 2, y2: -h / 2 + 56 },
      ]
      const overlaps = (box) => {
        for (let i = 0; i < placedBoxes.length; i++) {
          const b = placedBoxes[i]
          if (box.x1 < b.x2 && box.x2 > b.x1 && box.y1 < b.y2 && box.y2 > b.y1) return true
        }
        return false
      }
      const drawPillLabel = (text, sx, sy, opts) => {
        c.font = opts.font
        const tw = c.measureText(text).width
        const ph = opts.height
        const pw = tw + opts.padX * 2
        const bx1 = sx - pw / 2
        const by1 = sy - ph / 2
        const bx2 = sx + pw / 2
        const by2 = sy + ph / 2
        // Skip off-screen labels
        if (bx2 < -w / 2 || bx1 > w / 2 || by2 < -h / 2 || by1 > h / 2) return
        const box = { x1: bx1 - 3, y1: by1 - 2, x2: bx2 + 3, y2: by2 + 2 }
        if (overlaps(box)) return
        placedBoxes.push(box)
        pillPath(c, bx1, by1, pw, ph, ph / 2)
        c.fillStyle = opts.bg
        c.fill()
        c.lineWidth = 1
        c.strokeStyle = opts.border
        c.stroke()
        c.fillStyle = opts.color
        c.fillText(text, sx, sy + 0.5)
      }
      const waterOpts = {
        font: 'italic 600 10.5px "Barlow Condensed", Inter, sans-serif',
        height: 17,
        padX: 7,
        bg: 'rgba(6, 24, 36, 0.88)',
        border: 'rgba(104, 228, 248, 0.52)',
        color: '#95edff',
      }
      const regionOpts = {
        font: '600 11px "Barlow Condensed", Inter, sans-serif',
        height: 17,
        padX: 7,
        bg: 'rgba(9, 17, 27, 0.84)',
        border: 'rgba(218, 234, 248, 0.28)',
        color: '#f1f7fd',
      }
      // Show water labels first so lakes & river remain unmistakably readable
      for (const wl of WATER_LABELS) {
        drawPillLabel(wl.label, (wl.x - center.x) * k, (wl.z - center.z) * k, waterOpts)
      }
      for (const rl of REGION_LABELS) {
        if (rl.prio > 1 && this.scale < 0.92) continue
        drawPillLabel(rl.label, (rl.x - center.x) * k, (rl.z - center.z) * k, regionOpts)
      }
    }

    // Player arrow with subtle pulsing halo + forward heading cone on full map
    const px = (pos.x - center.x) * k
    const py = (pos.z - center.z) * k
    c.save()
    c.translate(px, py)
    c.rotate(game.yaw - yaw)
    if (big) {
      // Subtle forward view wedge
      const coneR = 28
      const grad = c.createRadialGradient(0, 0, 2, 0, 0, coneR)
      grad.addColorStop(0, 'rgba(70, 237, 228, 0.30)')
      grad.addColorStop(1, 'rgba(70, 237, 228, 0)')
      c.beginPath()
      c.moveTo(0, 0)
      c.arc(0, 0, coneR, -PI / 2 - 0.42, -PI / 2 + 0.42)
      c.closePath()
      c.fillStyle = grad
      c.fill()
    }
    drawPulseRing(0, 0, '70, 237, 228', big ? 11 : 8, 0.2, big)
    c.beginPath()
    c.moveTo(0, -11)
    c.lineTo(8, 9)
    c.lineTo(0, 5)
    c.lineTo(-8, 9)
    c.closePath()
    c.fillStyle = blue
    c.strokeStyle = '#12202d'
    c.lineWidth = 4
    c.stroke()
    c.strokeStyle = 'white'
    c.lineWidth = 1.45
    c.stroke()
    c.fill()
    c.restore()
    if (!big) {
      c.font = 'bold 12px Inter, sans-serif'
      c.fillStyle = 'white'
      c.shadowColor = 'black'
      c.shadowBlur = 4
      c.fillText('N', -sin(yaw) * w * 0.429, -cos(yaw) * w * 0.429)
      c.shadowBlur = 0
    }
  }
}
const abs = Math.abs
