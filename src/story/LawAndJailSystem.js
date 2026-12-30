import * as THREE from 'three'
import { ground } from '../world/terrain.js'

const SQUAD_MOBILE = 10
const SQUAD_DESKTOP = 15
const RING_MIN = 26
const RING_MAX = 38
const PIP_WAIT_SECONDS = 12
const WALL_START_HP = 30
const BAIL_GOLD = 100
const BAIL_SHARDS = 50
const OFFICER_MAX_HP = 45
const OFFICER_ATTACK_RANGE = 3.0
const OFFICER_NEARBY_RANGE = 4.5
const OFFICER_BASE_DMG = 10

function safeGroundY(x, z, fallback = 0) {
  try {
    const y = ground(x, z)
    return Number.isFinite(y) ? y : fallback
  } catch {
    return fallback
  }
}

function releaseControls(game) {
  if (!game) return
  game.mobileHud?.releaseAll?.()
  game.input?.clear?.()
  game.input?._resetTouch?.()
  if (game.input) game.input.attackHeld = false
  if (game.a) game.a.guard = 0
}

function unpauseGame(game) {
  if (!game) return
  if (game.panel) {
    if (typeof game.menu === 'function') game.menu('')
    else game.panel = ''
  }
  if (game.view && game.view !== 'play') game.view = 'play'
  const ownDesc = Object.getOwnPropertyDescriptor(game, 'paused')
  const protoDesc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(game) || {}, 'paused')
  const desc = ownDesc || protoDesc
  if (!desc || desc.set || ('value' in desc && desc.writable)) {
    try {
      game.paused = false
    } catch {}
  }
  if (game.hitStop > 0) game.hitStop = 0
  if (game.input?.uiOpen) game.input.setUIOpen?.(false)
}

function resetHeroPose(game) {
  const root = game?.hero?.hunter?.root || game?.hero?.root
  if (root) root.rotation.x = 0
}

function syncCrimeClear(game) {
  const crime = game?.crimeSystem
  if (!crime) return
  if (crime.state !== 'CLEAR' && typeof crime.clear === 'function') {
    crime.clear(game)
  } else {
    crime.state = 'CLEAR'
    crime.stars = 0
    crime.slowMoTimer = 0
    crime.timeScale = 1
    crime._captureFinalized = false
    crime._dragElapsed = 0
    crime.dragStage = null
    crime._syncKarmaHud?.(false)
  }
}

export class LawAndJailSystem {
  state = 'CLEAR' // 'CLEAR' | 'WANTED' | 'JAILED'
  stars = 0
  reason = ''
  banner = ''
  bannerTimer = 0
  pipTimer = 0
  pipReadyNotified = false
  wallHp = WALL_START_HP
  hasKey = false
  officers = []

  constructor(scene, { castleOrigin = { x: -220, z: -220 } } = {}) {
    this.scene = scene || null
    this.castleOrigin = { x: castleOrigin.x ?? -220, z: castleOrigin.z ?? -220 }
    this.isMobile = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0

    this.group = new THREE.Group()
    this.group.name = 'law-and-jail-squad'
    this.scene?.add?.(this.group)

    this._geos = null
    this._mats = null
  }

