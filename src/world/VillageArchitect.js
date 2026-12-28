import * as T from 'three'
import { box, cyl, group, glow, PI } from '../core/kit.js'
import { buildEnterableHouse } from './ArchitectureBuilder.js'
import { floorAt } from './terrain.js'

export const VILLAGE_STATIONS = Object.freeze([
  { id: 'firstia', name: 'Firstia Grand Town', x: -12, z: 74 },
  { id: 'aetherwind', name: 'Aetherwind Timber Mill', x: -72, z: -135 },
  { id: 'tidewatch', name: 'Tidewatch Harbor', x: 68, z: -85 },
])

// Shared instanced crate helper to render dozens of market props in 1 draw call
function addInstancedCrates(scene, positions) {
  if (!positions.length) return
  const geo = new T.BoxGeometry(0.95, 0.85, 0.95)
  const mat = new T.MeshStandardMaterial({ color: 0x8d5b34, roughness: 0.82 })
  const mesh = new T.InstancedMesh(geo, mat, positions.length)
  mesh.castShadow = mesh.receiveShadow = true
  const dummy = new T.Object3D()
  positions.forEach(([x, z, rot = 0], i) => {
    dummy.position.set(x, floorAt(x, z) + 0.425, z)
    dummy.rotation.y = rot
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
  })
  mesh.instanceMatrix.needsUpdate = true
  mesh.computeBoundingSphere()
  scene.add(mesh)
}

/**
 * Builds the 3 massive, well-structured settlements with 35+ 100% enterable
 * multi-room buildings, hinged `[F]` doors, lootable chests, and districts:
 *   1. Firstia Grand Town (20 buildings · 4 districts: Plaza, Market, Residential, Craftsman/Station)
 *   2. Aetherwind Timber Mill (7 cedar buildings + waterwheel + lumber yard)
 *   3. Tidewatch Harbor (8 coastal white-plaster villas + pier + lighthouse)
 */
