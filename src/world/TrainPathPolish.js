// src/world/TrainPathPolish.js
// Trackside railway infrastructure built with THREE.InstancedMesh (minimal draw calls,
// zero THREE.PointLights, zero external URLs, zero per-frame allocations):
//   1. Railway Crossing Gates (red/white striped arms, warning crossbucks, pulsing lamps)
//   2. Overhead Signal Gantries (steel truss frames + emissive emerald/amber signal lamps)
//   3. Trackside Milepost Markers & Gravel Embankment Posts

import * as THREE from 'three'
import { rail as defaultRail, paths } from './layout.js'

const CROSSING_MIN_SPACING = 30
const GANTRY_SPACING = 115
const MILEPOST_SPACING = 60
const EMBANKMENT_POST_SPACING = 16
const MAX_CROSSINGS = 8

function mergeGeometries(geos) {
  let totalVerts = 0
  const hasUV = geos.every((g) => !!g.attributes.uv)
  const normalized = geos.map((g) =>
    g.index ? { geo: g.toNonIndexed(), owned: true } : { geo: g, owned: false },
  )

  for (const { geo } of normalized) {
    if (!geo.attributes.normal) geo.computeVertexNormals()
    totalVerts += geo.attributes.position.count
  }

  const pos = new Float32Array(totalVerts * 3)
  const norm = new Float32Array(totalVerts * 3)
  const uv = hasUV ? new Float32Array(totalVerts * 2) : null

  let offset = 0
  for (const { geo, owned } of normalized) {
    const p = geo.attributes.position.array
    const n = geo.attributes.normal.array
    pos.set(p, offset * 3)
    norm.set(n, offset * 3)
    if (uv) uv.set(geo.attributes.uv.array, offset * 2)
    offset += geo.attributes.position.count
    if (owned) geo.dispose()
  }

  for (const g of geos) g.dispose()

  const merged = new THREE.BufferGeometry()
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3))
  if (uv) merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  merged.computeBoundingSphere()
  return merged
}

function makeStripeTexture() {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 32
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#f2efe9'
  ctx.fillRect(0, 0, c.width, c.height)

  ctx.fillStyle = '#cf2a27'
  for (let x = -32; x < c.width + 32; x += 32) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x + 16, 0)
    ctx.lineTo(x + 2, c.height)
    ctx.lineTo(x - 14, c.height)
    ctx.closePath()
    ctx.fill()
  }

  // Subtle top/bottom weather trim
  ctx.fillStyle = 'rgba(0,0,0,0.14)'
  ctx.fillRect(0, c.height - 3, c.width, 3)

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.needsUpdate = true
  return tex
}

function makeCrossbuckTexture() {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 64
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#f4f1ea'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.strokeStyle = '#1f2328'
  ctx.lineWidth = 5
  ctx.strokeRect(3, 3, c.width - 6, c.height - 6)
  ctx.fillStyle = '#1a1d21'
  ctx.font = 'bold 28px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('RAIL  ROAD', c.width / 2, c.height / 2 + 1)

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function makeMilepostTexture() {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 192
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#ece9e1'
  ctx.fillRect(0, 0, c.width, c.height)
  // Crisp black railway milepost cap & marker bars
  ctx.fillStyle = '#202428'
  ctx.fillRect(0, 0, c.width, 34)
  ctx.fillRect(10, 62, c.width - 20, 12)
  ctx.fillRect(10, 92, c.width - 20, 12)
  // Subtle gravel splash near base
  ctx.fillStyle = 'rgba(92, 86, 76, 0.35)'
  ctx.fillRect(0, 152, c.width, 40)

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

function segmentIntersect2D(ax, az, bx, bz, cx, cz, dx, dz) {
  const rX = bx - ax
  const rZ = bz - az
  const sX = dx - cx
  const sZ = dz - cz
  const denom = rX * sZ - rZ * sX
  if (Math.abs(denom) < 1e-6) return null
  const t = ((cx - ax) * sZ - (cz - az) * sX) / denom
  const u = ((cx - ax) * rZ - (cz - az) * rX) / denom
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { t, u, x: ax + t * rX, z: az + t * rZ }
  }
  return null
}

function findCrossings(curve, railLength, groundY) {
  const sampleCount = Math.max(120, Math.round(railLength / 3))
  const pts = curve.getSpacedPoints(sampleCount)
  const found = []

  // Scan secondary/connector roads & highway crossings against the rail polyline
  for (let pIdx = 0; pIdx < paths.length; pIdx++) {
    const road = paths[pIdx]
    for (let j = 1; j < road.length; j++) {
      const [cx, cz] = road[j - 1]
      const [dx, dz] = road[j]
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1]
        const b = pts[i]
        const hit = segmentIntersect2D(a.x, a.z, b.x, b.z, cx, cz, dx, dz)
        if (!hit) continue

        const gy = groundY(hit.x, hit.z)
        // Skip crossings over deep water or high bridges
        if (gy < -0.35 || a.y - gy > 1.8) continue

        const u = ((i - 1) + hit.t) / (pts.length - 1)
        const tooClose = found.some((f) => Math.hypot(f.x - hit.x, f.z - hit.z) < CROSSING_MIN_SPACING)
        if (tooClose) continue

        const tan = curve.getTangentAt(u % 1)
        found.push({
          x: hit.x,
          z: hit.z,
          u: u % 1,
          dist: u * railLength,
          y: a.y + (b.y - a.y) * hit.t,
          tanX: tan.x,
          tanZ: tan.z,
          roadX: dx - cx,
          roadZ: dz - cz,
        })
        if (found.length >= MAX_CROSSINGS) return found
      }
    }
  }

  return found
}

