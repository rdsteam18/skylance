import * as T from 'three'
import { V, sin, cos, hypot, smoothstep, clamp, min, max, abs } from '../core/kit.js'
export const spawn = V(0, 0, 88),
  stable = V(1.9, 0, 52),
  garage = V(0, 0, -62),
  ramp = V(1.5, 0, -204),
  arena = V(-27, 0, -366)
export const bounds = { left: -202, right: 164, top: -438, bottom: 164 }
export const coast = (z) =>
  124 + sin(z * 0.032) * 13 + cos(z * 0.068) * 7 - 90 * Math.exp(-(((z + 279) / 32) ** 2))
export const road = (z) =>
  z > 45
    ? 0
    : z > -62
      ? -15 * sin(((45 - z) * Math.PI) / 107) ** 2
      : z > -210
        ? -6 * sin(((z + 62) * Math.PI) / 148) ** 2
        : -44 * smoothstep(-z, 210, 355)
export const paths = [
  Array.from({ length: 299 }, (_, i) => [road(160 - i * 2), 160 - i * 2]),
  [
    [-192, 66],
    [-54, 66],
    [-19, 73],
    [0, 73],
    [31, 73],
    [61, 55],
    [75, 23],
    [79, -25],
    [61, -78],
    [48, -125],
    [60, -172],
    [48, -208],
    [0, -211],
    [-50, -193],
    [-99, -143],
    [-112, -81],
    [-96, -12],
    [-54, 66],
  ],
  [
    [-112, -81],
    [-75, -65],
    [0, -62],
    [61, -78],
  ],
  [
    [-96, -12],
    [-52, -12],
    [-14, -12],
    [79, -25],
  ],
  [
    [-178, -300],
    [-119, -296],
    [-62, -326],
    [-44, -348],
    [-27, -366],
    [43, -365],
    [91, -390],
  ],
  [
    [-25, 122],
    [-25, 37],
    [0, 37],
    [29, 37],
    [29, 116],
    [0, 116],
    [-25, 116],
  ],
  [
    [-25, 97],
    [29, 97],
  ],
  [
    [-25, 56],
    [29, 56],
  ],
]
export const rail = new T.CatmullRomCurve3(
  [
    [13, 105],
    [13, 33],
    [13, -65],
    [13, -195],
    [10, -247],
    [6, -300],
    [3, -351],
    [8, -392],
    [44, -403],
    [76, -344],
    [60, -264],
    [91, -169],
    [96, -15],
    [83, 102],
    [50, 134],
    [23, 130],
  ].map(([x, z]) => V(x, 0.62, z)),
  true,
)
export const length = rail.getLength()
export function track(m) {
  return rail.getPointAt((((m % length) + length) % length) / length)
}
export function trackM(z) {
  let l = 0,
    h = length * 0.51
  for (let i = 0; i < 18; i++) {
    const m = (l + h) / 2
    if (track(m).z > z) l = m
    else h = m
  }
  return l
}
export function lineDist(x, z, line) {
  let best = Infinity
  for (let i = 1; i < line.length; i++) {
    const [a, b] = line[i - 1],
      [c, d] = line[i],
      dx = c - a,
      dz = d - b
    const t = clamp(((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1), 0, 1)
    best = min(best, (x - a - dx * t) ** 2 + (z - b - dz * t) ** 2)
  }
  return Math.sqrt(best)
}
export const lanes = paths.slice(1)
export const trailD = (x, z) => min(...lanes.map((l) => lineDist(x, z, l)))
export const sites = [
  {
    id: 'horse',
    name: 'Prairie gallop',
    x: -2,
    z: 34,
    points: [
      [-12, 7],
      [-15, -12],
      [-9, -32],
      [-1, -54],
    ],
  },
  {
    id: 'car',
    name: 'Coast sprint',
    x: 0,
    z: -79,
    points: [
      [-4, -107],
      [-6, -141],
      [-3, -170],
      [0, -193],
    ],
  },
  {
    id: 'bike',
    name: 'Saltwind circuit',
    x: 18,
    z: -67,
    points: [
      [50, -76],
      [65, -61],
      [78, -25],
      [76, 19],
      [60, 55],
    ],
  },
  { id: 'smash', name: 'Cursed stone', x: -39, z: -12 },
  { id: 'bounty', name: 'Ashen ronin', x: 39, z: 24 },
  { id: 'vista', name: 'Bridge overlook', x: -45, z: -269 },
]
