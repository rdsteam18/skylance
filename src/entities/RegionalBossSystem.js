import * as T from 'three'
import { box, cyl, ball, group, glow, PI, V } from '../core/kit.js'
import { floorAt } from '../world/terrain.js'
import { BOSS_ARENAS } from '../world/WorldExpansion.js'

/**
 * Two live regional boss encounters inside the newly built arenas:
 *  1. Elder Moss-Back Boar (Sunken Timber Gorge, West):
 *     - Armored forest behemoth with glowing moss runes & ivory tusks
 *     - Telegraphed Charge Rush (dust burst) + Stomp Quake + Parryable Stun
 *  2. Abyssal Tide Weaver (Moonlit Sea Shrine, South-East):
 *     - Serpentine crystal guardian with orbiting cyan weak-point crystals
 *     - Expanding water/crystal shockwave rings + dynamic shrine glow shift
 */
export class RegionalBossSystem {
  bosses = []
  activeBoss = null

  constructor(scene) {
    this.scene = scene
    this._spawnBehemoth()
    this._spawnTideWeaver()
  }

  _spawnBehemoth() {
    const a = BOSS_ARENAS[1] // Sunken Timber Gorge
    const y = floorAt(a.x, a.z)
    const root = group(this.scene, a.x, y, a.z)
    // Heavy mossy torso
    box(root, 0x3b4834, 0, 1.55, 0, 2.35, 1.85, 3.6)
    // Moss ridge & glowing emerald runes
    box(root, 0x2d5e32, 0, 2.55, 0.2, 1.9, 0.48, 2.7)
    box(root, glow(0x62e66b, 3.0), 0, 2.72, -0.5, 0.85, 0.22, 0.85)
    box(root, glow(0x62e66b, 2.4), -0.9, 1.85, 0, 0.25, 0.35, 1.4)
    box(root, glow(0x62e66b, 2.4), 0.9, 1.85, 0, 0.25, 0.35, 1.4)
    // Head + menacing ivory tusks
    const head = group(root, 0, 1.65, -2.1)
    box(head, 0x30362a, 0, 0, 0, 1.55, 1.3, 1.45)
    for (const sx of [-0.52, 0.52]) {
      const tusk = cyl(head, 0xf2ead6, sx, -0.22, -0.9, 0.05, 0.18, 1.15, 8)
      tusk.rotation.x = 1.15
      ball(head, glow(0x88ff66, 3.8), sx * 0.8, 0.28, -0.74, 0.12)
    }
    const legs = []
    for (const sx of [-0.88, 0.88]) {
      for (const sz of [-1.2, 1.2]) {
        legs.push(cyl(root, 0x2b2924, sx, 0.6, sz, 0.24, 0.32, 1.2, 8))
      }
    }
    // Telegraph warning aura
    const aura = new T.Mesh(
      new T.RingGeometry(1.8, 2.6, 28),
      new T.MeshBasicMaterial({ color: 0x62e66b, side: T.DoubleSide, transparent: true, opacity: 0, depthWrite: false }),
    )
    aura.rotation.x = -PI * 0.5
    aura.position.y = 0.08
    root.add(aura)

    this.bosses.push({
      id: 'behemoth',
      name: 'ELDER MOSS-BACK BOAR',
      arena: a,
      root,
      head,
      legs,
      aura,
      hp: 360,
      max: 360,
      stagger: 0,
      phase: 'idle',
      timer: 1.8,
      chargeDir: V(),
      alive: true,
      color: 0x62e66b,
      hitFlash: 0,
      attackType: 'charge',
    })
  }

