import * as T from 'three'
import { box, cyl, ball, group, glow, PI, V } from '../core/kit.js'
import { floorAt } from '../world/terrain.js'
import { disposeObject } from '../stability/dispose.mjs'

/**
 * Nocturnal Night Monsters (emerge 20:00 -> 05:00):
 *  - Nightslayer Shadow Wolves (glowing crimson/cyan eyes, pack stalkers)
 *  - Obsidian Crystal Golems (glowing amber weak-point core)
 * Dissolve cleanly into golden embers at sunrise (05:30).
 */
export class NightMonsterSystem {
  monsters = []
  spawnTimer = 4

  constructor(scene) {
    this.scene = scene
  }

  _spawn(kind, x, z) {
    const root = group(this.scene, x, floorAt(x, z), z)
    if (kind === 'wolf') {
      box(root, 0x16141e, 0, 0.68, 0, 0.46, 0.44, 1.18)
      ball(root, 0x12101a, 0, 0.85, -0.68, 0.24, 0.22, 0.3)
      // Glowing crimson eyes
      for (const sx of [-0.1, 0.1]) ball(root, glow(0xff2c38, 3.8), sx, 0.9, -0.9, 0.055)
      for (const sx of [-0.16, 0.16]) {
        for (const sz of [-0.42, 0.42]) cyl(root, 0x121018, sx, 0.34, sz, 0.06, 0.08, 0.68, 6)
      }
    } else {
      // Obsidian Crystal Golem
      box(root, 0x1f1d2b, 0, 1.35, 0, 1.35, 1.5, 1.05)
      box(root, glow(0xffa624, 3.2), 0, 1.45, -0.56, 0.48, 0.48, 0.2)
      ball(root, 0x1a1826, 0, 2.38, 0, 0.38)
      for (const sx of [-0.36, 0.36]) box(root, 0x151320, sx, 0.45, 0, 0.42, 0.9, 0.5)
    }
    this.monsters.push({
      kind,
      root,
      hp: kind === 'wolf' ? 50 : 120,
      maxHp: kind === 'wolf' ? 50 : 120,
      attackCd: 0,
      knock: V(),
      alive: true,
    })
  }

  update(dt, isNight, game) {
    // At sunrise, dissolve surviving night monsters into golden embers
    if (!isNight && this.monsters.length > 0) {
      for (const m of this.monsters) {
        game.vfx?.emitSparks?.(m.root.position, 10, 0xffd15c)
        disposeObject(m.root)
      }
      this.monsters.length = 0
      return
    }
    if (!isNight) return

    const pos = game.pos
    // Keep monsters out of safe village hub (Firstia center)
    const inSafeZone = Math.hypot(pos.x, pos.z - 72) < 28

    this.spawnTimer -= dt
    if (!inSafeZone && this.spawnTimer <= 0 && this.monsters.length < 6) {
      this.spawnTimer = 8
      const ang = Math.random() * PI * 2
      const dist = 35 + Math.random() * 25
      const sx = pos.x + Math.cos(ang) * dist
      const sz = pos.z + Math.sin(ang) * dist
      this._spawn(Math.random() > 0.35 ? 'wolf' : 'golem', sx, sz)
    }

    for (let i = this.monsters.length - 1; i >= 0; i--) {
      const m = this.monsters[i]
      if (!m.alive) {
        disposeObject(m.root)
        this.monsters.splice(i, 1)
        continue
      }
      const p = m.root.position
      m.attackCd = Math.max(0, m.attackCd - dt)
      if (m.knock.lengthSq() > 0.01) {
        p.addScaledVector(m.knock, dt)
        m.knock.multiplyScalar(Math.exp(-dt * 8))
      }
      const dx = pos.x - p.x,
        dz = pos.z - p.z
      const d = Math.hypot(dx, dz)
      // Safe sanctuary: monsters CANNOT enter houses or attack through closed doors/walls!
      if (game.isIndoors) {
        p.y = floorAt(p.x, p.z)
        m.root.rotation.y = Math.atan2(-dx, -dz)
        continue
      }
      if (d > 2.2) {
        const spd = m.kind === 'wolf' ? 5.6 : 2.8
        p.x += (dx / d) * spd * dt
        p.z += (dz / d) * spd * dt
        m.root.scale.set(1, 1 + Math.sin(performance.now() * 0.008) * 0.04, 1)
      } else if (m.attackCd <= 0.35 && m.attackCd > 0) {
        // Subtle glowing telegraph wind-up before strike
        m.root.scale.set(1.08, 0.92, 1.08)
      } else if (m.attackCd <= 0) {
        m.root.scale.set(1, 1, 1)
        m.attackCd = m.kind === 'wolf' ? 1.4 : 2.1
        if (game.a.guard > 0) {
          game.sound?.play?.('parry')
          m.knock.set((-dx / d) * 8, 0, (-dz / d) * 8)
          game.fx?.flash?.(pos, 0x35fff3)
          game.dmgPopup?.(pos, 'PARRY!', 'parry')
        } else if (game.a.dodge <= 0) {
          const hurt = m.kind === 'wolf' ? 11 : 20
          game.hp = Math.max(1, game.hp - hurt)
          game.sound?.play?.('hit')
          game.dmgPopup?.(pos, '-' + hurt, 'hurt')
        }
      }
      p.y = floorAt(p.x, p.z)
      m.root.rotation.y = Math.atan2(-dx, -dz)
    }
  }

  /**
   * Called by player attacks (`Left Click` / `2-7`) to hit night monsters.
   */
  damageNearby(pos, range, dmg, knockback, game) {
    for (const m of this.monsters) {
      if (!m.alive) continue
      const p = m.root.position
      const d = Math.hypot(p.x - pos.x, p.z - pos.z)
      if (d > range + 1.1) continue
      const dx = (p.x - pos.x) / Math.max(0.01, d)
      const dz = (p.z - pos.z) / Math.max(0.01, d)
      m.hp -= dmg
      m.knock.set(dx * knockback, 0, dz * knockback)
      game.vfx?.emitImpactBurst?.(p, { x: dx, z: dz }, 12)
      game.sound?.play?.('hit')
      game.dmgPopup?.(p, String(Math.round(dmg)), 'hit')
      if (m.hp <= 0) {
        m.alive = false
        game.shards += m.kind === 'wolf' ? 3 : 6
        if (game.loot) game.loot.foodCount += 1
        if (game.parts) {
          if (m.kind === 'wolf') {
            game.parts.wolfFang = (game.parts.wolfFang || 0) + 1
            game.parts.rawMeat = (game.parts.rawMeat || 0) + 1
          } else {
            game.parts.crystalCore = (game.parts.crystalCore || 0) + 1
          }
        }
        game.vfx?.emitSparks?.(p, 18, 0xffc84a)
        game.say?.(
          m.kind === 'wolf'
            ? 'Shadow Wolf defeated! (+3 shards, +1 Fang, +1 Meat)'
            : 'Crystal Golem shattered! (+6 shards, +1 Crystal Core)',
          3.2,
        )
      }
    }
  }

  dispose() {
    for (const m of this.monsters) disposeObject(m.root)
    this.monsters.length = 0
  }
}
