import {buildNightBeast} from '../entities/NightBeast.js'
import {disposeObject} from '../stability/dispose.mjs'
// src/story/CursedBattlefieldEvent.js
// Repeatable Large-Scale Battle Event: "The Blood-Seal of Ashfall Valley"
// - Ashfall Cursed Valley Maidan at (-435, -135, 92m flat plain) with glowing crimson fissures,
//   embedded ancient swords, jagged obsidian cliffs around the perimeter, and Cursed Blood-Seal Altar.
// - Allied Army (Foot Soldiers, Shield Knights, Mounted Cavalry / Ghudsawar) vs.
//   Cursed Monster Legion (Shadow Wolves, Obsidian Swordsmen, Crystal Brutes) +
//   Colossal Warlord Boss Malakor (4.2m).
// - Zero dynamic PointLights, zero external URLs, zero per-frame allocations.

import * as T from 'three'
import { floorAt } from '../world/terrain.js'

export const ASHFALL_VALLEY = Object.freeze({ x: -435, z: -135, radius: 92 })
const ASHFALL_ACTIVE_RADIUS = 175.0
const ASHFALL_ACTIVE_RADIUS_SQ = ASHFALL_ACTIVE_RADIUS * ASHFALL_ACTIVE_RADIUS
const SAVE_KEY = 'skylanceAshfallWins'

function playWarHorn() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(240, now)
    filter.frequency.exponentialRampToValueAtTime(520, now + 0.6)
    filter.frequency.exponentialRampToValueAtTime(190, now + 2.8)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.22, now + 0.35)
    gain.gain.setValueAtTime(0.2, now + 1.8)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 3.0)
    filter.connect(gain)
    gain.connect(ctx.destination)
    for (const freq of [73.4, 110.0, 146.8]) {
      const osc = ctx.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(freq, now)
      osc.frequency.linearRampToValueAtTime(freq * 0.96, now + 2.9)
      osc.connect(filter)
      osc.start(now)
      osc.stop(now + 3.0)
    }
    setTimeout(() => ctx.close().catch(() => {}), 3300)
  } catch {}
}

function makeHumanRig(bodyCol, trimCol, { shield = false, lance = false, scale = 1 } = {}) {
  const g = new T.Group()
  const matBody = new T.MeshStandardMaterial({ color: bodyCol, roughness: 0.42, metalness: 0.55 })
  const matTrim = new T.MeshStandardMaterial({ color: trimCol, roughness: 0.3, metalness: 0.78 })
  const matSkin = new T.MeshStandardMaterial({ color: 0xe2b997, roughness: 0.7 })

  const torso = new T.Mesh(new T.BoxGeometry(0.56, 0.74, 0.32), matBody)
  torso.position.y = 1.18
  torso.castShadow = true
  const head = new T.Mesh(new T.SphereGeometry(0.2, 8, 8), matSkin)
  head.position.y = 1.72
  const helm = new T.Mesh(new T.ConeGeometry(0.22, 0.28, 6), matTrim)
  helm.position.y = 1.88
  const legL = new T.Mesh(new T.BoxGeometry(0.18, 0.72, 0.2), matTrim)
  legL.position.set(-0.16, 0.36, 0)
  const legR = legL.clone()
  legR.position.x = 0.16
  const armR = new T.Group()
  armR.position.set(0.36, 1.44, 0)
  const armMesh = new T.Mesh(new T.BoxGeometry(0.16, 0.58, 0.16), matBody)
  armMesh.position.y = -0.26
  const blade = new T.Mesh(
    new T.BoxGeometry(0.06, lance ? 2.6 : 1.15, 0.1),
    new T.MeshStandardMaterial({
      color: lance ? 0xd9e8ff : 0xeef4ff,
      metalness: 0.9,
      roughness: 0.18,
    }),
  )
  blade.position.set(0, lance ? 0.55 : -0.82, lance ? 0.45 : 0.28)
  if (lance) blade.rotation.x = Math.PI * 0.48
  else blade.rotation.x = Math.PI * 0.3
  armR.add(armMesh, blade)

  if (shield) {
    const sh = new T.Mesh(new T.BoxGeometry(0.52, 0.72, 0.08), matTrim)
    sh.position.set(-0.38, 1.18, 0.22)
    g.add(sh)
  }
  g.add(torso, head, helm, legL, legR, armR)
  g.scale.setScalar(scale)
  return { group: g, armR, legL, legR }
}

