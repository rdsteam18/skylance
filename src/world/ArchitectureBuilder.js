import * as T from 'three'
import { box, cyl, group, glow, PI, V } from '../core/kit.js'
import { bevelBoxGeo } from './ProceduralGeoKit.js'
import { floorAt } from './terrain.js'

const STYLES = {
  cottage: { W: 7.6, D: 6.2, H: 3.2, floors: 1, plaster: 0xf4dfb8, roof: 0x8d3424, trim: 0x5c3728 },
  family: { W: 9.4, D: 7.2, H: 3.4, floors: 1, plaster: 0xeed9b0, roof: 0x7c3e26, trim: 0x4f2f21 },
  townhouse: { W: 8.4, D: 7.4, H: 6.1, floors: 2, plaster: 0xe9dec8, roof: 0x475569, trim: 0x443025 },
  shop: { W: 9.2, D: 6.8, H: 3.5, floors: 1, plaster: 0xf7e7c4, roof: 0x9b4524, trim: 0x593622 },
  manor: { W: 12.2, D: 8.8, H: 4.5, floors: 1, plaster: 0xd6cfc2, roof: 0x2f3c4c, trim: 0x4c443c },
}

const stone = 0x7b6c61
const plank = 0x9b643b
const darkIron = 0x2a2628
const gold = 0xe3a844
const rugCol = 0x8b282b
const quiltCol = 0x1c5e72
const glassWarm = 0xffcf7a

// Shared door geometry & material to minimize GPU allocations across 35+ buildings
let sharedDoorGeo, sharedDoorMat
function getDoorAsset() {
  if (!sharedDoorGeo) {
    sharedDoorGeo = bevelBoxGeo(1.35, 2.27, 0.1, 0.025, 1)
    sharedDoorMat = new T.MeshStandardMaterial({ color: 0x6b3f28, roughness: 0.78 })
  }
  return { geo: sharedDoorGeo, mat: sharedDoorMat }
}

/**
 * Builds an enterable, architecturally structured 3D building using one of
 * 5 blueprints: 'cottage' | 'family' | 'townhouse' | 'shop' | 'manor'.
 * Returns `{ id, root, hearthLight, interiorGroup, door, chestSpawn }`.
 */