  _spawnTideWeaver() {
    const a = BOSS_ARENAS[2] // Moonlit Sea Shrine
    const y = floorAt(a.x, a.z)
    const root = group(this.scene, a.x, y, a.z)
    // Tall crystalline guardian body
    cyl(root, 0x163952, 0, 2.2, 0, 1.05, 1.6, 4.4, 10)
    box(root, glow(0x38d9ff, 3.4), 0, 2.8, -0.95, 0.85, 1.15, 0.35)
    // Crowned serpentine head
    const head = group(root, 0, 4.8, 0)
    ball(head, 0x1d4e6e, 0, 0, 0, 0.72, 0.68, 0.95)
    for (const sx of [-0.28, 0.28]) ball(head, glow(0x52f2ff, 4.0), sx, 0.12, -0.68, 0.11)
    // Orbiting weak-point crystals
    const crystals = []
    for (let i = 0; i < 4; i++) {
      const c = box(root, glow(0x38d9ff, 3.2), 0, 2.6, 0, 0.42, 1.1, 0.42)
      c.rotation.z = PI * 0.25
      crystals.push(c)
    }
    // Expanding water/crystal wave ring
    const wave = new T.Mesh(
      new T.RingGeometry(1.4, 2.2, 36),
      new T.MeshBasicMaterial({ color: 0x38d9ff, side: T.DoubleSide, transparent: true, opacity: 0, depthWrite: false }),
    )
    wave.rotation.x = -PI * 0.5
    wave.position.y = 0.12
    root.add(wave)

    const light = new T.PointLight(0x38d9ff, 0, 32)
    light.position.set(0, 5.2, 0)
    root.add(light)

    this.bosses.push({
      id: 'tideweaver',
      name: 'ABYSSAL TIDE WEAVER',
      arena: a,
      root,
      head,
      crystals,
      wave,
      light,
      hp: 420,
      max: 420,
      stagger: 0,
      phase: 'idle',
      timer: 2.0,
      alive: true,
      color: 0x38d9ff,
      hitFlash: 0,
      waveRadius: 0,
      waveHit: false,
      attackType: 'wave',
    })
  }

