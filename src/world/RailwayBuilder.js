// src/world/RailwayBuilder.js
// Continuous terrain-hugging ballast bed, instanced wooden sleepers, twin steel rails,
// elevated bridge girders & stone/timber support piers over water/valleys,
// and grand track-aligned village railway stations (Firstia, Aetherwind, Tidewatch, Citadel).
import * as T from 'three'
import { box, cyl, group, glow, canvas, standard } from '../core/kit.js'
import { rail } from './layout.js'
import { floorAt, ground } from './terrain.js'
import { VILLAGE_STATIONS } from './VillageArchitect.js'

const BED_EPS = 0.9
const WATER_Y = -0.8

function makeStationSignTexture(title) {
  return canvas(512, 112, (c, W, H) => {
    c.fillStyle = '#142c38'
    c.fillRect(0, 0, W, H)
    c.strokeStyle = '#e8b85a'
    c.lineWidth = 6
    c.strokeRect(6, 6, W - 12, H - 12)
    c.font = 'bold 46px Georgia'
    c.fillStyle = '#fff0c4'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(title, W / 2, H / 2 + 2, W - 36)
  })
}

function closestOnCurve(curve, x, z, steps = 800) {
  let bestD = Infinity
  let bestT = 0
  let bestP = new T.Vector3()
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const p = curve.getPointAt(t)
    const d = Math.hypot(p.x - x, p.z - z)
    if (d < bestD) {
      bestD = d
      bestT = t
      bestP.copy(p)
    }
  }
  const tan = curve.getTangentAt(bestT)
  return { t: bestT, point: bestP, tangent: tan, dist: bestD }
}

