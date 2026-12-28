import * as THREE from 'three'

const DEFEAT_RING_POOL_SIZE = 8
const SKILL_WAVE_POOL_SIZE = 4
const SPARK_POOL_SIZE = 12
const TAU = Math.PI * 2

const _tmpVec = new THREE.Vector3()
const _tmpFwd = new THREE.Vector3()

/**
 * Active Hunter Skills (4 cooldown-tracked abilities), NPC daily work
 * animator (zero per-frame allocations), and pre-allocated NPC/enemy
 * defeat ring VFX pool (8 expanding golden/crimson rings).
 */
export class SkillAndLifeSystem {
  constructor(scene) {
    this.scene = scene

    this.skills = {
      whirlwind: {
        id: 'whirlwind',
        name: 'Whirlwind Slash',
        cooldown: 4.0,
        remaining: 0,
        range: 4.6,
        damage: 32,
        stagger: 18,
        color: 0x38e8ff,
      },
      vorpalDash: {
        id: 'vorpalDash',
        name: 'Vorpal Dash',
        cooldown: 3.5,
        remaining: 0,
        range: 5.5,
        dashDist: 6.2,
        damage: 26,
        stagger: 22,
        color: 0x62f2ff,
      },
      warCry: {
        id: 'warCry',
        name: 'War Cry Heal',
        cooldown: 10.0,
        remaining: 0,
        heal: 28,
        color: 0xffd15c,
      },
      guardBreak: {
        id: 'guardBreak',
        name: 'Breaker Slam',
        cooldown: 6.0,
        remaining: 0,
        range: 5.5,
        damage: 38,
        stagger: 65,
        color: 0xff8a38,
      },
    }

    // Shared geometries (zero external assets, zero PointLights)
    this._ringGeo = new THREE.RingGeometry(0.65, 1.0, 28)
    this._ringGeo.rotateX(-Math.PI * 0.5)

    this._sparkGeo = new THREE.OctahedronGeometry(0.14, 0)

    // Pre-allocated pool of 8 expanding golden/crimson defeat rings
    this._defeatRingCursor = 0
    this.defeatRings = []
    for (let i = 0; i < DEFEAT_RING_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xffc857 : 0xe03a3e,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
      const mesh = new THREE.Mesh(this._ringGeo, mat)
      mesh.visible = false
      mesh.renderOrder = 4
      if (scene) scene.add(mesh)
      this.defeatRings.push({
        mesh,
        mat,
        active: false,
        life: 0,
        maxLife: 0.75,
        startScale: 0.45,
        endScale: 3.4,
      })
    }

    // Pre-allocated pool of 4 skill wave rings
    this._waveCursor = 0
    this._skillWaves = []
    for (let i = 0; i < SKILL_WAVE_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38e8ff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
      const mesh = new THREE.Mesh(this._ringGeo, mat)
      mesh.visible = false
      mesh.renderOrder = 5
      if (scene) scene.add(mesh)
      this._skillWaves.push({
        mesh,
        mat,
        active: false,
        life: 0,
        maxLife: 0.4,
        startScale: 0.5,
        endScale: 4.5,
        spin: 0,
      })
    }

    // Pre-allocated pool of 12 spark burst particles
    this._sparkCursor = 0
    this._sparks = []
    for (let i = 0; i < SPARK_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffd15c,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
      const mesh = new THREE.Mesh(this._sparkGeo, mat)
      mesh.visible = false
      mesh.renderOrder = 5
      if (scene) scene.add(mesh)
      this._sparks.push({
        mesh,
        mat,
        active: false,
        life: 0,
        maxLife: 0.5,
        vx: 0,
        vy: 0,
        vz: 0,
      })
    }
  }

  getCooldown(id) {
    const s = this.skills[id]
    return s ? s.remaining : 0
  }

  isReady(id) {
    const s = this.skills[id]
    return !!s && s.remaining <= 0
  }

