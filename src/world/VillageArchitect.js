import * as T from 'three'
import { box, cyl, group, glow, PI } from '../core/kit.js'
import { buildEnterableHouse } from './ArchitectureBuilder.js'
import { floorAt } from './terrain.js'

export const VILLAGE_STATIONS = Object.freeze([
  { id: 'firstia', name: 'Firstia Grand Town', x: -12, z: 132 },
  { id: 'aetherwind', name: 'Aetherwind Timber Mill', x: -72, z: -135 },
  { id: 'tidewatch', name: 'Tidewatch Harbor', x: 68, z: -85 },
])

// Shared instanced crate helper to render dozens of market & harbor props in 1 draw call
function addInstancedCrates(scene, positions) {
  if (!positions.length) return
  const geo = new T.BoxGeometry(0.95, 0.85, 0.95)
  const mat = new T.MeshStandardMaterial({ color: 0x8d5b34, roughness: 0.82 })
  const mesh = new T.InstancedMesh(geo, mat, positions.length)
  mesh.castShadow = mesh.receiveShadow = true
  const dummy = new T.Object3D()
  positions.forEach(([x, z, rot = 0, yOverride = null], i) => {
    const baseY = yOverride !== null ? yOverride : floorAt(x, z)
    dummy.position.set(x, baseY + 0.425, z)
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
  const plazaTopLocal = 0.1
  const plazaTopWorld = fPlazaY + plazaTopLocal
  const plaza = group(scene, -14, fPlazaY, 72)
  // Cobblestone Central Plaza pavement (bottom -0.02, top +0.10)
  box(plaza, 0x857d72, 0, 0.04, 0, 34, 0.12, 32)
  // Tiered Water Fountain centerpiece with stone upper rim & spout spire
  cyl(plaza, 0x76706a, 0, 0.38, 0, 3.2, 3.5, 0.72, 16)
  cyl(plaza, 0x2a8cb8, 0, 0.62, 0, 2.75, 2.75, 0.25, 16)
  cyl(plaza, 0x6f6861, 0, 1.45, 0, 0.55, 0.85, 2.0, 10)
  cyl(plaza, 0x76706a, 0, 2.28, 0, 1.28, 1.0, 0.26, 14)
  cyl(plaza, 0x3ec6e8, 0, 2.42, 0, 1.12, 0.94, 0.16, 14)
  cyl(plaza, 0x6f6861, 0, 2.72, 0, 0.12, 0.22, 0.55, 8)
  // Towering Clocktower positioned cleanly in NW corner of plaza (clear of all market stalls)
  const tower = group(plaza, -12.5, plazaTopLocal, -13.5)
  box(tower, 0x6a635e, 0, 6.5, 0, 4.4, 13.0, 4.4)
  box(tower, 0x3d4854, 0, 14.5, 0, 5.0, 3.2, 5.0)
  cyl(tower, 0x2c3642, 0, 18.2, 0, 0.2, 3.6, 4.6, 4).rotation.y = PI * 0.25
  for (const dz of [-2.25, 2.25]) box(tower, glow(0xffe6a0, 2.4), 0, 10.6, dz, 1.9, 1.9, 0.12)
  for (const dx of [-2.25, 2.25]) box(tower, glow(0xffe6a0, 2.4), dx, 10.6, 0, 0.12, 1.9, 1.9)
  // Grounded plaza benches with timber legs & backrests (seated flush on plazaTopLocal = 0.10)
  for (const bx of [-5.2, 5.2]) {
    box(plaza, 0x6e472b, bx, plazaTopLocal + 0.44, 4.5, 2.4, 0.1, 0.62)
    box(plaza, 0x5c3728, bx, plazaTopLocal + 0.78, 4.77, 2.4, 0.42, 0.08)
    for (const lx of [-0.95, 0.95]) {
      box(plaza, 0x4b2e20, bx + lx, plazaTopLocal + 0.21, 4.5, 0.14, 0.42, 0.54)
      box(plaza, 0x4b2e20, bx + lx, plazaTopLocal + 0.62, 4.77, 0.1, 0.44, 0.1)
    }
  }

  // District B: Market Street (West edge of Plaza, clear of Clocktower & west shop doors!)
  const marketColors = [0xc93b33, 0x2d6e9b, 0xd49a2a, 0x3c7d4e]
  for (let i = 0; i < 4; i++) {
    const sx = -25.5,
      sz = 65.5 + i * 6.5
    const stall = group(scene, sx, plazaTopWorld, sz)
    // Counter base grounded flush on cobblestone plaza
    box(stall, 0x7c4a2d, 0, 0.5, 0, 2.0, 1.0, 4.1)
    box(stall, 0x5c3728, 0, 1.02, 0, 2.16, 0.08, 4.26)
    // 4 grounded corner posts + top crossbeams supporting the awning
    for (const px of [-0.94, 0.94]) {
      for (const pz of [-1.92, 1.92]) {
        box(stall, 0x4b2e20, px, 1.22, pz, 0.14, 2.44, 0.14)
      }
      box(stall, 0x4b2e20, px, 2.38, 0, 0.14, 0.12, 4.0)
    }
    const awning = box(stall, marketColors[i % marketColors.length], 0, 2.46, 0, 2.75, 0.14, 4.65)
    awning.rotation.z = -0.08
    cratePositions.push([sx + 1.85, sz - 1.15, 0.2, plazaTopWorld], [sx + 1.85, sz + 1.2, -0.4, plazaTopWorld])
  }

  // District C: Blacksmith Smithy (grounded stone pad, forge hearth, flue, sheltered canopy & anvil)
  const smX = 24,
    smZ = 76
  const smithy = group(scene, smX, floorAt(smX, smZ), smZ)
  box(smithy, 0x5c5550, 0, 0.08, 0, 8.2, 0.24, 6.2) // top at y = 0.20
  box(smithy, 0x4b4442, -2.2, 1.4, -1.6, 2.6, 2.6, 2.2)
  box(smithy, 0x3b3534, -2.2, 3.65, -1.6, 1.15, 2.1, 1.15) // chimney flue
  const forgeFire = box(smithy, glow(0xff7722, 3.6), -2.2, 1.05, -0.35, 1.1, 0.85, 0.45)
  // Anvil resting on heavy wooden block stump
  cyl(smithy, 0x5c3728, 1.2, 0.48, 0.6, 0.46, 0.5, 0.56, 8)
  box(smithy, 0x282a2e, 1.2, 0.86, 0.6, 0.48, 0.22, 0.72)
  box(smithy, 0x32363b, 1.2, 1.12, 0.6, 0.56, 0.3, 1.22)
  // Overhead timber shelter frame + pitched roof
  for (const px of [-3.6, 3.6]) {
    for (const pz of [-2.6, 2.6]) box(smithy, 0x4a2f1d, px, 1.8, pz, 0.24, 3.2, 0.24)
  }
  const smRoof = box(smithy, 0x3f332c, 0, 3.48, 0, 8.6, 0.2, 6.6)
  smRoof.rotation.x = 0.06
  animProps.push({ type: 'forge', obj: forgeFire })

  // 20 Distinct Enterable Buildings in Firstia Grand Town (clear of outpost, fountain, plaza & rail!)
  const firstiaPlan = [
    // West Market & Outer Boulevard
    [-48.0, 70.0, PI * 0.5, 'firstia_cottage', 'cottage'],
    [23.5, 52.0, -PI * 0.5, 'east_lodge', 'family'],
    [-36.5, 56.0, PI * 0.5, 'firstia_shop_1', 'shop'],
    [-36.5, 70.0, PI * 0.5, 'firstia_shop_2', 'shop'],
    [-36.5, 84.0, PI * 0.5, 'firstia_townhouse_1', 'townhouse'],
    [-36.5, 98.0, PI * 0.5, 'firstia_cottage_2', 'cottage'],
    // East Residential Quarter
    [48.0, 48.0, -PI * 0.5, 'firstia_shop_3', 'shop'],
    [24.0, 92.0, -PI * 0.5, 'firstia_family_2', 'family'],
    [36.0, 56.0, -PI * 0.5, 'firstia_townhouse_2', 'townhouse'],
    [36.0, 72.0, -PI * 0.5, 'firstia_cottage_3', 'cottage'],
    [38.0, 88.0, -PI * 0.5, 'firstia_manor_east', 'manor'],
    // South Gate Residential Row (safe clearance from sweeping rail curve!)
    [-22.0, 120.0, 0, 'firstia_family_3', 'family'],
    [-8.0, 120.0, 0, 'firstia_cottage_4', 'cottage'],
    [6.5, 120.0, 0, 'firstia_townhouse_3', 'townhouse'],
    [32.0, 114.0, 0, 'firstia_cottage_5', 'cottage'],
    // North Hill & Craftsman Quarter
    [-44.0, 38.0, 0, 'firstia_manor_north', 'manor'],
    [-26.0, 36.0, 0, 'firstia_family_4', 'family'],
    [22.0, 34.0, 0, 'firstia_townhouse_4', 'townhouse'],
    [38.0, 34.0, 0, 'firstia_cottage_6', 'cottage'],
    [52.0, 62.0, -PI * 0.5, 'firstia_river_lodge', 'family'],
  ]
  for (const [x, z, a, id, bp] of firstiaPlan) place(x, z, a, id, bp)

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
  // Stone-rimmed water flume/trough & timber A-frame mount under raised waterwheel
  // Bed top = 0.02, water = 0.02..0.22, wheel paddle lowest point = 0.075 (cleanly dips in water!)
  box(awRoot, 0x6b6660, -1.5, -0.04, -13, 8.6, 0.12, 1.85)
  for (const dz of [-0.82, 0.82]) box(awRoot, 0x6b6660, -1.5, 0.16, -13 + dz, 8.6, 0.32, 0.24)
  box(awRoot, 0x2c8bb8, -1.5, 0.12, -13, 8.0, 0.2, 1.4)
  for (const dz of [-1.05, 1.05]) {
    box(awRoot, 0x4a2f1d, -1.5, 1.48, -13 + dz, 0.34, 2.96, 0.3)
  }
  cyl(awRoot, 0x4a2f1d, -1.5, 2.9, -13, 0.2, 0.2, 2.55, 8).rotation.x = PI * 0.5
  const wheelPivot = group(awRoot, -1.5, 2.9, -13)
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
  // Chock stakes framing the stacked lumber logs
  for (const sx of [4.1, 6.75]) {
    for (const sz of [-13.4, -10.6]) box(awRoot, 0x4a2f1d, sx, 0.62, sz, 0.14, 1.24, 0.14)
  }
  // Lumber deck trimmed to 10.5m so it clears both cabin porches cleanly
  box(awRoot, 0x6e4b32, 0, 0.2, 0, 10.5, 0.4, 4.0)
  cratePositions.push([awX - 4.2, awZ - 2.6, 0.3], [awX + 4.4, awZ + 2.6, 0.8])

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

  const twY = floorAt(twX, twZ)
  const twRoot = group(scene, twX, twY, twZ)
  // Match pier deck visual top EXACTLY to terrain.js floorAt() pier walk height (0.55)
  const pierTopY = 0.55
  const pierLocalY = pierTopY - twY
  // Long harbor pier running from village shore (x=74) out into deep ocean (x=144)
  box(twRoot, 0x8b623f, 41, pierLocalY - 0.14, 0, 70, 0.28, 4.4)
  for (let px = 8; px <= 74; px += 6) {
    for (const s of [-1.8, 1.8]) {
      cyl(twRoot, 0x4f3524, px, pierLocalY - 5.2, s, 0.22, 0.25, 10.2, 8)
      cyl(twRoot, 0x6a4930, px, pierLocalY + 0.5, s, 0.14, 0.14, 1.0, 6)
    }
  }
  // Coastal headland lighthouse at (124, -91) overlooking the pier & sea
  const lh = group(twRoot, 56, 0.2, -6)
  cyl(lh, 0x6b6a66, 0, -2.5, 0, 3.4, 4.2, 6.0, 12)
  cyl(lh, 0xf2ece0, 0, 6, 0, 1.05, 1.85, 12, 14)
  cyl(lh, 0xb8382c, 0, 8.5, 0, 1.25, 1.4, 2.2, 14)
  cyl(lh, 0x2c3642, 0, 12.0, 0, 1.48, 1.38, 0.28, 14) // gallery ring
  const beacon = group(lh, 0, 12.6, 0)
  cyl(beacon, glow(0xffe694, 3.2), 0, 0, 0, 0.9, 0.9, 1.2, 12)
  cyl(lh, 0x1e3848, 0, 13.7, 0, 0.05, 1.2, 1.2, 12)
  animProps.push({ type: 'beacon', obj: beacon })
  box(twRoot, 0x7b6d62, 0, 0.25, 0, 12, 0.5, 4.2)
  cratePositions.push(
    [twX + 10, twZ + 1.35, 0.1, pierTopY],
    [twX + 26, twZ - 1.35, -0.25, pierTopY],
    [twX + 68, twZ - 1.25, 0.5, pierTopY],
  )

  // Render all market & harbor crates in a SINGLE draw call!
  addInstancedCrates(scene, cratePositions)

  for (const h of houses) {
    const p = h?.worldPos
    if (p) h.chunkKey = `${Math.floor(p.x / 96)},${Math.floor(p.z / 96)}`
  }

  return {
    houses,
    plaza,
    animProps,
    cratePositions,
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
