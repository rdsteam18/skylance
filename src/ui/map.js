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
const TRAIN_STATIONS = [
  { pos: V(13, 0, 72), color: 'white', express: false },
  { pos: V(VILLAGE_STATIONS[0].x, 0, VILLAGE_STATIONS[0].z), color: gold, express: true },
  { pos: V(VILLAGE_STATIONS[1].x, 0, VILLAGE_STATIONS[1].z), color: gold, express: true },
  { pos: V(VILLAGE_STATIONS[2].x, 0, VILLAGE_STATIONS[2].z), color: gold, express: true },
  { pos: ramp, color: 'white', express: false },
  { pos: V(2, 0, -354), color: 'white', express: false },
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
function raster(blocks) {
  const base = document.createElement('canvas')
  base.width = W * S
  base.height = H * S
  const c = base.getContext('2d')
  c.scale(S, S)
  c.translate(-x0, -z0)
  c.fillStyle = '#111c26'
  c.fillRect(x0, z0, W, H)
  const nx = Math.ceil(W / STEP)
  const nz = Math.ceil(H / STEP)
  const heights = new Float32Array(nx * nz)
  const isLand = new Uint8Array(nx * nz)
  heights.fill(-9)
  for (let j = 0; j < nz; j++) {
    const z = z0 + j * STEP
    const maxLandX = coast(z) - 3
    const maxSampleX = Math.min(x0 + W, maxLandX + 18)
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * STEP
      if (x >= maxSampleX) break
      const idx = i + j * nx
      const h = ground(x, z)
      heights[idx] = h
      if (x < maxLandX && h >= WATER_Y) {
        isLand[idx] = 1
        const v = 53 + Math.floor((h + noise(x * 1.27, z * 1.27) * 9 + 6) / 2.4) * 3
        c.fillStyle = 'rgb(' + [v, v + 8, v + 13] + ')'
        c.fillRect(x, z, STEP + 0.12, STEP + 0.12)
      } else if (h < WATER_Y) {
        // Distinguish inland swimmable lakes, river, and coastal shallows from deep ocean
        const shallow = clamp((h + 5.6) / 3.95, 0, 1)
        const rCol = Math.round(17 + shallow * 12)
        const gCol = Math.round(30 + shallow * 38)
        const bCol = Math.round(42 + shallow * 46)
        c.fillStyle = 'rgb(' + rCol + ',' + gCol + ',' + bCol + ')'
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
          c.fillStyle = 'rgba(122, 224, 240, 0.42)'
          c.fillRect(x, z, STEP + 0.1, STEP + 0.1)
        }
      } else if (!isLand[idx - 1] || !isLand[idx + 1] || !isLand[idx - nx] || !isLand[idx + nx]) {
        c.fillStyle = 'rgba(196, 214, 198, 0.28)'
        c.fillRect(x, z, STEP + 0.1, STEP + 0.1)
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
  for (let p of paths) path(p, p === paths[0] ? 8 : 5, '#202a35')
  for (let p of paths) path(p, p === paths[0] ? 5 : 2.9, '#bfc4c4')
  for (let b of blocks) {
    const w = b.max.x - b.min.x,
      d = b.max.z - b.min.z
    if (w < 1) continue
    c.fillStyle = '#818586'
    c.fillRect(b.min.x, b.min.z, w, d)
    c.strokeStyle = '#222831'
    c.lineWidth = 0.65
    c.strokeRect(b.min.x, b.min.z, w, d)
  }
  // Tidewatch Harbor ocean pier & Moonlit Sea Shrine causeway footprints
  c.fillStyle = '#8b623f'
  c.fillRect(74, -87.2, 70, 4.4)
  c.fillStyle = '#5c5358'
  c.fillRect(85.4, -248, 5.2, 23)
  const line = rail.getSpacedPoints(300).map((p) => [p.x, p.z])
  path(line, 3, '#151d26')
  path(line, 1.3, '#eee', [1, 3])
  // Frontier Express passenger railway connecting all 3 villages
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
  path(expr, 2.4, '#1c2430')
  path(expr, 1.1, '#ffd568', [2, 3])
  for (const ba of BOSS_ARENAS) {
    c.beginPath()
    c.arc(ba.x, ba.z, ba.id === 'tombguard' ? 19 : 14, 0, TAU)
    c.strokeStyle = '#' + ba.color.toString(16).padStart(6, '0')
    c.lineWidth = 2.6
    c.stroke()
  }
  // Firstia Grand Town cobblestone plaza footprint
  c.fillStyle = '#5c6066'
  c.fillRect(-31, 56, 34, 32)
  c.beginPath()
  c.arc(-14, 72, 4.2, 0, TAU)
  c.fillStyle = '#3ec6e8'
  c.fill()
  // 31-house western village footprint & connecting road
  c.fillStyle = '#5b6c46'
  c.fillRect(-310, -120, 180, 180)
  c.strokeStyle = '#9e8b69'
  c.lineWidth = 4
  c.beginPath()
  c.moveTo(-220, -120)
  c.lineTo(-220, -152)
  c.stroke()
  // Castle Stage 1 moat, walls & south drawbridge footprint
  c.fillStyle = '#26485c'
  c.fillRect(-283, -288, 126, 136)
  c.fillStyle = '#6f7378'
  c.fillRect(-272, -277, 104, 114)
  c.fillStyle = '#9e825a'
  c.fillRect(-223.6, -163.5, 7.2, 13)
  // Frontier Keep footprint
  c.fillStyle = '#7e7869'
  c.fillRect(-344, 42, 48, 48)
  return base
}
export class TacticalMap {
  filters = new Set(Object.keys(types))
  scale = 1
  offset = V()
  countEls = {}
  constructor(game) {
    this.game = game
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
    map.style.touchAction = 'none'
    const tooltip = document.createElement('div')
    tooltip.id = 'mapTip'
    tooltip.style.pointerEvents = 'none'
    tooltip.hidden = true
    map.parentElement.append(tooltip)
    const getScale = (b) => this.worldScale || min(b.width / VIEW_W, b.height / VIEW_H) * this.scale
    const clampOffset = () => {
      this.offset.x = clamp(this.offset.x, x0 - VIEW_CENTER_X, x0 + W - VIEW_CENTER_X)
      this.offset.z = clamp(this.offset.z, z0 - VIEW_CENTER_Z, z0 + H - VIEW_CENTER_Z)
    }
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
        const nextScale = clamp(this.scale * Math.exp(-e.deltaY * 0.0017), 0.78, 6)
        const baseK = min(b.width / VIEW_W, b.height / VIEW_H)
        const nextK = baseK * nextScale
        this.scale = nextScale
        this.worldScale = nextK
        this.offset.x = wx - VIEW_CENTER_X - (e.clientX - b.left - b.width / 2) / nextK
        this.offset.z = wz - VIEW_CENTER_Z - (e.clientY - b.top - b.height / 2) / nextK
        clampOffset()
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
        this.scale = clamp(pinch.scale * (dist / pinch.dist), 0.78, 6)
        this.worldScale = min(b.width / VIEW_W, b.height / VIEW_H) * this.scale
        this.offset.x = pinch.orig.x - (midX - pinch.midX) / k
        this.offset.z = pinch.orig.z - (midY - pinch.midY) / k
        clampOffset()
        return
      }
      if (!start) {
        findPoint(e)
        return
      }
      const b = map.getBoundingClientRect()
      const k = getScale(b)
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 5) start.moved = true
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
      this.scale = 1
      this.offset.set(0, 0, 0)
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
  paint(big = false) {
    const game = this.game,
      canvas = big ? this.full : this.mini,
      { pos, cam, goal, waypoint } = game
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    if (canvas.width !== w * 2 || canvas.height !== h * 2) {
      canvas.width = w * 2
      canvas.height = h * 2
    }
    const c = canvas.getContext('2d'),
      k = big ? min(w / VIEW_W, h / VIEW_H) * this.scale : w / 102
    if (big) {
      this.worldScale = k
      this.syncLegendCounts()
    }
    const center = big
        ? V(VIEW_CENTER_X + this.offset.x, 0, VIEW_CENTER_Z + this.offset.z)
        : pos,
      yaw = big ? 0 : cam.yaw
    c.setTransform(2, 0, 0, 2, w, h)
    c.fillStyle = '#15212b'
    c.fillRect(-w / 2, -h / 2, w, h)
    c.save()
    c.rotate(-yaw)
    c.scale(k, k)
    c.translate(-center.x, -center.z)
    c.drawImage(this.base, x0, z0, W, H)
    c.strokeStyle = '#e3ebff12'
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
      c.strokeStyle = '#141420ad'
      c.lineWidth = 5.8 / k
      c.stroke()
      c.strokeStyle = color
      c.lineWidth = 3.1 / k
      c.stroke()
    }
    c.restore()
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    if (big) {
      for (let [label, x, z] of [
        ['GOLDEN PLAINS', -68, 7],
        ['FIRSTIA OUTPOST', -12, 92],
        ['WEST VILLAGE', -220, -30],
        ['ROYAL CASTLE', -220, -220],
        ['FRONTIER KEEP', -320, 66],
        ['AETHERWIND MILL', -72, -155],
        ['TIDEWATCH HARBOR', 68, -104],
        ['ANCIENT RUINS', -27, -395],
        ['SUNKEN GORGE', -96, -230],
        ['MOONLIT SHRINE', 88, -280],
        ['RABITUZA CITADEL', -85, -330],
        ['ASHFALL VALLEY ☠', -380, -140],
        ['COASTAL ROAD', 86, -117],
        ['RAILWAY BRIDGE', -15, -278],
      ]) {
        c.font = '600 12px "Barlow Condensed"'
        c.fillStyle = '#e5edf4da'
        c.fillText(label, (x - center.x) * k, (z - center.z) * k)
      }
      c.font = 'italic 600 10.5px "Barlow Condensed"'
      c.lineWidth = 2.6
      c.strokeStyle = 'rgba(10, 20, 28, 0.72)'
      c.fillStyle = '#7bdaf0c8'
      for (let [label, x, z] of [
        ['EMERALD LAKE', -56, -54],
        ['AZURE LAKE', 44, -6],
        ['SILVER RIVER', 102, -24],
      ]) {
        const sx = (x - center.x) * k
        const sy = (z - center.z) * k
        c.strokeText(label, sx, sy)
        c.fillText(label, sx, sy)
      }
      if (game.dayNight?.isNight) {
        c.fillStyle = 'rgba(20, 12, 38, 0.22)'
        c.fillRect(-w / 2, -h / 2, w, h)
      }
    }
    const marker = (id, v, color, limit = false, ox = 0, oy = 0) => {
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
      c.beginPath()
      c.arc(0, 0, radius, 0, TAU)
      c.fillStyle = '#101923'
      c.fill()
      c.lineWidth = 1.65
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
    marker('horse', game.rides[0].root.position, '#faf5dc')
    for (let v of game.rides.slice(1)) marker('car', v.root.position, 'white')
    for (const ba of BOSS_ARENAS) {
      marker('sword', ba, '#' + ba.color.toString(16).padStart(6, '0'))
    }
    marker('gem', goal, gold, true)
    marker('gem', waypoint, blue, true)
    c.save()
    c.translate((pos.x - center.x) * k, (pos.z - center.z) * k)
    c.rotate(game.yaw - yaw)
    c.beginPath()
    c.moveTo(0, -11)
    c.lineTo(8, 9)
    c.lineTo(0, 5)
    c.lineTo(-8, 9)
    c.closePath()
    c.fillStyle = blue
    c.strokeStyle = '#172532'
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
