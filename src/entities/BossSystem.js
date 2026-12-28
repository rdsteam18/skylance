import * as T from 'three'
import { box, cyl, ball, group, glow, PI, V, clamp, damp } from '../core/kit.js'
import { floorAt } from '../world/terrain.js'
import { BOSS_ARENAS } from '../world/WorldExpansion.js'
import { disposeObject } from '../stability/dispose.mjs'

/**
 * Multi-phase Act 2 Climax Boss: **Abyssal Tide Weaver** (Moonlit Sea Shrine)
 * Clamped firmly to the raised dry deck (y = 0.2, radius <= 11.5m inside pillars)
 * so it can NEVER lunge off into the surrounding -8m deep sea.
 */
export class BossSystem {
  hp = 520
  max = 520
  stagger = 0
  phase = 'idle' // idle | wind | strike | recover | stagger
  move = 'slash'
  timer = 2.0
  alive = true
  waveRadius = 0
  waveHit = false
  attackHit = false
  hitFlash = 0
  lungeDir = V(0, 0, -1)
  name = 'ABYSSAL TIDE WEAVER'

  constructor(scene) {
    this.scene = scene
    const a = BOSS_ARENAS[2] // Moonlit Sea Shrine (88, -260)
    this.arena = a
    const rawY = floorAt(a.x, a.z)
    this.deckY = rawY > -0.5 ? rawY : 0.2
    this.maxRadius = 11.5 // Inside 14.3m deck drop-off and 13.5m pillar ring
    this.root = group(scene, a.x, this.deckY, a.z)

    this.armorMat = new T.MeshPhysicalMaterial({
      color: 0x10283d,
      metalness: 0.85,
      roughness: 0.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    })
    const cyanFin = glow(0x38e8ff, 3.2)

    cyl(this.root, this.armorMat, 0, 2.35, 0, 0.95, 1.45, 4.7, 10)
    for (const sx of [-1.25, 1.25]) {
      const fin = box(this.root, cyanFin, sx, 3.35, 0.55, 0.14, 1.9, 1.1)
      fin.rotation.z = sx > 0 ? -0.45 : 0.45
    }
    this.cape = box(this.root, glow(0x1db8d8, 1.8), 0, 2.6, 1.25, 2.1, 3.4, 0.12)
    this.cape.rotation.x = 0.18

    this.head = group(this.root, 0, 5.1, 0)
    ball(this.head, this.armorMat, 0, 0, 0, 0.78, 0.72, 0.95)
    this.visorMat = new T.MeshStandardMaterial({
      color: 0x4ef6ff,
      emissive: 0x38e8ff,
      emissiveIntensity: 3.8,
    })
    this.visor = new T.Mesh(new T.BoxGeometry(0.92, 0.22, 0.25), this.visorMat)
    this.visor.position.set(0, 0.05, -0.78)
    this.head.add(this.visor)

    this.halberd = group(this.root, 1.55, 2.8, -0.4)
    cyl(this.halberd, this.armorMat, 0, 0, -0.8, 0.09, 0.09, 5.6, 8).rotation.x = PI * 0.5
    box(this.halberd, cyanFin, -0.35, 0, -3.55, 0.18, 0.55, 1.35)
    box(this.halberd, cyanFin, 0.35, 0, -3.55, 0.18, 0.55, 1.35)

    // Expanding shockwave ring (mean radius = 2.0)
    this.wave = new T.Mesh(
      new T.RingGeometry(1.55, 2.45, 40),
      new T.MeshBasicMaterial({ color: 0x38e8ff, side: T.DoubleSide, transparent: true, opacity: 0, depthWrite: false }),
    )
    this.wave.rotation.x = -PI * 0.5
    this.wave.position.y = 0.14
    this.root.add(this.wave)

    // Ground attack telegraph ring
    this.telegraphMat = new T.MeshBasicMaterial({
      color: 0x38e8ff,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
    this.telegraph = new T.Mesh(new T.RingGeometry(1.8, 2.9, 32), this.telegraphMat)
    this.telegraph.rotation.x = -PI * 0.5
    this.telegraph.position.y = 0.11
    this.root.add(this.telegraph)

    this.light = new T.PointLight(0x38d9ff, 1.2, 34)
    this.light.position.set(0, 5.5, 0)
    this.root.add(this.light)
  }

  get phase2() {
    return this.hp < this.max * 0.5
  }

  _clampToDeck() {
    const p = this.root.position
    const ax = p.x - this.arena.x
    const az = p.z - this.arena.z
    const ad = Math.hypot(ax, az)
    if (ad > this.maxRadius && ad > 1e-4) {
      p.x = this.arena.x + (ax / ad) * this.maxRadius
      p.z = this.arena.z + (az / ad) * this.maxRadius
    }
    p.y = this.deckY
  }

  update(dt, time, game) {
    if (!this.alive || !game?.pos) return false
    const step = clamp(dt || 0, 0, 0.1)
    const pos = game.pos
    if (!Number.isFinite(pos.x) || !Number.isFinite(pos.z)) return false

    const p = this.root.position
    this._clampToDeck()

    const rawDx = pos.x - p.x
    const rawDz = pos.z - p.z
    const d = Math.hypot(rawDx, rawDz)
    const dx = d > 1e-4 ? rawDx / d : 0
    const dz = d > 1e-4 ? rawDz / d : 1
    const targetYaw = d > 1e-4 ? Math.atan2(-rawDx, -rawDz) : this.root.rotation.y

    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - step)
      this.armorMat.emissive.setHex(0x88f4ff)
      this.armorMat.emissiveIntensity = this.hitFlash * 5.0
    } else {
      this.armorMat.emissive.setHex(0x000000)
      this.armorMat.emissiveIntensity = 0
    }

    const headTargetY = this.phase === 'stagger' ? 4.35 : 5.1 + Math.sin(time * 2.6) * 0.18
    this.head.position.y = damp(this.head.position.y, headTargetY, 9, step)
    this.cape.rotation.x = 0.18 + Math.sin(time * 3.8) * 0.14
    this.light.intensity = d < 38 ? (this.phase2 ? 3.8 : 2.6) + Math.sin(time * 5) * 0.8 : 0.8

    if (d > 44) {
      this.phase = 'idle'
      this.wave.material.opacity = damp(this.wave.material.opacity, 0, 8, step)
      this.telegraphMat.opacity = damp(this.telegraphMat.opacity, 0, 8, step)
      this.halberd.rotation.x = damp(this.halberd.rotation.x, 0, 6, step)
      return false
    }

    this.timer -= step
    if (this.stagger >= 100 && this.phase !== 'stagger') {
      this.phase = 'stagger'
      this.timer = 3.5
      this.stagger = 0
      this.wave.material.opacity = 0
      game.say?.('Tide Weaver STAGGERED! Unleash twin-blade combos!', 2.5)
    }

    if (this.phase === 'stagger') {
      this.visorMat.emissive.setHex(0xffd54f)
      this.telegraphMat.color.setHex(0xffd54f)
      this.telegraphMat.opacity = 0.28 + Math.sin(time * 7) * 0.12
      this.halberd.rotation.x = damp(this.halberd.rotation.x, 0.55, 8, step)
      this.root.scale.y = damp(this.root.scale.y, 0.9, 8, step)
      if (this.timer <= 0) {
        this.phase = 'idle'
        this.timer = 1.0
        this.visorMat.emissive.setHex(0x38e8ff)
      }
      return true
    }

    this.root.scale.y = damp(this.root.scale.y, this.phase === 'wind' ? 0.95 : 1, 9, step)

    if (this.phase === 'idle') {
      this.root.rotation.y = targetYaw
      this.halberd.rotation.x = damp(this.halberd.rotation.x, 0, 7, step)
      this.halberd.rotation.y = Math.sin(time * 1.8) * 0.18
      this.wave.material.opacity = damp(this.wave.material.opacity, 0, 10, step)
      this.telegraphMat.opacity = damp(this.telegraphMat.opacity, 0, 10, step)
      this.visorMat.emissive.setHex(0x38e8ff)
      // Gentle repositioning toward player while staying strictly on the dry shrine deck
      if (d > 5.2 && d < 22) {
        p.x += dx * (this.phase2 ? 2.8 : 2.0) * step
        p.z += dz * (this.phase2 ? 2.8 : 2.0) * step
        this._clampToDeck()
      }
      if (this.timer <= 0) {
        const r = Math.random()
        this.move = this.phase2 && r < 0.38 ? 'lunge' : r < 0.7 ? 'wave' : 'slash'
        this.phase = 'wind'
        this.timer = this.move === 'lunge' ? 0.95 : 1.05
        this.lungeDir.set(dx, 0, dz)
        this.waveRadius = 1.6
        this.waveHit = false
        this.attackHit = false
      }
    } else if (this.phase === 'wind') {
      const parryFlash = this.timer < 0.56
      const teleHex = parryFlash && this.move !== 'wave' ? 0xffd54f : this.move === 'lunge' ? 0xff9f1c : 0x38e8ff
      this.visorMat.emissive.setHex(teleHex)
      this.telegraphMat.color.setHex(teleHex)
      this.telegraphMat.opacity = 0.42 + Math.sin(time * 24) * 0.3
      this.telegraph.scale.setScalar(this.move === 'wave' ? 1.45 : 1.15)
      this.halberd.rotation.x = damp(this.halberd.rotation.x, this.move === 'wave' ? -0.9 : -0.62, 10, step)
      this.root.rotation.y = Math.atan2(-this.lungeDir.x, -this.lungeDir.z)
      if (this.timer <= 0) {
        this.phase = 'strike'
        this.timer = this.move === 'wave' ? 1.15 : 0.72
        this.telegraphMat.opacity = 0
        this.halberd.rotation.x = 0.32
        game.sound?.play?.('burst')
        if (this.move === 'slash') {
          game.polish?.spawnSlash?.(p, this.root.rotation.y, 0x38e8ff, 0.2, 2.2, 2.3)
        }
      }
    } else if (this.phase === 'strike') {
      if (this.move === 'wave') {
        this.waveRadius += step * 15.0
        this.wave.scale.setScalar(this.waveRadius * 0.5)
        this.wave.material.opacity = Math.max(0, 1 - this.waveRadius / 18)
        if (!this.waveHit && Math.abs(d - this.waveRadius) < 1.45 && pos.y - p.y < 1.7) {
          this.waveHit = true
          this._hitPlayer(game, 22, dx, dz, false)
        }
      } else if (this.move === 'lunge') {
        p.x += this.lungeDir.x * 19 * step
        p.z += this.lungeDir.z * 19 * step
        this._clampToDeck()
        if (!this.attackHit && d < 3.4 && Math.abs(pos.y - p.y) < 3.2) {
          this.attackHit = true
          this._hitPlayer(game, 26, dx, dz, true)
          this.timer = Math.min(this.timer, 0.1)
        }
      } else if (!this.attackHit && this.timer <= 0.48 && d < 5.3 && Math.abs(pos.y - p.y) < 3.2) {
        // Single hit check per slash with forward cone so dodging behind works!
        const fx = -Math.sin(this.root.rotation.y)
        const fz = -Math.cos(this.root.rotation.y)
        const dot = fx * dx + fz * dz
        if (dot > -0.15 || d < 2.3) {
          this.attackHit = true
          this._hitPlayer(game, 18, dx, dz, true)
        }
      }
      if (this.timer <= 0) {
        this.phase = 'recover'
        this.timer = this.phase2 ? 0.45 : 0.65
        this.wave.material.opacity = 0
      }
    } else if (this.phase === 'recover') {
      this.halberd.rotation.x = damp(this.halberd.rotation.x, 0, 8, step)
      this.telegraphMat.opacity = damp(this.telegraphMat.opacity, 0, 10, step)
      if (this.timer <= 0) {
        this.phase = 'idle'
        this.timer = this.phase2 ? 1.15 : 1.55
      }
    }
    return true
  }

