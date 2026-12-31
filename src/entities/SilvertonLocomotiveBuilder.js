import * as T from 'three'
import { box, cyl, ring, rod, group, glow, canvas, standard, batch, PI } from '../core/kit.js'

/**
 * Silverton R.R. Co. #100 Vintage Steam Train — Real-Time Three.js Assembly
 * --------------------------------------------------------------------------
 * Mirrors the editable mechanical hierarchy in `blender_steam_train.py`:
 *   - Frame, buffer beam, V-slatted cowcatcher/pilot, running boards & cab steps
 *   - Pilot axle, 3 coupled spoked driver axles (crescent counterweights + crankpins),
 *     trailing axle, and twin 2-axle tender bogies
 *   - Suspension: horn guides, journal boxes, semi-elliptic leaf springs, saddles & equalizers
 *   - Cylinders, valve chests, twin slide bars, crossheads, piston/coupling/main/valve rods & brakes
 *   - Riveted boiler barrel, brass bands, smokebox, "100" numberplate, oil headlamp,
 *     hollow diamond spark-arrester smokestack, swinging brass bell, sand dome,
 *     tiered steam dome + dual brass safety valves, curved sand pipes & handrails
 *   - Arched overhanging cab with recessed glowing windows & pulsing firebox backhead
 *   - Flared-lip tender with coal heap, "SILVERTON R.R. CO." lettering, ladder & twin bogies
 *
 * Coordinate convention (Skylance):
 *   - Local -Z = forward (toward pilot/cowcatcher)
 *   - Local +Y = up (y = 0 sits directly on top of the steel rail heads)
 *   - Fits cleanly inside Skylance's ~9.8m car spacing & ~3.6m roof height contract
 */

const PAL = {
  boiler: 0x333c46,
  smokebox: 0x262d35,
  iron: 0x3b424d,
  steel: 0xa2adb9,
  tire: 0x2b313a,
  brass: 0xdfba68,
  cab: 0x1f555e,
  coachRed: 0x863226,
  coachGreen: 0x205460,
  wood: 0x5c3e2a,
  coal: 0x1a1d22,
  roof: 0x383f48,
}

function makeNumberplateTex(num = '100') {
  return canvas(128, 128, (c, W, H) => {
    c.clearRect(0, 0, W, H)
    c.fillStyle = '#181c22'
    c.beginPath()
    c.arc(W / 2, H / 2, W * 0.47, 0, Math.PI * 2)
    c.fill()
    c.strokeStyle = '#d8ae58'
    c.lineWidth = 6
    c.stroke()
    c.fillStyle = '#f6ecd0'
    c.font = 'bold 46px Georgia, serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(String(num), W / 2, H / 2 + 2)
  })
}

function makeTenderSignTex(label = 'SILVERTON R.R. CO.') {
  return canvas(512, 96, (c, W, H) => {
    c.fillStyle = '#1b4750'
    c.fillRect(0, 0, W, H)
    c.strokeStyle = 'rgba(224, 184, 96, 0.9)'
    c.lineWidth = 4
    c.strokeRect(8, 10, W - 16, H - 20)
    c.strokeStyle = 'rgba(224, 184, 96, 0.42)'
    c.lineWidth = 2
    c.strokeRect(14, 16, W - 28, H - 32)
    c.fillStyle = '#f8e09a'
    c.font = 'bold 38px Georgia, serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(label, W / 2, H / 2 + 2, W - 44)
  })
}

function makeHeadlightBeamTex() {
  return canvas(128, 256, (c, W, H) => {
    c.clearRect(0, 0, W, H)
    const g = c.createLinearGradient(0, 0, 0, H)
    g.addColorStop(0.0, 'rgba(255, 240, 185, 0.46)')
    g.addColorStop(0.35, 'rgba(255, 224, 150, 0.22)')
    g.addColorStop(0.8, 'rgba(255, 210, 120, 0.05)')
    g.addColorStop(1.0, 'rgba(255, 200, 110, 0.0)')
    c.fillStyle = g
    c.fillRect(0, 0, W, H)
  })
}

function makeLathe(profileRZ, segs = 20) {
  const pts = profileRZ.map(([r, y]) => new T.Vector2(Math.max(0.001, r), y))
  return new T.LatheGeometry(pts, segs)
}

function addMesh(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, ownedGeos = null) {
  if (ownedGeos) ownedGeos.push(geo)
  const m = new T.Mesh(geo, mat)
  m.position.set(x, y, z)
  if (rx || ry || rz) m.rotation.set(rx, ry, rz)
  m.castShadow = true
  m.receiveShadow = true
  parent.add(m)
  return m
}

function addTube(parent, pts, radius, mat, tubularSegs = 12, radialSegs = 6, ownedGeos = null) {
  const curve = new T.CatmullRomCurve3(pts.map(([x, y, z]) => new T.Vector3(x, y, z)))
  const geo = new T.TubeGeometry(curve, tubularSegs, radius, radialSegs, false)
  return addMesh(parent, geo, mat, 0, 0, 0, 0, 0, 0, ownedGeos)
}

