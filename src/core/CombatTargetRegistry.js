// src/core/CombatTargetRegistry.js
// Single unified combat target pool for 100% of NPCs, Castle Pehredars, Patrol Soldiers,
// Law Officers, Night Monsters, and Bosses. Zero per-frame allocations.

export class CombatTargetRegistry {
  targets = []

  register(entry) {
    if (!entry || !entry.getPos || !entry.takeDamage) return entry
    if (!this.targets.includes(entry)) this.targets.push(entry)
    return entry
  }

  unregister(entry) {
    const idx = this.targets.indexOf(entry)
    if (idx !== -1) this.targets.splice(idx, 1)
  }

  /**
   * Generous cylinder + 140° arc melee sweep so attacks never whiff on slopes/stairs/battlements.
   * Returns total targets hit.
   */
  sweepMelee({ origin, yaw, range = 3.6, damage = 20, knockback = 8, attackerType = 'player', game = null }) {
    const fwdX = Math.sin(yaw)
    const fwdZ = -Math.cos(yaw)
    const cosHalfArc = Math.cos((70 * Math.PI) / 180) // 140° total arc
    let hits = 0

    for (let i = 0; i < this.targets.length; i++) {
      const t = this.targets[i]
      if (!t.isAlive || !t.isAlive()) continue
      const p = t.getPos()
      if (!p) continue
      const dx = p.x - origin.x
      const dz = p.z - origin.z
      const dy = Math.abs((p.y || 0) - (origin.y || 0))
      if (dy > 3.6) continue
      const r = t.radius || 0.75
      const maxD = range + r
      const d2 = dx * dx + dz * dz
      if (d2 > maxD * maxD) continue
      const d = Math.sqrt(d2) || 0.001
      // Allow close-range omnidirectional hits (< 1.4m) even slightly behind
      if (d > 1.4) {
        const dot = (dx * fwdX + dz * fwdZ) / d
        if (dot < cosHalfArc) continue
      }
      t.takeDamage({
        amount: damage,
        hitPoint: p,
        dirX: dx / d,
        dirZ: dz / d,
        knockback,
        attackerType,
        game,
      })
      hits++
    }
    return hits
  }

  /**
   * High-speed horse / rally car / bike charge impact sweep (`speed > 9 m/s`).
   */
  sweepCharge({ origin, speed, radius = 2.2, game = null }) {
    if (Math.abs(speed) < 9) return 0
    const dmg = Math.round(Math.min(75, Math.abs(speed) * 2.4))
    let hits = 0
    for (let i = 0; i < this.targets.length; i++) {
      const t = this.targets[i]
      if (!t.isAlive || !t.isAlive()) continue
      const p = t.getPos()
      if (!p) continue
      const dx = p.x - origin.x
      const dz = p.z - origin.z
      const d = Math.hypot(dx, dz)
      if (d > radius + (t.radius || 0.75)) continue
      t.takeDamage({
        amount: dmg,
        hitPoint: p,
        dirX: dx / Math.max(0.01, d),
        dirZ: dz / Math.max(0.01, d),
        knockback: Math.abs(speed) * 0.9,
        attackerType: 'vehicle',
        game,
      })
      hits++
    }
    return hits
  }

  dispose() {
    this.targets.length = 0
  }
}

/**
 * Helper to auto-register every Villager, Merchant, Guard, and Castle Pehredar
 * into the unified CombatTargetRegistry with unified crime + gold loot hooks.
 */
export function registerWorldActors(registry, game) {
  // 1. All Village NPCs (crowd)
  for (const npc of game.crowd || []) {
    registry.register({
      kind: npc.role || 'villager',
      radius: 0.75,
      isAlive: () => !!npc.alive,
      getPos: () => npc.root?.position,
      takeDamage: ({ amount, dirX, dirZ, knockback, game: g }) => {
        if (!npc.alive) return
        npc.hp -= amount
        npc.hitTimer = 0.25
        npc.knock?.set?.(dirX * knockback, 0, dirZ * knockback)
        g?.sound?.play?.('hit')
        g?.dmgPopup?.(npc.root.position, String(Math.round(amount)), 'hit')
        if (npc.role === 'guard' || npc.role === 'hunter') npc.hostile = true
        else npc.panic = 8
        g?.crimeSystem?.triggerCrime?.(g, npc.role === 'guard' ? 'soldier' : 'npc')
        if (npc.hp <= 0) {
          npc.alive = false
          if (g?.ragdolls) g.ragdolls.spawnCollapse(npc, { x: dirX, y: 0, z: dirZ }, knockback)
          else if (npc.root) npc.root.visible = false
          g?.economy?.earn?.(npc.role === 'guard' ? 40 : 18, g, 'Loot')
        }
      },
    })
  }

  // 2. All Castle Crown Guards ("sipahi")
  for (const guard of game.castleCrown?.guards || []) {
    registry.register({
      kind: 'castle_guard',
      radius: 0.85,
      isAlive: () => !guard.dead && !!guard.mesh?.visible,
      getPos: () => guard.mesh?.position,
      takeDamage: ({ amount, hitPoint, game: g }) => {
        if (guard.dead) return
        guard.hp = (guard.hp ?? 110) - amount
        g?.sound?.play?.('clang')
        g?.dmgPopup?.(hitPoint, String(Math.round(amount)), 'hit')
        g?.crimeSystem?.triggerCrime?.(g, 'soldier')
        if (guard.hp <= 0) {
          guard.dead = true
          guard.mesh.visible = false
          g?.economy?.earn?.(45, g, 'Royal Guard loot')
          g?.vfx?.emitSparks?.(hitPoint, 18, 0xffd54f)
        }
      },
    })
  }
}
