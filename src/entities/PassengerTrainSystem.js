import * as T from 'three'
import { box, cyl, ring, group, glow, canvas, standard, PI, V } from '../core/kit.js'
import { VILLAGE_STATIONS } from '../world/VillageArchitect.js'
import { floorAt } from '../world/terrain.js'

const STOP_DURATION = 25.0
const WATER_LEVEL = -1.65

function makeDestBoardTex(title, subtitle = 'FRONTIER LINE') {
  return canvas(384, 72, (c, W, H) => {
    c.fillStyle = '#122933'
    c.fillRect(0, 0, W, H)
    c.strokeStyle = '#dfb25c'
    c.lineWidth = 4
    c.strokeRect(4, 4, W - 8, H - 8)
    c.fillStyle = '#c89b42'
    c.font = 'bold 14px Georgia'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(subtitle, W / 2, 20, W - 24)
    c.fillStyle = '#fff2cb'
    c.font = 'bold 26px Georgia'
    c.fillText(title, W / 2, 46, W - 24)
  })
}

function makeHeadlightBeamTex() {
  return canvas(128, 256, (c, W, H) => {
    c.clearRect(0, 0, W, H)
    const g = c.createLinearGradient(0, 0, 0, H)
    g.addColorStop(0.0, 'rgba(255, 240, 185, 0.48)')
    g.addColorStop(0.35, 'rgba(255, 224, 150, 0.22)')
    g.addColorStop(0.8, 'rgba(255, 210, 120, 0.05)')
    g.addColorStop(1.0, 'rgba(255, 200, 110, 0.0)')
    c.fillStyle = g
    c.fillRect(0, 0, W, H)
  })
}

function makeSmokeTex() {
  return canvas(64, 64, (c, W, H) => {
    const g = c.createRadialGradient(W / 2, H / 2, 3, W / 2, H / 2, W / 2 - 1)
    g.addColorStop(0.0, 'rgba(255, 252, 245, 0.88)')
    g.addColorStop(0.42, 'rgba(226, 226, 232, 0.52)')
    g.addColorStop(0.76, 'rgba(180, 184, 192, 0.16)')
    g.addColorStop(1.0, 'rgba(160, 165, 174, 0.0)')
    c.fillStyle = g
    c.fillRect(0, 0, W, H)
  })
}

/**
 * Second active Passenger Express Train ("The Frontier Line") running continuously
 * on a dedicated closed-loop Catmull-Rom circuit through all 3 village stations:
 *   Firstia Grand Town -> Aetherwind Timber Mill -> Tidewatch Harbor -> Firstia
 * Features 25s boarding stops with brass station bell, timetable countdown,
 * walk-in passenger coaches, interactive [F] Sit/Stand seats, animated valve gear,
 * emissive headlight beam cone (zero PointLight), pulsing firebox, swinging brass bell,
 * destination boards, and world-space steam/smoke puffs.
 */