function buildSpokedWheelGroup(parent, radius, isDriver, wheelHalfX, mats, ownedGeos, crankRadius = 0) {
  const wg = group(parent)
  // Steel axle spanning left-right wheels
  cyl(wg, mats.steel, 0, 0, 0, isDriver ? 0.076 : 0.056, isDriver ? 0.076 : 0.056, wheelHalfX * 2 + 0.14, 10).rotation.z = PI * 0.5

  for (const sx of [-1, 1]) {
    const wx = sx * wheelHalfX
    const wheel = group(wg, wx, 0, 0)
    const segs = isDriver ? 22 : 16

    // True hollow flanged steel tire (flange faces inward toward x=0) — lets spokes read cleanly!
    const innerR = radius * (isDriver ? 0.79 : 0.72)
    const fl = sx > 0 ? -1 : 1 // inner edge direction along local X after rotateZ(±PI/2)
    const tireGeo = makeLathe(
      [
        [innerR, -0.062],
        [radius, -0.062],
        [radius, 0.028],
        [radius + 0.036, 0.036],
        [radius + 0.036, 0.058],
        [innerR, 0.058],
        [innerR, -0.062],
      ],
      segs,
    )
    // Align local Y (lathe axis) along +X * fl so flange (+Y_lathe) always points inward toward x=0
    tireGeo.rotateZ(fl > 0 ? -PI * 0.5 : PI * 0.5)
    addMesh(wheel, tireGeo, mats.steel, 0, 0, 0, 0, 0, 0, ownedGeos)

    // Dark iron inner rim band lining the inside of the bright steel tire
    const rimGeo = makeLathe(
      [
        [innerR - 0.032, -0.05],
        [innerR + 0.006, -0.05],
        [innerR + 0.006, 0.05],
        [innerR - 0.032, 0.05],
        [innerR - 0.032, -0.05],
      ],
      segs,
    )
    rimGeo.rotateZ(PI * 0.5)
    addMesh(wheel, rimGeo, mats.iron, 0, 0, 0, 0, 0, 0, ownedGeos)

    // Inner cast hub
    const hub = new T.CylinderGeometry(radius * 0.25, radius * 0.25, 0.145, 12)
    hub.rotateZ(PI * 0.5)
    addMesh(wheel, hub, mats.iron, 0, 0, 0, 0, 0, 0, ownedGeos)

    // Open radial spokes clearly visible through the hollow rim
    const spokes = isDriver ? 10 : 6
    for (let s = 0; s < spokes; s++) {
      const a = (s / spokes) * PI
      const sp = box(wheel, isDriver ? mats.iron : mats.tire, sx * 0.008, 0, 0, 0.044, innerR * 1.98, isDriver ? 0.038 : 0.03)
      sp.rotation.x = a
    }

    if (isDriver) {
      // Crescent counterweight opposite crankpin (+Y top at rest)
      for (let k = -2; k <= 2; k++) {
        const ang = k * 0.24
        const cw = box(
          wheel,
          mats.iron,
          sx * 0.012,
          Math.cos(ang) * (innerR - 0.075),
          Math.sin(ang) * (innerR - 0.075),
          0.088,
          0.115,
          0.125,
        )
        cw.rotation.x = ang
      }
      // Crankpin boss & extended steel crankpin at bottom (-Y) connecting rods
      const boss = new T.CylinderGeometry(0.082, 0.082, 0.14, 12)
      boss.rotateZ(PI * 0.5)
      addMesh(wheel, boss, mats.iron, sx * 0.02, -crankRadius, 0, 0, 0, 0, ownedGeos)

      const pin = new T.CylinderGeometry(0.04, 0.04, 0.26, 10)
      pin.rotateZ(PI * 0.5)
      addMesh(wheel, pin, mats.steel, sx * 0.14, -crankRadius, 0, 0, 0, 0, ownedGeos)
    }
  }
  return wg
}

function buildLeafSpring(parent, x, y, z, length, leaves, mats) {
  for (let i = 0; i < leaves; i++) {
    const lfLen = length * (1 - i * 0.17)
    box(parent, mats.iron, x, y + i * 0.022, z, 0.07, 0.02, lfLen)
  }
  box(parent, mats.steel, x, y + (leaves - 1) * 0.011, z, 0.1, leaves * 0.022 + 0.03, 0.12)
}

function createSharedMaterials(overrides = {}) {
  return {
    boiler: overrides.boiler ?? standard(PAL.boiler, { metalness: 0.36, roughness: 0.44 }),
    smokebox: overrides.smokebox ?? standard(PAL.smokebox, { metalness: 0.34, roughness: 0.48 }),
    iron: overrides.iron ?? standard(PAL.iron, { metalness: 0.32, roughness: 0.52 }),
    steel: overrides.steel ?? standard(PAL.steel, { metalness: 0.72, roughness: 0.28 }),
    tire: overrides.tire ?? standard(PAL.tire, { metalness: 0.3, roughness: 0.56 }),
    brass: overrides.brass ?? standard(PAL.brass, { metalness: 0.8, roughness: 0.28 }),
    cab: overrides.cab ?? standard(PAL.cab, { metalness: 0.16, roughness: 0.46 }),
    wood: overrides.wood ?? standard(PAL.wood, { metalness: 0.02, roughness: 0.78 }),
    coal: overrides.coal ?? standard(PAL.coal, { metalness: 0.08, roughness: 0.72 }),
    roof: overrides.roof ?? standard(PAL.roof, { metalness: 0.22, roughness: 0.54 }),
    windowGlow: overrides.windowGlow ?? glow(0xffd27a, 1.8),
    headlampLens: overrides.headlampLens ?? glow(0xfff1be, 3.6),
    firebox: overrides.firebox ?? glow(0xff5218, 2.6),
    coachRed: overrides.coachRed ?? standard(PAL.coachRed, { metalness: 0.14, roughness: 0.48 }),
    coachGreen: overrides.coachGreen ?? standard(PAL.coachGreen, { metalness: 0.14, roughness: 0.48 }),
  }
}

