import * as T from 'three'
import { box, cyl, group, glow, PI, V } from '../core/kit.js'
import { bevelBoxGeo } from './ProceduralGeoKit.js'
import { floorAt } from './terrain.js'

const timber = 0x5c3728
const plank = 0x9b643b
const plaster = 0xf4dfb8
const stone = 0x7b6c61
const roofCol = 0x8d3424
const darkIron = 0x2a2628
const gold = 0xe3a844
const rugCol = 0x8b282b
const quiltCol = 0x1c5e72

/**
 * Builds an enterable 3D frontier house with solid wall colliders (leaving the
 * front doorway clear), an interactive hinged door (`[F]`), and a furnished
 * living/bedroom interior with a flickering hearth fireplace and a lootable chest.
 */
export function buildEnterableHouse(scene, blocks, x, z, angle = 0, id = 'house_0') {
  const y = floorAt(x, z)
  const root = group(scene, x, y, z)
  root.rotation.y = angle

  const W = 7.6,
    D = 6.2,
    H = 3.2,
    WT = 0.28,
    doorW = 1.45,
    doorH = 2.35

  // Floor slab & stone foundation
  box(root, plank, 0, 0.08, 0, W, 0.16, D)
  box(root, stone, 0, 0.02, D * 0.5 + 0.55, 2.4, 0.12, 1.1) // front step

  // Back wall
  box(root, plaster, 0, H * 0.5, -D * 0.5, W, H, WT)
  // Left & Right side walls
  box(root, plaster, -W * 0.5, H * 0.5, 0, WT, H, D)
  box(root, plaster, W * 0.5, H * 0.5, 0, WT, H, D)

  // Front wall split around doorway
  const sideW = (W - doorW) * 0.5
  box(root, plaster, -(doorW * 0.5 + sideW * 0.5), H * 0.5, D * 0.5, sideW, H, WT)
  box(root, plaster, doorW * 0.5 + sideW * 0.5, H * 0.5, D * 0.5, sideW, H, WT)
  box(root, plaster, 0, doorH + (H - doorH) * 0.5, D * 0.5, doorW, H - doorH, WT)

  // Corner timber framing beams
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(root, timber, sx * W * 0.5, H * 0.5, sz * D * 0.5, 0.34, H + 0.1, 0.34)
    }
  }
  // Doorframe trim
  for (const s of [-1, 1]) box(root, timber, s * (doorW * 0.5 + 0.08), doorH * 0.5, D * 0.5, 0.18, doorH, 0.36)
  box(root, timber, 0, doorH + 0.08, D * 0.5, doorW + 0.34, 0.18, 0.38)

  // Pitched shingled roof (overhanging eaves)
  for (const s of [-1, 1]) {
    const panel = group(root, 0, H + 0.92, 0)
    panel.rotation.z = -s * 0.44
    box(panel, roofCol, s * 2.35, 0, 0, 4.9, 0.22, D + 1.2)
  }
  box(root, timber, 0, H + 1.98, 0, 0.32, 0.26, D + 1.35)

  // Stone chimney
  box(root, stone, -W * 0.3, H + 1.4, -D * 0.25, 0.95, 2.4, 0.95)

  // ---- Interactive Hinged Door ----
  const doorPivot = group(root, -doorW * 0.5 + 0.05, 0.16, D * 0.5)
  const doorMesh = new T.Mesh(
    bevelBoxGeo(doorW - 0.1, doorH - 0.08, 0.1, 0.025, 1),
    new T.MeshStandardMaterial({ color: 0x6b3f28, roughness: 0.78 }),
  )
  doorMesh.position.set((doorW - 0.1) * 0.5, (doorH - 0.08) * 0.5, 0)
  doorMesh.castShadow = doorMesh.receiveShadow = true
  doorPivot.add(doorMesh)
  // Brass handle
  box(doorPivot, gold, doorW - 0.26, 1.05, 0.09, 0.07, 0.16, 0.07)
  box(doorPivot, gold, doorW - 0.26, 1.05, -0.09, 0.07, 0.16, 0.07)

  // ---- Cozy 3D Furnished Interior ----
  // Woven rug
  box(root, rugCol, 0.4, 0.175, 0.4, 2.8, 0.025, 2.0)

  // Dining table & 2 chairs
  box(root, timber, 1.65, 0.82, 0.55, 1.5, 0.09, 0.95)
  for (const lx of [-0.62, 0.62]) {
    for (const lz of [-0.36, 0.36]) box(root, timber, 1.65 + lx, 0.44, 0.55 + lz, 0.09, 0.72, 0.09)
  }
  for (const side of [-1, 1]) {
    const cx = 1.65,
      cz = 0.55 + side * 0.78
    box(root, plank, cx, 0.48, cz, 0.48, 0.07, 0.48)
    box(root, timber, cx, 0.78, cz + side * 0.2, 0.48, 0.62, 0.07)
  }

  // Bedframe, mattress, quilted blanket & pillow
  box(root, timber, -2.35, 0.38, -1.65, 1.55, 0.44, 2.15)
  box(root, 0xfff5e4, -2.35, 0.66, -1.65, 1.4, 0.18, 2.0)
  box(root, quiltCol, -2.35, 0.77, -1.3, 1.42, 0.08, 1.32)
  box(root, 0xffffff, -2.35, 0.8, -2.28, 0.95, 0.14, 0.42)

  // Stone hearth fireplace + flickering warm interior light
  box(root, stone, -2.35, 1.15, -D * 0.5 + 0.55, 1.65, 2.3, 0.75)
  box(root, glow(0xff8c24, 2.8), -2.35, 0.52, -D * 0.5 + 0.82, 0.72, 0.48, 0.28)
  const hearthLight = new T.PointLight(0xffa445, 7.5, 11)
  hearthLight.position.set(-2.0, 1.3, -1.6)
  root.add(hearthLight)

  // Hanging ceiling chandelier lantern
  cyl(root, darkIron, 0.2, H - 0.35, 0.1, 0.03, 0.03, 0.7, 6)
  cyl(root, glow(0xffcf72, 2.4), 0.2, H - 0.75, 0.1, 0.18, 0.14, 0.32, 8)

  // Bookshelf
  box(root, timber, 2.95, 1.15, -D * 0.5 + 0.38, 1.25, 2.15, 0.36)
  for (let sy = 0.45; sy <= 1.8; sy += 0.45) box(root, plank, 2.95, sy, -D * 0.5 + 0.52, 1.1, 0.28, 0.14)

  // World-space door collider & solid wall AABBs (only accurate for axis-aligned houses)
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

  const doorWorldPos = V(0, 1.1, D * 0.5).applyAxisAngle(V(0, 1, 0), angle).add(V(x, y, z))
  const chestWorldPos = V(2.5, 0.2, -1.9).applyAxisAngle(V(0, 1, 0), angle).add(V(x, y, z))

  return {
    id,
    root,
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
    chestSpawn: { x: chestWorldPos.x, y: y + 0.16, z: chestWorldPos.z, id: id + '_chest' },
  }
}

/**
 * Places enterable cottages in Firstia Outpost and near the Highway Garage.
 */
export function buildEnterableTown(scene, blocks) {
  const placements = [
    { x: -16.2, z: 75.5, angle: Math.PI * 0.5, id: 'firstia_cottage' },
    { x: 16.5, z: 54.0, angle: -Math.PI * 0.5, id: 'east_lodge' },
  ]
  return placements.map((p) => buildEnterableHouse(scene, blocks, p.x, p.z, p.angle, p.id))
}