function makeCavalryRig() {
  const g = new T.Group()
  const horseMat = new T.MeshStandardMaterial({ color: 0x3b2a22, roughness: 0.75 })
  const armorMat = new T.MeshStandardMaterial({ color: 0x62748c, metalness: 0.75, roughness: 0.32 })
  const body = new T.Mesh(new T.BoxGeometry(0.86, 0.78, 2.05), horseMat)
  body.position.y = 1.12
  body.castShadow = true
  const neck = new T.Mesh(new T.BoxGeometry(0.44, 0.85, 0.55), horseMat)
  neck.position.set(0, 1.62, 0.86)
  neck.rotation.x = -0.35
  const hHead = new T.Mesh(new T.BoxGeometry(0.36, 0.38, 0.72), armorMat)
  hHead.position.set(0, 1.98, 1.24)
  const legs = []
  for (const [lx, lz] of [
    [-0.28, 0.72],
    [0.28, 0.72],
    [-0.28, -0.72],
    [0.28, -0.72],
  ]) {
    const l = new T.Mesh(new T.BoxGeometry(0.18, 0.92, 0.18), horseMat)
    l.position.set(lx, 0.46, lz)
    g.add(l)
    legs.push(l)
  }
  const rider = makeHumanRig(0x284e88, 0xffd269, { lance: true, shield: true, scale: 0.96 })
  rider.group.position.set(0, 0.92, -0.1)
  g.add(body, neck, hHead, rider.group)
  return { group: g, legs, armR: rider.armR }
}

function makeMonsterRig(kind, detail) {
  if(kind==='swordsman'){
    const rig=makeHumanRig(0x675374,0xb91c1c,{shield:false,scale:1.06})
    const torso=rig.group.children[0]
    torso.geometry.dispose()
    torso.geometry=new T.DodecahedronGeometry(.36,1).scale(1,1.29,.7)
    detail?.(torso.material,true)
    for(const sign of [-1,1]){
      const spike=new T.Mesh(new T.ConeGeometry(.095,.39,6),torso.material)
      spike.position.set(sign*.18,1.98,0)
      spike.rotation.z=-sign*.55
      rig.group.add(spike)
    }
    return rig
  }
  const group=new T.Group(),model=new T.Group()
  model.rotation.y=Math.PI
  group.add(model)
  const beast=buildNightBeast(model,kind==='wolf',detail)
  return {group,beast}
}

function makeMalakorBoss(detail) {
  const g = new T.Group()
  const armor = new T.MeshPhysicalMaterial({
    color: 0x65506c,
    metalness: 0.88,
    roughness: 0.26,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
  })
  const trim = new T.MeshStandardMaterial({
    color: 0xff3d2e,
    emissive: 0xd91f26,
    emissiveIntensity: 1.9,
    roughness: 0.25,
  })
  const torso = new T.Mesh(new T.DodecahedronGeometry(1,1).scale(1,1.15,.65), armor)
  detail?.(armor,true)
  torso.position.y = 2.45
  torso.castShadow = true
  const chest = new T.Mesh(new T.OctahedronGeometry(0.34, 0), trim)
  chest.position.set(0, 2.65, 0.56)
  const head = new T.Mesh(new T.DodecahedronGeometry(0.46, 0), armor)
  head.position.y = 3.78
  const hornL = new T.Mesh(new T.ConeGeometry(0.14, 0.72, 6), trim)
  hornL.position.set(-0.34, 4.18, 0)
  hornL.rotation.z = 0.35
  const hornR = hornL.clone()
  hornR.position.x = 0.34
  hornR.rotation.z = -0.35
  const legL = new T.Mesh(new T.CylinderGeometry(.36,.28,1.5,8), armor)
  legL.position.set(-0.46, 0.75, 0)
  const legR = legL.clone()
  legR.position.x = 0.46
  const armR = new T.Group()
  armR.position.set(1.12, 3.1, 0)
  const limb = new T.Mesh(new T.CylinderGeometry(.31,.23,1.65,8), armor)
  limb.position.y = -0.68
  const sword = new T.Mesh(new T.BoxGeometry(0.16, 3.8, 0.42), trim)
  sword.position.set(0, -1.65, 0.95)
  sword.rotation.x = Math.PI * 0.32
  const pauldron=new T.Mesh(new T.DodecahedronGeometry(.57),armor)
  armR.add(limb,pauldron)
  const armL=armR.clone()
  armL.position.x=-1.12
  g.add(armL)
  armR.add(sword)
  const ring = new T.Mesh(
    new T.RingGeometry(2.6, 3.1, 32),
    new T.MeshBasicMaterial({ color: 0xff2e44, side: T.DoubleSide, transparent: true, opacity: 0.48 }),
  )
  ring.rotation.x = -Math.PI * 0.5
  ring.position.y = 0.08
  g.add(torso, chest, head, hornL, hornR, legL, legR, armR, ring)
  return { group: g, armR, ring }
}

