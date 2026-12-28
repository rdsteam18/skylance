import * as THREE from 'three'

// Deterministic Mulberry32-style PRNG so scenery layout is stable across reloads.
function createRng(seed = 202607) {
  let s = seed >>> 0
  return (min = 0, max = 1) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return min + ((max - min) * s) / 4294967296
  }
}

/**
 * Simple indexed/non-indexed BufferGeometry merger to keep draw calls minimal
 * without pulling in extra addon imports.
 */
function mergeGeometries(geos) {
  let totalVerts = 0
  const hasUV = geos.every((g) => !!g.attributes.uv)
  const hasColor = geos.every((g) => !!g.attributes.color)
  const normalized = geos.map((g) => (g.index ? { geo: g.toNonIndexed(), temp: true } : { geo: g, temp: false }))

  for (const { geo: g } of normalized) {
    if (!g.attributes.normal) g.computeVertexNormals()
    totalVerts += g.attributes.position.count
  }

  const pos = new Float32Array(totalVerts * 3)
  const norm = new Float32Array(totalVerts * 3)
  const uv = hasUV ? new Float32Array(totalVerts * 2) : null
  const col = hasColor ? new Float32Array(totalVerts * 3) : null

  let vOffset = 0
  for (const { geo: g, temp } of normalized) {
    const p = g.attributes.position.array
    const n = g.attributes.normal.array
    pos.set(p, vOffset * 3)
    norm.set(n, vOffset * 3)
    if (uv) uv.set(g.attributes.uv.array, vOffset * 2)
    if (col) col.set(g.attributes.color.array, vOffset * 3)
    vOffset += g.attributes.position.count
    if (temp) g.dispose()
  }

  const merged = new THREE.BufferGeometry()
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3))
  if (uv) merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  if (col) merged.setAttribute('color', new THREE.BufferAttribute(col, 3))
  merged.computeBoundingSphere()
  return merged
}

/**
 * Procedural W-beam corrugated highway guardrail segment oriented along +Z.
 */
function createGuardrailGeometry(length = 4.0) {
  const shape = new THREE.Shape()
  // W-beam cross-section profile (width along X, height along Y)
  shape.moveTo(-0.04, -0.17)
  shape.lineTo(0.05, -0.14)
  shape.lineTo(0.07, -0.06)
  shape.lineTo(-0.01, 0.0)
  shape.lineTo(0.07, 0.06)
  shape.lineTo(0.05, 0.14)
  shape.lineTo(-0.04, 0.17)
  shape.lineTo(-0.08, 0.15)
  shape.lineTo(0.01, 0.08)
  shape.lineTo(-0.06, 0.0)
  shape.lineTo(0.01, -0.08)
  shape.lineTo(-0.08, -0.15)
  shape.closePath()

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: length,
    bevelEnabled: false,
    steps: 1,
    curveSegments: 1,
  })
  geo.translate(0, 0, -length * 0.5)
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return geo
}

/**
 * Tapered tree trunk with subtle root flare and bottom-to-top AO vertex colors.
 */
function createTrunkGeometry() {
  const geo = new THREE.CylinderGeometry(0.16, 0.34, 4.6, 7, 3)
  geo.translate(0, 2.1, 0)
  const pos = geo.attributes.position
  const colors = new Float32Array(pos.count * 3)
  const c = new THREE.Color()

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const t = Math.max(0, Math.min(1, y / 4.6))
    // Root flare near ground
    if (y < 0.7) {
      const flare = 1 + (0.7 - y) * 0.55
      pos.setX(i, x * flare)
      pos.setZ(i, z * flare)
    }
    // Slight organic lean
    pos.setX(i, pos.getX(i) + Math.sin(t * 2.4) * 0.14)
    // AO darkening at base
    const ao = 0.55 + t * 0.45
    c.setRGB(ao, ao * 0.96, ao * 0.92)
    colors[i * 3] = c.r
    colors[i * 3 + 1] = c.g
    colors[i * 3 + 2] = c.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return geo
}

/**
 * Multi-lobe organic highway tree canopy merged into a single BufferGeometry
 * with baked radial/vertical AO vertex colors for rich golden-hour shading.
 */
