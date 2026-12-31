// src/story/ArmyBuilderAndDragonWar.js
// Frontier Soldier Recruitment, Tactical Army Building & Ashfall Dungeon Dragon War System.
// - ZERO dynamic PointLights (emissive PBR materials only).
// - Object-pooled fireballs (MAX_FIREBALLS = 24), crossbow bolts (MAX_BOLTS = 24),
//   and shockwave/slash rings (MAX_SPARKS = 24) for zero runtime GC.
// - Persists recruited roster, class counts, ranks (Rookie/Veteran), command, and wins
//   to localStorage ('skylance_frontier_army_v1').
// - Syncs Ashfall Valley Maidan position dynamically from ./CursedBattlefieldEvent.js.

import * as T from 'three'
import { createSoldierRig } from '../entities/SoldierRigFactory.js'
import { floorAt } from '../world/terrain.js'
import { disposeObject } from '../stability/dispose.mjs'
import { ASHFALL_VALLEY as IMPORTED_ASHFALL } from './CursedBattlefieldEvent.js'

export const MAX_ARMY_SIZE = 20
export const MIN_WAR_ARMY = 4
export const MAX_FIREBALLS = 24
export const MAX_BOLTS = 24
export const MAX_SPARKS = 24
export const SAVE_KEY = 'skylance_frontier_army_v1'
export const FIRSTIA_RESPAWN = Object.freeze({ x: 0, z: 88 })

export const BRUTE_HP = 520 // Exact 1:4 power ratio vs 130 HP Shield Infantry (4 * 130 = 520)
export const BRUTE_DMG = 42
export const BRUTE_COUNT = 4
export const DRAGON_MAX_HP = 1650
export const DRAGON_WINGSPAN = 14
export const DRAGON_FIRE_BREATH_DMG = 40
export const DRAGON_CORE_RANGED_CRIT_MULT = 1.75
export const VICTORY_GOLD = 1000
export const VICTORY_SHARDS = 50
export const RECRUIT_RANGE = 4.5
export const HORN_INTERACT_RANGE = 6.5

const VALID_COMMANDS = new Set(['FOLLOW', 'CHARGE', 'SHIELD_WALL'])

export const SOLDIER_CLASSES = Object.freeze({
  shield: Object.freeze({
    id: 'shield',
    name: 'Shield Infantry',
    shortLabel: 'Shields',
    icon: '🛡',
    archetype: 'royal',
    hp: 130,
    dmg: 14,
    cost: 25,
    discountCost: 15,
    range: 2.6,
    speed: 5.0,
    sprintSpeed: 8.6,
    attackCd: 1.0,
    fireResist: 0.35, // 35% fire-breath damage reduction
    dragonCoreBonus: 1.0,
    plumeColor: 0x3b82f6,
    special: '35% Fire Resist · Shield Bash · Holds Line',
    desc: 'Heavy tower-shield defender trained to anchor the Shield Wall against dragon breath.',
  }),
  archer: Object.freeze({
    id: 'archer',
    name: 'Crossbow Archer',
    shortLabel: 'Archers',
    icon: '🏹',
    archetype: 'watchman',
    hp: 85,
    dmg: 22,
    cost: 25,
    discountCost: 15,
    range: 34.0,
    speed: 5.2,
    sprintSpeed: 8.8,
    attackCd: 1.25,
    fireResist: 0.0,
    dragonCoreBonus: 1.65, // +65% bonus damage vs Colossal Dragon chest core
    plumeColor: 0x2dd4bf,
    special: '34m Range · +65% vs Dragon Chest Core',
    desc: 'Precision steel-bolt marksman built to shatter molten weak points from afar.',
  }),
  cavalry: Object.freeze({
    id: 'cavalry',
    name: 'Mounted Cavalry',
    shortLabel: 'Cavalry',
    icon: '🐴',
    archetype: 'peacekeeper',
    hp: 150,
    dmg: 26,
    cost: 35,
    discountCost: 25, // 25 Gold base hire discount
    range: 3.1,
    speed: 11.5,
    sprintSpeed: 14.5,
    attackCd: 0.85,
    fireResist: 0.0,
    dragonCoreBonus: 1.0,
    plumeColor: 0xf59e0b,
    special: '11.5 m/s Charge · Armored Warhorse',
    desc: 'Swift armored lancer who breaks monster flanks with devastating charge speed.',
  }),
})

const SOLDIER_NAMES = [
  'Alden', 'Bram', 'Corin', 'Darek', 'Edrin',
  'Faelen', 'Garrick', 'Halen', 'Ivor', 'Joren',
  'Kael', 'Lorin', 'Maren', 'Nolan', 'Orin',
  'Perrin', 'Roderick', 'Soren', 'Taren', 'Varek',
]

function safeGroundY(x, z, fallback = 2.0) {
  try {
    const y = floorAt(x, z)
    return Number.isFinite(y) ? y : fallback
  } catch {
    return fallback
  }
}

function getStorage() {
  try {
    return globalThis.localStorage || null
  } catch {
    return null
  }
}

function isHelpedVillagers(game) {
  if (!game) return false
  return !!(
    game.helpedVillagers ||
    game.villagersHelped ||
    game.villageHelped ||
    game.missionDirector?.helpedVillagers ||
    (Array.isArray(game.done) && game.done.includes('helped_villagers'))
  )
}

function readGold(game) {
  if (!game) return 0
  if (typeof game.economy?.gold === 'number') return game.economy.gold
  if (typeof game.gold === 'number') return game.gold
  return 0
}

function spendGold(game, amount, reason = 'Recruit Soldier') {
  const cost = Math.max(0, Math.floor(amount || 0))
  if (cost <= 0) return true
  if (game?.economy) {
    if (typeof game.economy.spend === 'function') {
      const ok = game.economy.spend(cost, game, reason)
      if (ok !== false && typeof game.gold === 'number' && typeof game.economy.gold === 'number') {
        game.gold = game.economy.gold
      }
      return ok !== false
    }
    if (typeof game.economy.gold === 'number') {
      if (game.economy.gold < cost) return false
      game.economy.gold -= cost
      if (typeof game.gold === 'number') game.gold = game.economy.gold
      game.economy._notify?.()
      return true
    }
  }
  if (typeof game?.gold === 'number') {
    if (game.gold < cost) return false
    game.gold -= cost
    return true
  }
  return false
}

function earnGold(game, amount, label = 'Dragon War Victory') {
  const gain = Math.max(0, Math.floor(amount || 0))
  if (gain <= 0) return
  if (game?.economy) {
    if (typeof game.economy.earn === 'function') {
      game.economy.earn(gain, game, label)
      if (typeof game.gold === 'number' && typeof game.economy.gold === 'number') {
        game.gold = game.economy.gold
      }
      return
    }
    if (typeof game.economy.gold === 'number') {
      game.economy.gold += gain
      if (typeof game.gold === 'number') game.gold = game.economy.gold
      game.economy._notify?.()
      return
    }
  }
  if (game) {
    game.gold = (game.gold || 0) + gain
  }
}

function playSynthTone(freqs, duration = 2.6, type = 'sawtooth', peakGain = 0.2, startFreq = 220, endFreq = 160) {
  try {
    const AudioCtx = globalThis.window?.AudioContext || globalThis.window?.webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(startFreq, now)
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, startFreq * 2.1), now + duration * 0.22)
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, endFreq), now + duration)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(peakGain, now + duration * 0.14)
    gain.gain.setValueAtTime(peakGain * 0.85, now + duration * 0.62)
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration)
    filter.connect(gain)
    gain.connect(ctx.destination)
    for (const freq of freqs) {
      const osc = ctx.createOscillator()
      osc.type = type
      osc.frequency.setValueAtTime(freq, now)
      osc.frequency.linearRampToValueAtTime(freq * 0.94, now + duration)
      osc.connect(filter)
      osc.start(now)
      osc.stop(now + duration)
    }
    setTimeout(() => ctx.close().catch(() => {}), Math.ceil((duration + 0.3) * 1000))
  } catch {}
}

function wrapAngleDiff(target, current) {
  let d = target - current
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return d
}

// Lightweight fallback articulated soldier rig for Node headless tests or environments without Canvas2D
function createFallbackRig(classId) {
  const root = new T.Group()
  root.name = `FallbackSoldier_${classId}`
  const bodyColor = classId === 'shield' ? 0x2c4870 : classId === 'archer' ? 0x2d5948 : 0x6b2f2f
  const bodyMat = new T.MeshStandardMaterial({ color: bodyColor, roughness: 0.5, metalness: 0.45 })
  const trimMat = new T.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.75 })

  const torso = new T.Mesh(new T.BoxGeometry(0.52, 0.72, 0.3), bodyMat)
  torso.position.y = 1.15
  const head = new T.Group()
  head.position.set(0, 1.65, 0)
  const skull = new T.Mesh(new T.BoxGeometry(0.32, 0.32, 0.32), trimMat)
  head.add(skull)
  const armR = new T.Group()
  armR.position.set(0.35, 1.4, 0)
  const armL = new T.Group()
  armL.position.set(-0.35, 1.4, 0)
  const legL = new T.Mesh(new T.BoxGeometry(0.16, 0.7, 0.18), trimMat)
  legL.position.set(-0.14, 0.35, 0)
  const legR = new T.Mesh(new T.BoxGeometry(0.16, 0.7, 0.18), trimMat)
  legR.position.set(0.14, 0.35, 0)
  root.add(torso, head, armR, armL, legL, legR)

  const setAnim = (mode = 'idle', time = 0) => {
    if (mode === 'run' || mode === 'walk' || mode === 'march') {
      const f = mode === 'run' ? 8.5 : 4.8
      const s = Math.sin(time * f) * (mode === 'run' ? 0.65 : 0.38)
      legL.rotation.x = s
      legR.rotation.x = -s
      armR.rotation.x = -s * 0.6
      armL.rotation.x = s * 0.5
    } else if (mode === 'attack') {
      armR.rotation.x = -0.8 + Math.sin(time * 9.0) * 0.9
    } else if (mode === 'guard') {
      armL.rotation.x = -0.65
      armR.rotation.x = -0.35
    } else {
      legL.rotation.x = 0
      legR.rotation.x = 0
      armR.rotation.x = Math.sin(time * 2.0) * 0.04
      armL.rotation.x = -Math.sin(time * 2.0) * 0.04
    }
  }

  return {
    root,
    head,
    armR,
    armL,
    legL,
    legR,
    shield: null,
    weapon: null,
    setAnim,
    dispose() {
      disposeObject(root)
    },
  }
}

