import * as T from 'three'
import { floorAt } from '../world/terrain.js'
import { disposeObject } from '../stability/dispose.mjs'

export const WATER_LEVEL = -1.65
export const DEEP_WATER_Y = -1.85

// Castle moat bounds (matches CastleLayout.js / NightMonsterSystem.js / terrain.js)
const CASTLE_X = -220
const CASTLE_Z = -220
const CASTLE_WALL_HALF_X = 52.5
const CASTLE_WALL_HALF_Z = 57.5

const _UP = new T.Vector3(0, 1, 0)
const _tmpNormal = new T.Vector3()
const _tmpDir = new T.Vector3()
const _tmpPush = new T.Vector3()
const _tmpTarget = new T.Vector3()
const _tmpQuat = new T.Quaternion()
const _tmpEuler = new T.Euler()
const _tmpPos = new T.Vector3()

/**
 * Named village plaza centers & road/plaza waypoint loops matching rides.js spawns.
 */
export const TOWN_HUBS = [
  {
    id: 'firstia',
    center: { x: 0, z: 76 },
    waypoints: [
      { x: -4.2, z: 98 },
      { x: -4.0, z: 76 },
      { x: -17.5, z: 70 },
      { x: -20.5, z: 58 },
      { x: -3.5, z: 54 },
      { x: 4.5, z: 60 },
      { x: 14.5, z: 74 },
      { x: 19.5, z: 88 },
      { x: 4.2, z: 96 },
    ],
    guardPosts: [
      { x: -4.2, z: 74 },
      { x: 4.2, z: 55 },
      { x: -5.2, z: -60 },
      { x: -2.4, z: 102 },
    ],
  },
  {
    id: 'aetherwind',
    center: { x: -70, z: -134 },
    waypoints: [
      { x: -74, z: -126 },
      { x: -66, z: -130 },
      { x: -64, z: -140 },
      { x: -74, z: -142 },
      { x: -78, z: -133 },
    ],
    guardPosts: [
      { x: -72, z: -126 },
      { x: -64, z: -136 },
    ],
  },
  {
    id: 'tidewatch',
    center: { x: 64, z: -86 },
    waypoints: [
      { x: 60, z: -82 },
      { x: 68, z: -82 },
      { x: 71, z: -90 },
      { x: 63, z: -92 },
      { x: 58, z: -88 },
    ],
    guardPosts: [
      { x: 60, z: -86 },
      { x: 68, z: -84 },
    ],
  },
]

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

function turnToward(current, target, rate, dt) {
  return current + wrapAngle(target - current) * (1 - Math.exp(-rate * dt))
}

function dampVal(a, b, rate, dt) {
  return b + (a - b) * Math.exp(-rate * dt)
}

function clampVal(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v))
}

/**
 * Returns true if coordinates fall inside the recessed castle moat ring
 * (excluding the south drawbridge crossing).
 */
export function isInCastleMoat(x, z) {
  const dx = Math.abs(x - CASTLE_X)
  const dz = Math.abs(z - CASTLE_Z)
  const inOuter = dx < 62.5 && dz < 67.5
  const inInner = dx < 53.0 && dz < 58.0
  if (!inOuter || inInner) return false
  if (Math.abs(x - CASTLE_X) < 3.2 && z >= -164 && z <= -150) return false
  return true
}

/**
 * Returns true if the terrain floor is deep water (or blocked moat channel).
 */
export function isDeepWater(x, z) {
  return floorAt(x, z) < DEEP_WATER_Y || isInCastleMoat(x, z)
}

/**
 * Samples terrain surface normal via central differences around (x, z).
 */
export function terrainNormalAt(x, z, out = new T.Vector3(), eps = 0.35) {
  const hL = floorAt(x - eps, z)
  const hR = floorAt(x + eps, z)
  const hD = floorAt(x, z - eps)
  const hU = floorAt(x, z + eps)
  return out.set(hL - hR, eps * 2, hD - hU).normalize()
}

/**
 * Returns the nearest village hub definition to (x, z).
 */
export function nearestTownHub(x, z) {
  let best = TOWN_HUBS[0]
  let bestD2 = Infinity
  for (const hub of TOWN_HUBS) {
    const dx = x - hub.center.x
    const dz = z - hub.center.z
    const d2 = dx * dx + dz * dz
    if (d2 < bestD2) {
      bestD2 = d2
      best = hub
    }
  }
  return best
}

/**
 * Computes a safe refuge point for a fleeing villager: nearest house porch/door
 * if within reasonable distance, otherwise the nearest town plaza center.
 */
export function findSafeRefuge(pos, threatPos, houses = [], out = new T.Vector3()) {
  const hub = nearestTownHub(pos.x, pos.z)
  let bestX = hub.center.x
  let bestZ = hub.center.z
  let bestScore = Infinity

  for (let i = 0; i < houses.length; i++) {
    const h = houses[i]
    const hx = h?.x ?? h?.group?.position?.x ?? h?.door?.pivot?.position?.x
    const hz = h?.z ?? h?.group?.position?.z ?? h?.door?.pivot?.position?.z
    if (typeof hx !== 'number' || typeof hz !== 'number') continue
    const dSelf = Math.hypot(hx - pos.x, hz - pos.z)
    if (dSelf > 48) continue
    const dThreat = threatPos ? Math.hypot(hx - threatPos.x, hz - threatPos.z) : 12
    // Prefer closer houses that are also farther away from the threat
    const score = dSelf - Math.min(dThreat, 24) * 0.75
    if (score < bestScore && !isDeepWater(hx, hz)) {
      bestScore = score
      bestX = hx
      bestZ = hz
    }
  }
  return out.set(bestX, floorAt(bestX, bestZ), bestZ)
}

