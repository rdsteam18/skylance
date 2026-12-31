import {buildNightBeast} from './NightBeast.js'
import * as T from 'three'
import {buildRevenant} from './BoneRevenant.js'
import { box, cyl, ball, group, PI, V, clamp, damp } from '../core/kit.js'
import { floorAt } from '../world/terrain.js'
import { BOSS_ARENAS } from '../world/WorldExpansion.js'
import { disposeObject } from '../stability/dispose.mjs'
import { EnemyPool } from '../core/EnemyPool.js'

const WATER_LEVEL = -1.65
const DEEP_WATER_Y = -1.85
const DRY_SPAWN_Y = -1.35
const ACTIVE_RADIUS = 90.0
const CULL_RADIUS = 115.0

// Castle moat ring bounds (matches CastleLayout.js / terrain.js)
const CASTLE_X = -220
const CASTLE_Z = -220
const CITADEL = BOSS_ARENAS[3]

function isInCastleMoat(x, z) {
  const dx = Math.abs(x - CASTLE_X)
  const dz = Math.abs(z - CASTLE_Z)
  const inOuter = dx < 62.5 && dz < 67.5
  const inInner = dx < 53.0 && dz < 58.0
  if (!inOuter || inInner) return false
  // Allow crossing on the south drawbridge
  if (Math.abs(x - CASTLE_X) < 3.2 && z >= -164 && z <= -150) return false
  return true
}

function isInSolidLand(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false
  if (floorAt(x, z) < DEEP_WATER_Y) return false
  if (isInCastleMoat(x, z)) return false
  return true
}

function monsterGroundY(x, z) {
  const base = floorAt(x, z)
  // Stand on top of Rabituza Citadel's raised golden courtyard deck
  if (Math.hypot(x - CITADEL.x, z - CITADEL.z) < 22.0) return base
  // Stand on top of Sunken Timber Gorge stone plinth
  const gorge = BOSS_ARENAS[1]
  if (Math.hypot(x - gorge.x, z - gorge.z) < 14.3) return base + 0.3
  return base
}

/**
 * Nocturnal Night Monsters (emerge 20:00 -> 05:00):
 *  - Nightslayer Shadow Wolves (glowing crimson eyes, pack stalkers)
 *  - Obsidian Crystal Golems (glowing amber weak-point core)
 * Stay out of deep water (ocean, lakes, river), castle moat, and closed houses.
 * Dissolve cleanly into golden embers at sunrise (05:30).
 */
export class NightMonsterSystem {
  monsters = []
  spawnTimer = 4

  constructor(scene) {
    this.scene = scene
    // Shared telegraph ring geometry (retained during individual monster disposal)
    this.telegraphGeo = new T.RingGeometry(0.9, 1.35, 24)
    this.telegraphGeo.rotateX(-PI * 0.5)
    this._flowDir = { x: 0, z: 0 }
    this._sep = { x: 0, z: 0 }
    this.pool = new EnemyPool({
      wolf: (k) => this._createPooled(k),
      golem: (k) => this._createPooled(k),
      skeleton: (k) => this._createPooled(k),
    })
  }

  /** Pre-allocates enemy rigs behind the loading screen so combat spawns reuse memory. */
  prewarmPool(counts = { wolf: 4, golem: 2, skeleton: 3 }) {
    return this.pool.prewarm(counts)
  }

  getPoolStats() {
    return this.pool.getStats()
  }

  getPooledObjects() {
    return this.pool.getAllPooledObjects()
  }