  _hitPlayer(game, dmg, dx, dz, parryable) {
    if (parryable && game.a?.guard > 0) {
      game.sound?.play?.('parry')
      this.stagger += 55
      game.hitStop = 0.085
      game.fx?.flash?.(game.pos, 0x35fff3)
      game.dmgPopup?.(game.pos, 'PARRY!', 'parry')
      game.say?.('Perfect parry against the Tidal Halberd!', 2.0)
      return
    }
    if (game.a?.dodge > 0) return
    game.hp = Math.max(0, game.hp - dmg)
    game.sound?.play?.('hit')
    game.dmgPopup?.(game.pos, '-' + dmg, 'hurt')
    if (Number.isFinite(dx) && Number.isFinite(dz)) {
      game.pos.x += dx * 2.2
      game.pos.z += dz * 2.2
    }
    if (game.cam) game.cam.shake = 0.45
  }

  damageNearby(pos, range, dmg, stagger, game) {
    if (!this.alive || !pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.z)) return
    const p = this.root.position
    if (Math.abs(pos.y - p.y) > 5.5) return
    const d = Math.hypot(p.x - pos.x, p.z - pos.z)
    if (d > range + 2.8) return
    const crit = this.phase === 'stagger'
    const dealt = Math.round(dmg * (crit ? 2.1 : 1))
    this.hp -= dealt
    this.stagger += stagger
    this.hitFlash = 0.16
    game.hitStop = 0.055
    game.sound?.play?.('clang')
    const dx = d > 1e-4 ? (p.x - pos.x) / d : 0
    const dz = d > 1e-4 ? (p.z - pos.z) / d : 1
    game.vfx?.emitImpactBurst?.(p, { x: dx, z: dz }, 18)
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
    disposeObject(this.root)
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
  phase = 'idle' // idle | wind | strike | recover | stagger
  move = 'claw' // claw | howl | lunge
  timer = 1.8
  alive = true
  waveRadius = 0
  waveHit = false
  attackHit = false
  hitFlash = 0
  lungeDir = V(0, 0, -1)
  clones = []
  name = 'LYCAGON THE NIGHTSLAYER'

