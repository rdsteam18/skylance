import * as T from 'three'
import { box, cyl, group, glow, PI, V } from '../core/kit.js'
import { VILLAGE_STATIONS } from '../world/VillageArchitect.js'
import { floorAt } from '../world/terrain.js'

const STOP_DURATION = 25.0

/**
 * Second active Passenger Express Train ("The Frontier Line") running continuously
 * on a dedicated closed-loop Catmull-Rom circuit through all 3 village stations:
 *   Firstia Outpost -> Aetherwind Timber Mill -> Tidewatch Harbor -> Firstia
 * Features 25s boarding stops with brass station bell, timetable countdown,
 * walk-in passenger coaches, and interactive [F] Sit/Stand passenger seats.
 */
export class PassengerTrainSystem {
  constructor(scene) {
    this.scene = scene
    // Dedicated loop routing cleanly around Firstia Town & Plaza (no building overlaps)
    const pts = [
      V(-12, 0.6, 132),
      V(-56, 0.6, 128),
      V(-102, 0.6, 20),
      V(-72, 1.2, -135),
      V(-12, 1.8, -155),
      V(68, 0.8, -85),
      V(74, 0.8, 42),
      V(48, 0.6, 128),
    ]
    for (const p of pts) p.y = Math.max(floorAt(p.x, p.z) + 0.38, 0.6)
    this.curve = new T.CatmullRomCurve3(pts, true, 'catmullrom', 0.35)
    this.length = this.curve.getLength()

    // Locate station parameters along the closed spline (0..1)
    this.stops = [
      { t: 0.0, name: 'Firstia Grand Town' },
      { t: 0.39, name: 'Aetherwind Timber Mill' },
      { t: 0.66, name: 'Tidewatch Harbor' },
    ]
    this.t = 0.0
    this.speed = 0
    this.maxSpeed = 18.0 / this.length
    this.stopTimer = STOP_DURATION
    this.stopIdx = 0
    this.stopped = true
    this.seated = false
    this.seatWorldPos = new T.Vector3()
    this.bellRung = false

    // Build train cars (1 Locomotive + 2 walk-in Passenger Coaches)
    this.cars = []
    this.seatAnchors = []
    this._buildTrain()
    this._placeCars()
  }

  _buildTrain() {
    for (let i = 0; i < 3; i++) {
      const car = group(this.scene)
      const isEngine = i === 0
      // Underframe
      box(car, 0x22252b, 0, 0.55, 0, 2.9, 0.32, 9.2)
      if (isEngine) {
        cyl(car, 0x164a5b, 0, 1.85, -1.3, 1.05, 1.05, 5.8, 14).rotation.x = PI * 0.5
        cyl(car, 0x1f2228, 0, 3.25, -3.1, 0.35, 0.25, 1.1, 10)
        box(car, 0xc7923a, 0, 1.9, 2.7, 2.85, 2.3, 3.4)
        box(car, glow(0xffe6a0, 3.2), 0, 2.1, -4.35, 0.55, 0.55, 0.22)
      } else {
        // Walk-in passenger coach shell (open sides/windows + roof + overhead warm lamp)
        box(car, 0x265666, 0, 1.8, 0, 2.85, 0.16, 8.8) // lower wall base
        box(car, 0x8f3728, 0, 0.95, 0, 2.88, 0.65, 8.8)
        box(car, 0x3b444f, 0, 3.15, 0, 3.05, 0.24, 9.2) // roof
        box(car, glow(0xffd78c, 2.2), 0, 2.95, 0, 0.35, 0.14, 5.2) // interior ceiling light
        // Corner pillars
        for (const sx of [-1, 1]) {
          for (const sz of [-4.1, 0, 4.1]) {
            box(car, 0x5c3728, sx * 1.35, 2.1, sz, 0.18, 2.2, 0.18)
          }
        }
        // Upholstered bench seats + interactive seat anchors
        for (const sz of [-2.2, 2.2]) {
          for (const sx of [-0.95, 0.95]) {
            box(car, 0x6b282b, sx, 1.05, sz, 0.72, 0.45, 1.1)
            const anchor = new T.Object3D()
            anchor.position.set(sx, 1.25, sz)
            car.add(anchor)
            this.seatAnchors.push(anchor)
          }
        }
      }
      // Wheels
      for (const wz of [-3.0, 3.0]) {
        cyl(car, 0x1a1c22, 0, 0.4, wz, 0.42, 0.42, 2.2, 10).rotation.z = PI * 0.5
      }
      this.cars.push(car)
    }
  }

  _placeCars() {
    for (let i = 0; i < this.cars.length; i++) {
      const ct = (this.t - (i * 10.2) / this.length + 1) % 1
      const pos = this.curve.getPointAt(ct)
      const fwd = this.curve.getTangentAt(ct)
      this.cars[i].position.copy(pos)
      this.cars[i].lookAt(pos.x - fwd.x, pos.y - fwd.y, pos.z - fwd.z)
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
    for (const a of this.seatAnchors) {
      a.getWorldPosition(this.seatWorldPos)
      if (Math.hypot(this.seatWorldPos.x - pos.x, this.seatWorldPos.z - pos.z) < 4.5) {
        return true
      }
    }
    return false
  }

  update(dt, sound) {
    if (this.stopped) {
      this.stopTimer -= dt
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
      let dist = (target.t - this.t + 1) % 1
      const desired = dist < 0.04 ? Math.max(this.maxSpeed * 0.2, this.maxSpeed * (dist / 0.04)) : this.maxSpeed
      this.speed += (desired - this.speed) * Math.min(1, dt * 2.5)
      this.t = (this.t + this.speed * dt) % 1
      const newDist = (target.t - this.t + 1) % 1
      if (newDist < 0.004 || newDist > 0.99) {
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
    return this.seatAnchors[0].getWorldPosition(out)
  }

  dispose() {
    for (const c of this.cars) c.removeFromParent()
    this.cars.length = 0
    this.seatAnchors.length = 0
  }
}