export function buildRailwayNetwork(scene, expressCurve = null) {
  const root = group(scene)
  root.name = 'RailwayNetwork'

  // Shared track & bridge geometries/materials (instanced for WebGL2 efficiency; zero PointLights)
  const sleeperGeo = new T.BoxGeometry(2.8, 0.14, 0.34)
  const sleeperMat = new T.MeshStandardMaterial({ color: 0x4b3322, roughness: 0.92 })
  const ballastGeo = new T.BoxGeometry(3.4, 0.28, 2.2)
  const ballastMat = new T.MeshStandardMaterial({ color: 0x5c5b59, roughness: 0.98 })
  const steelMat = new T.MeshStandardMaterial({ color: 0x9aa4b0, metalness: 0.9, roughness: 0.28 })
  const stonePierGeo = new T.BoxGeometry(3.6, 1.0, 1.65)
  const stonePierMat = new T.MeshStandardMaterial({ color: 0x6f6860, roughness: 0.92 })
  const footingGeo = new T.BoxGeometry(4.4, 1.2, 2.35)
  const footingMat = new T.MeshStandardMaterial({ color: 0x4f4b46, roughness: 0.95 })
  const capGeo = new T.BoxGeometry(4.3, 0.42, 2.1)
  const deckGeo = new T.BoxGeometry(4.1, 0.46, 1.0)
  const girderGeo = new T.BoxGeometry(0.32, 0.62, 1.0)
  const darkIronMat = new T.MeshStandardMaterial({ color: 0x3a3e44, metalness: 0.6, roughness: 0.55 })
  const timberPostGeo = new T.BoxGeometry(0.34, 1.0, 0.34)
  const timberMat = new T.MeshStandardMaterial({ color: 0x5b3b24, roughness: 0.88 })
  const railGuardGeo = new T.BoxGeometry(0.14, 0.14, 1.0)
  const railPostGeo = new T.BoxGeometry(0.14, 0.95, 0.14)
  const lampEmissive = glow(0xffd780, 2.4)

  const dummy = new T.Object3D()

  const stonePierMats = []
  const footingMats = []
  const capMats = []
  const deckMats = []
  const girderMats = []
  const trestlePostMats = []
  const trestleCapMats = []
  const guardRailMats = []
  const guardPostMats = []

  function pushMat(arr, px, py, pz, ry = 0, sx = 1, sy = 1, sz = 1) {
    dummy.position.set(px, py, pz)
    dummy.rotation.set(0, ry, 0)
    dummy.scale.set(sx, sy, sz)
    dummy.updateMatrix()
    arr.push(dummy.matrix.clone())
  }

  function layTrack(curve, count = 220, railColor = null) {
    const samples = curve.getSpacedPoints(count)
    const sleepers = new T.InstancedMesh(sleeperGeo, sleeperMat, samples.length)
    const ballast = new T.InstancedMesh(ballastGeo, ballastMat, samples.length)
    sleepers.receiveShadow = ballast.receiveShadow = true
    const leftPts = []
    const rightPts = []

    const elevated = new Array(samples.length)
    const info = new Array(samples.length)

    for (let i = 0; i < samples.length; i++) {
      const p = samples[i]
      const next = samples[Math.min(samples.length - 1, i + 1)]
      const prev = samples[Math.max(0, i - 1)]
      const yaw = Math.atan2(next.x - prev.x, next.z - prev.z)
      const fY = floorAt(p.x, p.z)
      const gY = ground(p.x, p.z)
      // Compare against true riverbed/seabed (ground) because floorAt flattens Bridge Inlet to 0
      const bedY = Math.min(fY, gY)
      const ty = Math.max(p.y, fY + 0.24)
      const gap = ty - bedY
      elevated[i] = gap > BED_EPS || gY < -0.45
      info[i] = { p, yaw, fY, gY, bedY, ty, gap }

      dummy.position.set(p.x, ty - 0.08, p.z)
      dummy.rotation.set(0, yaw, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      ballast.setMatrixAt(i, dummy.matrix)

      dummy.position.set(p.x, ty + 0.08, p.z)
      dummy.updateMatrix()
      sleepers.setMatrixAt(i, dummy.matrix)

      const nx = Math.cos(yaw) * 0.72
      const nz = -Math.sin(yaw) * 0.72
      leftPts.push(new T.Vector3(p.x + nx, ty + 0.2, p.z + nz))
      rightPts.push(new T.Vector3(p.x - nx, ty + 0.2, p.z - nz))
    }

    ballast.instanceMatrix.needsUpdate = true
    sleepers.instanceMatrix.needsUpdate = true
    ballast.computeBoundingSphere()
    sleepers.computeBoundingSphere()
    root.add(ballast, sleepers)

    // Add continuous bridge decks, girders, guardrails & grounded support piers on elevated/water spans
    let spanIdx = 0
    for (let i = 0; i < samples.length; i++) {
      if (!elevated[i]) {
        spanIdx = 0
        continue
      }
      const { p, yaw, gY, bedY, ty, gap } = info[i]
      const prev = samples[Math.max(0, i - 1)]
      const next = samples[Math.min(samples.length - 1, i + 1)]
      const segLen =
        i === 0
          ? prev.distanceTo(next)
          : i === samples.length - 1
            ? prev.distanceTo(p)
            : (prev.distanceTo(p) + p.distanceTo(next)) * 0.5
      const spanLen = segLen + 0.45
      const nx = Math.cos(yaw)
      const nz = -Math.sin(yaw)
      const overWater = gY < WATER_Y
      const useStonePier = overWater || gap > 2.4

      // Continuous bridge deck beneath ballast
      pushMat(deckMats, p.x, ty - 0.39, p.z, yaw, 1, 1, spanLen)
      // Twin longitudinal steel girders under rails
      for (const s of [-1.62, 1.62]) {
        pushMat(girderMats, p.x + nx * s, ty - 0.58, p.z + nz * s, yaw, 1, 1, spanLen)
      }

      // Safety guardrails over water or tall spans
      if (overWater || gap > 1.8) {
        for (const s of [-1.96, 1.96]) {
          pushMat(guardRailMats, p.x + nx * s, ty + 0.72, p.z + nz * s, yaw, 1, 1, spanLen)
          if (spanIdx % 1 === 0) {
            pushMat(guardPostMats, p.x + nx * s, ty + 0.25, p.z + nz * s, yaw)
          }
        }
      }

      // Support piers roughly every ~10m (every 2 samples) plus span start/end
      const isSpanStart = i === 0 || !elevated[i - 1]
      const isSpanEnd = i === samples.length - 1 || !elevated[i + 1]
      if (isSpanStart || isSpanEnd || spanIdx % 2 === 0) {
        const topY = ty - 0.55
        const botY = bedY - 1.5
        const h = Math.max(1.2, topY - botY)
        const midY = (topY + botY) * 0.5

        if (useStonePier) {
          pushMat(stonePierMats, p.x, midY, p.z, yaw, 1, h, 1)
          pushMat(capMats, p.x, topY - 0.08, p.z, yaw)
          pushMat(footingMats, p.x, Math.max(botY + 0.6, bedY - 0.15), p.z, yaw)
        } else {
          // Dry-land timber trestle bent (twin grounded wood posts + horizontal cap beam)
          for (const s of [-1.35, 1.35]) {
            pushMat(trestlePostMats, p.x + nx * s, midY, p.z + nz * s, yaw, 1, h, 1)
          }
          pushMat(trestleCapMats, p.x, topY - 0.12, p.z, yaw, 0.9, 0.85, 0.35)
        }
      }
      spanIdx++
    }

    const mat = railColor
      ? new T.MeshStandardMaterial({ color: railColor, metalness: 0.85, roughness: 0.3 })
      : steelMat
    for (const pts of [leftPts, rightPts]) {
      const railCurve = new T.CatmullRomCurve3(pts)
      const tube = new T.Mesh(new T.TubeGeometry(railCurve, Math.min(220, count), 0.065, 6, false), mat)
      tube.receiveShadow = true
      root.add(tube)
    }
  }

  layTrack(rail, 220)
  if (expressCurve) layTrack(expressCurve, 180, 0xc7a35e)

  function flushInstanced(geo, mat, matrices, castShadow = true) {
    if (!matrices.length) return
    const mesh = new T.InstancedMesh(geo, mat, matrices.length)
    mesh.castShadow = castShadow
    mesh.receiveShadow = true
    for (let i = 0; i < matrices.length; i++) mesh.setMatrixAt(i, matrices[i])
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
    root.add(mesh)
  }

  flushInstanced(deckGeo, stonePierMat, deckMats, true)
  flushInstanced(girderGeo, darkIronMat, girderMats, false)
  flushInstanced(stonePierGeo, stonePierMat, stonePierMats, true)
  flushInstanced(capGeo, footingMat, capMats, false)
  flushInstanced(footingGeo, footingMat, footingMats, false)
  flushInstanced(timberPostGeo, timberMat, trestlePostMats, true)
  flushInstanced(capGeo, timberMat, trestleCapMats, false)
  flushInstanced(railGuardGeo, darkIronMat, guardRailMats, false)
  flushInstanced(railPostGeo, darkIronMat, guardPostMats, false)

  // 2. Grand Raised Boarding Stations at Firstia, Aetherwind, Tidewatch & Citadel
  const stationDefs = [
    {
      ...VILLAGE_STATIONS[0], // Firstia Grand Town (-12, 132)
      label: 'FIRSTIA STATION',
      curve: expressCurve || rail,
      side: 1, // south of track, clear of South Gate houses at z=120
      length: 16.0,
      shiftZ: 0,
    },
    {
      ...VILLAGE_STATIONS[1], // Aetherwind Timber Mill (-72, -135)
      label: 'AETHERWIND MILL',
      curve: expressCurve || rail,
      side: 1, // west/outer side, shifted SE to clear aw_cab1 & waterwheel
      length: 11.8,
      shiftZ: 0.9,
    },
    {
      ...VILLAGE_STATIONS[2], // Tidewatch Harbor (68, -85)
      label: 'TIDEWATCH HARBOR',
      curve: expressCurve || rail,
      side: 1, // east/harbor side connecting toward the pier, well clear of villas
      length: 14.0,
      shiftZ: 0,
    },
    {
      id: 'citadel',
      name: 'Rabituza Citadel Station',
      label: 'CITADEL STATION',
      x: 7.5,
      z: -352,
      curve: rail,
      side: -1, // east side of main rail, clear of outpost west platform at x=-1
      length: 16.0,
      shiftZ: 0,
    },
  ]

  for (const st of stationDefs) {
    const hit = closestOnCurve(st.curve, st.x, st.z)
    const baseYaw = Math.atan2(hit.tangent.x, hit.tangent.z)
    const nx = Math.cos(baseYaw)
    const nz = -Math.sin(baseYaw)
    const tx = Math.sin(baseYaw)
    const tz = Math.cos(baseYaw)

    // Offset laterally 4.25m from track centerline so platform edge (-2.6) sits cleanly beside 2.9m coach
    const cx = hit.point.x + nx * 4.25 * st.side + tx * (st.shiftZ || 0)
    const cz = hit.point.z + nz * 4.25 * st.side + tz * (st.shiftZ || 0)
    // Keep local -X always pointing straight toward the track
    const ry = st.side === 1 ? baseYaw : baseYaw + Math.PI
    const rCos = Math.cos(ry)
    const rSin = Math.sin(ry)
    const toWorld = (lx, lz) => [cx + lx * rCos + lz * rSin, cz - lx * rSin + lz * rCos]

    const trackY = Math.max(hit.point.y, floorAt(hit.point.x, hit.point.z) + 0.24)
    const deckY = trackY + 0.85
    const L = st.length
    const halfL = L * 0.5
    const W = 5.2

    // Sample terrain under platform corners & ramp ends to build a fully grounded foundation
    let minBedY = floorAt(cx, cz)
    for (const lx of [-W * 0.48, W * 0.48]) {
      for (const lz of [-halfL, 0, halfL]) {
        const [wx, wz] = toWorld(lx, lz)
        minBedY = Math.min(minBedY, ground(wx, wz), floorAt(wx, wz))
      }
    }

    const g = group(root, cx, deckY, cz)
    g.rotation.y = ry

    // Deep grounded stone foundation skirt (from deck underside down into bedrock)
    const skirtH = Math.max(1.2, deckY - (minBedY - 1.2))
    box(g, 0x56514b, 0, -skirtH * 0.5 - 0.12, 0, W - 0.12, skirtH, L - 0.12)
    // Stone boarding platform deck slab + crisp coping rim
    box(g, 0x736c63, 0, -0.14, 0, W, 0.28, L)
    box(g, 0x4d4842, -W * 0.5 + 0.08, -0.02, 0, 0.2, 0.08, L + 0.08)
    // Yellow tactile safety stripe edge facing track (flush on top, zero overlap with rails)
    box(g, 0xffcf40, -W * 0.5 + 0.34, 0.02, 0, 0.26, 0.04, L - 0.25)

    // Terrain-matched sloped access ramps at both ends
    for (const endSign of [-1, 1]) {
      const rampRun = 3.6
      const [ewx, ewz] = toWorld(0, endSign * (halfL + rampRun))
      const endY = floorAt(ewx, ewz)
      const drop = Math.max(0.18, deckY - endY)
      const rampLen = Math.hypot(rampRun, drop)
      const pitch = Math.atan2(drop, rampRun) * endSign
      const ramp = box(g, 0x625d56, 0, -drop * 0.5 - 0.1, endSign * (halfL + rampRun * 0.5), W - 0.7, 0.26, rampLen + 0.2)
      ramp.rotation.x = pitch
      // Low foundation wedge beneath ramp so ramp underside never floats
      box(g, 0x4e4944, 0, -drop * 0.8 - 0.3, endSign * (halfL + rampRun * 0.35), W - 0.9, Math.max(0.6, drop), rampRun * 0.75)
    }

    // Crisp gabled canopy roof + cross trusses + fascia trim
    const roofLen = Math.max(9.0, L - 1.6)
    const canopyY = 3.55
    for (const s of [-1, 1]) {
      const slope = box(g, 0x314556, 0.18 + s * 1.48, canopyY + 0.42, 0, 3.25, 0.16, roofLen + 0.6)
      slope.rotation.z = -s * 0.26
    }
    box(g, 0x24323f, 0.18, canopyY + 0.85, 0, 0.32, 0.22, roofLen + 0.75) // ridge beam
    box(g, 0x4a392a, -2.5, canopyY + 0.05, 0, 0.14, 0.24, roofLen + 0.5) // track fascia
    box(g, 0x4a392a, 2.86, canopyY + 0.05, 0, 0.14, 0.24, roofLen + 0.5) // rear fascia

    // Symmetrical pillars arranged in clear bays (no overlap with ticket booth or benches!)
    const pillarZ = L >= 14 ? [-roofLen * 0.42, -2.15, 2.15, roofLen * 0.42] : [-roofLen * 0.4, 2.25, -2.25, roofLen * 0.4]
    const uniqueZ = [...new Set(pillarZ.map((v) => Math.round(v * 100) / 100))].sort((a, b) => a - b)
    for (const pz of uniqueZ) {
      for (const px of [-1.75, 2.15]) {
        box(g, 0x3b3835, px, 0.14, pz, 0.34, 0.28, 0.34) // cast-iron base plinth
        cyl(g, 0x4b3b2c, px, canopyY * 0.5 + 0.12, pz, 0.12, 0.15, canopyY - 0.12, 8)
      }
      // Cross truss tie-beam connecting front & back pillars
      box(g, 0x3e3229, 0.2, canopyY - 0.04, pz, 4.15, 0.16, 0.18)
    }

    // Ticket booth centered safely between z = -2.15 and +2.15 bays
    box(g, 0x7c4a2d, 1.38, 1.02, 0, 1.72, 2.04, 2.95)
    box(g, 0x4a3324, 1.38, 2.08, 0, 1.98, 0.16, 3.22) // booth cornice
    box(g, glow(0xffd27a, 2.1), 0.5, 1.32, 0, 0.08, 0.82, 1.38) // warm emissive ticket window
    box(g, 0xc7923a, 0.42, 0.88, 0, 0.24, 0.08, 1.56) // brass ticket counter sill

    // Wooden waiting benches (flush on deck, clear of pillars and booth)
    const benchOffset = L >= 14 ? 4.3 : 3.4
    for (const bz of [-benchOffset, benchOffset]) {
      box(g, 0x5c3728, 0.85, 0.44, bz, 0.72, 0.12, 2.1) // seat slat
      box(g, 0x4b2c20, 1.15, 0.78, bz, 0.12, 0.52, 2.1) // backrest
      for (const lz of [-0.82, 0.82]) box(g, 0x34383d, 0.85, 0.22, bz + lz, 0.62, 0.44, 0.12)
    }

    // Crisp readable canvas-textured station signboard on track-facing fascia
    const signTex = makeStationSignTexture(st.label)
    const signMat = standard(0xffffff, { map: signTex, emissiveMap: signTex, emissive: 0x554830 })
    const signMesh = box(g, signMat, -2.56, canopyY - 0.36, 0, 0.1, 0.72, 3.6)
    signMesh.rotation.y = 0

    // Warm emissive platform end-lanterns (ZERO dynamic PointLights!)
    for (const lz of [-halfL + 0.65, halfL - 0.65]) {
      cyl(g, 0x35383d, -1.9, 1.15, lz, 0.06, 0.08, 2.3, 6)
      box(g, 0x26292e, -1.9, 2.42, lz, 0.34, 0.08, 0.34)
      box(g, lampEmissive, -1.9, 2.24, lz, 0.24, 0.3, 0.24)
      box(g, 0x26292e, -1.9, 2.06, lz, 0.28, 0.06, 0.28)
    }
  }

  return root
}
