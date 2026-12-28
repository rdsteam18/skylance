import { V, min, max, clamp, PI, TAU, cos, sin, distance } from '../core/kit.js'
import { paths, rail, road, coast, sites, arena, ramp, spawn } from '../world/layout.js'
import { BOSS_ARENAS } from '../world/WorldExpansion.js'
import { VILLAGE_STATIONS } from '../world/VillageArchitect.js'
import { ground, noise } from '../world/terrain.js'
import { icon } from './icons.js'
const types = {
  gem: ['Story objective', 1],
  horse: ['Stables', 1],
  car: ['Garage', 2],
  train: ['Train station', 4],
  flag: ['Side activities', 6],
  sword: ['Boss arena', 4],
  home: ['Village / Camp', 3],
}
const gold = '#ffd568',
  blue = '#46ede4'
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
  S = 3
function raster(blocks) {
  const base = document.createElement('canvas')
  base.width = W * S
  base.height = H * S
  const c = base.getContext('2d')
  c.scale(S, S)
  c.translate(-x0, -z0)
  c.fillStyle = '#111c26'
  c.fillRect(x0, z0, W, H)
  for (let z = z0; z < z0 + H; z += 2) {
    for (let x = x0; x < coast(z) - 3; x += 2) {
      const h = ground(x, z)
      if (h < -1.65) continue
      const v = 53 + Math.floor((h + noise(x * 1.27, z * 1.27) * 9 + 6) / 2.4) * 3
      c.fillStyle = 'rgb(' + [v, v + 8, v + 13] + ')'
      c.fillRect(x, z, 2.1, 2.1)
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
  // Castle Stage 1 moat & walls footprint
  c.fillStyle = '#26485c'
  c.fillRect(-283, -288, 126, 136)
  c.fillStyle = '#6f7378'
  c.fillRect(-272, -277, 104, 114)
  // Frontier Keep footprint
  c.fillStyle = '#7e7869'
  c.fillRect(-344, 42, 48, 48)
  return base
}
export class TacticalMap {
  filters = new Set(Object.keys(types))
  scale = 1
  offset = V()
  constructor(game) {
    this.game = game
    this.base = raster(game.blocks)
    this.mini = document.getElementById('minimap')
    this.full = document.getElementById('fullmap')
    const legend = document.getElementById('legend')
    for (let [id, [title, count]] of Object.entries(types)) {
      const btn = document.createElement('button')
      btn.innerHTML = icon(id) + '<span>' + title + '</span><b>' + count + '</b>'
      btn.onclick = () => {
        if (this.filters.has(id)) this.filters.delete(id)
        else this.filters.add(id)
        btn.classList.toggle('off', !this.filters.has(id))
      }
      legend.append(btn)
    }
    const map = this.full
    const tooltip = document.createElement('div')
    tooltip.id = 'mapTip'
    tooltip.hidden = true
    map.parentElement.append(tooltip)
    const findPoint = (e) => {
      const b = map.getBoundingClientRect(),
        k = this.worldScale || 1
      const x = (e.clientX - b.left - b.width / 2) / k - 115 + this.offset.x
      const z = (e.clientY - b.top - b.height / 2) / k - 139 + this.offset.z
      const nearest = sites
        .filter((p) => this.filters.has('flag') && distance(p, { x, z }) * k < 14)
        .sort((l, r) => distance(l, { x, z }) - distance(r, { x, z }))[0]
      tooltip.hidden = !nearest
      if (nearest) {
        tooltip.textContent =
          nearest.name +
          ' · ' +
          (game.done.includes(nearest.id)
            ? 'Complete'
            : {
                horse: 'Horse trial',
                car: 'Car trial',
                bike: 'Bike trial',
                smash: 'Demolition',
                bounty: 'Elite hunt',
                vista: 'Drone scan',
              }[nearest.id])
        tooltip.style.left = clamp(e.clientX - b.left, 108, b.width - 108) + 'px'
        tooltip.style.top = max(48, e.clientY - b.top - 20) + 'px'
      }
      return nearest || { x, z }
    }
    map.onpointerleave = () => (tooltip.hidden = true)
    let start
    map.onwheel = (e) => {
      this.scale = clamp(this.scale * Math.exp(-e.deltaY * 0.0017), 0.78, 6)
    }
    map.onpointerdown = (e) => {
      map.setPointerCapture(e.pointerId)
      start = { x: e.clientX, y: e.clientY, orig: this.offset.clone() }
    }
    map.onpointermove = (e) => {
      if (!start) {
        findPoint(e)
        return
      }
      this.offset.x = start.orig.x - (e.clientX - start.x) / this.worldScale
      this.offset.z = start.orig.z - (e.clientY - start.y) / this.worldScale
    }
    map.onpointerup = (e) => {
      if (start && Math.hypot(start.x - e.clientX, start.y - e.clientY) < 5) {
        const { x, z } = findPoint(e)
        game.waypoint = V(x, ground(x, z), z)
        game.sound.play('clear')
      }
      start = null
    }
    map.onpointercancel = () => (start = null)
    document.getElementById('clear').onclick = () => (game.waypoint = null)
    document.getElementById('center').onclick = () => {
      this.scale = 1
      this.offset.set(0, 0, 0)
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
      k = big ? min(w / 560, h / 624) * this.scale : w / 102
    if (big) this.worldScale = k
    const center = big ? V(-115 + this.offset.x, 0, -139 + this.offset.z) : pos,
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
    for (let n = -640; n <= 300; n += 40) {
      c.beginPath()
      c.moveTo(n, -510)
      c.lineTo(n, 255)
      c.moveTo(-640, n)
      c.lineTo(266, n)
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
        ['COASTAL ROAD', 86, -117],
        ['RAILWAY BRIDGE', -15, -278],
      ]) {
        c.font = '600 12px "Barlow Condensed"'
        c.fillStyle = '#e5edf4da'
        c.fillText(label, (x - center.x) * k, (z - center.z) * k)
      }
      if (game.dayNight?.isNight) {
        c.fillStyle = 'rgba(20, 12, 38, 0.22)'
        c.fillRect(-w / 2, -h / 2, w, h)
      }
    }
    const marker = (id, v, color, limit = false) => {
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
      c.translate(x, y)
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
    marker('train', V(13, 0, 72), 'white')
    marker('train', V(-72, 0, -135), '#ffd568')
    marker('train', V(68, 0, -85), '#ffd568')
    marker('train', ramp, 'white')
    marker('train', V(2, 0, -354), 'white')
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