function buildClassVisuals(classId, envMap, rank = 'Rookie') {
  const spec = SOLDIER_CLASSES[classId] || SOLDIER_CLASSES.shield
  let rig = null
  if (typeof globalThis.document !== 'undefined') {
    try {
      rig = createSoldierRig(spec.archetype, { envMap })
    } catch {
      rig = null
    }
  }
  if (!rig) rig = createFallbackRig(classId)

  const container = new T.Group()
  container.name = `FrontierUnit_${classId}`

  // Distinct plume & Veteran crest
  const isVet = rank === 'Veteran'
  const plumeMat = new T.MeshStandardMaterial({
    color: isVet ? 0xffd24d : spec.plumeColor,
    emissive: isVet ? 0xb47b00 : 0x000000,
    emissiveIntensity: isVet ? 0.55 : 0,
    roughness: 0.35,
    metalness: 0.3,
  })
  const plume = new T.Mesh(new T.BoxGeometry(0.08, 0.24, 0.34), plumeMat)
  plume.position.set(0, 0.24, -0.04)
  if (rig.head) rig.head.add(plume)

  // Floating subtle golden Veteran rank chevron
  const vetBadge = new T.Mesh(
    new T.OctahedronGeometry(0.11, 0),
    new T.MeshBasicMaterial({ color: 0xffd54f }),
  )
  vetBadge.position.set(0, classId === 'cavalry' ? 3.25 : 2.38, 0)
  vetBadge.visible = isVet
  container.add(vetBadge)

  let horseLegs = null

  if (classId === 'shield') {
    const shieldMat = new T.MeshStandardMaterial({ color: 0x1f3a60, metalness: 0.72, roughness: 0.28 })
    const rimMat = new T.MeshStandardMaterial({ color: 0xe6b84c, metalness: 0.85, roughness: 0.22 })
    const tower = new T.Mesh(new T.BoxGeometry(0.62, 1.05, 0.08), shieldMat)
    tower.position.set(-0.08, -0.22, 0.32)
    const boss = new T.Mesh(new T.SphereGeometry(0.12, 8, 8), rimMat)
    boss.position.set(0, 0, 0.05)
    tower.add(boss)
    if (rig.armL) rig.armL.add(tower)
    else container.add(tower)
  } else if (classId === 'archer') {
    const woodMat = new T.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.75 })
    const steelMat = new T.MeshStandardMaterial({ color: 0xb8c6d8, metalness: 0.82, roughness: 0.24 })
    const xbow = new T.Group()
    const stock = new T.Mesh(new T.BoxGeometry(0.08, 0.09, 0.78), woodMat)
    const prod = new T.Mesh(new T.BoxGeometry(0.66, 0.05, 0.06), steelMat)
    prod.position.set(0, 0.02, 0.3)
    xbow.add(stock, prod)
    xbow.position.set(0.02, -0.24, 0.34)
    if (rig.armR) rig.armR.add(xbow)
    const quiver = new T.Mesh(new T.CylinderGeometry(0.08, 0.06, 0.56, 6), woodMat)
    quiver.position.set(-0.18, 1.32, -0.22)
    quiver.rotation.z = 0.25
    rig.root.add(quiver)
  } else if (classId === 'cavalry') {
    const horseMat = new T.MeshStandardMaterial({ color: 0x3b281f, roughness: 0.72 })
    const armorMat = new T.MeshStandardMaterial({ color: 0x718096, metalness: 0.8, roughness: 0.28 })
    const clothMat = new T.MeshStandardMaterial({ color: 0x8b2222, roughness: 0.65 })
    const horse = new T.Group()
    const body = new T.Mesh(new T.BoxGeometry(0.84, 0.76, 2.02), horseMat)
    body.position.y = 1.08
    body.castShadow = true
    const blanket = new T.Mesh(new T.BoxGeometry(0.9, 0.38, 0.96), clothMat)
    blanket.position.set(0, 1.18, -0.05)
    const neck = new T.Mesh(new T.BoxGeometry(0.42, 0.86, 0.52), horseMat)
    neck.position.set(0, 1.56, 0.84)
    neck.rotation.x = -0.36
    const hHead = new T.Mesh(new T.BoxGeometry(0.34, 0.36, 0.7), armorMat)
    hHead.position.set(0, 1.94, 1.2)
    const tail = new T.Mesh(new T.BoxGeometry(0.14, 0.65, 0.14), horseMat)
    tail.position.set(0, 1.02, -1.08)
    tail.rotation.x = 0.32
    horseLegs = []
    for (const [lx, lz] of [[-0.28, 0.7], [0.28, 0.7], [-0.28, -0.7], [0.28, -0.7]]) {
      const leg = new T.Mesh(new T.BoxGeometry(0.17, 0.9, 0.17), horseMat)
      leg.position.set(lx, 0.45, lz)
      horse.add(leg)
      horseLegs.push(leg)
    }
    horse.add(body, blanket, neck, hHead, tail)
    container.add(horse)

    const lance = new T.Mesh(new T.ConeGeometry(0.045, 2.2, 6), armorMat)
    lance.rotation.x = Math.PI * 0.14
    lance.position.set(0.14, 0.72, 0.28)
    if (rig.armR) rig.armR.add(lance)

    rig.root.position.set(0, 0.88, -0.1)
    rig.root.scale.setScalar(0.95)
  }

  container.add(rig.root)
  return { root: container, rig, plumeMat, vetBadge, horseLegs }
}

function buildBruteMesh() {
  const root = new T.Group()
  root.name = 'AbyssalDungeonBrute'
  const obsMat = new T.MeshStandardMaterial({ color: 0x1a1422, roughness: 0.48, metalness: 0.62 })
  const lavaMat = new T.MeshStandardMaterial({
    color: 0xff2a3c,
    emissive: 0xd91124,
    emissiveIntensity: 1.4,
    roughness: 0.3,
  })
  const ironMat = new T.MeshStandardMaterial({ color: 0x3b3545, metalness: 0.85, roughness: 0.32 })

  // Massive 3.6m tall armored hulk
  const legL = new T.Mesh(new T.BoxGeometry(0.55, 1.25, 0.6), obsMat)
  legL.position.set(-0.48, 0.62, 0)
  legL.castShadow = true
  const legR = legL.clone()
  legR.position.x = 0.48
  const torso = new T.Mesh(new T.BoxGeometry(1.75, 1.55, 1.05), obsMat)
  torso.position.y = 2.0
  torso.castShadow = true
  const chestCrack = new T.Mesh(new T.BoxGeometry(0.7, 0.65, 1.08), lavaMat)
  chestCrack.position.y = 2.05
  const pauldronL = new T.Mesh(new T.BoxGeometry(0.72, 0.58, 0.88), ironMat)
  pauldronL.position.set(-1.12, 2.58, 0)
  const pauldronR = pauldronL.clone()
  pauldronR.position.x = 1.12
  const head = new T.Mesh(new T.BoxGeometry(0.68, 0.66, 0.72), obsMat)
  head.position.set(0, 3.08, 0.1)
  const eyeL = new T.Mesh(new T.BoxGeometry(0.16, 0.08, 0.08), lavaMat)
  eyeL.position.set(-0.16, 3.12, 0.46)
  const eyeR = eyeL.clone()
  eyeR.position.x = 0.16
  const hornL = new T.Mesh(new T.ConeGeometry(0.12, 0.62, 5), ironMat)
  hornL.position.set(-0.34, 3.45, 0.15)
  hornL.rotation.z = 0.45
  const hornR = hornL.clone()
  hornR.position.x = 0.34
  hornR.rotation.z = -0.45

  const armL = new T.Mesh(new T.BoxGeometry(0.46, 1.35, 0.46), obsMat)
  armL.position.set(-1.18, 1.9, 0.1)
  const armR = new T.Group()
  armR.position.set(1.18, 2.48, 0.05)
  const rLimb = new T.Mesh(new T.BoxGeometry(0.48, 1.38, 0.48), obsMat)
  rLimb.position.y = -0.62
  const cleaver = new T.Mesh(new T.BoxGeometry(0.22, 2.35, 0.62), ironMat)
  cleaver.position.set(0.08, -1.55, 0.45)
  cleaver.rotation.x = 0.35
  const cleaverEdge = new T.Mesh(new T.BoxGeometry(0.24, 2.2, 0.12), lavaMat)
  cleaverEdge.position.set(0, 0, 0.32)
  cleaver.add(cleaverEdge)
  armR.add(rLimb, cleaver)

  root.add(legL, legR, torso, chestCrack, pauldronL, pauldronR, head, eyeL, eyeR, hornL, hornR, armL, armR)
  return { root, armR, legL, legR }
}

