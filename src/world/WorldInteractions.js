import * as T from 'three'
import { box, cyl, group, glow, PI } from '../core/kit.js'
import { floorAt } from './terrain.js'
import { VILLAGE_STATIONS } from './VillageArchitect.js'

/**
 * Interactive Open-World Hubs:
 *  - Campfires at all 3 villages (Time-Skip + Cook Raw Meat!)
 *  - Auto-igniting Village Lanterns (turn on automatically 19:00 -> 06:00)
 *  - Merchant Stall at Firstia Outpost (Blade/HP/Stamina upgrades + Food)
 *  - Soft personal warm glow light for Kestrel at night
 */
export function buildWorldInteractions(scene) {
  const campfires = []
  const lanterns = []

  // Campfires at each village
  const fireCoords = [
    { x: -1.5, z: 68.5, name: 'Firstia Campfire' },
    { x: -67, z: -130, name: 'Aetherwind Campfire' },
    { x: 64, z: -80, name: 'Tidewatch Campfire' },
  ]
  for (const f of fireCoords) {
    const y = floorAt(f.x, f.z)
    const g = group(scene, f.x, y, f.z)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * PI * 2
      box(g, 0x5c5957, Math.cos(a) * 0.65, 0.14, Math.sin(a) * 0.65, 0.34, 0.28, 0.34)
    }
    const flame = cyl(g, glow(0xff8c2b, 3.8), 0, 0.55, 0, 0.08, 0.38, 0.9, 8)
    const light = new T.PointLight(0xff9b38, 2.2, 16)
    light.position.set(0, 1.4, 0)
    g.add(light)
    campfires.push({ ...f, root: g, pos: new T.Vector3(f.x, y, f.z), flame, light })
  }

  // Village Lanterns that auto-ignite after sunset (19:00 -> 06:00)
  for (const st of VILLAGE_STATIONS) {
    for (const [ox, oz] of [
      [-6, 5],
      [6, 5],
      [-6, -5],
      [6, -5],
    ]) {
      const lx = st.x + ox,
        lz = st.z + oz
      const ly = floorAt(lx, lz)
      const g = group(scene, lx, ly, lz)
      cyl(g, 0x3b3532, 0, 1.55, 0, 0.08, 0.1, 3.1, 6)
      const bulbMat = new T.MeshStandardMaterial({
        color: 0xffdf9a,
        emissive: 0xffb347,
        emissiveIntensity: 0.15,
        roughness: 0.25,
      })
      const bulb = new T.Mesh(new T.BoxGeometry(0.32, 0.42, 0.32), bulbMat)
      bulb.position.y = 3.15
      g.add(bulb)
      const light = new T.PointLight(0xffbe5c, 0, 14)
      light.position.set(0, 3.2, 0)
      g.add(light)
      lanterns.push({ bulbMat, light })
    }
  }

  // Merchant Stall at Firstia Outpost
  const mx = -4.5,
    mz = 63.5
  const my = floorAt(mx, mz)
  const merchantRoot = group(scene, mx, my, mz)
  box(merchantRoot, 0x7c4a2d, 0, 0.55, 0, 3.2, 1.1, 1.35)
  box(merchantRoot, 0xc93b33, 0, 2.55, 0, 3.6, 0.18, 2.0)
  for (const sx of [-1.5, 1.5]) {
    cyl(merchantRoot, 0x4f3220, sx, 1.3, -0.75, 0.08, 0.08, 2.6, 6)
    cyl(merchantRoot, 0x4f3220, sx, 1.3, 0.75, 0.08, 0.08, 2.6, 6)
  }
  const merchantSign = box(merchantRoot, glow(0xffcf55, 2.0), 0, 2.95, 0.9, 1.2, 0.28, 0.1)
  const merchantPos = new T.Vector3(mx, my, mz)

  // Soft player torch/lantern glow active at night
  const playerTorch = new T.PointLight(0xffd280, 0, 15)
  scene.add(playerTorch)

  return {
    campfires,
    lanterns,
    merchantPos,
    merchantSign,
    playerTorch,
    update(dt, time, nightFactor, playerPos) {
      // Animate campfires
      for (const f of campfires) {
        f.flame.scale.y = 0.85 + Math.sin(time * 9 + f.x) * 0.22
        f.light.intensity = 1.8 + nightFactor * 2.4 + Math.sin(time * 12) * 0.35
      }
      // Auto-toggle village lanterns at dusk (19:00) & dawn (06:00)
      for (const l of lanterns) {
        l.bulbMat.emissiveIntensity = 0.15 + nightFactor * 3.4
        l.light.intensity = nightFactor * 2.2
      }
      // Keep warm glow near Kestrel at night
      playerTorch.position.set(playerPos.x, playerPos.y + 1.8, playerPos.z)
      playerTorch.intensity = nightFactor * 1.4
    },
  }
}
