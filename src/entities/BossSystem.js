import * as T from 'three'
import { box, cyl, ball, group, glow, PI, V } from '../core/kit.js'
import { floorAt } from '../world/terrain.js'
import { BOSS_ARENAS } from '../world/WorldExpansion.js'

/**
 * Multi-phase Act 2 Climax Boss: **Abyssal Tide Weaver** (Moonlit Sea Shrine)
 *  - Obsidian-blue armored aquatic colossus with bioluminescent cyan fins
 *  - Flowing water-ribbon cape & twin-pronged Tidal Halberd (clearcoat PBR + HDR emissive)
 *  - Moveset:
 *      1. Tidal Crescent Slash (2-hit combo, parryable on 2nd strike)
 *      2. Abyssal Wave Ring (expanding cyan shockwave — jump [Space] or dodge [R])
 *      3. Crystal Spear Lunge (Phase 2 < 50% HP — amber visor flash + dash, parry stuns 3.5s)
 */
export class BossSystem {
  hp = 520
  max = 520
  stagger = 0
  phase = 'idle' // idle | wind | strike | stagger
  move = 'slash' // slash | wave | lunge
  timer = 2.0
  alive = true
  waveRadius = 0
  waveHit = false
  lungeDir = V()
  name = 'ABYSSAL TIDE WEAVER'

  constructor(scene) {
    this.scene = scene
    const a = BOSS_ARENAS[2] // Moonlit Sea Shrine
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

    // Armored torso & legs
    cyl(this.root, armorMat, 0, 2.35, 0, 0.95, 1.45, 4.7, 10)
    // Bioluminescent dorsal fins
    for (const sx of [-1.25, 1.25]) {
      const fin = box(this.root, cyanFin, sx, 3.35, 0.55, 0.14, 1.9, 1.1)
      fin.rotation.z = sx > 0 ? -0.45 : 0.45
    }
    // Flowing water-ribbon cape
    this.cape = box(this.root, glow(0x1db8d8, 1.8), 0, 2.6, 1.25, 2.1, 3.4, 0.12)
    this.cape.rotation.x = 0.18

    // Helmeted head + glowing visor (turns amber during Phase 2 lunge telegraph!)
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

    // Twin-pronged Tidal Halberd
    this.halberd = group(this.root, 1.55, 2.8, -0.4)
    cyl(this.halberd, armorMat, 0, 0, -0.8, 0.09, 0.09, 5.6, 8).rotation.x = PI * 0.5
    box(this.halberd, cyanFin, -0.35, 0, -3.55, 0.18, 0.55, 1.35)
    box(this.halberd, cyanFin, 0.35, 0, -3.55, 0.18, 0.55, 1.35)

    // Expanding Abyssal Wave Ring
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

    // Idle cloth/cape & breathing animation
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
      // Phase 2 lunge flashes bright amber visor!
      this.visorMat.emissive.setHex(this.move === 'lunge' ? 0xff9f1c : 0x62f8ff)
      this.halberd.rotation.x = -0.55
      if (this.timer <= 0) {
        this.phase = 'strike'
        this.timer = this.move === 'wave' ? 1.15 : 0.75
        this.halberd.rotation.x = 0.25
        game.sound?.play?.('burst')
        if (this.move === 'slash') {
          game.polish?.spawnSlash?.(p, this.root.rotation.y, 0x38e8ff, 0.2)
        }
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
      } else {
        // Tidal Crescent Slash
        if (d < 6.2 && this.timer < 0.45 && this.timer > 0.35) {
          this._hitPlayer(game, 18, dx, dz, true)
        }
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