  _findDrySpawn(x, z, game) {
    const check = (tx, tz) => {
      if (!Number.isFinite(tx) || !Number.isFinite(tz)) return false
      if (floorAt(tx, tz) < DRY_SPAWN_Y) return false
      if (isInCastleMoat(tx, tz)) return false
      if (this._insideHouse(tx, tz, game, 5.2)) return false
      return true
    }
    if (check(x, z)) return { x, z }
    for (let r = 4; r <= 24; r += 4) {
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * PI * 2
        const tx = x + Math.cos(ang) * r
        const tz = z + Math.sin(ang) * r
        if (check(tx, tz)) return { x: tx, z: tz }
      }
    }
    return null
  }

  _insideHouse(x, z, game, pad = 4.9) {
    if (!game?.houses) return false
    for (let i = 0; i < game.houses.length; i++) {
      const h = game.houses[i]
      if (!h?.worldPos) continue
      if (Math.hypot(x - h.worldPos.x, z - h.worldPos.z) < pad) return true
    }
    return false
  }

  _pushOutOfHouses(p, game, pad = 5.1) {
    if (!game?.houses) return
    for (let i = 0; i < game.houses.length; i++) {
      const h = game.houses[i]
      if (!h?.worldPos) continue
      const dx = p.x - h.worldPos.x
      const dz = p.z - h.worldPos.z
      const d = Math.hypot(dx, dz)
      if (d < pad) {
        if (d > 1e-4) {
          p.x = h.worldPos.x + (dx / d) * pad
          p.z = h.worldPos.z + (dz / d) * pad
        } else {
          p.z = h.worldPos.z + pad
        }
      }
    }
  }

  _createPooled(kind) {
    const isWolf = kind === 'wolf'
    const root = group(this.scene, 0, -999, 0)
    root.visible = false

    const telegraphMat = new T.MeshBasicMaterial({
      color: isWolf ? 0xff2c38 : 0xffa624,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
    const telegraph = new T.Mesh(this.telegraphGeo, telegraphMat)
    telegraph.position.y = 0.08
    telegraph.scale.setScalar(isWolf ? 1.15 : 1.5)
    root.add(telegraph)

    let accentMat
    let legs = []
    let skeleton, beast
    if (kind === 'skeleton') {
      skeleton = buildRevenant(root)
      accentMat = skeleton.eyes
    } else {
      beast = buildNightBeast(root, isWolf, this.textureBeast)
      legs = beast.legs
      accentMat = beast.accentMat
    }

    return {
      kind,
      skeleton,
      beast,
      root,
      legs,
      telegraph,
      telegraphMat,
      accentMat,
      baseAccent: skeleton ? 0x20ffed : isWolf ? 0xff2c38 : 0xffa624,
      hp: skeleton ? 72 : isWolf ? 50 : 120,
      maxHp: skeleton ? 72 : isWolf ? 50 : 120,
      state: 'chase', // chase | wind | recover
      stateTimer: 0,
      attackCd: 0.6,
      hitFlash: 0,
      knock: V(),
      alive: false,
      parried: false,
    }
  }

  _spawn(kind, x, z, game = null) {
    const safe = this._findDrySpawn(x, z, game)
    if (!safe) return null
    const sx = safe.x
    const sz = safe.z
    const y = monsterGroundY(sx, sz)
    const m = this.pool.acquire(kind, (entry) => {
      entry.root.position.set(sx, y, sz)
      entry.root.rotation.set(0, 0, 0)
      entry.hp = entry.maxHp
      entry.state = 'chase'
      entry.stateTimer = 0
      entry.attackCd = 0.6
      entry.hitFlash = 0
      entry.parried = false
      entry.knock.set(0, 0, 0)
      entry.telegraphMat.opacity = 0
      entry.accentMat.emissive.setHex(entry.baseAccent)
      entry.accentMat.emissiveIntensity = kind === 'wolf' ? 3.4 : 3.0
    })
    if (!m) return null
    this.monsters.push(m)
    game?.sound?.playEnemy?.('alert', m.root.position)
    return m
  }

  _moveWithConstraints(p, moveX, moveZ, game) {
    const nx = p.x + moveX
    const nz = p.z + moveZ
    if (isInSolidLand(nx, nz)) {
      p.x = nx
      p.z = nz
    } else if (isInSolidLand(nx, p.z)) {
      p.x = nx
    } else if (isInSolidLand(p.x, nz)) {
      p.z = nz
    }
    // Never clip inside houses, westVillage buildings, or Castle walls
    this._pushOutOfHouses(p, game, 5.1)
    game?.westVillage?.collide?.(p)
    game?.castle?.collide?.(p)
  }

  update(dt, isNight, game) {
    if (!game?.pos) return
    const step = clamp(dt || 0, 0, 0.1)

    // At sunrise, dissolve surviving night monsters into golden embers & return to pool
    if (!isNight && this.monsters.length > 0) {
      for (const m of this.monsters) {
        game.vfx?.emitSparks?.(m.root.position, 10, 0xffd15c)
        this.pool.release(m)
      }
      this.monsters.length = 0
      return
    }
    if (!isNight) return

    const pos = game.pos
    if (!Number.isFinite(pos.x) || !Number.isFinite(pos.z)) return
    const now = (game.time || 0)
    // Keep monsters out of safe village hub (Firstia center)
    const inSafeZone = Math.hypot(pos.x, pos.z - 72) < 28
    const playerIndoors = !!(
      game.inInterior === true ||
      game.isIndoors === true ||
      game.castle?.belowGround?.(pos.x, pos.z, pos.y)
    )

    if (!inSafeZone && !playerIndoors) {
      this.spawnTimer -= step
      if (this.spawnTimer <= 0 && this.monsters.length < 6) {
        this.spawnTimer = 8
        const ang = Math.random() * PI * 2
        const dist = 35 + Math.random() * 25
        const sx = pos.x + Math.cos(ang) * dist
        const sz = pos.z + Math.sin(ang) * dist
        const roll = Math.random()
        this._spawn(!this.monsters.length || roll < 0.35 ? 'skeleton' : roll < 0.77 ? 'wolf' : 'golem', sx, sz, game)
      }
    }

    const playerInDeepWater = pos.y < WATER_LEVEL - 0.1 && floorAt(pos.x, pos.z) < DEEP_WATER_Y

    for (let i = this.monsters.length - 1; i >= 0; i--) {
      const m = this.monsters[i]
      if (!m || !m.alive) {
        if (m) this.pool.release(m)
        this.monsters.splice(i, 1)
        continue
      }

      const p = m.root.position
      const rawDx = pos.x - p.x
      const rawDz = pos.z - p.z
      const dSq = rawDx * rawDx + rawDz * rawDz

      // Cull and fully pause far-away monsters (zero AI/pose/terrain CPU)
      if (dSq > CULL_RADIUS * CULL_RADIUS) {
        m.root.visible = false
        m.state = 'chase'
        m.stateTimer = 0
        m.telegraphMat.opacity = 0
        continue
      }
      m.root.visible = true

      // Pause AI & pose updates outside ACTIVE_RADIUS (still visible until CULL_RADIUS)
      if (dSq > ACTIVE_RADIUS * ACTIVE_RADIUS) {
        m.state = 'chase'
        m.stateTimer = 0
        m.telegraphMat.opacity = 0
        continue
      }

      const isWolf = m.kind === 'wolf'
      const attackRange = isWolf ? 2.4 : 2.85
      m.attackCd = Math.max(0, m.attackCd - step)
      if (m.hitFlash > 0) {
        m.hitFlash = Math.max(0, m.hitFlash - step)
        m.accentMat.emissive.setHex(0xffffff)
        m.accentMat.emissiveIntensity = 5.0
      } else if (m.state !== 'wind') {
        m.accentMat.emissive.setHex(m.baseAccent)
        m.accentMat.emissiveIntensity = isWolf ? 3.4 : 3.0
      }

      const d = Math.sqrt(dSq)
      const dx = d > 1e-4 ? rawDx / d : 0
      const dz = d > 1e-4 ? rawDz / d : 1
      const yaw = d > 1e-4 ? Math.atan2(-rawDx, -rawDz) : m.root.rotation.y

      // Safe sanctuary: monsters CANNOT enter houses/interiors or attack through closed doors/walls
      if (playerIndoors) {
        m.state = 'chase'
        m.stateTimer = 0
        m.attackCd = Math.max(m.attackCd, 0.55)
        m.telegraphMat.opacity = damp(m.telegraphMat.opacity, 0, 10, step)
        if (d < 24) {
          m.root.scale.set(
            damp(m.root.scale.x, 1, 8, step),
            damp(m.root.scale.y, 1, 8, step),
            damp(m.root.scale.z, 1, 8, step),
          )
          m.legs.forEach((l) => (l.rotation.x = damp(l.rotation.x, 0, 8, step)))
          this._pushOutOfHouses(p, game, 6.2)
          p.y = monsterGroundY(p.x, p.z)
          m.root.rotation.y = yaw
        }
        continue
      }

      // Apply knockback safely (respecting shoreline & walls)
      if (m.knock.lengthSq() > 0.01) {
        this._moveWithConstraints(p, m.knock.x * step, m.knock.z * step, game)
        m.knock.multiplyScalar(Math.exp(-step * 8))
      }

      m.beast?.pose(now,m.state==='wind'?Math.min(1,((isWolf?.52:.78)-m.stateTimer)*4):0,
        m.state==='recover'&&!m.parried?Math.max(0,1-((isWolf?.42:.72)-m.stateTimer)*3):0)
      m.skeleton?.pose(now,m.parried?'stunned':m.state,m.stateTimer,m.state==='chase'&&d>attackRange&&!playerInDeepWater&&!playerIndoors)

      // Smooth state machine: chase -> wind (clear telegraph) -> single strike -> recover
      if (m.state === 'chase') {
        m.telegraphMat.opacity = damp(m.telegraphMat.opacity, 0, 10, step)
        if (d > attackRange && !playerInDeepWater) {
          const spd = isWolf ? 5.6 : 2.9
          const beforeX = p.x
          const beforeZ = p.z
          let moveDirX = dx
          let moveDirZ = dz
          if (game?.flowField?.sample?.(p.x, p.z, this._flowDir)) {
            moveDirX = this._flowDir.x
            moveDirZ = this._flowDir.z
          }
          if (game?.enemyGrid?.computeSeparation?.(m, p.x, p.z, 3.6, this._sep)) {
            moveDirX += this._sep.x * 0.55
            moveDirZ += this._sep.z * 0.55
            const mLen = Math.hypot(moveDirX, moveDirZ)
            if (mLen > 1e-4) {
              moveDirX /= mLen
              moveDirZ /= mLen
            }
          }
          this._moveWithConstraints(p, moveDirX * spd * step, moveDirZ * spd * step, game)
          const moved = Math.hypot(p.x - beforeX, p.z - beforeZ) > 0.004
          if (moved) {
            const stride = isWolf ? 11 : 5
            m.legs.forEach((l, idx) => (l.rotation.x = Math.sin(now * stride + (isWolf && idx >= 2 ? 3-idx : idx) * PI) * (isWolf ? 0.5 : 0.3)))
            m.root.scale.y = damp(m.root.scale.y, 1 + Math.sin(now * 8) * 0.035, 10, step)
          } else {
            m.legs.forEach((l) => (l.rotation.x = damp(l.rotation.x, 0, 8, step)))
            m.root.scale.y = damp(m.root.scale.y, 1, 8, step)
          }
          m.root.scale.x = damp(m.root.scale.x, 1, 8, step)
          m.root.scale.z = damp(m.root.scale.z, 1, 8, step)
        } else if (d <= attackRange && m.attackCd <= 0 && Math.abs(pos.y - p.y) < 2.8) {
          m.state = 'wind'
          m.parried=false
          m.stateTimer = isWolf ? 0.52 : 0.78
          m.legs.forEach((l) => (l.rotation.x = damp(l.rotation.x, -0.25, 10, step)))
        } else {
          // Waiting at shoreline while player swims, or cooldown ticking
          m.legs.forEach((l) => (l.rotation.x = damp(l.rotation.x, 0, 8, step)))
          m.root.scale.set(
            damp(m.root.scale.x, 1, 8, step),
            damp(m.root.scale.y, 1, 8, step),
            damp(m.root.scale.z, 1, 8, step),
          )
        }
        m.root.rotation.y = yaw
      } else if (m.state === 'wind') {
        m.stateTimer -= step
        const pulse = 0.45 + Math.sin(now * 26) * 0.32
        m.telegraphMat.opacity = pulse
        m.telegraphMat.color.setHex(m.stateTimer < 0.28 ? 0xffdf55 : m.baseAccent)
        m.accentMat.emissive.setHex(m.stateTimer < 0.28 ? 0xffdf55 : m.baseAccent)
        m.accentMat.emissiveIntensity = 4.6
        // Clear anticipation crouch before striking
        m.root.scale.set(
          damp(m.root.scale.x, 1.12, 12, step),
          damp(m.root.scale.y, 0.84, 12, step),
          damp(m.root.scale.z, 1.1, 12, step),
        )
        m.root.rotation.y = yaw

        if (m.stateTimer <= 0) {
          // Execute single crisp strike
          m.state = 'recover'
          m.stateTimer = isWolf ? 0.42 : 0.72
          m.attackCd = isWolf ? 1.25 : 1.95
          m.telegraphMat.opacity = 0
          m.root.scale.set(0.95, 1.08, 1.18)

          if (d <= attackRange + 0.65 && Math.abs(pos.y - p.y) < 2.8 && !playerIndoors) {
            if (game.a?.guard > 0) {
              game.sound?.play?.('parry')
              m.knock.set(-dx * 9, 0, -dz * 9)
              m.stateTimer = isWolf ? 1.1 : 1.5
              m.parried=true
              game.fx?.flash?.(pos, 0x35fff3)
              game.dmgPopup?.(pos, 'PARRY!', 'parry')
            } else if (game.a?.dodge <= 0) {
              const hurt = isWolf ? 11 : 20
              game.hp = Math.max(0, game.hp - hurt)
              game.sound?.play?.('hit')
              game.dmgPopup?.(pos, '-' + hurt, 'hurt')
            }
          }
        }
      } else if (m.state === 'recover') {
        m.stateTimer -= step
        m.telegraphMat.opacity = damp(m.telegraphMat.opacity, 0, 12, step)
        m.root.scale.set(
          damp(m.root.scale.x, 1, 7, step),
          damp(m.root.scale.y, 1, 7, step),
          damp(m.root.scale.z, 1, 7, step),
        )
        m.legs.forEach((l) => (l.rotation.x = damp(l.rotation.x, 0, 6, step)))
        if (m.stateTimer <= 0) {
          m.state = 'chase'
        }
      }

      if(m.skeleton)m.root.scale.setScalar(1)
      // Snap cleanly to dry ground (or Rabituza courtyard deck)
      p.y = monsterGroundY(p.x, p.z)
    }
  }

  /**
   * Called by player attacks (`Left Click` / `2-7`) to hit night monsters.
   */
  damageNearby(pos, range, dmg, knockback, game) {
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.z)) return
    for (const m of this.monsters) {
      if (!m?.alive) continue
      const p = m.root.position
      if (Math.abs(p.y - pos.y) > 4.0) continue
      const d = Math.hypot(p.x - pos.x, p.z - pos.z)
      const hitRadius = m.kind === 'wolf' ? 0.9 : 1.25
      if (d > range + hitRadius) continue
      const dx = d > 1e-4 ? (p.x - pos.x) / d : 0
      const dz = d > 1e-4 ? (p.z - pos.z) / d : 1
      m.hp -= dmg
      m.hitFlash = 0.14
      m.knock.set(dx * knockback, 0, dz * knockback)
      game.vfx?.emitImpactBurst?.(p, { x: dx, z: dz }, 12)
      if (game.sound?.playEnemy) game.sound.playEnemy('hit', p)
      else game.sound?.play?.('hit')
      game.dmgPopup?.(p, String(Math.round(dmg)), 'hit')
      if (m.hp <= 0) {
        m.alive = false
        game.sound?.playEnemy?.('death', p)
        game.shards = (game.shards || 0) + (m.kind === 'wolf' ? 3 : 6)
        if (game.loot) game.loot.foodCount += 1
        if (game.parts) {
          if (m.kind === 'wolf') {
            game.parts.wolfFang = (game.parts.wolfFang || 0) + 1
            game.parts.rawMeat = (game.parts.rawMeat || 0) + 1
          } else if(!m.skeleton) {
            game.parts.crystalCore = (game.parts.crystalCore || 0) + 1
          }
        }
        game.vfx?.emitSparks?.(p, 18, 0xffc84a)
        game.say?.(
          m.skeleton?'Bone Revenant defeated! (+6 shards, +1 food)':m.kind === 'wolf'
            ? 'Shadow Wolf defeated! (+3 shards, +1 Fang, +1 Meat)'
            : 'Crystal Golem shattered! (+6 shards, +1 Crystal Core)',
          3.2,
        )
      }
    }
  }

  dispose() {
    for (const m of this.monsters) {
      if (m?.root) disposeObject(m.root, { retain: [this.telegraphGeo,...(this.sharedMaps||[])] })
    }
    this.monsters.length = 0
    this.pool?.dispose?.((m) => {
      if (m?.root) disposeObject(m.root, { retain: [this.telegraphGeo, ...(this.sharedMaps || [])] })
    })
    this.telegraphGeo?.dispose?.()
  }
}
