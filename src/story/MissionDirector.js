import { V } from '../core/kit.js'
import { BOSS_ARENAS } from '../world/WorldExpansion.js'

const FIRSTIA_POS = V(-14, 0, 72)
const AETHERWIND_POS = V(-72, 0, -135)
const SHRINE_POS = V(BOSS_ARENAS[2].x, 0, BOSS_ARENAS[2].z)
const CITADEL_POS = V(BOSS_ARENAS[3].x, 0, BOSS_ARENAS[3].z)

/**
 * Full 3-Act Story Campaign Director:
 *  - Act 1: Operation Iron Rail (handled by core game.step 0..4)
 *  - Act 2: Whispers of the Abyssal Tide (act2Step 1..5)
 *  - Act 3: The Vorpal Eclipse — Siege of Rabituza Citadel (act3Step 1..6)
 */
export class MissionDirector {
  act = 1
  act2Step = 0
  act3Step = 0 // 0=locked, 1=drone recon+defense, 2=escort, 3=monoliths, 4=twin guards, 5=lycagon, 6=complete
  ambushSpawned = false
  act3DefenseSpawned = false
  act3GuardsSpawned = false
  hasTideKey = false
  hasCrown = false
  hasEclipseAura = false

  constructor(saved = null) {
    if (saved?.act === 2 || saved?.act === 3) {
      this.act = saved.act
      this.act2Step = saved.act2Step || 5
      this.act3Step = saved.act3Step || 1
      this.hasTideKey = !!saved.hasTideKey
      this.hasCrown = !!saved.hasCrown
      this.hasEclipseAura = !!saved.hasEclipseAura
    }
  }

  get title() {
    if (this.act === 3) return 'The Vorpal Eclipse'
    if (this.act === 2) return 'Whispers of the Abyssal Tide'
    return 'Operation: Iron Rail'
  }

  get objective() {
    if (this.act === 2) {
      return [
        '',
        'Travel to Aetherwind Timber Mill',
        'Survive the Night Ambush at Aetherwind',
        'Drive & swim to Moonlit Sea Shrine',
        'Defeat Abyssal Tide Weaver',
        'Act 2 Complete!',
      ][this.act2Step] || ''
    }
    if (this.act === 3) {
      return [
        '',
        'Launch Drone [C] (>22m) & defend Firstia',
        'Reach Rabituza Citadel mountain road',
        'Shatter 3 Eclipse Seal Monoliths',
        'Defeat the Twin Shadow Blade-Masters',
        'Defeat Lycagon the Nightslayer',
        'Campaign Complete! Golden Vorpal Aura unlocked',
      ][this.act3Step] || ''
    }
    return null
  }

  get target() {
    if (this.act === 2) {
      if (this.act2Step === 1 || this.act2Step === 2) return AETHERWIND_POS
      if (this.act2Step === 3 || this.act2Step === 4) return SHRINE_POS
    }
    if (this.act === 3) {
      if (this.act3Step === 1) return FIRSTIA_POS
      if (this.act3Step >= 2 && this.act3Step <= 5) return CITADEL_POS
    }
    return null
  }

  get eclipseActive() {
    return this.act === 3 && this.act3Step < 6
  }

