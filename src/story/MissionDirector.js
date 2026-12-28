import { V } from '../core/kit.js'
import { BOSS_ARENAS } from '../world/WorldExpansion.js'

const AETHERWIND_POS = V(-72, 0, -135)
const SHRINE_POS = V(BOSS_ARENAS[2].x, 0, BOSS_ARENAS[2].z)

/**
 * Main Story Act 2: "Whispers of the Abyssal Tide"
 * Automatically unlocks after Act 1 ("Operation: Iron Rail") completes,
 * and can also be jumped to instantly from the `[` Developer Debug Drawer.
 */
export class MissionDirector {
  act = 1
  act2Step = 0 // 0=locked, 1=to Aetherwind, 2=ambush, 3=to Sea Shrine, 4=boss, 5=complete
  ambushSpawned = false
  ambushKills = 0
  hasTideKey = false
  hasCrown = false

  constructor(saved = null) {
    if (saved?.act === 2) {
      this.act = 2
      this.act2Step = saved.act2Step || 1
      this.hasTideKey = !!saved.hasTideKey
      this.hasCrown = !!saved.hasCrown
    }
  }

  get title() {
    return this.act === 2 ? 'Whispers of the Abyssal Tide' : 'Operation: Iron Rail'
  }

  get objective() {
    if (this.act !== 2) return null
    return [
      '',
      'Travel to Aetherwind Timber Mill',
      'Survive the Night Ambush at Aetherwind',
      'Drive & swim to Moonlit Sea Shrine',
      'Defeat Abyssal Tide Weaver',
      'Free-Roam Mastery unlocked (Abyssal Crown)',
    ][this.act2Step] || ''
  }

  get target() {
    if (this.act !== 2) return null
    if (this.act2Step === 1 || this.act2Step === 2) return AETHERWIND_POS
    if (this.act2Step === 3 || this.act2Step === 4) return SHRINE_POS
    return null
  }

  startAct2(game, silent = false) {
    if (this.act === 2 && this.act2Step > 0) return
    this.act = 2
    this.act2Step = 1
    if (!silent) {
      game.sound?.play?.('pip')
      game.say?.(
        'The Vorpal Core is resonating with the northern mountains! Board the Express Train or ride north to Aetherwind Timber Mill!',
        6.5,
      )
    }
    game.save?.()
  }

  jumpTo(step, game) {
    this.act = 2
    this.act2Step = step
    this.ambushSpawned = false
    if (step >= 3) this.hasTideKey = true
    if (step === 1 || step === 2) {
      game.pos.set(AETHERWIND_POS.x + 8, 2, AETHERWIND_POS.z + 18)
      game.cam.snap = true
      game.say?.('Act 2 started at Aetherwind Timber Mill!', 4)
    } else if (step === 3 || step === 4) {
      game.pos.set(SHRINE_POS.x - 10, 2, SHRINE_POS.z + 18)
      game.cam.snap = true
      game.say?.('Act 2: Approaching the Moonlit Sea Shrine!', 4)
    }
    game.save?.()
  }

  update(dt, game) {
    // Auto-chain Act 2 after claiming the Vorpal Core in Act 1
    if (this.act === 1 && (game.core === 1 || game.step >= 4)) {
      this.startAct2(game)
    }
    if (this.act !== 2) return

    const pos = game.pos
    // Checkpoint 1 -> 2: Arrival at Aetherwind Timber Mill triggers Dusk/Night Ambush
    if (this.act2Step === 1 && Math.hypot(pos.x - AETHERWIND_POS.x, pos.z - AETHERWIND_POS.z) < 30) {
      this.act2Step = 2
      if (game.dayNight) game.dayNight.hour = 19.83 // 19:50 dusk!
      game.say?.('Ambush! Nightslayer Wolves are emerging at Aetherwind! Defeat them for the Tide Shrine Key!', 6)
      this._spawnAmbush(game)
    }

    // Checkpoint 2 -> 3: Ambush cleared -> drop Tide Shrine Key
    if (this.act2Step === 2 && this.ambushSpawned) {
      const aliveWolves = game.nightMonsters?.monsters?.filter((m) => m.alive)?.length || 0
      if (aliveWolves === 0) {
        this.hasTideKey = true
        this.act2Step = 3
        game.sound?.play?.('clear')
        game.vfx?.emitSparks?.(pos, 24, 0x38d9ff)
        game.say?.(
          'Found the Tide Shrine Key! Grab a Bike or Rally Car down the coastal highway, then swim to Moonlit Sea Shrine!',
          7,
        )
        game.save?.()
      }
    }

    // Checkpoint 3 -> 4: Arrival at Moonlit Sea Shrine island
    if (this.act2Step === 3 && Math.hypot(pos.x - SHRINE_POS.x, pos.z - SHRINE_POS.z) < 34) {
      this.act2Step = 4
      game.sound?.play?.('burst')
      game.say?.('The Abyssal Tide Weaver awakens! Watch its Tidal Halberd and jump the Wave Ring!', 6)
    }

    // Checkpoint 4 -> 5: Boss defeated
    if (this.act2Step === 4 && game.abyssalBoss && !game.abyssalBoss.alive) {
      this.hasCrown = true
      this.act2Step = 5
      game.a.souls += 2
      game.shards += 20
      game.hp = game.maxHp
      game.sound?.play?.('clear')
      game.say?.('Abyssal Crown claimed! Act 2 complete — Free-Roam Mastery unlocked!', 8)
      game.save?.()
    }
  }

  _spawnAmbush(game) {
    if (this.ambushSpawned || !game.nightMonsters) return
    this.ambushSpawned = true
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2
      game.nightMonsters._spawn(
        'wolf',
        AETHERWIND_POS.x + Math.cos(ang) * 16,
        AETHERWIND_POS.z + Math.sin(ang) * 16,
      )
    }
  }

  serialize() {
    return {
      act: this.act,
      act2Step: this.act2Step,
      hasTideKey: this.hasTideKey,
      hasCrown: this.hasCrown,
    }
  }
}
