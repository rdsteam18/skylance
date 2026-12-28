import * as T from 'three'
import { box, cyl, ball, group, glow, PI, V } from '../core/kit.js'
import { floorAt } from '../world/terrain.js'
import { BOSS_ARENAS } from '../world/WorldExpansion.js'

/**
 * Multi-phase Act 2 Climax Boss: **Abyssal Tide Weaver** (Moonlit Sea Shrine)
 */
export class BossSystem {
  hp = 520
  max = 520
  stagger = 0
  phase = 'idle'
  move = 'slash'
  timer = 2.0
  alive = true
  waveRadius = 0
  waveHit = false
  lungeDir = V()
  name = 'ABYSSAL TIDE WEAVER'

  constructor(scene) {
    this.scene = scene
    const a = BOSS_ARENAS[2]
    this.arena = a
    const y = floorAt(a.x, a.z)
    this.root = group(scene, a.x, y, a.z)

    const armorMat = new T.MeshPhysicalMaterial({
      color: 0x10283d,
      metalness: 0.85,
      roughness: 0.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    })
    const cyanFin = glow(0x38e8ff, 3.2)

    cyl(this.root, armorMat, 0, 2.35, 0, 0.95, 1.45, 4.7, 10)
    for (const sx of [-1.25, 1.25]) {
      const fin = box(this.root, cyanFin, sx, 3.35, 0.55, 0.14, 1.9, 1.1)
      fin.rotation.z = sx > 0 ? -0.45 : 0.45
    }
    this.cape = box(this.root, glow(0x1db8d8, 1.8), 0, 2.6, 1.25, 2.1, 3.4, 0.12)
    this.cape.rotation.x = 0.18

    this.head = group(this.root, 0, 5.1, 0)
    ball(this.head, armorMat, 0, 0, 0, 0.78, 0.72, 0.95)
    this.visorMat = new T.MeshStandardMaterial({
      color: 0x4ef6ff,
      emissive: 0x38e8ff,
      emissiveIntensity: 3.8,
    })
    this.visor = new T.Mesh(new T.BoxGeometry(0.92, 0.22, 0.25), this.visorMat)
    this.visor.position.set(0, 0.05, -0.78)
    this.head.add(this.visor)

    this.halberd = group(this.root, 1.55, 2.8, -0.4)
    cyl(this.halberd, armorMat, 0, 0, -0.8, 0.09, 0.09, 5.6, 8).rotation.x = PI * 0.5
    box(this.halberd, cyanFin, -0.35, 0, -3.55, 0.18, 0.55, 1.35)
    box(this.halberd, cyanFin, 0.35, 0, -3.55, 0.18, 0.55, 1.35)

    this.wave = new T.Mesh(
      new T.RingGeometry(1.5, 2.5, 40),
      new T.MeshBasicMaterial({ color: 0x38e8ff, side: T.DoubleSide, transparent: true, opacity: 0, depthWrite: false }),
    )
    this.wave.rotation.x = -PI * 0.5
    this.wave.position.y = 0.14
    this.root.add(this.wave)

    this.light = new T.PointLight(0x38d9ff, 1.2, 34)
    this.light.position.set(0, 5.5, 0)
    this.root.add(this.light)
  }

  get phase2() {
    return this.hp < this.max * 0.5
  }