function createGantryFrameGeo() {
  const span = 6.8
  const half = span * 0.5
  const h = 5.9
  const legW = 0.28
  const parts = []

  const addBox = (w, hh, d, x, y, z, rz = 0) => {
    const g = new THREE.BoxGeometry(w, hh, d)
    if (rz) g.rotateZ(rz)
    g.translate(x, y, z)
    parts.push(g)
  }

  // Twin steel columns
  addBox(legW, h, legW, -half, h * 0.5, 0)
  addBox(legW, h, legW, half, h * 0.5, 0)

  // Upper twin chord crossbeam
  addBox(span + 0.5, 0.22, 0.3, 0, h - 0.15, 0)
  addBox(span + 0.5, 0.18, 0.3, 0, h - 0.85, 0)

  // Vertical web struts across top truss
  for (let i = -3; i <= 3; i++) {
    addBox(0.1, 0.72, 0.14, i * 1.05, h - 0.5, 0)
  }

  // Diagonal truss knee braces
  addBox(0.12, 1.35, 0.14, -half + 0.45, h - 1.25, 0, -0.78)
  addBox(0.12, 1.35, 0.14, half - 0.45, h - 1.25, 0, 0.78)

  return mergeGeometries(parts)
}

function createGantryFootingsGeo() {
  const half = 3.4
  const left = new THREE.BoxGeometry(0.85, 1.15, 0.85)
  left.translate(-half, -0.25, 0)
  const right = new THREE.BoxGeometry(0.85, 1.15, 0.85)
  right.translate(half, -0.25, 0)
  return mergeGeometries([left, right])
}

function createCrossbuckGeo() {
  const a = new THREE.BoxGeometry(1.55, 0.22, 0.06)
  a.rotateZ(0.68)
  const b = new THREE.BoxGeometry(1.55, 0.22, 0.06)
  b.rotateZ(-0.68)
  return mergeGeometries([a, b])
}

function createGateArmGeo() {
  // Pivot sits near x = 0, extending along +X across the road approach
  const arm = new THREE.BoxGeometry(4.4, 0.15, 0.08)
  arm.translate(2.05, 0, 0)
  return arm
}

function createGateHousingGeo() {
  const pivotBox = new THREE.BoxGeometry(0.42, 0.46, 0.34)
  pivotBox.translate(0, 1.05, 0)
  const counterweight = new THREE.BoxGeometry(0.55, 0.22, 0.18)
  counterweight.translate(-0.48, 1.02, 0)
  const lampBar = new THREE.BoxGeometry(0.76, 0.1, 0.1)
  lampBar.translate(0, 2.25, 0.08)
  const hoodL = new THREE.CylinderGeometry(0.16, 0.16, 0.18, 10)
  hoodL.rotateX(Math.PI / 2)
  hoodL.translate(-0.28, 2.25, 0.14)
  const hoodR = new THREE.CylinderGeometry(0.16, 0.16, 0.18, 10)
  hoodR.rotateX(Math.PI / 2)
  hoodR.translate(0.28, 2.25, 0.14)
  return mergeGeometries([pivotBox, counterweight, lampBar, hoodL, hoodR])
}

function createGatePostGeo() {
  const footing = new THREE.BoxGeometry(0.68, 0.95, 0.68)
  footing.translate(0, -0.18, 0)
  const mast = new THREE.CylinderGeometry(0.085, 0.105, 3.35, 8)
  mast.translate(0, 1.75, 0)
  return mergeGeometries([footing, mast])
}