  update(dt, time, game) {
    const pos = game.pos
    this.activeBoss = null

    for (const b of this.bosses) {
      if (!b.alive) continue
      const p = b.root.position
      const d = Math.hypot(pos.x - p.x, pos.z - p.z)
      const dx = (pos.x - p.x) / Math.max(0.01, d)
      const dz = (pos.z - p.z) / Math.max(0.01, d)

      // Hit flash decay
      if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt)

      // Idle visual animations
      if (b.id === 'behemoth') {
        b.head.position.y = 1.65 + Math.sin(time * 2.4) * 0.08
      } else {
        b.head.position.y = 4.8 + Math.sin(time * 2.8) * 0.22
        b.crystals.forEach((c, i) => {
          const ang = time * (b.phase === 'wind' ? 3.8 : 1.5) + (i / 4) * PI * 2
          c.position.set(Math.cos(ang) * 2.4, 2.5 + Math.sin(time * 3 + i) * 0.35, Math.sin(ang) * 2.4)
          c.rotation.y = ang
        })
        if (b.light) b.light.intensity = d < 36 ? 2.6 + Math.sin(time * 4) * 0.8 : 0.6
      }

      if (d > 42) {
        b.phase = 'idle'
        continue
      }

      this.activeBoss = b
      b.timer -= dt
      if (b.stagger >= 100 && b.phase !== 'stagger') {
        b.phase = 'stagger'
        b.timer = 3.2
        b.stagger = 0
        game.say?.(`${b.name} is STAGGERED! Deal 2× damage!`, 2.5)
      }

      if (b.phase === 'stagger') {
        if (b.timer <= 0) b.phase = 'idle'
        continue
      }

      if (b.phase === 'idle') {
        b.root.rotation.y = Math.atan2(-dx, -dz)
        if (b.id === 'behemoth' && d > 5.5) {
          p.x += dx * 2.4 * dt
          p.z += dz * 2.4 * dt
          p.y = floorAt(p.x, p.z)
          b.legs.forEach((l, i) => (l.rotation.x = Math.sin(time * 6 + i * PI) * 0.35))
        }
        if (b.timer <= 0) {
          b.phase = 'wind'
          b.timer = 1.05
          b.chargeDir.set(dx, 0, dz)
          b.waveRadius = 1.5
          b.waveHit = false
        }
      } else if (b.phase === 'wind') {
        // Telegraph aura pulses brightly
        const pulse = 0.45 + Math.sin(time * 24) * 0.35
        if (b.aura) b.aura.material.opacity = pulse
        if (b.wave) {
          b.wave.material.opacity = pulse * 0.7
          b.wave.scale.setScalar(1.2)
        }
        b.root.rotation.y = Math.atan2(-b.chargeDir.x, -b.chargeDir.z)
        if (b.timer <= 0) {
          b.phase = 'strike'
          b.timer = b.id === 'behemoth' ? 0.85 : 1.1
          if (b.id === 'behemoth') {
            game.vfx?.emitImpactBurst?.(p, b.chargeDir, 18)
          }
          game.sound?.play?.('burst')
        }
      } else if (b.phase === 'strike') {
        if (b.id === 'behemoth') {
          p.x += b.chargeDir.x * 16.5 * dt
          p.z += b.chargeDir.z * 16.5 * dt
          // Keep inside gorge arena
          const ax = p.x - b.arena.x,
            az = p.z - b.arena.z
          const ad = Math.hypot(ax, az)
          if (ad > 16) {
            p.x = b.arena.x + (ax / ad) * 16
            p.z = b.arena.z + (az / ad) * 16
          }
          p.y = floorAt(p.x, p.z)
          if (d < 3.4) {
            this._hitPlayer(b, game, 22, dx, dz)
            b.timer = 0
          }
        } else {
          // Expanding crystal tide wave
          b.waveRadius += dt * 14.5
          if (b.wave) {
            b.wave.scale.setScalar(b.waveRadius * 0.52)
            b.wave.material.opacity = Math.max(0, 1 - b.waveRadius / 19)
          }
          if (!b.waveHit && Math.abs(d - b.waveRadius) < 1.8 && pos.y - p.y < 1.6) {
            b.waveHit = true
            this._hitPlayer(b, game, 20, dx, dz)
          }
        }
        if (b.timer <= 0) {
          b.phase = 'idle'
          b.timer = 2.2
          if (b.aura) b.aura.material.opacity = 0
          if (b.wave) b.wave.material.opacity = 0
        }
      }
    }
  }

  _hitPlayer(b, game, dmg, dx, dz) {
    if (game.a.guard > 0) {
      game.sound?.play?.('parry')
      b.stagger += 45
      game.hitStop = 0.08
      game.fx?.flash?.(game.pos, 0x35fff3)
      game.dmgPopup?.(game.pos, 'PARRY!', 'parry')
      game.say?.('Perfect parry! Boss staggered!', 2.0)
      return
    }
    if (game.a.dodge > 0) return
    game.hp = Math.max(1, game.hp - dmg)
    game.sound?.play?.('hit')
    game.dmgPopup?.(game.pos, '-' + dmg, 'hurt')
    game.pos.x += dx * 2.2
    game.pos.z += dz * 2.2
    game.cam.shake = 0.4
  }

  damageNearby(pos, range, dmg, stagger, game) {
    for (const b of this.bosses) {
      if (!b.alive) continue
      const p = b.root.position
      const d = Math.hypot(p.x - pos.x, p.z - pos.z)
      if (d > range + 2.8) continue
      const crit = b.phase === 'stagger'
      const dealt = Math.round(dmg * (crit ? 2 : 1))
      b.hp -= dealt
      b.stagger += stagger
      b.hitFlash = 0.16
      game.hitStop = 0.055
      game.sound?.play?.('clang')
      game.vfx?.emitImpactBurst?.(p, { x: (p.x - pos.x) / Math.max(0.01, d), z: (p.z - pos.z) / Math.max(0.01, d) }, 16)
      game.dmgPopup?.(V(p.x, p.y + 2.4, p.z), crit ? dealt + '!' : String(dealt), crit ? 'crit' : 'hit')
      if (b.hp <= 0) {
        b.alive = false
        b.root.visible = false
        game.a.souls++
        game.shards += 12
        game.hp = game.maxHp
        if (game.parts) game.parts.crystalCore = (game.parts.crystalCore || 0) + 1
        game.sound?.play?.('burst')
        game.vfx?.emitSparks?.(p, 28, b.color)
        game.say?.(`${b.name} defeated! +1 Vorpal Soul, +12 Shards, +1 Crystal Core!`, 6)
        game.save?.()
      }
    }
  }

  dispose() {
    for (const b of this.bosses) {
      b.root.removeFromParent()
    }
    this.bosses.length = 0
  }
}