function createCanopyGeometry() {
  const lobes = [
    { x: 0.0, y: 5.05, z: 0.0, rx: 2.35, ry: 1.95, rz: 2.25 },
    { x: 1.05, y: 4.55, z: 0.75, rx: 1.45, ry: 1.35, rz: 1.5 },
    { x: -1.1, y: 4.75, z: -0.65, rx: 1.55, ry: 1.4, rz: 1.4 },
    { x: 0.3, y: 6.25, z: -0.35, rx: 1.35, ry: 1.25, rz: 1.3 },
    { x: -0.55, y: 4.25, z: 1.05, rx: 1.25, ry: 1.15, rz: 1.25 },
  ]
  const parts = []
  const c = new THREE.Color()

  for (let l = 0; l < lobes.length; l++) {
    const lb = lobes[l]
    const g = new THREE.IcosahedronGeometry(1, 1)
    const p = g.attributes.position
    const colors = new Float32Array(p.count * 3)

    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i)
      let y = p.getY(i)
      let z = p.getZ(i)
      // Deterministic leafy lumpiness
      const n =
        1 +
        0.16 * Math.sin(x * 3.7 + l * 1.9) * Math.cos(z * 3.3 - l) +
        0.1 * Math.cos(y * 4.1 + x * 2.2)
      x = x * lb.rx * n + lb.x
      y = y * lb.ry * n + lb.y
      z = z * lb.rz * n + lb.z
      p.setXYZ(i, x, y, z)

      // Vertical sun-top vs deep interior AO
      const hNorm = Math.max(0, Math.min(1, (y - 3.1) / 4.3))
      const ao = 0.42 + 0.58 * Math.pow(hNorm, 0.85)
      // Subtle golden warmth on upper crown tips
      c.setRGB(ao * (0.95 + hNorm * 0.14), ao * (0.97 + hNorm * 0.06), ao * 0.86)
      colors[i * 3] = c.r
      colors[i * 3 + 1] = c.g
      colors[i * 3 + 2] = c.b
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    g.computeVertexNormals()
    parts.push(g)
  }

  const merged = mergeGeometries(parts)
  for (const g of parts) g.dispose()
  merged.computeBoundingSphere()
  return merged
}

/**
 * Injects wind sway + backlit golden-hour leaf translucency (subsurface scatter)
 * into a MeshStandardMaterial via onBeforeCompile.
 */
function makeTranslucentFoliageMaterial(uTime, sunDir) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.0,
    side: THREE.FrontSide,
  })

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime
    shader.uniforms.uSunDir = { value: sunDir }

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        varying float vLeafHeight;
        varying vec3 vLeafWorldPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vLeafHeight = clamp((position.y - 3.0) / 4.5, 0.0, 1.0);
        float instPhase = 0.0;
        #ifdef USE_INSTANCING
          instPhase = instanceMatrix[3][0] * 0.17 + instanceMatrix[3][2] * 0.13;
        #endif
        float gust = sin(uTime * 1.45 + instPhase) * 0.14 + sin(uTime * 2.9 + position.x * 1.7 + instPhase) * 0.05;
        transformed.x += gust * vLeafHeight;
        transformed.z += gust * 0.45 * vLeafHeight;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 _leafWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          _leafWp = instanceMatrix * _leafWp;
        #endif
        _leafWp = modelMatrix * _leafWp;
        vLeafWorldPos = _leafWp.xyz;`,
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        varying float vLeafHeight;
        varying vec3 vLeafWorldPos;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `vec3 _viewDir = normalize(cameraPosition - vLeafWorldPos);
        float _backLit = pow(clamp(dot(_viewDir, -uSunDir), 0.0, 1.0), 3.0);
        float _wrap = clamp(dot(normalize(vNormal), uSunDir) * 0.5 + 0.5, 0.0, 1.0);
        vec3 _sssColor = vec3(1.0, 0.72, 0.28) * diffuseColor.rgb;
        gl_FragColor.rgb += _sssColor * (_backLit * 0.42 + _wrap * 0.10) * (0.35 + 0.65 * vLeafHeight);
        #include <dithering_fragment>`,
      )
  }

  mat.customProgramCacheKey = () => 'scenic-leaf-sss-v1'
  return mat
}

/**
 * Generates an alpha-cutout procedural pine silhouette texture for distant
 * crossed-card billboard impostors.
 */