export class CursedBattlefieldEvent {
  active = false
  warActive = false
  wave = 0
  wins = 0
  allies = []
  enemies = []
  boss = null
  _warned = false
  _savedFog = null
  _savedBg = null
  _waveTimer = 0
  _promptText = ''

  constructor(scene, game = null) {
    this.scene = scene
    this.game = game
    this.center = new T.Vector3(ASHFALL_VALLEY.x, floorAt(ASHFALL_VALLEY.x, ASHFALL_VALLEY.z), ASHFALL_VALLEY.z)
    try {
      this.wins = Number(localStorage.getItem(SAVE_KEY) || 0)
    } catch {}
    this.root = new T.Group()
    this.root.position.copy(this.center)
    this.scene.add(this.root)
    this.unitRoot = new T.Group()
    this.scene.add(this.unitRoot)
    this._buildValley()
  }

  _buildValley() {
    const obsidian = new T.MeshStandardMaterial({ color: 0x1a1520, roughness: 0.88, metalness: 0.18 })
    const crimson = new T.MeshBasicMaterial({ color: 0xff2848, transparent: true, opacity: 0.65, side: T.DoubleSide })
    const steel = new T.MeshStandardMaterial({ color: 0x8e99a8, metalness: 0.85, roughness: 0.28 })

    // Scorched battlefield basin disc covering the wide open 92m maidan plain
    const floor = new T.Mesh(new T.CylinderGeometry(86, 94, 0.45, 48), obsidian)
    floor.position.y = -0.18
    floor.receiveShadow = true
    this.root.add(floor)

    // Glowing crimson blood-seal fissure rings (inner altar halo + outer perimeter rings keeping ~70m center clear)
    for (const [ir, or, segs] of [
      [4.0, 4.8, 40],
      [68, 69.2, 64],
      [81, 82.2, 64],
    ]) {
      const r = new T.Mesh(new T.RingGeometry(ir, or, segs), crimson)
      r.rotation.x = -Math.PI * 0.5
      r.position.y = 0.08
      this.root.add(r)
    }

    // Perimeter jagged obsidian cliffs (open east gateway facing approach trail from -300, -180)
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2
      if (Math.cos(ang) > 0.85 && Math.abs(Math.sin(ang)) < 0.48) continue
      const dist = 86 + (i % 3) * 4.0
      const h = 9 + (i % 4) * 4.2
      const rock = new T.Mesh(new T.ConeGeometry(7.2, h, 5), obsidian)
      rock.position.set(Math.cos(ang) * dist, h * 0.42, Math.sin(ang) * dist)
      rock.rotation.y = ang * 1.7
      this.root.add(rock)
    }