export function buildRegionalVillages(scene, blocks) {
  const houses = []
  const animProps = []
  const cratePositions = []

  const place = (x, z, angle, id, blueprint, theme = null) => {
    houses.push(buildEnterableHouse(scene, blocks, x, z, angle, id, blueprint, theme))
  }

  // =========================================================================
  // 1. FIRSTIA GRAND TOWN (20 Enterable Buildings across 4 Urban Districts)
  // =========================================================================
  const fPlazaY = floorAt(-14, 72)
  const plaza = group(scene, -14, fPlazaY, 72)
  // Cobblestone Central Plaza pavement
  box(plaza, 0x857d72, 0, 0.04, 0, 34, 0.12, 32)
  // Tiered Water Fountain centerpiece
  cyl(plaza, 0x76706a, 0, 0.38, 0, 3.2, 3.5, 0.72, 16)
  cyl(plaza, 0x2a8cb8, 0, 0.62, 0, 2.75, 2.75, 0.25, 16)
  cyl(plaza, 0x6f6861, 0, 1.45, 0, 0.55, 0.85, 2.0, 10)
  cyl(plaza, 0x3ec6e8, 0, 2.38, 0, 1.15, 0.9, 0.32, 14)
  // Towering Clocktower overlooking the plaza
  const tower = group(plaza, -12, 0, -10)
  box(tower, 0x6a635e, 0, 6.5, 0, 4.4, 13.0, 4.4)
  box(tower, 0x3d4854, 0, 14.5, 0, 5.0, 3.2, 5.0)
  cyl(tower, 0x2c3642, 0, 18.2, 0, 0.2, 3.6, 4.6, 4).rotation.y = PI * 0.25
  for (const dz of [-2.25, 2.25]) box(tower, glow(0xffe6a0, 2.4), 0, 10.6, dz, 1.9, 1.9, 0.12)
  for (const dx of [-2.25, 2.25]) box(tower, glow(0xffe6a0, 2.4), dx, 10.6, 0, 0.12, 1.9, 1.9)
  // Plaza benches
  for (const bx of [-5.2, 5.2]) box(plaza, 0x6e472b, bx, 0.38, 4.5, 2.4, 0.48, 0.65)

  // District B: Market Street (West side of Main Boulevard)
  const marketColors = [0xc93b33, 0x2d6e9b, 0xd49a2a, 0x3c7d4e]
  for (let i = 0; i < 4; i++) {
    const sx = -26,
      sz = 56 + i * 10
    const sy = floorAt(sx, sz)
    const stall = group(scene, sx, sy, sz)
    box(stall, 0x7c4a2d, 0, 0.52, 0, 2.2, 1.0, 4.2)
    box(stall, marketColors[i % marketColors.length], 0, 2.4, 0, 2.8, 0.16, 4.8)
    cratePositions.push([sx + 1.8, sz - 1.2, 0.2], [sx + 1.8, sz + 1.4, -0.4])
  }

  // District C: Blacksmith Smithy (glowing forge fire + anvil)
  const smX = 24,
    smZ = 76
  const smithy = group(scene, smX, floorAt(smX, smZ), smZ)
  box(smithy, 0x5c5550, 0, 0.1, 0, 8.2, 0.2, 6.2)
  box(smithy, 0x4b4442, -2.2, 1.4, -1.6, 2.6, 2.6, 2.2)
  const forgeFire = box(smithy, glow(0xff7722, 3.6), -2.2, 1.05, -0.35, 1.1, 0.85, 0.45)
  box(smithy, 0x282a2e, 1.2, 0.55, 0.6, 0.75, 0.9, 1.35) // anvil
  animProps.push({ type: 'forge', obj: forgeFire })

  // 20 Distinct Enterable Buildings in Firstia Grand Town
  const firstiaPlan = [
    // Inner Boulevard & Plaza Front
    [-16.2, 75.5, PI * 0.5, 'firstia_cottage', 'cottage'],
    [16.5, 54.0, -PI * 0.5, 'east_lodge', 'family'],
    [-36.5, 56.0, PI * 0.5, 'firstia_shop_1', 'shop'],
    [-36.5, 70.0, PI * 0.5, 'firstia_shop_2', 'shop'],
    [-36.5, 84.0, PI * 0.5, 'firstia_townhouse_1', 'townhouse'],
    [-36.5, 98.0, PI * 0.5, 'firstia_cottage_2', 'cottage'],
    // East Residential Quarter
    [19.5, 68.0, -PI * 0.5, 'firstia_shop_3', 'shop'],
    [19.5, 90.0, -PI * 0.5, 'firstia_family_2', 'family'],
    [34.5, 56.0, -PI * 0.5, 'firstia_townhouse_2', 'townhouse'],
    [34.5, 72.0, -PI * 0.5, 'firstia_cottage_3', 'cottage'],
    [34.5, 88.0, -PI * 0.5, 'firstia_manor_east', 'manor'],
    // South Gate Residential Row
    [-22.0, 106.0, 0, 'firstia_family_3', 'family'],
    [-8.0, 108.0, 0, 'firstia_cottage_4', 'cottage'],
    [8.0, 108.0, 0, 'firstia_townhouse_3', 'townhouse'],
    [22.0, 106.0, 0, 'firstia_cottage_5', 'cottage'],
    // North Hill & Craftsman Quarter
    [-44.0, 40.0, 0, 'firstia_manor_north', 'manor'],
    [-26.0, 38.0, 0, 'firstia_family_4', 'family'],
    [22.0, 36.0, 0, 'firstia_townhouse_4', 'townhouse'],
    [38.0, 38.0, 0, 'firstia_cottage_6', 'cottage'],
    [52.0, 62.0, -PI * 0.5, 'firstia_river_lodge', 'family'],
  ]
  for (const [x, z, a, id, bp] of firstiaPlan) place(x, z, a, id, bp)

  // Grand Railway Terminal Platform canopy in Firstia
  const term = group(scene, 13, floorAt(13, 72), 72)
  box(term, 0x625a54, 0, 0.25, 0, 6.2, 0.5, 22)
  box(term, 0x3b4958, 0, 4.15, 0, 6.8, 0.22, 23)
  for (const sz of [-9, -3, 3, 9]) {
    cyl(term, 0x4b3b2c, -2.5, 2.15, sz, 0.14, 0.16, 4.0, 8)
    cyl(term, 0x4b3b2c, 2.5, 2.15, sz, 0.14, 0.16, 4.0, 8)
  }

  // =========================================================================
  // 2. AETHERWIND TIMBER MILL (7 Cedar Enterable Buildings + Waterwheel)
  // =========================================================================
  const awX = -72,
    awZ = -135
  const cedarTheme = { plaster: 0xd8b896, roof: 0x3b4d3e, trim: 0x4a2f1d }
  const awPlan = [
    [awX - 11, awZ + 4, PI * 0.5, 'aetherwind_cabin_1', 'cottage'],
    [awX + 11, awZ - 5, -PI * 0.5, 'aetherwind_cabin_2', 'family'],
    [awX - 24, awZ - 8, PI * 0.5, 'aetherwind_mill_house', 'townhouse'],
    [awX - 24, awZ + 12, PI * 0.5, 'aetherwind_shop', 'shop'],
    [awX + 24, awZ + 10, -PI * 0.5, 'aetherwind_cabin_3', 'cottage'],
    [awX - 4, awZ + 22, 0, 'aetherwind_manor', 'manor'],
    [awX + 12, awZ + 22, 0, 'aetherwind_cabin_4', 'cottage'],
  ]
  for (const [x, z, a, id, bp] of awPlan) place(x, z, a, id, bp, cedarTheme)

  const awRoot = group(scene, awX, floorAt(awX, awZ), awZ)
  const wheelPivot = group(awRoot, -1.5, 2.2, -13)
  cyl(wheelPivot, 0x5c3728, 0, 0, 0, 2.4, 2.4, 0.5, 16).rotation.x = PI * 0.5
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2
    const paddle = box(wheelPivot, 0x8d5b34, Math.cos(a) * 2.5, Math.sin(a) * 2.5, 0, 0.25, 0.65, 0.8)
    paddle.rotation.z = a
  }
  animProps.push({ type: 'wheel', obj: wheelPivot })
  for (let row = 0; row < 3; row++) {
    for (let k = 0; k < 4 - row; k++) {
      cyl(awRoot, 0x7d4c2c, 4.5 + k * 0.55 + row * 0.25, 0.28 + row * 0.45, -12, 0.24, 0.24, 4.2, 8).rotation.x = PI * 0.5
    }
  }
  box(awRoot, 0x6e4b32, 0, 0.25, 0, 14, 0.5, 4.2)
  cratePositions.push([awX - 5, awZ - 2, 0.3], [awX + 6, awZ + 3, 0.8])

  // =========================================================================
  // 3. TIDEWATCH HARBOR (8 Coastal White-Plaster Buildings + Pier + Lighthouse)
  // =========================================================================
  const twX = 68,
    twZ = -85
  const coastalTheme = { plaster: 0xf4f2ec, roof: 0x2f5f7d, trim: 0x4d5b68 }
  const twPlan = [
    [twX - 11, twZ + 6, PI * 0.5, 'tidewatch_villa_1', 'cottage'],
    [twX - 11, twZ - 8, PI * 0.5, 'tidewatch_villa_2', 'family'],
    [twX - 24, twZ + 8, PI * 0.5, 'tidewatch_shop_1', 'shop'],
    [twX - 24, twZ - 8, PI * 0.5, 'tidewatch_townhouse', 'townhouse'],
    [twX - 10, twZ + 22, 0, 'tidewatch_manor', 'manor'],
    [twX - 26, twZ + 22, 0, 'tidewatch_cottage_3', 'cottage'],
    [twX - 10, twZ - 22, PI, 'tidewatch_villa_3', 'family'],
    [twX - 26, twZ - 22, PI, 'tidewatch_cottage_4', 'cottage'],
  ]
  for (const [x, z, a, id, bp] of twPlan) place(x, z, a, id, bp, coastalTheme)

  const twRoot = group(scene, twX, floorAt(twX, twZ), twZ)
  box(twRoot, 0x8b623f, 15, 0.4, 0, 22, 0.28, 4.4)
  for (let px = 6; px <= 24; px += 4.5) {
    for (const s of [-1.8, 1.8]) cyl(twRoot, 0x4f3524, px, -1.6, s, 0.22, 0.22, 4.2, 8)
  }
  const lh = group(twRoot, 22, 0.5, -5.5)
  cyl(lh, 0xf2ece0, 0, 6, 0, 1.05, 1.85, 12, 14)
  cyl(lh, 0xb8382c, 0, 8.5, 0, 1.25, 1.4, 2.2, 14)
  const beacon = group(lh, 0, 12.6, 0)
  cyl(beacon, glow(0xffe694, 3.2), 0, 0, 0, 0.9, 0.9, 1.2, 12)
  cyl(lh, 0x1e3848, 0, 13.7, 0, 0.05, 1.2, 1.2, 12)
  animProps.push({ type: 'beacon', obj: beacon })
  box(twRoot, 0x7b6d62, 0, 0.25, 0, 12, 0.5, 4.2)
  cratePositions.push([twX + 10, twZ + 1, 0.1], [twX + 13, twZ - 1.2, 0.5])

  // Render all market & harbor crates in a SINGLE draw call!
  addInstancedCrates(scene, cratePositions)

  return {
    houses,
    stations: VILLAGE_STATIONS,
    update(dt, playerPos = null) {
      for (const p of animProps) {
        if (p.type === 'wheel') p.obj.rotation.z -= dt * 0.9
        if (p.type === 'beacon') p.obj.rotation.y += dt * 1.6
        if (p.type === 'forge') p.obj.scale.y = 0.85 + Math.sin(performance.now() * 0.012) * 0.18
      }
      // Interior visibility culling: only render small furniture inside 35m
      if (playerPos) {
        for (const h of houses) {
          const d = Math.hypot(h.worldPos.x - playerPos.x, h.worldPos.z - playerPos.z)
          const near = d < 35
          if (h.interiorGroup.visible !== near) h.interiorGroup.visible = near
          if (h.hearthLight) h.hearthLight.intensity = d < 22 ? 6.5 : 0
        }
      }
    },
  }
}