  _ensureSharedAssets() {
    if (this._geos && this._mats) return

    this._geos = {
      torso: new THREE.BoxGeometry(0.68, 0.78, 0.38),
      trim: new THREE.BoxGeometry(0.56, 0.16, 0.42),
      legs: new THREE.BoxGeometry(0.52, 0.72, 0.3),
      head: new THREE.SphereGeometry(0.24, 10, 8),
      helmet: new THREE.SphereGeometry(0.27, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.62),
      crest: new THREE.BoxGeometry(0.08, 0.18, 0.32),
      cape: new THREE.BoxGeometry(0.56, 0.92, 0.06),
      shield: new THREE.BoxGeometry(0.46, 0.68, 0.08),
      shaft: new THREE.CylinderGeometry(0.032, 0.032, 2.25, 6),
      tip: new THREE.ConeGeometry(0.085, 0.28, 6),
    }

    this._mats = {
      navy: new THREE.MeshStandardMaterial({ color: 0x162447, roughness: 0.6, metalness: 0.2 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.32, metalness: 0.85 }),
      steel: new THREE.MeshStandardMaterial({ color: 0xb6bec8, roughness: 0.28, metalness: 0.82 }),
      crimson: new THREE.MeshStandardMaterial({ color: 0x9e1b24, roughness: 0.85, metalness: 0.05 }),
      skin: new THREE.MeshStandardMaterial({ color: 0xd2a684, roughness: 0.8, metalness: 0.0 }),
      wood: new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.85, metalness: 0.05 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x1e222b, roughness: 0.7, metalness: 0.25 }),
    }
  }

  _buildOfficerMesh() {
    this._ensureSharedAssets()
    const g = this._geos
    const m = this._mats

    const root = new THREE.Group()

    const legs = new THREE.Mesh(g.legs, m.dark)
    legs.position.y = 0.36
    root.add(legs)

    const torso = new THREE.Mesh(g.torso, m.navy)
    torso.position.y = 1.1
    root.add(torso)

    const trim = new THREE.Mesh(g.trim, m.gold)
    trim.position.y = 1.32
    root.add(trim)

    const head = new THREE.Mesh(g.head, m.skin)
    head.position.y = 1.72
    root.add(head)

    const helmet = new THREE.Mesh(g.helmet, m.steel)
    helmet.position.y = 1.78
    root.add(helmet)

    const crest = new THREE.Mesh(g.crest, m.crimson)
    crest.position.set(0, 2.02, 0)
    root.add(crest)

    const cape = new THREE.Mesh(g.cape, m.crimson)
    cape.position.set(0, 1.0, -0.23)
    cape.rotation.x = 0.14
    root.add(cape)

    const shield = new THREE.Mesh(g.shield, m.navy)
    shield.position.set(-0.42, 1.06, 0.2)
    shield.rotation.y = 0.22
    root.add(shield)

    const shieldTrim = new THREE.Mesh(g.trim, m.gold)
    shieldTrim.scale.set(0.84, 0.8, 0.26)
    shieldTrim.position.set(-0.43, 1.06, 0.24)
    shieldTrim.rotation.y = 0.22
    root.add(shieldTrim)

    const shaft = new THREE.Mesh(g.shaft, m.wood)
    shaft.position.set(0.42, 1.24, 0.16)
    shaft.rotation.x = 0.18
    root.add(shaft)

    const tip = new THREE.Mesh(g.tip, m.steel)
    tip.position.set(0.42, 2.38, 0.36)
    tip.rotation.x = 0.18
    root.add(tip)

    return root
  }

  _clearOfficers() {
    for (const o of this.officers) {
      if (o.mesh) this.group.remove(o.mesh)
    }
    this.officers.length = 0
  }

  _spawnSquad(originPos) {
    this._clearOfficers()
    const count = this.isMobile ? SQUAD_MOBILE : SQUAD_DESKTOP
    const baseAngle = Math.random() * Math.PI * 2
    const cx = originPos?.x ?? 0
    const cy = originPos?.y ?? 0
    const cz = originPos?.z ?? 0

    for (let i = 0; i < count; i++) {
      const ang = baseAngle + (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.2
      const radius = RING_MIN + Math.random() * (RING_MAX - RING_MIN)
      const x = cx + Math.cos(ang) * radius
      const z = cz + Math.sin(ang) * radius
      const y = safeGroundY(x, z, cy)

      const mounted = i % 2 === 0
      const mesh = this._buildOfficerMesh()
      if (mounted) {
        // Sleek Royal Cavalry Warhorse mount for high-speed pursuit!
        const horse = new THREE.Group()
        const hMat = this._mats.wood
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.62, 1.55), hMat)
        body.position.y = 0.92
        const neck = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.56, 0.36), hMat)
        neck.position.set(0, 1.32, 0.66)
        neck.rotation.x = 0.42
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, 0.48), hMat)
        head.position.set(0, 1.58, 0.94)
        for (const sx of [-0.22, 0.22]) {
          for (const sz of [-0.55, 0.55]) {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.68, 0.14), this._mats.dark)
            leg.position.set(sx, 0.34, sz)
            horse.add(leg)
          }
        }
        horse.add(body, neck, head)
        mesh.children.forEach((ch) => (ch.position.y += 0.95))
        mesh.add(horse)
      }
      mesh.position.set(x, y, z)
      mesh.rotation.y = Math.atan2(cx - x, cz - z)
      this.group.add(mesh)

      this.officers.push({
        mesh,
        mounted,
        x,
        y,
        z,
        hp: OFFICER_MAX_HP,
        maxHp: OFFICER_MAX_HP,
        speed: mounted ? 10.2 + Math.random() * 1.6 : 5.6 + Math.random() * 1.4,
        atkCooldown: 0.6 + Math.random() * 0.8,
        alive: true,
        flashTimer: 0,
        phase: Math.random() * Math.PI * 2,
      })
    }
  }

  relocateToPlayer(game) {
    if (this.state !== 'WANTED' || !game?.pos) return
    const cx = game.pos.x,
      cy = game.pos.y,
      cz = game.pos.z
    let idx = 0
    for (const o of this.officers) {
      if (!o.alive) continue
      const ang = (idx / Math.max(1, this.officers.length)) * Math.PI * 2
      const r = 18 + (idx % 3) * 5
      o.x = cx + Math.cos(ang) * r
      o.z = cz + Math.sin(ang) * r
      o.y = safeGroundY(o.x, o.z, cy)
      o.mesh.position.set(o.x, o.y, o.z)
      idx++
    }
    game?.sound?.play?.('bell')
    game?.say?.('You can’t escape by teleporting! Mounted Royal Cavalry tracked you down!', 4.2)
  }

  triggerCrime(game, reason = 'attack') {
    this.state = 'WANTED'
    this.stars = 5
    this.reason = reason
    this.banner = 'WANTED — ROYAL PATROL SQUAD'
    this.bannerTimer = 5

    game?.sound?.play?.('bell')
    game?.say?.('Oh no! You attacked them — the Royal Patrol Squad is surrounding the area!', 6.5)

    this._spawnSquad(game?.pos)
  }

  busted(game) {
    this.state = 'JAILED'
    this.stars = 0
    this.pipTimer = PIP_WAIT_SECONDS
    this.pipReadyNotified = false
    this.wallHp = WALL_START_HP
    this.hasKey = false
    this.banner = 'BUSTED — ARRESTED BY ROYAL GUARD'
    this.bannerTimer = 8

    this._clearOfficers()
    releaseControls(game)
    resetHeroPose(game)

    if (game?.crimeSystem) {
      game.crimeSystem.state = 'CAPTURED'
      game.crimeSystem.stars = 0
      game.crimeSystem.timeScale = 1
      game.crimeSystem.slowMoTimer = 0
      game.crimeSystem._dragElapsed = 0
      game.crimeSystem.dragStage = null
      game.crimeSystem._captureFinalized = true
      game.crimeSystem._clearStandaloneSquad?.()
      game.crimeSystem._syncKarmaHud?.(false)
    }

    if (game?.prisonSystem && !game.prisonSystem.imprisoned && typeof game.prisonSystem.imprison === 'function') {
      game.prisonSystem.imprison(game)
      game.toast = this.banner
      game.toastTime = 5
      return
    }

    const cellX = this.castleOrigin.x - 27
    const cellY = game?.castle?.baseY ? game.castle.baseY - 4.4 : -4.4
    const cellZ = this.castleOrigin.z - 15

    if (game?.pos) {
      game.pos.set(cellX, cellY, cellZ)
    }
    if (game) {
      game.vy = 0
      game.velocity?.set?.(0, 0, 0)
      if (game.a) game.a.speed = 0
      if (game.cam) game.cam.snap = true
      game.toast = this.banner
      game.toastTime = 5
    }

    game?.say?.(
      'You are in the Bastion Underground Dungeon! 4 ways out: (1) Shatter the cracked brick wall, (2) Steal the jailer key, (3) Wait 12s for Emul\'s lockpick, or (4) Pay bail (100 Gold or 50 Shards).',
      8,
    )
  }

  _release(game, exitX, exitZ, message) {
    this.state = 'CLEAR'
    this.stars = 0
    this.reason = ''
    this.banner = ''
    this.bannerTimer = 0
    this.pipTimer = 0
    this.pipReadyNotified = false
    this.wallHp = WALL_START_HP
    this.hasKey = false

    this._clearOfficers()

    const prison = game?.prisonSystem
    if (prison) {
      prison.imprisoned = false
      prison.state = 'CLEAR'
      prison.doorOpen = true
      prison.doorTargetAngle = Math.PI * 0.5
      prison.pipTimer = 0
      prison.pipReady = false
      if (prison.pipIndicator) prison.pipIndicator.visible = false
      prison._restoreEvidence?.(game)
    }

    syncCrimeClear(game)
    resetHeroPose(game)
    releaseControls(game)
    unpauseGame(game)

    if (game) {
      const y = safeGroundY(exitX, exitZ, game.pos?.y ?? 0)
      game.pos?.set?.(exitX, y, exitZ)
      game.state?.relocate?.(game.pos)
      game.vy = 0
      game.velocity?.set?.(0, 0, 0)
      if (game.a) game.a.speed = 0
      if (game.cam) game.cam.snap = true
      if (game.maxHp != null) game.hp = game.maxHp
      game.karma = 0
      if (game.law && game.law !== this) game.law.state = 'CLEAR'
      game.say?.(message, 5)
    }
  }

  tryEscape(method, game) {
    const prison = game?.prisonSystem
    const isJailed =
      this.state === 'JAILED' ||
      prison?.imprisoned === true ||
      prison?.state === 'JAILED'
    if (!isJailed) {
      return { ok: false, method, message: 'Not currently jailed.' }
    }

    const norm = method === 'emul' ? 'pip' : method
    const ox = this.castleOrigin.x
    const oz = this.castleOrigin.z

    if (norm === 'wall') {
      this.wallHp = 0
      if (prison) {
        prison.wallBroken = true
        prison.wallHp = 0
        prison.escapeMethod = 'wall'
        if (prison.breakableWallGroup) prison.breakableWallGroup.visible = false
        prison._spawnRubble?.()
      }
      game?.sound?.play?.('burst')
      const ex = prison?.escapeExit?.x ?? ox - 76
      const ez = prison?.escapeExit?.z ?? oz + 40
      this._release(game, ex, ez, 'You shattered the cracked brick wall and slipped out by the moat!')
      return { ok: true, method }
    }

    if (norm === 'key') {
      this.hasKey = true
      if (prison) {
        prison.keyStolen = true
        prison.escapeMethod = 'key'
        if (prison.jailerKeyMesh) prison.jailerKeyMesh.visible = false
      }
      game?.sound?.play?.('clear')
      const ex = prison?.courtyardExit?.x ?? ox
      const ez = prison?.courtyardExit?.z ?? oz + 18
      this._release(game, ex, ez, 'You swiped the jailer\'s key, unlocked the cell, and slipped into the courtyard!')
      return { ok: true, method }
    }

    if (norm === 'pip') {
      const waitLeft = this.pipTimer > 0 ? this.pipTimer : 0
      if (waitLeft > 0) {
        const wait = Math.ceil(waitLeft)
        game?.say?.(`Hold on! Emul needs ${wait}s more to reach the cell with the lockpick.`, 3.5)
        return { ok: false, method, message: `Emul needs ${wait}s more.` }
      }
      if (prison) prison.escapeMethod = 'pip'
      game?.sound?.play?.('pip')
      this._release(game, ox - 10, oz + 24, 'Emul slid a lockpick through the bars — you\'re free!')
      return { ok: true, method }
    }

    if (norm === 'bail') {
      let paid = false
      if (typeof game?.economy?.spend === 'function' && game.economy.spend(BAIL_GOLD)) {
        paid = true
      } else if ((game?.shards ?? 0) >= BAIL_SHARDS) {
        game.shards -= BAIL_SHARDS
        paid = true
      }
      if (!paid) {
        game?.say?.(`Bail requires ${BAIL_GOLD} Gold or ${BAIL_SHARDS} Shards.`, 4)
        return { ok: false, method, message: 'Insufficient funds for bail.' }
      }
      if (prison) prison.escapeMethod = 'bail'
      game?.sound?.play?.('clear')
      const ex = prison?.courtyardExit?.x ?? ox
      const ez = prison?.courtyardExit?.z ?? oz + 22
      this._release(game, ex, ez, 'Bail paid! The Royal Guard clears your record and releases you.')
      return { ok: true, method }
    }

    return { ok: false, method, message: `Unknown escape method: ${method}` }
  }

  damageOfficers(pos, range, dmg, game) {
    if (!pos || range <= 0 || dmg <= 0 || this.officers.length === 0) return 0

    let hits = 0
    let aliveLeft = 0

    for (const o of this.officers) {
      if (!o.alive) continue
      const dx = o.x - pos.x
      const dy = o.y - (pos.y ?? o.y)
      const dz = o.z - pos.z
      const dist = Math.hypot(dx, dy, dz)

      if (dist <= range) {
        o.hp -= dmg
        o.flashTimer = 0.14
        hits++

        // Light knockback
        const inv = dist > 0.001 ? 1 / dist : 0
        o.x += dx * inv * 0.65
        o.z += dz * inv * 0.65

        if (o.hp <= 0) {
          o.alive = false
          if (o.mesh) this.group.remove(o.mesh)
          if (typeof game?.economy?.earn === 'function') {
            game.economy.earn(25)
          } else if (game) {
            game.shards = (game.shards ?? 0) + 2
          }
          game?.sound?.play?.('clear')
          continue
        }
      }
      aliveLeft++
    }

    if (this.state === 'WANTED' && this.officers.length > 0 && aliveLeft === 0) {
      this.state = 'CLEAR'
      this.stars = 0
      this.reason = ''
      this.banner = ''
      this.bannerTimer = 0
      this._clearOfficers()
      game?.say?.('You defeated the Royal Patrol Squad!', 4.5)
    }

    return hits
  }

  update(dt, time, game) {
    const step = Math.min(Math.max(dt || 0, 0), 0.1)

    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - step)
    }

    if (this.state === 'WANTED' && game?.pos) {
      // Auto-redeploy arresting squad if player teleported far away (> 75m)!
      let closest = Infinity
      for (const o of this.officers) {
        if (!o.alive) continue
        const d = Math.hypot(o.x - game.pos.x, o.z - game.pos.z)
        if (d < closest) closest = d
      }
      if (closest > 75) {
        this.relocateToPlayer(game)
      }
    }
    if (this.state === 'JAILED') {
      if (game?.prisonSystem?.imprisoned && Number.isFinite(game.prisonSystem.pipTimer)) {
        this.pipTimer = Math.min(this.pipTimer, game.prisonSystem.pipTimer)
      }
      if (this.pipTimer > 0) {
        this.pipTimer = Math.max(0, this.pipTimer - step)
        if (this.pipTimer === 0 && !this.pipReadyNotified) {
          this.pipReadyNotified = true
          game?.sound?.play?.('pip')
          game?.say?.('Psst! Emul is at the grate with a lockpick — use escape method "emul"!', 5)
        }
      } else if (!this.pipReadyNotified) {
        this.pipReadyNotified = true
        game?.sound?.play?.('pip')
        game?.say?.('Psst! Emul is at the grate with a lockpick — use escape method "emul"!', 5)
      }
      return
    }

    if (this.state !== 'WANTED' || !game?.pos) return
    if (game?.crimeSystem?.state === 'CAPTURING') return
    if (game.isIndoors) return

    const px = game.pos.x
    const py = game.pos.y
    const pz = game.pos.z
    const godMode = !!game.settings?.godMode
    const dodging = (game.a?.dodge ?? 0) > 0
    const guarding = (game.a?.guard ?? 0) > 0

    let nearby = 0

    for (let i = 0; i < this.officers.length; i++) {
      const o = this.officers[i]
      if (!o.alive) continue

      const monster=game.armyPatrol?.nearest(o.mesh.position)
      const dx=(monster?.root.position.x ?? px)-o.x
      const dz=(monster?.root.position.z ?? pz)-o.z
      const dist = Math.hypot(dx, dz)

      if (dist > 2.2) {
        const inv = 1 / dist
        o.x += dx * inv * o.speed * step
        o.z += dz * inv * o.speed * step
      }

      // Light peer separation so the squad keeps a perimeter feel
      for (let j = i + 1; j < this.officers.length; j++) {
        const other = this.officers[j]
        if (!other.alive) continue
        const sx = o.x - other.x
        const sz = o.z - other.z
        const sd = Math.hypot(sx, sz)
        if (sd > 0.001 && sd < 2.0) {
          const push = (2.0 - sd) * 0.5 * step * 4
          const sinv = 1 / sd
          o.x += sx * sinv * push
          o.z += sz * sinv * push
          other.x -= sx * sinv * push
          other.z -= sz * sinv * push
        }
      }

      o.y = safeGroundY(o.x, o.z, py)

      if (o.flashTimer > 0) {
        o.flashTimer = Math.max(0, o.flashTimer - step)
        const s = 1 + o.flashTimer * 0.7
        o.mesh.scale.set(s, s, s)
      } else {
        o.mesh.scale.set(1, 1, 1)
      }

      const bob = dist > 2.2 ? Math.abs(Math.sin(time * 8 + o.phase)) * 0.08 : 0
      o.mesh.position.set(o.x, o.y + bob, o.z)
      o.mesh.rotation.y = Math.atan2(dx,dz)
      if(monster){
        o.atkCooldown-=step
        if(dist<2.7 && o.atkCooldown<=0){
          game.armyPatrol.strike(game,monster,21,o)
          o.atkCooldown=1.15
        }
        continue
      }


      if (dist <= OFFICER_NEARBY_RANGE) nearby++

      if (dist <= OFFICER_ATTACK_RANGE) {
        o.atkCooldown -= step
        if (o.atkCooldown <= 0) {
          o.atkCooldown = 1.15 + Math.random() * 0.45
          if (!godMode && !dodging) {
            const dmg = guarding ? Math.max(2, Math.round(OFFICER_BASE_DMG * 0.3)) : OFFICER_BASE_DMG
            if (typeof game.hp === 'number') {
              game.hp = Math.max(0, game.hp - dmg)
            }
          }
        }
      }
    }

    const hp = game.hp ?? 0
    const maxHp = Math.max(1, game.maxHp ?? 120)
    if (hp <= 0 || (hp / maxHp < 0.15 && nearby >= 3)) {
      this.busted(game)
    }
  }

  dispose() {
    this._clearOfficers()
    this.scene?.remove?.(this.group)

    if (this._geos) {
      for (const geo of Object.values(this._geos)) geo?.dispose?.()
      this._geos = null
    }
    if (this._mats) {
      for (const mat of Object.values(this._mats)) mat?.dispose?.()
      this._mats = null
    }
  }
}
