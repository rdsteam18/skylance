import * as THREE from 'three'

// ---------------------------------------------------------------------------
// Deterministic PRNG (Mulberry32) for zero-flicker procedural textures
// ---------------------------------------------------------------------------
function mulberry32(seed) {
  let a = seed >>> 0
  return function rand() {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---------------------------------------------------------------------------
// Resource registry helper for clean disposal & geometry/material sharing
// ---------------------------------------------------------------------------
function createResourceRegistry() {
  const geometries = new Set()
  const materials = new Set()
  const textures = new Set()
  return {
    geo(g) {
      geometries.add(g)
      return g
    },
    mat(m) {
      materials.add(m)
      return m
    },
    tex(t) {
      textures.add(t)
      return t
    },
    dispose() {
      for (const g of geometries) g.dispose()
      for (const m of materials) m.dispose()
      for (const t of textures) t.dispose()
      geometries.clear()
      materials.clear()
      textures.clear()
    },
  }
}

// ---------------------------------------------------------------------------
// Procedural Canvas2D metallic-flake paint, tire tread, carbon & pad textures
// ---------------------------------------------------------------------------
function makeCanvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

function finalizeTexture(canvas, isColor, repeatX, repeatY, reg) {
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  tex.anisotropy = 4
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace
  return reg.tex(tex)
}

function createFlakePaintTextures(baseHex, flakeHex, seed, reg) {
  const size = 256
  const rand = mulberry32(seed)

  const albedoCanvas = makeCanvas(size, size)
  const actx = albedoCanvas.getContext('2d')
  const baseCol = new THREE.Color(baseHex)
  const flakeCol = new THREE.Color(flakeHex)

  const br = Math.round(baseCol.r * 255)
  const bg = Math.round(baseCol.g * 255)
  const bb = Math.round(baseCol.b * 255)
  actx.fillStyle = `rgb(${br},${bg},${bb})`
  actx.fillRect(0, 0, size, size)

  const roughCanvas = makeCanvas(size, size)
  const rctx = roughCanvas.getContext('2d')
  rctx.fillStyle = 'rgb(64,64,64)'
  rctx.fillRect(0, 0, size, size)

  const normCanvas = makeCanvas(size, size)
  const nctx = normCanvas.getContext('2d')
  nctx.fillStyle = 'rgb(128,128,255)'
  nctx.fillRect(0, 0, size, size)

  const fr = Math.round(flakeCol.r * 255)
  const fg = Math.round(flakeCol.g * 255)
  const fb = Math.round(flakeCol.b * 255)

  // Layer thousands of tiny oriented metallic flakes across albedo, roughness & normal maps
  const flakeCount = 2600
  for (let i = 0; i < flakeCount; i++) {
    const x = rand() * size
    const y = rand() * size
    const r = 0.6 + rand() * 1.45
    const bright = rand()

    const mix = 0.14 + bright * 0.52
    const cr = Math.min(255, Math.round(br * (1 - mix) + fr * mix))
    const cg = Math.min(255, Math.round(bg * (1 - mix) + fg * mix))
    const cb = Math.min(255, Math.round(bb * (1 - mix) + fb * mix))
    actx.fillStyle = `rgba(${cr},${cg},${cb},${(0.25 + bright * 0.45).toFixed(2)})`
    actx.fillRect(x, y, r, r)

    const rv = Math.round(32 + (1 - bright) * 68)
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`
    rctx.fillRect(x, y, r, r)

    // Subtle tangent-space normal tilt per flake so specular glints sparkle organically
    const nx = Math.round(128 + (rand() - 0.5) * 44)
    const ny = Math.round(128 + (rand() - 0.5) * 44)
    const nz = Math.round(236 + rand() * 19)
    nctx.fillStyle = `rgb(${nx},${ny},${nz})`
    nctx.fillRect(x, y, r, r)
  }

  return {
    map: finalizeTexture(albedoCanvas, true, 3, 3, reg),
    roughnessMap: finalizeTexture(roughCanvas, false, 3, 3, reg),
    normalMap: finalizeTexture(normCanvas, false, 3, 3, reg),
  }
}

function createCarbonTextures(reg) {
  const size = 64
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#181b20'
  ctx.fillRect(0, 0, size, size)

  const cell = 8
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const parity = ((x / cell) + (y / cell)) & 1
      ctx.fillStyle = parity ? '#262b33' : '#111419'
      ctx.fillRect(x, y, cell - 1, cell - 1)
      ctx.fillStyle = parity ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.02)'
      ctx.fillRect(x + 1, y + 1, cell - 3, 2)
    }
  }
  return finalizeTexture(c, true, 4, 4, reg)
}

function createTireTreadTexture(reg) {
  const size = 128
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#202226'
  ctx.fillRect(0, 0, size, size)

  ctx.fillStyle = '#0e1013'
  for (let y = 0; y < size; y += 16) {
    ctx.fillRect(0, y, size, 4)
    ctx.fillRect(14, y + 6, 12, 6)
    ctx.fillRect(size - 26, y + 6, 12, 6)
    ctx.fillRect(size * 0.5 - 6, y + 5, 12, 7)
  }
  return finalizeTexture(c, false, 6, 1, reg)
}

function createPadTexture(reg) {
  const size = 256
  const rand = mulberry32(99173)
  const c = makeCanvas(size, size)
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#1c2026'
  ctx.fillRect(0, 0, size, size)

  // Fine mineral grain
  for (let i = 0; i < 4000; i++) {
    const v = 22 + Math.round(rand() * 24)
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`
    ctx.fillRect(rand() * size, rand() * size, 2, 2)
  }

  // Showroom outer & inner ring decals
  const cx = size * 0.5
  const cy = size * 0.5
  ctx.strokeStyle = 'rgba(215, 224, 236, 0.28)'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.arc(cx, cy, size * 0.45, 0, Math.PI * 2)
  ctx.stroke()

  ctx.strokeStyle = 'rgba(130, 175, 220, 0.16)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(cx, cy, size * 0.37, 0, Math.PI * 2)
  ctx.stroke()

  return finalizeTexture(c, true, 1, 1, reg)
}

// ---------------------------------------------------------------------------
// Shared hard-surface geometry helpers
// ---------------------------------------------------------------------------
function makeExtrudedProfile(points, width, bevelSize, bevelThickness, reg) {
  const shape = new THREE.Shape()
  shape.moveTo(points[0][0], points[0][1])
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1])
  }
  shape.closePath()

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: bevelSize > 0,
    bevelSegments: 2,
    steps: 1,
    bevelSize,
    bevelThickness,
  })
  // Center along X (extrude axis) and map shape (x=z, y=y) so +Z is forward
  geo.center()
  geo.rotateY(Math.PI / 2)
  return reg.geo(geo)
}

