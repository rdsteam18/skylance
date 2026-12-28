import * as T from 'three'
import { box, cyl, ball, group, glow, PI, V, clamp, damp } from '../core/kit.js'
import { floorAt } from '../world/terrain.js'
import { BOSS_ARENAS } from '../world/WorldExpansion.js'
import { disposeObject } from '../stability/dispose.mjs'

/**
 * Regional boss encounter inside Sunken Timber Gorge:
 *  - Elder Moss-Back Boar (West):
 *    - Armored forest behemoth with glowing moss runes & ivory tusks
 *    - Telegraphed Charge Rush (ground charge-lane + dust burst) & Parryable Stun
 *
 * NOTE: Moonlit Sea Shrine's Abyssal Tide Weaver is owned by BossSystem.js
 * (multi-phase Act 2 climax boss) so there is only ONE boss on the shrine deck.
 */
export class RegionalBossSystem {
  bosses = []
  activeBoss = null

  constructor(scene, { includeTideWeaver = false } = {}) {
    this.scene = scene
    this._spawnBehemoth()
    if (includeTideWeaver) this._spawnTideWeaver()
  }

  _spawnBehemoth() {
    const a = BOSS_ARENAS[1] // Sunken Timber Gorge
    const deckY = floorAt(a.x, a.z) + 0.3 // Top of stone plinth in WorldExpansion.js
    const root = group(this.scene, a.x, deckY, a.z)

    const torsoMat = new T.MeshStandardMaterial({ color: 0x806654, roughness: 0.78 })
    ball(root,torsoMat,0,1.55,0,1.21,1.09,2.02)
    ball(root,torsoMat,0,1.72,-1.08,1.26,1.31,1.15)
    const moss=new T.MeshStandardMaterial({color:0x63863c})
    for(let i=0;i<6;i++){
      const z=-1.34+i*.53, y=2.64-i*.106
      ball(root,moss,0,y,z,.92,.43,.6)
      cyl(root,glow(0x62e66b,2),0,y+.46,z,0,.189,.62,6).rotation.x=.53
    }
    const head=group(root,0,1.65,-2.1)
    ball(head,torsoMat,0,0,0,.91,.86,.94)
    ball(head,0x80584b,0,-.22,-.84,.5,.32,.39)
    for(const s of [-1,1]){
      ball(head,0x211c29,s*.19,-.2,-1.18,.096,.113,.067)
      cyl(head,torsoMat,s*.61,.6,.1,.035,.28,.73,6).rotation.z=-s*.62
      ball(head,moss,s*.43,.49,-.55,.365,.142,.25).rotation.z=s*.29
    }
    for (const sx of [-0.52, 0.52]) {
      const tusk = cyl(head, 0xf2ead6, sx, -0.22, -0.9, 0.05, 0.18, 1.15, 8)
      tusk.rotation.x = -.53
      ball(head, glow(0x88ff66, 3.8), sx * 0.91, 0.28, -0.784, 0.12)
    }
    const legs = []
    for (const sx of [-0.88, 0.88]) {
      for (const sz of [-1.2, 1.2]) {
        legs.push(cyl(root, 0x2b2924, sx, 0.6, sz, 0.24, 0.32, 1.2, 8))
      }
    }
    // Telegraph warning aura ring
    const auraMat = new T.MeshBasicMaterial({
      color: 0x62e66b,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
    const aura = new T.Mesh(new T.RingGeometry(1.9, 2.8, 28), auraMat)
    aura.rotation.x = -PI * 0.5
    aura.position.y = 0.08
    root.add(aura)

    // Directional charge lane telegraph (forward is -Z)
    const laneMat = new T.MeshBasicMaterial({
      color: 0xffa624,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
    const lane = new T.Mesh(new T.PlaneGeometry(2.6, 11.5), laneMat)
    lane.rotation.x = -PI * 0.5
    lane.position.set(0, 0.09, -7.2)
    root.add(lane)

    this.bosses.push({
      id: 'behemoth',
      name: 'ELDER MOSS-BACK BOAR',
      arena: a,
      deckY,
      maxRadius: 11.2, // Stay cleanly inside the 13.5m stone pillar ring
      root,
      head,
      legs,
      aura,
      lane,
      bodyMat: torsoMat,
      baseColor: 0x806654,
      hp: 360,
      max: 360,
      stagger: 0,
      phase: 'idle', // idle | wind | strike | recover | stagger
      timer: 1.8,
      chargeDir: V(0, 0, -1),
      chargeHit: false,
      alive: true,
      color: 0x62e66b,
      hitFlash: 0,
      attackType: 'charge',
    })
  }

  _spawnTideWeaver() {
    const a = BOSS_ARENAS[2] // Moonlit Sea Shrine
    const rawY = floorAt(a.x, a.z)
    const deckY = rawY > -0.5 ? rawY : 0.2
    const root = group(this.scene, a.x, deckY, a.z)
    const bodyMat = new T.MeshStandardMaterial({ color: 0x163952, roughness: 0.4, metalness: 0.55 })
    cyl(root, bodyMat, 0, 2.2, 0, 1.05, 1.6, 4.4, 10)
    box(root, glow(0x38d9ff, 3.4), 0, 2.8, -0.95, 0.85, 1.15, 0.35)
    const head = group(root, 0, 4.8, 0)
    ball(head, 0x1d4e6e, 0, 0, 0, 0.72, 0.68, 0.95)
    for (const sx of [-0.28, 0.28]) ball(head, glow(0x52f2ff, 4.0), sx, 0.12, -0.68, 0.11)
    const crystals = []
    for (let i = 0; i < 4; i++) {
      const c = box(root, glow(0x38d9ff, 3.2), 0, 2.6, 0, 0.42, 1.1, 0.42)
      c.rotation.z = PI * 0.25
      crystals.push(c)
    }
    const wave = new T.Mesh(
      new T.RingGeometry(1.4, 2.2, 36),
      new T.MeshBasicMaterial({ color: 0x38d9ff, side: T.DoubleSide, transparent: true, opacity: 0, depthWrite: false }),
    )
    wave.rotation.x = -PI * 0.5
    wave.position.y = 0.12
    root.add(wave)

    this.bosses.push({
      id: 'tideweaver',
      name: 'ABYSSAL TIDE WEAVER',
      arena: a,
      deckY,
      maxRadius: 11.2,
      root,
      head,
      crystals,
      wave,
      bodyMat,
      baseColor: 0x163952,
      hp: 420,
      max: 420,
      stagger: 0,
      phase: 'idle',
      timer: 2.0,
      chargeDir: V(0, 0, -1),
      alive: true,
      color: 0x38d9ff,
      hitFlash: 0,
      waveRadius: 0,
      waveHit: false,
      attackType: 'wave',
    })
  }

  _clampToArena(b) {
    const p = b.root.position
    const ax = p.x - b.arena.x
    const az = p.z - b.arena.z
    const ad = Math.hypot(ax, az)
    if (ad > b.maxRadius && ad > 1e-4) {
      p.x = b.arena.x + (ax / ad) * b.maxRadius
      p.z = b.arena.z + (az / ad) * b.maxRadius
    }
    p.y = b.deckY
  }

  update(dt, time, game) {
    if (!game?.pos) return
    const step = clamp(dt || 0, 0, 0.1)
    const pos = game.pos
    if (!Number.isFinite(pos.x) || !Number.isFinite(pos.z)) return
    this.activeBoss = null

    for (const b of this.bosses) {
      if (!b.alive) continue
      const p = b.root.position
      const rawDx = pos.x - p.x
      const rawDz = pos.z - p.z
      const d = Math.hypot(rawDx, rawDz)
      const dx = d > 1e-4 ? rawDx / d : 0
      const dz = d > 1e-4 ? rawDz / d : 1
      const targetYaw = d > 1e-4 ? Math.atan2(-rawDx, -rawDz) : b.root.rotation.y

      // Hit flash decay applied cleanly to body material
      if (b.hitFlash > 0) {
        b.hitFlash = Math.max(0, b.hitFlash - step)
        b.bodyMat.emissive.setHex(0xffffff)
        b.bodyMat.emissiveIntensity = b.hitFlash * 4.5
      } else {
        b.bodyMat.emissive.setHex(0x000000)
        b.bodyMat.emissiveIntensity = 0
      }

      // Idle breathing / crystal orbit animations
      if (b.id === 'behemoth') {
        const headTarget = b.phase === 'stagger' ? 1.2 : b.phase === 'wind' ? 1.92 : 1.65 + Math.sin(time * 2.4) * 0.08
        b.head.position.y = damp(b.head.position.y, headTarget, 10, step)
        b.head.rotation.x = damp(b.head.rotation.x, b.phase === 'wind' ? -0.35 : b.phase === 'strike' ? 0.25 : 0, 10, step)
      } else {
        b.head.position.y = 4.8 + Math.sin(time * 2.8) * 0.22
        b.crystals.forEach((c, i) => {
          const ang = time * (b.phase === 'wind' ? 3.8 : 1.5) + (i / 4) * PI * 2
          c.position.set(Math.cos(ang) * 2.4, 2.5 + Math.sin(time * 3 + i) * 0.35, Math.sin(ang) * 2.4)
          c.rotation.y = ang
        })
      }

      // Always keep boss grounded on its arena deck
      this._clampToArena(b)

      if (d > 42) {
        b.phase = 'idle'
        if (b.aura) b.aura.material.opacity = damp(b.aura.material.opacity, 0, 8, step)
        if (b.lane) b.lane.material.opacity = damp(b.lane.material.opacity, 0, 8, step)
        if (b.wave) b.wave.material.opacity = damp(b.wave.material.opacity, 0, 8, step)
        b.legs?.forEach((l) => (l.rotation.x = damp(l.rotation.x, 0, 8, step)))
        continue
      }

      this.activeBoss = b
      b.timer -= step

      if (b.stagger >= 100 && b.phase !== 'stagger') {
        b.phase = 'stagger'
        b.timer = 3.2
        b.stagger = 0
        if (b.lane) b.lane.material.opacity = 0
        game.say?.(`${b.name} is STAGGERED! Deal 2× damage!`, 2.5)
      }

      if (b.phase === 'stagger') {
        b.root.scale.y = damp(b.root.scale.y, 0.86, 8, step)
        b.legs?.forEach((l) => (l.rotation.x = damp(l.rotation.x, 0.15, 6, step)))
        if (b.aura) {
          b.aura.material.color.setHex(0xffd54f)
          b.aura.material.opacity = 0.25 + Math.sin(time * 6) * 0.1
        }
        if (b.lane) b.lane.material.opacity = damp(b.lane.material.opacity, 0, 10, step)
        if (b.timer <= 0) {
          b.phase = 'idle'
          b.timer = 1.1
          if (b.aura) b.aura.material.color.setHex(b.color)
        }
        continue
      }

      b.root.scale.y = damp(b.root.scale.y, b.phase === 'wind' ? 0.92 : 1, 10, step)

      if (b.phase === 'idle') {
        b.root.rotation.y = targetYaw
        if (b.aura) b.aura.material.opacity = damp(b.aura.material.opacity, 0, 10, step)
        if (b.lane) b.lane.material.opacity = damp(b.lane.material.opacity, 0, 10, step)
        if (b.id === 'behemoth' && d > 5.5) {
          p.x += dx * 2.6 * step
          p.z += dz * 2.6 * step
          this._clampToArena(b)
          b.legs.forEach((l, i) => (l.rotation.x = Math.sin(time * 6 + i * PI) * 0.35))
        } else {
          b.legs?.forEach((l) => (l.rotation.x = damp(l.rotation.x, 0, 8, step)))
        }
        if (b.timer <= 0) {
          b.phase = 'wind'
          b.timer = 1.05
          b.chargeDir.set(dx, 0, dz)
          b.chargeHit = false
          b.waveRadius = 1.5
          b.waveHit = false
        }
      } else if (b.phase === 'wind') {
        const pulse = 0.45 + Math.sin(time * 24) * 0.32
        const parryReady = b.timer < 0.56
        if (b.aura) {
          b.aura.material.color.setHex(parryReady ? 0xffd54f : b.color)
          b.aura.material.opacity = pulse
        }
        if (b.lane) {
          b.lane.material.color.setHex(parryReady ? 0xffd54f : 0xffa624)
          b.lane.material.opacity = pulse * 0.52
        }
        if (b.wave) {
          b.wave.material.opacity = pulse * 0.7
          b.wave.scale.setScalar(1.2)
        }
        b.legs?.forEach((l) => (l.rotation.x = damp(l.rotation.x, -0.3, 10, step)))
        b.root.rotation.y = Math.atan2(-b.chargeDir.x, -b.chargeDir.z)
        if (b.timer <= 0) {
          b.phase = 'strike'
          b.timer = b.id === 'behemoth' ? 0.78 : 1.1
          if (b.lane) b.lane.material.opacity = 0
          if (b.id === 'behemoth') {
            game.vfx?.emitImpactBurst?.(p, b.chargeDir, 18)
          }
          game.sound?.play?.('burst')
        }
      } else if (b.phase === 'strike') {
        if (b.id === 'behemoth') {
          p.x += b.chargeDir.x * 16.5 * step
          p.z += b.chargeDir.z * 16.5 * step
          this._clampToArena(b)
          b.legs.forEach((l, i) => (l.rotation.x = Math.sin(time * 16 + i * PI) * 0.55))
          if (!b.chargeHit && d < 3.1 && Math.abs(pos.y - p.y) < 3.0) {
            b.chargeHit = true
            this._hitPlayer(b, game, 22, dx, dz)
            b.timer = Math.min(b.timer, 0.1)
          }
        } else {
          b.waveRadius += step * 14.5
          if (b.wave) {
            b.wave.scale.setScalar(b.waveRadius * 0.55)
            b.wave.material.opacity = Math.max(0, 1 - b.waveRadius / 18)
          }
          if (!b.waveHit && Math.abs(d - b.waveRadius) < 1.5 && pos.y - p.y < 1.6) {
            b.waveHit = true
            this._hitPlayer(b, game, 20, dx, dz)
          }
        }
        if (b.timer <= 0) {
          b.phase = 'recover'
          b.timer = 0.65
          if (b.aura) b.aura.material.opacity = 0
          if (b.wave) b.wave.material.opacity = 0
        }
      } else if (b.phase === 'recover') {
        b.legs?.forEach((l) => (l.rotation.x = damp(l.rotation.x, 0, 7, step)))
        if (b.aura) b.aura.material.opacity = damp(b.aura.material.opacity, 0, 10, step)
        if (b.timer <= 0) {
          b.phase = 'idle'
          b.timer = 1.75
        }
      }
    }
  }

  _hitPlayer(b, game, dmg, dx, dz) {
    if (game.a?.guard > 0) {
      game.sound?.play?.('parry')
      b.stagger += 45
      game.hitStop = 0.08
      game.fx?.flash?.(game.pos, 0x35fff3)
      game.dmgPopup?.(game.pos, 'PARRY!', 'parry')
      game.say?.('Perfect parry! Boss staggered!', 2.0)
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
    if (game.cam) game.cam.shake = 0.4
  }

  damageNearby(pos, range, dmg, stagger, game) {
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.z)) return
    for (const b of this.bosses) {
      if (!b.alive) continue
      const p = b.root.position
      if (Math.abs(pos.y - p.y) > 5.0) continue
      const d = Math.hypot(p.x - pos.x, p.z - pos.z)
      if (d > range + 2.5) continue
      const crit = b.phase === 'stagger'
      const dealt = Math.round(dmg * (crit ? 2 : 1))
      b.hp -= dealt
      b.stagger += stagger
      b.hitFlash = 0.16
      game.hitStop = 0.055
      game.sound?.play?.('clang')
      const dx = d > 1e-4 ? (p.x - pos.x) / d : 0
      const dz = d > 1e-4 ? (p.z - pos.z) / d : 1
      game.vfx?.emitImpactBurst?.(p, { x: dx, z: dz }, 16)
      game.dmgPopup?.(V(p.x, p.y + 2.4, p.z), crit ? dealt + '!' : String(dealt), crit ? 'crit' : 'hit')
      if (b.hp <= 0) {
        b.alive = false
        b.root.visible = false
        game.a.souls++
        game.shards = (game.shards || 0) + 12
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
      if (b?.root) disposeObject(b.root)
    }
    this.bosses.length = 0
    this.activeBoss = null
  }
}