/**
 * Pushes position out of solid AABB wall/building blocks and keeps clear of
 * outer castle wall margins unless explicitly inside the castle grounds.
 */
export function resolveWallCollisions(p, blocks = [], radius = 0.52) {
  let hit = false
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]
    if (
      p.y > b.max.y ||
      p.y + 1.8 < b.min.y ||
      p.x <= b.min.x - radius ||
      p.x >= b.max.x + radius ||
      p.z <= b.min.z - radius ||
      p.z >= b.max.z + radius
    ) {
      continue
    }
    const dl = p.x - (b.min.x - radius)
    const dr = b.max.x + radius - p.x
    const dn = p.z - (b.min.z - radius)
    const df = b.max.z + radius - p.z
    const m = Math.min(dl, dr, dn, df)
    if (m === dl) p.x = b.min.x - radius
    else if (m === dr) p.x = b.max.x + radius
    else if (m === dn) p.z = b.min.z - radius
    else p.z = b.max.z + radius
    hit = true
  }
  return hit
}

/**
 * Gently steers NPCs outside house walls/footprints so they don't clip corners
 * when wandering or fleeing.
 */
export function pushOutOfHouses(p, houses = [], margin = 4.6) {
  for (let i = 0; i < houses.length; i++) {
    const h = houses[i]
    const hx = h?.x ?? h?.group?.position?.x
    const hz = h?.z ?? h?.group?.position?.z
    if (typeof hx !== 'number' || typeof hz !== 'number') continue
    const dx = p.x - hx
    const dz = p.z - hz
    const d = Math.hypot(dx, dz)
    if (d < margin && d > 1e-4) {
      const push = (margin - d) / d
      p.x += dx * push
      p.z += dz * push
    }
  }
}

/**
 * Adjusts desired horizontal direction vector `dir` to smoothly steer around
 * deep water (`floorAt < -1.85`) and the castle moat.
 */
export function steerAroundDeepWater(p, dir, probeDist = 2.4) {
  if (dir.lengthSq() < 1e-5) return false
  const fx = p.x + dir.x * probeDist
  const fz = p.z + dir.z * probeDist
  if (!isDeepWater(fx, fz)) return false

  const baseYaw = Math.atan2(dir.x, dir.z)
  const offsets = [0.55, -0.55, 1.05, -1.05, 1.57, -1.57, 2.2, -2.2]
  for (let i = 0; i < offsets.length; i++) {
    const ang = baseYaw + offsets[i]
    const tx = p.x + Math.sin(ang) * probeDist
    const tz = p.z + Math.cos(ang) * probeDist
    if (!isDeepWater(tx, tz)) {
      dir.set(Math.sin(ang), 0, Math.cos(ang))
      return true
    }
  }
  // If surrounded on all probe rays, gently reverse toward higher ground
  dir.negate()
  return true
}

/**
 * Moves `p` along `(vx, vz) * dt` while honoring wall collisions, house margin,
 * castle moat, and deep water avoidance.
 */
function moveNPCSafely(p, dx, dz, blocks, houses, radius = 0.52) {
  const prevX = p.x
  const prevZ = p.z
  const nextX = prevX + dx
  const nextZ = prevZ + dz

  if (!isDeepWater(nextX, nextZ)) {
    p.x = nextX
    p.z = nextZ
  } else if (!isDeepWater(nextX, prevZ)) {
    p.x = nextX
  } else if (!isDeepWater(prevX, nextZ)) {
    p.z = nextZ
  }

  resolveWallCollisions(p, blocks, radius)
  pushOutOfHouses(p, houses, 4.4)

  // Safety guard: never leave an NPC standing in the castle wall shell or deep water
  const cdx = Math.abs(p.x - CASTLE_X)
  const cdz = Math.abs(p.z - CASTLE_Z)
  if (cdx > CASTLE_WALL_HALF_X - 1.2 && cdx < CASTLE_WALL_HALF_X + 1.4 && cdz < CASTLE_WALL_HALF_Z + 1.4) {
    if (cdx - CASTLE_WALL_HALF_X >= 0) p.x = CASTLE_X + Math.sign(p.x - CASTLE_X || 1) * (CASTLE_WALL_HALF_X + 1.5)
  }
  if (isDeepWater(p.x, p.z) && !isDeepWater(prevX, prevZ)) {
    p.x = prevX
    p.z = prevZ
  }
  return Math.hypot(p.x - prevX, p.z - prevZ)
}

/**
 * Computes evenly spaced flank angles for active hostile guards so multiple
 * guards encircle the player instead of overlapping on one vector.
 */