function buildObsidianDragon() {
  const root = new T.Group()
  root.name = 'ColossalObsidianDragon'

  const scaleMat = new T.MeshStandardMaterial({ color: 0x15111b, roughness: 0.36, metalness: 0.68 })
  const boneMat = new T.MeshStandardMaterial({ color: 0x2b2133, roughness: 0.48, metalness: 0.45 })
  const membraneMat = new T.MeshStandardMaterial({
    color: 0x8a1026,
    emissive: 0x4f0512,
    emissiveIntensity: 0.65,
    transparent: true,
    opacity: 0.68,
    side: T.DoubleSide,
    roughness: 0.45,
  })
  const coreMat = new T.MeshStandardMaterial({
    color: 0xffb347,
    emissive: 0xff5a00,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  })
  const eyeMat = new T.MeshBasicMaterial({ color: 0xff3b1f })

  // Muscular torso
  const body = new T.Mesh(new T.BoxGeometry(2.6, 2.2, 4.6), scaleMat)
  body.castShadow = true
  root.add(body)

  // Glowing molten chest core WEAK POINT (target for Crossbows [3])
  const coreMesh = new T.Mesh(new T.OctahedronGeometry(0.92, 1), coreMat)
  coreMesh.position.set(0, -0.25, 2.05)
  const coreRing = new T.Mesh(
    new T.TorusGeometry(1.18, 0.09, 8, 24),
    new T.MeshBasicMaterial({ color: 0xff7b29, transparent: true, opacity: 0.9 }),
  )
  coreRing.position.copy(coreMesh.position)
  root.add(coreMesh, coreRing)

  // Articulated neck + horned skull + jaw
  const neck = new T.Group()
  neck.position.set(0, 0.6, 2.15)
  const neckSeg = new T.Mesh(new T.BoxGeometry(1.15, 1.05, 2.6), scaleMat)
  neckSeg.position.set(0, 0.5, 1.1)
  neckSeg.rotation.x = -0.35
  const skull = new T.Mesh(new T.BoxGeometry(1.32, 0.96, 1.95), scaleMat)
  skull.position.set(0, 1.15, 2.55)
  const eyeL = new T.Mesh(new T.BoxGeometry(0.26, 0.14, 0.24), eyeMat)
  eyeL.position.set(-0.56, 1.28, 2.95)
  const eyeR = eyeL.clone()
  eyeR.position.x = 0.56
  const hornL = new T.Mesh(new T.ConeGeometry(0.2, 1.6, 5), boneMat)
  hornL.position.set(-0.58, 1.95, 1.85)
  hornL.rotation.set(-0.75, 0, 0.35)
  const hornR = hornL.clone()
  hornR.position.x = 0.58
  hornR.rotation.z = -0.35

  const jaw = new T.Group()
  jaw.position.set(0, 0.72, 2.15)
  const jawMesh = new T.Mesh(new T.BoxGeometry(1.02, 0.32, 1.55), boneMat)
  jawMesh.position.set(0, -0.1, 0.55)
  jaw.add(jawMesh)

  // Pooled Volumetric Fire Breath Cone attached to jaw (zero runtime GC!)
  const breathCone = new T.Group()
  breathCone.position.set(0, 0.05, 1.25)
  const outerFlame = new T.Mesh(
    new T.ConeGeometry(3.2, 18.0, 10, 1, true),
    new T.MeshBasicMaterial({
      color: 0xff3c00,
      transparent: true,
      opacity: 0.42,
      side: T.DoubleSide,
      depthWrite: false,
    }),
  )
  outerFlame.rotation.x = -Math.PI * 0.5
  outerFlame.position.z = 9.0
  const innerFlame = new T.Mesh(
    new T.ConeGeometry(1.5, 15.0, 8, 1, true),
    new T.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0.6,
      side: T.DoubleSide,
      depthWrite: false,
    }),
  )
  innerFlame.rotation.x = -Math.PI * 0.5
  innerFlame.position.z = 7.5
  breathCone.add(outerFlame, innerFlame)
  breathCone.visible = false
  jaw.add(breathCone)

  neck.add(neckSeg, skull, eyeL, eyeR, hornL, hornR, jaw)
  root.add(neck)

  // Exact 14m Wingspan (7m per wing!) — articulated flapping bat wings with translucent crimson membranes
  function makeWing(side) {
    const pivot = new T.Group()
    pivot.position.set(side * 1.15, 0.85, 0.5)
    const arm = new T.Mesh(new T.BoxGeometry(3.0, 0.36, 0.4), boneMat)
    arm.position.set(side * 1.5, 0, 0)
    const outer = new T.Group()
    outer.position.set(side * 2.95, 0, 0)
    const spar = new T.Mesh(new T.BoxGeometry(3.9, 0.24, 0.28), boneMat)
    spar.position.set(side * 1.95, 0, -0.35)
    spar.rotation.y = side * -0.18
    const memInner = new T.Mesh(new T.PlaneGeometry(3.1, 3.8), membraneMat)
    memInner.rotation.x = Math.PI * 0.5
    memInner.position.set(side * 1.5, -0.05, -1.9)
    const memOuter = new T.Mesh(new T.PlaneGeometry(4.0, 3.2), membraneMat)
    memOuter.rotation.x = Math.PI * 0.5
    memOuter.rotation.z = side * -0.2
    memOuter.position.set(side * 1.95, -0.05, -1.95)
    outer.add(spar, memOuter)
    pivot.add(arm, memInner, outer)
    return { pivot, outer }
  }
  const wingL = makeWing(-1)
  const wingR = makeWing(1)
  root.add(wingL.pivot, wingR.pivot)

  // Sweeping articulated tail (4 segments)
  const tailSegs = []
  let prev = root
  for (let i = 0; i < 4; i++) {
    const seg = new T.Group()
    seg.position.set(0, i === 0 ? -0.15 : 0, i === 0 ? -2.2 : -1.95)
    const w = Math.max(0.32, 1.25 - i * 0.25)
    const mesh = new T.Mesh(new T.BoxGeometry(w, w * 0.85, 2.05), scaleMat)
    mesh.position.z = -1.0
    const spine = new T.Mesh(new T.ConeGeometry(0.16, 0.58, 4), boneMat)
    spine.position.set(0, w * 0.65, -0.95)
    seg.add(mesh, spine)
    prev.add(seg)
    tailSegs.push(seg)
    prev = seg
  }
  const tailTip = new T.Mesh(new T.ConeGeometry(0.42, 1.35, 4), boneMat)
  tailTip.rotation.x = -Math.PI * 0.5
  tailTip.position.z = -2.25
  prev.add(tailTip)

  return { root, body, coreMesh, coreRing, neck, jaw, breathCone, wingL, wingR, tailSegs, coreMat }
}

export class ArmyBuilderAndDragonWar {
  army = []
  returningUnits = []
  brutes = []
  dragon = null
  command = 'FOLLOW'
  wins = 0
  warActive = false
  phase = 'idle' // 'idle' | 'wave1' | 'dragon' | 'victory' | 'defeat'
  brutesKilled = 0
  dragonSpawned = false
  dragonIntroTimer = 0
  retreatedCount = 0
  pendingRecruit = null
  lastBanner = ''
  _lastSetHint = ''
  _restored = false
  _v1 = new T.Vector3()
  _v2 = new T.Vector3()
  _v3 = new T.Vector3()

  constructor(scene, game = null, { envMap = null } = {}) {
    this.scene = scene || new T.Group()
    this.game = game
    this.envMap = envMap

    const ax = IMPORTED_ASHFALL?.x ?? -435
    const az = IMPORTED_ASHFALL?.z ?? -135
    const ar = IMPORTED_ASHFALL?.radius ?? 92
    this.center = { x: ax, z: az, radius: ar }

    const py = safeGroundY(ax, az - 56, 2.0)
    const hy = safeGroundY(ax, az - 47, 2.0)
    this.portalPos = new T.Vector3(ax, py, az - 56)
    this.hornPos = new T.Vector3(ax, hy, az - 47)

    this.portalRoot = new T.Group()
    this.portalRoot.name = 'AshfallDungeonPortalRoot'
    this.armyRoot = new T.Group()
    this.armyRoot.name = 'FrontierArmyRoot'
    this.enemyRoot = new T.Group()
    this.enemyRoot.name = 'DragonWarEnemyRoot'
    this.vfxRoot = new T.Group()
    this.vfxRoot.name = 'DragonWarVFXRoot'
    this.scene?.add?.(this.portalRoot, this.armyRoot, this.enemyRoot, this.vfxRoot)

    this._buildDungeonPortal()
    this._initPools()
    this._loadSave(game)
  }

  _buildDungeonPortal() {
    const obsMat = new T.MeshStandardMaterial({ color: 0x18131f, roughness: 0.52, metalness: 0.58 })
    const stoneMat = new T.MeshStandardMaterial({ color: 0x3b3344, roughness: 0.78, metalness: 0.18 })
    const runeMat = new T.MeshStandardMaterial({
      color: 0xa832ff,
      emissive: 0x9b1fff,
      emissiveIntensity: 1.6,
      roughness: 0.25,
    })
    const goldMat = new T.MeshStandardMaterial({
      color: 0xe6b84c,
      emissive: 0x704800,
      emissiveIntensity: 0.35,
      metalness: 0.88,
      roughness: 0.22,
    })

    const g = new T.Group()
    g.position.copy(this.portalPos)

    // Twin carved obsidian pillars
    for (const side of [-1, 1]) {
      const px = side * 5.6
      const base = new T.Mesh(new T.BoxGeometry(3.0, 1.4, 3.0), obsMat)
      base.position.set(px, 0.7, 0)
      const col = new T.Mesh(new T.BoxGeometry(2.1, 9.2, 2.2), obsMat)
      col.position.set(px, 5.8, 0)
      col.castShadow = true
      const cap = new T.Mesh(new T.ConeGeometry(1.7, 2.4, 4), obsMat)
      cap.position.set(px, 11.4, 0)
      cap.rotation.y = Math.PI * 0.25
      const rune = new T.Mesh(new T.BoxGeometry(0.28, 7.4, 2.26), runeMat)
      rune.position.set(px - side * 0.5, 5.6, 0)
      const flankRock = new T.Mesh(new T.DodecahedronGeometry(3.4, 0), stoneMat)
      flankRock.position.set(px + side * 3.8, 1.9, -1.2)
      flankRock.scale.set(1.2, 1.6, 1.0)
      g.add(base, col, cap, rune, flankRock)
    }

    // Arched obsidian lintel & crown
    const arch = new T.Mesh(new T.BoxGeometry(14.2, 2.2, 2.8), obsMat)
    arch.position.set(0, 10.6, 0)
    const keystone = new T.Mesh(new T.OctahedronGeometry(1.2, 0), runeMat)
    keystone.position.set(0, 12.1, 0.8)
    g.add(arch, keystone)

    // Pulsing purple-crimson rift plane (zero PointLights!)
    this.riftMesh = new T.Mesh(
      new T.PlaneGeometry(8.8, 9.6),
      new T.MeshBasicMaterial({
        color: 0x7c1f6e,
        transparent: true,
        opacity: 0.72,
        side: T.DoubleSide,
      }),
    )
    this.riftMesh.position.set(0, 4.9, 0)
    this.riftRing = new T.Mesh(
      new T.TorusGeometry(3.8, 0.16, 8, 28),
      new T.MeshBasicMaterial({ color: 0xff3b5c, transparent: true, opacity: 0.85 }),
    )
    this.riftRing.position.set(0, 4.9, 0.15)
    g.add(this.riftMesh, this.riftRing)

    // Emissive side braziers
    for (const side of [-1, 1]) {
      const stand = new T.Mesh(new T.CylinderGeometry(0.45, 0.65, 1.5, 6), stoneMat)
      stand.position.set(side * 4.2, 0.75, 4.4)
      const ember = new T.Mesh(
        new T.ConeGeometry(0.38, 0.85, 6),
        new T.MeshBasicMaterial({ color: 0xff5a1f }),
      )
      ember.position.set(side * 4.2, 1.85, 4.4)
      g.add(stand, ember)
    }

    // Ancient War Horn Pedestal
    const ped = new T.Group()
    ped.position.set(0, this.hornPos.y - this.portalPos.y, this.hornPos.z - this.portalPos.z)
    const plinth = new T.Mesh(new T.CylinderGeometry(0.75, 1.0, 1.25, 8), stoneMat)
    plinth.position.y = 0.62
    const horn = new T.Mesh(new T.TorusGeometry(0.42, 0.12, 8, 16, Math.PI * 1.15), goldMat)
    horn.position.set(0, 1.55, 0)
    horn.rotation.z = -0.35
    this.hornRing = new T.Mesh(
      new T.RingGeometry(1.4, 1.75, 28),
      new T.MeshBasicMaterial({ color: 0xffc857, transparent: true, opacity: 0.78, side: T.DoubleSide }),
    )
    this.hornRing.rotation.x = -Math.PI * 0.5
    this.hornRing.position.y = 0.08
    ped.add(plinth, horn, this.hornRing)
    g.add(ped)

    this.portalRoot.add(g)
  }

