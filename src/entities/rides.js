import * as T from 'three'
import {
  V,
  PI,
  cos,
  sin,
  clamp,
  damp,
  abs,
  min,
  max,
  group,
  box,
  rod,
  cyl,
  ball,
  gem,
  ring,
  glow,
  standard,
  disc,
  batch,
  shape,
} from '../core/kit.js'
import { ground, floorAt } from '../world/terrain.js'
import { stable, garage, road, track, trackM } from '../world/layout.js'
import { paintSurface } from '../shaders/surfaces.js'
import { bevelBoxGeo, splineTubeGeo, smokestackGeo } from '../world/ProceduralGeoKit.js'
import { NPCCharacter } from './NPCCharacter.js'
const tire = 0x191c29,
  steel = 0x505566,
  gold = 0xe5ae49,
  red = 0xd03b20,
  leather = 0x55302b,
  white = 0xffedce,
  WATER_LEVEL = -1.65,
  _tmpPos = V(),
  _tmpUp = V(0, 1, 0)
function lamp(p, x, y, z) {
  const light = new T.SpotLight(0xffdf92, 18, 24, 0.51, 0.55)
  p.add(light, light.target)
  light.position.set(x, y, z)
  light.target.position.set(x, y - 0.66, z - 12)
  return light
}
export function horse(scene) {
  const root = group(scene),
    body = group(root),
    legs = [],
    brown = 0xa74d25,
    black = 0x42282b
  root.position.copy(stable)
  const shadow = disc(root, 1.62)
  ball(body, brown, 0, 1.31, 0, 0.461, 0.543, 1.03)
  gem(body, brown, 0, 1.33, 0.665, 0.45, 0.544, 0.54)
  const neck = group(body, 0, 1.43, -0.7)
  rod(neck, brown, [0, 0, 0], [0, 0.85, -0.41], 0.409, 0.233)
  for (let i = 0; i < 8; i++)
    gem(neck, black, 0, 0.25 + i * 0.1, 0.284 - i * 0.06, 0.114, 0.228, 0.17).rotation.x = 0.33
  gem(neck, brown, 0, 0.86, -0.64, 0.245, 0.308, 0.52).rotation.x = -0.46
  ball(neck, black, 0, 0.631, -1.018, 0.215, 0.184, 0.205)
  gem(neck, white, 0, 0.931, -0.92, 0.08, 0.088, 0.275).rotation.x = -0.47
  for (let s of [-1, 1]) {
    gem(neck, brown, s * 0.134, 1.183, -0.51, 0.078, 0.204, 0.078).rotation.z = -s * 0.214
    ball(neck, tire, s * 0.205, 0.921, -0.746, 0.047)
    rod(neck, leather, [s * 0.187, 0.68, -0.98], [s * 0.237, 0.57, 0.21], 0.023)
    box(body, leather, s * 0.378, 1.45, 0.449, 0.273, 0.416, 0.39)
    box(body, gold, s * 0.52, 1.465, 0.43, 0.032, 0.101, 0.09)
    for (let f of [-1, 1]) {
      const g = group(root, s * 0.26, 1.27, f * 0.675)
      cyl(g, brown, 0, -0.325, 0, 0.16, 0.106, 0.65)
      let shin = group(g, 0, -0.634, 0)
      cyl(shin, black, 0, -0.27, 0, 0.086, 0.075, 0.58)
      gem(shin, tire, 0, -0.567, -0.037, 0.122, 0.11, 0.143)
      legs.push({ g, shin, s, f })
    }
  }
  const tail = group(body, 0, 1.57, 0.996)
  gem(tail, black, 0, -0.486, 0.186, 0.137, 0.673, 0.158).rotation.x = -0.36
  box(body, 0x125969, 0, 1.702, 0, 0.93, 0.148, 1.29)
  box(body, leather, 0, 1.806, 0, 0.684, 0.16, 0.97)
  let phase = 0
  const mkSock = (parent, x, y, z) => {
    const o = new T.Object3D()
    o.position.set(x, y, z)
    parent.add(o)
    return o
  }
  const sockets = {
    seat: mkSock(body, 0, 1.92, 0.05),
    leftHand: mkSock(neck, -0.21, 0.62, -0.34),
    rightHand: mkSock(neck, 0.21, 0.62, -0.34),
    leftFoot: mkSock(body, -0.38, 1.18, 0.08),
    rightFoot: mkSock(body, 0.38, 1.18, 0.08),
  }
  return {
    id: 'horse',
    root,
    sockets,
    seat: V(0, 0.943, 0.035),
    pip: V(0, 1.83, 0.68),
    update(dt, speed) {
      const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05)
      const v = abs(Number.isFinite(speed) ? speed : 0)
      const centerFloor = floorAt(root.position.x, root.position.z)
      const swimming = WATER_LEVEL - centerFloor > 0.65 && root.position.y < WATER_LEVEL + 0.15
      const rate = swimming ? max(0.55, min(1, v * 0.24)) : min(1, v * 0.24)
      shadow.visible = !swimming
      phase += safeDt * (swimming ? 7.4 : v < 6 ? 5 : v < 12 ? 8.8 : v < 17 ? 11 : 13)
      body.position.y = rate * 0.061 * sin(phase * 2)
      neck.rotation.x = 0.064 * cos(phase) - (swimming ? 0.14 : 0)
      tail.rotation.z = 0.19 * sin(phase * 0.74)
      tail.rotation.x = -0.038 * v
      for (let { g, shin, s, f } of legs) {
        const a = phase + (v < 12 || swimming ? (s === f ? 0 : PI) : (s === 1 ? 0.72 : 0) + (f === 1 ? PI : 0))
        g.rotation.x = (swimming ? 0.48 : 0.57) * rate * sin(a)
        shin.rotation.x = (swimming ? 0.72 : 0.61) * rate * max(0, cos(a))
        if (swimming) {
          // Keep legs naturally proportioned while treading water instead of stretching to the seabed
          shin.scale.y = 1
        } else {
          _tmpPos.copy(g.position).applyAxisAngle(_tmpUp, root.rotation.y).add(root.position)
          const footFloor = Math.max(floorAt(_tmpPos.x, _tmpPos.z), WATER_LEVEL - 0.55)
          shin.scale.y = clamp(1 + (root.position.y - footFloor) * 1.58, 0.66, 1.39)
        }
      }
    },
    dispose() {
      root.removeFromParent()
    },
  }
}
export function vehicle(scene, bike = false) {
  const root = group(scene),
    body = group(root),
    chassis = group(body),
    wheels = [],
    brake = glow(0xff1810, 0.6),
    beam = glow(0xffe7ac, 2)
  root.position.copy(garage)
  root.position.x = bike ? 3.16 : -1
  disc(root, bike ? 1.1 : 2)
  for (let z of [-1, 1])
    for (let x of bike ? [0] : [-1, 1]) {
      const g = group(root, x * 1.02, 0.436, z * (bike ? 0.955 : 1.28)),
        wheel = group(g)
      g.rotation.order = 'YXZ'
      cyl(wheel, tire, 0, 0, 0, 0.431, 0.431, bike ? 0.196 : 0.411, 16).rotation.z = PI / 2
      cyl(wheel, steel, 0, 0, 0, 0.276, 0.276, bike ? 0.211 : 0.423, 12).rotation.z = PI / 2
      for (let j = 0; j < 3; j++)
        box(wheel, gold, 0, 0, 0, bike ? 0.22 : 0.44, 0.058, 0.439).rotation.x = (j * PI) / 3
      wheels.push({ g, wheel, x, z, v: 0 })
    }
  if (bike) {
    const bikePaint = paintSurface(red, 0.68)
    gem(chassis, steel, 0, 0.634, 0, 0.268, 0.326, 0.568)
    shape(chassis, bevelBoxGeo(0.46, 0.34, 0.78, 0.06), bikePaint, 0, 1.025, -0.369)
    // Dual swept exhaust pipes via CatmullRomCurve3 TubeGeometry
    for (let s of [-1, 1]) {
      shape(
        chassis,
        splineTubeGeo(
          [
            [s * 0.16, 0.52, -0.35],
            [s * 0.28, 0.42, 0.2],
            [s * 0.26, 0.58, 0.96],
          ],
          0.048,
          14,
          8,
        ),
        steel,
      )
    }
    box(chassis, tire, 0, 0.976, 0.26, 0.392, 0.181, 0.91)
    for (let s of [-1, 1]) {
      rod(chassis, gold, [s * 0.146, 0.43, -0.955], [s * 0.146, 1.338, -0.56], 0.049)
      rod(chassis, steel, [s * 0.16, 0.43, 0.96], [s * 0.157, 0.734, 0], 0.06)
      rod(chassis, steel, [0, 1.34, -0.62], [s * 0.391, 1.29, -0.587], 0.037)
    }
    box(chassis, brake, 0, 1, 0.727, 0.277, 0.099, 0.076)
    ball(chassis, beam, 0, 1.086, -0.84, 0.157)
  } else {
    const carPaint = paintSurface(red, 0.65)
    box(chassis, tire, 0, 0.509, 0, 1.91, 0.258, 4.31)
    // Bevelled hard-surface rally body shell
    shape(chassis, bevelBoxGeo(2.112, 0.498, 4.16, 0.08), carPaint, 0, 0.844, 0)
    // Roof rack spare tire & twin rally fog lights
    cyl(chassis, tire, 0, 2.09, 0.28, 0.38, 0.38, 0.22, 12)
    for (let s of [-1, 1]) ball(chassis, beam, s * 0.42, 0.98, -2.14, 0.14)
    box(chassis, steel, 0, 1.11, -1.321, 1.94, 0.135, 1.45)
    box(chassis, white, 0, 1.085, 1.629, 2.087, 0.132, 0.76)
    box(chassis, tire, 0, 0.814, 2.12, 1.96, 0.33, 0.072)
    for (let s of [-1, 1]) {
      box(chassis, tire, s * 0.469, 1.275, 0.661, 0.73, 0.628, 0.238)
      box(chassis, white, s * 1.052, 0.815, 0, 0.042, 0.26, 3.85)
      box(chassis, beam, s * 0.71, 0.89, -2.116, 0.539, 0.228, 0.1)
      box(chassis, brake, s * 0.71, 0.926, 2.123, 0.456, 0.172, 0.082)
      rod(chassis, tire, [s * 0.98, 1, -0.69], [s * 0.96, 1.944, -0.212], 0.062)
      rod(chassis, tire, [s * 0.96, 1.944, -0.212], [s * 0.96, 1.944, 0.814], 0.062)
      rod(chassis, tire, [s * 0.96, 1.944, 0.814], [s * 0.98, 1, 1.572], 0.062)
      box(chassis, tire, s * 0.732, 1.317, 1.82, 0.068, 0.53, 0.23)
    }
    box(chassis, tire, 0, 1.94, -0.212, 1.99, 0.097, 0.121)
    box(chassis, tire, 0, 1.94, 0.812, 1.99, 0.097, 0.121)
    box(chassis, red, 0, 1.622, 1.831, 2.253, 0.112, 0.411)
    ring(chassis, tire, -0.462, 1.374, -0.31, 0.218, 0.036).rotation.x = -0.365
  }
  body.rotation.order = 'YXZ'
  const light = lamp(body, 0, 1.11, bike ? -1 : -2.21)
  batch(chassis, 88)
  const mkSock = (parent, x, y, z) => {
    const o = new T.Object3D()
    o.position.set(x, y, z)
    parent.add(o)
    return o
  }
  const sockets = bike
    ? {
        seat: mkSock(body, 0, 1.05, 0.12),
        leftHand: mkSock(body, -0.34, 1.32, -0.59),
        rightHand: mkSock(body, 0.34, 1.32, -0.59),
        leftFoot: mkSock(body, -0.24, 0.48, 0.14),
        rightFoot: mkSock(body, 0.24, 0.48, 0.14),
      }
    : {
        seat: mkSock(body, -0.46, 0.92, 0.25),
        leftHand: mkSock(body, -0.64, 1.36, -0.31),
        rightHand: mkSock(body, -0.28, 1.36, -0.31),
        leftFoot: mkSock(body, -0.58, 0.56, -0.52),
        rightFoot: mkSock(body, -0.34, 0.56, -0.52),
      }
  return {
    id: bike ? 'bike' : 'car',
    root,
    sockets,
    seat: bike ? V(0, 0.089, 0.102) : V(-0.462, 0.034, 0.251),
    pip: bike ? V(0, 1.1, 0.635) : V(0.51, 1.115, 0.24),
    hp: 100,
    maxHp: 100,
    update(dt, v, steer, stopping, jolt) {
      const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05)
      const spd = Number.isFinite(v) ? v : 0
      const st = Number.isFinite(steer) ? steer : 0
      const activeSteer = abs(spd) > 0.08 ? st : 0
      brake.emissiveIntensity = stopping ? 5 : 0.63
      const flicker = this.hp < 45 ? (Math.sin(performance.now() * 0.035) > -0.2 ? 1 : 0.15) : 1
      light.visible = abs(spd) > 1 && flicker > 0.5
      light.intensity = 18 * flicker
      // Bikes lean inward into turns; cars roll slightly outward proportional to speed (none when parked)
      const lean = bike
        ? clamp(-st * spd * 0.026, -0.59, 0.59)
        : 0.055 * st * clamp(spd * 0.05, -1, 1)
      let h = 0,
        roll = 0,
        pitch = 0
      // Substep explicit suspension spring so frame hitches never overshoot or produce NaN
      const subSteps = safeDt > 0.025 ? 2 : 1
      const stepDt = safeDt / subSteps
      for (let w of wheels) {
        _tmpPos.copy(w.g.position).applyAxisAngle(_tmpUp, root.rotation.y).add(root.position)
        let roadY = jolt ? jolt.cast(_tmpPos.x, _tmpPos.y, _tmpPos.z) : floorAt(_tmpPos.x, _tmpPos.z)
        if (!Number.isFinite(roadY)) roadY = floorAt(_tmpPos.x, _tmpPos.z)
        const diff = clamp(roadY - root.position.y, -0.38, 0.38)
        if (!Number.isFinite(w.v) || !Number.isFinite(w.g.position.y)) {
          w.v = 0
          w.g.position.y = 0.436
        }
        for (let k = 0; k < subSteps; k++) {
          w.v += ((diff + 0.436 - w.g.position.y) * 234 - 22 * w.v) * stepDt
          w.g.position.y += w.v * stepDt
        }
        w.g.position.y = clamp(w.g.position.y, 0.05, 0.85)
        w.wheel.rotation.x -= (spd * safeDt) / 0.431
        w.g.rotation.y = w.z < 0 ? -activeSteer * 0.45 : 0
        h += w.g.position.y - 0.436
        roll += w.x * diff
        pitch -= w.z * diff
      }
      body.position.y = damp(body.position.y, h / wheels.length, 11, safeDt)
      body.rotation.x = damp(body.rotation.x, pitch / wheels.length, 10, safeDt)
      body.rotation.z = damp(body.rotation.z, lean + roll / wheels.length, 8, safeDt)
      // Sync bike wheel lean to damped body roll so tires never tilt ahead of the forks
      if (bike) {
        for (let w of wheels) w.g.rotation.z = body.rotation.z
      }
    },
    dispose() {
      light.dispose?.()
      brake.dispose?.()
      beam.dispose?.()
      root.removeFromParent()
    },
    body,
  }
}
export function train(scene) {
  const cars = [],
    ownedLights = [],
    end = trackM(-354)
  for (let j = 0; j < 5; j++) {
    const root = group(scene),
      p = group(root),
      bogies = []
    root.rotation.order = 'YXZ'
    box(p, tire, 0, 0.707, 0, 3.25, 0.37, 9.8)
    if (!j) {
      cyl(p, paintSurface(0x17404a, 0.72), 0, 2, -1.5, 1.219, 1.219, 6.5, 16).rotation.x = PI / 2
      for (let z = -4.55; z < 2; z += 1.42) ring(p, gold, 0, 2, z, 1.217, 0.057)
      // Turned LatheGeometry flared smokestack & cowcatcher grille
      shape(p, smokestackGeo(), tire, 0, 3.05, -3.24)
      for (let k = -3; k <= 3; k++)
        rod(p, steel, [k * 0.22, 0.2, -5.55], [k * 0.38, 0.95, -4.65], 0.045, 0.032, 6)
      // Boiler side steam pipes (CatmullRomCurve3)
      for (let s of [-1, 1])
        shape(
          p,
          splineTubeGeo(
            [
              [s * 1.18, 2.0, -3.9],
              [s * 1.32, 2.15, -1.2],
              [s * 1.28, 1.85, 1.3],
            ],
            0.055,
            12,
            8,
          ),
          gold,
        )
      box(p, 0x21525c, 0, 2.081, 3.062, 3.19, 2.55, 3.71)
      ball(p, glow(0xffeb92), 0, 2.39, -4.78, 0.365)
      ownedLights.push(lamp(root, 0, 2.39, -4.98))
    } else {
      box(p, j % 2 ? 0x8e3a26 : 0x1b4753, 0, 2.08, 0, 3.112, 2.73, 9.64)
      for (let s of [-1, 1]) {
        for (let k = -3; k <= 3; k++) box(p, 0xffca66, s * 1.562, 2.424, k * 1.264, 0.061, 1, 1.077)
        for (let y of [1.493, 3.12]) box(p, gold, s * 1.575, y, 0, 0.062, 0.106, 9.68)
      }
    }
    box(p, steel, 0, 3.507, j ? 0 : 3.08, 3.31, 0.281, j ? 9.893 : 3.98)
    batch(p, 100)
    for (let k of [-1, 1]) {
      const b = group(root, 0, 0.432, k * 3.107)
      for (let s of [-1, 1]) cyl(b, tire, 0, 0, s * 0.611, 0.46, 0.46, 2.39, 10).rotation.z = PI / 2
      const piston = box(b, gold, -1.241, 0, 0, 0.084, 0.097, 1.36)
      bogies.push({ b, piston, k })
    }
    cars.push({ root, bogies })
  }
  const obj = {
    m: trackM(61),
    speed: 0,
    cars,
    end,
    roof: 41,
    parked: false,
    update(dt, aboard, step, z) {
      const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05)
      if (aboard) this.speed = this.m < end ? 14 : 0
      else if (step === 1 && z < 0) {
        this.speed = clamp((trackM(-155) - this.m) * 0.92, 0, 26)
      } else if (step === 2) {
        const catchAt = trackM(-202) + 35
        if (this.m > catchAt + 2 || this.m < trackM(-155)) this.m = trackM(-155)
        this.speed = z < -68 ? clamp(15.8, 0, max(0, (catchAt - this.m) * 0.8)) : 0
      } else this.speed = 0
      this.m = min(end, this.m + safeDt * this.speed)
      this.parked = this.m >= end - 0.3
      const railY = (pt) => max(pt.y, floorAt(pt.x, pt.z) + 0.24)
      cars.forEach(({ root, bogies }, i) => {
        const d = this.m - i * 10,
          p = track(d),
          fwdP = track(d + 2),
          bckP = track(d - 2)
        const cy = railY(p)
        const fy = railY(fwdP)
        const by = railY(bckP)
        root.position.set(p.x, cy, p.z)
        const dir = fwdP.sub(bckP)
        const hLen = max(1e-4, Math.hypot(dir.x, dir.z))
        root.rotation.y = Math.atan2(-dir.x, -dir.z)
        root.rotation.x = Math.atan2(fy - by, hLen)
        for (let { b, piston, k } of bogies) {
          const v = track(d - 3 * k + 1).sub(track(d - 3 * k - 1))
          b.rotation.y = Math.atan2(-v.x, -v.z) - root.rotation.y
          piston.position.y = sin(this.m * 2) * 0.21
          piston.position.z = cos(this.m * 2) * 0.21
        }
      })
    },
    dispose() {
      for (const l of ownedLights) l.dispose?.()
      for (const c of cars) c.root.removeFromParent()
      cars.length = 0
    },
  }
  obj.update(0, false, 0, 0)
  return obj
}
export function traffic(scene) {
  return Array.from({ length: 6 }, (_, i) => {
    const p = group(scene),
      col = [0x1d6176, 0xdbb357, 0x993124][i % 3]
    box(p, col, 0, 0.77, 0, 1.76, 0.741, 3.61)
    box(p, 0x2b4250, 0, 1.29, 0.1, 1.57, 0.588, 2.068)
    box(p, col, 0, 1.62, 0.1, 1.65, 0.14, 2.21)
    for (let s of [-1, 1]) {
      cyl(p, tire, 0, 0.38, s * 1.109, 0.373, 0.373, 1.876).rotation.z = PI / 2
      box(p, white, s * 0.568, 0.91, -1.824, 0.391, 0.17, 0.058)
    }
    batch(p, 100)
    return { p, s: i % 2 ? 1 : -1, z: -85 - i * 46 }
  })
}
export function villagers(scene) {
  const roles = [
    // Firstia Grand Town (Plaza, Market, Residential, Station, Blacksmith)
    { role: 'guard', seed: 101, hp: 90, z: 74, x: -3.8, traits: { female: false, top: 0x1e3c4d, bottom: 0x1a2029, outfit: 'jacket', build: 'athletic' } },
    { role: 'guard', seed: 102, hp: 90, z: 54, x: 4.1, traits: { female: false, top: 0x1e3c4d, bottom: 0x1a2029, outfit: 'jacket', build: 'athletic' } },
    { role: 'guard', seed: 103, hp: 90, z: -60, x: -5.2, traits: { female: false, top: 0x1e3c4d, bottom: 0x1a2029, outfit: 'jacket', build: 'athletic' } },
    { role: 'guard', seed: 104, hp: 90, z: 102, x: -2.4, traits: { female: false, top: 0x1e3c4d, bottom: 0x1a2029, outfit: 'jacket', build: 'athletic' } },
    { role: 'merchant', seed: 204, hp: 40, z: 68, x: -4.2, traits: { top: 0xb06a2c, outfit: 'kurta' } },
    { role: 'merchant', seed: 205, hp: 40, z: 84, x: 4.4, traits: { top: 0x3f6b4a, outfit: 'shirt' } },
    { role: 'merchant', seed: 206, hp: 40, z: 58, x: -22.5, traits: { top: 0xc44536, outfit: 'kurta' } },
    { role: 'merchant', seed: 207, hp: 40, z: 78, x: -22.5, traits: { top: 0x2d6e9b, outfit: 'shirt' } },
    { role: 'worker', seed: 306, hp: 45, z: 71, x: 7.4, traits: { top: 0x2f5d8c, outfit: 'tshirt' } },
    { role: 'worker', seed: 307, hp: 45, z: 76, x: 22.0, traits: { top: 0x5c3c28, outfit: 'tshirt' } },
    { role: 'hunter', seed: 407, hp: 70, z: 46, x: -2.8, traits: { top: 0x8c2f39, outfit: 'jacket', build: 'athletic' } },
    { role: 'villager', seed: 508, hp: 35, z: 94, x: -3.4, traits: { female: true, outfit: 'kurta' } },
    { role: 'villager', seed: 509, hp: 35, z: 62, x: 3.9, traits: { female: true, outfit: 'shirt' } },
    { role: 'villager', seed: 510, hp: 35, z: 72, x: -16.5, traits: { female: true, top: 0xd49a2a, outfit: 'kurta' } },
    { role: 'villager', seed: 511, hp: 35, z: 64, x: -12.0, traits: { female: false, top: 0x5a7d4a, outfit: 'shirt' } },
    { role: 'villager', seed: 512, hp: 35, z: 88, x: 24.5, traits: { female: true, top: 0x7b4c8c, outfit: 'kurta' } },
    { role: 'villager', seed: 513, hp: 35, z: 100, x: 14.0, traits: { female: false, top: 0x6b5b4c, outfit: 'tshirt' } },
    { role: 'worker', seed: 610, hp: 45, z: -66, x: -6.5, traits: { top: 0x50507a, outfit: 'shirt' } },
    // Aetherwind Timber Mill
    { role: 'worker', seed: 701, hp: 45, z: -132, x: -69, traits: { top: 0x4d6b4a, outfit: 'tshirt' } },
    { role: 'villager', seed: 702, hp: 35, z: -139, x: -75, traits: { female: true, top: 0xb06a2c, outfit: 'kurta' } },
    { role: 'guard', seed: 703, hp: 90, z: -126, x: -72, traits: { top: 0x2c4a3e, outfit: 'jacket', build: 'athletic' } },
    { role: 'merchant', seed: 704, hp: 40, z: -140, x: -65, traits: { top: 0x8d5b34, outfit: 'shirt' } },
    // Tidewatch Harbor
    { role: 'merchant', seed: 801, hp: 40, z: -82, x: 64, traits: { top: 0x2f5f7d, outfit: 'shirt' } },
    { role: 'villager', seed: 802, hp: 35, z: -90, x: 70, traits: { female: true, top: 0xe6e0d4, outfit: 'kurta' } },
    { role: 'guard', seed: 803, hp: 90, z: -86, x: 60, traits: { top: 0x1e3c4d, outfit: 'jacket', build: 'athletic' } },
  ]
  return roles.map((spec, i) => {
    const root = group(scene, spec.x, 0, spec.z)
    const char = new NPCCharacter({
      seed: spec.seed,
      envMap: scene.environment,
      detail: 'medium',
      traits: spec.traits,
    })
    // Match Skylance heading (-Z forward) and Kestrel's adjusted hero scale
    char.group.rotation.y = Math.PI
    char.group.scale.setScalar(1.14)
    root.add(char.group)

    // Attach weapon spear/blade to Guards & Hunters
    if (spec.role === 'guard' || spec.role === 'hunter') {
      const hand = char.bones.find((b) => b.name === 'handR')
      if (hand) {
        const wep = rod(hand, spec.role === 'guard' ? steel : gold, [0, -0.05, 0], [0, -0.05, 1.35], 0.022, 0.012)
        wep.rotation.x = Math.PI * 0.5
      }
    }
    const head = char.bones.find((b) => b.name === 'head') || null

    return {
      root,
      char,
      head,
      role: spec.role,
      hp: spec.hp,
      maxHp: spec.hp,
      home: V(spec.x, 0, spec.z),
      dest: V(spec.x, 0, spec.z + (i % 2 ? -14 : 14)),
      next: null,
      panic: 0,
      hostile: false,
      hitTimer: 0,
      attackCd: 0,
      speech: '',
      speechTime: 0,
      knock: V(),
      alive: true,
    }
  })
}