export function buildEnterableHouse(scene, blocks, x, z, angle = 0, id = 'house_0', blueprint = 'cottage', theme = null) {
  const spec = STYLES[blueprint] || STYLES.cottage
  const W = spec.W,
    D = spec.D,
    H = spec.H,
    WT = 0.28,
    doorW = 1.45,
    doorH = 2.35
  const plaster = theme?.plaster ?? spec.plaster
  const roofCol = theme?.roof ?? spec.roof
  const timber = theme?.trim ?? spec.trim

  const y = floorAt(x, z)
  const root = group(scene, x, y, z)
  root.rotation.y = angle

  // Raised cut-stone foundation plinth (prevents floating/sinking on slopes)
  box(root, stone, 0, -0.55, 0, W + 0.35, 1.35, D + 0.35)
  box(root, plank, 0, 0.1, 0, W, 0.14, D)
  // Front porch & steps
  box(root, stone, 0, 0.02, D * 0.5 + 0.65, blueprint === 'manor' ? 4.4 : 2.6, 0.16, 1.3)
  box(root, stone, 0, -0.1, D * 0.5 + 1.15, blueprint === 'manor' ? 4.0 : 2.2, 0.12, 0.5)

  // Exterior structural walls
  box(root, plaster, 0, H * 0.5, -D * 0.5, W, H, WT)
  box(root, plaster, -W * 0.5, H * 0.5, 0, WT, H, D)
  box(root, plaster, W * 0.5, H * 0.5, 0, WT, H, D)
  const sideW = (W - doorW) * 0.5
  box(root, plaster, -(doorW * 0.5 + sideW * 0.5), H * 0.5, D * 0.5, sideW, H, WT)
  box(root, plaster, doorW * 0.5 + sideW * 0.5, H * 0.5, D * 0.5, sideW, H, WT)
  box(root, plaster, 0, doorH + (H - doorH) * 0.5, D * 0.5, doorW, H - doorH, WT)

  // Chamfered corner & horizontal timber framing beams in 3D relief
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(root, timber, sx * W * 0.5, H * 0.5, sz * D * 0.5, 0.34, H + 0.12, 0.34)
    }
    // Framed glowing front windows with shutters
    const wx = sx * (doorW * 0.5 + sideW * 0.5)
    box(root, timber, wx, 1.65, D * 0.5 + 0.16, 1.18, 1.12, 0.08)
    box(root, glow(glassWarm, 1.4), wx, 1.65, D * 0.5 + 0.18, 0.94, 0.88, 0.05)
    if (spec.floors === 2) {
      box(root, timber, wx, 4.45, D * 0.5 + 0.16, 1.18, 1.12, 0.08)
      box(root, glow(glassWarm, 1.4), wx, 4.45, D * 0.5 + 0.18, 0.94, 0.88, 0.05)
    }
  }
  if (spec.floors === 2) {
    box(root, timber, 0, 3.05, D * 0.5 + 0.15, W + 0.1, 0.22, 0.14)
    box(root, timber, 0, 3.05, -D * 0.5 - 0.15, W + 0.1, 0.22, 0.14)
    // Outdoor wooden balcony overlooking street
    box(root, plank, 0, 3.08, D * 0.5 + 0.72, 3.4, 0.16, 1.15)
    box(root, timber, 0, 3.92, D * 0.5 + 1.24, 3.4, 0.12, 0.12)
    for (const bx of [-1.6, 0, 1.6]) box(root, timber, bx, 3.52, D * 0.5 + 1.24, 0.12, 0.82, 0.12)
  }

  // Manor stone porch pillars & lantern sconces
  if (blueprint === 'manor') {
    for (const px of [-1.8, 1.8]) cyl(root, stone, px, 2.0, D * 0.5 + 0.95, 0.22, 0.26, 4.0, 8)
    box(root, roofCol, 0, 4.15, D * 0.5 + 0.75, 4.6, 0.22, 1.65)
  }
  // Shop-house striped awning & exterior display counter
  if (blueprint === 'shop') {
    const aw = group(root, 0, 2.55, D * 0.5 + 0.75)
    aw.rotation.x = 0.26
    box(aw, 0xc93b33, 0, 0, 0, W * 0.76, 0.12, 1.45)
    box(root, plank, 0, 0.55, D * 0.5 + 0.85, 3.6, 0.95, 0.72)
  }

  // Doorframe trim
  for (const s of [-1, 1]) box(root, timber, s * (doorW * 0.5 + 0.08), doorH * 0.5, D * 0.5, 0.18, doorH, 0.36)
  box(root, timber, 0, doorH + 0.08, D * 0.5, doorW + 0.34, 0.18, 0.38)

  // Pitched shingled overhanging roof + ridge beam + stone chimney
  const roofRise = W * 0.14 + 0.35
  const slopeLen = W * 0.62
  for (const s of [-1, 1]) {
    const panel = group(root, 0, H + roofRise * 0.82, 0)
    panel.rotation.z = -s * 0.44
    box(panel, roofCol, s * (slopeLen * 0.48), 0, 0, slopeLen, 0.22, D + 1.25)
  }
  box(root, timber, 0, H + roofRise * 1.62, 0, 0.34, 0.26, D + 1.4)
  box(root, stone, -W * 0.28, H + roofRise * 1.2 + 0.8, -D * 0.24, 0.95, 2.3, 0.95)

  // ---- Interactive Hinged Door ----
  const doorPivot = group(root, -doorW * 0.5 + 0.05, 0.17, D * 0.5)
  const { geo, mat } = getDoorAsset()
  const doorMesh = new T.Mesh(geo, mat)
  doorMesh.position.set(0.675, 1.135, 0)
  doorMesh.castShadow = doorMesh.receiveShadow = true
  doorPivot.add(doorMesh)
  box(doorPivot, gold, doorW - 0.26, 1.05, 0.09, 0.07, 0.16, 0.07)
  box(doorPivot, gold, doorW - 0.26, 1.05, -0.09, 0.07, 0.16, 0.07)

  // ---- Interior Group (Culled beyond 35m for locked 60 FPS!) ----
  const interiorGroup = group(root)
  // Woven rug
  box(interiorGroup, rugCol, 0.3, 0.18, 0.4, 2.9, 0.025, 2.1)
  // Dining table & 2 chairs
  const tx = W * 0.22,
    tz = 0.55
  box(interiorGroup, timber, tx, 0.82, tz, 1.55, 0.09, 0.95)
  for (const lx of [-0.62, 0.62]) {
    for (const lz of [-0.36, 0.36]) box(interiorGroup, timber, tx + lx, 0.44, tz + lz, 0.09, 0.72, 0.09)
  }
  for (const side of [-1, 1]) {
    box(interiorGroup, plank, tx, 0.48, tz + side * 0.78, 0.48, 0.07, 0.48)
    box(interiorGroup, timber, tx, 0.78, tz + side * 0.98, 0.48, 0.62, 0.07)
  }
  // Room partition for multi-room family houses & manors
  if (blueprint === 'family' || blueprint === 'manor') {
    box(interiorGroup, plaster, -0.4, H * 0.42, -D * 0.18, 0.2, H * 0.84, D * 0.56)
  }
  // Bedframe, mattress, quilted blanket & pillow
  const bx = -W * 0.3,
    bz = -D * 0.24
  box(interiorGroup, timber, bx, 0.38, bz, 1.55, 0.44, 2.15)
  box(interiorGroup, 0xfff5e4, bx, 0.66, bz, 1.4, 0.18, 2.0)
  box(interiorGroup, quiltCol, bx, 0.77, bz + 0.35, 1.42, 0.08, 1.32)
  box(interiorGroup, 0xffffff, bx, 0.8, bz - 0.63, 0.95, 0.14, 0.42)
  // Stone hearth fireplace + glowing fire
  box(interiorGroup, stone, -W * 0.3, 1.15, -D * 0.5 + 0.55, 1.65, 2.3, 0.75)
  box(interiorGroup, glow(0xff8c24, 2.6), -W * 0.3, 0.52, -D * 0.5 + 0.82, 0.72, 0.48, 0.28)
  // Warm ceiling lantern
  cyl(interiorGroup, darkIron, 0.2, H - 0.35, 0.1, 0.03, 0.03, 0.7, 6)
  cyl(interiorGroup, glow(0xffcf72, 2.2), 0.2, H - 0.75, 0.1, 0.18, 0.14, 0.32, 8)
  // Bookshelf / stock shelves
  box(interiorGroup, timber, W * 0.36, 1.15, -D * 0.5 + 0.38, 1.3, 2.15, 0.36)
  for (let sy = 0.45; sy <= 1.8; sy += 0.45) box(interiorGroup, plank, W * 0.36, sy, -D * 0.5 + 0.52, 1.15, 0.28, 0.14)
  // Two-story walkable wooden staircase + upper landing
  if (spec.floors === 2) {
    box(interiorGroup, plank, 0, 3.02, -D * 0.18, W - 0.4, 0.18, D * 0.56)
    for (let st = 0; st < 9; st++) {
      box(interiorGroup, plank, W * 0.34, 0.32 + st * 0.32, D * 0.35 - st * 0.36, 1.25, 0.16, 0.38)
    }
  }

  // Hearth PointLight only on ground-level rooms (shared carefully to stay light on GPU)
  const hearthLight = new T.PointLight(0xffa445, 0, 10)
  hearthLight.position.set(-W * 0.25, 1.3, -D * 0.2)
  interiorGroup.add(hearthLight)

  // World-space door collider & solid wall AABBs (also draws exact building footprints on Tactical Map!)
  const addBox = (lx, lz, w, d, h = H) => {
    const p = V(lx, 0, lz).applyAxisAngle(V(0, 1, 0), angle).add(V(x, y, z))
    const rot = Math.abs(Math.sin(angle)) > 0.7
    const bw = rot ? d : w,
      bd = rot ? w : d
    const b = new T.Box3(V(p.x - bw * 0.5, y - 0.2, p.z - bd * 0.5), V(p.x + bw * 0.5, y + h, p.z + bd * 0.5))
    blocks.push(b)
    return b
  }
  addBox(0, -D * 0.5, W, WT)
  addBox(-W * 0.5, 0, WT, D)
  addBox(W * 0.5, 0, WT, D)
  addBox(-(doorW * 0.5 + sideW * 0.5), D * 0.5, sideW, WT)
  addBox(doorW * 0.5 + sideW * 0.5, D * 0.5, sideW, WT)
  const doorCollider = addBox(0, D * 0.5, doorW, WT + 0.1, doorH)

  const worldPos = V(x, y, z)
  const doorWorldPos = V(0, 1.1, D * 0.5).applyAxisAngle(V(0, 1, 0), angle).add(worldPos)
  const chestWorldPos = V(W * 0.3, 0.2, -D * 0.28).applyAxisAngle(V(0, 1, 0), angle).add(worldPos)

  return {
    id,
    blueprint,
    root,
    worldPos,
    interiorGroup,
    hearthLight,
    door: {
      id: id + '_door',
      pivot: doorPivot,
      worldPos: doorWorldPos,
      open: false,
      angle: 0,
      collider: doorCollider,
      closedMaxY: y + doorH,
    },
    chestSpawn: { x: chestWorldPos.x, y: y + 0.18, z: chestWorldPos.z, id: id + '_chest' },
  }
}

export function buildEnterableTown(scene, blocks) {
  return [
    buildEnterableHouse(scene, blocks, -16.2, 75.5, PI * 0.5, 'firstia_cottage', 'cottage'),
    buildEnterableHouse(scene, blocks, 16.5, 54.0, -PI * 0.5, 'east_lodge', 'family'),
  ]
}