  constructor(scene) {
    this.scene = scene
    const a = BOSS_ARENAS[3] // Rabituza Sky Citadel (-85, -305)
    this.arena = a
    this.deckY = floorAt(a.x, a.z) // Top of raised golden courtyard deck (2.58m from terrain.js floorAt)
    this.maxRadius = 17.2 // Inside 18.2m golden courtyard & 20.5m watchtowers
    this.root = group(scene, a.x, this.deckY, a.z)

    this.furMat = new T.MeshStandardMaterial({ color: 0x63577c, roughness: 0.72, metalness: 0.25 })
    const armor = new T.MeshPhysicalMaterial({ color: 0x3a3b4c, metalness: 0.9, roughness: 0.22, clearcoat: 0.85 })
    // 4.5m sleek armored wolf body
    ball(this.root,this.furMat,0,1.85,0,.96,.84,2.43)
    ball(this.root,this.furMat,0,2.14,-1.56,1.1,1.18,1.24)
    ball(this.root,this.furMat,0,2.04,2.75,.35,.4,1.24).rotation.x=.28
    ball(this.root,armor,0,2.49,-.4,1.01,.42,1.63)
    // Twin spectral shadow-blades mounted on shoulders
    for (const sx of [-1.15, 1.15]) {
      const blade = box(this.root, glow(0xd946ef, 3.4), sx, 2.95, -0.6, 0.14, 1.6, 0.48)
      blade.rotation.x = 0.55
      blade.rotation.z = sx > 0 ? -0.35 : 0.35
    }
    this.head = group(this.root, 0, 2.45, -2.55)
    ball(this.head,this.furMat,0,0,0,.78,.719,.92)
    ball(this.head,this.furMat,0,-.24,-.82,.48,.327,.66)
    ball(this.head,armor,0,-.16,-1.36,.32,.18,.178)
    for(const s of [-1,1]){
      cyl(this.head,this.furMat,s*.54,.65,.12,0,.31,1.08,6).rotation.z=-s*.29
      cyl(this.head,0xffeecd,s*.32,-.55,-1.12,.083,0,.45,6)
      for(const z of [-1.55,1.55]){
        ball(this.root,this.furMat,s*.62,1.39,z,.413,.75,.53)
        ball(this.root,armor,s*.62,.2,z-.12,.335,.234,.48)
      }
    }
    this.eyeMat = new T.MeshStandardMaterial({ color: 0xff2c6a, emissive: 0xff2c6a, emissiveIntensity: 4.2 })
    for (const sx of [-0.36, 0.36]) {
      const eye = new T.Mesh(new T.SphereGeometry(0.14, 8, 8), this.eyeMat)
      eye.position.set(sx, 0.16, -0.72)
      this.head.add(eye)
    }
    this.legs = []
    for (const sx of [-0.62, 0.62]) {
      for (const sz of [-1.55, 1.55]) this.legs.push(cyl(this.root, this.furMat, sx, 0.85, sz, 0.2, 0.28, 1.7, 8))
    }
    // Expanding Eclipse Howl shockwave ring
    this.wave = new T.Mesh(
      new T.RingGeometry(1.6, 2.7, 42),
      new T.MeshBasicMaterial({ color: 0xd946ef, side: T.DoubleSide, transparent: true, opacity: 0, depthWrite: false }),
    )
    this.wave.rotation.x = -PI * 0.5
    this.wave.position.y = 0.16
    this.root.add(this.wave)

    // Ground attack telegraph ring
    this.telegraphMat = new T.MeshBasicMaterial({
      color: 0xd946ef,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
    this.telegraph = new T.Mesh(new T.RingGeometry(2.1, 3.2, 34), this.telegraphMat)
    this.telegraph.rotation.x = -PI * 0.5
    this.telegraph.position.y = 0.12
    this.root.add(this.telegraph)

    this.light = new T.PointLight(0xd946ef, 1.5, 42)
    this.light.position.set(0, 4.5, 0)
    this.root.add(this.light)

    // Pre-build 2 translucent mirage clones for Phase 2 ("Phantom Pack")
    const cloneMat = new T.MeshBasicMaterial({ color: 0xd946ef, transparent: true, opacity: 0.42, wireframe: true })
    for (let i = 0; i < 2; i++) {
      const cg = group(scene, a.x, this.deckY, a.z)
      ball(cg,cloneMat,0,1.85,0,.91,.82,2.26)
      cg.visible = false
      this.clones.push(cg)
    }
  }

  get phase2() {
    return this.hp < this.max * 0.5
  }

  _clampObjToArena(obj, radius) {
    const p = obj.position
    const ax = p.x - this.arena.x
    const az = p.z - this.arena.z
    const ad = Math.hypot(ax, az)
    if (ad > radius && ad > 1e-4) {
      p.x = this.arena.x + (ax / ad) * radius
      p.z = this.arena.z + (az / ad) * radius
    }
    p.y = this.deckY
  }

  _hideClones() {
    for (const c of this.clones) c.visible = false
  }

  update(dt, time, game) {
    if (!this.alive || !game?.pos) return false
    const step = clamp(dt || 0, 0, 0.1)
    const pos = game.pos
    if (!Number.isFinite(pos.x) || !Number.isFinite(pos.z)) return false

    const p = this.root.position
    this._clampObjToArena(this.root, this.maxRadius)

    const rawDx = pos.x - p.x
    const rawDz = pos.z - p.z
    const d = Math.hypot(rawDx, rawDz)
    const dx = d > 1e-4 ? rawDx / d : 0
    const dz = d > 1e-4 ? rawDz / d : 1
    const targetYaw = d > 1e-4 ? Math.atan2(-rawDx, -rawDz) : this.root.rotation.y

    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - step)
      this.furMat.emissive.setHex(0xd946ef)
      this.furMat.emissiveIntensity = this.hitFlash * 4.0
    } else {
      this.furMat.emissive.setHex(0x000000)
      this.furMat.emissiveIntensity = 0
    }

    const headTargetY = this.phase === 'stagger' ? 1.85 : this.phase === 'wind' ? 2.15 : 2.45 + Math.sin(time * 3.2) * 0.12
    this.head.position.y = damp(this.head.position.y, headTargetY, 10, step)
    this.light.intensity = d < 46 ? (this.phase2 ? 4.2 : 2.5) + Math.sin(time * 6) * 0.9 : 0.8

    if (d > 48) {
      this.phase = 'idle'
      this._hideClones()
      this.wave.material.opacity = damp(this.wave.material.opacity, 0, 8, step)
      this.telegraphMat.opacity = damp(this.telegraphMat.opacity, 0, 8, step)
      this.legs.forEach((l) => (l.rotation.x = damp(l.rotation.x, 0, 8, step)))
      return false
    }

    this.timer -= step
    if (this.stagger >= 100 && this.phase !== 'stagger') {
      this.phase = 'stagger'
      this.timer = 4.0
      this.stagger = 0
      this._hideClones()
      this.wave.material.opacity = 0
      game.say?.('Lycagon STAGGERED for 4s! Mirage clones shattered!', 2.5)
    }

    if (this.phase === 'stagger') {
      this.eyeMat.emissive.setHex(0xffd54f)
      this.telegraphMat.color.setHex(0xffd54f)
      this.telegraphMat.opacity = 0.28 + Math.sin(time * 7) * 0.12
      this.root.scale.y = damp(this.root.scale.y, 0.84, 8, step)
      this.legs.forEach((l) => (l.rotation.x = damp(l.rotation.x, 0.2, 6, step)))
      if (this.timer <= 0) {
        this.phase = 'idle'
        this.timer = 1.0
        this.eyeMat.emissive.setHex(0xff2c6a)
      }
      return true
    }

    this.root.scale.y = damp(this.root.scale.y, this.phase === 'wind' ? 0.88 : 1, 10, step)

    if (this.phase === 'idle') {
      this.root.rotation.y = targetYaw
      this.eyeMat.emissive.setHex(0xff2c6a)
      this.wave.material.opacity = damp(this.wave.material.opacity, 0, 10, step)
      this.telegraphMat.opacity = damp(this.telegraphMat.opacity, 0, 10, step)
      if (d > 6.0) {
        p.x += dx * (this.phase2 ? 7.2 : 5.2) * step
        p.z += dz * (this.phase2 ? 7.2 : 5.2) * step
        this._clampObjToArena(this.root, this.maxRadius)
        this.legs.forEach((l, i) => (l.rotation.x = Math.sin(time * 10 + i * PI) * 0.45))
      } else {
        this.legs.forEach((l) => (l.rotation.x = damp(l.rotation.x, 0, 8, step)))
      }
      if (this.timer <= 0) {
        const r = Math.random()
        this.move = this.phase2 && r < 0.45 ? 'lunge' : r < 0.72 ? 'howl' : 'claw'
        this.phase = 'wind'
        this.timer = this.move === 'lunge' ? 0.9 : 0.95
        this.lungeDir.set(dx, 0, dz)
        this.waveRadius = 1.6
        this.waveHit = false
        this.attackHit = false
        if (this.move === 'lunge') {
          this.clones.forEach((c, i) => {
            const side = i === 0 ? -1 : 1
            c.position.set(p.x + -dz * side * 4.2, this.deckY, p.z + dx * side * 4.2)
            this._clampObjToArena(c, 18.2)
            c.rotation.y = this.root.rotation.y
            c.visible = true
          })
        }
      }
    } else if (this.phase === 'wind') {
      const parryFlash = this.timer < 0.56
      const teleHex = parryFlash && this.move !== 'howl' ? 0xffd54f : this.move === 'lunge' ? 0xffa624 : this.move === 'howl' ? 0xd946ef : 0xff2c6a
      this.eyeMat.emissive.setHex(teleHex)
      this.telegraphMat.color.setHex(teleHex)
      this.telegraphMat.opacity = 0.44 + Math.sin(time * 26) * 0.3
      this.telegraph.scale.setScalar(this.move === 'howl' ? 1.4 : 1.1)
      this.legs.forEach((l) => (l.rotation.x = damp(l.rotation.x, -0.32, 10, step)))
      this.root.rotation.y = Math.atan2(-this.lungeDir.x, -this.lungeDir.z)
      if (this.timer <= 0) {
        this.phase = 'strike'
        this.timer = this.move === 'howl' ? 1.15 : 0.68
        this.telegraphMat.opacity = 0
        game.sound?.play?.('burst')
        if (this.move === 'claw') {
          game.polish?.spawnSlash?.(p, this.root.rotation.y, 0xd946ef, -0.25, 2.4, 2.1)
        }
      }
    } else if (this.phase === 'strike') {
      if (this.move === 'howl') {
        this.waveRadius += step * 16.5
        this.wave.scale.setScalar(this.waveRadius * 0.48)
        this.wave.material.opacity = Math.max(0, 1 - this.waveRadius / 20)
        if (!this.waveHit && Math.abs(d - this.waveRadius) < 1.55 && pos.y - p.y < 1.8) {
          this.waveHit = true
          this._hitPlayer(game, 24, dx, dz, false)
        }
      } else if (this.move === 'lunge') {
        p.x += this.lungeDir.x * 23 * step
        p.z += this.lungeDir.z * 23 * step
        this._clampObjToArena(this.root, this.maxRadius)
        this.clones.forEach((c) => {
          c.position.x += this.lungeDir.x * 23 * step
          c.position.z += this.lungeDir.z * 23 * step
          this._clampObjToArena(c, 18.2)
        })
        this.legs.forEach((l, i) => (l.rotation.x = Math.sin(time * 18 + i * PI) * 0.6))
        if (!this.attackHit && d < 3.6 && Math.abs(pos.y - p.y) < 3.4) {
          this.attackHit = true
          this._hitPlayer(game, 28, dx, dz, true)
          this.timer = Math.min(this.timer, 0.1)
        }
      } else if (!this.attackHit && this.timer <= 0.45 && d < 5.4 && Math.abs(pos.y - p.y) < 3.4) {
        const fx = -Math.sin(this.root.rotation.y)
        const fz = -Math.cos(this.root.rotation.y)
        const dot = fx * dx + fz * dz
        if (dot > -0.15 || d < 2.6) {
          this.attackHit = true
          this._hitPlayer(game, 20, dx, dz, true)
        }
      }
      if (this.timer <= 0) {
        this.phase = 'recover'
        this.timer = this.phase2 ? 0.4 : 0.6
        this._hideClones()
        this.wave.material.opacity = 0
      }
    } else if (this.phase === 'recover') {
      this.legs.forEach((l) => (l.rotation.x = damp(l.rotation.x, 0, 8, step)))
      this.telegraphMat.opacity = damp(this.telegraphMat.opacity, 0, 10, step)
      if (this.timer <= 0) {
        this.phase = 'idle'
        this.timer = this.phase2 ? 1.05 : 1.45
      }
    }
    return true
  }