function addMesh(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, cast = true, receive = true) {
  const m = new THREE.Mesh(geo, mat)
  m.position.set(x, y, z)
  if (rx || ry || rz) m.rotation.set(rx, ry, rz)
  m.castShadow = cast
  m.receiveShadow = receive
  parent.add(m)
  return m
}

// ---------------------------------------------------------------------------
// Shared Wheel / Rim / Brake assembly (reused across all 3 hero vehicles)
// ---------------------------------------------------------------------------
function createSharedWheelGeometries(reg) {
  const tireGeo = reg.geo(new THREE.CylinderGeometry(1, 1, 1, 24, 1, false))
  tireGeo.rotateZ(Math.PI / 2)

  const sidewallGeo = reg.geo(new THREE.TorusGeometry(0.84, 0.16, 10, 24))
  sidewallGeo.rotateY(Math.PI / 2)

  const rimBarrelGeo = reg.geo(new THREE.CylinderGeometry(0.66, 0.66, 0.94, 20, 1, true))
  rimBarrelGeo.rotateZ(Math.PI / 2)

  const rimLipGeo = reg.geo(new THREE.TorusGeometry(0.65, 0.055, 8, 20))
  rimLipGeo.rotateY(Math.PI / 2)

  const hubGeo = reg.geo(new THREE.CylinderGeometry(0.22, 0.25, 0.96, 12))
  hubGeo.rotateZ(Math.PI / 2)

  const spokeGeo = reg.geo(new THREE.BoxGeometry(0.08, 0.56, 0.095))
  const rotorGeo = reg.geo(new THREE.CylinderGeometry(0.52, 0.52, 0.09, 18))
  rotorGeo.rotateZ(Math.PI / 2)

  const caliperGeo = reg.geo(new THREE.BoxGeometry(0.16, 0.28, 0.2))
  const lugGeo = reg.geo(new THREE.CylinderGeometry(0.032, 0.032, 0.06, 6))
  lugGeo.rotateZ(Math.PI / 2)

  return {
    tireGeo,
    sidewallGeo,
    rimBarrelGeo,
    rimLipGeo,
    hubGeo,
    spokeGeo,
    rotorGeo,
    caliperGeo,
    lugGeo,
  }
}

function buildWheel(parent, shared, mats, opts) {
  const {
    x,
    y,
    z,
    radius,
    width,
    spokeCount = 5,
    isLeft = false,
    rimMat,
    caliperMat,
    offroad = false,
  } = opts

  const wheelGroup = new THREE.Group()
  wheelGroup.position.set(x, y, z)
  parent.add(wheelGroup)

  const sign = isLeft ? 1 : -1

  // Outer tire carcass
  const tire = new THREE.Mesh(shared.tireGeo, mats.tire)
  tire.scale.set(width * (offroad ? 0.98 : 0.96), radius, radius)
  tire.castShadow = true
  tire.receiveShadow = true
  wheelGroup.add(tire)

  // Outer rounded shoulder sidewalls for grounded silhouette
  const shoulderOff = width * 0.34
  for (const s of [-1, 1]) {
    const sw = new THREE.Mesh(shared.sidewallGeo, mats.tire)
    sw.position.x = s * shoulderOff
    sw.scale.set(width * (offroad ? 0.65 : 0.45), radius * 0.97, radius * 0.97)
    sw.receiveShadow = true
    wheelGroup.add(sw)
  }

  // Rim barrel & outer machined lip
  const barrel = new THREE.Mesh(shared.rimBarrelGeo, rimMat)
  barrel.scale.set(width * 0.88, radius * (offroad ? 0.84 : 1.02), radius * (offroad ? 0.84 : 1.02))
  wheelGroup.add(barrel)

  const rimScale = radius * (offroad ? 0.84 : 1.02)
  const lip = new THREE.Mesh(shared.rimLipGeo, mats.chrome)
  lip.position.x = sign * width * 0.42
  lip.scale.set(width * 0.55, rimScale, rimScale)
  wheelGroup.add(lip)

  // Brake rotor & caliper (mounted on non-rotating inner carrier)
  const rotor = new THREE.Mesh(shared.rotorGeo, mats.brakeRotor)
  rotor.position.x = sign * width * 0.04
  rotor.scale.set(1, radius * 0.95, radius * 0.95)
  wheelGroup.add(rotor)

  const caliper = new THREE.Mesh(shared.caliperGeo, caliperMat)
  caliper.position.set(sign * width * 0.06, radius * 0.12, -radius * 0.34)
  caliper.scale.setScalar(radius * 1.15)
  wheelGroup.add(caliper)

  // Center hub & spokes
  const hub = new THREE.Mesh(shared.hubGeo, rimMat)
  hub.scale.set(width * 0.85, radius * 0.95, radius * 0.95)
  wheelGroup.add(hub)

  const spokeX = sign * width * 0.36
  for (let i = 0; i < spokeCount; i++) {
    const angle = (i / spokeCount) * Math.PI * 2
    const spoke = new THREE.Mesh(shared.spokeGeo, rimMat)
    spoke.position.set(
      spokeX,
      Math.cos(angle) * radius * (offroad ? 0.27 : 0.33),
      Math.sin(angle) * radius * (offroad ? 0.27 : 0.33),
    )
    spoke.rotation.x = angle
    spoke.scale.set(offroad ? 1.15 : 0.95, radius * (offroad ? 1.05 : 1.32), offroad ? 1.2 : 0.82)
    spoke.castShadow = true
    wheelGroup.add(spoke)
  }

  // Lug nuts
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2
    const lug = new THREE.Mesh(shared.lugGeo, mats.chrome)
    lug.position.set(
      sign * width * 0.43,
      Math.cos(angle) * radius * 0.13,
      Math.sin(angle) * radius * 0.13,
    )
    wheelGroup.add(lug)
  }

  return wheelGroup
}