  update(dt, time, game) {
    if (!this.alive) return false
    const pos = game.pos
    const p = this.root.position
    const d = Math.hypot(pos.x - p.x, pos.z - p.z)
    const dx = (pos.x - p.x) / Math.max(0.01, d)
    const dz = (pos.z - p.z) / Math.max(0.01, d)

    this.head.position.y = 5.1 + Math.sin(time * 2.6) * 0.18
    this.cape.rotation.x = 0.18 + Math.sin(time * 3.8) * 0.14
    this.light.intensity = d < 38 ? (this.phase2 ? 3.8 : 2.6) + Math.sin(time * 5) * 0.8 : 0.8

    if (d > 44) {
      this.phase = 'idle'
      return false
    }

    this.timer -= dt
    if (this.stagger >= 100 && this.phase !== 'stagger') {
      this.phase = 'stagger'
      this.timer = 3.5
      this.stagger = 0
      game.say?.('Tide Weaver STAGGERED! Unleash twin-blade combos!', 2.5)
    }

    if (this.phase === 'stagger') {
      this.visorMat.emissive.setHex(0xffd54f)
      if (this.timer <= 0) {
        this.phase = 'idle'
        this.visorMat.emissive.setHex(0x38e8ff)
      }
      return true
    }

    if (this.phase === 'idle') {
      this.root.rotation.y = Math.atan2(-dx, -dz)
      this.halberd.rotation.y = Math.sin(time * 1.8) * 0.18
      this.wave.material.opacity = 0
      this.visorMat.emissive.setHex(0x38e8ff)
      if (this.timer <= 0) {
        const r = Math.random()
        this.move = this.phase2 && r < 0.38 ? 'lunge' : r < 0.7 ? 'wave' : 'slash'
        this.phase = 'wind'
        this.timer = this.move === 'lunge' ? 0.95 : 1.05
        this.lungeDir.set(dx, 0, dz)
        this.waveRadius = 1.6
        this.waveHit = false
      }
    } else if (this.phase === 'wind') {
      this.visorMat.emissive.setHex(this.move === 'lunge' ? 0xff9f1c : 0x62f8ff)
      this.halberd.rotation.x = -0.55
      if (this.timer <= 0) {
        this.phase = 'strike'
        this.timer = this.move === 'wave' ? 1.15 : 0.75
        this.halberd.rotation.x = 0.25
        game.sound?.play?.('burst')
        if (this.move === 'slash') game.polish?.spawnSlash?.(p, this.root.rotation.y, 0x38e8ff, 0.2)
      }
    } else if (this.phase === 'strike') {
      if (this.move === 'wave') {
        this.waveRadius += dt * 15.5
        this.wave.scale.setScalar(this.waveRadius * 0.5)
        this.wave.material.opacity = Math.max(0, 1 - this.waveRadius / 20)
        if (!this.waveHit && Math.abs(d - this.waveRadius) < 1.9 && pos.y - p.y < 1.7) {
          this.waveHit = true
          this._hitPlayer(game, 22, dx, dz, false)
        }
      } else if (this.move === 'lunge') {
        p.x += this.lungeDir.x * 20 * dt
        p.z += this.lungeDir.z * 20 * dt
        const ax = p.x - this.arena.x,
          az = p.z - this.arena.z
        const ad = Math.hypot(ax, az)
        if (ad > 16) {
          p.x = this.arena.x + (ax / ad) * 16
          p.z = this.arena.z + (az / ad) * 16
        }
        p.y = floorAt(p.x, p.z)
        if (d < 3.6) {
          this._hitPlayer(game, 26, dx, dz, true)
          this.timer = 0
        }
      } else if (d < 6.2 && this.timer < 0.45 && this.timer > 0.35) {
        this._hitPlayer(game, 18, dx, dz, true)
      }
      if (this.timer <= 0) {
        this.phase = 'idle'
        this.timer = this.phase2 ? 1.55 : 2.15
        this.halberd.rotation.x = 0
        this.wave.material.opacity = 0
      }
    }
    return true
  }

  _hitPlayer(game, dmg, dx, dz, parryable) {
    if (parryable && game.a.guard > 0) {
      game.sound?.play?.('parry')
      this.stagger += 55
      game.hitStop = 0.085
      game.fx?.flash?.(game.pos, 0x35fff3)
      game.dmgPopup?.(game.pos, 'PARRY!', 'parry')
      game.say?.('Perfect parry against the Tidal Halberd!', 2.0)
      return
    }
    if (game.a.dodge > 0) return
    game.hp = Math.max(1, game.hp - dmg)
    game.sound?.play?.('hit')
    game.dmgPopup?.(game.pos, '-' + dmg, 'hurt')
    game.pos.x += dx * 2.4
    game.pos.z += dz * 2.4
    game.cam.shake = 0.45
  }