export function assignGuardFlankSlots(crowd = [], playerPos) {
  const active = []
  for (let i = 0; i < crowd.length; i++) {
    const c = crowd[i]
    if (!c?.alive || !c.hostile || (c.role !== 'guard' && c.role !== 'hunter')) continue
    const d = Math.hypot(c.root.position.x - playerPos.x, c.root.position.z - playerPos.z)
    if (d < 48) active.push({ npc: c, ang: Math.atan2(c.root.position.x - playerPos.x, c.root.position.z - playerPos.z) })
  }
  active.sort((a, b) => a.ang - b.ang)
  const count = active.length
  for (let i = 0; i < count; i++) {
    const base = active[0].ang
    active[i].npc.flankSlot = i
    active[i].npc.flankCount = count
    active[i].npc.flankAngle = count === 1 ? active[i].ang : base + (i / count) * Math.PI * 2
  }
  return count
}

function findNearestThreat(npc, playerPos, game) {
  let threat = null
  let threatDist = Infinity
  const p = npc.root.position

  // Check nearby active night monsters (wolves / golems)
  const monsters = game?.nightMonsters?.monsters
  if (Array.isArray(monsters)) {
    for (let i = 0; i < monsters.length; i++) {
      const m = monsters[i]
      if (!m?.alive || !m.root) continue
      const d = Math.hypot(m.root.position.x - p.x, m.root.position.z - p.z)
      if (d < 20 && d < threatDist) {
        threatDist = d
        threat = m.root.position
      }
    }
  }

  // Check player when wanted or NPC is panicked
  const playerDangerous = (game?.karma > 0 || npc.panic > 0) && !game?.isIndoors
  if (playerDangerous) {
    const dP = Math.hypot(playerPos.x - p.x, playerPos.z - p.z)
    if (dP < 24 && dP < threatDist) {
      threatDist = dP
      threat = playerPos
    }
  }

  return { threat, threatDist }
}

/**
 * Ensures an NPC has smooth road/plaza waypoint state derived from its home hub.
 */
function initNPCBrain(npc, index) {
  if (npc._brainInit) return
  npc._brainInit = true
  const hub = nearestTownHub(npc.home.x, npc.home.z)
  npc.hubId = hub.id
  npc.wpIndex = index % hub.waypoints.length
  npc.waitTimer = (index % 3) * 0.8
  npc.greetTimer = 0
  npc.greetCd = 0
  npc.guardState = 'patrol' // 'patrol' | 'chase' | 'circle' | 'wind' | 'strike' | 'recover'
  npc.stateTimer = 0
  npc.windProgress = 0
  npc.strafeDir = index % 2 ? 1 : -1
  npc.strafeTimer = 1.6 + (index % 4) * 0.55
  npc.flankAngle = (index * 1.3) % (Math.PI * 2)
  npc.flankSlot = 0
  npc.flankCount = 1
  npc.baseCharPosY = npc.char?.group?.position?.y || 0
  npc.baseCharRotX = npc.char?.group?.rotation?.x || 0
  if (!npc.dest) npc.dest = new T.Vector3()
  const wp = hub.waypoints[npc.wpIndex]
  npc.dest.set(wp.x, floorAt(wp.x, wp.z), wp.z)
}

/**
 * Full NPC villager & guard movement, separation, waypoint wandering, flee logic,
 * and guard combat state machine with clear wind-up telegraphs and flank spacing.
 * Preserves all fields expected by game.js / rides.js. Zero new PointLights.
 */