// ---------------------------------------------------------------------------
// 1. Widebody V10 Supercar
// ---------------------------------------------------------------------------
function buildSupercar(shared, mats, paintMat, reg) {
  const g = new THREE.Group()
  g.name = 'hero_supercar_v10'

  const wheelR = 0.36
  const wheelW = 0.32
  const frontZ = 1.42
  const rearZ = -1.36
  const trackHalf = 0.98

  // Main low-slung sculpted wedge body (profile in [z, y])
  const bodyProfile = [
    [-2.28, 0.26],
    [-2.22, 0.72],
    [-1.78, 0.88],
    [-1.15, 0.96],
    [-0.18, 0.88],
    [0.92, 0.74],
    [1.82, 0.56],
    [2.28, 0.36],
    [2.26, 0.18],
    [-2.18, 0.18],
  ]
  const bodyGeo = makeExtrudedProfile(bodyProfile, 1.72, 0.065, 0.065, reg)
  addMesh(g, bodyGeo, paintMat, 0, 0.53, 0)

  // Sculpted teardrop canopy / greenhouse
  const cabinProfile = [
    [-1.22, 0.0],
    [-0.68, 0.34],
    [0.14, 0.36],
    [0.92, 0.08],
    [1.04, 0.0],
  ]
  const cabinGeo = makeExtrudedProfile(cabinProfile, 1.24, 0.055, 0.055, reg)
  addMesh(g, cabinGeo, mats.glass, 0, 1.0, -0.04)

  // Roof spine painted cap
  const roofCapGeo = reg.geo(new THREE.BoxGeometry(1.16, 0.075, 0.86))
  addMesh(g, roofCapGeo, paintMat, 0, 1.18, -0.22)

  // Flared widebody fenders (front & rear, left & right)
  const fenderGeo = reg.geo(new THREE.CylinderGeometry(0.47, 0.51, 0.38, 18, 1, false, 0, Math.PI))
  fenderGeo.rotateZ(Math.PI / 2)
  for (const s of [-1, 1]) {
    // Rear haunch (wider & more aggressive)
    const rearF = addMesh(g, fenderGeo, paintMat, s * 0.92, wheelR + 0.08, rearZ)
    rearF.scale.set(1.22, 1.04, 1.28)
    // Front widebody arch
    const frontF = addMesh(g, fenderGeo, paintMat, s * 0.9, wheelR + 0.04, frontZ)
    frontF.scale.set(1.06, 0.94, 1.16)

    // Sculpted side aero intake vents behind doors
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.18, 0.34, 0.72)), mats.darkTrim, s * 0.93, 0.54, -0.45)
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.05, 0.06, 0.58)), mats.carbon, s * 1.01, 0.58, -0.46)
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.05, 0.06, 0.58)), mats.carbon, s * 1.01, 0.46, -0.46)

    // Carbon side skirts
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.18, 0.07, 1.92)), mats.carbon, s * 0.96, 0.19, 0.03)

    // Wing mirrors on sleek stalks
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.16, 0.035, 0.07)), mats.darkTrim, s * 0.84, 0.9, 0.62)
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.19, 0.085, 0.13)), mats.carbon, s * 0.94, 0.93, 0.59)
  }

  // Front carbon splitter & aggressive intake grilles
  addMesh(g, reg.geo(new THREE.BoxGeometry(2.02, 0.06, 0.46)), mats.carbon, 0, 0.16, 2.2)
  addMesh(g, reg.geo(new THREE.BoxGeometry(1.48, 0.16, 0.12)), mats.darkTrim, 0, 0.28, 2.29)
  // Front hood aero crease
  addMesh(g, reg.geo(new THREE.BoxGeometry(0.76, 0.04, 0.98)), mats.carbon, 0, 0.63, 1.48, 0.21, 0, 0)

  // Rear carbon diffuser with vertical aero strakes
  addMesh(g, reg.geo(new THREE.BoxGeometry(1.88, 0.22, 0.24)), mats.carbon, 0, 0.27, -2.26)
  for (let i = -3; i <= 3; i++) {
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.035, 0.19, 0.26)), mats.darkTrim, i * 0.24, 0.25, -2.31)
  }

  // Swan-neck carbon GT rear wing
  const wingBladeGeo = reg.geo(new THREE.BoxGeometry(2.06, 0.048, 0.34))
  addMesh(g, wingBladeGeo, mats.carbon, 0, 1.18, -2.14, 0.11, 0, 0)
  for (const s of [-1, 1]) {
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.045, 0.38, 0.16)), mats.darkTrim, s * 0.52, 0.98, -2.02, -0.25, 0, 0)
    // Wing endplates with subtle paint accent
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.035, 0.26, 0.44)), paintMat, s * 1.03, 1.15, -2.16)
  }

  // V10 glass engine bay louvers
  addMesh(g, reg.geo(new THREE.BoxGeometry(0.84, 0.04, 0.92)), mats.glass, 0, 0.96, -1.26, -0.1, 0, 0)
  for (let i = 0; i < 4; i++) {
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.76, 0.03, 0.05)), mats.darkTrim, 0, 0.99 - i * 0.02, -0.96 - i * 0.2)
  }

  // Recessed glowing red LED taillight bar
  const tailHousingMat = mats.darkTrim
  addMesh(g, reg.geo(new THREE.BoxGeometry(1.78, 0.15, 0.12)), tailHousingMat, 0, 0.67, -2.28)
  const tailBar = addMesh(g, reg.geo(new THREE.BoxGeometry(1.66, 0.06, 0.05)), mats.taillightRed, 0, 0.67, -2.31, 0, 0, 0, false, false)

  // Twin aggressive LED headlights (recessed housings)
  const headlights = []
  for (const s of [-1, 1]) {
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.46, 0.1, 0.14)), mats.darkTrim, s * 0.68, 0.46, 2.22, 0.16, s * 0.18, 0)
    const hl = addMesh(g, reg.geo(new THREE.BoxGeometry(0.38, 0.052, 0.05)), mats.headlightWhite, s * 0.68, 0.46, 2.27, 0.16, s * 0.18, 0, false, false)
    headlights.push(hl)
  }

  // Quad titanium exhaust tips
  const exhaustMat = mats.exhaustGlow
  const exhaustGeo = reg.geo(new THREE.CylinderGeometry(0.055, 0.062, 0.16, 12))
  exhaustGeo.rotateX(Math.PI / 2)
  for (const ex of [-0.42, -0.27, 0.27, 0.42]) {
    addMesh(g, exhaustGeo, mats.chrome, ex, 0.34, -2.32)
    const tipInner = new THREE.Mesh(reg.geo(new THREE.CylinderGeometry(0.04, 0.04, 0.06, 10)).rotateX(Math.PI / 2), exhaustMat)
    tipInner.position.set(ex, 0.34, -2.38)
    g.add(tipInner)
  }

  // Wheels (low-profile wide staggered)
  for (const s of [-1, 1]) {
    buildWheel(g, shared, mats, {
      x: s * trackHalf,
      y: wheelR,
      z: frontZ,
      radius: wheelR,
      width: wheelW,
      spokeCount: 5,
      isLeft: s > 0,
      rimMat: mats.gunmetalRim,
      caliperMat: mats.caliperRed,
      offroad: false,
    })
    buildWheel(g, shared, mats, {
      x: s * (trackHalf + 0.04),
      y: wheelR + 0.02,
      z: rearZ,
      radius: wheelR + 0.02,
      width: wheelW * 1.18,
      spokeCount: 5,
      isLeft: s > 0,
      rimMat: mats.gunmetalRim,
      caliperMat: mats.caliperRed,
      offroad: false,
    })
  }

  return { group: g, paintMat, tailBar, headlights, baseY: 0 }
}

