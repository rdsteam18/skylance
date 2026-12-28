// src/world/VillageRoadConnector.js
// Curved cobblestone connecting roads, junction signposts, wooden mile-posts,
// and warm emissive roadside lantern posts (zero PointLights, minimal draw calls).
import * as THREE from 'three'

// Deterministic PRNG for repeatable cobblestone jitter, mile-post lean, and stone tint.
function createRng(seed = 842103) {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

// Reusable math temporaries (hoisted to avoid any allocations during build/update).
const _up = new THREE.Vector3(0, 1, 0)
const _normal = new THREE.Vector3()
const _tangent = new THREE.Vector3()
const _right = new THREE.Vector3()
const _pos = new THREE.Vector3()
const _quat = new THREE.Quaternion()
const _scale = new THREE.Vector3()
const _mat = new THREE.Matrix4()
const _basisMat = new THREE.Matrix4()
const _color = new THREE.Color()
const _leanQuat = new THREE.Quaternion()
const _yawQuat = new THREE.Quaternion()
const _axisZ = new THREE.Vector3(0, 0, 1)

/**
 * Simple self-contained BufferGeometry merger to keep draw calls minimal.
 */
function mergeGeometries(geos) {
  let totalVerts = 0
  const normalized = geos.map((g) => {
    const nonIdx = g.index ? g.toNonIndexed() : g
    if (!nonIdx.attributes.normal) nonIdx.computeVertexNormals()
    totalVerts += nonIdx.attributes.position.count
    return nonIdx
  })

  const pos = new Float32Array(totalVerts * 3)
  const norm = new Float32Array(totalVerts * 3)
  let offset = 0
  for (const g of normalized) {
    pos.set(g.attributes.position.array, offset * 3)
    norm.set(g.attributes.normal.array, offset * 3)
    offset += g.attributes.position.count
    g.dispose()
  }

  const merged = new THREE.BufferGeometry()
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3))
  merged.computeBoundingSphere()
  return merged
}

/**
 * Estimate terrain surface normal at (x, z) using central finite differences.
 */
function sampleNormal(groundY, x, z, out) {
  const e = 0.85
  const hL = groundY(x - e, z)
  const hR = groundY(x + e, z)
  const hD = groundY(x, z - e)
  const hU = groundY(x, z + e)
  return out.set(hL - hR, 2 * e, hD - hU).normalize()
}

/**
 * Pointed wooden directional arrow plank geometry pointing along +X.
 */
function createArrowBoardGeometry(length = 1.45, height = 0.30, depth = 0.06) {
  const tip = 0.28
  const hw = length * 0.5
  const hh = height * 0.5
  const shape = new THREE.Shape()
  shape.moveTo(-hw, -hh)
  shape.lineTo(hw - tip, -hh)
  shape.lineTo(hw, 0)
  shape.lineTo(hw - tip, hh)
  shape.lineTo(-hw, hh)
  shape.closePath()

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 1,
    curveSegments: 1,
  })
  geo.translate(tip * 0.15, 0, -depth * 0.5)
  geo.computeVertexNormals()
  return geo
}

/**
 * Build a composite timber lantern post (vertical shaft + cross-arm + diagonal brace).
 */
function createLanternPostGeometry() {
  const shaft = new THREE.CylinderGeometry(0.085, 0.125, 3.6, 6)
  shaft.translate(0, 1.8, 0)

  const arm = new THREE.BoxGeometry(0.88, 0.09, 0.09)
  arm.translate(0.36, 3.42, 0)

  const brace = new THREE.BoxGeometry(0.56, 0.065, 0.065)
  brace.rotateZ(Math.PI * 0.25)
  brace.translate(0.22, 3.16, 0)

  const finial = new THREE.ConeGeometry(0.11, 0.2, 6)
  finial.translate(0, 3.7, 0)

  const foot = new THREE.CylinderGeometry(0.17, 0.21, 0.26, 6)
  foot.translate(0, 0.13, 0)

  return mergeGeometries([shaft, arm, brace, finial, foot])
}

/**
 * Build curved road definitions routed cleanly around lakes and structures.
 */
