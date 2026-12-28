import * as T from 'three'
import { box, cyl, ball, group, random, PI, V } from '../core/kit.js'
import { floorAt } from '../world/terrain.js'

/**
 * Living Wildlife System with 4 procedural species snapped to terrain:
 *  - Plains Deer / Antelope (graze & bound away when player approaches)
 *  - Forest Wild Boars (forage near Aetherwind)
 *  - Coastal Seagulls (circle & glide above Tidewatch Harbor pier)
 *  - Village Dogs & Wild Rabbits (trot/hop around Firstia)
 */
export class WildlifeSystem {
  animals = []

  constructor(scene) {
    this.scene = scene
    const r = random(512)

    // 1. Plains Deer herds
    for (let i = 0; i < 6; i++) {
      const x = r(-45, 38),
        z = r(-45, 25)
      const g = group(scene, x, floorAt(x, z), z)
      box(g, 0xa8764a, 0, 0.95, 0, 0.45, 0.48, 1.15)
      cyl(g, 0xa8764a, 0, 1.38, -0.52, 0.14, 0.18, 0.55, 6).rotation.x = 0.35
      ball(g, 0xb8865a, 0, 1.62, -0.68, 0.16, 0.16, 0.24)
      for (const sx of [-0.15, 0.15]) {
        for (const sz of [-0.42, 0.42]) cyl(g, 0x6e4a2e, sx, 0.44, sz, 0.05, 0.07, 0.88, 6)
      }
      this.animals.push({ kind: 'deer', root: g, vx: 0, vz: 0, dir: r(0, PI * 2), timer: r(1, 4), speed: 1.4, phase: r(0, 6) })
    }

    // 2. Aetherwind Forest Wild Boars
    for (let i = 0; i < 4; i++) {
      const x = -72 + r(-22, 22),
        z = -135 + r(-22, 22)
      const g = group(scene, x, floorAt(x, z), z)
      box(g, 0x4c3a32, 0, 0.52, 0, 0.56, 0.48, 1.05)
      ball(g, 0x3b2c26, 0, 0.56, -0.58, 0.24, 0.22, 0.26)
      for (const sx of [-0.2, 0.2]) {
        for (const sz of [-0.36, 0.36]) cyl(g, 0x2c201b, sx, 0.22, sz, 0.06, 0.08, 0.44, 6)
      }
      this.animals.push({ kind: 'boar', root: g, vx: 0, vz: 0, dir: r(0, PI * 2), timer: r(1, 3), speed: 1.1, phase: r(0, 6) })
    }

    // 3. Tidewatch Coastal Seagulls (circling above harbor pier)
    for (let i = 0; i < 8; i++) {
      const g = group(scene, 78, 16 + r(0, 8), -85)
      box(g, 0xffffff, 0, 0, 0, 0.22, 0.14, 0.48)
      const wingL = box(g, 0xf2f2f2, -0.55, 0.02, 0, 0.95, 0.05, 0.22)
      const wingR = box(g, 0xf2f2f2, 0.55, 0.02, 0, 0.95, 0.05, 0.22)
      this.animals.push({
        kind: 'seagull',
        root: g,
        wingL,
        wingR,
        angle: (i / 8) * PI * 2,
        rad: 10 + r(0, 14),
        alt: 14 + r(0, 10),
        speed: 0.4 + r(0, 0.3),
        phase: r(0, 6),
      })
    }

    // 4. Firstia Village Dogs & Rabbits
    for (let i = 0; i < 4; i++) {
      const x = r(-10, 10),
        z = r(52, 88)
      const g = group(scene, x, floorAt(x, z), z)
      const isDog = i < 2
      box(g, isDog ? 0xc28a4f : 0xf4eee2, 0, isDog ? 0.42 : 0.24, 0, isDog ? 0.34 : 0.22, isDog ? 0.32 : 0.22, isDog ? 0.72 : 0.36)
      ball(g, isDog ? 0xb0763d : 0xfffaf0, 0, isDog ? 0.62 : 0.36, isDog ? -0.38 : -0.18, isDog ? 0.16 : 0.13)
      this.animals.push({ kind: isDog ? 'dog' : 'rabbit', root: g, dir: r(0, PI * 2), timer: r(1, 3), speed: isDog ? 1.8 : 1.2, phase: r(0, 6) })
    }
  }

  update(dt, time, playerPos) {
    for (const a of this.animals) {
      if (a.kind === 'seagull') {
        a.angle += dt * a.speed
        const gx = 78 + Math.cos(a.angle) * a.rad
        const gz = -85 + Math.sin(a.angle) * a.rad
        a.root.position.set(gx, a.alt + Math.sin(time * 1.4 + a.phase) * 0.8, gz)
        a.root.rotation.y = -a.angle
        const flap = Math.sin(time * 7 + a.phase) * 0.38
        a.wingL.rotation.z = flap
        a.wingR.rotation.z = -flap
        continue
      }

      const p = a.root.position
      const dist = Math.hypot(p.x - playerPos.x, p.z - playerPos.z)
      if (dist > 110) continue

      let spd = a.speed
      if (a.kind === 'deer' && dist < 11) {
        a.dir = Math.atan2(p.x - playerPos.x, p.z - playerPos.z)
        spd = 6.2
      } else {
        a.timer -= dt
        if (a.timer <= 0) {
          a.dir += (Math.random() - 0.5) * 2.2
          a.timer = 2 + Math.random() * 3
        }
      }

      p.x += Math.sin(a.dir) * spd * dt
      p.z += Math.cos(a.dir) * spd * dt
      const hop = a.kind === 'rabbit' || spd > 4 ? Math.abs(Math.sin(time * 9 + a.phase)) * 0.32 : 0
      p.y = floorAt(p.x, p.z) + hop
      a.root.rotation.y = a.dir + PI
      // Subtle grazing / running body pitch bob
      a.root.rotation.x = spd > 3 ? Math.sin(time * 12 + a.phase) * 0.09 : Math.sin(time * 2.2 + a.phase) * 0.04
    }
  }

  dispose() {
    for (const a of this.animals) a.root.removeFromParent()
    this.animals.length = 0
  }
}