// ---------------------------------------------------------------------------
// 2. 4x4 Expedition SUV
// ---------------------------------------------------------------------------
function buildExpeditionSUV(shared, mats, paintMat, reg) {
  const g = new THREE.Group()
  g.name = 'hero_expedition_suv'

  const wheelR = 0.48
  const wheelW = 0.36
  const frontZ = 1.5
  const rearZ = -1.48
  const trackHalf = 1.02

  // Lower body shell (high clearance boxy SUV stance)
  const lowerProfile = [
    [-2.35, 0.0],
    [-2.35, 0.68],
    [1.18, 0.68],
    [1.26, 0.72],
    [2.18, 0.66],
    [2.32, 0.56],
    [2.32, 0.08],
    [-2.28, 0.04],
  ]
  const lowerGeo = makeExtrudedProfile(lowerProfile, 1.88, 0.055, 0.055, reg)
  addMesh(g, lowerGeo, paintMat, 0, 0.88, 0)

  // Tall greenhouse cabin
  const cabinProfile = [
    [-2.26, 0.0],
    [-2.14, 0.72],
    [0.86, 0.72],
    [1.24, 0.02],
  ]
  const cabinGeo = makeExtrudedProfile(cabinProfile, 1.72, 0.045, 0.045, reg)
  addMesh(g, cabinGeo, mats.glass, 0, 1.54, 0.04)

  // Painted roof slab & pillars framing the glass
  addMesh(g, reg.geo(new THREE.BoxGeometry(1.78, 0.1, 3.04)), paintMat, 0, 1.92, -0.6)
  for (const s of [-1, 1]) {
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.11, 0.72, 0.14)), paintMat, s * 0.86, 1.56, 1.06, -0.45, 0, 0)
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.1, 0.72, 0.14)), paintMat, s * 0.87, 1.56, 0.08)
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.11, 0.72, 0.2)), paintMat, s * 0.86, 1.56, -0.95)
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.11, 0.72, 0.18)), paintMat, s * 0.86, 1.56, -2.06, 0.16, 0, 0)

    // Wide matte fender flares & rock sliders
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.18, 0.08, 1.96)), mats.darkTrim, s * 1.04, 0.56, 0.01)
    const flareGeo = reg.geo(new THREE.CylinderGeometry(0.57, 0.59, 0.26, 16, 1, false, 0, Math.PI))
    flareGeo.rotateZ(Math.PI / 2)
    addMesh(g, flareGeo, mats.darkTrim, s * 0.99, wheelR + 0.06, frontZ)
    addMesh(g, flareGeo, mats.darkTrim, s * 0.99, wheelR + 0.06, rearZ)

    // Square utility side mirrors
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.24, 0.15, 0.14)), mats.darkTrim, s * 1.06, 1.38, 0.82)
  }

  // Front off-road steel bull bar & skid plate
  addMesh(g, reg.geo(new THREE.BoxGeometry(1.94, 0.24, 0.22)), mats.darkTrim, 0, 0.66, 2.38)
  addMesh(g, reg.geo(new THREE.BoxGeometry(1.22, 0.06, 0.42)), mats.chrome, 0, 0.5, 2.28, -0.35, 0, 0)
  const bullH = reg.geo(new THREE.CylinderGeometry(0.036, 0.036, 1.62, 10))
  bullH.rotateZ(Math.PI / 2)
  addMesh(g, bullH, mats.darkTrim, 0, 1.04, 2.46)
  for (const s of [-0.62, 0.62]) {
    addMesh(g, reg.geo(new THREE.CylinderGeometry(0.036, 0.036, 0.44, 10)), mats.darkTrim, s, 0.84, 2.44, -0.15, 0, 0)
  }

  // Raised air intake snorkel (right A-pillar)
  addMesh(g, reg.geo(new THREE.CylinderGeometry(0.055, 0.06, 0.96, 10)), mats.darkTrim, 0.99, 1.62, 0.86, -0.16, 0, 0)
  addMesh(g, reg.geo(new THREE.BoxGeometry(0.14, 0.12, 0.18)), mats.darkTrim, 0.99, 2.08, 0.78)
  addMesh(g, reg.geo(new THREE.BoxGeometry(0.12, 0.1, 0.48)), mats.darkTrim, 0.99, 1.18, 1.24)

  // Heavy-duty expedition roof rack + cargo case + lightbar
  const railGeo = reg.geo(new THREE.BoxGeometry(0.055, 0.08, 2.55))
  for (const s of [-0.76, 0.76]) {
    addMesh(g, railGeo, mats.darkTrim, s, 2.03, -0.68)
  }
  for (let z = -1.8; z <= 0.45; z += 0.56) {
    addMesh(g, reg.geo(new THREE.BoxGeometry(1.56, 0.05, 0.055)), mats.darkTrim, 0, 2.05, z)
  }
  // Roof cargo box
  addMesh(g, reg.geo(new THREE.BoxGeometry(1.06, 0.24, 1.32)), mats.carbon, -0.18, 2.18, -0.82)
  // Roof LED light bar (emissive only, zero PointLights)
  addMesh(g, reg.geo(new THREE.BoxGeometry(1.36, 0.08, 0.1)), mats.darkTrim, 0, 2.05, 0.58)
  addMesh(g, reg.geo(new THREE.BoxGeometry(1.24, 0.045, 0.04)), mats.headlightWhite, 0, 2.05, 0.63, 0, 0, 0, false, false)

  // Rear door-mounted full-size spare tire
  buildWheel(g, shared, mats, {
    x: 0,
    y: 1.18,
    z: -2.44,
    radius: wheelR * 0.92,
    width: wheelW * 0.88,
    spokeCount: 6,
    isLeft: false,
    rimMat: mats.alloyRim,
    caliperMat: mats.caliperDark,
    offroad: true,
  })
  // Rotate spare tire so its face points straight back (-Z)
  g.children[g.children.length - 1].rotation.y = Math.PI / 2

  // Front grille + round/rect LED headlights
  addMesh(g, reg.geo(new THREE.BoxGeometry(1.18, 0.34, 0.12)), mats.darkTrim, 0, 0.98, 2.34)
  for (let i = -3; i <= 3; i++) {
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.05, 0.26, 0.04)), mats.chrome, i * 0.14, 0.98, 2.41)
  }
  const headlights = []
  for (const s of [-1, 1]) {
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.28, 0.2, 0.1)), mats.darkTrim, s * 0.74, 0.98, 2.33)
    const hl = addMesh(g, reg.geo(new THREE.BoxGeometry(0.2, 0.12, 0.04)), mats.headlightWhite, s * 0.74, 0.98, 2.38, 0, 0, 0, false, false)
    headlights.push(hl)
  }

  // Recessed rear dual taillights
  const tailBars = []
  for (const s of [-1, 1]) {
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.22, 0.34, 0.1)), mats.darkTrim, s * 0.82, 1.02, -2.35)
    const tl = addMesh(g, reg.geo(new THREE.BoxGeometry(0.12, 0.24, 0.04)), mats.taillightRed, s * 0.82, 1.02, -2.39, 0, 0, 0, false, false)
    tailBars.push(tl)
  }

  // Off-road mud tires
  for (const s of [-1, 1]) {
    buildWheel(g, shared, mats, {
      x: s * trackHalf,
      y: wheelR,
      z: frontZ,
      radius: wheelR,
      width: wheelW,
      spokeCount: 6,
      isLeft: s > 0,
      rimMat: mats.alloyRim,
      caliperMat: mats.caliperDark,
      offroad: true,
    })
    buildWheel(g, shared, mats, {
      x: s * trackHalf,
      y: wheelR,
      z: rearZ,
      radius: wheelR,
      width: wheelW,
      spokeCount: 6,
      isLeft: s > 0,
      rimMat: mats.alloyRim,
      caliperMat: mats.caliperDark,
      offroad: true,
    })
  }

  return { group: g, paintMat, tailBar: tailBars[0], headlights, baseY: 0 }
}