  startAct2(game, silent = false) {
    if (this.act >= 2) return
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

  startAct3(game) {
    if (this.act >= 3) return
    this.act = 3
    this.act3Step = 1
    this.act3DefenseSpawned = false
    game.sound?.play?.('thunder')
    game.say?.(
      'The Vorpal Eclipse has begun! Launch your Drone [C] above 22m to scan Rabituza Citadel, then defend Firstia!',
      7,
    )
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

  jumpToAct3(step, game) {
    this.act = 3
    this.act2Step = 5
    this.act3Step = step
    this.hasCrown = true
    this.act3GuardsSpawned = false
    if (step === 3) {
      game.pos.set(CITADEL_POS.x, 3, CITADEL_POS.z + 16)
      game.cam.snap = true
      game.say?.('Act 3: Shatter the 3 glowing Eclipse Seal Monoliths!', 5)
    } else if (step === 5) {
      game.pos.set(CITADEL_POS.x, 3, CITADEL_POS.z + 12)
      game.cam.snap = true
      game.say?.('Act 3 Final Boss: Lycagon the Nightslayer!', 5)
    }
    game.save?.()
  }

  update(dt, game) {
    if (this.act === 1 && (game.core === 1 || game.step >= 4)) this.startAct2(game)

    const pos = game.pos
    // --- ACT 2 ---
    if (this.act === 2) {
      if (this.act2Step === 1 && Math.hypot(pos.x - AETHERWIND_POS.x, pos.z - AETHERWIND_POS.z) < 30) {
        this.act2Step = 2
        if (game.dayNight) game.dayNight.hour = 19.83
        game.say?.('Ambush! Nightslayer Wolves are emerging at Aetherwind! Defeat them for the Tide Shrine Key!', 6)
        this._spawnWolves(game, AETHERWIND_POS.x, AETHERWIND_POS.z, 3)
      }
      if (this.act2Step === 2 && this.ambushSpawned) {
        const alive = game.nightMonsters?.monsters?.filter((m) => m.alive)?.length || 0
        if (alive === 0) {
          this.hasTideKey = true
          this.act2Step = 3
          game.sound?.play?.('clear')
          game.vfx?.emitSparks?.(pos, 24, 0x38d9ff)
          game.say?.('Found the Tide Shrine Key! Drive & swim to Moonlit Sea Shrine!', 6)
          game.save?.()
        }
      }
      if (this.act2Step === 3 && Math.hypot(pos.x - SHRINE_POS.x, pos.z - SHRINE_POS.z) < 34) {
        this.act2Step = 4
        game.sound?.play?.('burst')
        game.say?.('The Abyssal Tide Weaver awakens! Watch its Tidal Halberd!', 6)
      }
      if (this.act2Step === 4 && game.abyssalBoss && !game.abyssalBoss.alive) {
        this.hasCrown = true
        this.act2Step = 5
        game.a.souls += 2
        game.shards += 20
        game.hp = game.maxHp
        game.sound?.play?.('clear')
        this.startAct3(game)
      }
      return
    }

    // --- ACT 3 ---
    if (this.act !== 3) return

    if (this.act3Step === 1) {
      if (!this.act3DefenseSpawned) {
        this.act3DefenseSpawned = true
        this._spawnWolves(game, FIRSTIA_POS.x, FIRSTIA_POS.z, 3)
        game.nightMonsters?._spawn?.('golem', FIRSTIA_POS.x + 10, FIRSTIA_POS.z - 8)
      }
      const scanned = game.view === 'drone' && game.cam.free.y > 22
      const alive = game.nightMonsters?.monsters?.filter((m) => m.alive)?.length || 0
      if (scanned || alive === 0) {
        this.act3Step = 2
        game.sound?.play?.('clear')
        game.say?.('Head north to Rabituza Sky Citadel!', 5)
        game.save?.()
      }
    } else if (this.act3Step === 2) {
      if (Math.hypot(pos.x - CITADEL_POS.x, pos.z - CITADEL_POS.z) < 28) {
        this.act3Step = 3
        game.say?.('Shatter all 3 glowing Eclipse Seal Monoliths inside the courtyard!', 5)
      }
    } else if (this.act3Step === 3) {
      const left = game.eclipseMonoliths?.filter((m) => !m.broken)?.length ?? 0
      if (left === 0) {
        this.act3Step = 4
        if (!this.act3GuardsSpawned) {
          this.act3GuardsSpawned = true
          this._spawnWolves(game, CITADEL_POS.x, CITADEL_POS.z, 2)
        }
        game.sound?.play?.('burst')
        game.say?.('The Inner Sanctum opens! Defeat the Twin Shadow Blade-Masters!', 5)
      }
    } else if (this.act3Step === 4) {
      const alive = game.nightMonsters?.monsters?.filter((m) => m.alive)?.length || 0
      if (alive === 0) {
        this.act3Step = 5
        game.sound?.play?.('thunder')
        game.say?.('Lycagon the Nightslayer descends onto the Eclipse Summit Arena!', 6)
      }
    } else if (this.act3Step === 5 && game.lycagon && !game.lycagon.alive) {
      this.act3Step = 6
      this.hasEclipseAura = true
      game.a.souls += 3
      game.shards += 40
      game.hp = game.maxHp
      game.sound?.play?.('clear')
      game.say?.('Daylight restored! Master Hunter Cape & Golden Vorpal Aura unlocked — YOU WON!', 9)
      game.save?.()
    }
  }

  _spawnWolves(game, x, z, count) {
    if (!game.nightMonsters) return
    this.ambushSpawned = true
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2
      game.nightMonsters._spawn('wolf', x + Math.cos(ang) * 14, z + Math.sin(ang) * 14)
    }
  }

  serialize() {
    return {
      act: this.act,
      act2Step: this.act2Step,
      act3Step: this.act3Step,
      hasTideKey: this.hasTideKey,
      hasCrown: this.hasCrown,
      hasEclipseAura: this.hasEclipseAura,
    }
  }
}