function createRoadDefinitions() {
  return [
    {
      name: 'Firstia-TimberMill',
      width: 3.4,
      slabStep: 2.35,
      lanternStep: 22,
      mileStep: 28,
      points: [
        [-14, 72],
        [-30, 32],
        [-58, -10],
        [-88, -54],
        [-86, -98],
        [-72, -135],
      ],
    },
    {
      name: 'Firstia-Tidewatch',
      width: 3.4,
      slabStep: 2.35,
      lanternStep: 22,
      mileStep: 28,
      points: [
        [-14, 72],
        [6, 40],
        [14, 2],
        [20, -34],
        [40, -64],
        [68, -85],
      ],
    },
    {
      name: 'WestVillage-CastleGate',
      width: 3.6,
      slabStep: 2.35,
      lanternStep: 20,
      mileStep: 26,
      points: [
        [-220, -30],
        [-214, -62],
        [-235, -96],
        [-218, -126],
        [-220, -149],
      ],
    },
  ]
}

/**
 * Crossroads signposts placed slightly clear of road curbs, with arrow boards
 * angled directly toward adjacent towns/citadel.
 */
const SIGNPOST_NODES = [
  // Firstia Grand Town north crossroads
  {
    x: -10.2,
    z: 60.5,
    arrows: [
      { tx: -72, tz: -135, y: 2.52, color: 0xc29b68 }, // Aetherwind Timber Mill
      { tx: 68, tz: -85, y: 2.12, color: 0xb7905d },   // Tidewatch Harbor
    ],
  },
  // Mid-road fork marker near Firstia north approach
  {
    x: -23.5,
    z: 42.0,
    arrows: [
      { tx: -72, tz: -135, y: 2.48, color: 0xc09864 },
      { tx: -14, tz: 72, y: 2.08, color: 0xab8658 },
    ],
  },
  // Aetherwind Timber Mill approach
  {
    x: -76.5,
    z: -124.0,
    arrows: [
      { tx: -14, tz: 72, y: 2.48, color: 0xc29b68 },   // Firstia Grand Town
    ],
  },
  // Tidewatch Harbor approach
  {
    x: 56.5,
    z: -74.5,
    arrows: [
      { tx: -14, tz: 72, y: 2.48, color: 0xc29b68 },   // Firstia Grand Town
    ],
  },
  // West Village exit toward Castle Gatehouse
  {
    x: -215.6,
    z: -41.5,
    arrows: [
      { tx: -220, tz: -152, y: 2.52, color: 0xbf9660 }, // Castle Gatehouse
    ],
  },
  // Castle Gatehouse approach back to West Village
  {
    x: -215.2,
    z: -140.5,
    arrows: [
      { tx: -220, tz: -30, y: 2.48, color: 0xb48c59 },  // West Village
    ],
  },
]