// ---------------------------------------------------------------------------
// 3. Frontier Pickup Truck
// ---------------------------------------------------------------------------
function buildPickupTruck(shared, mats, paintMat, reg) {
  const g = new THREE.Group()
  g.name = 'hero_frontier_pickup'

  const wheelR = 0.45
  const wheelW = 0.34
  const frontZ = 1.66
  const rearZ = -1.48
  const trackHalf = 1.01

  // Sculpted lower chassis / bed rails / hood
  addMesh(g, reg.geo(new THREE.BoxGeometry(1.94, 0.68, 1.88)), paintMat, 0, 0.88, 1.48) // front clip & engine bay
  addMesh(g, reg.geo(new THREE.BoxGeometry(1.96, 0.72, 1.42)), paintMat, 0, 0.9, -0.1) // crew cab base

  // Open cargo bed (floor + two sculpted side walls + rear tailgate)
  addMesh(g, reg.geo(new THREE.BoxGeometry(1.74, 0.14, 1.72)), mats.darkTrim, 0, 0.72, -1.68) // bed liner floor
  for (const s of [-1, 1]) {
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.18, 0.62, 1.8)), paintMat, s * 0.88, 0.96, -1.68) // bed side walls
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.2, 0.05, 1.82)), mats.darkTrim, s * 0.88, 1.28, -1.68) // bed cap rail
  }
  // Rear tailgate (slightly sculpted with handle & trim)
  addMesh(g, reg.geo(new THREE.BoxGeometry(1.76, 0.58, 0.14)), paintMat, 0, 0.96, -2.52)
  addMesh(g, reg.geo(new THREE.BoxGeometry(1.76, 0.05, 0.16)), mats.darkTrim, 0, 1.26, -2.52)
  addMesh(g, reg.geo(new THREE.BoxGeometry(0.32, 0.07, 0.06)), mats.chrome, 0, 1.14, -2.6)

  // Crew cab greenhouse
  const cabProfile = [
    [-0.78, 0.0],
    [-0.78, 0.68],
    [0.64, 0.68],
    [1.04, 0.02],
  ]
  const cabGeo = makeExtrudedProfile(cabProfile, 1.72, 0.04, 0.04, reg)
  addMesh(g, cabGeo, mats.glass, 0, 1.56, 0.02)
  addMesh(g, reg.geo(new THREE.BoxGeometry(1.78, 0.1, 1.56)), paintMat, 0, 1.92, -0.08)

  // Cab pillars
  for (const s of [-1, 1]) {
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.11, 0.7, 0.14)), paintMat, s * 0.86, 1.56, 0.84, -0.48, 0, 0)
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.1, 0.68, 0.13)), paintMat, s * 0.87, 1.56, -0.02)
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.12, 0.7, 0.18)), paintMat, s * 0.86, 1.56, -0.76)

    // Chrome side step rails
    const stepGeo = reg.geo(new THREE.CylinderGeometry(0.055, 0.055, 1.88, 12))
    stepGeo.rotateX(Math.PI / 2)
    addMesh(g, stepGeo, mats.chrome, s * 1.07, 0.44, 0.1)
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.14, 0.04, 0.12)), mats.darkTrim, s * 0.99, 0.48, 0.72)
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.14, 0.04, 0.12)), mats.darkTrim, s * 0.99, 0.48, -0.52)

    // Wide fender arches
    const flareGeo = reg.geo(new THREE.CylinderGeometry(0.54, 0.56, 0.24, 16, 1, false, 0, Math.PI))
    flareGeo.rotateZ(Math.PI / 2)
    addMesh(g, flareGeo, mats.darkTrim, s * 0.98, wheelR + 0.05, frontZ)
    addMesh(g, flareGeo, mats.darkTrim, s * 0.98, wheelR + 0.05, rearZ)

    // Bed sport bar / roll bar
    addMesh(g, reg.geo(new THREE.CylinderGeometry(0.045, 0.045, 0.64, 10)), mats.darkTrim, s * 0.78, 1.58, -0.88)
    addMesh(g, reg.geo(new THREE.CylinderGeometry(0.042, 0.042, 0.84, 10)), mats.darkTrim, s * 0.78, 1.54, -1.24, -0.68, 0, 0)

    // Side mirrors
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.24, 0.14, 0.14)), mats.chrome, s * 1.06, 1.38, 0.68)
  }
  // Sport bar cross tube
  const rollCross = reg.geo(new THREE.CylinderGeometry(0.045, 0.045, 1.6, 10))
  rollCross.rotateZ(Math.PI / 2)
  addMesh(g, rollCross, mats.darkTrim, 0, 1.88, -0.88)

  // Front chrome bumper & bold horizontal slat grille
  addMesh(g, reg.geo(new THREE.BoxGeometry(2.04, 0.26, 0.24)), mats.chrome, 0, 0.56, 2.44)
  addMesh(g, reg.geo(new THREE.BoxGeometry(1.32, 0.36, 0.12)), mats.darkTrim, 0, 0.94, 2.42)
  for (let i = -1; i <= 1; i++) {
    addMesh(g, reg.geo(new THREE.BoxGeometry(1.24, 0.055, 0.05)), mats.chrome, 0, 0.94 + i * 0.11, 2.48)
  }
  const headlights = []
  for (const s of [-1, 1]) {
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.28, 0.22, 0.1)), mats.darkTrim, s * 0.8, 0.96, 2.4)
    const hl = addMesh(g, reg.geo(new THREE.BoxGeometry(0.22, 0.14, 0.04)), mats.headlightWhite, s * 0.8, 0.96, 2.45, 0, 0, 0, false, false)
    headlights.push(hl)
  }

  // Rear chrome bumper + recessed dual taillights
  addMesh(g, reg.geo(new THREE.BoxGeometry(2.02, 0.24, 0.26)), mats.chrome, 0, 0.54, -2.56)
  const tailBars = []
  for (const s of [-1, 1]) {
    addMesh(g, reg.geo(new THREE.BoxGeometry(0.2, 0.38, 0.1)), mats.darkTrim, s * 0.87, 0.97, -2.54)
    const tl = addMesh(g, reg.geo(new THREE.BoxGeometry(0.11, 0.28, 0.045)), mats.taillightRed, s * 0.87, 0.97, -2.58, 0, 0, 0, false, false)
    tailBars.push(tl)
  }

  // Twin chrome exhausts exiting beneath rear bumper
  const exhGeo = reg.geo(new THREE.CylinderGeometry(0.058, 0.058, 0.36, 12))
  exhGeo.rotateX(Math.PI / 2)
  for (const ex of [-0.62, 0.62]) {
    addMesh(g, exhGeo, mats.chrome, ex, 0.41, -2.54)
    const tip = new THREE.Mesh(reg.geo(new THREE.CylinderGeometry(0.042, 0.042, 0.06, 10)).rotateX(Math.PI / 2), mats.exhaustGlow)
    tip.position.set(ex, 0.41, -2.72)
    g.add(tip)
  }

  // Off-road wheels
  for (const s of [-1, 1]) {
    buildWheel(g, shared, mats, {
      x: s * trackHalf,
      y: wheelR,
      z: frontZ,
      radius: wheelR,
      width: wheelW,
      spokeCount: 6,
      isLeft: s > 0,
      rimMat: mats.chrome,
      caliperMat: mats.caliperDark,
      offroad: true,
    })
    buildWheel(g, shared, mats, {
      x: s * trackHalf,
      y: wheelR,
      z: rearZ,
      radius: wheelR,
      width: wheelW,
      spokeCount: 6,
      isLeft: s > 0,
      rimMat: mats.chrome,
      caliperMat: mats.caliperDark,
      offroad: true,
    })
  }

  return { group: g, paintMat, tailBar: tailBars[0], headlights, baseY: 0 }
}