/**
 * Builds the Silverton R.R. Co. #100 Locomotive onto `parent`.
 * Returns animated handles (`wheels`, `rods`, `bellPivot`, `stackEmitter`,
 * `cylEmitters`, `fireboxMat`, `headlightMat`, `updateGear(phase, dt, speed, stopped, stopTimer)`)
 * plus `dispose()`.
 */
export function buildSilvertonLocomotive(parent, opts = {}) {
  const {
    number = '100',
    addBeamCone = true,
    headboardMat = null,
    cabColor = PAL.cab,
    boilerColor = PAL.boiler,
    trackStatic = true,
  } = opts

  const ownedGeos = []
  const ownedMats = []
  const ownedTexs = []

  const mats = createSharedMaterials({
    cab: standard(cabColor, { metalness: 0.16, roughness: 0.46 }),
    boiler: standard(boilerColor, { metalness: 0.36, roughness: 0.44 }),
  })
  ownedMats.push(
    mats.boiler,
    mats.smokebox,
    mats.iron,
    mats.steel,
    mats.tire,
    mats.brass,
    mats.cab,
    mats.wood,
    mats.coal,
    mats.roof,
    mats.windowGlow,
    mats.headlampLens,
    mats.firebox,
    mats.coachRed,
    mats.coachGreen,
  )

  const staticGrp = group(parent)
  staticGrp.name = 'Silverton100_Static'
  const animGrp = group(parent)
  animGrp.name = 'Silverton100_Animated'

  // Key narrow-gauge dimensions scaled for Skylance tracks (forward = -Z, rail top = y=0)
  const wheelHalfX = 0.72
  const frameHalfX = 0.58
  const driverR = 0.54
  const crankR = driverR * 0.44
  const pilotR = 0.32
  const trailingR = 0.34
  const driverZs = [-1.45, -0.1, 1.25] // 3 coupled driving axles
  const pilotZ = -3.15
  const trailingZ = 2.85
  const boilerY = 2.02
  const boilerR = 0.78

  // ── 1. CHASSIS BAR FRAMES, BUFFER BEAM, COWCATCHER & RUNNING BOARDS ──
  for (const sx of [-1, 1]) {
    box(staticGrp, mats.iron, sx * frameHalfX, 0.78, 0.25, 0.1, 0.52, 7.6)
    // Running boards along boiler flank with steel trim edge
    box(staticGrp, mats.iron, sx * 1.12, 1.28, -0.55, 0.48, 0.06, 4.9)
    box(staticGrp, mats.steel, sx * 1.37, 1.28, -0.55, 0.03, 0.08, 4.92)
    // Rear cab boarding steps
    for (let st = 0; st < 2; st++) {
      box(staticGrp, mats.iron, sx * 1.16, 0.56 + st * 0.32, 3.65, 0.34, 0.05, 0.28)
    }
  }

  // Heavy timber & iron front buffer beam + coupler pocket
  box(staticGrp, mats.wood, 0, 0.78, -4.2, 2.52, 0.28, 0.32)
  box(staticGrp, mats.iron, 0, 0.78, -4.38, 2.56, 0.11, 0.05)
  box(staticGrp, mats.steel, 0, 0.74, -4.48, 0.32, 0.24, 0.32)
  // Rear drawbar coupler to tender
  box(staticGrp, mats.steel, 0, 0.78, 4.65, 0.24, 0.12, 0.7)

  // V-shaped slatted Cowcatcher / Pilot (Silverton #100 signature silhouette)
  const pilotZ0 = -4.15
  const pilotTipZ = -5.18
  const pilotY0 = 0.16
  const pilotY1 = 0.68
  const pilotHalfX = 1.05
  box(staticGrp, mats.iron, 0, pilotY1, pilotZ0 - 0.12, pilotHalfX * 2.0, 0.09, 0.1)
  for (const sx of [-1, 1]) {
    rod(staticGrp, mats.iron, [sx * pilotHalfX, pilotY0, pilotZ0], [0, pilotY0, pilotTipZ], 0.048, 0.048, 6)
  }
  const slatCount = 12
  for (let i = 0; i <= slatCount; i++) {
    const t = i / slatCount
    const xb = (t * 2 - 1) * pilotHalfX
    const zb = pilotTipZ + Math.abs(xb / pilotHalfX) * (pilotZ0 - pilotTipZ)
    rod(staticGrp, mats.iron, [xb, pilotY0, zb], [xb * 0.88, pilotY1, pilotZ0 - 0.1], 0.025, 0.022, 5)
  }

  // ── 2. SUSPENSION (HORN GUIDES, JOURNAL BOXES, LEAF SPRINGS, EQUALIZERS) ──
  for (const sx of [-1, 1]) {
    const ax = sx * (frameHalfX + 0.06)
    for (const dz of driverZs) {
      box(staticGrp, mats.iron, ax, driverR + 0.06, dz - 0.17, 0.11, 0.48, 0.08)
      box(staticGrp, mats.iron, ax, driverR + 0.06, dz + 0.17, 0.11, 0.48, 0.08)
      box(staticGrp, mats.iron, ax, driverR, dz, 0.16, 0.22, 0.24)
      box(staticGrp, mats.steel, ax, driverR + 0.2, dz, 0.12, 0.1, 0.16)
      buildLeafSpring(staticGrp, ax, driverR + 0.29, dz, 0.78, 4, mats)
      for (const hz of [-0.36, 0.36]) {
        cyl(staticGrp, mats.steel, ax, driverR + 0.28, dz + hz, 0.024, 0.024, 0.14, 6).rotation.z = PI * 0.5
      }
    }
    // Equalizer bars linking driver springs
    for (let e = 0; e < driverZs.length - 1; e++) {
      const midZ = (driverZs[e] + driverZs[e + 1]) * 0.5
      const span = Math.abs(driverZs[e] - driverZs[e + 1]) * 0.52
      box(staticGrp, mats.steel, ax, driverR + 0.24, midZ, 0.05, 0.075, span)
    }
  }

  // ── 3. BOILER, SMOKEBOX, "100" NUMBERPLATE, HEADLAMP, DIAMOND STACK, DOMES, BELL ──
  // Main boiler barrel
  const boilerLen = 4.05
  cyl(staticGrp, mats.boiler, 0, boilerY, -0.32, boilerR, boilerR, boilerLen, 20).rotation.x = PI * 0.5
  for (const bz of [-1.95, -1.05, -0.15, 0.75, 1.55]) {
    ring(staticGrp, mats.brass, 0, boilerY, bz, boilerR + 0.016, 0.04, 22)
  }

  // Smokebox drum + dished door
  cyl(staticGrp, mats.smokebox, 0, boilerY, -3.12, boilerR + 0.048, boilerR + 0.048, 1.62, 20).rotation.x = PI * 0.5
  cyl(staticGrp, mats.iron, 0, boilerY, -3.96, boilerR - 0.12, boilerR - 0.02, 0.14, 18).rotation.x = PI * 0.5
  box(staticGrp, mats.iron, 0, 1.15, -3.05, 1.48, 0.86, 1.18) // smokebox saddle

  // Circular "100" numberplate facing forward (-Z)
  const plateTex = makeNumberplateTex(number)
  ownedTexs.push(plateTex)
  const plateMat = standard(0xffffff, {
    map: plateTex,
    emissiveMap: plateTex,
    emissive: 0x3b3322,
    roughness: 0.42,
    metalness: 0.3,
  })
  ownedMats.push(plateMat)
  const plateGeo = new T.CircleGeometry(0.32, 20)
  plateGeo.rotateY(PI) // Face -Z forward!
  addMesh(staticGrp, plateGeo, plateMat, 0, boilerY, -4.05, 0, 0, 0, ownedGeos)
  ring(staticGrp, mats.brass, 0, boilerY, -4.035, 0.32, 0.024, 20)

  // Front box oil headlamp + glowing glass lens + optional additive beam cone
  box(staticGrp, mats.iron, 0, boilerY + 0.72, -3.92, 0.58, 0.08, 0.56)
  box(staticGrp, mats.iron, 0, boilerY + 1.04, -3.94, 0.5, 0.56, 0.46)
  box(staticGrp, mats.iron, 0, boilerY + 1.38, -3.94, 0.28, 0.14, 0.28)
  cyl(staticGrp, mats.headlampLens, 0, boilerY + 1.05, -4.18, 0.2, 0.2, 0.05, 14).rotation.x = PI * 0.5
  ring(staticGrp, mats.brass, 0, boilerY + 1.05, -4.19, 0.21, 0.022, 16)

  if (headboardMat) {
    box(staticGrp, mats.iron, 0, 1.36, -4.22, 1.64, 0.4, 0.07)
    const hb = box(staticGrp, headboardMat, 0, 1.36, -4.27, 1.52, 0.32, 0.03)
    hb.castShadow = false
  }

  let beamCone = null
  if (addBeamCone) {
    const beamTex = makeHeadlightBeamTex()
    ownedTexs.push(beamTex)
    const beamGeo = new T.ConeGeometry(2.6, 16.0, 14, 1, true)
    beamGeo.translate(0, -8.0, 0)
    ownedGeos.push(beamGeo)
    const beamMat = new T.MeshBasicMaterial({
      map: beamTex,
      color: 0xffe49c,
      transparent: true,
      opacity: 0.34,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide,
    })
    ownedMats.push(beamMat)
    beamCone = new T.Mesh(beamGeo, beamMat)
    beamCone.position.set(0, boilerY + 1.04, -4.22)
    beamCone.rotation.x = -PI * 0.5 + 0.08
    animGrp.add(beamCone)
  }

  // Hollow LatheGeometry Diamond Spark-Arrester Smokestack (top sits at y ≈ 4.30, z = -3.20)
  const stackGeo = makeLathe(
    [
      [0.36, 0.0],
      [0.27, 0.14],
      [0.23, 0.56],
      [0.54, 1.0],
      [0.6, 1.14],
      [0.48, 1.42],
      [0.53, 1.54],
      [0.43, 1.54],
      [0.34, 1.14],
      [0.2, 0.6],
    ],
    20,
  )
  addMesh(staticGrp, stackGeo, mats.smokebox, 0, boilerY + boilerR - 0.08, -3.2, 0, 0, 0, ownedGeos)
  ring(staticGrp, mats.brass, 0, boilerY + boilerR + 1.45, -3.2, 0.51, 0.025, 20).rotation.x = PI * 0.5

  const stackEmitter = new T.Object3D()
  stackEmitter.position.set(0, boilerY + boilerR + 1.56, -3.2)
  animGrp.add(stackEmitter)

  // Swinging Brass Bell & Yoke Frame
  const bellZ = -2.18
  const bellFrame = group(staticGrp, 0, boilerY + boilerR + 0.02, bellZ)
  for (const sx of [-0.24, 0.24]) box(bellFrame, mats.iron, sx, 0.24, 0, 0.045, 0.44, 0.05)
  box(bellFrame, mats.iron, 0, 0.46, 0, 0.54, 0.045, 0.06)
  const bellPivot = group(animGrp, 0, boilerY + boilerR + 0.44, bellZ)
  const bellGeo = makeLathe(
    [
      [0.19, -0.34],
      [0.15, -0.26],
      [0.11, -0.1],
      [0.06, -0.02],
      [0.02, 0.0],
    ],
    14,
  )
  addMesh(bellPivot, bellGeo, mats.brass, 0, 0, 0, 0, 0, 0, ownedGeos)

  // Flared Sand Dome
  const sandGeo = makeLathe(
    [
      [0.5, 0.0],
      [0.44, 0.1],
      [0.35, 0.26],
      [0.35, 0.62],
      [0.39, 0.68],
      [0.31, 0.84],
      [0.16, 0.94],
      [0.02, 1.02],
    ],
    18,
  )
  addMesh(staticGrp, sandGeo, mats.boiler, 0, boilerY + boilerR - 0.1, -1.25, 0, 0, 0, ownedGeos)

  // Ornate Tiered Rear Steam Dome + Dual Brass Safety Valves
  const steamGeo = makeLathe(
    [
      [0.54, 0.0],
      [0.46, 0.12],
      [0.38, 0.26],
      [0.4, 0.44],
      [0.45, 0.52],
      [0.37, 0.6],
      [0.37, 0.86],
      [0.42, 0.92],
      [0.33, 1.04],
      [0.18, 1.14],
      [0.03, 1.24],
    ],
    18,
  )
  addMesh(staticGrp, steamGeo, mats.boiler, 0, boilerY + boilerR - 0.1, 0.35, 0, 0, 0, ownedGeos)
  for (const sx of [-0.11, 0.11]) {
    cyl(staticGrp, mats.brass, sx, boilerY + boilerR + 1.06, 0.35, 0.036, 0.036, 0.28, 10)
  }

  // Handrails, stanchions, curved sand pipes & feedwater pipes
  for (const sx of [-1, 1]) {
    const hx = sx * (boilerR + 0.12)
    const hy = boilerY + 0.22
    addTube(staticGrp, [[hx, hy, -3.7], [hx, hy, 1.65]], 0.022, mats.brass, 4, 6, ownedGeos)
    for (const sz of [-3.3, -2.0, -0.7, 0.6, 1.5]) {
      cyl(staticGrp, mats.steel, sx * (boilerR + 0.05), hy, sz, 0.018, 0.018, 0.13, 6).rotation.z = PI * 0.5
    }
    // Curved steel sand pipe descending from sand dome toward front drivers
    addTube(
      staticGrp,
      [
        [sx * 0.32, boilerY + boilerR + 0.12, -1.25],
        [sx * 0.58, boilerY + 0.26, -1.45],
        [sx * 0.72, boilerY - 0.32, -1.78],
        [sx * 0.66, 0.62, -2.05],
      ],
      0.026,
      mats.steel,
      10,
      6,
      ownedGeos,
    )
    // Under-running-board feedwater/air pipe
    addTube(
      staticGrp,
      [
        [sx * 0.84, 1.14, -2.55],
        [sx * 0.84, 1.14, 1.85],
      ],
      0.03,
      mats.iron,
      4,
      6,
      ownedGeos,
    )
  }

  // ── 4. CAB PANELS, WINDOWS, FIREBOX & ARCHED OVERHANGING ROOF ──
  const cabZ0 = 1.65
  const cabZ1 = 4.08
  const cabZc = (cabZ0 + cabZ1) * 0.5
  const cabLen = cabZ1 - cabZ0
  const cabHalfX = 1.24
  const floorY = 1.28
  const wallH = 2.08

  box(staticGrp, mats.wood, 0, floorY, cabZc, cabHalfX * 2, 0.12, cabLen + 0.1)
  cyl(staticGrp, mats.iron, 0, floorY + 0.72, cabZ0 + 0.25, 0.58, 0.58, 0.68, 14).rotation.x = PI * 0.5
  // Pulsing firebox ember glow visible on throatplate/ashpan
  box(staticGrp, mats.firebox, 0, floorY + 0.38, cabZ0 + 0.56, 0.76, 0.36, 0.14)
  box(staticGrp, mats.firebox, 0, 0.92, cabZ0 + 0.3, 1.18, 0.08, 0.7)

  for (const sx of [-1, 1]) {
    const wx = sx * (cabHalfX - 0.05)
    box(staticGrp, mats.cab, wx, floorY + 0.52, cabZc, 0.09, 0.98, cabLen)
    box(staticGrp, mats.brass, wx + sx * 0.05, floorY + 0.18, cabZc, 0.025, 0.1, cabLen + 0.04)
    box(staticGrp, mats.cab, wx, floorY + wallH - 0.15, cabZc, 0.09, 0.3, cabLen)
    for (const mz of [cabZ0 + 0.12, cabZc, cabZ1 - 0.12]) {
      box(staticGrp, mats.cab, wx, floorY + 1.44, mz, 0.1, 0.9, 0.2)
    }
    for (const wz of [cabZ0 + 0.66, cabZ1 - 0.66]) {
      box(staticGrp, mats.windowGlow, wx, floorY + 1.44, wz, 0.025, 0.84, 0.82)
      box(staticGrp, mats.wood, wx + sx * 0.02, floorY + 1.01, wz, 0.13, 0.045, 0.88)
    }
    addTube(
      staticGrp,
      [
        [sx * (cabHalfX + 0.09), floorY + 0.2, cabZ1 - 0.06],
        [sx * (cabHalfX + 0.09), floorY + 1.72, cabZ1 - 0.06],
      ],
      0.022,
      mats.steel,
      3,
      6,
      ownedGeos,
    )
  }
  box(staticGrp, mats.cab, 0, floorY + wallH * 0.5, cabZ0 + 0.05, cabHalfX * 2, wallH, 0.1)

  // Arched overhanging cab roof (top crown y ≈ 3.60m, matching Kestrel roof-walk height)
  const roofLen = cabLen + 0.72
  const roofZc = cabZc + 0.18
  const roofW = cabHalfX * 2 + 0.42
  const roofSegs = 8
  for (let s = 0; s < roofSegs; s++) {
    const t = (s + 0.5) / roofSegs - 0.5
    const rx = t * roofW
    const arch = Math.cos(t * PI) * 0.24
    const tilt = Math.sin(t * PI) * 0.3
    const seg = box(staticGrp, mats.roof, rx, floorY + wallH + arch, roofZc, roofW / roofSegs + 0.02, 0.06, roofLen)
    seg.rotation.z = -tilt
  }

  // ── 5. STEAM CYLINDERS, SLIDE BARS, BRAKES & ANIMATED RODS ──
  const cylZ = -2.95
  const cylEmitters = []
  const rods = []
  const wheels = []

  for (const sx of [-1, 1]) {
    const cx = sx * 1.06
    // Main cylinder & upper cylindrical valve chest
    cyl(staticGrp, mats.iron, cx, driverR + 0.02, cylZ, 0.29, 0.29, 0.96, 14).rotation.x = PI * 0.5
    cyl(staticGrp, mats.steel, cx, driverR + 0.02, cylZ - 0.49, 0.315, 0.315, 0.07, 14).rotation.x = PI * 0.5
    cyl(staticGrp, mats.iron, cx, driverR + 0.39, cylZ, 0.155, 0.155, 0.72, 12).rotation.x = PI * 0.5

    const em = new T.Object3D()
    em.position.set(cx + sx * 0.22, driverR - 0.1, cylZ)
    animGrp.add(em)
    cylEmitters.push(em)

    // Twin crosshead slide bars + guide bracket
    for (const sy of [driverR + 0.12, driverR - 0.1]) {
      box(staticGrp, mats.steel, cx, sy, -1.98, 0.055, 0.05, 0.98)
    }
    box(staticGrp, mats.iron, cx, driverR + 0.02, -1.48, 0.16, 0.38, 0.11)
    box(staticGrp, mats.steel, cx + sx * 0.07, driverR + 0.39, -1.8, 0.03, 0.045, 1.45) // valve rod

    // Brake shoes hugging rear rim of each driver
    for (const dz of driverZs) {
      const sh = box(staticGrp, mats.iron, sx * wheelHalfX, driverR - 0.05, dz + driverR + 0.04, 0.09, 0.3, 0.09)
      sh.rotation.x = -0.15
    }

    // Animated reciprocating crosshead & piston rod
    const crossZ0 = -2.02
    const crossY0 = driverR + 0.01
    const crosshead = group(animGrp, cx, crossY0, crossZ0)
    box(crosshead, mats.steel, 0, 0, 0, 0.1, 0.22, 0.26)
    cyl(crosshead, mats.steel, 0, 0, -0.34, 0.038, 0.038, 0.58, 8).rotation.x = PI * 0.5

    // Animated horizontal coupling rod linking all 3 driving crankpins
    const coupLen = driverZs[driverZs.length - 1] - driverZs[0] + 0.18
    const coupZ0 = (driverZs[0] + driverZs[driverZs.length - 1]) * 0.5
    const coupY0 = driverR - crankR
    const coupling = box(animGrp, mats.steel, sx * (wheelHalfX + 0.13), coupY0, coupZ0, 0.05, 0.09, coupLen)

    // Animated main connecting rod spanning crosshead -> center driver #2 crankpin
    const pinZ0 = driverZs[1]
    const pinY0 = driverR - crankR
    const restLen = Math.hypot(pinZ0 - crossZ0, pinY0 - crossY0)
    const mainRod = box(
      animGrp,
      mats.steel,
      sx * (wheelHalfX + 0.2),
      (crossY0 + pinY0) * 0.5,
      (crossZ0 + pinZ0) * 0.5,
      0.055,
      0.095,
      restLen,
    )
    mainRod.rotation.x = Math.atan2(pinY0 - crossY0, -(pinZ0 - crossZ0))

    rods.push({
      coupling,
      mainRod,
      crosshead,
      coupZ0,
      coupY0,
      crossZ0,
      crossY0,
      pinZ0,
      pinY0,
      restLen,
      crankR,
      phaseOffset: sx > 0 ? PI * 0.5 : 0, // Quartered 90° like real steam locos!
    })
  }

  // Batch static frame/boiler/cab parts for crisp low draw calls on desktop & mobile
  if (trackStatic) batch(staticGrp, 64)

  // ── 6. ANIMATED WHEELS & AXLES ──
  const addWheelSet = (z, r, isDriver) => {
    const wg = buildSpokedWheelGroup(animGrp, r, isDriver, wheelHalfX, mats, ownedGeos, isDriver ? crankR : 0)
    wg.position.set(0, r, z)
    wheels.push({ obj: wg, radius: r })
  }
  addWheelSet(pilotZ, pilotR, false)
  for (const dz of driverZs) addWheelSet(dz, driverR, true)
  addWheelSet(trailingZ, trailingR, false)

  let bellSwing = 0
  let animTime = 0

  function updateGear(travelDist, dt = 0, speedMps = 0, stopped = false, stopTimer = 10) {
    animTime += dt
    for (const w of wheels) {
      w.obj.rotation.x = -travelDist / w.radius
    }
    for (const r of rods) {
      // Exact slider-crank & orbiting pin kinematics (-Z forward -> rotation.x = -theta)
      const ang = -travelDist / driverR + r.phaseOffset
      // Rotating (0, -crankR, 0) by ang around +X: y' = -crankR*cos(ang), z' = -crankR*sin(ang)
      const dyPin = r.crankR * (1 - Math.cos(ang))
      const dzPin = -r.crankR * Math.sin(ang)

      r.coupling.position.y = r.coupY0 + dyPin
      r.coupling.position.z = r.coupZ0 + dzPin

      const pinZ = r.pinZ0 + dzPin
      const pinY = r.pinY0 + dyPin
      const dzCurr = pinY - r.crossY0
      const horiz = Math.sqrt(Math.max(0.01, r.restLen * r.restLen - dzCurr * dzCurr))
      const crossZ = pinZ - horiz // crosshead sits forward (-Z) of center driver
      r.crosshead.position.z = crossZ

      r.mainRod.position.y = (r.crossY0 + pinY) * 0.5
      r.mainRod.position.z = (crossZ + pinZ) * 0.5
      r.mainRod.rotation.x = Math.atan2(pinY - r.crossY0, -(pinZ - crossZ))
    }

    // Swinging brass bell during boarding/departure or gentle speed shimmer
    const ringBell = stopped && (stopTimer > 20.5 || stopTimer < 3.5)
    const targetAmp = ringBell ? 0.44 : Math.min(0.07, speedMps * 0.004)
    bellSwing += (targetAmp - bellSwing) * Math.min(1, dt * 4)
    bellPivot.rotation.z = Math.sin(animTime * 8.2) * bellSwing

    // Subtle pulsing firebox ember glow under steam load
    const steamLoad = Math.min(1, speedMps / 16)
    const flicker = 0.84 + 0.16 * Math.sin(animTime * 9.3) + 0.1 * Math.sin(animTime * 21.7)
    mats.firebox.emissiveIntensity = (1.5 + 1.8 * steamLoad) * flicker
  }

  return {
    staticGrp,
    animGrp,
    wheels,
    rods,
    bellPivot,
    stackEmitter,
    cylEmitters,
    beamCone,
    fireboxMat: mats.firebox,
    headlightMat: mats.headlampLens,
    updateGear,
    dispose() {
      for (const g of ownedGeos) g.dispose?.()
      for (const m of ownedMats) m.dispose?.()
      for (const t of ownedTexs) t.dispose?.()
      ownedGeos.length = 0
      ownedMats.length = 0
      ownedTexs.length = 0
    },
  }
}