  getSkillState() {
    const out = {}
    for (const id of Object.keys(this.skills)) {
      const s = this.skills[id]
      out[id] = {
        id: s.id,
        name: s.name,
        cooldown: s.cooldown,
        remaining: s.remaining,
        ready: s.remaining <= 0,
      }
    }
    return out
  }

  /**
   * Trigger one of the 4 Hunter skills: 'whirlwind' | 'vorpalDash' | 'warCry' | 'guardBreak'.
   * Returns true if activated, false if unknown or on cooldown.
   */
  trigger(id, game) {
    const skill = this.skills[id]
    if (!skill || skill.remaining > 0) return false
    skill.remaining = skill.cooldown

    const pos = game?.pos
    const yaw = game?.input?.yaw ?? game?.yaw ?? 0
    _tmpFwd.set(-Math.sin(yaw), 0, -Math.cos(yaw))

    if (id === 'whirlwind') {
      if (pos) {
        this._spawnWave(pos, 0.9, 0x38e8ff, 0.7, 4.8, 0.38, 14.0)
        this._spawnWave(pos, 1.25, 0x7ef2ff, 0.5, 4.2, 0.32, -16.0)
        this._spawnBurst(pos, 1.1, 0x38e8ff, 6, 6.2, 1.6, 0.36)
        game?.combatFX?.spawnSlash?.(pos, yaw, 0x38e8ff, 0.08, 1.9, 1.2)
        game?.combatFX?.spawnSlash?.(pos, yaw + Math.PI, 0x38e8ff, -0.08, 1.9, 1.2)
      }
      this._applyAoEDamage(game, pos, skill.range, skill.damage, skill.stagger, 'skill')
      game?.sound?.play?.('slash')
      game?.say?.('Whirlwind Slash!')
      return true
    }

    if (id === 'vorpalDash') {
      if (pos) {
        this._spawnBurst(pos, 1.0, 0x62f2ff, 5, 4.0, 1.2, 0.32)
        const nextX = pos.x + _tmpFwd.x * skill.dashDist
        const nextZ = pos.z + _tmpFwd.z * skill.dashDist
        pos.x = nextX
        pos.z = nextZ
        if (game.hero?.position) {
          game.hero.position.set(pos.x, pos.y, pos.z)
        }
        this._spawnWave(pos, 0.95, 0x62f2ff, 0.45, 3.2, 0.28, 9.0)
        game?.combatFX?.spawnSlash?.(pos, yaw, 0x62f2ff, 0.22, 1.65, 1.25)
      }
      this._applyAoEDamage(game, pos, skill.range, skill.damage, skill.stagger, 'crit')
      game?.sound?.play?.('dash')
      game?.say?.('Vorpal Dash!')
      return true
    }

    if (id === 'warCry') {
      if (game) {
        const maxHp = game.maxHp ?? 100
        if (typeof game.hp === 'number') {
          game.hp = Math.min(maxHp, game.hp + skill.heal)
        }
      }
      if (pos) {
        this._spawnWave(pos, 0.25, 0xffd15c, 0.4, 4.4, 0.55, 2.5)
        this._spawnBurst(pos, 1.05, 0xffd15c, 8, 3.4, 4.6, 0.58)
        game?.combatFX?.popup?.(pos, `+${skill.heal} HP`, 'heal')
      }
      game?.sound?.play?.('heal')
      game?.say?.(`War Cry Heal (+${skill.heal} HP)`)
      return true
    }

    if (id === 'guardBreak') {
      if (pos) {
        this._spawnWave(pos, 0.14, 0xff8a38, 0.5, 5.6, 0.46, 1.0)
        this._spawnWave(pos, 0.36, 0xe03a3e, 0.35, 4.6, 0.36, -2.0)
        this._spawnBurst(pos, 0.5, 0xffaa4c, 8, 6.8, 3.4, 0.44)
      }
      this._applyAoEDamage(game, pos, skill.range, skill.damage, skill.stagger, 'parry')
      game?.sound?.play?.('clang')
      game?.say?.('Breaker Slam!')
      return true
    }

    return false
  }