  _initPools() {
    // Pooled Fireballs (MAX_FIREBALLS = 24)
    const fbGeo = new T.SphereGeometry(0.65, 8, 8)
    const fbHaloGeo = new T.SphereGeometry(1.05, 6, 6)
    const fbMat = new T.MeshBasicMaterial({ color: 0xff9a2e })
    const fbHaloMat = new T.MeshBasicMaterial({ color: 0xff2a00, transparent: true, opacity: 0.45 })
    this.fireballs = []
    for (let i = 0; i < MAX_FIREBALLS; i++) {
      const group = new T.Group()
      group.add(new T.Mesh(fbGeo, fbMat), new T.Mesh(fbHaloGeo, fbHaloMat))
      group.visible = false
      this.vfxRoot.add(group)
      this.fireballs.push({
        active: false,
        mesh: group,
        x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0,
        life: 0,
        dmg: 22,
        radius: 2.2,
      })
    }

    // Pooled Crossbow Bolts (MAX_BOLTS = 24)
    const boltGeo = new T.BoxGeometry(0.08, 0.08, 1.05)
    const boltMat = new T.MeshBasicMaterial({ color: 0x93f5ff })
    this.bolts = []
    for (let i = 0; i < MAX_BOLTS; i++) {
      const mesh = new T.Mesh(boltGeo, boltMat)
      mesh.visible = false
      this.vfxRoot.add(mesh)
      this.bolts.push({
        active: false,
        mesh,
        x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0,
        life: 0,
        dmg: 22,
        target: null,
        isDragonCore: false,
      })
    }

    // Pooled Shockwave / Slash Rings (MAX_SPARKS = 24)
    const sparkGeo = new T.RingGeometry(0.55, 0.85, 18)
    this.sparks = []
    for (let i = 0; i < MAX_SPARKS; i++) {
      const mat = new T.MeshBasicMaterial({
        color: 0xffd166,
        transparent: true,
        opacity: 0.85,
        side: T.DoubleSide,
      })
      const mesh = new T.Mesh(sparkGeo, mat)
      mesh.rotation.x = -Math.PI * 0.5
      mesh.visible = false
      this.vfxRoot.add(mesh)
      this.sparks.push({ active: false, mesh, mat, life: 0, maxLife: 0.5, scaleRate: 6.0 })
    }
  }