export function updateNPCMovementAndCombat(npc, index, crowd, game, dt) {
  if (!npc?.alive || npc.ragdoll) return
  initNPCBrain(npc, index)

  const p = npc.root.position
  const pos = game.pos
  const blocks = game.blocks || []
  const houses = game.houses || []
  const dPlayer = Math.hypot(p.x - pos.x, p.z - pos.z)
  if (dPlayer > 85) return

  // Decay timers
  npc.speechTime = Math.max(0, (npc.speechTime || 0) - dt)
  npc.hitTimer = Math.max(0, (npc.hitTimer || 0) - dt)
  npc.attackCd = Math.max(0, (npc.attackCd || 0) - dt)
  npc.panic = Math.max(0, (npc.panic || 0) - dt)
  npc.greetTimer = Math.max(0, (npc.greetTimer || 0) - dt)
  npc.greetCd = Math.max(0, (npc.greetCd || 0) - dt)
  npc.stateTimer = Math.max(0, (npc.stateTimer || 0) - dt)
  npc.strafeTimer = Math.max(0, (npc.strafeTimer || 0) - dt)
  if (npc.strafeTimer <= 0) {
    npc.strafeTimer = 2.0 + Math.random() * 1.8
    npc.strafeDir *= -1
  }

  // Smooth knockback with safe wall & water clamping
  if (npc.knock && npc.knock.lengthSq() > 0.01) {
    moveNPCSafely(p, npc.knock.x * dt, npc.knock.z * dt, blocks, houses, 0.48)
    const drag = npc.hitTimer > 0 ? 6.2 : 8.5
    npc.knock.multiplyScalar(Math.exp(-dt * drag))
    // Briefly interrupt guard wind-up on heavy knockback
    if (npc.role === 'guard' && npc.knock.lengthSq() > 36 && npc.guardState === 'wind') {
      npc.guardState = 'recover'
      npc.stateTimer = 0.45
      npc.windProgress = 0
    }
  }

  // Keep NPCs clear of moving train carriages
  for (const car of game.train?.cars || []) {
    const cp = car.root.position
    const dx = p.x - cp.x
    const dz = p.z - cp.z
    const d = Math.hypot(dx, dz)
    if (d < 3.6 && d > 0.01) {
      moveNPCSafely(p, (dx / d) * (3.8 - d), (dz / d) * (3.8 - d), blocks, houses, 0.48)
    }
  }

  // High-speed vehicle / horse trampling knockback
  if (game.ride && Math.abs(game.a?.speed || 0) > 9 && dPlayer < 2.2 && npc.hitTimer <= 0) {
    const dx = p.x - pos.x
    const dz = p.z - pos.z
    const len = Math.hypot(dx, dz) || 1
    npc.knock.set((dx / len) * Math.abs(game.a.speed) * 0.72, 0, (dz / len) * Math.abs(game.a.speed) * 0.72)
    npc.hitTimer = 0.65
    npc.panic = 9
    npc.speech = 'Hey! Watch where you drive!'
    npc.speechTime = 2.8
    game.sound?.play?.('hit')
    if (npc.role !== 'guard') {
      game.karma = Math.min(5, (game.karma || 0) + 1)
      game.karmaTimer = 18
    } else {
      npc.hostile = true
      npc.guardState = 'recover'
      npc.stateTimer = 0.5
    }
  }

  const isFighter = npc.role === 'guard' || npc.role === 'hunter'
  const playerInDeepWater = pos.y < WATER_LEVEL - 0.1 && isDeepWater(pos.x, pos.z)
  const { threat, threatDist } = findNearestThreat(npc, pos, game)
  const hub = TOWN_HUBS.find((h) => h.id === npc.hubId) || nearestTownHub(p.x, p.z)

  _tmpDir.set(0, 0, 0)
  let moveSpd = 0
  let animMode = 'IDLE'
  let faceTargetYaw = null
  let windTiltX = 0

  // ── GUARD / HUNTER COMBAT AI ────────────────────────────────────────────────
  if (isFighter && npc.hostile && game.karma > 0 && dPlayer < 46 && !game.isIndoors) {
    const toPX = pos.x - p.x
    const toPZ = pos.z - p.z
    const dP = Math.hypot(toPX, toPZ) || 1
    const dirPX = toPX / dP
    const dirPZ = toPZ / dP
    faceTargetYaw = Math.atan2(-dirPX, -dirPZ)

    const windDuration = npc.role === 'hunter' ? 0.56 : 0.68
    const attackRange = 2.75
    const circleDist = 3.2 + (npc.flankSlot % 2) * 0.75

    if (npc.guardState === 'patrol') {
      npc.guardState = 'chase'
      npc.windProgress = 0
    }

    if (npc.guardState === 'wind') {
      // Clear wind-up telegraph before guard melee strike (gives player parry/dodge window)
      npc.windProgress = clampVal(1 - npc.stateTimer / windDuration, 0, 1)
      moveSpd = 0.4
      // Slight step-back coil during wind-up
      _tmpDir.set(-dirPX, 0, -dirPZ)
      windTiltX = -0.24 * npc.windProgress
      animMode = 'TALK'
      if (npc.stateTimer <= 0) {
        npc.guardState = 'strike'
        npc.stateTimer = 0.24
        npc.windProgress = 0
        // Execute strike once at peak of lunge
        if (dP < attackRange + 0.65 && !playerInDeepWater) {
          if (game.a?.guard > 0) {
            game.sound?.play?.('parry')
            npc.knock.set(-dirPX * 9.5, 0, -dirPZ * 9.5)
            npc.guardState = 'recover'
            npc.stateTimer = 0.95
            npc.hitTimer = 0.35
            npc.attackCd = 1.9
            game.fx?.flash?.(pos, 0x1dffff)
            npc.speech = 'Parried!'
            npc.speechTime = 1.4
          } else if ((game.a?.dodge || 0) <= 0) {
            const dmg = npc.role === 'hunter' ? 15 : 12
            game.hp = Math.max(1, game.hp - dmg)
            game.sound?.play?.('hit')
            game.fx?.flash?.(pos, 0xff5a36)
          }
        }
        npc.attackCd = Math.max(npc.attackCd, npc.role === 'hunter' ? 1.25 : 1.55)
      }
    } else if (npc.guardState === 'strike') {
      // Short forward cleave lunge
      moveSpd = 5.4
      _tmpDir.set(dirPX, 0, dirPZ)
      windTiltX = 0.28
      animMode = 'RUN'
      if (npc.stateTimer <= 0) {
        npc.guardState = 'recover'
        npc.stateTimer = 0.52
      }
    } else if (npc.guardState === 'recover') {
      moveSpd = 0.9
      _tmpDir.set(-dirPX * 0.4 + dirPZ * npc.strafeDir * 0.6, 0, -dirPZ * 0.4 - dirPX * npc.strafeDir * 0.6)
      windTiltX = npc.hitTimer > 0 ? -0.18 : 0.04
      animMode = 'WALK'
      if (npc.stateTimer <= 0) {
        npc.guardState = dP > circleDist + 1.2 ? 'chase' : 'circle'
      }
    } else {
      // Chase / Flank-Circle spacing
      npc.windProgress = 0
      const desiredX = pos.x + Math.sin(npc.flankAngle) * circleDist
      const desiredZ = pos.z + Math.cos(npc.flankAngle) * circleDist
      const toSlotX = desiredX - p.x
      const toSlotZ = desiredZ - p.z
      const dSlot = Math.hypot(toSlotX, toSlotZ)

      if (dP <= attackRange + 0.15 && npc.attackCd <= 0 && !playerInDeepWater) {
        npc.guardState = 'wind'
        npc.stateTimer = windDuration
        npc.windProgress = 0.05
        npc.speech = npc.speechTime > 0 ? npc.speech : 'Take this!'
        npc.speechTime = Math.max(npc.speechTime, 0.9)
        game.fx?.flash?.(p, 0xffaa33)
      } else if (dP > circleDist + 1.6 && !playerInDeepWater) {
        npc.guardState = 'chase'
        moveSpd = npc.role === 'hunter' ? 4.85 : 4.45
        if (dSlot > 0.6) _tmpDir.set(toSlotX / dSlot, 0, toSlotZ / dSlot)
        else _tmpDir.set(dirPX, 0, dirPZ)
        animMode = 'RUN'
      } else {
        // Circle-strafe around assigned flank slot while waiting for attack window
        npc.guardState = 'circle'
        moveSpd = 2.4
        const tangentX = -dirPZ * npc.strafeDir
        const tangentZ = dirPX * npc.strafeDir
        const radialErr = clampVal(dP - circleDist, -1.2, 1.2)
        _tmpDir.set(tangentX + dirPX * radialErr * 0.7, 0, tangentZ + dirPZ * radialErr * 0.7)
        if (dSlot > 1.2) {
          _tmpDir.x += (toSlotX / dSlot) * 0.65
          _tmpDir.z += (toSlotZ / dSlot) * 0.65
        }
        animMode = 'WALK'
      }
    }
  }
  // ── VILLAGER / NON-COMBATANT FLEE ───────────────────────────────────────────
  else if (!isFighter && (npc.panic > 0 || (threat && threatDist < 16))) {
    npc.guardState = 'patrol'
    npc.windProgress = 0
    if (threat) {
      const awayX = p.x - threat.x
      const awayZ = p.z - threat.z
      const dT = Math.hypot(awayX, awayZ) || 1
      findSafeRefuge(p, threat, houses, _tmpTarget)
      const refX = _tmpTarget.x - p.x
      const refZ = _tmpTarget.z - p.z
      const dRef = Math.hypot(refX, refZ) || 1
      // Blend fleeing directly away from danger with seeking nearest house or plaza center
      _tmpDir.set(
        (awayX / dT) * 1.15 + (dRef > 2.5 ? (refX / dRef) * 0.7 : 0),
        0,
        (awayZ / dT) * 1.15 + (dRef > 2.5 ? (refZ / dRef) * 0.7 : 0),
      )
      moveSpd = 4.65 + (index % 3) * 0.25
      animMode = 'RUN'
      if (npc.speechTime <= 0 && Math.random() < 0.015) {
        npc.speech = ['Help! Guards!', 'Stay back!', 'Run to the plaza!'][index % 3]
        npc.speechTime = 2.4
      }
    } else {
      moveSpd = 2.0
      animMode = 'WALK'
    }
  }
  // ── CALM PATROL / WAYPOINT WANDERING / GREETING ─────────────────────────────
  else {
    npc.guardState = 'patrol'
    npc.windProgress = 0
    const waypoints = isFighter && hub.guardPosts?.length ? hub.guardPosts : hub.waypoints
    const wp = waypoints[npc.wpIndex % waypoints.length]
    const dWp = Math.hypot(wp.x - p.x, wp.z - p.z)

    // Friendly wave/greet when Kestrel approaches calmly
    const calmNearby = dPlayer < 5.6 && !game.isIndoors && (game.karma || 0) === 0
    if (calmNearby && !isFighter && npc.greetCd <= 0 && npc.greetTimer <= 0) {
      npc.greetTimer = 2.3
      npc.greetCd = 9.0 + (index % 5) * 2.0
      npc.speech = ['Safe travels!', 'Welcome to town!', 'Fine weather today.'][index % 3]
      npc.speechTime = 2.2
    }

    if (npc.greetTimer > 0 && dPlayer < 6.5 && !isFighter) {
      moveSpd = 0
      animMode = 'WAVE'
      faceTargetYaw = Math.atan2(-(pos.x - p.x), -(pos.z - p.z))
    } else if (npc.waitTimer > 0) {
      npc.waitTimer -= dt
      moveSpd = 0
      animMode = dPlayer < 5.2 ? 'WAVE' : 'IDLE'
      if (dPlayer < 5.2) faceTargetYaw = Math.atan2(-(pos.x - p.x), -(pos.z - p.z))
    } else {
      if (dWp < 1.8) {
        npc.wpIndex = (npc.wpIndex + 1) % waypoints.length
        npc.waitTimer = isFighter ? 2.4 + (index % 3) * 0.9 : 1.4 + (index % 4) * 0.8
        const nextWp = waypoints[npc.wpIndex]
        npc.dest.set(nextWp.x, floorAt(nextWp.x, nextWp.z), nextWp.z)
      } else {
        npc.dest.set(wp.x, floorAt(wp.x, wp.z), wp.z)
      }

      const navTarget = game.bridges?.nav?.(p, npc.dest) || npc.dest
      const tx = navTarget.x - p.x
      const tz = navTarget.z - p.z
      const dT = Math.hypot(tx, tz)
      if (dT > 0.1) _tmpDir.set(tx / dT, 0, tz / dT)
      moveSpd = isFighter ? 1.15 + (index % 3) * 0.12 : 0.85 + (index % 4) * 0.14
      animMode = 'WALK'
    }

    // Gentle avoidance around player when walking calmly
    if (dPlayer < 2.15 && dPlayer > 0.01) {
      const w = (2.15 - dPlayer) / 2.15
      _tmpDir.x += ((p.x - pos.x) / dPlayer) * w * 1.4
      _tmpDir.z += ((p.z - pos.z) / dPlayer) * w * 1.4
      if (moveSpd < 0.8) {
        moveSpd = 0.85
        animMode = 'WALK'
      }
    }
  }

  // Gentle separation between nearby NPCs so crowds never stack into one blob
  _tmpPush.set(0, 0, 0)
  const sepRadius = isFighter && npc.hostile ? 2.25 : 1.65
  for (let i = 0; i < crowd.length; i++) {
    const other = crowd[i]
    if (!other?.alive || other === npc) continue
    const dx = p.x - other.root.position.x
    const dz = p.z - other.root.position.z
    const d = Math.hypot(dx, dz)
    if (d < sepRadius && d > 0.001) {
      const strength = ((sepRadius - d) / sepRadius) * (isFighter && other.role === 'guard' ? 1.85 : 1.35)
      _tmpPush.x += (dx / d) * strength
      _tmpPush.z += (dz / d) * strength
    }
  }
  _tmpDir.add(_tmpPush)

  // Avoid stepping into deep water (`floorAt < -1.85`) or castle moat
  if (_tmpDir.lengthSq() > 0.001) {
    _tmpDir.normalize()
    steerAroundDeepWater(p, _tmpDir, 2.5)
    const speedStep = moveSpd * dt
    const moved = moveNPCSafely(p, _tmpDir.x * speedStep, _tmpDir.z * speedStep, blocks, houses, 0.48)
    // Rotate toward movement or explicit combat/greeting target
    const targetYaw = faceTargetYaw !== null ? faceTargetYaw : Math.atan2(-_tmpDir.x, -_tmpDir.z)
    npc.root.rotation.y = turnToward(npc.root.rotation.y, targetYaw, npc.hostile ? 12 : 8, dt)
    if (moved < speedStep * 0.12 && moveSpd > 0.25 && npc.guardState === 'patrol' && npc.waitTimer <= 0) {
      // Blocked by a wall/edge: advance gently to next waypoint instead of walking in place
      const waypoints = isFighter && hub.guardPosts?.length ? hub.guardPosts : hub.waypoints
      npc.wpIndex = (npc.wpIndex + 1) % waypoints.length
      npc.waitTimer = 0.6
    }
  } else if (faceTargetYaw !== null) {
    npc.root.rotation.y = turnToward(npc.root.rotation.y, faceTargetYaw, 9, dt)
  }

  // Grounding & safe shoreline clamp
  const fy = floorAt(p.x, p.z)
  p.y = (fy < WATER_LEVEL - 0.15 ? WATER_LEVEL - 0.1 : fy) + 0.04

  // Telegraph pitch lean on character group (zero shader recompiles, zero PointLights)
  if (npc.char?.group) {
    npc.char.group.rotation.x = dampVal(npc.char.group.rotation.x, npc.baseCharRotX + windTiltX, 14, dt)
  }

  // Drive SkinnedMesh NPCCharacter animation with built-in distance throttling
  if (npc.char) {
    const camDist = game.cam?.camera?.position?.distanceTo?.(p) ?? dPlayer
    const mode = npc.speechTime > 0 && moveSpd < 1.2 && animMode !== 'WAVE' ? 'TALK' : animMode
    npc.char.update(dt, { mode, speed: moveSpd }, camDist)
  }

  // Look-At IK: turn head smoothly toward player or active threat
  if (npc.head) {
    const lookTarget = npc.hostile || dPlayer < 12 ? pos : threat
    let targetYaw = 0
    if (lookTarget) {
      targetYaw = clampVal(
        Math.atan2(lookTarget.x - p.x, lookTarget.z - p.z) - npc.root.rotation.y,
        -0.75,
        0.75,
      )
    }
    npc.head.rotation.y = dampVal(npc.head.rotation.y, targetYaw, 6, dt)
  }
}

