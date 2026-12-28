// src/story/EconomySystem.js — Gold/Mahni economy, blade forge, tavern food, vehicle tuning & loot selling.

export const STORAGE_KEY = 'skylanceGold'

export const BLADE_TIERS = [
  { tier: 0, name: 'Frontier Steel', cost: 0, dmgMult: 1.0, desc: 'Balanced twin iron blades issued at Firstia.' },
  { tier: 1, name: 'Vorpal Edge', cost: 80, dmgMult: 1.25, desc: '+25% damage. Honed with shimmering Vorpal dust.' },
  { tier: 2, name: 'Abyssal Fang', cost: 160, dmgMult: 1.5, desc: '+50% damage. Tempered in deep tide-steel.' },
  { tier: 3, name: 'Eclipse Sovereign', cost: 280, dmgMult: 1.75, desc: '+75% damage. Crown-forged edge of legend.' },
]

export const FOOD_ITEMS = {
  meat: { id: 'meat', name: 'Roasted Frontier Meat', cost: 25, hp: 35, staminaFull: false, desc: 'Restores +35 HP immediately.' },
  stew: { id: 'stew', name: 'Royal Vorpal Stew', cost: 55, hp: 75, staminaFull: false, desc: 'Restores +75 HP immediately.' },
  tonic: { id: 'tonic', name: 'Stamina Tonic', cost: 30, hp: 0, staminaFull: true, desc: 'Fully restores Stamina immediately.' },
}

export const LOOT_PRICES = {
  rawMeat: { key: 'rawMeat', name: 'Raw Meat', price: 12 },
  wolfFang: { key: 'wolfFang', name: 'Wolf Fang', price: 22 },
  crystalCore: { key: 'crystalCore', name: 'Crystal Core', price: 45 },
}

export const MAX_BLADE_TIER = 3
export const MAX_VEHICLE_TIER = 3

export class EconomySystem {
  gold = 100
  bladeTier = 0
  vehicleTier = 0
  onChange = null

  constructor(saved = null) {
    this._loadPersistedGold()
    if (saved) this.load(saved)
  }

  _loadPersistedGold() {
    try {
      const raw = globalThis.localStorage?.getItem(STORAGE_KEY)
      if (raw !== null && raw !== undefined) {
        const parsed = Number(raw)
        if (Number.isFinite(parsed) && parsed >= 0) {
          this.gold = Math.floor(parsed)
        }
      }
    } catch {
      // Ignore storage access errors
    }
  }