export class PassengerTrainSystem {
  constructor(scene) {
    this.scene = scene
    // Dedicated loop routing cleanly around Firstia Town & Plaza (no building overlaps)
    const basePts = [
      V(-12, 0.6, 132),
      V(-56, 0.6, 128),
      V(-102, 0.6, 20),
      V(-72, 1.2, -135),
      V(-12, 1.8, -155),
      V(68, 0.8, -85),
      V(74, 0.8, 42),
      V(48, 0.6, 128),
    ]
    const baseCurve = new T.CatmullRomCurve3(basePts, true, 'catmullrom', 0.35)

    // Resample preserving the exact XZ route while elevating smoothly over every hill & lake/river
    const N = 120
    const elevatedPts = []
    for (let i = 0; i < N; i++) {
      const p = baseCurve.getPointAt(i / N)
      p.y = Math.max(floorAt(p.x, p.z) + 0.45, WATER_LEVEL + 2.37, 0.72)
      elevatedPts.push(p)
    }
    for (let pass = 0; pass < 3; pass++) {
      const nextY = elevatedPts.map((p, i) => {
        const prev = elevatedPts[(i - 1 + N) % N].y
        const next = elevatedPts[(i + 1) % N].y
        return Math.max((prev + p.y * 2 + next) * 0.25, floorAt(p.x, p.z) + 0.45, 0.72)
      })
      elevatedPts.forEach((p, i) => (p.y = nextY[i]))
    }
    this.curve = new T.CatmullRomCurve3(elevatedPts, true, 'catmullrom', 0.35)
    this.length = this.curve.getLength()

    // Compute exact station parameters along the closed spline directly from VILLAGE_STATIONS
    this.stops = VILLAGE_STATIONS.map((st) => ({
      t: this._findClosestT(st.x, st.z),
      name: st.name,
    }))
    this.t = this.stops[0]?.t ?? 0.0
    this.speed = 0
    this.maxSpeed = 18.0 / this.length
    this.stopTimer = STOP_DURATION
    this.stopIdx = 0
    this.stopped = true
    this.seated = false
    this.activeSeatIdx = 0
    this.seatWorldPos = new T.Vector3()
    this.bellRung = false

    // Animation & VFX state
    this.cars = []
    this.seatAnchors = []
    this._ownedMaterials = []
    this._ownedGeometries = []
    this._ownedTextures = []
    this._wheelGroups = [] // { obj, radius }
    this._sideRods = [] // { rod, side, baseY, baseZ, radius, phaseOffset }
    this._pistons = [] // { obj, side, baseZ, stroke, phaseOffset }
    this._destBoardMats = []
    this._destTextures = []
    this._lastDestIdx = -1
    this._fireboxMat = null
    this._headlightMat = null
    this._bellPivot = null
    this._stackEmitter = new T.Object3D()
    this._cylEmitters = [new T.Object3D(), new T.Object3D()]
    this._animTime = 0
    this._wheelPhase = 0
    this._bellSwing = 0
    this._smokeAccum = 0
    this._cylSteamAccum = 0
    this._tmpWorld = new T.Vector3()

    // World-space smoke/steam puff pool (zero PointLights, minimal draw calls)
    this.smokeGroup = group(this.scene)
    this.smokeGroup.name = 'FrontierExpressSteam'
    this._smokeTex = makeSmokeTex()
    this._ownedTextures.push(this._smokeTex)
    this._smokePool = []
    for (let i = 0; i < 18; i++) {
      const mat = new T.SpriteMaterial({
        map: this._smokeTex,
        color: 0xf4eee6,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
      this._ownedMaterials.push(mat)
      const sp = new T.Sprite(mat)
      sp.visible = false
      this.smokeGroup.add(sp)
      this._smokePool.push({
        sp,
        mat,
        active: false,
        age: 0,
        life: 1.6,
        vx: 0,
        vy: 1.8,
        vz: 0,
        s0: 0.4,
        s1: 2.2,
        op: 0.5,
      })
    }

    this._buildTrain()
    this._placeCars()
    this._syncDestBoards()
  }

  _findClosestT(x, z) {
    const samples = 1000
    let bestT = 0
    let bestD2 = Infinity
    for (let i = 0; i < samples; i++) {
      const u = i / samples
      const p = this.curve.getPointAt(u)
      const dx = p.x - x
      const dz = p.z - z
      const d2 = dx * dx + dz * dz
      if (d2 < bestD2) {
        bestD2 = d2
        bestT = u
      }
    }
    // Local refinement around the coarse match (< 0.05m station error)
    let step = 1 / samples
    for (let iter = 0; iter < 6; iter++) {
      step *= 0.5
      for (const dir of [-1, 1]) {
        const u = (bestT + dir * step + 1) % 1
        const p = this.curve.getPointAt(u)
        const dx = p.x - x
        const dz = p.z - z
        const d2 = dx * dx + dz * dz
        if (d2 < bestD2) {
          bestD2 = d2
          bestT = u
        }
      }
    }
    return bestT
  }

  _ownedGlow(color, intensity) {
    const mat = glow(color, intensity)
    this._ownedMaterials.push(mat)
    return mat
  }

  _trackGeo(geo) {
    this._ownedGeometries.push(geo)
    return geo
  }

  _trackTex(tex) {
    this._ownedTextures.push(tex)
    return tex
  }

  _buildWheelPair(car, wz, radius, isDriver = false) {
    const wg = group(car, 0, radius, wz)
    cyl(wg, 0x353b45, 0, 0, 0, 0.095, 0.095, 1.66, 8).rotation.z = PI * 0.5
    for (const sx of [-0.74, 0.74]) {
      // Main flanged rim + steel tire edge
      cyl(wg, 0x1a1c22, sx, 0, 0, radius, radius, 0.17, 14).rotation.z = PI * 0.5
      cyl(wg, 0x8f98a6, sx + Math.sign(sx) * 0.08, 0, 0, radius * 0.9, radius * 0.9, 0.03, 12).rotation.z = PI * 0.5
      // Hub cap + spokes so wheel rotation reads clearly
      cyl(wg, isDriver ? 0xc7a35e : 0x454b54, sx + Math.sign(sx) * 0.1, 0, 0, 0.11, 0.11, 0.05, 8).rotation.z = PI * 0.5
      for (let s = 0; s < (isDriver ? 4 : 2); s++) {
        const spoke = box(
          wg,
          isDriver ? 0x993426 : 0x363b42,
          sx + Math.sign(sx) * 0.095,
          0,
          0,
          0.035,
          radius * 1.62,
          isDriver ? 0.07 : 0.06,
        )
        spoke.rotation.x = (s * PI) / (isDriver ? 4 : 2)
      }
      if (isDriver) {
        // Brass eccentric crankpin boss
        cyl(wg, 0xd8b262, sx + Math.sign(sx) * 0.12, 0, radius * 0.54, 0.055, 0.055, 0.07, 8).rotation.z = PI * 0.5
      }
    }
    this._wheelGroups.push({ obj: wg, radius })
    return wg
  }

  _buildTrain() {
    // Pre-build cached destination board textures for all stops (zero per-frame canvas redraws)
    this._destTextures = this.stops.map((st) => {
      const shortName = st.name.replace(/ Grand Town| Timber Mill| Harbor/i, '').toUpperCase()
      return this._trackTex(makeDestBoardTex(`→ ${shortName}`, 'FRONTIER EXPRESS'))
    })
    const headboardTex = this._trackTex(makeDestBoardTex('FRONTIER LINE', 'EXPRESS № 4'))
    const headboardMat = standard(0xffffff, {
      map: headboardTex,
      emissiveMap: headboardTex,
      emissive: 0x3d321f,
      roughness: 0.45,
    })
    this._ownedMaterials.push(headboardMat)

    // Translucent additive headlight cone material (ZERO PointLight!)
    const beamTex = this._trackTex(makeHeadlightBeamTex())
    const beamGeo = this._trackGeo(new T.ConeGeometry(2.8, 17.5, 16, 1, true))
    beamGeo.translate(0, -8.75, 0) // Apex at origin (lens), base extends downward along -Y
    const beamMat = new T.MeshBasicMaterial({
      map: beamTex,
      color: 0xffe49c,
      transparent: true,
      opacity: 0.36,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide,
    })
    this._ownedMaterials.push(beamMat)

    // Warm translucent coach window glazing (glows warmly outside while staying open & airy inside)
    const winGlassMat = new T.MeshStandardMaterial({
      color: 0xffdf99,
      emissive: 0xffb852,
      emissiveIntensity: 0.85,
      transparent: true,
      opacity: 0.24,
      roughness: 0.15,
      metalness: 0.1,
      side: T.DoubleSide,
      depthWrite: false,
    })
    this._ownedMaterials.push(winGlassMat)

    const tailGlowMat = this._ownedGlow(0xff3824, 2.8)
    const lanternGlassMat = this._ownedGlow(0xffda86, 2.4)
    this._headlightMat = this._ownedGlow(0xfff1be, 3.8)
    this._fireboxMat = this._ownedGlow(0xff5218, 2.8)

    for (let i = 0; i < 3; i++) {
      const car = group(this.scene)
      const isEngine = i === 0

      // Underframe chassis resting cleanly above wheel tops
      box(car, 0x22252b, 0, 0.86, 0, 2.9, 0.18, 9.24)
      // Red/brass end buffer beams + iron buffers
      for (const bz of [-4.62, 4.62]) {
        box(car, 0x7c2520, 0, 0.78, bz, 2.84, 0.22, 0.12)
        for (const sx of [-0.92, 0.92]) {
          cyl(car, 0x2c3037, sx, 0.78, bz + Math.sign(bz) * 0.14, 0.08, 0.1, 0.22, 8).rotation.x = PI * 0.5
          cyl(car, 0x9aa4b0, sx, 0.78, bz + Math.sign(bz) * 0.26, 0.16, 0.16, 0.05, 10).rotation.x = PI * 0.5
        }
      }
      // Coupling bar linking adjacent cars
      if (i > 0) box(car, 0x1a1c22, 0, 0.78, -4.85, 0.24, 0.16, 0.65)
      if (i < 2) box(car, 0x1a1c22, 0, 0.78, 4.85, 0.24, 0.16, 0.65)

      if (isEngine) {
        // Boiler barrel + dark smokebox front + brass bands
        cyl(car, 0x164a5b, 0, 2.02, -0.8, 1.02, 1.02, 4.8, 16).rotation.x = PI * 0.5
        cyl(car, 0x22272f, 0, 2.02, -3.72, 1.04, 1.04, 1.15, 16).rotation.x = PI * 0.5
        cyl(car, 0x1c2026, 0, 2.02, -4.34, 0.84, 0.94, 0.18, 16).rotation.x = PI * 0.5
        for (const bz of [-3.12, -1.75, -0.4, 0.95]) {
          ring(car, 0xd4aa58, 0, 2.02, bz, 1.03, 0.045, 18)
        }
        // Boiler side brass handrails
        for (const sx of [-1.06, 1.06]) {
          cyl(car, 0xd4aa58, sx, 2.26, -1.45, 0.025, 0.025, 5.2, 6).rotation.x = PI * 0.5
        }
        // Flared smokestack with brass rim + emitter anchor
        cyl(car, 0x1f2228, 0, 3.32, -3.55, 0.3, 0.25, 1.12, 12)
        cyl(car, 0x262a31, 0, 3.88, -3.55, 0.42, 0.3, 0.28, 12)
        ring(car, 0xd4aa58, 0, 3.99, -3.55, 0.4, 0.035, 14).rotation.x = PI * 0.5
        this._stackEmitter.position.set(0, 4.15, -3.55)
        car.add(this._stackEmitter)

        // Brass steam dome & teal sand dome
        cyl(car, 0xcba14f, 0, 3.12, -0.55, 0.32, 0.44, 0.56, 12)
        cyl(car, 0xcba14f, 0, 3.4, -0.55, 0.18, 0.32, 0.16, 12)
        cyl(car, 0x185265, 0, 3.06, -1.65, 0.36, 0.42, 0.46, 12)

        // Swinging Brass Bell mounted inside arched yoke frame
        const bellFrame = group(car, 0, 3.06, -2.55)
        for (const sx of [-0.26, 0.26]) {
          box(bellFrame, 0x23272e, sx, 0.22, 0, 0.05, 0.48, 0.06)
        }
        box(bellFrame, 0x23272e, 0, 0.46, 0, 0.58, 0.05, 0.07)
        this._bellPivot = group(bellFrame, 0, 0.42, 0)
        cyl(this._bellPivot, 0xe2b95b, 0, -0.18, 0, 0.09, 0.2, 0.28, 12)
        ring(this._bellPivot, 0xf2cd74, 0, -0.32, 0, 0.19, 0.025, 12).rotation.x = PI * 0.5
        cyl(this._bellPivot, 0x4b3b24, 0, -0.34, 0, 0.04, 0.04, 0.08, 6)

        // Locomotive brass headlamp + emissive lens + translucent beam cone (ZERO PointLight!)
        cyl(car, 0x242830, 0, 2.75, -4.38, 0.34, 0.38, 0.46, 12).rotation.x = PI * 0.5
        ring(car, 0xd8b15d, 0, 2.75, -4.6, 0.34, 0.04, 14)
        cyl(car, this._headlightMat, 0, 2.75, -4.58, 0.28, 0.28, 0.08, 12).rotation.x = PI * 0.5
        const beamCone = new T.Mesh(beamGeo, beamMat)
        beamCone.position.set(0, 2.72, -4.62)
        beamCone.rotation.x = -PI * 0.5 + 0.07 // tilted subtly downward onto track ahead
        car.add(beamCone)

        // Front destination / express headboard
        box(car, 0x1c2026, 0, 1.48, -4.48, 1.68, 0.42, 0.08)
        const hb = box(car, headboardMat, 0, 1.48, -4.53, 1.56, 0.34, 0.04)
        hb.castShadow = false

        // Engine Cab + curved roof overhang + glowing warm side windows + steam whistle
        box(car, 0x164a5b, 0, 2.08, 2.72, 2.86, 2.26, 3.36)
        box(car, 0xc7923a, 0, 1.32, 2.72, 2.92, 0.14, 3.42) // brass waist stripe
        box(car, 0x2d353e, 0, 3.32, 2.82, 3.16, 0.18, 3.92) // curved roof visor
        cyl(car, 0xd8b15d, 0.35, 3.55, 1.85, 0.05, 0.05, 0.36, 8) // brass steam whistle
        for (const sx of [-1.45, 1.45]) {
          box(car, lanternGlassMat, sx, 2.42, 2.45, 0.05, 0.72, 1.25)
          box(car, 0x3b2a1e, sx, 2.42, 2.45, 0.06, 0.74, 0.07) // window mullion
        }
        // Pulsing firebox ember glow visible on throatplate/ashpan inside & beneath cab
        box(car, 0x1b1e23, 0, 1.38, 1.28, 1.2, 0.72, 0.62)
        box(car, this._fireboxMat, 0, 1.32, 1.56, 0.88, 0.44, 0.16)
        box(car, this._fireboxMat, 0, 0.94, 1.15, 1.35, 0.12, 0.85) // under-grate amber glow reflection

        // Slanted Cowcatcher pilot fender
        box(car, 0x2d323b, 0, 0.54, -4.78, 2.15, 0.22, 0.38)
        for (let k = -4; k <= 4; k++) {
          const slat = box(car, 0x3b414c, k * 0.22, 0.5, -4.92 + Math.abs(k) * 0.04, 0.06, 0.58, 0.08)
          slat.rotation.x = 0.56
        }

        // Front brass steam cylinders & reciprocating pistons + emitter anchors
        for (const [ci, sx] of [[-1, -1.16], [1, 1.16]].entries()) {
          cyl(car, 0x252a33, sx, 0.52, -3.35, 0.34, 0.34, 1.12, 12).rotation.x = PI * 0.5
          cyl(car, 0xc7a35e, sx, 0.52, -3.9, 0.36, 0.36, 0.1, 12).rotation.x = PI * 0.5
          cyl(car, 0xc7a35e, sx, 0.52, -2.8, 0.36, 0.36, 0.1, 12).rotation.x = PI * 0.5
          this._cylEmitters[ci].position.set(sx + Math.sign(sx) * 0.25, 0.42, -3.35)
          car.add(this._cylEmitters[ci])

          const pRod = box(car, 0xc5cdd8, sx, 0.52, -2.25, 0.065, 0.085, 1.25)
          this._pistons.push({ obj: pRod, side: sx, baseZ: -2.25, stroke: 0.22, phaseOffset: sx > 0 ? PI * 0.5 : 0 })

          // Animated steel connecting side-rod linking front & rear driving wheels
          const sRod = box(car, 0xd4dde8, Math.sign(sx) * 0.9, 0.44, -0.35, 0.055, 0.12, 3.35)
          this._sideRods.push({
            obj: sRod,
            side: sx,
            baseY: 0.44,
            baseZ: -0.35,
            radius: 0.21,
            phaseOffset: sx > 0 ? PI * 0.5 : 0,
          })
        }

        // Locomotive wheels: front pony axle (r=0.30) + 2 big driving axles (r=0.44)
        this._buildWheelPair(car, -3.65, 0.3, false)
        this._buildWheelPair(car, -1.9, 0.44, true)
        this._buildWheelPair(car, 1.2, 0.44, true)
        this._buildWheelPair(car, 3.35, 0.36, false)
      } else {
        // Hollow walk-in passenger coach: wooden floor deck, side waist panels, open central boarding doors
        box(car, 0x4b3524, 0, 0.94, 0, 2.86, 0.08, 8.8) // wooden floorboard deck (top y=0.98)
        for (const sx of [-1, 1]) {
          // Fore & aft side waist walls leaving central boarding doorway (z=-1.0..+1.0) open
          for (const sz of [-2.7, 2.7]) {
            box(car, 0x8f3728, sx * 1.38, 1.34, sz, 0.12, 0.72, 3.4)
            box(car, 0xc7a35e, sx * 1.4, 1.72, sz, 0.16, 0.07, 3.45) // brass window sill trim
            // Crisp translucent warm glowing panoramic window glazing + mullions
            const glass = box(car, winGlassMat, sx * 1.37, 2.34, sz, 0.03, 1.18, 3.12)
            glass.castShadow = glass.receiveShadow = false
            // Brass mullion dividers
            for (const mz of [-0.95, 0, 0.95]) {
              box(car, 0x5c3728, sx * 1.37, 2.34, sz + mz, 0.08, 1.2, 0.08)
            }
            // Glowing upper amber transom strip
            box(car, lanternGlassMat, sx * 1.38, 2.88, sz, 0.05, 0.12, 3.05)
          }
          // Upper side roof rail beams & brass trim molding
          box(car, 0x265666, sx * 1.36, 3.04, 0, 0.16, 0.18, 8.9)
          box(car, 0xc7a35e, sx * 1.42, 3.08, 0, 0.06, 0.06, 8.95)
          // Corner & doorway pillars + brass boarding grab-rails
          for (const sz of [-4.22, -1.0, 1.0, 4.22]) {
            box(car, 0x5c3728, sx * 1.36, 2.08, sz, 0.16, 2.24, 0.16)
          }
          for (const sz of [-1.06, 1.06]) {
            cyl(car, 0xd8b15d, sx * 1.47, 1.56, sz, 0.024, 0.024, 1.08, 6)
          }
          // Low boarding step beneath central doorway
          box(car, 0x353b45, sx * 1.46, 0.62, 0, 0.28, 0.07, 1.92)

          // Dynamic side Destination Board mounted above waist sill beside the door
          const boardMat = standard(0xffffff, {
            map: this._destTextures[0],
            emissiveMap: this._destTextures[0],
            emissive: 0x3a3020,
            roughness: 0.45,
          })
          this._ownedMaterials.push(boardMat)
          this._destBoardMats.push(boardMat)
          box(car, 0x2d241c, sx * 1.43, 1.36, -2.7, 0.05, 0.44, 2.06)
          const db = box(car, boardMat, sx * 1.46, 1.36, -2.7, 0.03, 0.36, 1.94)
          db.castShadow = false
        }

        // End bulkheads with central walk-through gangway opening + bellows
        for (const sz of [-4.32, 4.32]) {
          for (const sx of [-0.94, 0.94]) {
            box(car, 0x8f3728, sx, 1.36, sz, 0.98, 0.76, 0.16)
            box(car, 0x265666, sx, 2.38, sz, 0.98, 1.28, 0.14)
          }
          box(car, 0x1e2126, 0, 2.04, sz + Math.sign(sz) * 0.26, 1.02, 2.1, 0.24) // flexible gangway bellows
        }

        // Roof & clerestory ridge with glowing side clerestory glass + warm interior globe lights
        box(car, 0x3b444f, 0, 3.24, 0, 3.12, 0.22, 9.28)
        box(car, 0x2d353e, 0, 3.46, 0, 1.75, 0.2, 8.6)
        for (const sx of [-0.88, 0.88]) {
          box(car, lanternGlassMat, sx, 3.42, 0, 0.04, 0.14, 7.6)
        }
        box(car, this._ownedGlow(0xffd78c, 2.4), 0, 3.07, 0, 0.34, 0.1, 5.4)
        for (const lz of [-2.4, 2.4]) {
          cyl(car, 0xc7a35e, 0, 3.04, lz, 0.12, 0.12, 0.06, 8)
          box(car, lanternGlassMat, 0, 2.94, lz, 0.18, 0.16, 0.18)
        }

        // Rear observation tail lanterns & brass railing on the last coach
        if (i === 2) {
          for (const sx of [-1.05, 1.05]) {
            box(car, 0x22262d, sx, 2.45, 4.46, 0.24, 0.3, 0.24)
            box(car, tailGlowMat, sx, 2.45, 4.58, 0.16, 0.2, 0.06)
          }
          box(car, 0xd8b15d, 0, 1.48, 4.58, 2.4, 0.05, 0.05)
        }

        // Upholstered bench seats + backrests + brass grab rails + interactive seat anchors facing aisle
        for (const sz of [-2.4, 2.4]) {
          for (const sx of [-0.95, 0.95]) {
            box(car, 0x6b282b, sx, 1.2, sz, 0.68, 0.38, 1.15)
            box(car, 0x7d3034, sx + Math.sign(sx) * 0.28, 1.56, sz, 0.14, 0.42, 1.15)
            box(car, 0xd4aa58, sx + Math.sign(sx) * 0.28, 1.8, sz, 0.06, 0.05, 1.16)
            const anchor = new T.Object3D()
            anchor.position.set(sx, 1.39, sz)
            anchor.rotation.y = sx > 0 ? -PI * 0.5 : PI * 0.5
            car.add(anchor)
            this.seatAnchors.push(anchor)
          }
        }

        // Flanged rail wheels & axles (radius 0.40 centered at y=0.40 -> rim kisses rail top at y=0.00)
        this._buildWheelPair(car, -3.0, 0.4, false)
        this._buildWheelPair(car, 3.0, 0.4, false)
      }

      this.cars.push(car)
    }
  }

  _syncDestBoards() {
    const nextIdx = (this.stopIdx + 1) % this.stops.length
    if (nextIdx === this._lastDestIdx || !this._destTextures[nextIdx]) return
    this._lastDestIdx = nextIdx
    const tex = this._destTextures[nextIdx]
    for (const m of this._destBoardMats) {
      m.map = tex
      m.emissiveMap = tex
      m.needsUpdate = true
    }
  }

  _spawnSmoke(worldPos, isSteam = false) {
    const slot = this._smokePool.find((p) => !p.active)
    if (!slot) return
    slot.active = true
    slot.age = 0
    slot.life = isSteam ? 0.9 + Math.random() * 0.45 : 1.85 + Math.random() * 0.95
    slot.sp.position.copy(worldPos)
    slot.sp.position.x += (Math.random() - 0.5) * (isSteam ? 0.28 : 0.22)
    slot.sp.position.z += (Math.random() - 0.5) * (isSteam ? 0.28 : 0.22)
    slot.vx = (Math.random() - 0.5) * (isSteam ? 1.4 : 0.7) + 0.35
    slot.vy = isSteam ? 0.8 + Math.random() * 0.5 : 2.1 + Math.random() * 1.15
    slot.vz = (Math.random() - 0.5) * (isSteam ? 1.4 : 0.7)
    slot.s0 = isSteam ? 0.32 : 0.52
    slot.s1 = isSteam ? 1.35 : 2.95 + Math.random() * 0.8
    slot.op = isSteam ? 0.48 : 0.56
    slot.mat.color.setHex(isSteam ? 0xf7fbff : 0xe9e4dc)
    slot.sp.scale.setScalar(slot.s0)
    slot.sp.visible = true
  }

  _updateEffects(dt) {
    this._animTime += dt
    const speedMps = this.speed * this.length
    this._wheelPhase += speedMps * dt

    // Rotate flanged wheels cleanly with travel distance (local -Z is forward -> negative X rotation)
    for (const w of this._wheelGroups) {
      w.obj.rotation.x = -this._wheelPhase / w.radius
    }

    // Orbit locomotive driving side-rods & reciprocate steam cylinder pistons
    for (const sr of this._sideRods) {
      const a = this._wheelPhase / 0.44 + sr.phaseOffset
      sr.obj.position.y = sr.baseY + Math.sin(a) * sr.radius
      sr.obj.position.z = sr.baseZ + Math.cos(a) * sr.radius
    }
    for (const ps of this._pistons) {
      const a = this._wheelPhase / 0.44 + ps.phaseOffset
      ps.obj.position.z = ps.baseZ + Math.cos(a) * ps.stroke
    }

    // Pulsing firebox glow (gentle breath while stopped, brighter blazing glow under load)
    if (this._fireboxMat) {
      const steamLoad = Math.min(1, speedMps / 16)
      const flicker =
        0.82 + 0.18 * Math.sin(this._animTime * 9.3) + 0.1 * Math.sin(this._animTime * 21.7)
      this._fireboxMat.emissiveIntensity = (1.6 + 1.85 * steamLoad) * flicker
    }

    // Swinging brass bell during boarding & departure
    if (this._bellPivot) {
      const shouldRing = this.stopped && (this.stopTimer > STOP_DURATION - 4.5 || this.stopTimer < 3.5)
      const targetAmp = shouldRing ? 0.46 : Math.min(0.08, speedMps * 0.004)
      this._bellSwing += (targetAmp - this._bellSwing) * Math.min(1, dt * 4)
      this._bellPivot.rotation.z = Math.sin(this._animTime * 8.2) * this._bellSwing
    }

    // Spawn world-space coal smoke/steam puffs from smokestack
    const smokeRate = this.stopped ? 2.2 : 5.2 + (speedMps / 18) * 3.8
    this._smokeAccum += dt * smokeRate
    if (this._smokeAccum >= 1) {
      this._smokeAccum -= 1
      this._stackEmitter.getWorldPosition(this._tmpWorld)
      this._spawnSmoke(this._tmpWorld, false)
    }

    // Cylinder steam hiss when accelerating out of a station
    if (!this.stopped && speedMps > 0.4 && speedMps < 11) {
      this._cylSteamAccum += dt * 4.5
      if (this._cylSteamAccum >= 1) {
        this._cylSteamAccum -= 1
        const em = this._cylEmitters[Math.floor(this._animTime * 4) % 2]
        em.getWorldPosition(this._tmpWorld)
        this._spawnSmoke(this._tmpWorld, true)
      }
    }

    // Advance active puffs
    for (const p of this._smokePool) {
      if (!p.active) continue
      p.age += dt
      if (p.age >= p.life) {
        p.active = false
        p.sp.visible = false
        continue
      }
      const k = p.age / p.life
      p.sp.position.x += p.vx * dt
      p.sp.position.y += p.vy * (1 - k * 0.42) * dt
      p.sp.position.z += p.vz * dt
      const s = p.s0 + (p.s1 - p.s0) * Math.sqrt(k)
      p.sp.scale.setScalar(s)
      p.mat.opacity = p.op * (1 - k) * (k < 0.14 ? k / 0.14 : 1)
    }
  }

  _trackY(pt) {
    return Math.max(pt.y, floorAt(pt.x, pt.z) + 0.24, 0.72)
  }

  _placeCars() {
    for (let i = 0; i < this.cars.length; i++) {
      const ct = (this.t - (i * 10.2) / this.length + 1) % 1
      const pos = this.curve.getPointAt(ct)
      const fwd = this.curve.getTangentAt(ct)
      const py = this._trackY(pos) + 0.26
      this.cars[i].position.set(pos.x, py, pos.z)
      this.cars[i].lookAt(pos.x - fwd.x, py - fwd.y, pos.z - fwd.z)
    }
  }

  get nextStop() {
    return this.stops[(this.stopIdx + 1) % this.stops.length]
  }

  get timetableText() {
    if (this.stopped) {
      return `Frontier Line · Departing in ${Math.ceil(this.stopTimer)}s → ${this.nextStop.name}`
    }
    return `Frontier Line · En route to ${this.nextStop.name}`
  }

  isNearSeat(pos) {
    if (this.seated) return true
    let bestIdx = -1
    let bestDist = 4.5
    for (let i = 0; i < this.seatAnchors.length; i++) {
      this.seatAnchors[i].getWorldPosition(this.seatWorldPos)
      const d = Math.hypot(this.seatWorldPos.x - pos.x, this.seatWorldPos.z - pos.z)
      if (d < bestDist && Math.abs(this.seatWorldPos.y - pos.y) < 3.5) {
        bestDist = d
        bestIdx = i
      }
    }
    if (bestIdx >= 0) {
      this.activeSeatIdx = bestIdx
      return true
    }
    return false
  }

  update(dt, sound) {
    const safeDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), 0.1)
    if (this.stopped) {
      this.stopTimer -= safeDt
      if (!this.bellRung) {
        this.bellRung = true
        sound?.play?.('bell')
      }
      if (this.stopTimer <= 0) {
        this.stopped = false
        this.bellRung = false
      }
    } else {
      const target = this.nextStop
      const dist = (target.t - this.t + 1) % 1
      const desired =
        dist < 0.045
          ? Math.max(this.maxSpeed * 0.08, this.maxSpeed * (dist / 0.045))
          : this.maxSpeed
      this.speed += (desired - this.speed) * Math.min(1, safeDt * 2.5)
      this.t = (this.t + this.speed * safeDt) % 1
      const newDist = (target.t - this.t + 1) % 1
      if (newDist < 0.0015 || newDist > 0.99) {
        this.t = target.t
        this.speed = 0
        this.stopped = true
        this.stopIdx = (this.stopIdx + 1) % this.stops.length
        this.stopTimer = STOP_DURATION
        sound?.play?.('bell')
        this._syncDestBoards()
      }
    }
    this._placeCars()
    this._updateEffects(safeDt)
  }

  getActiveSeatWorld(out) {
    if (!this.seatAnchors.length) return out
    const idx = Math.min(Math.max(this.activeSeatIdx, 0), this.seatAnchors.length - 1)
    return this.seatAnchors[idx].getWorldPosition(out)
  }

  dispose() {
    for (const c of this.cars) c.removeFromParent()
    this.smokeGroup.removeFromParent()
    for (const m of this._ownedMaterials) m.dispose?.()
    for (const g of this._ownedGeometries) g.dispose?.()
    for (const t of this._ownedTextures) t.dispose?.()
    this._ownedMaterials.length = 0
    this._ownedGeometries.length = 0
    this._ownedTextures.length = 0
    this._wheelGroups.length = 0
    this._sideRods.length = 0
    this._pistons.length = 0
    this._destBoardMats.length = 0
    this._destTextures.length = 0
    this._smokePool.length = 0
    this.cars.length = 0
    this.seatAnchors.length = 0
  }
}