// ---------------------------------------------------------------------------
// Public Entry Point
// ---------------------------------------------------------------------------
export function buildVehicleFleet(scene, { roadX = (z) => 0, groundY = (x, z) => 0 } = {}) {
  const reg = createResourceRegistry()
  const root = new THREE.Group()
  root.name = 'hero_vehicle_fleet'
  scene.add(root)

  // Shared procedural materials
  const carbonTex = createCarbonTextures(reg)
  const tireTex = createTireTreadTexture(reg)
  const padTex = createPadTexture(reg)

  const makePaintMat = (baseHex, flakeHex, seed) => {
    const tex = createFlakePaintTextures(baseHex, flakeHex, seed, reg)
    return reg.mat(new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: tex.map,
      roughnessMap: tex.roughnessMap,
      normalMap: tex.normalMap,
      normalScale: new THREE.Vector2(0.18, 0.18),
      metalness: 0.72,
      roughness: 0.24,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      reflectivity: 1.0,
    }))
  }

  const mats = {
    tire: reg.mat(new THREE.MeshStandardMaterial({
      color: 0x191c22,
      bumpMap: tireTex,
      bumpScale: 0.035,
      roughness: 0.88,
      metalness: 0.05,
    })),
    carbon: reg.mat(new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: carbonTex,
      roughness: 0.34,
      metalness: 0.35,
      clearcoat: 0.75,
      clearcoatRoughness: 0.14,
    })),
    darkTrim: reg.mat(new THREE.MeshStandardMaterial({
      color: 0x181b20,
      roughness: 0.56,
      metalness: 0.35,
    })),
    chrome: reg.mat(new THREE.MeshPhysicalMaterial({
      color: 0xdce4ee,
      roughness: 0.12,
      metalness: 0.96,
      clearcoat: 0.4,
      clearcoatRoughness: 0.08,
    })),
    gunmetalRim: reg.mat(new THREE.MeshStandardMaterial({
      color: 0x3b414c,
      roughness: 0.26,
      metalness: 0.88,
    })),
    alloyRim: reg.mat(new THREE.MeshStandardMaterial({
      color: 0x9aa4b2,
      roughness: 0.24,
      metalness: 0.88,
    })),
    brakeRotor: reg.mat(new THREE.MeshStandardMaterial({
      color: 0x6f747d,
      roughness: 0.38,
      metalness: 0.85,
    })),
    caliperRed: reg.mat(new THREE.MeshPhysicalMaterial({
      color: 0xc92222,
      roughness: 0.28,
      metalness: 0.4,
      clearcoat: 0.8,
    })),
    caliperDark: reg.mat(new THREE.MeshStandardMaterial({
      color: 0x2a2f37,
      roughness: 0.45,
      metalness: 0.65,
    })),
    glass: reg.mat(new THREE.MeshPhysicalMaterial({
      color: 0x0b1520,
      roughness: 0.05,
      metalness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      reflectivity: 1.0,
    })),
    // HDR emissive lighting (ZERO PointLights => zero shader-recompile blinking)
    taillightRed: reg.mat(new THREE.MeshStandardMaterial({
      color: 0xff1e1e,
      emissive: 0xff1212,
      emissiveIntensity: 3.1,
      roughness: 0.2,
      metalness: 0.0,
      toneMapped: false,
    })),
    headlightWhite: reg.mat(new THREE.MeshStandardMaterial({
      color: 0xfff7e6,
      emissive: 0xfff0cc,
      emissiveIntensity: 2.8,
      roughness: 0.15,
      metalness: 0.0,
      toneMapped: false,
    })),
    exhaustGlow: reg.mat(new THREE.MeshStandardMaterial({
      color: 0x2c1b18,
      emissive: 0xff5a1f,
      emissiveIntensity: 0.55,
      roughness: 0.6,
      metalness: 0.4,
    })),
    pad: reg.mat(new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: padTex,
      roughness: 0.72,
      metalness: 0.15,
    })),
    ringGlow: reg.mat(new THREE.MeshBasicMaterial({
      color: 0x7ab8ff,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    })),
  }

  const sharedWheels = createSharedWheelGeometries(reg)
  const padGeo = reg.geo(new THREE.CylinderGeometry(2.85, 3.0, 0.12, 32))
  const padRingGeo = reg.geo(new THREE.RingGeometry(2.58, 2.74, 36))
  padRingGeo.rotateX(-Math.PI / 2)

  // Distinct glossy clearcoat metallic-flake paints
  const supercarPaint = makePaintMat(0x1653c8, 0x8cc6ff, 104729) // sapphire cobalt metallic flake
  const suvPaint = makePaintMat(0x1b594b, 0x7ee0c0, 221953) // emerald slate metallic flake
  const pickupPaint = makePaintMat(0xc4511c, 0xffaa66, 338147) // burnt-orange copper metallic flake

  // Build the 3 hero vehicles
  const specs = [
    {
      name: 'supercar',
      build: () => buildSupercar(sharedWheels, mats, supercarPaint, reg),
      baseX: 9.0,
      z: -59.5,
      rotY: 0.42,
      padScale: 1.0,
    },
    {
      name: 'suv',
      build: () => buildExpeditionSUV(sharedWheels, mats, suvPaint, reg),
      baseX: 13.8,
      z: -63.5,
      rotY: 0.24,
      padScale: 1.08,
    },
    {
      name: 'pickup',
      build: () => buildPickupTruck(sharedWheels, mats, pickupPaint, reg),
      baseX: 18.2,
      z: -59.2,
      rotY: -0.26,
      padScale: 1.12,
    },
  ]

  const vehicles = []
  const pads = []

  for (let i = 0; i < specs.length; i++) {
    const sp = specs[i]
    // Ensure clean offset from the highway center even if roadX curves
    const rx = roadX(sp.z)
    const x = Math.max(sp.baseX, rx + 7.5 + i * 0.2)
    const y = groundY(x, sp.z)

    // Showroom display plinth + subtle emissive accent ring
    const pad = new THREE.Mesh(padGeo, mats.pad)
    pad.position.set(x, y + 0.04, sp.z)
    pad.scale.set(sp.padScale, 1, sp.padScale)
    pad.receiveShadow = true
    pad.castShadow = false
    root.add(pad)

    const ring = new THREE.Mesh(padRingGeo, mats.ringGlow)
    ring.position.set(x, y + 0.108, sp.z)
    ring.scale.set(sp.padScale, 1, sp.padScale)
    root.add(ring)
    pads.push(ring)

    const v = sp.build()
    v.group.position.set(x, y + 0.1, sp.z)
    v.group.rotation.y = sp.rotY
    v.baseY = y + 0.1
    v.phase = i * 2.094
    v.name = sp.name
    root.add(v.group)
    vehicles.push(v)
  }

  // Zero-allocation update loop
  let prevWet = -1
  function update(dt, time = 0, weatherWetness = 0) {
    const t = Number.isFinite(time) ? time : 0
    const wet = Math.max(0, Math.min(1, Number.isFinite(weatherWetness) ? weatherWetness : 0))

    // Subtle showroom ring sheen rotation & breathing opacity
    const pulse = 0.5 + 0.5 * Math.sin(t * 1.8)
    mats.ringGlow.opacity = 0.18 + pulse * 0.14
    mats.exhaustGlow.emissiveIntensity = 0.35 + pulse * 0.42
    mats.taillightRed.emissiveIntensity = 2.8 + pulse * 0.55

    // Adapt clearcoat & ground pad sheen only when wetness meaningfully changes
    if (Math.abs(wet - prevWet) > 0.008) {
      prevWet = wet
      const ccRough = 0.06 - wet * 0.035
      supercarPaint.clearcoatRoughness = ccRough
      suvPaint.clearcoatRoughness = ccRough
      pickupPaint.clearcoatRoughness = ccRough
      mats.pad.roughness = 0.72 - wet * 0.5
    }

    // Idle micro-vibration & slow turntable ring spin (zero allocations)
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i]
      v.group.position.y = v.baseY + Math.sin(t * 14.0 + v.phase) * 0.0018
      pads[i].rotation.y = t * 0.18 + v.phase
    }
  }

  function dispose() {
    root.removeFromParent()
    reg.dispose()
  }

  return {
    root,
    vehicles,
    update,
    dispose,
  }
}