function createSignalHeadGeo() {
  const parts = []
  const addHead = (x) => {
    const box = new THREE.BoxGeometry(0.52, 1.08, 0.42)
    box.translate(x, 5.4, 0)
    parts.push(box)
  }
  addHead(-0.95)
  addHead(0.95)
  return mergeGeometries(parts)
}

export function buildTrainPathPolish(scene, { railCurve = null, groundY = () => 0 } = {}) {
  const curve = railCurve || defaultRail
  const railLength = curve.getLength()
  const root = new THREE.Group()
  root.name = 'TrainPathPolish'

  const geometries = []
  const materials = []
  const textures = []

  const trackGeo = (g) => (geometries.push(g), g)
  const trackMat = (m) => (materials.push(m), m)
  const trackTex = (t) => (textures.push(t), t)

  const stripeTex = trackTex(makeStripeTexture())
  const crossbuckTex = trackTex(makeCrossbuckTexture())
  const milepostTex = trackTex(makeMilepostTexture())

  // Shared materials (zero THREE.PointLights)
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b444e, metalness: 0.72, roughness: 0.42 }),
  )
  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x7b7871, roughness: 0.94, metalness: 0.04 }),
  )
  const darkIronMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x24282e, metalness: 0.55, roughness: 0.5 }),
  )
  const galvMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xaeb6bf, metalness: 0.75, roughness: 0.35 }),
  )
  const gateArmMat = trackMat(
    new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.62, metalness: 0.08 }),
  )
  const crossbuckMat = trackMat(
    new THREE.MeshStandardMaterial({ map: crossbuckTex, roughness: 0.5, metalness: 0.05 }),
  )
  const milepostMat = trackMat(
    new THREE.MeshStandardMaterial({ map: milepostTex, roughness: 0.78, metalness: 0.05 }),
  )
  const embankmentPostMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xd9d4c7, roughness: 0.88, metalness: 0.04 }),
  )
  const embankmentCapMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x393c40, roughness: 0.7, metalness: 0.2 }),
  )

  // Pulsing emissive signal lamp materials (updated in update() with zero allocations)
  const emeraldLampMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x10e58d,
      emissive: 0x0ed47e,
      emissiveIntensity: 2.2,
      roughness: 0.25,
    }),
  )
  const amberLampMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffb627,
      emissive: 0xff9f1c,
      emissiveIntensity: 1.6,
      roughness: 0.25,
    }),
  )
  const crossingLampMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      emissive: 0xe62020,
      emissiveIntensity: 1.8,
      roughness: 0.25,
    }),
  )

  const dummy = new THREE.Object3D()

  // ---------------------------------------------------------------------------
  // 1. Railway Crossing Gates (paired flanking posts where roads meet track)
  // ---------------------------------------------------------------------------
  const crossings = findCrossings(curve, railLength, groundY)
  const crossingDistList = crossings.map((c) => c.dist)
  const isNearCrossing = (d, pad) =>
    crossingDistList.some((cd) => {
      const diff = Math.abs(d - cd)
      return Math.min(diff, railLength - diff) < pad
    })

  if (crossings.length > 0) {
    const gateCount = crossings.length * 2
    const postGeo = trackGeo(createGatePostGeo())
    const housingGeo = trackGeo(createGateHousingGeo())
    const armGeo = trackGeo(createGateArmGeo())
    const buckGeo = trackGeo(createCrossbuckGeo())
    const lampGeo = trackGeo(new THREE.SphereGeometry(0.11, 10, 8))

    const gatePosts = new THREE.InstancedMesh(postGeo, galvMat, gateCount)
    const gateHousings = new THREE.InstancedMesh(housingGeo, darkIronMat, gateCount)
    const gateArms = new THREE.InstancedMesh(armGeo, gateArmMat, gateCount)
    const gateBucks = new THREE.InstancedMesh(buckGeo, crossbuckMat, gateCount)
    const gateLamps = new THREE.InstancedMesh(lampGeo, crossingLampMat, gateCount * 2)

    gatePosts.castShadow = true
    gatePosts.receiveShadow = true
    gateArms.castShadow = true

    let idx = 0
    let lIdx = 0
    for (const c of crossings) {
      const lenT = Math.hypot(c.tanX, c.tanZ) || 1
      const tx = c.tanX / lenT
      const tz = c.tanZ / lenT
      // Left/right normals perpendicular to the rail
      const nx = -tz
      const nz = tx
      const baseYaw = Math.atan2(tx, tz)

      for (const side of [-1, 1]) {
        const px = c.x + nx * side * 3.35 - tx * side * 2.15
        const pz = c.z + nz * side * 3.35 - tz * side * 2.15
        const py = Math.max(groundY(px, pz), c.y - 0.15)
        // Orient arm slightly raised so it reads authentically without blocking travel
        const yaw = side > 0 ? baseYaw + Math.PI * 0.5 : baseYaw - Math.PI * 0.5

        dummy.position.set(px, py, pz)
        dummy.rotation.set(0, yaw, 0)
        dummy.scale.set(1, 1, 1)
        dummy.updateMatrix()
        gatePosts.setMatrixAt(idx, dummy.matrix)
        gateHousings.setMatrixAt(idx, dummy.matrix)

        // Gate arm raised gently (~14 degrees) from pivot
        dummy.position.set(px, py + 1.05, pz)
        dummy.rotation.set(0, yaw, 0.24)
        dummy.updateMatrix()
        gateArms.setMatrixAt(idx, dummy.matrix)

        // Crossbuck mounted near top of mast
        dummy.position.set(px, py + 2.95, pz)
        dummy.rotation.set(0, yaw, 0)
        dummy.translateZ(0.11)
        dummy.updateMatrix()
        gateBucks.setMatrixAt(idx, dummy.matrix)

        // Twin pulsing warning lamps inside the hoods
        for (const lx of [-0.28, 0.28]) {
          dummy.position.set(px, py + 2.25, pz)
          dummy.rotation.set(0, yaw, 0)
          dummy.translateX(lx)
          dummy.translateZ(0.22)
          dummy.updateMatrix()
          gateLamps.setMatrixAt(lIdx++, dummy.matrix)
        }

        idx++
      }
    }

    for (const m of [gatePosts, gateHousings, gateArms, gateBucks, gateLamps]) {
      m.instanceMatrix.needsUpdate = true
      root.add(m)
    }
  }

  // ---------------------------------------------------------------------------
  // 2. Overhead Signal Gantries with Emissive Emerald / Amber Lamps
  // ---------------------------------------------------------------------------
  const gantryPositions = []
  for (let d = 38; d < railLength - 24; d += GANTRY_SPACING) {
    if (isNearCrossing(d, 18)) continue
    const u = d / railLength
    const p = curve.getPointAt(u)
    const gy = groundY(p.x, p.z)
    // Skip deep water spans
    if (gy < -1.0) continue
    const tan = curve.getTangentAt(u)
    gantryPositions.push({ p, tan, gy, d })
  }

  if (gantryPositions.length > 0) {
    const frameGeo = trackGeo(createGantryFrameGeo())
    const footingsGeo = trackGeo(createGantryFootingsGeo())
    const headsGeo = trackGeo(createSignalHeadGeo())
    const lampLensGeo = trackGeo(new THREE.SphereGeometry(0.15, 10, 8))

    const gFrames = new THREE.InstancedMesh(frameGeo, steelMat, gantryPositions.length)
    const gFootings = new THREE.InstancedMesh(footingsGeo, concreteMat, gantryPositions.length)
    const gHeads = new THREE.InstancedMesh(headsGeo, darkIronMat, gantryPositions.length)
    const gEmerald = new THREE.InstancedMesh(lampLensGeo, emeraldLampMat, gantryPositions.length * 2)
    const gAmber = new THREE.InstancedMesh(lampLensGeo, amberLampMat, gantryPositions.length * 2)

    gFrames.castShadow = true
    gFrames.receiveShadow = true
    gHeads.castShadow = true

    let eIdx = 0
    let aIdx = 0
    for (let i = 0; i < gantryPositions.length; i++) {
      const { p, tan, gy } = gantryPositions[i]
      const yaw = Math.atan2(tan.x, tan.z)
      const baseY = Math.max(p.y - 0.12, gy)

      dummy.position.set(p.x, baseY, p.z)
      dummy.rotation.set(0, yaw, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      gFrames.setMatrixAt(i, dummy.matrix)
      gFootings.setMatrixAt(i, dummy.matrix)
      gHeads.setMatrixAt(i, dummy.matrix)

      // Both front & rear glowing signal aspects on each gantry head
      for (const faceZ of [0.22, -0.22]) {
        // Left head: emerald proceed aspect
        dummy.position.set(p.x, baseY + 5.6, p.z)
        dummy.rotation.set(0, yaw, 0)
        dummy.translateX(-0.95)
        dummy.translateZ(faceZ)
        dummy.updateMatrix()
        gEmerald.setMatrixAt(eIdx++, dummy.matrix)

        // Right head: amber caution/approach aspect
        dummy.position.set(p.x, baseY + 5.2, p.z)
        dummy.rotation.set(0, yaw, 0)
        dummy.translateX(0.95)
        dummy.translateZ(faceZ)
        dummy.updateMatrix()
        gAmber.setMatrixAt(aIdx++, dummy.matrix)
      }
    }

    for (const m of [gFrames, gFootings, gHeads, gEmerald, gAmber]) {
      m.instanceMatrix.needsUpdate = true
      root.add(m)
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Trackside Milepost Markers & Gravel Embankment Posts
  // ---------------------------------------------------------------------------
  const mileposts = []
  for (let d = 14; d < railLength; d += MILEPOST_SPACING) {
    if (isNearCrossing(d, 10)) continue
    const u = d / railLength
    const p = curve.getPointAt(u)
    const tan = curve.getTangentAt(u)
    const nx = -tan.z
    const nz = tan.x
    const nLen = Math.hypot(nx, nz) || 1
    const mx = p.x + (nx / nLen) * 2.65
    const mz = p.z + (nz / nLen) * 2.65
    const gy = groundY(mx, mz)
    if (gy < -0.5 || p.y - gy > 2.2) continue
    mileposts.push({ x: mx, y: Math.max(gy - 0.15, p.y - 0.9), z: mz, yaw: Math.atan2(tan.x, tan.z) })
  }

  if (mileposts.length > 0) {
    const mpGeo = trackGeo(new THREE.BoxGeometry(0.24, 1.38, 0.16))
    const mpMesh = new THREE.InstancedMesh(mpGeo, milepostMat, mileposts.length)
    mpMesh.castShadow = true
    mpMesh.receiveShadow = true
    for (let i = 0; i < mileposts.length; i++) {
      const m = mileposts[i]
      dummy.position.set(m.x, m.y + 0.69, m.z)
      dummy.rotation.set(0, m.yaw, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      mpMesh.setMatrixAt(i, dummy.matrix)
    }
    mpMesh.instanceMatrix.needsUpdate = true
    root.add(mpMesh)
  }

  const embankmentPosts = []
  for (let d = 4; d < railLength; d += EMBANKMENT_POST_SPACING) {
    if (isNearCrossing(d, 8)) continue
    const u = d / railLength
    const p = curve.getPointAt(u)
    const tan = curve.getTangentAt(u)
    const nx = -tan.z
    const nz = tan.x
    const nLen = Math.hypot(nx, nz) || 1
    for (const side of [-1, 1]) {
      const ex = p.x + (nx / nLen) * side * 2.12
      const ez = p.z + (nz / nLen) * side * 2.12
      const gy = groundY(ex, ez)
      if (gy < -0.4 || p.y - gy > 1.6) continue
      embankmentPosts.push({ x: ex, y: gy - 0.1, z: ez, yaw: Math.atan2(tan.x, tan.z) })
    }
  }

  if (embankmentPosts.length > 0) {
    const epBodyGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.68, 0.14))
    const epCapGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.14, 0.16))
    const epBodies = new THREE.InstancedMesh(epBodyGeo, embankmentPostMat, embankmentPosts.length)
    const epCaps = new THREE.InstancedMesh(epCapGeo, embankmentCapMat, embankmentPosts.length)
    epBodies.receiveShadow = true
    for (let i = 0; i < embankmentPosts.length; i++) {
      const e = embankmentPosts[i]
      dummy.position.set(e.x, e.y + 0.34, e.z)
      dummy.rotation.set(0, e.yaw, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      epBodies.setMatrixAt(i, dummy.matrix)

      dummy.position.set(e.x, e.y + 0.64, e.z)
      dummy.updateMatrix()
      epCaps.setMatrixAt(i, dummy.matrix)
    }
    epBodies.instanceMatrix.needsUpdate = true
    epCaps.instanceMatrix.needsUpdate = true
    root.add(epBodies)
    root.add(epCaps)
  }

  if (scene && typeof scene.add === 'function') {
    scene.add(root)
  }

  let elapsed = 0

  return {
    root,
    update(dt, time) {
      const t = Number.isFinite(time) ? time : (elapsed += dt || 0)
      // Gentle, zero-allocation emissive pulse across signal & crossing lamps
      emeraldLampMat.emissiveIntensity = 1.9 + Math.sin(t * 1.4) * 0.45
      amberLampMat.emissiveIntensity = 1.45 + Math.sin(t * 2.1 + 1.6) * 0.65
      crossingLampMat.emissiveIntensity = 1.5 + Math.sin(t * 4.2) * 0.85
    },
    dispose() {
      if (root.parent) root.parent.remove(root)
      for (const g of geometries) g.dispose()
      for (const m of materials) m.dispose()
      for (const t of textures) t.dispose()
    },
  }
}