  _hitPlayer(game, dmg, dx, dz, parryable) {
    if (parryable && game.a?.guard > 0) {
      game.sound?.play?.('parry')
      this.stagger += 60
      this._hideClones()
      game.hitStop = 0.09
      game.fx?.flash?.(game.pos, 0xffd54f)
      game.dmgPopup?.(game.pos, 'PARRY!', 'parry')
      game.say?.('Perfect parry! Lycagon’s shadow lunge broken!', 2.2)
      return
    }
    if (game.a?.dodge > 0) return
    game.hp = Math.max(0, game.hp - dmg)
    game.sound?.play?.('hit')
    game.dmgPopup?.(game.pos, '-' + dmg, 'hurt')
    if (Number.isFinite(dx) && Number.isFinite(dz)) {
      game.pos.x += dx * 2.4
      game.pos.z += dz * 2.4
    }
    if (game.cam) game.cam.shake = 0.5
  }

  damageNearby(pos, range, dmg, stagger, game) {
    if (!this.alive || !pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.z)) return
    const p = this.root.position
    if (Math.abs(pos.y - p.y) > 5.5) return
    const d = Math.hypot(p.x - pos.x, p.z - pos.z)
    if (d > range + 3.2) return
    const crit = this.phase === 'stagger'
    const dealt = Math.round(dmg * (crit ? 2.2 : 1))
    this.hp -= dealt
    this.stagger += stagger
    this.hitFlash = 0.16
    game.hitStop = 0.06
    game.sound?.play?.('clang')
    const dx = d > 1e-4 ? (p.x - pos.x) / d : 0
    const dz = d > 1e-4 ? (p.z - pos.z) / d : 1
    game.vfx?.emitImpactBurst?.(p, { x: dx, z: dz }, 22)
    game.dmgPopup?.(V(p.x, p.y + 3.4, p.z), crit ? dealt + '!' : String(dealt), crit ? 'crit' : 'hit')
    if (this.hp <= 0) {
      this.alive = false
      this.root.visible = false
      this._hideClones()
      this.light.intensity = 0
      game.vfx?.emitSparks?.(p, 44, 0xffd54f)
      game.sound?.play?.('burst')
    }
  }

  dispose() {
    disposeObject(this.root)
    for (const c of this.clones) disposeObject(c)
    this.clones.length = 0
  }
}