  damageNearby(pos, range, dmg, stagger, game) {
    if (!this.alive) return
    const p = this.root.position
    const d = Math.hypot(p.x - pos.x, p.z - pos.z)
    if (d > range + 3.0) return
    const crit = this.phase === 'stagger'
    const dealt = Math.round(dmg * (crit ? 2.1 : 1))
    this.hp -= dealt
    this.stagger += stagger
    game.hitStop = 0.055
    game.sound?.play?.('clang')
    game.vfx?.emitImpactBurst?.(p, { x: (p.x - pos.x) / Math.max(0.01, d), z: (p.z - pos.z) / Math.max(0.01, d) }, 18)
    game.dmgPopup?.(V(p.x, p.y + 3.2, p.z), crit ? dealt + '!' : String(dealt), crit ? 'crit' : 'hit')
    if (this.hp <= 0) {
      this.alive = false
      this.root.visible = false
      this.light.intensity = 0
      game.vfx?.emitSparks?.(p, 36, 0x38e8ff)
      game.sound?.play?.('burst')
    }
  }

  dispose() {
    this.root.removeFromParent()
  }
}

/**
 * Act 3 Grand Finale Colossus Boss: **Lycagon the Nightslayer** (Rabituza Sky Citadel)
 *  - Massive 4.5m obsidian-black armored wolf with glowing crimson-cyan eyes
 *  - Twin spectral shoulder shadow-blades
 *  - Phase 1: Shadow Claw Combo + Eclipse Howl Shockwave
 *  - Phase 2 (< 50% HP "Phantom Pack"): Spawns 2 translucent mirage clones + amber Fang Lunge
 *    (Parrying the real lunge shatters all clones and stuns Lycagon for 4.0s!)
 */
export class LycagonBoss {
  hp = 680
  max = 680
  stagger = 0
  phase = 'idle'
  move = 'claw' // claw | howl | lunge
  timer = 1.8
  alive = true
  waveRadius = 0
  waveHit = false
  lungeDir = V()
  clones = []
  name = 'LYCAGON THE NIGHTSLAYER'

  constructor(scene) {
    this.scene = scene
    const a = BOSS_ARENAS[3] // Rabituza Sky Citadel
    this.arena = a
    const y = floorAt(a.x, a.z) + 1.0
    this.root = group(scene, a.x, y, a.z)

    const fur = new T.MeshStandardMaterial({ color: 0x100e17, roughness: 0.72, metalness: 0.25 })
    const armor = new T.MeshPhysicalMaterial({ color: 0x3a3b4c, metalness: 0.9, roughness: 0.22, clearcoat: 0.85 })
    // 4.5m sleek armored wolf body
    box(this.root, fur, 0, 1.85, 0, 1.65, 1.45, 4.5)
    box(this.root, armor, 0, 2.38, -0.4, 1.78, 0.55, 2.6)
    // Twin spectral shadow-blades mounted on shoulders
    for (const sx of [-1.15, 1.15]) {
      const blade = box(this.root, glow(0xd946ef, 3.4), sx, 2.95, -0.6, 0.14, 1.6, 0.48)
      blade.rotation.x = 0.55
      blade.rotation.z = sx > 0 ? -0.35 : 0.35
    }
    this.head = group(this.root, 0, 2.45, -2.55)
    box(this.head, fur, 0, 0, 0, 1.15, 0.95, 1.45)
    this.eyeMat = new T.MeshStandardMaterial({ color: 0xff2c6a, emissive: 0xff2c6a, emissiveIntensity: 4.2 })
    for (const sx of [-0.36, 0.36]) {
      const eye = new T.Mesh(new T.SphereGeometry(0.14, 8, 8), this.eyeMat)
      eye.position.set(sx, 0.16, -0.72)
      this.head.add(eye)
    }
    this.legs = []
    for (const sx of [-0.62, 0.62]) {
      for (const sz of [-1.55, 1.55]) this.legs.push(cyl(this.root, fur, sx, 0.85, sz, 0.2, 0.28, 1.7, 8))
    }
    // Expanding Eclipse Howl shockwave ring
    this.wave = new T.Mesh(
      new T.RingGeometry(1.6, 2.7, 42),
      new T.MeshBasicMaterial({ color: 0xd946ef, side: T.DoubleSide, transparent: true, opacity: 0, depthWrite: false }),
    )
    this.wave.rotation.x = -PI * 0.5
    this.wave.position.y = 0.16
    this.root.add(this.wave)
    this.light = new T.PointLight(0xd946ef, 1.5, 42)
    this.light.position.set(0, 4.5, 0)
    this.root.add(this.light)

    // Pre-build 2 translucent mirage clones for Phase 2 ("Phantom Pack")
    const cloneMat = new T.MeshBasicMaterial({ color: 0xd946ef, transparent: true, opacity: 0.42, wireframe: true })
    for (let i = 0; i < 2; i++) {
      const cg = group(scene, a.x, y, a.z)
      box(cg, cloneMat, 0, 1.85, 0, 1.6, 1.4, 4.2)
      cg.visible = false
      this.clones.push(cg)
    }
  }