/**
 * Convenience batch updater for the entire NPC crowd (guards + villagers).
 * Game loop can replace its inline crowd loop with `updateNPCCrowd(this, dt)`.
 */
export function updateNPCCrowd(game, dt) {
  const crowd = game?.crowd
  if (!Array.isArray(crowd) || crowd.length === 0) return
  assignGuardFlankSlots(crowd, game.pos)
  for (let i = 0; i < crowd.length; i++) {
    updateNPCMovementAndCombat(crowd[i], i, crowd, game, dt)
  }
}

/**
 * Updates ragdoll collapse physics for defeated NPCs with:
 *  - strict body cap & safe GPU disposal (protecting shared NPC materials)
 *  - sloped terrain bounce & normal-aligned settling via floorAt
 *  - deep water buoyancy & drag (`floorAt < -1.85`)
 *  - smooth fade/sink out before disposal
 */
export class RagdollManager {
  bodies = []

  constructor({ maxBodies = 10, lifetime = 14.0 } = {}) {
    this.maxBodies = Math.max(1, maxBodies)
    this.lifetime = Math.max(2.0, lifetime)
  }

  _disposeEntry(entry) {
    if (!entry?.root) return
    try {
      disposeObject(entry.root, { retain: entry.retain || [] })
    } catch {
      entry.root.removeFromParent?.()
    }
  }