function createPineImpostorTexture() {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, size, size)

  const rng = createRng(9137)
  const cx = size * 0.5

  // Trunk
  ctx.fillStyle = '#3b2d22'
  ctx.fillRect(cx - 5, size * 0.68, 10, size * 0.32)

  // Layered conifer boughs from bottom to top
  const layers = 11
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1) // 0 = bottom, 1 = tip
    const y = size * (0.86 - t * 0.78)
    const halfW = (1 - t * 0.86) * size * 0.39 + rng(-4, 5)
    const h = size * (0.14 - t * 0.055)

    // Deep interior pine gradient
    const g = ctx.createLinearGradient(cx, y - h, cx, y + h * 0.4)
    g.addColorStop(0, t > 0.65 ? '#5b703d' : '#3a4e32')
    g.addColorStop(0.55, '#2b3b28')
    g.addColorStop(1, '#1d281c')

    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(cx, y - h)
    const spikes = 5 + Math.floor((1 - t) * 4)
    for (let s = 1; s <= spikes; s++) {
      const f = s / spikes
      const px = cx + halfW * f
      const py = y + Math.sin(f * Math.PI) * 7 + (s % 2 === 0 ? -4 : 6)
      ctx.lineTo(px, py)
    }
    ctx.lineTo(cx, y + h * 0.25)
    for (let s = spikes; s >= 1; s--) {
      const f = s / spikes
      const px = cx - halfW * f
      const py = y + Math.sin(f * Math.PI) * 7 + (s % 2 === 0 ? -4 : 6)
      ctx.lineTo(px, py)
    }
    ctx.closePath()
    ctx.fill()

    // Golden-hour rim highlights on sun-side bough tips
    ctx.fillStyle = 'rgba(222, 180, 96, 0.34)'
    ctx.beginPath()
    ctx.moveTo(cx, y - h)
    ctx.lineTo(cx + halfW * 0.75, y - h * 0.12)
    ctx.lineTo(cx + halfW * 0.18, y - h * 0.28)
    ctx.closePath()
    ctx.fill()
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

/**
 * Crossed 3-plane billboard impostor geometry (12 tris) for distant treeline pines.
 */
function createCrossedBillboardGeometry(width = 6.2, height = 13.5) {
  const planes = []
  for (let i = 0; i < 3; i++) {
    const p = new THREE.PlaneGeometry(width, height, 1, 1)
    p.translate(0, height * 0.5 - 0.3, 0)
    p.rotateY((i * Math.PI) / 3)
    planes.push(p)
  }
  const merged = mergeGeometries(planes)
  for (const p of planes) p.dispose()
  merged.computeBoundingSphere()
  return merged
}

/**
 * Builds AAA layered roadside scenery along the main highway (`z: -170..80`)
 * with strict draw-call batching, golden-hour leaf translucency, distance
 * culling/LOD, frustum culling, zero per-frame allocations, and zero PointLights.
 */
