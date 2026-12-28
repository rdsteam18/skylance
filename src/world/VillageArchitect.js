import * as T from 'three'
import { box, cyl, group, glow, V, PI } from '../core/kit.js'
import { buildEnterableHouse } from './ArchitectureBuilder.js'
import { floorAt } from './terrain.js'

export const VILLAGE_STATIONS = Object.freeze([
  { id: 'firstia', name: 'Firstia Outpost', x: -12, z: 74 },
  { id: 'aetherwind', name: 'Aetherwind Timber Mill', x: -72, z: -135 },
  { id: 'tidewatch', name: 'Tidewatch Harbor', x: 68, z: -85 },
])

/**
 * Builds the 3 distinct villages with 100% enterable furnished houses, hinged
 * [F] doors, lootable food chests, and unique cultural landmarks:
 *   1. Firstia Outpost (already populated with 2 enterable cottages)
 *   2. Aetherwind Timber Mill (cedar cabins, spinning waterwheel, lumber yard)
 *   3. Tidewatch Harbor (coastal white villas, wooden ocean pier, lighthouse beacon)
 */
export function buildRegionalVillages(scene, blocks) {
  const houses = []
  const animProps = []

  // --- Village 1: Firstia Outpost ---
  houses.push(buildEnterableHouse(scene, blocks, -16.2, 75.5, PI * 0.5, 'firstia_cottage'))
  houses.push(buildEnterableHouse(scene, blocks, 16.5, 54.0, -PI * 0.5, 'east_lodge'))

  // --- Village 2: Aetherwind Timber Mill (Forest & Waterwheel) ---
  const awX = -72,
    awZ = -135,
    awY = floorAt(awX, awZ)
  const awRoot = group(scene, awX, awY, awZ)
  houses.push(buildEnterableHouse(scene, blocks, awX - 9, awZ + 4, PI * 0.5, 'aetherwind_cabin_1'))
  houses.push(buildEnterableHouse(scene, blocks, awX + 9, awZ - 5, -PI * 0.5, 'aetherwind_cabin_2'))

  // Spinning timber waterwheel
  const wheelPivot = group(awRoot, -1.5, 2.2, -11)
  cyl(wheelPivot, 0x5c3728, 0, 0, 0, 2.4, 2.4, 0.5, 16).rotation.x = PI * 0.5
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2
    const paddle = box(wheelPivot, 0x8d5b34, Math.cos(a) * 2.5, Math.sin(a) * 2.5, 0, 0.25, 0.65, 0.8)
    paddle.rotation.z = a
  }
  animProps.push({ type: 'wheel', obj: wheelPivot })

  // Stacked lumber yard
  for (let row = 0; row < 3; row++) {
    for (let k = 0; k < 4 - row; k++) {
      cyl(awRoot, 0x7d4c2c, 4.5 + k * 0.55 + row * 0.25, 0.28 + row * 0.45, -10, 0.24, 0.24, 4.2, 8).rotation.x = PI * 0.5
    }
  }
  // Aetherwind Station Platform
  box(awRoot, 0x6e4b32, 0, 0.25, 0, 14, 0.5, 4.2)
  box(awRoot, glow(0xffcf72, 2.0), -5.5, 3.1, 0, 0.35, 0.45, 0.35)
  box(awRoot, glow(0xffcf72, 2.0), 5.5, 3.1, 0, 0.35, 0.45, 0.35)

  // --- Village 3: Tidewatch Harbor (Coastal Port, Pier & Lighthouse) ---
  const twX = 68,
    twZ = -85,
    twY = floorAt(twX, twZ)
  const twRoot = group(scene, twX, twY, twZ)
  houses.push(buildEnterableHouse(scene, blocks, twX - 9, twZ + 6, PI * 0.5, 'tidewatch_villa_1'))
  houses.push(buildEnterableHouse(scene, blocks, twX - 9, twZ - 8, PI * 0.5, 'tidewatch_villa_2'))

  // Wooden ocean pier extending east over water
  box(twRoot, 0x8b623f, 15, 0.4, 0, 22, 0.28, 4.4)
  for (let px = 6; px <= 24; px += 4.5) {
    for (const s of [-1.8, 1.8]) cyl(twRoot, 0x4f3524, px, -1.6, s, 0.22, 0.22, 4.2, 8)
  }

  // Harbor Lighthouse & rotating beacon
  const lh = group(twRoot, 22, 0.5, -5.5)
  cyl(lh, 0xf2ece0, 0, 6, 0, 1.05, 1.85, 12, 14)
  cyl(lh, 0xb8382c, 0, 8.5, 0, 1.25, 1.4, 2.2, 14)
  const beacon = group(lh, 0, 12.6, 0)
  cyl(beacon, glow(0xffe694, 3.2), 0, 0, 0, 0.9, 0.9, 1.2, 12)
  cyl(lh, 0x1e3848, 0, 13.7, 0, 0.05, 1.2, 1.2, 12)
  animProps.push({ type: 'beacon', obj: beacon })

  // Tidewatch Station Platform
  box(twRoot, 0x7b6d62, 0, 0.25, 0, 12, 0.5, 4.2)

  return {
    houses,
    stations: VILLAGE_STATIONS,
    update(dt) {
      for (const p of animProps) {
        if (p.type === 'wheel') p.obj.rotation.z -= dt * 0.9
        if (p.type === 'beacon') p.obj.rotation.y += dt * 1.6
      }
    },
  }
}
