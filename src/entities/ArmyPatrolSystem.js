// src/entities/ArmyPatrolSystem.js
// Living garrison patrol AI across Castle, Firstia Grand Town, Aetherwind, and Tidewatch Harbor.
// Reuses createSoldierRig from ./SoldierRigFactory.js.
// Features villager-defense AI (only engages monsters threatening living villagers within 14m,
// disengages past 20m, zero player bounty/gold/say rewards on soldier kills),
// friendly closed-loop patrols with Kestrel salute, and damageNearby() crime hook.
// ZERO external URLs, ZERO THREE.PointLights, ZERO per-frame allocations inside update().

import * as THREE from 'three'
import { createSoldierRig } from './SoldierRigFactory.js'
import { floorAt } from '../world/terrain.js'

const AGGRO_RANGE = 28.0
const AGGRO_RANGE_SQ = AGGRO_RANGE * AGGRO_RANGE
const VILLAGER_DEFENSE_RADIUS = 14.0
const VILLAGER_DEFENSE_RADIUS_SQ = VILLAGER_DEFENSE_RADIUS * VILLAGER_DEFENSE_RADIUS
const VILLAGER_DISENGAGE_RADIUS = 20.0
const VILLAGER_DISENGAGE_RADIUS_SQ = VILLAGER_DISENGAGE_RADIUS * VILLAGER_DISENGAGE_RADIUS
const SALUTE_RANGE = 8.5
const SALUTE_RANGE_SQ = SALUTE_RANGE * SALUTE_RANGE
const ACTIVE_COMBAT_RADIUS = 72.0
const ACTIVE_COMBAT_RADIUS_SQ = ACTIVE_COMBAT_RADIUS * ACTIVE_COMBAT_RADIUS
const CASTLE_DEFEND_RADIUS = 78.0
const CASTLE_DEFEND_RADIUS_SQ = CASTLE_DEFEND_RADIUS * CASTLE_DEFEND_RADIUS
const VILLAGE_SCAN_RADIUS = 68.0
const VILLAGE_SCAN_RADIUS_SQ = VILLAGE_SCAN_RADIUS * VILLAGE_SCAN_RADIUS
const VISIBLE_RADIUS_DESKTOP = 120.0
const VISIBLE_RADIUS_DESKTOP_SQ = VISIBLE_RADIUS_DESKTOP * VISIBLE_RADIUS_DESKTOP
const VISIBLE_RADIUS_MOBILE = 95.0
const VISIBLE_RADIUS_MOBILE_SQ = VISIBLE_RADIUS_MOBILE * VISIBLE_RADIUS_MOBILE
const CASTLE_CENTER_X = -220.0
const CASTLE_CENTER_Z = -220.0
const MOBILE_MAX_ACTIVE = 12

const GARRISON_SPECS = [
  { name:'West Village', cx:-220, cz:-81, archetype:'royal', desktopCount:4, mobileCount:2,
    radius:16, hp:90, dmg:22, patrolSpeed:2.4, chaseSpeed:6.5, attackRange:2.65, attackCd:1.1 },
  {
    name: 'Castle',
    cx: -220,
    cz: -220,
    archetype: 'royal',
    desktopCount: 6,
    mobileCount: 3,
    radius: 18,
    hp: 95,
    dmg: 26,
    patrolSpeed: 2.35,
    chaseSpeed: 6.1,
    attackRange: 2.55,
    attackCd: 1.05,
  },
  {
    name: 'Firstia',
    cx: -14,
    cz: 72,
    archetype: 'peacekeeper',
    desktopCount: 6,
    mobileCount: 3,
    radius: 16,
    hp: 75,
    dmg: 21,
    patrolSpeed: 2.6,
    chaseSpeed: 6.6,
    attackRange: 2.85,
    attackCd: 0.92,
  },
  {
    name: 'Aetherwind',
    cx: -72,
    cz: -135,
    archetype: 'watchman',
    desktopCount: 5,
    mobileCount: 3,
    radius: 14,
    hp: 65,
    dmg: 18,
    patrolSpeed: 2.45,
    chaseSpeed: 6.2,
    attackRange: 2.45,
    attackCd: 0.98,
  },
  {
    name: 'Tidewatch',
    cx: 68,
    cz: -85,
    archetype: 'watchman',
    desktopCount: 5,
    mobileCount: 3,
    radius: 14,
    hp: 65,
    dmg: 18,
    patrolSpeed: 2.45,
    chaseSpeed: 6.2,
    attackRange: 2.45,
    attackCd: 0.98,
  },
]

function safeGroundY(x, z, fallback = 0) {
  const y = floorAt(x, z)
  return Number.isFinite(y) ? y : fallback
}

