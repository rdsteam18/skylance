import * as T from 'three'
import { box, cyl, group, glow, PI } from '../core/kit.js'
import { floorAt } from './terrain.js'

/**
 * Interactive Open-World Hubs:
 *  - Campfires at all 3 villages (Time-Skip + Cook Raw Meat!)
 *  - Auto-igniting Village Lanterns (turn on automatically 19:00 -> 06:00, emissive only)
 *  - Merchant Stall at Firstia Plaza (Blade/HP/Stamina upgrades + Food)
 *  - Soft personal warm glow light for Kestrel at night
 */
export function buildWorldInteractions(scene) {
  const campfires = []
  const lanterns = []

  // Campfires placed in verified open courtyards (clear of roads, rails, houses, fountain & lakes)
  const fireCoords = [
    { x: -7.2, z: 76.2, name: 'Firstia Campfire' },
    { x: -64.0, z: -128.0, name: 'Aetherwind Campfire' },
    { x: 65.0, z: -71.0, name: 'Tidewatch Campfire' },
  ]
  for (const f of fireCoords) {
    const y = floorAt(f.x, f.z)
    const g = group(scene, f.x, y, f.z)
    // Stone hearth ring grounded slightly into terrain
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * PI * 2
      box(g, 0x5c5957, Math.cos(a) * 0.68, 0.1, Math.sin(a) * 0.68, 0.34, 0.34, 0.34).rotation.y = -a
    }
    // Crossed timber firewood logs + glowing ember bed
    for (const rot of [0.3, 1.35, 2.4]) {
      const log = cyl(g, 0x4f311e, 0, 0.16, 0, 0.08, 0.09, 0.96, 6)
      log.rotation.z = PI * 0.5
      log.rotation.y = rot
    }
    cyl(g, glow(0xd94b1a, 2.0), 0, 0.08, 0, 0.42, 0.48, 0.1, 8)
    const flame = cyl(g, glow(0xff8c2b, 3.8), 0, 0.55, 0, 0.08, 0.38, 0.9, 8)
    const light = new T.PointLight(0xff9b38, 2.2, 16)
    light.position.set(0, 1.4, 0)
    g.add(light)
    campfires.push({ ...f, root: g, pos: new T.Vector3(f.x, y, f.z), flame, light })
  }

  // Village Lanterns placed clear of tracks, stations, houses & roads (auto-ignite 19:00 -> 06:00)
  const lanternCoords = [
    // Firstia Grand Town (station approach & plaza edges)
    [-19.5, 140.5],
    [-5.2, 140.5],
    [-19.5, 79.0],
    [-7.2, 79.5],
    // Aetherwind Timber Mill courtyard
    [-69.0, -124.0],
    [-58.0, -124.0],
    [-69.0, -118.0],
    [-58.0, -118.0],
    // Tidewatch Harbor square & pier approach
    [51.0, -76.5],
    [52.5, -86.5],
    [64.0, -75.0],
    [64.5, -97.0],
  ]
  for (const [lx, lz] of lanternCoords) {
    const ly = floorAt(lx, lz)
    const g = group(scene, lx, ly, lz)
    // Grounded stone plinth + tapered iron post + lantern frame & cap (emissive only, zero new PointLights)
    box(g, 0x5c5752, 0, 0.12, 0, 0.42, 0.4, 0.42)
    cyl(g, 0x3b3532, 0, 1.65, 0, 0.075, 0.11, 2.95, 6)
    box(g, 0x2c2927, 0, 3.06, 0, 0.38, 0.06, 0.38)
    const bulbMat = new T.MeshStandardMaterial({
      color: 0xffdf9a,
      emissive: 0xffb347,
      emissiveIntensity: 0.15,
      roughness: 0.25,
    })
    const bulb = new T.Mesh(new T.BoxGeometry(0.28, 0.4, 0.28), bulbMat)
    bulb.position.y = 3.29
    g.add(bulb)
    cyl(g, 0x2c2927, 0, 3.59, 0, 0.04, 0.29, 0.22, 4).rotation.y = PI * 0.25
    lanterns.push({ bulbMat, light: null })
  }

  // Merchant Stall on Firstia Plaza east edge (clear of main road, fountain & shifted FIRSTIA house)
  const mx = -7.2,
    mz = 70.5
  const my = floorAt(mx, mz)
  const merchantRoot = group(scene, mx, my, mz)
  // Grounded counter base, trim shelf, awning canopy & rear posts
  box(merchantRoot, 0x56514b, 0, -0.1, 0, 3.35, 0.4, 1.55)
  box(merchantRoot, 0x7c4a2d, 0, 0.55, 0, 3.2, 1.1, 1.35)
  box(merchantRoot, 0x9b653c, 0, 1.12, 0.04, 3.32, 0.1, 1.48)
  const awning = box(merchantRoot, 0xc93b33, 0, 2.55, 0, 3.65, 0.18, 2.05)
  awning.rotation.x = 0.08
  for (const sx of [-1.5, 1.5]) {
    cyl(merchantRoot, 0x4f3220, sx, 1.3, -0.75, 0.08, 0.08, 2.65, 6)
    cyl(merchantRoot, 0x4f3220, sx, 1.3, 0.75, 0.08, 0.08, 2.65, 6)
  }
  // Small display crates & warm emissive merchant lantern (no new PointLight)
  box(merchantRoot, 0x8d5b34, -0.95, 1.32, 0.05, 0.55, 0.34, 0.52)
  box(merchantRoot, 0x4d7a47, 0.85, 1.29, 0.08, 0.48, 0.28, 0.46)
  box(merchantRoot, glow(0xffc966, 2.4), 1.48, 2.18, 0.85, 0.2, 0.28, 0.2)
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
        if (l.light) l.light.intensity = nightFactor * 2.2
      }
      // Keep warm glow near Kestrel at night
      playerTorch.position.set(playerPos.x, playerPos.y + 1.8, playerPos.z)
      playerTorch.intensity = nightFactor * 1.4
    },
  }
}