  _enforceCap() {
    while (this.bodies.length >= this.maxBodies) {
      // Prefer evicting the oldest settled ragdoll before evicting an airborne one
      let evictIdx = this.bodies.findIndex((b) => b.settled)
      if (evictIdx < 0) evictIdx = 0
      const [evicted] = this.bodies.splice(evictIdx, 1)
      this._disposeEntry(evicted)
    }
  }

  spawnCollapse(npc, impactDir, speed = 7.5) {
    if (!npc?.root || npc.ragdoll) return
    this._enforceCap()

    npc.alive = false
    npc.ragdoll = true

    const dx = impactDir?.x ?? 0
    const dz = impactDir?.z ?? 1
    const len = Math.hypot(dx, dz) || 1
    const clampedSpd = clampVal(speed, 2.0, 16.0)
    const vx = (dx / len) * clampedSpd
    const vz = (dz / len) * clampedSpd
    const vy = Math.min(6.2, 2.0 + clampedSpd * 0.34)

    // Protect shared NPCCharacter material from premature disposal
    const retain = []
    if (npc.char?.material) retain.push(npc.char.material)

    const fallSign = Math.random() > 0.5 ? 1 : -1
    this.bodies.push({
      root: npc.root,
      char: npc.char || null,
      retain,
      vx,
      vy,
      vz,
      rotX: npc.root.rotation.x || 0,
      rotZ: npc.root.rotation.z || 0,
      spinX: fallSign * (4.2 + Math.random() * 2.8),
      spinZ: (Math.random() - 0.5) * 3.8,
      baseScale: npc.root.scale.x || 1,
      settled: false,
      floating: false,
      timer: this.lifetime,
      fadeDuration: 1.6,
    })
  }