  _applyAoEDamage(game, origin, range, damage, stagger, popupKind) {
    if (!game || !origin) return
    const r2 = range * range

    const tryHit = (target, getPos, onKill) => {
      if (!target) return
      const tp = getPos(target)
      if (!tp) return
      const dx = tp.x - origin.x
      const dz = tp.z - origin.z
      if (dx * dx + dz * dz > r2) return
      if (typeof target.hp === 'number') {
        target.hp = Math.max(0, target.hp - damage)
      }
      if (typeof target.stagger === 'number') {
        target.stagger += stagger
      }
      if ('hitTimer' in target) target.hitTimer = 0.28
      game.combatFX?.popup?.(tp, damage, popupKind)
      if (typeof target.hp === 'number' && target.hp <= 0) {
        this.spawnDefeatRing(tp)
        onKill?.(target)
      }
    }

    // Standard enemies
    const enemies = game.enemies
    if (Array.isArray(enemies)) {
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i]
        if (!e || e.hp <= 0 || e.root?.visible === false) continue
        tryHit(e, (t) => t.root?.position || t.pos)
      }
    }

    // Night monsters
    const monsters = game.nightMonsters?.monsters
    if (Array.isArray(monsters)) {
      for (let i = 0; i < monsters.length; i++) {
        const m = monsters[i]
        if (!m || !m.alive || m.hp <= 0) continue
        tryHit(m, (t) => t.root?.position || t.pos, (t) => {
          t.alive = false
        })
      }
    }

    // Regional bosses
    const regional = game.regionalBosses?.bosses
    if (Array.isArray(regional)) {
      for (let i = 0; i < regional.length; i++) {
        const b = regional[i]
        if (!b || !b.alive || b.hp <= 0) continue
        tryHit(b, (t) => t.root?.position || t.pos, (t) => {
          t.alive = false
        })
      }
    }

    // Named bosses
    if (game.abyssalBoss?.alive) {
      tryHit(game.abyssalBoss, (t) => t.root?.position || t.pos)
    }
    if (game.lycagon?.alive) {
      tryHit(game.lycagon, (t) => t.root?.position || t.pos)
    }
  }

  /**
   * Pre-allocated pool of 8 expanding golden/crimson defeat rings.
   * Zero per-frame allocations.
   */
  spawnDefeatRing(pos, variant) {
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.z)) return
    const idx = this._defeatRingCursor
    this._defeatRingCursor = (idx + 1) % DEFEAT_RING_POOL_SIZE
    const r = this.defeatRings[idx]

    const isGold = variant === 'gold' ? true : variant === 'crimson' ? false : idx % 2 === 0
    r.mat.color.setHex(isGold ? 0xffc857 : 0xe03a3e)
    r.mat.opacity = 0.92
    r.mesh.position.set(pos.x, (Number.isFinite(pos.y) ? pos.y : 0) + 0.08, pos.z)
    r.mesh.scale.setScalar(r.startScale)
    r.mesh.visible = true
    r.active = true
    r.life = r.maxLife
  }

  _spawnWave(pos, yOffset, colorHex, startScale, endScale, duration, spin) {
    const idx = this._waveCursor
    this._waveCursor = (idx + 1) % SKILL_WAVE_POOL_SIZE
    const w = this._skillWaves[idx]
    w.mat.color.setHex(colorHex)
    w.mat.opacity = 0.88
    w.mesh.position.set(pos.x, (pos.y || 0) + yOffset, pos.z)
    w.mesh.rotation.y = 0
    w.mesh.scale.setScalar(startScale)
    w.mesh.visible = true
    w.active = true
    w.life = duration
    w.maxLife = duration
    w.startScale = startScale
    w.endScale = endScale
    w.spin = spin
  }

  _spawnBurst(pos, yOffset, colorHex, count, speedH, speedV, duration) {
    for (let i = 0; i < count; i++) {
      const idx = this._sparkCursor
      this._sparkCursor = (idx + 1) % SPARK_POOL_SIZE
      const s = this._sparks[idx]
      const angle = (i / count) * TAU + idx * 0.17
      s.mat.color.setHex(colorHex)
      s.mat.opacity = 0.95
      s.mesh.position.set(pos.x, (pos.y || 0) + yOffset, pos.z)
      s.mesh.scale.setScalar(1.0)
      s.mesh.visible = true
      s.active = true
      s.life = duration
      s.maxLife = duration
      s.vx = Math.cos(angle) * speedH
      s.vy = speedV * (0.65 + (i % 3) * 0.2)
      s.vz = Math.sin(angle) * speedH
    }
  }

  /**
   * Adds gentle role-based daily work motions onto existing NPCs in `crowd`
   * without allocating objects per frame.
   * Roles: merchant (gesturing), blacksmith/worker (hammering bob),
   * guard/hunter (saluting/scanning), villager (subtle idle sway).
   */
  updateNPCJobs(crowd, time) {
    if (!Array.isArray(crowd)) return
    for (let i = 0; i < crowd.length; i++) {
      const npc = crowd[i]
      if (!npc || !npc.alive || npc.hostile || npc.ragdoll || npc.panic > 0) continue

      let bones = npc._jobBones
      if (bones === undefined) {
        bones = null
        const list = npc.char?.bones
        if (Array.isArray(list)) {
          let head = npc.head || null
          let spine = null
          let upperArmR = null
          let forearmR = null
          let upperArmL = null
          let forearmL = null
          for (let b = 0; b < list.length; b++) {
            const bone = list[b]
            const n = bone.name
            if (n === 'head') head = bone
            else if (n === 'spine') spine = bone
            else if (n === 'upperArmR') upperArmR = bone
            else if (n === 'forearmR') forearmR = bone
            else if (n === 'upperArmL') upperArmL = bone
            else if (n === 'forearmL') forearmL = bone
          }
          bones = { head, spine, upperArmR, forearmR, upperArmL, forearmL }
        }
        npc._jobBones = bones
      }
      if (!bones) continue

      const phase = time + i * 1.37
      const role = npc.role

      if (role === 'merchant') {
        // Gentle inviting hand gestures & slight head nod
        const g1 = Math.sin(phase * 2.1)
        const g2 = Math.cos(phase * 1.4)
        if (bones.upperArmR) bones.upperArmR.rotation.x -= 0.14 + g1 * 0.08
        if (bones.forearmR) bones.forearmR.rotation.x -= 0.22 + g2 * 0.12
        if (bones.upperArmL) bones.upperArmL.rotation.x -= 0.08 - g1 * 0.06
        if (bones.head) bones.head.rotation.y += g2 * 0.06
      } else if (role === 'worker' || role === 'blacksmith') {
        // Rhythmic hammering arm bob with subtle spine lean
        const strike = Math.sin(phase * 4.2)
        const bob = Math.max(0, strike)
        if (bones.upperArmR) bones.upperArmR.rotation.x -= 0.26 + bob * 0.34
        if (bones.forearmR) bones.forearmR.rotation.x -= 0.18 + bob * 0.28
        if (bones.spine) bones.spine.rotation.x += 0.04 + bob * 0.05
      } else if (role === 'guard' || role === 'hunter') {
        // Watchful perimeter scan + periodic subtle salute/spear brace
        const scan = Math.sin(phase * 0.85)
        const saluteWave = Math.sin(phase * 0.45)
        const salute = saluteWave > 0.72 ? (saluteWave - 0.72) * 1.2 : 0
        if (bones.head) bones.head.rotation.y += scan * 0.16
        if (bones.upperArmR) bones.upperArmR.rotation.x -= salute * 0.38
        if (bones.forearmR) bones.forearmR.rotation.x -= salute * 0.42
      } else {
        // Subtle ambient villager sway
        if (bones.head) bones.head.rotation.y += Math.sin(phase * 0.9) * 0.05
        if (bones.spine) bones.spine.rotation.z += Math.sin(phase * 0.7) * 0.015
      }
    }
  }

  /**
   * Advances skill cooldowns, defeat rings, skill shockwaves, and burst sparks.
   * Zero per-frame allocations.
   */
  update(dt) {
    if (!Number.isFinite(dt) || dt <= 0) return

    // Tick cooldowns
    const s = this.skills
    if (s.whirlwind.remaining > 0) s.whirlwind.remaining = Math.max(0, s.whirlwind.remaining - dt)
    if (s.vorpalDash.remaining > 0) s.vorpalDash.remaining = Math.max(0, s.vorpalDash.remaining - dt)
    if (s.warCry.remaining > 0) s.warCry.remaining = Math.max(0, s.warCry.remaining - dt)
    if (s.guardBreak.remaining > 0) s.guardBreak.remaining = Math.max(0, s.guardBreak.remaining - dt)

    // Defeat rings
    for (let i = 0; i < DEFEAT_RING_POOL_SIZE; i++) {
      const r = this.defeatRings[i]
      if (!r.active) continue
      r.life -= dt
      if (r.life <= 0) {
        r.active = false
        r.mesh.visible = false
        continue
      }
      const t = 1 - r.life / r.maxLife
      const easeOut = 1 - (1 - t) * (1 - t)
      const scale = r.startScale + (r.endScale - r.startScale) * easeOut
      r.mesh.scale.setScalar(scale)
      r.mat.opacity = 0.92 * (1 - t)
    }

    // Skill waves
    for (let i = 0; i < SKILL_WAVE_POOL_SIZE; i++) {
      const w = this._skillWaves[i]
      if (!w.active) continue
      w.life -= dt
      if (w.life <= 0) {
        w.active = false
        w.mesh.visible = false
        continue
      }
      const t = 1 - w.life / w.maxLife
      const easeOut = 1 - (1 - t) * (1 - t)
      w.mesh.scale.setScalar(w.startScale + (w.endScale - w.startScale) * easeOut)
      w.mesh.rotation.y += w.spin * dt
      w.mat.opacity = 0.88 * (1 - t)
    }

    // Spark particles
    for (let i = 0; i < SPARK_POOL_SIZE; i++) {
      const sp = this._sparks[i]
      if (!sp.active) continue
      sp.life -= dt
      if (sp.life <= 0) {
        sp.active = false
        sp.mesh.visible = false
        continue
      }
      sp.vy -= 8.5 * dt
      _tmpVec.set(sp.vx * dt, sp.vy * dt, sp.vz * dt)
      sp.mesh.position.add(_tmpVec)
      sp.mesh.rotation.x += 6.0 * dt
      sp.mesh.rotation.y += 4.5 * dt
      const t = sp.life / sp.maxLife
      sp.mesh.scale.setScalar(Math.max(0.05, t))
      sp.mat.opacity = 0.95 * t
    }
  }

  dispose() {
    for (let i = 0; i < this.defeatRings.length; i++) {
      const r = this.defeatRings[i]
      r.mesh.removeFromParent()
      r.mat.dispose()
    }
    this.defeatRings.length = 0

    for (let i = 0; i < this._skillWaves.length; i++) {
      const w = this._skillWaves[i]
      w.mesh.removeFromParent()
      w.mat.dispose()
    }
    this._skillWaves.length = 0

    for (let i = 0; i < this._sparks.length; i++) {
      const sp = this._sparks[i]
      sp.mesh.removeFromParent()
      sp.mat.dispose()
    }
    this._sparks.length = 0

    this._ringGeo.dispose()
    this._sparkGeo.dispose()
    this.scene = null
  }
}