    // Embedded ancient swords ringing the outer maidan perimeter (center ~70m radius completely clear)
    for (let i = 0; i < 20; i++) {
      const ang = (i / 20) * Math.PI * 2 + 0.15
      if (Math.cos(ang) > 0.88 && Math.abs(Math.sin(ang)) < 0.42) continue
      const dist = 71 + (i % 3) * 4.0
      const sw = new T.Mesh(new T.BoxGeometry(0.12, 2.2, 0.24), steel)
      sw.position.set(Math.cos(ang) * dist, 0.85, Math.sin(ang) * dist)
      sw.rotation.z = (i % 2 ? 1 : -1) * 0.22
      this.root.add(sw)
    }

    // Central Cursed Blood-Seal Altar
    const altar = new T.Mesh(new T.CylinderGeometry(2.0, 2.5, 1.35, 8), obsidian)
    altar.position.y = 0.65
    altar.castShadow = true
    const seal = new T.Mesh(
      new T.OctahedronGeometry(0.75, 0),
      new T.MeshStandardMaterial({
        color: 0xff2244,
        emissive: 0xd90429,
        emissiveIntensity: 2.2,
        roughness: 0.15,
      }),
    )
    seal.position.y = 2.1
    this.sealMesh = seal
    this.root.add(altar, seal)
  }

  nearAltar(pos) {
    if (!pos || this.warActive) return false
    return Math.hypot(pos.x - this.center.x, pos.z - this.center.z) < 6.5
  }

  getPrompt(pos) {
    return this.nearAltar(pos) ? 'Touch Cursed Seal — Start Battlefield War' : ''
  }

  startWar(game) {
    if (this.warActive) return
    this.warActive = true
    this.active = true
    this.wave = 1
    if (this.root) this.root.visible = true
    if (this.unitRoot) this.unitRoot.visible = true
    this._clearUnits()

    const tier = game?.graphics?.tier || 'Medium'
    const isLow = tier === 'Low' || tier === 'Potato' || tier === 'Mobile-Balanced'
    const footCount = isLow ? 8 : 14
    const cavCount = isLow ? 2 : 4
    const monCount = isLow ? 12 : 22

    // Blood-Eclipse Storm shift (zero PointLights!)
    this._savedFog = this.scene.fog?.color?.clone?.() || null
    this._savedBg = this.scene.background?.isColor ? this.scene.background.clone() : null
    if (this.scene.fog) this.scene.fog.color.setHex(0x2a0f18)
    playWarHorn()

    // Position Kestrel at the Allied vanguard
    const spawnPos = new T.Vector3(this.center.x, floorAt(this.center.x, this.center.z + 24) + 0.25, this.center.z + 24)
    if (game) {
      game.state?.relocate?.(spawnPos)
      game.pos?.copy?.(spawnPos)
      game.yaw = game.input ? (game.input.yaw = 0) : 0
      if (game.cam) game.cam.snap = true
      game.say?.('HORNS OF ASHFALL! Charge alongside the Frontier Army and slay Malakor!', 5.2)
    }

    // Spawn Allied Foot Soldiers & Shield Knights
    for (let i = 0; i < footCount; i++) {
      const shield = i % 2 === 0
      const rig = makeHumanRig(shield ? 0x2a4e86 : 0x3b6ea5, 0xffd066, { shield })
      const col = (i % 7) - 3
      const row = Math.floor(i / 7)
      const x = this.center.x + col * 3.1
      const z = this.center.z + 20 + row * 3.2
      rig.group.position.set(x, floorAt(x, z), z)
      this.unitRoot.add(rig.group)
      this.allies.push({ kind: 'foot', ...rig, hp: 110, alive: true, cd: Math.random() * 0.8 })
    }

    // Spawn Allied Mounted Cavalry (Ghudsawar)
    for (let i = 0; i < cavCount; i++) {
      const rig = makeCavalryRig()
      const side = i % 2 === 0 ? -1 : 1
      const x = this.center.x + side * (12 + Math.floor(i / 2) * 5)
      const z = this.center.z + 26
      rig.group.position.set(x, floorAt(x, z), z)
      this.unitRoot.add(rig.group)
      this.allies.push({ kind: 'cavalry', ...rig, hp: 185, alive: true, cd: 0, phase: i * 1.4, dir: -1 })
    }

    this._spawnMonsterWave(monCount, game)
    this._spawnMalakor(game)
  }

  _spawnMonsterWave(count, game) {
    const kinds = ['wolf', 'swordsman', 'brute']
    for (let i = 0; i < count; i++) {
      const kind = kinds[i % kinds.length]
      const rig = makeMonsterRig(kind,game?.nightMonsters?.textureBeast)
      const ang = ((i / count) - 0.5) * Math.PI * 0.9
      const dist = 26 + (i % 4) * 3.5
      const x = this.center.x + Math.sin(ang) * dist
      const z = this.center.z - Math.abs(Math.cos(ang)) * dist * 0.85
      rig.group.position.set(x, floorAt(x, z), z)
      this.unitRoot.add(rig.group)
      const e = {
        kind,
        ...rig,
        hp: kind === 'brute' ? 140 : kind === 'swordsman' ? 85 : 65,
        maxHp: kind === 'brute' ? 140 : kind === 'swordsman' ? 85 : 65,
        alive: true,
        cd: Math.random(),
        knock: new T.Vector3(),
      }
      e.root=e.group
      this.enemies.push(e)
      e.combatTarget=game?.combatRegistry?.register?.({
        kind: 'cursed_' + kind,
        radius: kind === 'brute' ? 1.15 : 0.78,
        isAlive: () => e.alive,
        getPos: () => e.group.position,
        takeDamage: ({ amount, hitPoint, dirX, dirZ, knockback, game: g }) => {
          if (!e.alive) return
          e.hp -= amount
          e.knock.set((dirX || 0) * (knockback || 7), 0, (dirZ || 0) * (knockback || 7))
          g?.sound?.play?.('hit')
          g?.dmgPopup?.(hitPoint, String(Math.round(amount)), 'hit')
          if (e.hp <= 0) {
            e.alive = false
            e.group.visible = false
            g?.economy?.earn?.(12, g, 'Cursed foe slain')
          }
        },
      })
    }
  }

  _spawnMalakor(game) {
    const rig = makeMalakorBoss(game?.nightMonsters?.textureBeast)
    const x = this.center.x
    const z = this.center.z - 22
    rig.group.position.set(x, floorAt(x, z), z)
    this.unitRoot.add(rig.group)
    const b = {
      name: 'MALAKOR, CURSED WARLORD',
      ...rig,
      hp: 680,
      max: 680,
      stagger: 0,
      alive: true,
      phase: 'chase',
      timer: 0,
      cd: 1.8,
      knock: new T.Vector3(),
    }
    b.root=b.group
    this.boss = b
    b.combatTarget=game?.combatRegistry?.register?.({
      kind: 'malakor_boss',
      radius: 1.9,
      isAlive: () => b.alive,
      getPos: () => b.group.position,
      takeDamage: ({ amount, hitPoint, game: g }) => {
        if (!b.alive) return
        b.hp -= amount
        b.stagger = Math.min(100, b.stagger + 9)
        g?.sound?.play?.('clang')
        g?.dmgPopup?.(hitPoint, String(Math.round(amount)), 'crit')
        if (b.hp <= 0) {
          b.alive = false
          b.group.visible = false
          this._checkVictory(g)
        }
      },
    })
  }

  _checkVictory(game) {
    if (!this.warActive) return
    const aliveEnemies = this.enemies.some((e) => e.alive)
    if (this.boss?.alive || aliveEnemies) return
    this.warActive = false
    this.active = false
    this.wins++
    try {
      localStorage.setItem(SAVE_KEY, String(this.wins))
    } catch {}
    if (this._savedFog && this.scene.fog) this.scene.fog.color.copy(this._savedFog)
    game?.economy?.earn?.(400, game, 'Ashfall Valley Victory')
    if (game) {
      game.shards = (game.shards || 0) + 30
      game.gridInv?.addItem?.('stew', 2)
      game.gridInv?.addItem?.('greatsword', 1)
      game.say?.('CURSE BROKEN! +400 Gold, +30 Shards, Royal Greatsword & Stew awarded! Re-touch the Altar anytime to replay.', 6.5)
      game.save?.()
    }
  }

  _clearUnits() {
    for(const m of [...this.enemies,this.boss]){
      if(m?.combatTarget)this.game?.combatRegistry?.unregister(m.combatTarget)
    }
    disposeObject([...this.unitRoot.children],{retain:this.game?.nightMonsters?.sharedMaps||[]})
    this.allies.length = 0
    this.enemies.length = 0
    this.boss = null
  }

  update(dt, time, game) {
    const pPos = game?.pos
    if (!pPos) return

    const dxCenter = pPos.x - this.center.x
    const dzCenter = pPos.z - this.center.z
    const distSq = dxCenter * dxCenter + dzCenter * dzCenter
    const playerInside = !!(
      game.inInterior === true ||
      game.isIndoors === true ||
      game.castle?.belowGround?.(pPos.x, pPos.z, pPos.y)
    )
    const isActiveRange = !playerInside && distSq <= ASHFALL_ACTIVE_RADIUS_SQ

    // Cull valley landmark and pause active war event cleanly when far or indoors
    if (this.root) this.root.visible = isActiveRange
    if (this.unitRoot) this.unitRoot.visible = this.warActive && isActiveRange
    if (!isActiveRange) return

    if (this.sealMesh) {
      this.sealMesh.rotation.y = time * 1.1
      this.sealMesh.position.y = 2.1 + Math.sin(time * 2.2) * 0.2
    }

    if (!this.warActive && !this._warned && distSq < 28 * 28) {
      this._warned = true
      game?.say?.('Emul: "Be careful! That crimson altar seals Ashfall’s cursed army. Touch it with [F] when you’re ready for war!"', 5.5)
    }
    if (!this.warActive) return

    // Allied AI (Foot + Shield Knights + Mounted Cavalry / Ghudsawar)
    for (const a of this.allies) {
      if (!a.alive) continue
      a.cd = Math.max(0, a.cd - dt)
      let target = null
      let best = Infinity
      for (const e of this.enemies) {
        if (!e.alive) continue
        const d = a.group.position.distanceToSquared(e.group.position)
        if (d < best) {
          best = d
          target = e
        }
      }
      const nearby=game.armyPatrol?.nearest(a.group.position,24)
      if(nearby && a.group.position.distanceToSquared(nearby.root.position)<best)target=nearby
      if (!target && this.boss?.alive) target = this.boss
      if (!target) continue

      const goal=(target.root||target.group).position
      const dx = goal.x - a.group.position.x
      const dz = goal.z - a.group.position.z
      const d = Math.hypot(dx, dz) || 1
      const speed = a.kind === 'cavalry' ? 11.5 : 4.8
      if (d > (a.kind === 'cavalry' ? 2.4 : 2.1)) {
        a.group.position.x += (dx / d) * speed * dt
        a.group.position.z += (dz / d) * speed * dt
        a.group.position.y = floorAt(a.group.position.x, a.group.position.z)
      }
      a.group.rotation.y = Math.atan2(dx, dz)
      if (a.armR) a.armR.rotation.x = a.cd > 0.35 ? -1.1 : Math.sin(time * 5) * 0.12
      if (a.kind === 'cavalry' && a.legs) {
        const sw = Math.sin(time * 13 + a.phase) * 0.55
        a.legs[0].rotation.x = sw
        a.legs[1].rotation.x = -sw
        a.legs[2].rotation.x = -sw
        a.legs[3].rotation.x = sw
      }
      if (d < 3.0 && a.cd <= 0) {
        a.cd = a.kind === 'cavalry' ? 0.75 : 1.05
        const dmg = a.kind === 'cavalry' ? 28 : 16
        if(target.root && target.group!==target.root){
          game.armyPatrol.strike(game,target,dmg,a.group.position)
          continue
        }
        target.hp -= dmg
        if (target.knock) target.knock.set((dx / d) * 6, 0, (dz / d) * 6)
        if (target.hp <= 0) {
          target.alive = false
          target.group.visible = false
          if (target === this.boss) this._checkVictory(game)
        }
      }
    }

    // Enemy Monster Legion AI
    for (const e of this.enemies) {
      if (!e.alive) continue
      e.cd = Math.max(0, e.cd - dt)
      if (e.knock.lengthSq() > 0.01) {
        e.group.position.addScaledVector(e.knock, dt)
        e.knock.multiplyScalar(Math.exp(-dt * 8))
      }
      const dxP = pPos.x - e.group.position.x
      const dzP = pPos.z - e.group.position.z
      const dP = Math.hypot(dxP, dzP)
      let tx = pPos.x,
        tz = pPos.z,
        tAlly = null,
        best = dP
      for (const a of this.allies) {
        if (!a.alive) continue
        const da = Math.hypot(a.group.position.x - e.group.position.x, a.group.position.z - e.group.position.z)
        if (da < best) {
          best = da
          tx = a.group.position.x
          tz = a.group.position.z
          tAlly = a
        }
      }
      const dx = tx - e.group.position.x
      const dz = tz - e.group.position.z
      const d = Math.hypot(dx, dz) || 1
      const spd = e.kind === 'wolf' ? 6.4 : e.kind === 'brute' ? 3.5 : 4.6
      if (d > 2.0) {
        e.group.position.x += (dx / d) * spd * dt
        e.group.position.z += (dz / d) * spd * dt
        e.group.position.y = floorAt(e.group.position.x, e.group.position.z)
      } else if (e.cd <= 0) {
        e.cd = 1.25
        if (tAlly) {
          tAlly.hp -= e.kind === 'brute' ? 18 : 10
          if (tAlly.hp <= 0) {
            tAlly.alive = false
            tAlly.group.visible = false
          }
        } else if (game.a?.dodge <= 0 && !game.settings?.godMode) {
          game.hp = Math.max(0, game.hp - 10)
          game.dmgPopup?.(pPos, '-10', 'hurt')
        }
      }
      if(e.beast){
        e.beast.pose(time,0,Math.max(0,(e.cd-.95)/.3))
        e.beast.legs.forEach((leg,i)=>leg.rotation.x=d>2?Math.sin(time*9)*.37*([1,2].includes(i)?-1:1):0)
      }else if(e.armR)e.armR.rotation.x=e.cd>.88?-1.3:0
      e.group.rotation.y = Math.atan2(dx, dz)
    }

    // Colossal Boss Malakor AI
    const b = this.boss
    if (b?.alive) {
      b.cd = Math.max(0, b.cd - dt)
      b.timer = Math.max(0, b.timer - dt)
      b.stagger = Math.max(0, b.stagger - dt * 5)
      const dx = pPos.x - b.group.position.x
      const dz = pPos.z - b.group.position.z
      const d = Math.hypot(dx, dz) || 1
      if (b.phase === 'wind' && b.timer <= 0) {
        b.phase = 'chase'
        b.armR.rotation.x = 0.65
        if (d < 5.6 && game.a?.dodge <= 0 && game.a?.guard <= 0 && !game.settings?.godMode) {
          game.hp = Math.max(0, game.hp - 26)
          game.dmgPopup?.(pPos, '-26', 'hurt')
          game.sound?.play?.('hit')
        } else if (d < 5.6 && game.a?.dodge > 0) {
          game.dmgPopup?.(pPos, 'DODGE!', 'parry')
        }
        b.cd = 2.0
      } else if (b.phase === 'chase') {
        if (d > 4.2) {
          b.group.position.x += (dx / d) * 3.9 * dt
          b.group.position.z += (dz / d) * 3.9 * dt
          b.group.position.y = floorAt(b.group.position.x, b.group.position.z)
        } else if (b.cd <= 0) {
          b.phase = 'wind'
          b.timer = 0.9
          b.armR.rotation.x = -1.65
        }
      }
      b.group.rotation.y = Math.atan2(dx, dz)
      b.ring.scale.setScalar(1 + Math.sin(time * 4) * 0.06)
    }
    this._checkVictory(game)
  }

  dispose() {
    this._clearUnits()
    this.root.removeFromParent()
    this.unitRoot.removeFromParent()
  }
}