  update(dt) {
    const step = Math.min(Math.max(dt, 0), 0.05)
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i]
      const r = b.root
      if (!r) {
        this.bodies.splice(i, 1)
        continue
      }

      if (!b.settled) {
        const floorY = floorAt(r.position.x, r.position.z)
        const inDeepWater = floorY < DEEP_WATER_Y

        if (inDeepWater && r.position.y < WATER_LEVEL - 0.05) {
          // Gentle buoyancy & water drag so bodies float instead of sinking under riverbeds
          b.floating = true
          const targetY = WATER_LEVEL - 0.14 + Math.sin(b.timer * 2.2 + i) * 0.04
          b.vy += (targetY - r.position.y) * 9.5 * step
          b.vy *= Math.exp(-3.6 * step)
          b.vx *= Math.exp(-2.8 * step)
          b.vz *= Math.exp(-2.8 * step)
          b.spinX *= Math.exp(-3.4 * step)
          b.spinZ *= Math.exp(-3.4 * step)
        } else {
          b.vy -= 18.0 * step
        }

        r.position.x += b.vx * step
        r.position.y += b.vy * step
        r.position.z += b.vz * step
        b.rotX += b.spinX * step
        b.rotZ += b.spinZ * step

        const groundY = (inDeepWater ? Math.max(floorY, WATER_LEVEL - 0.5) : floorY) + 0.26
        if (r.position.y <= groundY) {
          r.position.y = groundY
          if (Math.abs(b.vy) > 1.75 && !b.floating) {
            b.vy *= -0.26
            b.vx *= 0.56
            b.vz *= 0.56
            b.spinX *= 0.44
            b.spinZ *= 0.44
          } else {
            b.vy = 0
            b.vx *= Math.exp(-6.5 * step)
            b.vz *= Math.exp(-6.5 * step)
            b.spinX = 0
            b.spinZ = 0

            // Align pitch & roll smoothly with sloped terrain normal
            terrainNormalAt(r.position.x, r.position.z, _tmpNormal)
            const slopeX = clampVal(_tmpNormal.z * 0.9, -0.55, 0.55)
            const slopeZ = clampVal(-_tmpNormal.x * 0.9, -0.55, 0.55)
            const targetRotX = Math.sign(b.rotX || 1) * (Math.PI * 0.47) + slopeX
            b.rotX = dampVal(b.rotX, targetRotX, 10, step)
            b.rotZ = dampVal(b.rotZ, clampVal(b.rotZ, -0.45, 0.45) + slopeZ, 8, step)

            if (Math.hypot(b.vx, b.vz) < 0.08 && !b.floating) {
              b.settled = true
            }
          }
        }
        r.rotation.x = b.rotX
        r.rotation.z = b.rotZ
      }