  get phase2() {
    return this.hp < this.max * 0.5
  }

  update(dt, time, game) {
    if (!this.alive) return false
    const pos = game.pos
    const p = this.root.position
    const d = Math.hypot(pos.x - p.x, pos.z - p.z)
    const dx = (pos.x - p.x) / Math.max(0.01, d)
    const dz = (pos.z - p.z) / Math.max(0.01, d)

    this.head.position.y = 2.45 + Math.sin(time * 3.2) * 0.12
    this.light.intensity = d < 46 ? (this.phase2 ? 4.2 : 2.5) + Math.sin(time * 6) * 0.9 : 0.8

    if (d > 48) {
      this.phase = 'idle'
      return false
    }

    this.timer -= dt
    if (this.stagger >= 100 && this.phase !== 'stagger') {
      this.phase = 'stagger'
      this.timer = 4.0
      this.stagger = 0
      this.clones.forEach((c) => (c.visible = false))
      game.say?.('Lycagon STAGGERED for 4s! Mirage clones shattered!', 2.5)
    }

    if (this.phase === 'stagger') {
      this.eyeMat.emissive.setHex(0xffd54f)
      if (this.timer <= 0) {
        this.phase = 'idle'
        this.eyeMat.emissive.setHex(0xff2c6a)
      }
      return true
    }

    if (this.phase === 'idle') {
      this.root.rotation.y = Math.atan2(-dx, -dz)
      this.eyeMat.emissive.setHex(0xff2c6a)
      this.wave.material.opacity = 0
      if (d > 6.0) {
        p.x += dx * (this.phase2 ? 7.2 : 5.2) * dt
        p.z += dz * (this.phase2 ? 7.2 : 5.2) * dt
        p.y = floorAt(p.x, p.z) + 1.0
        this.legs.forEach((l, i) => (l.rotation.x = Math.sin(time * 10 + i * PI) * 0.45))
      }
      if (this.timer <= 0) {
        const r = Math.random()
        this.move = this.phase2 && r < 0.45 ? 'lunge' : r < 0.72 ? 'howl' : 'claw'
        this.phase = 'wind'
        this.timer = this.move === 'lunge' ? 0.9 : 0.95
        this.lungeDir.set(dx, 0, dz)
        this.waveRadius = 1.6
        this.waveHit = false
        if (this.move === 'lunge') {
          // Spawn flanking shadow mirage clones
          this.clones.forEach((c, i) => {
            const side = i === 0 ? -1 : 1
            c.position.set(p.x + -dz * side * 4.5, p.y, p.z + dx * side * 4.5)
            c.rotation.y = this.root.rotation.y
            c.visible = true
          })
        }
      }
    } else if (this.phase === 'wind') {
      this.eyeMat.emissive.setHex(this.move === 'lunge' ? 0xffa624 : 0xff2c6a)
      if (this.timer <= 0) {
        this.phase = 'strike'
        this.timer = this.move === 'howl' ? 1.15 : 0.7
        game.sound?.play?.('burst')
        if (this.move === 'claw') game.polish?.spawnSlash?.(p, this.root.rotation.y, 0xd946ef, -0.25)
      }
    } else if (this.phase === 'strike') {
      if (this.move === 'howl') {
        this.waveRadius += dt * 17
        this.wave.scale.setScalar(this.waveRadius * 0.48)
        this.wave.material.opacity = Math.max(0, 1 - this.waveRadius / 22)
        if (!this.waveHit && Math.abs(d - this.waveRadius) < 2.0 && pos.y - p.y < 1.8) {
          this.waveHit = true
          this._hitPlayer(game, 24, dx, dz, false)
        }
      } else if (this.move === 'lunge') {
        p.x += this.lungeDir.x * 24 * dt
        p.z += this.lungeDir.z * 24 * dt
        this.clones.forEach((c) => {
          c.position.x += this.lungeDir.x * 24 * dt
          c.position.z += this.lungeDir.z * 24 * dt
        })
        const ax = p.x - this.arena.x,
          az = p.z - this.arena.z
        const ad = Math.hypot(ax, az)
        if (ad > 19) {
          p.x = this.arena.x + (ax / ad) * 19
          p.z = this.arena.z + (az / ad) * 19
        }
        p.y = floorAt(p.x, p.z) + 1.0
        if (d < 4.0) {
          this._hitPlayer(game, 28, dx, dz, true)
          this.timer = 0
        }
      } else if (d < 6.4 && this.timer < 0.42 && this.timer > 0.3) {
        this._hitPlayer(game, 20, dx, dz, true)
      }
      if (this.timer <= 0) {
        this.phase = 'idle'
        this.timer = this.phase2 ? 1.35 : 1.95
        this.clones.forEach((c) => (c.visible = false))
        this.wave.material.opacity = 0
      }
    }
    return true
  }