export function buildVehicleScenicStrip(
  scene,
  { roadX = (z) => 0, groundY = (x, z) => 0 } = {},
) {
  const root = new THREE.Group()
  root.name = 'VehicleScenicStrip'
  if (scene) scene.add(root)

  const rng = createRng(40819)
  const uTime = { value: 0 }
  const sunDir = new THREE.Vector3(-0.68, 0.36, -0.63).normalize()

  const disposables = []
  const track = (obj) => {
    disposables.push(obj)
    return obj
  }

  // Reusable scratch objects (never allocated inside update)
  const _dummy = new THREE.Object3D()
  const _color = new THREE.Color()
  const _camPosLast = new THREE.Vector3(1e9, 1e9, 1e9)

  // =========================================================================
  // 1. ROAD GUARDRAILS, WOODEN POSTS & REFLECTIVE AMBER MILE-MARKERS
  // =========================================================================
  const Z_MIN = -170
  const Z_MAX = 80
  const RAIL_STEP = 4.0
  const SHOULDER_OFFSET = 5.25
  const ROAD_DECK_CLEARANCE = 0.08

  const railData = []
  const postData = []
  const markerData = []

  const isGuardrailGap = (side, z) => {
    // Open access near Firstia town crossroad (east/west apron) & garage spur
    if (z > 62) return true
    if (side < 0 && z > -68 && z < -55) return true
    if (side < 0 && z > -18 && z < -6) return true
    return false
  }

  const tangentAt = (z) => {
    const eps = 0.75
    const dx = roadX(z + eps) - roadX(z - eps)
    const dz = eps * 2
    return Math.atan2(dx, dz)
  }

  for (const side of [-1, 1]) {
    let segIdx = 0
    for (let z = Z_MIN; z <= Z_MAX - RAIL_STEP; z += RAIL_STEP) {
      const zMid = z + RAIL_STEP * 0.5
      if (isGuardrailGap(side, zMid)) {
        segIdx++
        continue
      }

      const rx = roadX(zMid)
      const x = rx + side * SHOULDER_OFFSET
      // Guard against clipping the east railway corridor (~x = 13)
      if (side > 0 && x > 10.2) continue

      const y = Math.max(0, groundY(x, zMid)) + ROAD_DECK_CLEARANCE
      const yaw = tangentAt(zMid)
      const yPrev = Math.max(0, groundY(roadX(z) + side * SHOULDER_OFFSET, z))
      const yNext = Math.max(0, groundY(roadX(z + RAIL_STEP) + side * SHOULDER_OFFSET, z + RAIL_STEP))
      const pitch = -Math.atan2(yNext - yPrev, RAIL_STEP)

      railData.push({ x, y: y + 0.62, z: zMid, yaw, pitch, side })

      // Wooden post at segment start (cleanly embedded behind W-beam into groundY)
      const xp = roadX(z) + side * (SHOULDER_OFFSET + 0.14)
      const yp = Math.max(0, groundY(xp, z))
      postData.push({ x: xp, y: yp + 0.41, z, yaw: tangentAt(z) })

      // Reflective amber mile-markers every 4th segment (16m spacing)
      if (segIdx % 4 === 0) {
        const xm = roadX(z) + side * (SHOULDER_OFFSET + 0.02)
        const ym = Math.max(0, groundY(xm, z))
        markerData.push({ x: xm, y: ym + 0.86, z, yaw: tangentAt(z), side })
      }
      segIdx++
    }
  }

  // Guardrail W-beam InstancedMesh
  const railGeo = track(createGuardrailGeometry(RAIL_STEP + 0.16))
  const railMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc2c8cf,
      roughness: 0.42,
      metalness: 0.78,
    }),
  )
  const railMesh = new THREE.InstancedMesh(railGeo, railMat, Math.max(1, railData.length))
  railMesh.name = 'HighwayGuardrails'
  railMesh.castShadow = true
  railMesh.receiveShadow = true
  railMesh.frustumCulled = true

  for (let i = 0; i < railData.length; i++) {
    const d = railData[i]
    _dummy.position.set(d.x, d.y, d.z)
    _dummy.rotation.order = 'YXZ'
    _dummy.rotation.set(d.pitch, d.yaw, 0)
    _dummy.scale.set(d.side, 1, 1)
    _dummy.updateMatrix()
    railMesh.setMatrixAt(i, _dummy.matrix)
    // Subtle weathering variation across galvanized steel segments
    const shade = 0.88 + rng(0, 0.2)
    _color.setRGB(shade * 0.98, shade, shade * 1.02)
    railMesh.setColorAt(i, _color)
  }
  railMesh.count = railData.length
  railMesh.instanceMatrix.needsUpdate = true
  if (railMesh.instanceColor) railMesh.instanceColor.needsUpdate = true
  railMesh.computeBoundingSphere()
  root.add(railMesh)

  // Wooden posts InstancedMesh
  const postGeo = track(new THREE.BoxGeometry(0.18, 1.08, 0.18))
  const postMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x6f533b,
      roughness: 0.92,
      metalness: 0.02,
    }),
  )
  const postMesh = new THREE.InstancedMesh(postGeo, postMat, Math.max(1, postData.length))
  postMesh.name = 'HighwayGuardrailPosts'
  postMesh.castShadow = true
  postMesh.receiveShadow = true
  postMesh.frustumCulled = true

  for (let i = 0; i < postData.length; i++) {
    const d = postData[i]
    _dummy.position.set(d.x, d.y, d.z)
    _dummy.rotation.set(0, d.yaw, 0)
    _dummy.scale.set(1, 1, 1)
    _dummy.updateMatrix()
    postMesh.setMatrixAt(i, _dummy.matrix)
    const w = 0.82 + rng(0, 0.3)
    _color.setRGB(w, w * 0.94, w * 0.86)
    postMesh.setColorAt(i, _color)
  }
  postMesh.count = postData.length
  postMesh.instanceMatrix.needsUpdate = true
  if (postMesh.instanceColor) postMesh.instanceColor.needsUpdate = true
  postMesh.computeBoundingSphere()
  root.add(postMesh)

  // Reflective amber mile-markers InstancedMesh (emissive sheen, ZERO PointLights)
  const markerGeo = track(new THREE.BoxGeometry(0.14, 0.24, 0.06))
  const markerMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffb340,
      emissive: 0xff9d1a,
      emissiveIntensity: 1.35,
      roughness: 0.22,
      metalness: 0.35,
    }),
  )
  const markerMesh = new THREE.InstancedMesh(markerGeo, markerMat, Math.max(1, markerData.length))
  markerMesh.name = 'HighwayMileMarkers'
  markerMesh.castShadow = false
  markerMesh.receiveShadow = false
  markerMesh.frustumCulled = true

  for (let i = 0; i < markerData.length; i++) {
    const d = markerData[i]
    _dummy.position.set(d.x, d.y, d.z)
    _dummy.rotation.set(0, d.yaw, 0)
    _dummy.scale.set(1, 1, 1)
    _dummy.updateMatrix()
    markerMesh.setMatrixAt(i, _dummy.matrix)
  }
  markerMesh.count = markerData.length
  markerMesh.instanceMatrix.needsUpdate = true
  markerMesh.computeBoundingSphere()
  root.add(markerMesh)

  // =========================================================================
  // 2. INSTANCED HIGHWAY TREES & TRANSLUCENT GOLDEN-HOUR CANOPIES (WITH LOD)
  // =========================================================================
  const treeCoords = []
  const goldenPalette = [
    0x5f7e34, // sunlit olive
    0x7c8f32, // golden meadow green
    0x9b9232, // warm autumn gold-green
    0xc48b2d, // amber golden-hour foliage
    0x496a35, // deep cypress green
    0xd19f3d, // honey gold crown
  ]

  for (let z = Z_MIN - 10; z <= Z_MAX + 6; z += 7.5) {
    const rx = roadX(z)
    for (const side of [-1, 1]) {
      // Skip sparse town plaza corridor so spawn sightline stays grand & clear
      if (z > 46 && side > 0) continue
      const jitterZ = z + rng(-2.4, 2.4)
      const dist = side < 0 ? rng(8.2, 24.5) : rng(8.5, 22.0)
      const x = rx + side * dist
      // Keep railway corridor clear (~x = 13)
      if (Math.abs(x - 13) < 4.5) continue
      // Keep garage apron west of road clear
      if (jitterZ > -71 && jitterZ < -52 && x < rx + 2 && x > rx - 18) continue

      const y = groundY(x, jitterZ)
      if (y < 0.05) continue
      const s = rng(0.82, 1.48)
      const rotY = rng(0, Math.PI * 2)
      const tiltX = rng(-0.045, 0.045)
      const tiltZ = rng(-0.045, 0.045)
      const hex = goldenPalette[Math.floor(rng(0, goldenPalette.length))]
      treeCoords.push({ x, y, z: jitterZ, s, rotY, tiltX, tiltZ, hex })
    }
  }

  const treeTotal = treeCoords.length
  const trunkGeo = track(createTrunkGeometry())
  const trunkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x6b4f3a,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
    }),
  )
  const canopyGeo = track(createCanopyGeometry())
  const canopyMat = track(makeTranslucentFoliageMaterial(uTime, sunDir))

  const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, Math.max(1, treeTotal))
  trunkMesh.name = 'HighwayTreeTrunks'
  trunkMesh.castShadow = true
  trunkMesh.receiveShadow = true
  trunkMesh.frustumCulled = true

  const canopyMesh = new THREE.InstancedMesh(canopyGeo, canopyMat, Math.max(1, treeTotal))
  canopyMesh.name = 'HighwayTreeCanopies'
  canopyMesh.castShadow = true
  canopyMesh.receiveShadow = true
  canopyMesh.frustumCulled = true

  // Cache immutable matrices & colors in flat typed arrays for zero-alloc LOD culling
  const treeBaseMatrices = new Float32Array(treeTotal * 16)
  const treeBaseColors = new Float32Array(treeTotal * 3)
  const treePositions = new Float32Array(treeTotal * 3)

  for (let i = 0; i < treeTotal; i++) {
    const t = treeCoords[i]
    _dummy.position.set(t.x, t.y - 0.12, t.z)
    _dummy.rotation.set(t.tiltX, t.rotY, t.tiltZ)
    _dummy.scale.set(t.s, t.s * (0.9 + (i % 3) * 0.1), t.s)
    _dummy.updateMatrix()

    _dummy.matrix.toArray(treeBaseMatrices, i * 16)
    treePositions[i * 3] = t.x
    treePositions[i * 3 + 1] = t.y
    treePositions[i * 3 + 2] = t.z

    _color.setHex(t.hex)
    // Slight warm golden-hour variation
    const warmth = 0.9 + ((i * 37) % 19) * 0.011
    _color.multiplyScalar(warmth)
    treeBaseColors[i * 3] = _color.r
    treeBaseColors[i * 3 + 1] = _color.g
    treeBaseColors[i * 3 + 2] = _color.b

    trunkMesh.setMatrixAt(i, _dummy.matrix)
    canopyMesh.setMatrixAt(i, _dummy.matrix)
    canopyMesh.setColorAt(i, _color)
  }

  trunkMesh.count = treeTotal
  canopyMesh.count = treeTotal
  trunkMesh.instanceMatrix.needsUpdate = true
  canopyMesh.instanceMatrix.needsUpdate = true
  if (canopyMesh.instanceColor) canopyMesh.instanceColor.needsUpdate = true
  trunkMesh.computeBoundingSphere()
  canopyMesh.computeBoundingSphere()
  root.add(trunkMesh, canopyMesh)

  // =========================================================================
  // 3. BILLBOARD IMPOSTOR DISTANT PINES (LOW DRAW-CALL LAYERED TREELINE)
  // =========================================================================
  const pineData = []
  const pinePalette = [0x4c6148, 0x5c6e46, 0x425747, 0x6c7344, 0x4e5f52]

  for (let z = -225; z <= 95; z += 5.5) {
    const rx = roadX(Math.max(Z_MIN, Math.min(Z_MAX, z)))
    // West layered ridge (two depth bands)
    for (let band = 0; band < 2; band++) {
      const dist = band === 0 ? rng(28, 52) : rng(54, 96)
      const x = rx - dist
      const gz = z + rng(-3.0, 3.0)
      const y = groundY(x, gz)
      if (y < -0.1) continue
      const s = band === 0 ? rng(0.95, 1.55) : rng(1.35, 2.25)
      pineData.push({
        x,
        y: y - 0.15,
        z: gz,
        s,
        rotY: rng(0, Math.PI * 2),
        hex: pinePalette[Math.floor(rng(0, pinePalette.length))],
        band,
      })
    }
    // East distant pine ridge (keeping rail & shoreline open)
    if (z < 75) {
      const distE = rng(30, 62)
      const xe = rx + distE
      if (Math.abs(xe - 13) > 6.5) {
        const gze = z + rng(-3.0, 3.0)
        const ye = groundY(xe, gze)
        if (ye > 0.05) {
          pineData.push({
            x: xe,
            y: ye - 0.15,
            z: gze,
            s: rng(1.0, 1.8),
            rotY: rng(0, Math.PI * 2),
            hex: pinePalette[Math.floor(rng(0, pinePalette.length))],
            band: 0,
          })
        }
      }
    }
  }

  const pineGeo = track(createCrossedBillboardGeometry(6.4, 14.0))
  const pineTex = track(createPineImpostorTexture())
  const pineMat = track(
    new THREE.MeshStandardMaterial({
      map: pineTex,
      alphaTest: 0.44,
      side: THREE.DoubleSide,
      roughness: 0.88,
      metalness: 0.0,
    }),
  )
  const pineMesh = new THREE.InstancedMesh(pineGeo, pineMat, Math.max(1, pineData.length))
  pineMesh.name = 'DistantPineImpostors'
  pineMesh.castShadow = false
  pineMesh.receiveShadow = true
  pineMesh.frustumCulled = true

  for (let i = 0; i < pineData.length; i++) {
    const p = pineData[i]
    _dummy.position.set(p.x, p.y, p.z)
    _dummy.rotation.set(0, p.rotY, 0)
    _dummy.scale.set(p.s, p.s * (0.9 + (p.band ? 0.16 : 0)), p.s)
    _dummy.updateMatrix()
    pineMesh.setMatrixAt(i, _dummy.matrix)

    _color.setHex(p.hex)
    if (p.band === 1) {
      // Subtle atmospheric warmth/coolness on deeper ridge band
      _color.lerp(_tempColor.setHex(0x7c8694), 0.25)
    }
    pineMesh.setColorAt(i, _color)
  }

  pineMesh.count = pineData.length
  pineMesh.instanceMatrix.needsUpdate = true
  if (pineMesh.instanceColor) pineMesh.instanceColor.needsUpdate = true
  pineMesh.computeBoundingSphere()
  root.add(pineMesh)

  // =========================================================================
  // 4. STATS & ZERO-ALLOC UPDATE LOOP (DISTANCE CULLING / LOD)
  // =========================================================================
  const LOD_TREE_DIST_SQ = 135 * 135
  const trunkMatArray = trunkMesh.instanceMatrix.array
  const canopyMatArray = canopyMesh.instanceMatrix.array
  const canopyColArray = canopyMesh.instanceColor.array

  const triangles =
    (railGeo.index ? railGeo.index.count / 3 : railGeo.attributes.position.count / 3) *
      railMesh.count +
    (postGeo.index ? postGeo.index.count / 3 : postGeo.attributes.position.count / 3) *
      postMesh.count +
    (markerGeo.index ? markerGeo.index.count / 3 : markerGeo.attributes.position.count / 3) *
      markerMesh.count +
    (trunkGeo.index ? trunkGeo.index.count / 3 : trunkGeo.attributes.position.count / 3) *
      treeTotal +
    (canopyGeo.index ? canopyGeo.index.count / 3 : canopyGeo.attributes.position.count / 3) *
      treeTotal +
    (pineGeo.index ? pineGeo.index.count / 3 : pineGeo.attributes.position.count / 3) *
      pineMesh.count

  const stats = {
    drawCalls: 6, // rails, posts, markers, trunks, canopies, distant pines
    guardrails: railData.length,
    posts: postData.length,
    mileMarkers: markerData.length,
    treesTotal: treeTotal,
    treesNear: treeTotal,
    treesVisible: treeTotal,
    distantPines: pineData.length,
    triangles: Math.round(triangles),
  }

  function update(dt = 0, camPos) {
    uTime.value += dt

    if (!camPos) return
    const dxCam = camPos.x - _camPosLast.x
    const dzCam = camPos.z - _camPosLast.z
    // Re-compact visible LOD trees only after camera moves > 3m horizontally
    if (dxCam * dxCam + dzCam * dzCam < 9.0) return

    _camPosLast.set(camPos.x, camPos.y, camPos.z)

    let visibleCount = 0
    for (let i = 0; i < treeTotal; i++) {
      const pi = i * 3
      const dx = treePositions[pi] - camPos.x
      const dz = treePositions[pi + 2] - camPos.z
      if (dx * dx + dz * dz <= LOD_TREE_DIST_SQ) {
        const srcM = i * 16
        const dstM = visibleCount * 16
        for (let k = 0; k < 16; k++) {
          const v = treeBaseMatrices[srcM + k]
          trunkMatArray[dstM + k] = v
          canopyMatArray[dstM + k] = v
        }
        const dstC = visibleCount * 3
        canopyColArray[dstC] = treeBaseColors[pi]
        canopyColArray[dstC + 1] = treeBaseColors[pi + 1]
        canopyColArray[dstC + 2] = treeBaseColors[pi + 2]
        visibleCount++
      }
    }

    trunkMesh.count = visibleCount
    canopyMesh.count = visibleCount
    trunkMesh.instanceMatrix.needsUpdate = true
    canopyMesh.instanceMatrix.needsUpdate = true
    canopyMesh.instanceColor.needsUpdate = true
    stats.treesVisible = visibleCount
    stats.treesNear = visibleCount
  }

  function dispose() {
    root.removeFromParent()
    for (const d of disposables) {
      d?.dispose?.()
    }
    disposables.length = 0
  }

  return { root, stats, update, dispose }
}

// Module-scope scratch color so zero allocations occur inside build loops either
const _tempColor = new THREE.Color()