      b.timer -= step
      if (b.timer < b.fadeDuration) {
        const k = Math.max(0.01, b.timer / b.fadeDuration)
        r.scale.setScalar(b.baseScale * (0.25 + 0.75 * k))
        r.position.y -= step * 0.18
      }
      if (b.timer <= 0) {
        this._disposeEntry(b)
        this.bodies.splice(i, 1)
      }
    }
  }

  dispose() {
    for (const b of this.bodies) this._disposeEntry(b)
    this.bodies.length = 0
  }
}

function createSplatterTexture() {
  if (typeof document === 'undefined') return null
  const size = 96
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  const cx = size / 2
  const cy = size / 2
  const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, cx * 0.82)
  grad.addColorStop(0, 'rgba(255,255,255,0.95)')
  grad.addColorStop(0.45, 'rgba(255,255,255,0.72)')
  grad.addColorStop(0.75, 'rgba(255,255,255,0.22)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(cx, cy, cx * 0.82, 0, Math.PI * 2)
  ctx.fill()

  // Subtle organic droplets around center (deterministic pattern)
  for (let i = 0; i < 11; i++) {
    const a = i * 2.39996
    const r = 18 + (i % 4) * 5.2
    const rad = 2.4 + (i % 3) * 1.9
    ctx.fillStyle = `rgba(255,255,255,${0.32 + (i % 3) * 0.16})`
    ctx.beginPath()
    ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, rad, 0, Math.PI * 2)
    ctx.fill()
  }

  const tex = new T.CanvasTexture(canvas)
  tex.needsUpdate = true
  return tex
}

/**
 * Slope-aligned, strictly capped fading ground impact decal pool with a single
 * shared procedural splatter texture and guaranteed GPU disposal.
 */
export class ImpactDecalPool {
  decals = []
  geometry = new T.PlaneGeometry(1.3, 1.3).rotateX(-Math.PI / 2)

  constructor(scene, maxCount = 24) {
    this.scene = scene
    this.maxCount = Math.max(1, maxCount)
    this.texture = createSplatterTexture()
  }

  _removeAt(index) {
    const d = this.decals[index]
    if (!d) return
    d.mesh.removeFromParent()
    d.mesh.material.dispose()
    this.decals.splice(index, 1)
  }

  spawn(pos, options = {}) {
    if (!this.scene || !pos) return
    const groundY = floorAt(pos.x, pos.z)
    // Skip solid decals in deep open water so marks don't float awkwardly
    if (groundY < DEEP_WATER_Y) return

    while (this.decals.length >= this.maxCount) {
      this._removeAt(0)
    }

    const kind = options.kind || 'hit'
    const baseOpacity = options.opacity ?? (kind === 'heavy' ? 0.82 : 0.72)
    const color = options.color ?? (kind === 'scorch' ? 0x1e1917 : 0x6b0f14)
    const life = Math.max(1.0, options.life ?? (kind === 'heavy' ? 10.0 : 8.0))

    const mat = new T.MeshBasicMaterial({
      color,
      map: this.texture || null,
      transparent: true,
      opacity: baseOpacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })

    const mesh = new T.Mesh(this.geometry, mat)
    mesh.position.set(pos.x, groundY + 0.035, pos.z)

    // Align decal plane to terrain slope normal and spin randomly around normal
    terrainNormalAt(pos.x, pos.z, _tmpNormal)
    _tmpQuat.setFromUnitVectors(_UP, _tmpNormal)
    _tmpEuler.set(0, Math.random() * Math.PI * 2, 0)
    mesh.quaternion.copy(_tmpQuat).multiply(_tmpQuat.setFromEuler(_tmpEuler))

    const s = options.scale ?? (0.72 + Math.random() * 0.56) * (kind === 'heavy' ? 1.35 : 1)
    mesh.scale.setScalar(s)
    this.scene.add(mesh)
    this.decals.push({ mesh, life, total: life, baseOpacity })
  }

  update(dt) {
    const step = Math.min(Math.max(dt, 0), 0.1)
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i]
      d.life -= step
      const frac = Math.max(0, d.life / d.total)
      // Hold full richness early, then smoothly fade over final 65%
      const fade = frac < 0.65 ? frac / 0.65 : 1
      d.mesh.material.opacity = fade * d.baseOpacity
      if (d.life <= 0) {
        this._removeAt(i)
      }
    }
  }

  dispose() {
    while (this.decals.length > 0) this._removeAt(this.decals.length - 1)
    this.geometry.dispose()
    this.texture?.dispose?.()
    this.texture = null
  }
}