/**
 * Builds the Silverton R.R. Co. #100 Flared-Lip Coal Tender onto `parent`.
 * Matches `blender_steam_train.py`'s twin 2-axle bogies, coal bunker, rear ladder & side signs.
 */
export function buildSilvertonTender(parent, opts = {}) {
  const { label = 'SILVERTON R.R. CO.', bodyColor = PAL.cab } = opts
  const ownedGeos = []
  const ownedMats = []
  const ownedTexs = []
  const mats = createSharedMaterials({
    cab: standard(bodyColor, { metalness: 0.22, roughness: 0.44 }),
  })
  ownedMats.push(...Object.values(mats))

  const staticGrp = group(parent)
  const animGrp = group(parent)
  const wheels = []

  const tLen = 8.4
  const tW = 2.68
  const deckY = 0.94
  const tankH = 2.2
  const wheelHalfX = 0.72
  const wR = 0.36

  // Underframe sill + front drawbar + rear coupler
  box(staticGrp, mats.iron, 0, deckY, 0, tW + 0.16, 0.26, tLen + 0.3)
  box(staticGrp, mats.steel, 0, deckY, -(tLen * 0.5 + 0.55), 0.24, 0.12, 1.0)
  box(staticGrp, mats.steel, 0, deckY - 0.04, tLen * 0.5 + 0.28, 0.32, 0.24, 0.34)

  // Flared-lip water/coal tank body panels (no floating slab above lip!)
  box(staticGrp, mats.cab, 0, deckY + tankH * 0.5 + 0.12, 0, tW, tankH, tLen)
  box(staticGrp, mats.brass, 0, deckY + 0.28, 0, tW + 0.04, 0.08, tLen + 0.04)
  box(staticGrp, mats.iron, 0, deckY + tankH + 0.16, 0, tW + 0.24, 0.14, tLen + 0.22)
  // Low bunker rim framing the open front coal pile + rear water filler hatch
  box(staticGrp, mats.roof, 0, deckY + tankH + 0.26, 2.2, tW + 0.04, 0.08, 3.8)
  cyl(staticGrp, mats.iron, 0, deckY + tankH + 0.36, 2.8, 0.42, 0.46, 0.18, 14)

  // Prominent faceted anthracite coal heap rising out of front bunker
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2
    const r = i === 0 ? 0 : 0.42 + (i % 3) * 0.22
    const h = i === 0 ? 0.85 : 0.48 + (i % 2) * 0.22
    const geo = new T.ConeGeometry(i === 0 ? 0.95 : 0.68, h, 7)
    addMesh(
      staticGrp,
      geo,
      mats.coal,
      Math.sin(a) * r,
      deckY + tankH + 0.24 + h * 0.45,
      -1.75 + Math.cos(a) * r * 1.15,
      0,
      a,
      0,
      ownedGeos,
    )
  }

  // Crisp "SILVERTON R.R. CO." painted heritage signs on BOTH tender flanks
  const signTex = makeTenderSignTex(label)
  ownedTexs.push(signTex)
  const signMat = standard(0xffffff, {
    map: signTex,
    emissiveMap: signTex,
    emissive: 0x2f2818,
    transparent: false,
    roughness: 0.42,
    metalness: 0.18,
  })
  ownedMats.push(signMat)
  for (const sx of [-1, 1]) {
    const sg = new T.PlaneGeometry(5.6, 0.96)
    sg.rotateY(sx > 0 ? PI * 0.5 : -PI * 0.5)
    addMesh(staticGrp, sg, signMat, sx * (tW * 0.5 + 0.025), deckY + 1.24, 0, 0, 0, 0, ownedGeos)
  }

  // Rear safety ladder
  const lz = tLen * 0.5 + 0.1
  for (const sx of [-0.24, 0.24]) {
    cyl(staticGrp, mats.steel, sx, deckY + 1.15, lz, 0.02, 0.02, 2.05, 6)
  }
  for (let i = 0; i < 6; i++) {
    cyl(staticGrp, mats.steel, 0, deckY + 0.3 + i * 0.34, lz, 0.016, 0.016, 0.48, 6).rotation.z = PI * 0.5
  }

  // Twin 2-axle bogie sideframes, springs & rotating spoked wheels
  for (const bz of [-2.45, 2.45]) {
    for (const sx of [-1, 1]) {
      box(staticGrp, mats.iron, sx * (wheelHalfX + 0.12), wR + 0.12, bz, 0.09, 0.22, 1.85)
      buildLeafSpring(staticGrp, sx * (wheelHalfX + 0.14), wR + 0.04, bz, 0.58, 3, mats)
    }
    for (const az of [-0.66, 0.66]) {
      const wg = buildSpokedWheelGroup(animGrp, wR, false, wheelHalfX, mats, ownedGeos)
      wg.position.set(0, wR, bz + az)
      wheels.push({ obj: wg, radius: wR })
    }
  }

  batch(staticGrp, 64)

  return {
    wheels,
    updateGear(travelDist) {
      for (const w of wheels) w.obj.rotation.x = -travelDist / w.radius
    },
    dispose() {
      for (const g of ownedGeos) g.dispose?.()
      for (const m of ownedMats) m.dispose?.()
      for (const t of ownedTexs) t.dispose?.()
    },
  }
}