function wrapAngleDiff(target, current) {
  let d = target - current
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return d
}

function buildLoopWaypoints(cx, cz, radius, phaseOffset, count = 4) {
  const pts = new Float32Array(count * 2)
  for (let i = 0; i < count; i++) {
    const a = phaseOffset + (i / count) * Math.PI * 2
    const r = radius * (i % 2 === 0 ? 1.0 : 0.78)
    pts[i * 2] = cx + Math.cos(a) * r
    pts[i * 2 + 1] = cz + Math.sin(a) * r
  }
  return pts
}

export class ArmyPatrolSystem {
  soldiers = []
  _activeIndices = null
  _activeDists = null

  constructor(scene, { envMap = null, isMobile = null } = {}) {
    this.scene = scene || null
    this.envMap = envMap
    this.isMobile =
      isMobile !== null
        ? !!isMobile
        : typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0
    this.maxActive = this.isMobile ? MOBILE_MAX_ACTIVE : 999

    this.group = new THREE.Group()
    this.group.name = 'ArmyPatrolSystemRoot'
    this.scene?.add?.(this.group)

    this._spawnGarrisons()
    this._activeIndices = new Int16Array(this.soldiers.length)
    this._activeDists = new Float32Array(this.soldiers.length)
  }

  _spawnGarrisons() {
    let idCounter = 0
    for (let g = 0; g < GARRISON_SPECS.length; g++) {
      const spec = GARRISON_SPECS[g]
      const count = this.isMobile ? spec.mobileCount : spec.desktopCount
      const wpCount = 4

      for (let i = 0; i < count; i++) {
        const phaseOffset = (i / count) * Math.PI * 2 + g * 0.45
        const waypoints = buildLoopWaypoints(spec.cx, spec.cz, spec.radius, phaseOffset, wpCount)
        const sx = waypoints[0]
        const sz = waypoints[1]
        const sy = safeGroundY(sx, sz, 0)

        const rig = createSoldierRig(spec.archetype, { envMap: this.envMap })
        rig.root.position.set(sx, sy, sz)

        const nx = waypoints[2]
        const nz = waypoints[3]
        const yaw = Math.atan2(nx - sx, nz - sz)
        rig.root.rotation.y = yaw
        this.group.add(rig.root)

        this.soldiers.push({
          id: idCounter++,
          garrison: spec.name,
          archetype: spec.archetype,
          rig,
          root: rig.root,
          x: sx,
          y: sy,
          z: sz,
          yaw,
          hp: spec.hp,
          maxHp: spec.hp,
          dmg: spec.dmg,
          patrolSpeed: spec.patrolSpeed,
          chaseSpeed: spec.chaseSpeed,
          attackRange: spec.attackRange,
          attackCdMax: spec.attackCd,
          attackCd: Math.random() * 0.4,
          swingTimer: 0,
          hitFlash: 0,
          waitTimer: 0,
          saluteLook: 0,
          phase: Math.random() * Math.PI * 2,
          waypoints,
          wpCount,
          wpIdx: 1,
          alive: true,
          falling: false,
          fallTimer: 0,
          knockX: 0,
          knockZ: 0,
          state: 'patrol', // patrol | chase | attack | salute
          targetMonster: null,
        })
      }
    }
  }

  _turnToward(s, targetYaw, speed, dt) {
    const diff = wrapAngleDiff(targetYaw, s.yaw)
    const maxStep = speed * dt
    if (diff > maxStep) s.yaw += maxStep
    else if (diff < -maxStep) s.yaw -= maxStep
    else s.yaw = targetYaw
    s.root.rotation.y = s.yaw
  }