  _persistGold() {
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, String(this.gold))
    } catch {
      // Ignore storage access errors
    }
  }

  _playCoin(game, spending = false) {
    const tone = game?.sound?.tone
    if (typeof tone !== 'function') return
    try {
      if (spending) {
        tone.call(game.sound, 740, 0.06, 'triangle', 0.1)
        setTimeout(() => {
          try {
            tone.call(game.sound, 520, 0.08, 'triangle', 0.08)
          } catch {
            // Ignore audio errors
          }
        }, 55)
      } else {
        tone.call(game.sound, 988, 0.065, 'sine', 0.11)
        setTimeout(() => {
          try {
            tone.call(game.sound, 1319, 0.11, 'sine', 0.1)
          } catch {
            // Ignore audio errors
          }
        }, 60)
      }
    } catch {
      // Ignore audio errors
    }
  }

  _notify() {
    this._persistGold()
    this.onChange?.(this)
  }

  get bladeDamageMult() {
    return 1 + this.bladeTier * 0.25
  }

  get bladeInfo() {
    return BLADE_TIERS[this.bladeTier] || BLADE_TIERS[0]
  }

  get nextBladeInfo() {
    return this.bladeTier < MAX_BLADE_TIER ? BLADE_TIERS[this.bladeTier + 1] : null
  }

  get vehicleTuneCost() {
    if (this.vehicleTier >= MAX_VEHICLE_TIER) return null
    return 40 + this.vehicleTier * 15
  }

  get vehicleSpeedMult() {
    return 1 + this.vehicleTier * 0.15
  }

  earn(amount, game, label = '') {
    const gain = Math.floor(Number(amount) || 0)
    if (gain <= 0) return false
    this.gold += gain
    this._playCoin(game, false)
    this._notify()
    const msg = label ? `+${gain}g (${label})` : `+${gain}g`
    game?.say?.(msg, 2.2)
    game?.save?.()
    return true
  }

  spend(amount, game) {
    const cost = Math.floor(Number(amount) || 0)
    if (cost <= 0) return true
    if (this.gold < cost) {
      game?.say?.(`Not enough gold! Need ${cost}g (have ${this.gold}g).`, 2.4)
      return false
    }
    this.gold -= cost
    this._playCoin(game, true)
    this._notify()
    game?.save?.()
    return true
  }

  upgradeBlade(game) {
    const next = this.nextBladeInfo
    if (!next) {
      game?.say?.('Twin Blades are already Eclipse Sovereign (MAX)!', 2.4)
      return false
    }
    if (!this.spend(next.cost, game)) return false
    this.bladeTier = next.tier
    if (game) {
      game.bladeTier = this.bladeTier
      game.bladeDamageMult = this.bladeDamageMult
      game.vfx?.emitSparks?.(game.pos, 18, next.color || 0xffd15c)
      game.say?.(`Forged ${next.name}! (+${this.bladeTier * 25}% blade damage)`, 3.2)
      game.save?.()
    }
    this._notify()
    return true
  }

  buyFood(kind, game) {
    const item = FOOD_ITEMS[kind]
    if (!item) return false
    if (!this.spend(item.cost, game)) return false

    if (game) {
      if (item.hp > 0) {
        const maxHp = Number.isFinite(game.maxHp) ? game.maxHp : 100
        const curHp = Number.isFinite(game.hp) ? game.hp : maxHp
        game.hp = Math.min(maxHp, curHp + item.hp)
        game.vfx?.emitSparks?.(game.pos, 12, 0x5eeea0)
        game.say?.(`Ate ${item.name} (+${item.hp} HP)!`, 2.6)
      }
      if (item.staminaFull) {
        const maxStam = Number.isFinite(game.maxStamina) ? game.maxStamina : 100
        game.stamina = maxStam
        if (game.hero && Number.isFinite(game.hero.stamina)) {
          game.hero.stamina = game.hero.maxStamina ?? maxStam
        }
        game.vfx?.emitSparks?.(game.pos, 12, 0x62d4ff)
        game.say?.(`Drank ${item.name}! Stamina fully restored.`, 2.6)
      }
      game.save?.()
    }
    this._notify()
    return true
  }

  tuneVehicle(game) {
    const cost = this.vehicleTuneCost
    if (cost === null) {
      game?.say?.('Vehicle & Mount are already fully tuned (MAX)!', 2.4)
      return false
    }
    if (!this.spend(cost, game)) return false
    this.vehicleTier += 1
    if (game) {
      game.vehicleTier = this.vehicleTier
      game.vehicleSpeedMult = this.vehicleSpeedMult
      game.horseSpeedMult = this.vehicleSpeedMult
      game.vfx?.emitSparks?.(game.pos, 14, 0xffbe55)
      game.say?.(
        `Tuned Vehicle & Stables to Tier ${this.vehicleTier}! (+${this.vehicleTier * 15}% speed/gallop)`,
        3.2,
      )
      game.save?.()
    }
    this._notify()
    return true
  }

  getLootCounts(game) {
    const counts = { rawMeat: 0, wolfFang: 0, crystalCore: 0 }
    if (!game) return counts
    for (const key of Object.keys(LOOT_PRICES)) {
      if (game.inv?.count && game.inv.count(key) > 0) {
        counts[key] = game.inv.count(key)
      } else if (Number.isFinite(game.loot?.[key]) && game.loot[key] > 0) {
        counts[key] = Math.floor(game.loot[key])
      } else if (Number.isFinite(game[key]) && game[key] > 0) {
        counts[key] = Math.floor(game[key])
      }
    }
    return counts
  }

  sellLoot(game) {
    if (!game) return 0
    const counts = this.getLootCounts(game)
    let totalGold = 0
    const soldParts = []

    for (const [key, def] of Object.entries(LOOT_PRICES)) {
      const qty = counts[key] || 0
      if (qty <= 0) continue
      totalGold += qty * def.price
      soldParts.push(`${qty}× ${def.name}`)

      if (game.inv?.count && game.inv.count(key) > 0 && game.inv.remove) {
        game.inv.remove(key, qty)
      }
      if (game.loot && Number.isFinite(game.loot[key])) {
        game.loot[key] = 0
      }
      if (Number.isFinite(game[key])) {
        game[key] = 0
      }
    }

    if (totalGold <= 0) {
      game?.say?.('No loot drops to sell yet!', 2.2)
      return 0
    }

    this.earn(totalGold, game, `Sold ${soldParts.join(', ')}`)
    return totalGold
  }

  serialize() {
    return {
      gold: this.gold,
      bladeTier: this.bladeTier,
      vehicleTier: this.vehicleTier,
    }
  }

  load(data) {
    if (!data || typeof data !== 'object') return
    if (Number.isFinite(data.gold) && data.gold >= 0) {
      this.gold = Math.floor(data.gold)
    }
    if (Number.isFinite(data.bladeTier)) {
      this.bladeTier = Math.max(0, Math.min(MAX_BLADE_TIER, Math.floor(data.bladeTier)))
    }
    if (Number.isFinite(data.vehicleTier)) {
      this.vehicleTier = Math.max(0, Math.min(MAX_VEHICLE_TIER, Math.floor(data.vehicleTier)))
    }
    this._persistGold()
  }
}