/**
 * Builds a matching vintage clerestory passenger coach onto `parent` for the Mission Train.
 */
export function buildVintageCoach(parent, index = 0) {
  const ownedGeos = []
  const ownedMats = []
  const mats = createSharedMaterials()
  ownedMats.push(...Object.values(mats))
  const bodyMat = index % 2 ? mats.coachRed : mats.coachGreen

  const staticGrp = group(parent)
  const animGrp = group(parent)
  const wheels = []
  const wR = 0.38
  const wheelHalfX = 0.72

  // Underframe chassis + couplers
  box(staticGrp, mats.iron, 0, 0.78, 0, 3.04, 0.32, 9.5)
  // Paneled coach body
  box(staticGrp, bodyMat, 0, 2.08, 0, 2.98, 2.48, 9.2)
  for (const sx of [-1, 1]) {
    for (const y of [1.46, 3.06]) box(staticGrp, mats.brass, sx * 1.51, y, 0, 0.06, 0.1, 9.26)
    for (let k = -3; k <= 3; k++) {
      box(staticGrp, mats.windowGlow, sx * 1.5, 2.38, k * 1.18, 0.05, 0.94, 0.88)
      box(staticGrp, mats.wood, sx * 1.51, 2.38, k * 1.18, 0.06, 0.98, 0.07)
      box(staticGrp, mats.wood, sx * 1.51, 1.89, k * 1.18, 0.09, 0.05, 0.96)
    }
  }
  // End gangway bellows
  for (const sz of [-4.72, 4.72]) {
    box(staticGrp, mats.iron, 0, 2.06, sz, 1.18, 2.2, 0.28)
  }
  // Clerestory roof matching exact Skylance roof-walk height (~3.52m–3.65m)
  box(staticGrp, mats.roof, 0, 3.4, 0, 3.24, 0.22, 9.65)
  box(staticGrp, mats.iron, 0, 3.58, 0, 1.72, 0.16, 8.8)
  for (const sx of [-0.88, 0.88]) {
    box(staticGrp, mats.windowGlow, sx, 3.56, 0, 0.04, 0.1, 7.8)
  }

  // Twin 2-axle bogies with spinning spoked wheels
  for (const bz of [-3.0, 3.0]) {
    for (const sx of [-1, 1]) {
      box(staticGrp, mats.iron, sx * (wheelHalfX + 0.12), wR + 0.12, bz, 0.09, 0.22, 1.85)
    }
    for (const az of [-0.66, 0.66]) {
      const wg = buildSpokedWheelGroup(animGrp, wR, false, wheelHalfX, mats, ownedGeos)
      wg.position.set(0, wR, bz + az)
      wheels.push({ obj: wg, radius: wR })
    }
  }

  batch(staticGrp, 64)

  return {
    wheels,
    updateGear(travelDist) {
      for (const w of wheels) w.obj.rotation.x = -travelDist / w.radius
    },
    dispose() {
      for (const g of ownedGeos) g.dispose?.()
      for (const m of ownedMats) m.dispose?.()
    },
  }
}