export function buildVillageRoadConnector(scene, { groundY = (x, z) => 0 } = {}) {
  const root = new THREE.Group()
  root.name = 'VillageRoadConnector'

  const rng = createRng(842103)
  const roads = createRoadDefinitions()

  const slabTransforms = []
  const slabColors = []
  const curbTransforms = []
  const curbColors = []
  const mileTransforms = []
  const lanternTransforms = [] // { x, y, z, yaw }

  const cobblePalette = [0x8b867d, 0x948e84, 0x7e7a72, 0x898176, 0x9a9387]
  const curbPalette = [0x6e6a63, 0x77726a, 0x66625b]

  // Sample all three connecting roads into transform buffers.
  for (let rIdx = 0; rIdx < roads.length; rIdx++) {
    const road = roads[rIdx]
    const curvePts = road.points.map(([x, z]) => new THREE.Vector3(x, 0, z))
    const curve = new THREE.CatmullRomCurve3(curvePts, false, 'centripetal', 0.45)
    const totalLen = curve.getLength()

    // 1) Cobblestone slabs & paired edging curbs
    const slabCount = Math.max(2, Math.floor(totalLen / road.slabStep))
    for (let i = 0; i <= slabCount; i++) {
      const u = i / slabCount
      curve.getPointAt(u, _pos)
      curve.getTangentAt(u, _tangent)
      _tangent.y = 0
      if (_tangent.lengthSq() < 1e-6) _tangent.set(0, 0, 1)
      _tangent.normalize()

      const y = groundY(_pos.x, _pos.z) + 0.12
      sampleNormal(groundY, _pos.x, _pos.z, _normal)

      // Orthonormal basis aligned with terrain normal & road tangent
      _right.crossVectors(_tangent, _normal).normalize()
      const fwd = _tangent.clone().crossVectors(_normal, _right).normalize()
      _basisMat.makeBasis(_right, _normal, fwd)
      _quat.setFromRotationMatrix(_basisMat)

      const jitterW = 0.94 + rng() * 0.12
      const jitterL = 0.95 + rng() * 0.10
      const jitterYaw = (rng() - 0.5) * 0.04
      _yawQuat.setFromAxisAngle(_up, jitterYaw)
      _quat.multiply(_yawQuat)

      _scale.set(road.width * jitterW, 1, road.slabStep * 1.08 * jitterL)
      _mat.compose(new THREE.Vector3(_pos.x, y, _pos.z), _quat, _scale)
      slabTransforms.push(_mat.clone())
      slabColors.push(cobblePalette[Math.floor(rng() * cobblePalette.length)])

      // Curb stones on both sides
      const curbOffset = road.width * 0.5 + 0.22
      for (const side of [-1, 1]) {
        const cx = _pos.x + _right.x * curbOffset * side
        const cz = _pos.z + _right.z * curbOffset * side
        const cy = groundY(cx, cz) + 0.13
        sampleNormal(groundY, cx, cz, _normal)
        _right.crossVectors(_tangent, _normal).normalize()
        fwd.crossVectors(_normal, _right).normalize()
        _basisMat.makeBasis(_right, _normal, fwd)
        _quat.setFromRotationMatrix(_basisMat)
        _scale.set(1, 0.9 + rng() * 0.25, road.slabStep * 0.92)
        _mat.compose(new THREE.Vector3(cx, cy, cz), _quat, _scale)
        curbTransforms.push(_mat.clone())
        curbColors.push(curbPalette[Math.floor(rng() * curbPalette.length)])
      }
    }

    // 2) Wooden mile-posts along the roadside (alternating sides)
    const mileCount = Math.max(1, Math.floor(totalLen / road.mileStep))
    for (let i = 1; i < mileCount; i++) {
      const u = i / mileCount
      curve.getPointAt(u, _pos)
      curve.getTangentAt(u, _tangent)
      _tangent.y = 0
      _tangent.normalize()
      _right.set(-_tangent.z, 0, _tangent.x)

      const side = i % 2 === 0 ? 1 : -1
      const offset = road.width * 0.5 + 1.05
      const mx = _pos.x + _right.x * offset * side
      const mz = _pos.z + _right.z * offset * side
      const my = groundY(mx, mz)

      const yaw = Math.atan2(_tangent.x, _tangent.z) + (rng() - 0.5) * 0.25
      _quat.setFromAxisAngle(_up, yaw)
      _leanQuat.setFromAxisAngle(_axisZ, (rng() - 0.5) * 0.08)
      _quat.multiply(_leanQuat)
      _scale.set(1, 0.92 + rng() * 0.18, 1)
      _mat.compose(new THREE.Vector3(mx, my, mz), _quat, _scale)
      mileTransforms.push(_mat.clone())
    }

    // 3) Roadside lantern posts (alternating sides, arm aimed over the road)
    const lanternCount = Math.max(2, Math.floor(totalLen / road.lanternStep))
    for (let i = 0; i <= lanternCount; i++) {
      const u = Math.min(0.985, Math.max(0.015, i / lanternCount))
      curve.getPointAt(u, _pos)
      curve.getTangentAt(u, _tangent)
      _tangent.y = 0
      _tangent.normalize()
      _right.set(-_tangent.z, 0, _tangent.x)

      const side = (i + rIdx) % 2 === 0 ? 1 : -1
      const offset = road.width * 0.5 + 1.35
      const lx = _pos.x + _right.x * offset * side
      const lz = _pos.z + _right.z * offset * side
      const ly = groundY(lx, lz)

      // Rotate so the +X cross-arm points back inward toward the road center.
      const toRoadX = _pos.x - lx
      const toRoadZ = _pos.z - lz
      const yaw = Math.atan2(-toRoadZ, toRoadX)
      lanternTransforms.push({ x: lx, y: ly, z: lz, yaw })
    }
  }

  // Materials (shared, disposed in dispose())
  const geometries = []
  const materials = []

  const slabGeo = new THREE.BoxGeometry(1, 0.22, 1)
  const slabMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.04,
  })
  geometries.push(slabGeo)
  materials.push(slabMat)

  const curbGeo = new THREE.BoxGeometry(0.32, 0.26, 1)
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.95,
    metalness: 0.02,
  })
  geometries.push(curbGeo)
  materials.push(curbMat)

  const woodPostGeo = new THREE.CylinderGeometry(0.085, 0.105, 1.05, 6)
  woodPostGeo.translate(0, 0.525, 0)
  const woodPostMat = new THREE.MeshStandardMaterial({
    color: 0x6b4b2e,
    roughness: 0.9,
    metalness: 0.02,
  })
  geometries.push(woodPostGeo)
  materials.push(woodPostMat)

  const signPoleGeo = new THREE.CylinderGeometry(0.075, 0.10, 2.85, 6)
  signPoleGeo.translate(0, 1.425, 0)
  const signPoleMat = new THREE.MeshStandardMaterial({
    color: 0x563b24,
    roughness: 0.88,
    metalness: 0.03,
  })
  geometries.push(signPoleGeo)
  materials.push(signPoleMat)

  const arrowGeo = createArrowBoardGeometry(1.45, 0.30, 0.06)
  const arrowMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.02,
  })
  geometries.push(arrowGeo)
  materials.push(arrowMat)

  const lanternPostGeo = createLanternPostGeometry()
  const lanternPostMat = new THREE.MeshStandardMaterial({
    color: 0x3b3532,
    roughness: 0.72,
    metalness: 0.35,
  })
  geometries.push(lanternPostGeo)
  materials.push(lanternPostMat)

  const lanternCapGeo = new THREE.ConeGeometry(0.21, 0.16, 6)
  const lanternCapMat = new THREE.MeshStandardMaterial({
    color: 0x262428,
    roughness: 0.6,
    metalness: 0.55,
  })
  geometries.push(lanternCapGeo)
  materials.push(lanternCapMat)

  // Warm emissive lantern bulb — ZERO THREE.PointLight!
  const lanternBulbGeo = new THREE.CylinderGeometry(0.11, 0.095, 0.24, 6)
  const lanternBulbMat = new THREE.MeshStandardMaterial({
    color: 0xffe4a8,
    emissive: 0xffa838,
    emissiveIntensity: 1.55,
    roughness: 0.25,
    metalness: 0.05,
  })
  geometries.push(lanternBulbGeo)
  materials.push(lanternBulbMat)

  // InstancedMesh: Cobblestone road slabs
  const slabMesh = new THREE.InstancedMesh(slabGeo, slabMat, slabTransforms.length)
  slabMesh.name = 'VillageCobbleSlabs'
  slabMesh.receiveShadow = true
  for (let i = 0; i < slabTransforms.length; i++) {
    slabMesh.setMatrixAt(i, slabTransforms[i])
    _color.setHex(slabColors[i])
    slabMesh.setColorAt(i, _color)
  }
  slabMesh.instanceMatrix.needsUpdate = true
  if (slabMesh.instanceColor) slabMesh.instanceColor.needsUpdate = true
  root.add(slabMesh)

  // InstancedMesh: Road edging curb stones
  const curbMesh = new THREE.InstancedMesh(curbGeo, curbMat, curbTransforms.length)
  curbMesh.name = 'VillageRoadCurbs'
  curbMesh.receiveShadow = true
  curbMesh.castShadow = false
  for (let i = 0; i < curbTransforms.length; i++) {
    curbMesh.setMatrixAt(i, curbTransforms[i])
    _color.setHex(curbColors[i])
    curbMesh.setColorAt(i, _color)
  }
  curbMesh.instanceMatrix.needsUpdate = true
  if (curbMesh.instanceColor) curbMesh.instanceColor.needsUpdate = true
  root.add(curbMesh)

  // InstancedMesh: Wooden mile-posts
  const mileMesh = new THREE.InstancedMesh(woodPostGeo, woodPostMat, mileTransforms.length)
  mileMesh.name = 'VillageMilePosts'
  mileMesh.castShadow = true
  mileMesh.receiveShadow = true
  for (let i = 0; i < mileTransforms.length; i++) {
    mileMesh.setMatrixAt(i, mileTransforms[i])
  }
  mileMesh.instanceMatrix.needsUpdate = true
  root.add(mileMesh)

  // InstancedMesh: Junction signpost poles & directional arrow boards
  const totalArrows = SIGNPOST_NODES.reduce((acc, n) => acc + n.arrows.length, 0)
  const signPoleMesh = new THREE.InstancedMesh(signPoleGeo, signPoleMat, SIGNPOST_NODES.length)
  signPoleMesh.name = 'VillageSignPoles'
  signPoleMesh.castShadow = true
  signPoleMesh.receiveShadow = true

  const arrowMesh = new THREE.InstancedMesh(arrowGeo, arrowMat, totalArrows)
  arrowMesh.name = 'VillageSignArrows'
  arrowMesh.castShadow = true

  let aIdx = 0
  for (let i = 0; i < SIGNPOST_NODES.length; i++) {
    const node = SIGNPOST_NODES[i]
    const gy = groundY(node.x, node.z)
    _quat.identity()
    _scale.set(1, 1, 1)
    _mat.compose(new THREE.Vector3(node.x, gy, node.z), _quat, _scale)
    signPoleMesh.setMatrixAt(i, _mat)

    for (let j = 0; j < node.arrows.length; j++) {
      const arr = node.arrows[j]
      const dx = arr.tx - node.x
      const dz = arr.tz - node.z
      const yaw = Math.atan2(-dz, dx)
      _quat.setFromAxisAngle(_up, yaw)
      _mat.compose(new THREE.Vector3(node.x, gy + arr.y, node.z), _quat, _scale)
      arrowMesh.setMatrixAt(aIdx, _mat)
      _color.setHex(arr.color)
      arrowMesh.setColorAt(aIdx, _color)
      aIdx++
    }
  }
  signPoleMesh.instanceMatrix.needsUpdate = true
  arrowMesh.instanceMatrix.needsUpdate = true
  if (arrowMesh.instanceColor) arrowMesh.instanceColor.needsUpdate = true
  root.add(signPoleMesh)
  root.add(arrowMesh)

  // InstancedMesh: Roadside lantern posts, caps, and warm emissive bulbs
  const lCount = lanternTransforms.length
  const lanternPostMesh = new THREE.InstancedMesh(lanternPostGeo, lanternPostMat, lCount)
  lanternPostMesh.name = 'VillageLanternPosts'
  lanternPostMesh.castShadow = true
  lanternPostMesh.receiveShadow = true

  const lanternCapMesh = new THREE.InstancedMesh(lanternCapGeo, lanternCapMat, lCount)
  lanternCapMesh.name = 'VillageLanternCaps'

  const lanternBulbMesh = new THREE.InstancedMesh(lanternBulbGeo, lanternBulbMat, lCount)
  lanternBulbMesh.name = 'VillageLanternBulbs'

  for (let i = 0; i < lCount; i++) {
    const lp = lanternTransforms[i]
    _quat.setFromAxisAngle(_up, lp.yaw)
    _scale.set(1, 1, 1)
    _mat.compose(new THREE.Vector3(lp.x, lp.y, lp.z), _quat, _scale)
    lanternPostMesh.setMatrixAt(i, _mat)

    // Lantern hangs beneath the tip of the +X cross-arm (offset 0.72 along local +X).
    const cosY = Math.cos(lp.yaw)
    const sinY = Math.sin(lp.yaw)
    const hx = lp.x + cosY * 0.72
    const hz = lp.z - sinY * 0.72

    _mat.compose(new THREE.Vector3(hx, lp.y + 3.24, hz), _quat, _scale)
    lanternCapMesh.setMatrixAt(i, _mat)

    _mat.compose(new THREE.Vector3(hx, lp.y + 3.06, hz), _quat, _scale)
    lanternBulbMesh.setMatrixAt(i, _mat)
  }
  lanternPostMesh.instanceMatrix.needsUpdate = true
  lanternCapMesh.instanceMatrix.needsUpdate = true
  lanternBulbMesh.instanceMatrix.needsUpdate = true
  root.add(lanternPostMesh)
  root.add(lanternCapMesh)
  root.add(lanternBulbMesh)

  if (scene) scene.add(root)

  let elapsed = 0
  function update(dt = 0, time) {
    const t = typeof time === 'number' ? time : (elapsed += dt)
    // Gentle warm lantern shimmer via a single shared material scalar (zero allocations).
    lanternBulbMat.emissiveIntensity = 1.48 + Math.sin(t * 2.4) * 0.12 + Math.sin(t * 5.7) * 0.05
  }

  function dispose() {
    if (root.parent) root.parent.remove(root)
    for (let i = 0; i < geometries.length; i++) geometries[i].dispose()
    for (let i = 0; i < materials.length; i++) materials[i].dispose()
  }

  return { root, update, dispose, slabTransforms, curbTransforms, mileTransforms, lanternTransforms }
}
