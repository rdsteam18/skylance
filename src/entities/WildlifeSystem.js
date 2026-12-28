import * as T from 'three'
import { box, cyl, ball, group, random, PI, clamp, damp } from '../core/kit.js'
import { floorAt } from '../world/terrain.js'
import { disposeObject } from '../stability/dispose.mjs'

const DEEP_WATER_Y = -1.85
const DRY_SPAWN_Y = -1.35

// Keep wildlife outside the 180x180m West Village & Castle moat/walls footprints
function isInRestrictedZone(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return true
  // West Village (-220, -30) 180x180m
  if (Math.abs(x + 220) < 92 && Math.abs(z + 30) < 92) return true
  // Castle (-220, -220) outer moat + walls
  if (Math.abs(x + 220) < 64 && Math.abs(z + 220) < 69) return true
  return false
}

function isWalkableLand(x, z, minY = DEEP_WATER_Y) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false
  if (isInRestrictedZone(x, z)) return false
  return floorAt(x, z) >= minY
}

function pickDryPoint(r, x0, x1, z0, z1, fallbackX, fallbackZ) {
  for (let attempt = 0; attempt < 28; attempt++) {
    const x = r(x0, x1)
    const z = r(z0, z1)
    if (isWalkableLand(x, z, DRY_SPAWN_Y)) return { x, z }
  }
  return { x: fallbackX, z: fallbackZ }
}

/**
 * Living Wildlife System with 4 procedural species snapped to terrain:
 *  - Plains Deer / Antelope (graze & bound away from player, never enter deep lakes/ocean)
 *  - Forest Wild Boars (forage near Aetherwind)
 *  - Coastal Seagulls (circle & glide above Tidewatch Harbor pier)
 *  - Village Dogs & Wild Rabbits (trot/hop around Firstia)
 */
export class WildlifeSystem {
  animals = []

  constructor(scene) {
    this.scene = scene
    const r = random(512)

    // 1. Plains Deer herds (avoid Emerald Lake (-56,-54) and Azure Lake (48,-18))
    for (let i = 0; i < 6; i++) {
      const { x, z } = pickDryPoint(r, -42, 26, -42, 25, -8, 12)
      const g = group(scene, x, floorAt(x, z), z)
      box(g, 0xa8764a, 0, 0.95, 0, 0.45, 0.48, 1.15)
      cyl(g, 0xa8764a, 0, 1.38, -0.52, 0.14, 0.18, 0.55, 6).rotation.x = 0.35
      ball(g, 0xb8865a, 0, 1.62, -0.68, 0.16, 0.16, 0.24)
      const legs = []
      for (const sx of [-0.15, 0.15]) {
        for (const sz of [-0.42, 0.42]) legs.push(cyl(g, 0x6e4a2e, sx, 0.44, sz, 0.05, 0.07, 0.88, 6))
      }
      this.animals.push({
        kind: 'deer',
        root: g,
        legs,
        vx: 0,
        vz: 0,
        dir: r(0, PI * 2),
        timer: r(1, 4),
        speed: 1.4,
        phase: r(0, 6),
        homeX: x,
        homeZ: z,
        leash: 42,
      })
    }

    // 2. Aetherwind Forest Wild Boars
    for (let i = 0; i < 4; i++) {
      const { x, z } = pickDryPoint(r, -94, -50, -157, -113, -72, -135)
      const g = group(scene, x, floorAt(x, z), z)
      box(g, 0x4c3a32, 0, 0.52, 0, 0.56, 0.48, 1.05)
      ball(g, 0x3b2c26, 0, 0.56, -0.58, 0.24, 0.22, 0.26)
      const legs = []
      for (const sx of [-0.2, 0.2]) {
        for (const sz of [-0.36, 0.36]) legs.push(cyl(g, 0x2c201b, sx, 0.22, sz, 0.06, 0.08, 0.44, 6))
      }
      this.animals.push({
        kind: 'boar',
        root: g,
        legs,
        vx: 0,
        vz: 0,
        dir: r(0, PI * 2),
        timer: r(1, 3),
        speed: 1.1,
        phase: r(0, 6),
        homeX: -72,
        homeZ: -135,
        leash: 32,
      })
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
      const { x, z } = pickDryPoint(r, -10, 10, 52, 88, 0, 72)
      const g = group(scene, x, floorAt(x, z), z)
      const isDog = i < 2
      box(g, isDog ? 0xc28a4f : 0xf4eee2, 0, isDog ? 0.42 : 0.24, 0, isDog ? 0.34 : 0.22, isDog ? 0.32 : 0.22, isDog ? 0.72 : 0.36)
      ball(g, isDog ? 0xb0763d : 0xfffaf0, 0, isDog ? 0.62 : 0.36, isDog ? -0.38 : -0.18, isDog ? 0.16 : 0.13)
      this.animals.push({
        kind: isDog ? 'dog' : 'rabbit',
        root: g,
        legs: [],
        dir: r(0, PI * 2),
        timer: r(1, 3),
        speed: isDog ? 1.8 : 1.2,
        phase: r(0, 6),
        homeX: 0,
        homeZ: 70,
        leash: 24,
      })
    }
  }