  _spawnSpark(x, y, z, color = 0xffd166, maxLife = 0.45, scaleRate = 7.5) {
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i]
      if (s.active) continue
      s.active = true
      s.life = maxLife
      s.maxLife = maxLife
      s.scaleRate = scaleRate
      s.mat.color.setHex(color)
      s.mat.opacity = 0.9
      s.mesh.position.set(x, y + 0.14, z)
      s.mesh.scale.setScalar(0.6)
      s.mesh.visible = true
      return s
    }
    return null
  }

  _spawnFireball(x, y, z, vx, vy, vz, dmg = 26, radius = 2.5, life = 3.6) {
    for (let i = 0; i < this.fireballs.length; i++) {
      const f = this.fireballs[i]
      if (f.active) continue
      f.active = true
      f.x = x; f.y = y; f.z = z
      f.vx = vx; f.vy = vy; f.vz = vz
      f.dmg = dmg; f.radius = radius; f.life = life
      f.mesh.position.set(x, y, z)
      f.mesh.visible = true
      return f
    }
    return null
  }

  _spawnBolt(x, y, z, target, dmg, isDragonCore = false) {
    for (let i = 0; i < this.bolts.length; i++) {
      const b = this.bolts[i]
      if (b.active) continue
      const tx = isDragonCore ? (target.corePos?.x ?? target.x) : target.x
      const ty = isDragonCore ? (target.corePos?.y ?? target.y + 1.5) : (target.y + 1.6)
      const tz = isDragonCore ? (target.corePos?.z ?? target.z) : target.z
      const dx = tx - x, dy = ty - y, dz = tz - z
      const d = Math.hypot(dx, dy, dz) || 1
      const spd = 38.0
      b.active = true
      b.x = x; b.y = y; b.z = z
      b.vx = (dx / d) * spd; b.vy = (dy / d) * spd; b.vz = (dz / d) * spd
      b.dmg = dmg
      b.target = target
      b.isDragonCore = isDragonCore
      b.life = 1.4
      b.mesh.position.set(x, y, z)
      b.mesh.lookAt(tx, ty, tz)
      b.mesh.visible = true
      return b
    }
    return null
  }

  getRecruitCost(classId, game = this.game) {
    const spec = SOLDIER_CLASSES[classId] || SOLDIER_CLASSES.shield
    if (isHelpedVillagers(game)) return 0
    if (this.wins > 0) return spec.discountCost
    return spec.cost
  }

  _save() {
    const st = getStorage()
    if (!st) return
    try {
      const payload = {
        version: 1,
        wins: this.wins,
        command: this.command,
        roster: this.army.map((u) => ({
          id: u.id,
          name: u.name,
          title: u.title,
          classId: u.classId,
          rank: u.rank,
          hp: u.hp,
          maxHp: u.maxHp,
          homeX: u.homeX,
          homeZ: u.homeZ,
          garrison: u.garrison || '',
        })),
      }
      st.setItem(SAVE_KEY, JSON.stringify(payload))
    } catch {}
  }

  _loadSave(game = this.game) {
    const st = getStorage()
    if (!st) return
    try {
      const raw = st.getItem(SAVE_KEY)
      if (!raw) return
      const data = JSON.parse(raw)
      if (!data || typeof data !== 'object') return
      if (Number.isFinite(data.wins) && data.wins >= 0) this.wins = Math.floor(data.wins)
      if (VALID_COMMANDS.has(data.command)) this.command = data.command
      if (Array.isArray(data.roster) && data.roster.length > 0) {
        const px = game?.pos?.x ?? FIRSTIA_RESPAWN.x
        const pz = game?.pos?.z ?? FIRSTIA_RESPAWN.z
        for (let i = 0; i < Math.min(MAX_ARMY_SIZE, data.roster.length); i++) {
          const item = data.roster[i]
          const cid = SOLDIER_CLASSES[item?.classId] ? item.classId : 'shield'
          const rank = item?.rank === 'Veteran' ? 'Veteran' : 'Rookie'
          const offX = ((i % 4) - 1.5) * 2.2
          const offZ = -3.0 - Math.floor(i / 4) * 2.3
          this._createUnit({
            id: item?.id || `saved_${i}_${cid}`,
            name: item?.name || SOLDIER_NAMES[i % SOLDIER_NAMES.length],
            title: item?.title || 'Frontier Guard',
            classId: cid,
            rank,
            x: px + offX,
            z: pz + offZ,
            homeX: Number.isFinite(item?.homeX) ? item.homeX : FIRSTIA_RESPAWN.x + offX,
            homeZ: Number.isFinite(item?.homeZ) ? item.homeZ : FIRSTIA_RESPAWN.z + offZ,
            garrison: item?.garrison || '',
          })
        }
        this._restored = true
      }
    } catch {}
  }

  _createUnit({ id, name, title, classId, rank = 'Rookie', x, z, homeX = null, homeZ = null, garrison = '', sourceSoldier = null }) {
    const spec = SOLDIER_CLASSES[classId] || SOLDIER_CLASSES.shield
    const isVet = rank === 'Veteran'
    const maxHp = Math.round(spec.hp * (isVet ? 1.3 : 1.0))
    const y = safeGroundY(x, z, 2.0)
    const visuals = buildClassVisuals(classId, this.envMap, rank)
    visuals.root.position.set(x, y, z)
    this.armyRoot.add(visuals.root)
    const unit = {
      id,
      name,
      title,
      classId,
      rank,
      hp: maxHp,
      maxHp,
      dmg: spec.dmg,
      range: spec.range,
      speed: spec.speed,
      sprintSpeed: spec.sprintSpeed,
      attackCd: spec.attackCd,
      fireResist: spec.fireResist,
      dragonCoreBonus: spec.dragonCoreBonus,
      cd: Math.random() * 0.3,
      x,
      y,
      z,
      homeX: Number.isFinite(homeX) ? homeX : x,
      homeZ: Number.isFinite(homeZ) ? homeZ : z,
      garrison,
      sourceSoldier,
      yaw: 0,
      alive: true,
      retreating: false,
      fleeTarget: null,
      returning: false,
      returnTimer: 0,
      phase: Math.random() * Math.PI * 2,
      ...visuals,
    }
    this.army.push(unit)
    return unit
  }

  _promoteUnit(unit) {
    if (!unit || unit.rank === 'Veteran') return
    unit.rank = 'Veteran'
    const spec = SOLDIER_CLASSES[unit.classId] || SOLDIER_CLASSES.shield
    unit.maxHp = Math.round(spec.hp * 1.3)
    unit.hp = unit.maxHp
    if (unit.plumeMat) {
      unit.plumeMat.color.setHex(0xffd24d)
      unit.plumeMat.emissive.setHex(0xb47b00)
      unit.plumeMat.emissiveIntensity = 0.55
    }
    if (unit.vetBadge) unit.vetBadge.visible = true
    unit.rig?.setVeteran?.(true)
  }

  getNearbyRecruitable(pos) {
    if (!pos) return null
    const list = this.game?.armyPatrol?.soldiers
    if (!Array.isArray(list)) return null
    let best = null
    let bestSq = RECRUIT_RANGE * RECRUIT_RANGE
    for (let i = 0; i < list.length; i++) {
      const s = list[i]
      if (!s || s.recruited || s.alive === false || (typeof s.hp === 'number' && s.hp <= 0)) continue
      const sx = s.x ?? s.root?.position?.x ?? 0
      const sz = s.z ?? s.root?.position?.z ?? 0
      const dx = sx - pos.x
      const dz = sz - pos.z
      const dSq = dx * dx + dz * dz
      if (dSq <= bestSq) {
        bestSq = dSq
        best = s
      }
    }
    return best
  }

  isNearHorn(pos) {
    if (!pos) return false
    const dx = pos.x - this.hornPos.x
    const dz = pos.z - this.hornPos.z
    return dx * dx + dz * dz <= HORN_INTERACT_RANGE * HORN_INTERACT_RANGE
  }

  getPrompt(pos) {
    if (!pos) return ''
    if (!this.warActive && this.isNearHorn(pos)) return '[F] Blow War Horn at Ashfall Dungeon'
    if (this.getNearbyRecruitable(pos)) return '[F] Talk to Soldier'
    return ''
  }

  tryInteract(game = this.game) {
    const pos = game?.pos
    if (!pos) return null

    if (!this.warActive && this.isNearHorn(pos)) {
      const res = this.startDragonWar(game)
      return { handled: true, type: 'horn', result: res }
    }

    const soldier = this.getNearbyRecruitable(pos)
    if (soldier) {
      this.pendingRecruit = soldier
      const defaultClass = soldier.archetype === 'watchman' ? 'archer' : soldier.archetype === 'peacekeeper' ? 'cavalry' : 'shield'
      const idx = Math.abs(Number(soldier.id) || this.army.length) % SOLDIER_NAMES.length
      const info = {
        name: soldier.name || SOLDIER_NAMES[idx],
        title: `${soldier.garrison || 'Frontier'} Guard`,
        suggestedClass: defaultClass,
        free: isHelpedVillagers(game),
        gold: readGold(game),
        armyCount: this.army.length,
        maxArmy: MAX_ARMY_SIZE,
      }
      if (typeof game?.gameHUD?.openRecruitModal === 'function') {
        game.gameHUD.openRecruitModal(soldier, info)
      }
      return { handled: true, type: 'recruit', soldier, info }
    }

    return null
  }

  recruitSoldier(classId = 'shield', game = this.game, sourceSoldier = null) {
    const cid = SOLDIER_CLASSES[classId] ? classId : 'shield'
    if (this.army.length >= MAX_ARMY_SIZE) {
      game?.say?.(`Frontier Army is full (${MAX_ARMY_SIZE}/${MAX_ARMY_SIZE})!`, 3.5)
      return { ok: false, reason: 'full' }
    }
    if (sourceSoldier?.recruited) {
      return { ok: false, reason: 'already_recruited' }
    }

    const cost = this.getRecruitCost(cid, game)
    if (cost > 0) {
      if (readGold(game) < cost) {
        game?.say?.(`Need ${cost} Gold to recruit ${SOLDIER_CLASSES[cid].name}!`, 3.5)
        return { ok: false, reason: 'insufficient_gold', cost }
      }
      if (!spendGold(game, cost, `Recruit ${SOLDIER_CLASSES[cid].name}`)) {
        return { ok: false, reason: 'insufficient_gold', cost }
      }
    }

    const sx = sourceSoldier?.x ?? sourceSoldier?.root?.position?.x ?? (game?.pos?.x ?? 0) + 1.8
    const sz = sourceSoldier?.z ?? sourceSoldier?.root?.position?.z ?? (game?.pos?.z ?? 88) - 1.8

    if (sourceSoldier) {
      sourceSoldier.recruited = true
      if (sourceSoldier.root) sourceSoldier.root.visible = false
    }

    const idx = this.army.length
    const unitName = sourceSoldier?.name || SOLDIER_NAMES[idx % SOLDIER_NAMES.length]
    const unitTitle = sourceSoldier?.garrison ? `${sourceSoldier.garrison} Veteran` : 'Frontier Soldier'
    const unit = this._createUnit({
      id: `army_${Date.now()}_${idx}_${cid}`,
      name: unitName,
      title: unitTitle,
      classId: cid,
      rank: 'Rookie',
      x: sx,
      z: sz,
      homeX: sourceSoldier?.homeX ?? sx,
      homeZ: sourceSoldier?.homeZ ?? sz,
      garrison: sourceSoldier?.garrison || '',
      sourceSoldier,
    })

    this._spawnSpark(sx, unit.y, sz, 0xffd24d, 0.5, 5.5)
    this._save()
    this._syncHUD(game)
    const spec = SOLDIER_CLASSES[cid]
    const costText = cost === 0 ? 'FREE' : `${cost}g`
    game?.say?.(`${unit.name} joined as ${spec.name} (${costText})! Army: ${this.army.length}/${MAX_ARMY_SIZE}`, 4.0)
    playSynthTone([523.25, 659.25, 783.99], 0.35, 'triangle', 0.11, 900, 500)
    return { ok: true, soldier: unit, cost }
  }

  setCommand(cmd, game = this.game) {
    const normalized = String(cmd || '').toUpperCase()
    if (!VALID_COMMANDS.has(normalized)) return this.command
    this.command = normalized
    this._save()
    if (game?.pos) {
      const col = normalized === 'CHARGE' ? 0xff4d4d : normalized === 'SHIELD_WALL' ? 0x60a5fa : 0xffd166
      this._spawnSpark(game.pos.x, game.pos.y ?? safeGroundY(game.pos.x, game.pos.z), game.pos.z, col, 0.55, 11.0)
    }
    this._syncHUD(game)
    return this.command
  }

  _clearEnemies() {
    for (const b of this.brutes) {
      if (b?.combatTarget) this.game?.combatRegistry?.unregister?.(b.combatTarget)
    }
    if (this.dragon?.combatTarget) this.game?.combatRegistry?.unregister?.(this.dragon.combatTarget)
    this.brutes.length = 0
    this.dragon = null
    while (this.enemyRoot.children.length > 0) {
      const child = this.enemyRoot.children[0]
      disposeObject(child)
    }
    for (const f of this.fireballs) { f.active = false; f.mesh.visible = false }
    for (const b of this.bolts) { b.active = false; b.mesh.visible = false }
  }

  startDragonWar(game = this.game) {
    if (this.warActive) return { ok: false, reason: 'already_active' }
    const aliveSoldiers = this.army.filter((u) => u.alive)
    if (aliveSoldiers.length < MIN_WAR_ARMY) {
      const msg = `Recruit at least 4 soldiers first! (${aliveSoldiers.length}/${MIN_WAR_ARMY})`
      this.lastBanner = msg
      game?.say?.(msg, 4.5)
      return { ok: false, reason: 'need_soldiers', count: aliveSoldiers.length, required: MIN_WAR_ARMY }
    }

    this._clearEnemies()
    this.warActive = true
    this.phase = 'wave1'
    this.brutesKilled = 0
    this.dragonSpawned = false
    this.dragonIntroTimer = 0
    this.retreatedCount = 0

    // Stage squad in front of the Ashfall Dungeon Portal
    for (let i = 0; i < aliveSoldiers.length; i++) {
      const u = aliveSoldiers[i]
      u.retreating = false
      u.fleeTarget = null
      const col = (i % 5) - 2
      const row = Math.floor(i / 5)
      u.x = this.center.x + col * 3.0
      u.z = this.center.z - 22 + row * 3.2
      u.y = safeGroundY(u.x, u.z, 2.0)
      u.yaw = Math.PI
      u.root.position.set(u.x, u.y, u.z)
      u.root.rotation.y = u.yaw
      u.root.visible = true
    }

    // Spawn 4 massive 3.6m Abyssal Dungeon Brutes (520 HP = exact 1:4 ratio vs 130 HP soldier!)
    for (let i = 0; i < BRUTE_COUNT; i++) {
      const bx = this.center.x + (i - 1.5) * 6.5
      const bz = this.center.z - 50 - (i % 2) * 3.5
      const by = safeGroundY(bx, bz, 2.0)
      const rig = buildBruteMesh()
      rig.root.position.set(bx, by, bz)
      this.enemyRoot.add(rig.root)

      const brute = {
        id: `brute_${i}`,
        name: `Abyssal Brute ${i + 1}`,
        ...rig,
        x: bx, y: by, z: bz,
        hp: BRUTE_HP,
        maxHp: BRUTE_HP,
        dmg: BRUTE_DMG,
        speed: 3.4,
        cd: 1.0 + i * 0.25,
        attackCd: 1.55,
        alive: true,
        vx: 0, vz: 0,
      }
      brute.combatTarget = game?.combatRegistry?.register?.({
        kind: 'abyssal_brute',
        radius: 1.65,
        isAlive: () => brute.alive,
        getPos: () => brute.root.position,
        takeDamage: ({ amount, hitPoint, game: g }) => {
          this._damageBrute(brute, amount, hitPoint, g)
        },
      })
      this.brutes.push(brute)
    }

    playSynthTone([73.42, 110.0, 146.83], 2.9, 'sawtooth', 0.24, 240, 175)
    this._spawnSpark(this.hornPos.x, this.hornPos.y, this.hornPos.z, 0xffc857, 0.9, 18.0)
    if (game) {
      game.cameraShake = Math.max(game.cameraShake || 0, 0.55)
      game.shake?.(0.55)
      this.lastBanner = 'Wave 1: 4 Abyssal Dungeon Brutes!'
      game.say?.('Emul: "4 Abyssal Dungeon Brutes march from the portal! Hold fast — each Brute matches 4 soldiers!"', 5.5)
    }
    this._syncHUD(game)
    return { ok: true, phase: 'wave1', brutes: this.brutes.length }
  }

  _damageBrute(brute, dmg, hitPoint = null, game = this.game) {
    if (!brute?.alive) return false
    const amount = Math.max(1, Number(dmg) || 0)
    brute.hp -= amount
    game?.dmgPopup?.(hitPoint || brute.root.position, String(Math.round(amount)), 'hit')
    if (brute.hp <= 0) {
      brute.hp = 0
      brute.alive = false
      brute.root.visible = false
      if (brute.combatTarget) game?.combatRegistry?.unregister?.(brute.combatTarget)
      this.brutesKilled++
      this._spawnSpark(brute.x, brute.y, brute.z, 0xff2a3c, 0.65, 9.0)
      this._checkDragonTrigger(game)
      this._checkVictory(game)
    }
    return true
  }

  _checkDragonTrigger(game = this.game) {
    if (!this.warActive || this.dragonSpawned) return
    const aliveBrutes = this.brutes.filter((b) => b.alive).length
    if (aliveBrutes <= Math.floor(BRUTE_COUNT / 2)) {
      this._spawnDragonAndMoraleTwist(game)
    }
  }

  _spawnDragonAndMoraleTwist(game = this.game) {
    if (this.dragonSpawned) return
    this.dragonSpawned = true
    this.phase = 'dragon'
    this.dragonIntroTimer = 3.2

    const rig = buildObsidianDragon()
    const dx = this.center.x
    const dz = this.center.z - 52
    const dy = safeGroundY(dx, dz, 2.0) + 6.2
    rig.root.position.set(dx, dy, dz)
    this.enemyRoot.add(rig.root)

    const dragon = {
      name: 'OBSIDIAN ABYSSAL DRAGON',
      weakPoint: 'CHEST CORE',
      wingspan: DRAGON_WINGSPAN,
      ...rig,
      x: dx, y: dy, z: dz,
      hp: DRAGON_MAX_HP,
      maxHp: DRAGON_MAX_HP,
      alive: true,
      orbitAngle: 0,
      breathTimer: 0,
      breathCd: 5.0,
      fireballCd: 2.6,
      corePos: new T.Vector3(dx, dy - 0.25, dz + 2.05),
    }
    dragon.combatTarget = game?.combatRegistry?.register?.({
      kind: 'obsidian_dragon',
      radius: 4.0,
      isAlive: () => dragon.alive,
      getPos: () => dragon.root.position,
      takeDamage: ({ amount, hitPoint, isRanged, game: g }) => {
        this.damageDragon(amount, g, { isRanged: !!isRanged, hitPoint })
      },
    })
    this.dragon = dragon

    // Morale Twist: 2 lowest-rank Rookie soldiers panic & retreat toward south edge of maidan!
    const candidates = this.army
      .filter((u) => u.alive && !u.retreating)
      .sort((a, b) => (a.rank === 'Rookie' ? 0 : 1) - (b.rank === 'Rookie' ? 0 : 1))
    const toRetreat = candidates.slice(0, 2)
    this.retreatedCount = toRetreat.length
    for (let i = 0; i < toRetreat.length; i++) {
      const u = toRetreat[i]
      u.retreating = true
      u.fleeTarget = { x: this.center.x + (i === 0 ? -12 : 12), z: this.center.z + 72 }
    }

    playSynthTone([55.0, 82.41, 103.83, 164.81], 3.1, 'sawtooth', 0.28, 380, 95)
    this._spawnSpark(dx, safeGroundY(dx, dz, 2.0), dz, 0xff3b1f, 1.1, 24.0)
    const shout = 'Use Shield Wall [C] against his fire breath and shoot his glowing chest core with Crossbows [3] to bring him down!'
    this.lastBanner = shout
    if (game) {
      game.cameraShake = Math.max(game.cameraShake || 0, 1.35)
      game.shake?.(1.35)
      game.say?.(`Emul: "${shout}"`, 7.0)
    }
    this._syncHUD(game)
  }

  getDragonCorePos() {
    const d = this.dragon
    if (!d) return null
    if (d.coreMesh && typeof d.coreMesh.getWorldPosition === 'function' && d.root.parent) {
      d.root.updateMatrixWorld?.(true)
      d.coreMesh.getWorldPosition(d.corePos)
    } else {
      d.corePos.set(d.x, d.y - 0.25, d.z + 2.05)
    }
    return d.corePos
  }

  applyFireBreathDamage(target, baseDmg = DRAGON_FIRE_BREATH_DMG, isUnit = true) {
    let mult = 1.0
    if (isUnit && target?.fireResist) mult *= 1 - target.fireResist
    if (this.command === 'SHIELD_WALL') mult *= 0.5 // Shield Wall halves incoming dragon fire breath!
    const dealt = Math.max(1, Math.round(baseDmg * mult))
    if (target && typeof target.hp === 'number') {
      target.hp = Math.max(0, target.hp - dealt)
      if (isUnit && target.hp <= 0) {
        target.alive = false
        if (target.root) target.root.visible = false
      }
    }
    return dealt
  }

  damageDragon(dmg, game = this.game, { isRanged = false, isCrossbow = false, hitPoint = null, applyCritMult = true } = {}) {
    const d = this.dragon
    if (!d?.alive) return 0
    const coreHit = isRanged || isCrossbow
    const mult = coreHit && applyCritMult ? DRAGON_CORE_RANGED_CRIT_MULT : 1.0
    const dealt = Math.round(Math.max(1, dmg) * mult)
    d.hp = Math.max(0, d.hp - dealt)
    game?.dmgPopup?.(hitPoint || d.corePos, coreHit ? `${dealt} CORE!` : String(dealt), coreHit ? 'crit' : 'hit')
    if (d.hp <= 0) {
      d.alive = false
      d.root.visible = false
      if (d.combatTarget) game?.combatRegistry?.unregister?.(d.combatTarget)
      this._spawnSpark(d.x, safeGroundY(d.x, d.z, 2.0), d.z, 0xffd24d, 1.25, 26.0)
      this._checkVictory(game)
    }
    return dealt
  }

  damageNearby(pos, range = 3.2, dmg = 28, knockback = 8, game = this.game, opts = {}) {
    if (!this.warActive || !pos) return 0
    const isRanged = !!(opts?.isRanged || opts?.isCrossbow)
    let hits = 0

    for (let i = 0; i < this.brutes.length; i++) {
      const b = this.brutes[i]
      if (!b.alive) continue
      const dx = b.x - pos.x
      const dz = b.z - pos.z
      const dist = Math.hypot(dx, dz)
      if (dist <= range + 1.8) {
        if (knockback > 0 && dist > 0.01) {
          b.vx += (dx / dist) * knockback
          b.vz += (dz / dist) * knockback
        }
        this._damageBrute(b, dmg, b.root.position, game)
        hits++
      }
    }

    const d = this.dragon
    if (d?.alive) {
      const core = this.getDragonCorePos()
      const distBody = Math.hypot(d.x - pos.x, d.z - pos.z)
      const distCore = core ? Math.hypot(core.x - pos.x, core.y - (pos.y ?? 2), core.z - pos.z) : Infinity
      if (distBody <= range + 5.2 || distCore <= range + 3.2) {
        this.damageDragon(dmg, game, { isRanged, hitPoint: core || d.root.position })
        hits++
      }
    }

    return hits
  }

  _restoreSourceSoldier(unit, promoteVeteran = false) {
    let s = unit?.sourceSoldier || null
    if (!s && unit?.name && this.game) {
      const pools = [this.game.armyPatrol?.soldiers, this.game.crowd]
      for (const pool of pools) {
        if (!Array.isArray(pool)) continue
        const found = pool.find((g) => g?.recruited && g.name === unit.name)
        if (found) { s = found; break }
      }
    }
    if (s) {
      s.recruited = false
      if (s.root) s.root.visible = true
      if (promoteVeteran && typeof s.setVeteran === 'function') s.setVeteran(true)
    }
  }

  _finalizeReturningUnit(unit) {
    if (!unit) return
    this._restoreSourceSoldier(unit, unit.rank === 'Veteran')
    if (unit.root) disposeObject(unit.root)
  }

  _dismissArmyToHome(reason = 'victory', game = this.game) {
    const promoteVeteran = reason === 'victory'
    for (const u of this.army) {
      if (!u) continue
      if (u.alive) {
        u.retreating = false
        u.fleeTarget = null
        u.returning = true
        u.returnTimer = 14.0
        u.homeTarget = {
          x: Number.isFinite(u.homeX) ? u.homeX : FIRSTIA_RESPAWN.x,
          z: Number.isFinite(u.homeZ) ? u.homeZ : FIRSTIA_RESPAWN.z,
        }
        this.returningUnits.push(u)
      } else {
        // Fallen soldiers eventually regroup back at their garrison post after the battle ends
        this._restoreSourceSoldier(u, false)
        if (u.root) disposeObject(u.root)
      }
    }
    this.army.length = 0
    this.command = 'FOLLOW'
    this._save()
    this._syncHUD(game)
  }

  dismissArmy(game = this.game) {
    if (!this.army.length) return 0
    const count = this.army.length
    this._dismissArmyToHome('dismissed', game)
    game?.say?.(`${count} soldiers dismissed and marching back to their garrisons.`, 4.0)
    return count
  }

  _checkVictory(game = this.game) {
    if (!this.warActive || !this.dragonSpawned) return false
    if (this.dragon?.alive) return false
    if (this.brutes.some((b) => b.alive)) return false

    this.warActive = false
    this.phase = 'victory'
    this.wins++

    // Rewards: +1,000 Gold, +50 Vorpal Shards, dragonScale upgrade (+25 Max HP & +8 Blade DMG)
    earnGold(game, VICTORY_GOLD, 'Obsidian Dragon War Victory')
    if (game) {
      game.shards = (game.shards || 0) + VICTORY_SHARDS
      if (!game.upgrades || typeof game.upgrades !== 'object') game.upgrades = {}
      game.upgrades.dragonScale = true
      game.upgrades.dragonScaleBonus = { hp: 25, bladeDmg: 8 }
      if (typeof game.hp === 'number') {
        const cap = (typeof game.maxHp === 'number' ? game.maxHp : 120) + 25
        game.hp = Math.min(cap, game.hp + 25)
      }
    }

    // Promote all surviving soldiers to Veteran rank, then send them marching back to their home posts!
    let promoted = 0
    for (const u of this.army) {
      if (u.alive) {
        u.retreating = false
        u.fleeTarget = null
        this._promoteUnit(u)
        promoted++
      }
    }

    this._dismissArmyToHome('victory', game)
    const msg = `DRAGON SLAIN! +1,000 Gold, +50 Vorpal Shards, Dragon Scale (+25 HP / +8 DMG)! ${promoted} Veteran soldiers march back to their posts!`
    this.lastBanner = msg
    game?.say?.(msg, 7.5)
    game?.save?.()
    playSynthTone([523.25, 659.25, 783.99, 1046.5], 1.6, 'triangle', 0.16, 1200, 700)
    return true
  }

  _handleDefeat(game = this.game, reason = 'fallen') {
    if (!this.warActive) return false
    this.warActive = false
    this.phase = 'defeat'
    this.dragonIntroTimer = 0
    this._clearEnemies()

    // Teleport & heal Kestrel at Firstia Outpost (0, 88)
    const ry = safeGroundY(FIRSTIA_RESPAWN.x, FIRSTIA_RESPAWN.z, 0)
    if (game?.pos) {
      if (typeof game.pos.set === 'function') {
        game.pos.set(FIRSTIA_RESPAWN.x, ry, FIRSTIA_RESPAWN.z)
      } else {
        game.pos.x = FIRSTIA_RESPAWN.x
        game.pos.y = ry
        game.pos.z = FIRSTIA_RESPAWN.z
      }
    }
    if (game) {
      const fullHp = typeof game.maxHp === 'number' ? game.maxHp : 120
      game.hp = fullHp
    }

    // Release soldiers cleanly back to their home garrisons after defeat
    this._dismissArmyToHome('defeat', game)

    const msg = reason === 'army_wiped'
      ? 'Army wiped! Surviving guards return to their posts. Regroup at Firstia Outpost.'
      : 'You fell in battle! Your army returns to their posts. Regroup at Firstia Outpost.'
    this.lastBanner = msg
    game?.say?.(msg, 5.5)
    return true
  }

  getCinematicTarget() {
    if (this.dragonIntroTimer > 0 && this.dragon?.alive) {
      return {
        active: true,
        timer: this.dragonIntroTimer,
        target: this.dragon.root.position,
        position: this._v3.set(this.dragon.x + 16, this.dragon.y + 4.5, this.dragon.z + 22),
      }
    }
    return null
  }

  getActiveBoss() {
    if (!this.warActive || !this.dragon?.alive) return null
    return {
      name: this.dragon.name,
      hp: Math.round(this.dragon.hp),
      maxHp: this.dragon.maxHp,
      weakPoint: this.dragon.weakPoint,
      wingspan: this.dragon.wingspan,
    }
  }

  getSquadStats() {
    let shield = 0, archer = 0, cavalry = 0, veterans = 0, alive = 0, retreating = 0
    for (let i = 0; i < this.army.length; i++) {
      const u = this.army[i]
      if (u.alive) alive++
      if (u.retreating) retreating++
      if (u.rank === 'Veteran') veterans++
      if (u.classId === 'shield') shield++
      else if (u.classId === 'archer') archer++
      else if (u.classId === 'cavalry') cavalry++
    }
    return {
      total: this.army.length,
      alive,
      max: MAX_ARMY_SIZE,
      shield,
      archer,
      cavalry,
      veterans,
      retreating,
      command: this.command,
      wins: this.wins,
    }
  }

  getState() {
    return {
      phase: this.phase,
      warActive: this.warActive,
      command: this.command,
      wins: this.wins,
      brutesAlive: this.brutes.filter((b) => b.alive).length,
      brutesKilled: this.brutesKilled,
      dragonSpawned: this.dragonSpawned,
      dragonAlive: !!this.dragon?.alive,
      dragonHp: this.dragon ? Math.round(this.dragon.hp) : 0,
      dragonIntroTimer: this.dragonIntroTimer,
      retreatedCount: this.retreatedCount,
      lastBanner: this.lastBanner,
      squad: this.getSquadStats(),
    }
  }

  _syncHUD(game = this.game) {
    game?.gameHUD?.update?.(this.getSquadStats(), this.getActiveBoss())
  }

  _findNearestEnemy(x, z, includeDragon = true) {
    let best = null
    let bestSq = Infinity
    for (let i = 0; i < this.brutes.length; i++) {
      const b = this.brutes[i]
      if (!b.alive) continue
      const dx = b.x - x, dz = b.z - z
      const dSq = dx * dx + dz * dz
      if (dSq < bestSq) {
        bestSq = dSq
        best = b
      }
    }
    if (includeDragon && this.dragon?.alive) {
      const dx = this.dragon.x - x, dz = this.dragon.z - z
      const dSq = dx * dx + dz * dz
      if (!best || dSq < bestSq) best = this.dragon
    }
    return best
  }

  update(dt, time = 0, game = this.game) {
    if (!Number.isFinite(dt) || dt <= 0) return
    const step = Math.min(dt, 0.08)
    const pPos = game?.pos
    if (game) this.game = game

    // Animate Dungeon Portal Landmark & cull when far/indoors
    if (pPos) {
      const dxP = pPos.x - this.center.x
      const dzP = pPos.z - this.center.z
      const indoors = !!(game?.inInterior || game?.isIndoors)
      this.portalRoot.visible = !indoors && (dxP * dxP + dzP * dzP <= 240 * 240)
    }
    if (this.portalRoot.visible) {
      if (this.riftRing) this.riftRing.rotation.z = time * 1.15
      if (this.riftMesh) this.riftMesh.material.opacity = 0.62 + Math.sin(time * 3.1) * 0.14
      if (this.hornRing) {
        const s = 1 + Math.sin(time * 3.8) * 0.08
        this.hornRing.scale.set(s, s, 1)
      }
    }

    // Hint management (never overwrites unrelated prompts)
    if (game && pPos) {
      const myPrompt = this.getPrompt(pPos)
      if (myPrompt) {
        game.hint = myPrompt
        this._lastSetHint = myPrompt
      } else if (this._lastSetHint && game.hint === this._lastSetHint) {
        game.hint = ''
        this._lastSetHint = ''
      }
    }

    if (this.dragonIntroTimer > 0) {
      this.dragonIntroTimer = Math.max(0, this.dragonIntroTimer - step)
    }

    // Update pooled VFX rings/sparks
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i]
      if (!s.active) continue
      s.life -= step
      if (s.life <= 0) {
        s.active = false
        s.mesh.visible = false
        continue
      }
      const p = 1 - s.life / s.maxLife
      s.mesh.scale.setScalar(0.6 + p * s.scaleRate)
      s.mat.opacity = 0.85 * (1 - p)
    }

    // Update recruited army AI & formation
    const playerMounted = !!(game?.ride || game?.a?.mount)
    const pYaw = game?.yaw ?? 0
    const sinY = Math.sin(pYaw), cosY = Math.cos(pYaw)

    for (let i = 0; i < this.army.length; i++) {
      const u = this.army[i]
      if (!u.alive) continue
      u.cd = Math.max(0, u.cd - step)

      let gx = u.x, gz = u.z
      let moving = false
      let anim = 'idle'
      let target = null

      if (u.retreating && u.fleeTarget) {
        gx = u.fleeTarget.x
        gz = u.fleeTarget.z
        const dx = gx - u.x, dz = gz - u.z
        const d = Math.hypot(dx, dz)
        if (d > 2.2) {
          const spd = u.sprintSpeed * 0.9
          u.x += (dx / d) * spd * step
          u.z += (dz / d) * spd * step
          u.yaw = Math.atan2(dx, dz)
          moving = true
          anim = 'run'
        } else {
          anim = 'alert'
        }
      } else if (this.warActive && this.command === 'CHARGE') {
        target = this._findNearestEnemy(u.x, u.z, true)
        if (target) {
          const tx = target.x, tz = target.z
          const dx = tx - u.x, dz = tz - u.z
          const d = Math.hypot(dx, dz) || 1
          const engageDist = u.classId === 'archer' ? Math.min(26, u.range - 2) : u.range
          if (d > engageDist) {
            const spd = u.classId === 'cavalry' ? u.speed : u.sprintSpeed
            u.x += (dx / d) * spd * step
            u.z += (dz / d) * spd * step
            moving = true
            anim = 'run'
          } else {
            anim = u.cd > u.attackCd * 0.55 ? 'attack' : 'guard'
          }
          u.yaw = Math.atan2(dx, dz)
        }
      } else if (this.warActive && this.command === 'SHIELD_WALL' && pPos) {
        const threat = this._findNearestEnemy(pPos.x, pPos.z, true)
        const dirX = threat ? threat.x - pPos.x : -sinY
        const dirZ = threat ? threat.z - pPos.z : -cosY
        const dl = Math.hypot(dirX, dirZ) || 1
        const fx = dirX / dl, fz = dirZ / dl
        const rx = -fz, rz = fx
        const rankRow = u.classId === 'archer' ? -1.8 : 2.8
        const spread = ((i % 6) - 2.5) * 1.9
        gx = pPos.x + fx * rankRow + rx * spread
        gz = pPos.z + fz * rankRow + rz * spread
        const dx = gx - u.x, dz = gz - u.z
        const d = Math.hypot(dx, dz)
        if (d > 0.7) {
          const spd = Math.min(u.speed * 1.35, d * 4.5)
          u.x += (dx / d) * spd * step
          u.z += (dz / d) * spd * step
          moving = true
          anim = 'march'
        } else {
          anim = 'guard'
        }
        u.yaw = Math.atan2(fx, fz)
        target = threat
      } else if (pPos) {
        // FOLLOW wide V-formation flanking Kestrel (keeps center camera sightline clear)
        const row = Math.floor(i / 2) + 1
        const side = i % 2 === 0 ? -1 : 1
        const backX = sinY * (row * 2.6 + 2.8)
        const backZ = cosY * (row * 2.6 + 2.8)
        const latX = cosY * side * (2.4 + row * 0.9)
        const latZ = -sinY * side * (2.4 + row * 0.9)
        gx = pPos.x + backX + latX
        gz = pPos.z + backZ + latZ
        const dx = gx - u.x, dz = gz - u.z
        const d = Math.hypot(dx, dz)
        if (d > 1.2) {
          const spd = playerMounted ? Math.max(u.sprintSpeed, 13.5) : d > 9 ? u.sprintSpeed : u.speed
          u.x += (dx / d) * spd * step
          u.z += (dz / d) * spd * step
          moving = true
          anim = spd > 6.5 ? 'run' : 'walk'
          u.yaw += wrapAngleDiff(Math.atan2(dx, dz), u.yaw) * Math.min(1, step * 8)
        }
        if (this.warActive) target = this._findNearestEnemy(u.x, u.z, true)
      }

      // Combat strike / ranged bolt fire
      if (!u.retreating && target && u.cd <= 0) {
        const d = Math.hypot(target.x - u.x, target.z - u.z)
        if (u.classId === 'archer' && d <= u.range) {
          const isDragon = target === this.dragon
          const dmg = isDragon ? u.dmg * u.dragonCoreBonus : u.dmg
          this._spawnBolt(u.x, u.y + 1.65, u.z, target, dmg, isDragon)
          u.cd = u.attackCd
          anim = 'attack'
        } else if (u.classId !== 'archer' && d <= u.range + 1.5) {
          if (target === this.dragon) {
            this.damageDragon(u.dmg, game, { isRanged: false })
          } else {
            this._damageBrute(target, u.dmg, target.root.position, game)
          }
          u.cd = u.attackCd
          anim = 'attack'
        }
      }

      u.y = safeGroundY(u.x, u.z, u.y)
      u.root.position.set(u.x, u.y, u.z)
      u.root.rotation.y = u.yaw
      if (this.command === 'SHIELD_WALL' && !moving && anim === 'idle') anim = 'shield_wall'
      u.rig?.setAnim?.(anim, time + u.phase)
      if (u.horseLegs) {
        const swing = moving ? Math.sin(time * 13 + u.phase) * 0.55 : 0
        u.horseLegs[0].rotation.x = swing
        u.horseLegs[1].rotation.x = -swing
        u.horseLegs[2].rotation.x = -swing
        u.horseLegs[3].rotation.x = swing
      }
    }

    // Update post-battle returning soldiers marching back to their home village/castle posts
    if (this.returningUnits.length > 0) {
      for (let i = this.returningUnits.length - 1; i >= 0; i--) {
        const u = this.returningUnits[i]
        u.returnTimer -= step
        const tx = u.homeTarget?.x ?? u.homeX ?? FIRSTIA_RESPAWN.x
        const tz = u.homeTarget?.z ?? u.homeZ ?? FIRSTIA_RESPAWN.z
        const dx = tx - u.x
        const dz = tz - u.z
        const dist = Math.hypot(dx, dz)
        const distPlayer = pPos ? Math.hypot(pPos.x - u.x, pPos.z - u.z) : 0
        if (dist <= 5.0 || u.returnTimer <= 0 || distPlayer > 110) {
          this._finalizeReturningUnit(u)
          this.returningUnits.splice(i, 1)
          continue
        }
        const spd = u.classId === 'cavalry' ? Math.max(u.speed, 8.5) : u.speed * 1.15
        u.x += (dx / dist) * spd * step
        u.z += (dz / dist) * spd * step
        u.y = safeGroundY(u.x, u.z, u.y)
        u.yaw = Math.atan2(dx, dz)
        u.root.position.set(u.x, u.y, u.z)
        u.root.rotation.y = u.yaw
        u.rig?.setAnim?.('march', time + u.phase)
        if (u.horseLegs) {
          const swing = Math.sin(time * 12 + u.phase) * 0.5
          u.horseLegs[0].rotation.x = swing
          u.horseLegs[1].rotation.x = -swing
          u.horseLegs[2].rotation.x = -swing
          u.horseLegs[3].rotation.x = swing
        }
      }
    }

    if (!this.warActive) return

    // Update Wave 1 Abyssal Brutes
    for (let i = 0; i < this.brutes.length; i++) {
      const b = this.brutes[i]
      if (!b.alive) continue
      b.cd = Math.max(0, b.cd - step)
      b.x += b.vx * step
      b.z += b.vz * step
      b.vx *= Math.exp(-step * 8)
      b.vz *= Math.exp(-step * 8)

      // Target nearest non-retreating soldier or Kestrel
      let tx = pPos?.x ?? this.center.x
      let tz = pPos?.z ?? this.center.z
      let tUnit = null
      let bestSq = pPos ? ((tx - b.x) ** 2 + (tz - b.z) ** 2) : Infinity
      for (let j = 0; j < this.army.length; j++) {
        const u = this.army[j]
        if (!u.alive || u.retreating) continue
        const dSq = (u.x - b.x) ** 2 + (u.z - b.z) ** 2
        if (dSq < bestSq) {
          bestSq = dSq
          tx = u.x; tz = u.z
          tUnit = u
        }
      }
      const dx = tx - b.x, dz = tz - b.z
      const d = Math.hypot(dx, dz) || 1
      if (d > 3.0) {
        b.x += (dx / d) * b.speed * step
        b.z += (dz / d) * b.speed * step
      } else if (b.cd <= 0) {
        b.cd = b.attackCd
        if (tUnit) {
          const mult = this.command === 'SHIELD_WALL' ? 0.72 : 1.0
          tUnit.hp = Math.max(0, tUnit.hp - Math.round(b.dmg * mult))
          if (tUnit.hp <= 0) {
            tUnit.alive = false
            tUnit.root.visible = false
          }
        } else if (game && game.a?.dodge <= 0 && !game.settings?.godMode) {
          game.hp = Math.max(0, (game.hp || 0) - 18)
          game.dmgPopup?.(pPos, '-18', 'hurt')
        }
        this._spawnSpark(b.x, b.y, b.z, 0xff2a3c, 0.35, 5.0)
      }
      b.y = safeGroundY(b.x, b.z, b.y)
      b.root.position.set(b.x, b.y, b.z)
      b.root.rotation.y = Math.atan2(dx, dz)
      b.armR.rotation.x = b.cd > b.attackCd * 0.65 ? -1.45 : Math.sin(time * 3.5 + i) * 0.12
      const legS = d > 3.0 ? Math.sin(time * 5.2 + i) * 0.42 : 0
      b.legL.rotation.x = legS
      b.legR.rotation.x = -legS
    }

    // Update Colossal Obsidian Dragon AI
    const d = this.dragon
    if (d?.alive) {
      d.orbitAngle += step * 0.36
      const targetX = this.center.x + Math.sin(d.orbitAngle) * 18
      const targetZ = this.center.z - 32 + Math.cos(d.orbitAngle * 1.3) * 12
      const baseY = safeGroundY(targetX, targetZ, 2.0) + 5.6 + Math.sin(time * 1.8) * 1.1
      d.x += (targetX - d.x) * Math.min(1, step * 1.4)
      d.y += (baseY - d.y) * Math.min(1, step * 1.8)
      d.z += (targetZ - d.z) * Math.min(1, step * 1.4)
      d.root.position.set(d.x, d.y, d.z)

      const lookX = pPos?.x ?? this.center.x
      const lookZ = pPos?.z ?? (this.center.z - 10)
      d.root.rotation.y = Math.atan2(lookX - d.x, lookZ - d.z)

      // Articulated flapping 14m wings & sweeping tail
      const flap = Math.sin(time * 4.4)
      d.wingL.pivot.rotation.z = 0.25 + flap * 0.55
      d.wingR.pivot.rotation.z = -0.25 - flap * 0.55
      d.wingL.outer.rotation.z = flap * 0.38
      d.wingR.outer.rotation.z = -flap * 0.38
      for (let t = 0; t < d.tailSegs.length; t++) {
        d.tailSegs[t].rotation.y = Math.sin(time * 3.0 - t * 0.65) * 0.22
      }
      if (d.coreRing) d.coreRing.rotation.z = time * 2.2
      if (d.coreMat) d.coreMat.emissiveIntensity = 1.9 + Math.sin(time * 6.0) * 0.5
      this.getDragonCorePos()

      // Pooled fireballs
      d.fireballCd -= step
      if (d.fireballCd <= 0) {
        d.fireballCd = 2.8
        const tx = lookX, ty = (pPos?.y ?? 2.0) + 1.0, tz = lookZ
        const dx = tx - d.x, dy = ty - d.y, dz = tz - d.z
        const len = Math.hypot(dx, dy, dz) || 1
        this._spawnFireball(d.x, d.y + 0.4, d.z, (dx / len) * 18, (dy / len) * 18, (dz / len) * 18, 28, 3.0)
      }

      // Sweeping fire breath cone
      d.breathCd -= step
      if (d.breathCd <= 0 && d.breathTimer <= 0) {
        d.breathTimer = 1.9
        d.breathCd = 6.5
        d.breathCone.visible = true
        d.jaw.rotation.x = 0.38
        playSynthTone([110, 146.8, 185], 1.5, 'sawtooth', 0.16, 480, 190)
      }
      if (d.breathTimer > 0) {
        d.breathTimer -= step
        if (d.breathTimer <= 0) {
          d.breathCone.visible = false
          d.jaw.rotation.x = 0
          // Apply single clean burst damage across squad inside breath cone
          for (let j = 0; j < this.army.length; j++) {
            const u = this.army[j]
            if (!u.alive || u.retreating) continue
            const dist = Math.hypot(u.x - d.x, u.z - d.z)
            if (dist < 26) this.applyFireBreathDamage(u, DRAGON_FIRE_BREATH_DMG, true)
          }
          if (game && pPos && game.a?.dodge <= 0 && !game.settings?.godMode) {
            if (Math.hypot(pPos.x - d.x, pPos.z - d.z) < 24) {
              const dealt = this.applyFireBreathDamage(game, 26, false)
              game.dmgPopup?.(pPos, `-${dealt}`, 'hurt')
            }
          }
        }
      }
    }

    // Update pooled Fireballs
    for (let i = 0; i < this.fireballs.length; i++) {
      const f = this.fireballs[i]
      if (!f.active) continue
      f.life -= step
      f.x += f.vx * step
      f.y += f.vy * step
      f.z += f.vz * step
      f.mesh.position.set(f.x, f.y, f.z)
      const gy = safeGroundY(f.x, f.z, 2.0)
      if (f.life <= 0 || f.y <= gy + 0.3) {
        this._spawnSpark(f.x, gy, f.z, 0xff5a1f, 0.45, 7.5)
        for (let j = 0; j < this.army.length; j++) {
          const u = this.army[j]
          if (!u.alive || u.retreating) continue
          if (Math.hypot(u.x - f.x, u.z - f.z) <= f.radius + 1.2) {
            this.applyFireBreathDamage(u, f.dmg, true)
          }
        }
        if (game && pPos && game.a?.dodge <= 0 && !game.settings?.godMode) {
          if (Math.hypot(pPos.x - f.x, pPos.z - f.z) <= f.radius) {
            const dealt = this.applyFireBreathDamage(game, Math.round(f.dmg * 0.7), false)
            game.dmgPopup?.(pPos, `-${dealt}`, 'hurt')
          }
        }
        f.active = false
        f.mesh.visible = false
      }
    }

    // Update pooled Crossbow Bolts
    for (let i = 0; i < this.bolts.length; i++) {
      const b = this.bolts[i]
      if (!b.active) continue
      b.life -= step
      b.x += b.vx * step
      b.y += b.vy * step
      b.z += b.vz * step
      b.mesh.position.set(b.x, b.y, b.z)
      if (!b.target?.alive || b.life <= 0) {
        b.active = false
        b.mesh.visible = false
        continue
      }
      const tx = b.isDragonCore ? (b.target.corePos?.x ?? b.target.x) : b.target.x
      const ty = b.isDragonCore ? (b.target.corePos?.y ?? b.target.y + 1.5) : (b.target.y + 1.5)
      const tz = b.isDragonCore ? (b.target.corePos?.z ?? b.target.z) : b.target.z
      if (Math.hypot(b.x - tx, b.y - ty, b.z - tz) < (b.isDragonCore ? 3.4 : 2.1)) {
        if (b.isDragonCore) {
          this.damageDragon(b.dmg, game, { isRanged: true, isCrossbow: true, applyCritMult: false })
        } else {
          this._damageBrute(b.target, b.dmg, b.target.root.position, game)
        }
        b.active = false
        b.mesh.visible = false
      }
    }

    // Defeat checks
    const aliveArmy = this.army.filter((u) => u.alive).length
    if ((game && typeof game.hp === 'number' && game.hp <= 0) || aliveArmy === 0) {
      this._handleDefeat(game, aliveArmy === 0 ? 'army_wiped' : 'fallen')
      return
    }

    this._checkVictory(game)
    this._syncHUD(game)
  }

  dispose() {
    for (const u of this.returningUnits) this._finalizeReturningUnit(u)
    this.returningUnits.length = 0
    this._clearEnemies()
    disposeObject(this.portalRoot)
    disposeObject(this.armyRoot)
    disposeObject(this.enemyRoot)
    disposeObject(this.vfxRoot)
    this.army.length = 0
  }
}
