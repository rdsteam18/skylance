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
const flowerLeaf = 0x3b6e3c
const blossomWarm = 0xe87058
const blossomGold = 0xf2c94c
const shutterCol = 0x3d554a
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

// Cached triangular gable infill geometry & materials per blueprint width/rise/color
const gableGeos = new Map()
const gableMats = new Map()
function getGableGeo(halfW, rise, depth = 0.28) {
  const key = `${halfW.toFixed(2)}_${rise.toFixed(2)}_${depth.toFixed(2)}`
  if (!gableGeos.has(key)) {
    const shape = new T.Shape()
    shape.moveTo(-halfW, 0)
    shape.lineTo(halfW, 0)
    shape.lineTo(0, rise)
    shape.closePath()
    const g = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false })
    g.translate(0, 0, -depth * 0.5)
    gableGeos.set(key, g)
  }
  return gableGeos.get(key)
}
function getGableMat(color) {
  if (!gableMats.has(color)) {
    gableMats.set(color, new T.MeshStandardMaterial({ color, roughness: 0.85, side: T.DoubleSide }))
  }
  return gableMats.get(color)
}

// Adds a framed emissive window with mullions, sill, optional shutters & flower box (zero PointLights!)
function addWindow(root, x, y, z, rotY, timber, opts = {}) {
  const { w = 1.18, h = 1.12, shutters = false, flowerBox = false } = opts
  const wg = group(root, x, y, z)
  wg.rotation.y = rotY
  // Outer frame + recessed warm emissive glass
  box(wg, timber, 0, 0, 0.02, w, h, 0.08)
  box(wg, glow(glassWarm, 1.35), 0, 0, 0.045, w - 0.24, h - 0.24, 0.04)
  // Cross mullions
  box(wg, timber, 0, 0, 0.072, 0.06, h - 0.2, 0.03)
  box(wg, timber, 0, 0, 0.072, w - 0.2, 0.06, 0.03)
  // Projecting sill & top header lintel
  box(wg, timber, 0, -h * 0.5 - 0.04, 0.09, w + 0.16, 0.09, 0.18)
  box(wg, timber, 0, h * 0.5 + 0.04, 0.06, w + 0.14, 0.09, 0.12)
  if (shutters) {
    const sw = 0.28
    for (const sx of [-1, 1]) {
      box(wg, shutterCol, sx * (w * 0.5 + sw * 0.5 + 0.03), 0, 0.045, sw, h - 0.04, 0.05)
    }
  }
  if (flowerBox) {
    box(wg, timber, 0, -h * 0.5 - 0.19, 0.18, w * 0.88, 0.2, 0.24)
    box(wg, flowerLeaf, 0, -h * 0.5 - 0.06, 0.18, w * 0.78, 0.12, 0.18)
    for (let i = -1; i <= 1; i++) {
      box(wg, i === 0 ? blossomGold : blossomWarm, i * 0.26, -h * 0.5 + 0.02, 0.18, 0.1, 0.09, 0.1)
    }
  }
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
    doorW = 2.25,
    doorH = 2.85
  const plaster = theme?.plaster ?? spec.plaster
  const roofCol = theme?.roof ?? spec.roof
  const timber = theme?.trim ?? spec.trim

  const y = floorAt(x, z)
  const root = group(scene, x, y, z)
  root.rotation.y = angle

  // Raised cut-stone foundation plinth (deep enough to prevent floating on slopes)
  box(root, stone, 0, -0.55, 0, W + 0.35, 1.35, D + 0.35)
  box(root, plank, 0, 0.1, 0, W, 0.14, D) // interior floor top at y = 0.17
  // Grounded front porch & lower step (anchored down to -0.45 so they never float)
  const porchW = blueprint === 'manor' ? 4.4 : 2.8
  box(root, stone, 0, -0.155, D * 0.5 + 0.675, porchW, 0.59, 1.35) // top at y = 0.14
  box(root, stone, 0, -0.205, D * 0.5 + 1.55, porchW - 0.5, 0.49, 0.52) // top at y = 0.04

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
    // Framed glowing front windows with shutters & flower boxes
    const wx = sx * (doorW * 0.5 + sideW * 0.5)
    addWindow(root, wx, 1.65, D * 0.5 + 0.14, 0, timber, {
      shutters: sideW > 2.4,
      flowerBox: blueprint !== 'shop',
    })
    if (spec.floors === 2) {
      addWindow(root, wx, 4.45, D * 0.5 + 0.14, 0, timber, { shutters: sideW > 2.4 })
    }
    // Side windows for 360-degree architectural detail
    addWindow(root, sx * (W * 0.5 + 0.14), 1.68, 0.25, sx * PI * 0.5, timber, { w: 1.12, h: 1.04 })
    if (spec.floors === 2) {
      addWindow(root, sx * (W * 0.5 + 0.14), 4.45, -0.35, sx * PI * 0.5, timber, { w: 1.06, h: 1.0 })
    }
  }
  // Rear window (offset clear of center chimney hearth)
  addWindow(root, -W * 0.28, 1.68, -D * 0.5 - 0.14, PI, timber, { w: 1.14, h: 1.04 })

  if (spec.floors === 2) {
    box(root, timber, 0, 3.05, D * 0.5 + 0.15, W + 0.1, 0.22, 0.14)
    box(root, timber, 0, 3.05, -D * 0.5 - 0.15, W + 0.1, 0.22, 0.14)
    // Outdoor wooden balcony overlooking street + support braces + French window/door
    box(root, plank, 0, 3.08, D * 0.5 + 0.72, 3.4, 0.16, 1.15)
    box(root, timber, 0, 3.92, D * 0.5 + 1.24, 3.4, 0.12, 0.12)
    for (const bx of [-1.6, 0, 1.6]) box(root, timber, bx, 3.52, D * 0.5 + 1.24, 0.12, 0.82, 0.12)
    for (const bx of [-1.35, 1.35]) {
      const brace = box(root, timber, bx, 2.72, D * 0.5 + 0.55, 0.14, 0.14, 0.92)
      brace.rotation.x = -0.62
    }
    addWindow(root, 0, 4.18, D * 0.5 + 0.14, 0, timber, { w: 1.28, h: 1.92 })
  }

  // Manor stone porch pillars (grounded cleanly to porch top y=0.14 & roof soffit y=4.05)
  if (blueprint === 'manor') {
    for (const px of [-1.8, 1.8]) {
      box(root, stone, px, 0.26, D * 0.5 + 0.95, 0.62, 0.24, 0.62)
      cyl(root, stone, px, 2.1, D * 0.5 + 0.95, 0.22, 0.26, 3.92, 8)
      box(root, stone, px, 3.96, D * 0.5 + 0.95, 0.6, 0.18, 0.6)
    }
    box(root, roofCol, 0, 4.15, D * 0.5 + 0.78, 4.7, 0.22, 1.72)
    box(root, timber, 0, 4.04, D * 0.5 + 1.6, 4.72, 0.14, 0.12)
  }
  // Shop-house striped awning & side display counter (clear of doorway!)
  if (blueprint === 'shop') {
    const aw = group(root, 0, 2.66, D * 0.5 + 0.78)
    aw.rotation.x = 0.26
    const awW = W * 0.78
    for (let i = 0; i < 7; i++) {
      const sw = awW / 7
      box(aw, i % 2 === 0 ? 0xc93b33 : 0xf4ead2, -awW * 0.5 + sw * (i + 0.5), 0, 0, sw, 0.11, 1.48)
    }
    for (const bx of [-awW * 0.44, awW * 0.44]) {
      box(root, timber, bx, 2.34, D * 0.5 + 0.56, 0.1, 0.55, 0.1)
    }
    // Display counter shifted clearly right of the doorway so players walk straight inside
    const cx = doorW * 0.5 + 1.55
    box(root, plank, cx, 0.49, D * 0.5 + 0.72, 2.1, 0.88, 0.68)
    box(root, timber, cx, 0.95, D * 0.5 + 0.72, 2.22, 0.08, 0.76)
    box(root, 0xd49a2a, cx - 0.52, 1.15, D * 0.5 + 0.72, 0.42, 0.34, 0.4)
    box(root, 0x3b6e3c, cx + 0.45, 1.12, D * 0.5 + 0.72, 0.48, 0.28, 0.42)
  }

  // Doorframe trim + exterior iron lantern bracket (emissive glow only, zero PointLights)
  for (const s of [-1, 1]) box(root, timber, s * (doorW * 0.5 + 0.08), doorH * 0.5, D * 0.5, 0.18, doorH, 0.36)
  box(root, timber, 0, doorH + 0.08, D * 0.5, doorW + 0.34, 0.18, 0.38)
  const lanX = doorW * 0.5 + 0.42
  box(root, darkIron, lanX, 2.12, D * 0.5 + 0.24, 0.06, 0.06, 0.28)
  box(root, darkIron, lanX, 1.98, D * 0.5 + 0.36, 0.22, 0.05, 0.22)
  box(root, glow(0xffcf72, 1.9), lanX, 1.84, D * 0.5 + 0.36, 0.16, 0.24, 0.16)
  box(root, darkIron, lanX, 1.71, D * 0.5 + 0.36, 0.2, 0.04, 0.2)

  // Pitched shingled overhanging roof with exact ridge/eave seating + solid gable ends + chimney
  const roofRise = W * 0.16 + 0.45
  const halfW = W * 0.5
  const eaveOut = 0.62
  const slopeAng = Math.atan2(roofRise, halfW)
  const slopeHoriz = halfW + eaveOut
  const slopeLen = slopeHoriz / Math.cos(slopeAng)
  for (const s of [-1, 1]) {
    const midX = s * slopeHoriz * 0.5
    const midY = H + roofRise - slopeHoriz * 0.5 * Math.tan(slopeAng)
    const panel = group(root, midX, midY, 0)
    panel.rotation.z = -s * slopeAng
    box(panel, roofCol, 0, 0.11, 0, slopeLen, 0.22, D + 1.25)
  }
  box(root, timber, 0, H + roofRise + 0.14, 0, 0.34, 0.26, D + 1.38)
  // Solid triangular gable infill walls seal front & back attic peaks
  const gableGeo = getGableGeo(halfW + 0.08, roofRise, WT)
  const gableMat = getGableMat(plaster)
  for (const sz of [-1, 1]) {
    const gm = new T.Mesh(gableGeo, gableMat)
    gm.position.set(0, H, sz * D * 0.5)
    gm.castShadow = gm.receiveShadow = true
    root.add(gm)
  }

  // ---- Interior Layout Constants (mathematically verified overlap-free across all 5 blueprints) ----
  const isPartitioned = blueprint === 'family' || blueprint === 'manor'
  const hearthX = isPartitioned ? 0.65 : 0
  const hearthZ = -D * 0.5 + 0.44
  // Stone chimney rises straight out of the hearth and cleanly above the roof peak
  const chimBot = H + roofRise * 0.45
  const chimTop = H + roofRise + 1.15
  const chimH = chimTop - chimBot
  box(root, stone, hearthX, chimBot + chimH * 0.5, -D * 0.5 + 0.48, 0.92, chimH, 0.92)
  box(root, darkIron, hearthX, chimTop + 0.08, -D * 0.5 + 0.48, 1.08, 0.16, 1.08)

  // ---- Interactive Hinged Door ----
  const doorPivot = group(root, -doorW * 0.5 + 0.05, 0.17, D * 0.5)
  const { geo, mat } = getDoorAsset()
  const doorMesh = new T.Mesh(geo, mat)
  doorMesh.scale.set((doorW-.1)/1.35,(doorH-.19)/2.27,1)
  doorMesh.position.set((doorW-.1)/2,(doorH-.19)/2,0)
  doorMesh.castShadow = doorMesh.receiveShadow = true
  doorPivot.add(doorMesh)
  box(doorPivot, gold, doorW - 0.26, 1.05, 0.09, 0.07, 0.16, 0.07)
  box(doorPivot, gold, doorW - 0.26, 1.05, -0.09, 0.07, 0.16, 0.07)

  // ---- Interior Group (Culled beyond 35m for locked 60 FPS!) ----
  const interiorGroup = group(root)
  // Woven rug (positioned clear of room partition wall)
  const rugX = isPartitioned ? W * 0.18 : 0.2
  box(interiorGroup, rugCol, rugX, 0.18, 0.55, 2.5, 0.025, 1.8)
  // Dining table & 2 fully grounded chairs (with legs!)
  const tx = spec.floors === 2 ? 1.65 : isPartitioned ? W * 0.22 : W * 0.2
  const tz = 0.65
  box(interiorGroup, timber, tx, 0.82, tz, 1.45, 0.09, 0.9)
  for (const lx of [-0.58, 0.58]) {
    for (const lz of [-0.34, 0.34]) box(interiorGroup, timber, tx + lx, 0.46, tz + lz, 0.09, 0.64, 0.09)
  }
  for (const side of [-1, 1]) {
    const cz = tz + side * 0.78
    box(interiorGroup, plank, tx, 0.48, cz, 0.48, 0.07, 0.48)
    box(interiorGroup, timber, tx, 0.78, cz + side * 0.2, 0.48, 0.62, 0.07)
    for (const clx of [-0.19, 0.19]) {
      for (const clz of [-0.19, 0.19]) {
        box(interiorGroup, timber, tx + clx, 0.31, cz + clz, 0.06, 0.28, 0.06)
      }
    }
  }
  // Room partition for multi-room family houses & manors (separates bedroom from living room)
  if (isPartitioned) {
    box(interiorGroup, plaster, -W * 0.14, H * 0.42, -D * 0.5 + 0.14 + D * 0.24, 0.2, H * 0.84, D * 0.48)
  }
  // Bedframe, mattress, quilted blanket & pillow in back-left bedroom corner
  const bx = -W * 0.5 + 1.15,
    bz = -D * 0.5 + 1.48
  box(interiorGroup, timber, bx, 0.38, bz, 1.48, 0.44, 2.05)
  box(interiorGroup, 0xfff5e4, bx, 0.66, bz, 1.34, 0.18, 1.9)
  box(interiorGroup, quiltCol, bx, 0.77, bz + 0.33, 1.36, 0.08, 1.24)
  box(interiorGroup, 0xffffff, bx, 0.8, bz - 0.6, 0.92, 0.14, 0.4)
  // Stone hearth fireplace + glowing fire (centered clear of bed & bookshelf!)
  box(interiorGroup, stone, hearthX, 1.15, hearthZ, 1.55, 2.3, 0.62)
  box(interiorGroup, timber, hearthX, 2.34, hearthZ + 0.04, 1.72, 0.14, 0.74)
  box(interiorGroup, glow(0xff8c24, 2.6), hearthX, 0.52, hearthZ + 0.25, 0.72, 0.48, 0.24)
  // Warm ceiling lantern (purely emissive)
  cyl(interiorGroup, darkIron, 0.2, H - 0.35, 0.1, 0.03, 0.03, 0.7, 6)
  cyl(interiorGroup, glow(0xffcf72, 2.2), 0.2, H - 0.75, 0.1, 0.18, 0.14, 0.32, 8)
  // Bookshelf / stock shelves in back-right corner
  const sx = W * 0.5 - 1.05
  box(interiorGroup, timber, sx, 1.15, -D * 0.5 + 0.34, 1.3, 2.15, 0.36)
  for (let sy = 0.45; sy <= 1.8; sy += 0.45) box(interiorGroup, plank, sx, sy, -D * 0.5 + 0.48, 1.15, 0.28, 0.14)
  // Two-story walkable wooden staircase along east wall + upper landing (clear of dining table!)
  if (spec.floors === 2) {
    const landDepth = D * 0.5 + 0.25 - 0.14
    const landZ = -D * 0.5 + 0.14 + landDepth * 0.5
    box(interiorGroup, plank, 0, 3.02, landZ, W - 0.4, 0.18, landDepth).userData.tread=true
    const stairX = W * 0.5 - 0.85
    for (let st = 0; st < 9; st++) {
      box(interiorGroup, plank, stairX, 0.31 + st * 0.31, 2.55 - st * 0.29, 1.22, 0.16, 0.34).userData.tread=true
    }
  }

  // Keep interior lighting purely emissive (zero per-house PointLights -> prevents Three.js
  // NUM_POINT_LIGHTS shader recompiles / black-screen blinking when crossing 35m house culling!)
  const hearthLight = null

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
  const chestX = spec.floors === 2 ? W * 0.5 - 2.3 : W * 0.5 - 1.05
  const chestZ = -D * 0.5 + 1.35
  const chestWorldPos = V(chestX, 0.2, chestZ).applyAxisAngle(V(0, 1, 0), angle).add(worldPos)

  return {
    id,
    blueprint,
    root,
    footprint:[W,D],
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