  _hitPlayer(game, dmg, dx, dz, parryable) {
    if (parryable && game.a.guard > 0) {
      game.sound?.play?.('parry')
      this.stagger += 60
      this.clones.forEach((c) => (c.visible = false))
      game.hitStop = 0.09
      game.fx?.flash?.(game.pos, 0xffd54f)
      game.dmgPopup?.(game.pos, 'PARRY!', 'parry')
      game.say?.('Perfect parry! Lycagon’s shadow lunge broken!', 2.2)
      return
    }
    if (game.a.dodge > 0) return
    game.hp = Math.max(1, game.hp - dmg)
    game.sound?.play?.('hit')
    game.dmgPopup?.(game.pos, '-' + dmg, 'hurt')
    game.pos.x += dx * 2.6
    game.pos.z += dz * 2.6
    game.cam.shake = 0.5
  }

  damageNearby(pos, range, dmg, stagger, game) {
    if (!this.alive) return
    const p = this.root.position
    const d = Math.hypot(p.x - pos.x, p.z - pos.z)
    if (d > range + 3.4) return
    const crit = this.phase === 'stagger'
    const dealt = Math.round(dmg * (crit ? 2.2 : 1))
    this.hp -= dealt
    this.stagger += stagger
    game.hitStop = 0.06
    game.sound?.play?.('clang')
    game.vfx?.emitImpactBurst?.(p, { x: (p.x - pos.x) / Math.max(0.01, d), z: (p.z - pos.z) / Math.max(0.01, d) }, 22)
    game.dmgPopup?.(V(p.x, p.y + 3.4, p.z), crit ? dealt + '!' : String(dealt), crit ? 'crit' : 'hit')
    if (this.hp <= 0) {
      this.alive = false
      this.root.visible = false
      this.clones.forEach((c) => (c.visible = false))
      this.light.intensity = 0
      game.vfx?.emitSparks?.(p, 44, 0xffd54f)
      game.sound?.play?.('burst')
    }
  }

  dispose() {
    this.root.removeFromParent()
    this.clones.forEach((c) => c.removeFromParent())
  }
}