  _findClosestMonster(s, monsters) {
    let best = null
    let bestDistSq = AGGRO_RANGE_SQ
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i]
      if (!this._live(m) || Math.abs((m.root.position.y || 0) - s.y) > 5) continue
      if (!this._isMonsterThreateningVillager(m, VILLAGER_DEFENSE_RADIUS_SQ)) continue
      const mp = m.root.position
      const dx = mp.x - s.x
      const dz = mp.z - s.z
      const dSq = dx * dx + dz * dz
      if (dSq < bestDistSq) {
        bestDistSq = dSq
        best = m
      }
    }
    return best
  }

  _awardMonsterBounty(m, mPos, game) {
    m.alive = false
    game?.vfx?.emitSparks?.(mPos, 16, 0xffd15c)
  }

  _triggerCrime(game) {
    if (game?.crimeSystem?.triggerCrime) {
      game.crimeSystem.triggerCrime(game, 'soldier')
    } else if (game?.lawSystem?.triggerCrime) {
      game.lawSystem.triggerCrime(game, 'soldier')
    }
  }

  _moveSoldier(s, dx, dz, dist, speed, dt) {
    if (dist > 1e-4) {
      const inv = 1 / dist
      const step = speed * dt
      s.x += dx * inv * step
      s.z += dz * inv * step
      if (this.world?.slide) {
        const to = (this._slideTmp || (this._slideTmp = new THREE.Vector3())).set(s.x, s.y, s.z)
        this.world.slide(s.root.position, to, 0.36, 1.95)
        s.x = to.x
        s.y = to.y
        s.z = to.z
      }
      s.y = this.world?.surfaceHeight ? this.world.surfaceHeight(s.x, s.z, s.y) + 0.025 : safeGroundY(s.x, s.z, s.y)
      s.root.position.set(s.x, s.y, s.z)
    }
  }

  _updateFall(s, dt) {
    s.fallTimer += dt
    const t = s.fallTimer * 2.8
    if (t < 1.0) {
      s.root.rotation.x = -t * (Math.PI * 0.48)
      s.root.position.y = s.y + Math.sin(t * Math.PI) * 0.14
    } else {
      s.root.rotation.x = -Math.PI * 0.48
      s.root.position.y = s.y + 0.08
    }
    if (s.fallTimer > 12.0) {
      s.falling = false
      s.root.visible = false
    }
  }

  alarmDelay = 0

  beams = []
  threats = []
  _guardPos = new THREE.Vector3()
  _beamDir = new THREE.Vector3()
  _reported = new Set()
  _squadTmp = []
  _availTmp = []
  _villagerPos = []
  _villagerCount = 0
  _villagerSet = new Set()
  _anyDefenseThreat = false
  _anyDisengageThreat = false

  _refreshVillagerCache(game) {
    const pos = this._villagerPos
    const set = this._villagerSet
    set.clear()
    let count = 0
    const crowd = game?.crowd
    if (crowd) {
      for (let i = 0; i < crowd.length; i++) {
        const v = crowd[i]
        if (!v || v.alive === false) continue
        const p = v.root?.position
        if (!p) continue
        const base = count * 3
        pos[base] = p.x
        pos[base + 1] = p.y || 0
        pos[base + 2] = p.z
        set.add(v)
        count++
      }
    }
    this._villagerCount = count
    return count
  }

  _isMonsterThreateningVillager(m, radiusSq = VILLAGER_DEFENSE_RADIUS_SQ) {
    if (!m || !m.root?.position) return false
    if (m.target && this._villagerSet.has(m.target)) return true
    const count = this._villagerCount
    if (count === 0) return false
    const mp = m.root.position
    const mx = mp.x
    const my = mp.y || 0
    const mz = mp.z
    const pos = this._villagerPos
    for (let i = 0; i < count; i++) {
      const base = i * 3
      const dy = my - pos[base + 1]
      if (dy > 5 || dy < -5) continue
      const dx = mx - pos[base]
      const dz = mz - pos[base + 2]
      if (dx * dx + dz * dz <= radiusSq) return true
    }
    return false
  }

  _isPlayerInInterior(game, pPos) {
    if (!game) return false
    if (game.inInterior === true || game.isIndoors === true) return true
    if (pPos && game.castle?.belowGround?.(pPos.x, pPos.z, pPos.y)) return true
    return false
  }

  _live(m) {
    return !!m?.root?.visible && m.alive !== false && m.hp > 0
  }

  refreshThreats(game) {
    const list = this.threats
    list.length = 0
    const pPos = game?.pos
    const hasPlayer = !!(pPos && Number.isFinite(pPos.x) && Number.isFinite(pPos.z))
    if (hasPlayer && this._isPlayerInInterior(game, pPos)) return list

    const questDistSq = 45 * 45
    const packs = [
      game.nightMonsters?.monsters,
      game.demodogs?.monsters,
      game.enemies,
      game.regionalBosses?.bosses,
    ]
    for (let pi = 0; pi < packs.length; pi++) {
      const pack = packs[pi]
      if (!pack) continue
      const isQuestPack = pack === game.enemies || pack === game.regionalBosses?.bosses
      const maxDistSq = isQuestPack ? questDistSq : ACTIVE_COMBAT_RADIUS_SQ
      for (let i = 0; i < pack.length; i++) {
        const m = pack[i]
        if (!this._live(m)) continue
        // Don't clear distant quests or waste CPU fighting far from the player.
        if (hasPlayer) {
          const mp = m.root.position
          const dx = mp.x - pPos.x
          const dy = mp.y - pPos.y
          const dz = mp.z - pPos.z
          if (dx * dx + dy * dy + dz * dz > maxDistSq) continue
        }
        list.push(m)
      }
    }
    if (game.ashfall?.warActive && game.ashfall.unitRoot?.visible !== false) {
      const ashEnemies = game.ashfall.enemies
      for (let i = 0; i < ashEnemies.length; i++) {
        const m = ashEnemies[i]
        if (!this._live(m)) continue
        if (hasPlayer && m.root.position.distanceToSquared(pPos) > ACTIVE_COMBAT_RADIUS_SQ) continue
        list.push(m)
      }
      const boss = game.ashfall.boss
      if (this._live(boss) && (!hasPlayer || boss.root.position.distanceToSquared(pPos) <= ACTIVE_COMBAT_RADIUS_SQ)) {
        list.push(boss)
      }
    }
    if (game.abyssalActive && this._live(game.abyssalBoss)) {
      if (!hasPlayer || game.abyssalBoss.root.position.distanceToSquared(pPos) <= ACTIVE_COMBAT_RADIUS_SQ) {
        list.push(game.abyssalBoss)
      }
    }
    if (game.lycagonActive && this._live(game.lycagon)) {
      if (!hasPlayer || game.lycagon.root.position.distanceToSquared(pPos) <= ACTIVE_COMBAT_RADIUS_SQ) {
        list.push(game.lycagon)
      }
    }
    return list
  }

  nearest(p,range=26,height=4) {
    let target=null,best=range*range
    for(const m of this.threats){
      if(!this._live(m))continue
      const q=m.root.position
      if(Math.abs((q.y||0)-(p.y||0))>height)continue
      const d=(q.x-p.x)**2+(q.z-p.z)**2
      if(d<best){best=d;target=m}
    }
    return target
  }

  nearestThreatening(p, range = 26, height = 4, radiusSq = VILLAGER_DEFENSE_RADIUS_SQ) {
    let target = null
    let best = range * range
    for (let i = 0; i < this.threats.length; i++) {
      const m = this.threats[i]
      if (!this._live(m)) continue
      const q = m.root.position
      if (Math.abs((q.y || 0) - (p.y || 0)) > height) continue
      if (!this._isMonsterThreateningVillager(m, radiusSq)) continue
      const dx = q.x - p.x
      const dz = q.z - p.z
      const d = dx * dx + dz * dz
      if (d < best) {
        best = d
        target = m
      }
    }
    return target
  }

  strike(game,m,damage,origin) {
    if(!this._live(m))return
    const p=m.root.position
    if(game.enemies?.includes(m))return game.damage(m,damage)
    if(game.regionalBosses?.bosses?.includes(m))return game.regionalBosses.damageNearby(p,0,damage,6,game)
    if(m===game.abyssalBoss || m===game.lycagon)return m.damageNearby(p,0,damage,6,game)
    const dx=p.x-origin.x,dz=p.z-origin.z,d=Math.hypot(dx,dz)||1
    if(m.combatTarget){
      // Pass null game for non-boss targets so soldier kills never grant player gold/shards/say.
      const isBoss=m===game.ashfall?.boss
      m.combatTarget.takeDamage({amount:damage,hitPoint:p,dirX:dx/d,dirZ:dz/d,knockback:4,game:isBoss?game:null})
      if(!isBoss){
        game.vfx?.emitSparks?.(p,8,0xffd15c)
        game.sound?.play?.(m.kind==='golem'?'clang':'hit')
      }
      return
    }
    m.hp-=damage
    m.hitFlash=.14
    if(m.knock){m.knock.x+=dx/d*4.5;m.knock.z+=dz/d*4.5}
    game.vfx?.emitSparks?.(p,8,0xffd15c)
    game.sound?.play?.(m.kind==='golem'?'clang':'hit')
    game.dmgPopup?.(p,String(damage),'hit')
    if(m.hp<=0)this._awardMonsterBounty(m,p,game)
  }

  defendCastle(game, dt) {
    const guards = game?.castleCrown?.guards
    if (!guards || !guards.length) return

    const pPos = game?.pos
    const hasPlayer = !!(pPos && Number.isFinite(pPos.x) && Number.isFinite(pPos.z))
    const inside = hasPlayer && this._isPlayerInInterior(game, pPos)
    const cx = game?.castle?.origin?.x ?? CASTLE_CENTER_X
    const cz = game?.castle?.origin?.z ?? CASTLE_CENTER_Z
    const distCastleSq = hasPlayer ? (pPos.x - cx) ** 2 + (pPos.z - cz) ** 2 : Infinity

    // Skip wall-guard combat completely when player is far from castle or inside an interior.
    if (!hasPlayer || inside || distCastleSq > CASTLE_DEFEND_RADIUS_SQ) {
      for (let i = 0; i < guards.length; i++) {
        const guard = guards[i]
        if (guard.beam) {
          guard.beamTime = 0
          guard.beam.visible = false
        }
        if (guard.aiming) {
          guard.armR.rotation.x = 0
          guard.group.rotation.y = guard.preAim
          guard.aiming = false
        }
      }
      return
    }

    for (let i = 0; i < guards.length; i++) {
      const guard = guards[i]
      if (guard.beam) {
        guard.beamTime -= dt
        guard.beam.visible = guard.beamTime > 0
      }
      if (guard.dead || !guard.group.visible) continue
      guard.shot = Math.max(0, (guard.shot || 0) - dt)
      // Only defend against monsters actively threatening a living villager.
      const m = this._anyDefenseThreat
        ? this.nearestThreatening(guard.group.getWorldPosition(this._guardPos), 32, 22, VILLAGER_DEFENSE_RADIUS_SQ)
        : null
      const p = this._guardPos
      if (!m) {
        if (guard.aiming) {
          guard.armR.rotation.x = 0
          guard.group.rotation.y = guard.preAim
          guard.aiming = false
        }
        continue
      }
      const q = m.root.position
      if ((q.x - pPos.x) ** 2 + (q.z - pPos.z) ** 2 > ACTIVE_COMBAT_RADIUS_SQ) {
        if (guard.aiming) {
          guard.armR.rotation.x = 0
          guard.group.rotation.y = guard.preAim
          guard.aiming = false
        }
        continue
      }
      if (!guard.aiming) guard.preAim = guard.group.rotation.y
      guard.aiming = true
      guard.group.rotation.y = Math.atan2(q.x - p.x, q.z - p.z)
      guard.armR.rotation.x = 1.15 + Math.max(0, guard.shot - 1.2) * 2
      if (guard.shot > 0) continue
      guard.shot = 1.65 + guard.phase % 0.45
      // Trace the sentry's ranged strike from the rampart to the target.
      const beam =
        guard.beam ??= new THREE.Mesh(
          new THREE.CylinderGeometry(0.026, 0.026, 1, 5),
          new THREE.MeshBasicMaterial({ color: 0xffcc61 }),
        )
      if (!beam.parent) {
        this.scene.add(beam)
        this.beams.push(beam)
      }
      guard.beamTime = 0.115
      p.y += 1.55
      beam.position.lerpVectors(p, q, 0.5)
      beam.scale.y = p.distanceTo(q)
      this._beamDir.subVectors(p, q).normalize()
      beam.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, this._beamDir)
      beam.visible = true
      this.strike(game, m, 14, p)
    }
  }

  _scanVillage(game, useCachedVillagers = false) {
    const pPos = game?.pos
    const hasPlayer = !!(pPos && Number.isFinite(pPos.x) && Number.isFinite(pPos.z))
    const threats = this.threats
    if ((hasPlayer && this._isPlayerInInterior(game, pPos)) || !threats.length) {
      for (let i = 0; i < this.soldiers.length; i++) this.soldiers[i].alarmTarget = null
      return
    }
    if (!useCachedVillagers) {
      this._refreshVillagerCache(game)
    }

    for (let i = 0; i < this.soldiers.length; i++) {
      const s = this.soldiers[i]
      if (
        s.alarmTarget &&
        (!threats.includes(s.alarmTarget) ||
          !this._live(s.alarmTarget) ||
          !this._isMonsterThreateningVillager(s.alarmTarget, VILLAGER_DISENGAGE_RADIUS_SQ))
      ) {
        s.alarmTarget = null
      }
    }

    if (useCachedVillagers && !this._anyDefenseThreat) return
    if (this._villagerCount === 0) return

    const reported = this._reported
    reported.clear()
    const crowd = game.crowd
    if (crowd) {
      const alertRangeSq = VILLAGER_DEFENSE_RADIUS_SQ
      for (let ci = 0; ci < crowd.length; ci++) {
        const c = crowd[ci]
        if (!c || c.alive === false) continue
        const p = c.root?.position
        if (!p) continue
        if (hasPlayer) {
          const cdx = p.x - pPos.x
          const cdz = p.z - pPos.z
          if (cdx * cdx + cdz * cdz > VILLAGE_SCAN_RADIUS_SQ) continue
        }
        const py = p.y || 0
        let nearest = null
        let best = alertRangeSq
        for (let ti = 0; ti < threats.length; ti++) {
          const m = threats[ti]
          if (!this._live(m)) continue
          const q = m.root.position
          const dy = py - (q.y || 0)
          if (dy > 5 || dy < -5) continue
          const dx = p.x - q.x
          const dz = p.z - q.z
          const d = dx * dx + dz * dz
          if (d <= best || m.target === c) {
            nearest = m
            best = d
          }
        }
        if (!nearest) continue
        reported.add(nearest)
        if (c.role === 'guard') continue
        if (!(c.fleeTime > 0)) {
          c.speech = 'Monster! Run! Call the guards!'
          c.speechTime = 2
        }
        c.fleeTime = 1.6
        c.dangerPoint ??= new THREE.Vector3()
        c.dangerPoint.copy(nearest.root.position)
      }
    }

    if (reported.size === 0) return

    const squad = this._squadTmp
    const available = this._availTmp
    for (const m of reported) {
      const p = m.root.position
      if (hasPlayer && (p.x - pPos.x) ** 2 + (p.z - pPos.z) ** 2 > ACTIVE_COMBAT_RADIUS_SQ) continue
      squad.length = 0
      available.length = 0
      for (let i = 0; i < this.soldiers.length; i++) {
        const s = this.soldiers[i]
        if (!s.alive) continue
        if (hasPlayer && (s.x - pPos.x) ** 2 + (s.z - pPos.z) ** 2 > ACTIVE_COMBAT_RADIUS_SQ) {
          continue
        }
        if (s.alarmTarget === m) squad.push(s)
        else if (!s.alarmTarget) {
          s._scanDistSq = (s.x - p.x) ** 2 + (s.z - p.z) ** 2
          available.push(s)
        }
      }
      if (squad.length < 3 && available.length > 0) {
        available.sort((a, b) => a._scanDistSq - b._scanDistSq)
        for (let i = 0; i < available.length; i++) {
          const s = available[i]
          if (squad.length >= 3 || s._scanDistSq > ACTIVE_COMBAT_RADIUS_SQ) break
          squad.push(s)
          s.alarmTarget = m
        }
      }
      for (let i = 0; i < squad.length; i++) squad[i].alarmTime = 30
    }
    squad.length = 0
    available.length = 0
  }

  update(dt, time, game) {
    const step = dt > 0.1 ? 0.1 : dt < 0 ? 0 : dt
    if (step <= 0) return

    const t = Number.isFinite(time) ? time : game?.time || 0
    this.world = game
    const pPos = game?.pos
    const hasPlayer = !!(pPos && Number.isFinite(pPos.x) && Number.isFinite(pPos.z))
    const playerInside = hasPlayer && this._isPlayerInInterior(game, pPos)

    const monsters = game ? this.refreshThreats(game) : []
    const hasMonsters = !!(monsters && monsters.length > 0 && !playerInside)
    let hasDefenseThreat = false
    let hasDisengageThreat = false
    if (hasMonsters) {
      const vCount = this._refreshVillagerCache(game)
      if (vCount > 0) {
        for (let i = 0; i < monsters.length; i++) {
          const m = monsters[i]
          if (!this._live(m)) continue
          if (this._isMonsterThreateningVillager(m, VILLAGER_DEFENSE_RADIUS_SQ)) {
            hasDefenseThreat = true
            hasDisengageThreat = true
            break
          }
          if (!hasDisengageThreat && this._isMonsterThreateningVillager(m, VILLAGER_DISENGAGE_RADIUS_SQ)) {
            hasDisengageThreat = true
          }
        }
      }
    } else {
      this._villagerCount = 0
      this._villagerSet.clear()
    }
    this._anyDefenseThreat = hasDefenseThreat
    this._anyDisengageThreat = hasDisengageThreat

    if (game) this.defendCastle(game, step)
    this.alarmDelay -= step
    if (game && this.alarmDelay <= 0) {
      this.alarmDelay = 0.25
      this._scanVillage(game, true)
    }
    const visRadiusSq = this.isMobile ? VISIBLE_RADIUS_MOBILE_SQ : VISIBLE_RADIUS_DESKTOP_SQ

    const total = this.soldiers.length
    let activeLimit = total
    if (this.isMobile && hasPlayer && total > this.maxActive) {
      // Mark nearest MOBILE_MAX_ACTIVE alive soldiers via simple partial selection (zero alloc)
      for (let i = 0; i < total; i++) {
        const s = this.soldiers[i]
        this._activeIndices[i] = i
        if (s.recruited || (!s.alive && !s.falling)) {
          this._activeDists[i] = 1e12
        } else {
          const dx = s.x - pPos.x
          const dz = s.z - pPos.z
          const dSq = dx * dx + dz * dz
          this._activeDists[i] =
            s.alarmTarget && !playerInside && dSq <= ACTIVE_COMBAT_RADIUS_SQ ? -1 : dSq
        }
      }
      for (let i = 0; i < this.maxActive; i++) {
        let minIdx = i
        let minD = this._activeDists[i]
        for (let j = i + 1; j < total; j++) {
          if (this._activeDists[j] < minD) {
            minD = this._activeDists[j]
            minIdx = j
          }
        }
        if (minIdx !== i) {
          const td = this._activeDists[i]
          this._activeDists[i] = this._activeDists[minIdx]
          this._activeDists[minIdx] = td
          const ti = this._activeIndices[i]
          this._activeIndices[i] = this._activeIndices[minIdx]
          this._activeIndices[minIdx] = ti
        }
      }
      activeLimit = this.maxActive
    }

    for (let k = 0; k < total; k++) {
      const idx = this.isMobile && hasPlayer && total > this.maxActive ? this._activeIndices[k] : k
      const s = this.soldiers[idx]
      if (s.recruited) {
        if (s.root) s.root.visible = false
        continue
      }
      const isActive = k < activeLimit

      const pdx = hasPlayer ? pPos.x - s.x : 0
      const pdz = hasPlayer ? pPos.z - s.z : 0
      const pDistSq = pdx * pdx + pdz * pdz

      if (!s.alive) {
        if (s.falling) {
          s.root.visible = !hasPlayer || pDistSq <= visRadiusSq
          this._updateFall(s, step)
        }
        continue
      }

      if (!isActive || (hasPlayer && pDistSq > visRadiusSq)) {
        s.root.visible = false
        s.targetMonster = null
        s.alarmTarget = null
        continue
      }
      s.root.visible = true

      // Pause outdoor soldier combat/movement when player is inside an interior.
      if (playerInside) {
        s.targetMonster = null
        s.alarmTarget = null
        continue
      }

      const inCombatRadius = !hasPlayer || pDistSq <= ACTIVE_COMBAT_RADIUS_SQ

      // Knockback decay from player hits
      if (s.knockX * s.knockX + s.knockZ * s.knockZ > 0.01) {
        s.x += s.knockX * step
        s.z += s.knockZ * step
        s.y = safeGroundY(s.x, s.z, s.y)
        s.root.position.set(s.x, s.y, s.z)
        const decay = Math.exp(-step * 9.0)
        s.knockX *= decay
        s.knockZ *= decay
      }

      if (s.attackCd > 0) s.attackCd -= step
      if (s.swingTimer > 0) s.swingTimer -= step
      if (s.hitFlash > 0) {
        s.hitFlash -= step
        s.root.scale.setScalar(1.0 + Math.sin(s.hitFlash * 40) * 0.05)
      } else {
        s.root.scale.setScalar(1.0)
      }

      // 1) PRIORITY: Defend living villagers under attack (14m engage / 20m disengage, inside ACTIVE_COMBAT_RADIUS)
      let target = null
      if (inCombatRadius && hasDisengageThreat) {
        target = s.alarmTarget
        if (
          target &&
          (!monsters.includes(target) ||
            (s.alarmTime -= step) <= 0 ||
            !this._live(target) ||
            !this._isMonsterThreateningVillager(target, VILLAGER_DISENGAGE_RADIUS_SQ))
        ) {
          target = s.alarmTarget = null
        }
        if (!target) {
          target = s.targetMonster && monsters.includes(s.targetMonster) ? s.targetMonster : null
          if (
            target &&
            this._live(target) &&
            this._isMonsterThreateningVillager(target, VILLAGER_DISENGAGE_RADIUS_SQ)
          ) {
            const mp = target.root.position
            const dx = mp.x - s.x
            const dz = mp.z - s.z
            if (dx * dx + dz * dz > AGGRO_RANGE_SQ * 1.15) target = null
          } else {
            target = null
          }
          if (!target && hasDefenseThreat) {
            target = this._findClosestMonster(s, monsters)
          }
        }
        // A call for help must not pull a defender past a threatening monster already in reach.
        if (hasDefenseThreat) {
          const immediate = this.nearestThreatening(
            s,
            s.attackRange + 0.35,
            4,
            VILLAGER_DEFENSE_RADIUS_SQ,
          )
          if (immediate) target = immediate
        }
      } else {
        s.alarmTarget = null
      }
      s.targetMonster = target

      if (target && target.root) {
        const mp = target.root.position
        const dx = mp.x - s.x
        const dz = mp.z - s.z
        const dist = Math.hypot(dx, dz)
        const targetYaw = dist > 1e-4 ? Math.atan2(dx, dz) : s.yaw
        const hitPad = target.kind === 'golem' ? 0.65 : 0.35
        const engageRange = s.attackRange + hitPad

        this._turnToward(s, targetYaw, 8.5, step)

        if (dist > engageRange) {
          s.state = 'chase'
          this._moveSoldier(s, dx, dz, dist, s.chaseSpeed, step)
          s.rig.setAnim('run', t + s.phase)
        } else {
          s.state = 'attack'
          if (s.attackCd <= 0) {
            s.attackCd = s.attackCdMax
            s.swingTimer = 0.42
            this.strike(game, target, s.dmg, s)
            if (!this._live(target)) s.targetMonster = null
          }
          if (s.swingTimer > 0) {
            s.rig.setAnim('attack', t + s.phase)
          } else {
            s.rig.setAnim('guard', t + s.phase)
          }
        }
        continue
      }

      // 2) Friendly salute when Kestrel is nearby
      if (hasPlayer && pDistSq < SALUTE_RANGE_SQ) {
        s.state = 'salute'
        const lookYaw = Math.atan2(pdx, pdz)
        this._turnToward(s, lookYaw, 5.5, step)
        s.rig.setAnim('salute', t + s.phase)
        continue
      }

      // 3) Closed-loop garrison patrol (skip heavy movement/anim when outside combat radius)
      if (!inCombatRadius) continue
      s.state = 'patrol'
      if (s.waitTimer > 0) {
        s.waitTimer -= step
        s.rig.setAnim('idle', t + s.phase)
        continue
      }

      const wpX = s.waypoints[s.wpIdx * 2]
      const wpZ = s.waypoints[s.wpIdx * 2 + 1]
      const dx = wpX - s.x
      const dz = wpZ - s.z
      const dist = Math.hypot(dx, dz)

      if (dist < 1.15) {
        s.wpIdx = (s.wpIdx + 1) % s.wpCount
        s.waitTimer = 1.1 + (s.id % 3) * 0.45
        s.rig.setAnim('idle', t + s.phase)
      } else {
        const wpYaw = Math.atan2(dx, dz)
        this._turnToward(s, wpYaw, 4.2, step)
        this._moveSoldier(s, dx, dz, dist, s.patrolSpeed, step)
        s.rig.setAnim('march', t + s.phase)
      }
    }
  }

  /**
   * Allows Kestrel to attack or kill any garrison soldier.
   * Triggers crimeSystem / lawSystem immediately upon attacking.
   */
  damageNearby(pos, range, dmg, game) {
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.z)) {
      return { hits: 0, kills: 0 }
    }
    const maxR = range + 0.75
    const maxRSq = maxR * maxR
    let hits = 0
    let kills = 0

    for (let i = 0; i < this.soldiers.length; i++) {
      const s = this.soldiers[i]
      if (!s.alive) continue
      const dx = s.x - pos.x
      const dz = s.z - pos.z
      if (dx * dx + dz * dz > maxRSq) continue
      if (Math.abs(s.y - (pos.y || 0)) > 4.0) continue

      const d = Math.hypot(dx, dz)
      const nx = d > 1e-4 ? dx / d : 0
      const nz = d > 1e-4 ? dz / d : 1

      s.hp -= dmg
      s.hitFlash = 0.22
      s.knockX = nx * 6.5
      s.knockZ = nz * 6.5
      hits++

      game?.vfx?.emitImpactBurst?.(s.root.position, { x: nx, z: nz }, 10)
      game?.sound?.play?.('hit')
      game?.dmgPopup?.(s.root.position, String(Math.round(dmg)), 'hit')

      if (s.hp <= 0) {
        s.alive = false
        s.falling = true
        s.fallTimer = 0
        kills++
        game?.vfx?.emitSparks?.(s.root.position, 14, 0xffc84a)
        game?.say?.(`${s.garrison} guard defeated!`, 2.6)
      }
    }

    if (hits > 0) {
      this._triggerCrime(game)
    }
    return { hits, kills }
  }

  dispose() {
    for(const beam of this.beams){
      beam.removeFromParent()
      beam.geometry.dispose()
      beam.material.dispose()
    }
    this.beams.length=0
    this.threats.length=0
    this._villagerPos.length = 0
    this._villagerCount = 0
    this._villagerSet.clear()
    this._anyDefenseThreat = false
    this._anyDisengageThreat = false
    for (let i = 0; i < this.soldiers.length; i++) {
      const s = this.soldiers[i]
      if (s.rig?.dispose) s.rig.dispose()
      if (s.root?.parent) s.root.parent.remove(s.root)
    }
    this.soldiers.length = 0
    if (this.group?.parent) this.group.parent.remove(this.group)
    this._activeIndices = null
    this._activeDists = null
  }
}
