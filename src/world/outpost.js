import * as T from 'three'
import {
  V,
  PI,
  TAU,
  sin,
  cos,
  random,
  group,
  shape,
  box,
  cyl,
  rod,
  gem,
  ball,
  ring,
  canvas,
  glow,
  standard,
  batch,
} from '../core/kit.js'
import { surface, windowMaterial, gust } from '../shaders/surfaces.js'
import { ground } from './terrain.js'
import { length, track, road } from './layout.js'
const timber = 0x603931,
  cream = 0xffdfaa,
  dark = 0x3d2a2a,
  stone = 0x897162,
  gold = 0xe6a342,
  teal = 0x126270,
  red = 0xc93d22
export function outpost(scene, obstacles) {
  const r = random(912),
    staticParts = group(scene),
    lights = [],
    wind = [],
    fire = []
  const plank = surface('wood', 0xb77241, 2),
    glass = windowMaterial(),
    lamp = glow(0xffae35, 3.4)
  function solid(x, z, w, d, h = 6, y = ground(x, z)) {
    obstacles.push(new T.Box3(V(x - w / 2, y - 0.3, z - d / 2), V(x + w / 2, y + h, z + d / 2)))
  }
  function sign(parent, label, x, y, z, w, h, ink = '#ffe9aa') {
    const tex = canvas(512, 128, (c, W, H) => {
      c.fillStyle = '#123442'
      c.fillRect(0, 0, W, H)
      c.strokeStyle = '#efb458'
      c.lineWidth = 6
      c.strokeRect(7, 7, 498, 114)
      c.font = 'bold 73px Georgia'
      c.fillStyle = ink
      c.textAlign = 'center'
      c.fillText(label, 256, 89, 445)
    })
    box(
      parent,
      standard(0xffffff, { map: tex, emissiveMap: tex, emissive: 0x555555 }),
      x,
      y,
      z,
      w,
      h,
      0.12,
    )
  }
  function lantern(p, x, y, z) {
    cyl(p, dark, x, y + 0.32, z, 0.07, 0.29, 0.2, 8)
    cyl(p, lamp, x, y, z, 0.205, 0.18, 0.47, 8)
    cyl(p, dark, x, y - 0.27, z, 0.22, 0.11, 0.13, 8)
    for (let s of [-1, 1]) box(p, timber, x + s * 0.17, y, z + 0.09, 0.035, 0.48, 0.04)
  }
  function flag(p, x, y, z, c) {
    box(p, gold, x, y, z, 1.28, 0.07, 0.09)
    box(p, c, x, y - 1.36, z, 1, 2.7, 0.055)
    for (let s of [-1, 1]) {
      box(p, gold, x + 0.43 * s, y - 1.36, z + 0.04, 0.027, 2.7, 0.03)
      box(p, cream, x + 0.16 * s, y - 1.12, z + 0.05, 0.07, 0.73, 0.03).rotation.z = -s * 0.57
    }
    box(p, cream, x, y - 1.71, z + 0.055, 0.32, 0.32, 0.035).rotation.z = 0.785
    box(p, c, x, y - 1.71, z + 0.08, 0.17, 0.17, 0.035).rotation.z = 0.785
    for (let i = 0; i < 5; i++)
      box(p, c, x - 0.4 + i * 0.2, y - 2.72, z, 0.2, 0.07 + Math.abs(i - 2) * 0.19, 0.055)
  }
  function roof(p, y, w, d, c) {
    for (let s of [-1, 1]) {
      const panel = group(p, 0, y + w * 0.26, 0)
      panel.rotation.z = -s * 0.48
      const a = w * 0.57 + 0.67
      box(panel, c, (s * a) / 2, 0, 0, a, 0.24, d + 1.18)
      for (let i = 1; i < 9; i++) box(panel, c, (s * i * a) / 9, 0.129, 0, 0.08, 0.055, d + 1.2)
      for (let t of [-1, 1]) box(panel, dark, (s * a) / 2, 0, t * (d / 2 + 0.62), a, 0.34, 0.2)
      box(panel, dark, s * a, 0.035, 0, 0.18, 0.36, d + 1.58)
      box(panel, gold, s * a, 0.11, d / 2 + 0.79, 0.23, 0.2, 0.12)
    }
    box(p, timber, 0, y + w * 0.26 + 0.16, 0, 0.32, 0.28, d + 1.73)
  }
  function house(x, z, w, d, floors, angle, color, shop, baseY = ground(x, z)) {
    const p = group(staticParts, x, baseY, z)
    p.rotation.y = angle
    const h = floors * 3.1,
      a = d / 2
    solid(x, z, angle ? d : w, angle ? w : d, h + 1, baseY)
    box(p, cream, 0, h / 2, 0, w, h, d)
    box(p, stone, 0, 0.32, 0, w + 0.24, 0.68, d + 0.22)
    // Deep stone plinth skirt prevents floating corners on sloped terrain
    box(p, stone, 0, -0.78, 0, w + 0.3, 1.6, d + 0.28)
    for (let s of [-1, 1]) {
      for (let t of [-1, 1]) box(p, timber, s * w * 0.486, h / 2, t * d * 0.493, 0.29, h + 0.17, 0.27)
      box(p, timber, s * w * 0.502, h / 2, 0, 0.17, h, 0.19)
      for (let i = 0; i < floors; i++) {
        box(p, timber, 0, i * 3.1 + 0.57, 0, w + 0.24, 0.24, d + 0.21)
        for (let k of [-1, 1]) {
          const side = group(p, s * w * 0.505, i * 3.1 + 1.8, k * d * 0.235)
          side.rotation.y = (s * PI) / 2
          windowFrame(side, 0, 0, 0)
        }
        windowFrame(p, s * w * 0.296, i * 3.1 + 1.8, a + 0.03)
        box(p, timber, s * w * 0.166, i * 3.1 + 1.54, a + 0.06, 0.18, 3.1, 0.2)
      }
    }
    function windowFrame(parent, x, y, z) {
      box(parent, timber, x, y, z, 1.53, 1.69, 0.115)
      box(parent, glass, x, y, z + 0.076, 1.22, 1.37, 0.1)
      box(parent, timber, x, y, z + 0.144, 0.068, 1.48, 0.048)
      box(parent, timber, x, y + 0.18, z + 0.144, 1.33, 0.082, 0.05)
      box(parent, plank, x, y - 0.84, z + 0.08, 1.71, 0.14, 0.33)
    }
    box(p, plank, 0, 1.24, a + 0.08, 1.41, 2.48, 0.18)
    for (let j of [0.36, 2.14]) box(p, dark, 0, j, a + 0.195, 1.46, 0.13, 0.065)
    ball(p, gold, 0.46, 1.28, a + 0.22, 0.08)
    for (let i = 0; i < 8; i++)
      box(p, plank, 0, h + w * 0.016 * i, 0, w * (1 - i / 8), w * 0.032 * (i + 1), d)
    box(p, timber, 0, h, 0, w + 0.17, 0.24, d + 0.22)
    box(p, timber, 0, h + w * 0.1, a + 0.05, 0.22, w * 0.43, 0.18)
    roof(p, h, w, d, color)
    box(p, stone, -w * 0.28, h + 0.5, -1, 0.91, 3, 0.88)
    box(p, dark, -w * 0.28, h + 2, -1, 1.13, 0.34, 1.08)
    if (shop) {
      for (let i = 0; i < 9; i++)
        box(
          p,
          i % 2 ? cream : color,
          -w * 0.4 + i * w * 0.1,
          2.83,
          a + 0.99,
          w * 0.101,
          0.13,
          2.23,
        ).rotation.x = 0.23
      for (let s of [-1, 1]) {
        box(p, timber, s * w * 0.43, 1.3, a + 1.96, 0.15, 2.66, 0.15)
        lantern(p, s * w * 0.35, 2.23, a + 1.86)
      }
      sign(p, shop, 0, 3.65, a + 0.23, 3.6, 0.84)
      flag(p, w * 0.48, 5.4, a + 0.4, teal)
    }
  }
  for (let [x, z, w, d, n, a, c, l, by] of [
    [-10.2, 86, 8, 6, 2, 1, 0x913d28, 'FORGE'],
    [-10.4, 62.6, 9, 7, 2, 1, 0x245462, 'FIRSTIA'],
    [-11.7, 50.5, 8, 6, 1, 1, 0xae4023],
    [-16, 35, 10, 8, 2, 1, 0x31485d],
    [10, 91, 7, 6, 2, -1, 0x405161, 'INN'],
    [8.8, 69, 8, 5, 1, -1, 0x823828, 'RAILWAY', 0.56],
    [24, 65, 8, 6, 2, -1, 0x2b4a58],
    [21, 79, 7, 6, 2, 0, 0xa3462b],
    [-10, 105, 8, 6, 1, 1, 0xa34732],
    [10, 107, 8, 7, 2, -1, 0xa64936],
    [-19, 85, 7, 6, 2, 0, 0x245865],
    [-20, 103, 6, 7, 2, 0, 0x284f5c],
    [8, 47, 6, 6, 1, -1, 0x7f3c26, 'STABLES'],
    [-11, -65, 9, 7, 2, 1, 0x215967, 'GARAGE'],
    [21, -202, 8, 7, 2, -1, 0x2d5660, 'CROSSING'],
    [-10, -194, 7, 7, 1, 1, 0xb03d23],
  ])
    house(x, z, w, d, n, (a * PI) / 2, c, l, by)
  // Station clock tower and copper cupola seated flush on the station apron deck.
  const towerY = Math.max(0.56, ground(9.2, 75.4))
  const tower = group(staticParts, 9.2, towerY, 75.4)
  solid(9.2, 75.4, 3.65, 3.65, 14, towerY)
  box(tower, cream, 0, 5.27, 0, 3.6, 10.55, 3.6)
  for (let i = 0; i < 4; i++) {
    const f = group(tower)
    f.rotation.y = (i * PI) / 2
    box(f, timber, -1.74, 5.4, 1.73, 0.26, 10.8, 0.25)
    box(f, glass, 0, 4.5, 1.8, 0.86, 2.9, 0.08)
    ring(f, timber, 0, 8.52, 1.89, 1.34, 0.17)
    cyl(f, 0xffe6ac, 0, 8.52, 1.89, 1.3, 1.3, 0.1, 32).rotation.x = PI / 2
    for (let j = 0; j < 12; j++)
      box(
        f,
        dark,
        1.07 * sin((j * PI) / 6),
        8.52 + 1.07 * cos((j * PI) / 6),
        1.96,
        0.066,
        0.18,
        0.07,
      ).rotation.z = (-j * PI) / 6
    rod(f, dark, [0, 8.52, 2], [0.42, 9.36, 2], 0.05)
    rod(f, dark, [0, 8.52, 2], [-0.62, 8.24, 2], 0.074)
  }
  for (let h of [1, 6.6, 10.3]) box(tower, timber, 0, h, 0, 4, 0.42, 4)
  cyl(tower, teal, 0, 12.76, 0, 0.25, 3.37, 4.83, 4).rotation.y = 0.785
  cyl(tower, gold, 0, 15.83, 0, 0.035, 0.19, 2)
  ball(tower, gold, 0, 15.15, 0, 0.31)
  // Bunting, telegraph poles, embroidered road standards and timber fencing.
  for (let z of [76, 60, 40, 98]) {
    const poleY = {}
    for (let s of [-1, 1]) {
      const x = 4.72 * s
      const py = ground(x, z)
      poleY[s] = py
      cyl(staticParts, timber, x, py + 2.6, z, 0.105, 0.19, 5.4)
      cyl(staticParts, gold, x, py + 5.47, z, 0, 0.23, 0.43)
      box(staticParts, timber, x - s * 0.43, py + 4.62, z, 1.19, 0.14, 0.16)
      if (z !== 40) flag(staticParts, x - s * 0.71, py + 4.48, z, s === 1 ? red : teal)
      lantern(staticParts, x, py + 2.21, z + 0.18)
    }
    function cord(i) {
      const t = i / 15
      const base = poleY[-1] * (1 - t) + poleY[1] * t
      return [-4.72 + t * 9.44, base + 5.24 - 0.53 * sin(PI * t), z]
    }
    for (let i = 0; i < 15; i++) {
      rod(staticParts, dark, cord(i), cord(i + 1), 0.02)
      const [x, y] = cord(i + 0.5)
      cyl(staticParts, [teal, red, gold, cream][i % 4], x, y - 0.29, z, 0.26, 0.01, 0.57, 3).scale.z =
        0.045
    }
  }
  for (let s of [-1, 1])
    for (let z of [
      80, 82, 57, 59, 50, 48, 46, 44, 42, 38, 36, 34, 32, 30, 28, 26, 24, 22, 20, 18, 16, 14,
    ]) {
      let x = s * 4.88 + (z < 25 ? -1 : 0)
      const fy = ground(x, z)
      box(staticParts, timber, x, fy + 0.55, z, 0.22, 1.46, 0.24)
      box(staticParts, gold, x, fy + 1.17, z, 0.235, 0.07, 0.25)
      for (let y of [0.44, 0.95]) box(staticParts, plank, x, fy + y, z - 1, 0.12, 0.15, 2.2)
    }
  for (let [x, z] of [
    [-4.25, 78],
    [4.45, 86],
    [-4, 61],
    [5.4, 58],
    [-5, 87],
    [-5, 82],
  ]) {
    const by = ground(x, z)
    for (let i = 0; i < 3; i++) {
      const g = group(
        staticParts,
        x + (i === 2 ? 0.48 : 0),
        by + (i === 2 ? 1.0 : 0),
        z + (i === 1 ? 0.94 : 0),
      )
      cyl(g, plank, 0, 0.5, 0, 0.437, 0.44, 1, 12)
      for (let h of [0.12, 0.79, 0.97]) cyl(g, dark, 0, h, 0, 0.46, 0.46, 0.08, 12)
    }
  }
  for (let [x, z] of [
    [-16, 14],
    [27, -29],
    [-46, -96],
    [36, -142],
  ]) {
    const wy = ground(x, z)
    const g = group(staticParts, x, wy, z)
    // Deep flared stone foundation skirt prevents floating edges on hilly terrain
    cyl(g, stone, 0, -1.35, 0, 3.25, 3.9, 3.1, 12)
    cyl(g, cream, 0, 6, 0, 1.55, 3.36, 13)
    cyl(g, red, 0, 14.6, 0, 0, 2.85, 4.5)
    for (let h of [3, 6, 9, 12]) cyl(g, timber, 0, h, 0, 3.57 - h * 0.147, 3.57 - h * 0.147, 0.28)
    const fan = group(scene, x, wy + 11.6, z + 2.46)
    for (let i = 0; i < 4; i++) {
      const wing = group(fan)
      wing.rotation.z = (i * PI) / 2
      box(wing, timber, 0, 3.62, 0, 0.19, 7.25, 0.21)
      box(wing, cream, 0.7, 4.8, 0, 1.29, 4.9, 0.11)
      box(wing, red, 0.7, 6.9, 0.06, 1.33, 0.64, 0.12)
    }
    ball(fan, dark, 0, 0, 0, 0.53)
    wind.push(fan)
    solid(x, z, 4.6, 4.6, 13)
  }
  // Rail viaduct decks and piers are now unified cleanly inside RailwayBuilder.js
  for (let z of [72, -204, -352]) {
    const x = z === -352 ? -1 : 9.4
    const minG = Math.min(ground(x, z), ground(x, z - 9.5), ground(x, z + 9.5))
    const platH = Math.max(0.62, 0.56 - (minG - 0.5))
    box(staticParts, stone, x, 0.56 - platH * 0.5, z, 3.41, platH, 19)
    for (let j of [-7, 7]) {
      box(staticParts, timber, x, 2.2, z + j, 0.22, 4.5, 0.22)
      lantern(staticParts, x, 3.61, z + j)
    }
  }
  for (let j = 0; j < 15; j++)
    box(staticParts, plank, 2.3, 0.08 + j * 0.061, -195 - j * 0.7, 4, 0.17 + j * 0.12, 0.78)
  for (let z = -234; z >= -330; z -= 2) {
    const x = road(z),
      q = group(staticParts, x, 0, z)
    q.rotation.y = Math.atan((road(z + 1) - road(z - 1)) / 2)
    box(q, stone, 0, -0.43, 0, 9.16, 0.92, 2.41)
    if (z % 10 === 0) box(q, stone, 0, -5.5, 0, 7.7, 10, 1.95)
    if (z === -234 || z === -330) box(q, stone, 0, -1.2, 0, 10.4, 2.4, 2.8)
    for (let s of [-1, 1]) {
      box(q, 0x756052, s * 4.47, 0.68, 0, 0.123, 0.22, 2.4)
      box(q, dark, s * 4.47, 0.314, 0, 0.135, 0.739, 0.141)
    }
  }
  // Arena and paired watch fires.
  const ruins = group(staticParts, -27, 0, -366)
  cyl(ruins, 0x8c7567, 0, 0.017, 0, 21, 21, 0.16, 56)
  for (let rad of [5, 14, 19]) ring(ruins, gold, 0, 0.106, 0, rad, 0.076, 72).rotation.x = PI / 2
  for (let j = 0; j < 20; j++) {
    if (j % 5 === 0) continue
    const a = (j * TAU) / 20,
      x = 21 * sin(a),
      z = 21 * cos(a),
      h = r(4, 14)
    cyl(ruins, stone, x, h / 2, z, 1.05, 1.43, h, 8)
    for (let y of [0.55, h - 0.45]) box(ruins, dark, x, y, z, 3.1, 1, 3.1)
    solid(x - 27, z - 366, 2.35, 2.35, h)
    if (j % 5 === 2) box(ruins, stone, x, h + 0.5, z, 8, 1.21, 2.68).rotation.y = a
  }
  for (let [x, z] of [
    [-4.9, 72],
    [-32, -350],
    [-22, -350],
    [5.67, -202],
  ]) {
    const fy = ground(x, z)
    cyl(staticParts, timber, x, fy + 0.73, z, 0.27, 0.35, 1.5)
    cyl(staticParts, dark, x, fy + 1.56, z, 0.53, 0.26, 0.44)
    cyl(staticParts, glow(0xff7d24, 3.2), x, fy + 1.92, z, 0.12, 0.34, 0.52, 7)
    const l = new T.PointLight(0xff8022, 6, 6)
    l.position.set(x, fy + 2.17, z)
    scene.add(l)
    fire.push(l)
  }
  batch(staticParts, 110)
  return { wind, fire }
}