  _stepLand(a, p, spd, step) {
    // Try straight ahead, then probe side/reverse turns to avoid deep water & walls
    const offsets = [0, PI * 0.45, -PI * 0.45, PI * 0.85, -PI * 0.85, PI]
    for (let i = 0; i < offsets.length; i++) {
      const ang = a.dir + offsets[i]
      const nx = p.x + Math.sin(ang) * spd * step
      const nz = p.z + Math.cos(ang) * spd * step
      // Look slightly ahead so animals veer away before touching water
      const lx = p.x + Math.sin(ang) * Math.max(spd * step, 1.4)
      const lz = p.z + Math.cos(ang) * Math.max(spd * step, 1.4)
      if (isWalkableLand(nx, nz, DEEP_WATER_Y) && isWalkableLand(lx, lz, DEEP_WATER_Y)) {
        a.dir = ang
        p.x = nx
        p.z = nz
        if (i > 0) a.timer = Math.min(a.timer, 1.2)
        return true
      }
    }
    a.dir += PI * 0.5
    return false
  }

  update(dt, time, playerPos, game = null) {
    if (!playerPos || !Number.isFinite(playerPos.x) || !Number.isFinite(playerPos.z)) return
    const step = clamp(dt || 0, 0, 0.1)

    for (const a of this.animals) {
      if (a.kind === 'seagull') {
        a.angle += step * a.speed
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
      const fleeing = a.kind === 'deer' && dist < 11
      if (fleeing) {
        if (dist > 1e-4) a.dir = Math.atan2(p.x - playerPos.x, p.z - playerPos.z)
        spd = 6.2
      } else {
        a.timer -= step
        if (a.timer <= 0) {
          const homeD = Math.hypot(p.x - a.homeX, p.z - a.homeZ)
          if (homeD > a.leash) {
            // Gently steer back toward grazing territory
            a.dir = Math.atan2(a.homeX - p.x, a.homeZ - p.z) + (Math.random() - 0.5) * 0.6
          } else {
            a.dir += (Math.random() - 0.5) * 2.2
          }
          a.timer = 2 + Math.random() * 3
        }
      }

      const moved = this._stepLand(a, p, spd, step)
      // Safety push if optional world colliders are provided
      if (game?.westVillage?.collide) game.westVillage.collide(p)
      if (game?.castle?.collide) game.castle.collide(p)

      // Clamp gracefully if an animal ever ended up inside deep water
      if (floorAt(p.x, p.z) < DEEP_WATER_Y) {
        const backAng = Math.atan2(a.homeX - p.x, a.homeZ - p.z)
        p.x += Math.sin(backAng) * 4.0 * step
        p.z += Math.cos(backAng) * 4.0 * step
        a.dir = backAng
      }

      const hop = moved && (a.kind === 'rabbit' || spd > 4) ? Math.abs(Math.sin(time * 9 + a.phase)) * 0.32 : 0
      p.y = Math.max(floorAt(p.x, p.z), DEEP_WATER_Y) + hop
      a.root.rotation.y = a.dir + PI
      a.root.rotation.x = moved
        ? spd > 3
          ? Math.sin(time * 12 + a.phase) * 0.09
          : Math.sin(time * 2.2 + a.phase) * 0.04
        : damp(a.root.rotation.x, 0, 8, step)

      if (a.legs?.length) {
        if (moved) {
          const swing = spd > 3 ? 0.55 : 0.25
          const freq = spd > 3 ? 12 : 5
          a.legs.forEach((l, idx) => (l.rotation.x = Math.sin(time * freq + idx * PI + a.phase) * swing))
        } else {
          a.legs.forEach((l) => (l.rotation.x = damp(l.rotation.x, 0, 8, step)))
        }
      }
    }
  }

  dispose() {
    for (const a of this.animals) {
      if (a?.root) disposeObject(a.root)
    }
    this.animals.length = 0
  }
}
