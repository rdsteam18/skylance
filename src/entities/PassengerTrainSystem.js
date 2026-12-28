import * as T from 'three'
import { box, cyl, group, glow, PI, V } from '../core/kit.js'
import { VILLAGE_STATIONS } from '../world/VillageArchitect.js'
import { floorAt } from '../world/terrain.js'

const STOP_DURATION = 25.0
const WATER_LEVEL = -1.65

/**
 * Second active Passenger Express Train ("The Frontier Line") running continuously
 * on a dedicated closed-loop Catmull-Rom circuit through all 3 village stations:
 *   Firstia Grand Town -> Aetherwind Timber Mill -> Tidewatch Harbor -> Firstia
 * Features 25s boarding stops with brass station bell, timetable countdown,
 * walk-in passenger coaches, and interactive [F] Sit/Stand passenger seats.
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

    // Build train cars (1 Locomotive + 2 walk-in Passenger Coaches)
    this.cars = []
    this.seatAnchors = []
    this._ownedMaterials = []
    this._buildTrain()
    this._placeCars()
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

  _buildTrain() {
    for (let i = 0; i < 3; i++) {
      const car = group(this.scene)
      const isEngine = i === 0
      // Underframe chassis resting cleanly above wheel tops (wheel r=0.40, top=0.80)
      box(car, 0x22252b, 0, 0.86, 0, 2.9, 0.16, 9.2)
      // Coupling bar linking adjacent cars
      if (i > 0) box(car, 0x1a1c22, 0, 0.78, -4.85, 0.24, 0.16, 0.65)
      if (i < 2) box(car, 0x1a1c22, 0, 0.78, 4.85, 0.24, 0.16, 0.65)

      if (isEngine) {
        cyl(car, 0x164a5b, 0, 1.98, -1.3, 1.02, 1.02, 5.8, 14).rotation.x = PI * 0.5
        for (const bz of [-3.6, -1.8, 0.0]) {
          cyl(car, 0xc7a35e, 0, 1.98, bz, 1.05, 1.05, 0.14, 14).rotation.x = PI * 0.5
        }
        cyl(car, 0x1f2228, 0, 3.28, -3.1, 0.35, 0.25, 1.1, 10)
        box(car, 0xc7923a, 0, 2.08, 2.7, 2.85, 2.3, 3.4)
        box(car, this._ownedGlow(0xffe6a0, 3.2), 0, 2.12, -4.32, 0.55, 0.55, 0.22)
        // Cowcatcher front fender
        box(car, 0x353b45, 0, 0.56, -4.68, 2.1, 0.36, 0.42)
      } else {
        // Hollow walk-in passenger coach: floor deck, side waist panels, open central boarding doors, panoramic windows
        box(car, 0x4b3524, 0, 0.94, 0, 2.86, 0.08, 8.8) // wooden floorboard deck (top y=0.98)
        for (const sx of [-1, 1]) {
          // Fore & aft side waist walls leaving central boarding doorway (z=-1.0..+1.0) open
          for (const sz of [-2.7, 2.7]) {
            box(car, 0x8f3728, sx * 1.38, 1.34, sz, 0.12, 0.72, 3.4)
            box(car, 0xc7a35e, sx * 1.4, 1.72, sz, 0.16, 0.07, 3.45) // brass window sill trim
          }
          // Upper side roof rail beams
          box(car, 0x265666, sx * 1.36, 3.04, 0, 0.16, 0.18, 8.9)
          // Corner & doorway pillars
          for (const sz of [-4.22, -1.0, 1.0, 4.22]) {
            box(car, 0x5c3728, sx * 1.36, 2.08, sz, 0.16, 2.24, 0.16)
          }
        }
        // End bulkheads with central walk-through gangway opening
        for (const sz of [-4.32, 4.32]) {
          for (const sx of [-0.94, 0.94]) {
            box(car, 0x8f3728, sx, 1.36, sz, 0.98, 0.76, 0.16)
            box(car, 0x265666, sx, 2.38, sz, 0.98, 1.28, 0.14)
          }
        }
        // Roof & clerestory ridge + warm ceiling strip light
        box(car, 0x3b444f, 0, 3.24, 0, 3.1, 0.22, 9.28)
        box(car, 0x2d353e, 0, 3.42, 0, 1.75, 0.18, 8.6)
        box(car, this._ownedGlow(0xffd78c, 2.2), 0, 3.07, 0, 0.34, 0.1, 5.4)

        // Upholstered bench seats + backrests + interactive seat anchors facing the aisle
        for (const sz of [-2.4, 2.4]) {
          for (const sx of [-0.95, 0.95]) {
            box(car, 0x6b282b, sx, 1.2, sz, 0.68, 0.38, 1.15)
            box(car, 0x7d3034, sx + Math.sign(sx) * 0.28, 1.56, sz, 0.14, 0.42, 1.15)
            const anchor = new T.Object3D()
            anchor.position.set(sx, 1.39, sz)
            anchor.rotation.y = sx > 0 ? -PI * 0.5 : PI * 0.5
            car.add(anchor)
            this.seatAnchors.push(anchor)
          }
        }
      }
      // Flanged rail wheels & axles (radius 0.40 centered at y=0.40 -> rim kisses rail top at y=0.00)
      for (const wz of [-3.0, 3.0]) {
        cyl(car, 0x353b45, 0, 0.4, wz, 0.1, 0.1, 1.65, 8).rotation.z = PI * 0.5
        for (const sx of [-0.72, 0.72]) {
          cyl(car, 0x1a1c22, sx, 0.4, wz, 0.4, 0.4, 0.18, 12).rotation.z = PI * 0.5
        }
      }
      this.cars.push(car)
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
      }
    }
    this._placeCars()
  }

  getActiveSeatWorld(out) {
    if (!this.seatAnchors.length) return out
    const idx = Math.min(Math.max(this.activeSeatIdx, 0), this.seatAnchors.length - 1)
    return this.seatAnchors[idx].getWorldPosition(out)
  }

  dispose() {
    for (const c of this.cars) c.removeFromParent()
    for (const m of this._ownedMaterials) m.dispose?.()
    this._ownedMaterials.length = 0
    this.cars.length = 0
    this.seatAnchors.length = 0
  }
}
