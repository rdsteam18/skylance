import * as THREE from 'three'
import { ground } from '../world/terrain.js'

const MIN_OFFICERS = 12
const MAX_OFFICERS = 15
const RING_MIN = 24
const RING_MAX = 38
const NEARBY_RANGE = 4.5
const ATTACK_RANGE = 3.0
const BASE_DMG = 10
const OFFICER_MAX_HP = 130
const SLOW_MO_DURATION = 1.6
const SLOW_MO_SCALE = 0.25
const DRAG_STAGE1_END = 1.5
const DRAG_STAGE2_END = 5.5
const DRAG_STAGE3_END = 7.0
const BUSTED_BANNER = 'BUSTED — ARRESTED BY THE ROYAL ARMY'

const PIP_CALLOUTS = {
  npc: 'EMUL: "Whoa, Kestrel! You struck a citizen! Five-star alarm — 12 to 15 Royal Army officers are closing in! RUN!"',
  soldier: 'EMUL: "Kestrel, no! That was a Royal soldier! The brass bells are ringing — a full ambush squad is swarming us!"',
  guard: 'EMUL: "Alarm tripped! The Royal Guard sounded every horn in the bastion — ambush squad inbound!"',
  theft: 'EMUL: "Busted stealing! Every guard in the district just locked onto us — brace for an ambush!"',
}

function safeGroundY(x, z, fallback = 0) {
  try {
    const y = ground(x, z)
    return Number.isFinite(y) ? y : fallback
  } catch {
    return fallback
  }
}

function randomAmbushCount() {
  return MIN_OFFICERS + Math.floor(Math.random() * (MAX_OFFICERS - MIN_OFFICERS + 1))
}

function releaseControls(game) {
  if (!game) return
  game.mobileHud?.releaseAll?.()
  game.input?.clear?.()
  game.input?._resetTouch?.()
  if (game.input) game.input.attackHeld = false
  if (game.a) game.a.guard = 0
}

function resetHeroPose(game) {
  const root = game?.hero?.hunter?.root || game?.hero?.root
  if (root) root.rotation.x = 0
}

/**
 * Coordinates the repeatable Crime -> Manhunt -> Capture -> Clear loop.
 * Wraps `game.lawSystem` when present, or runs a standalone 12-15 officer
 * ambush squad when absent. Uses zero external URLs and zero PointLights.
 */
export class CrimeAndArrestSystem {
  state = 'CLEAR' // 'CLEAR' | 'MANHUNT' | 'CAPTURING' | 'CAPTURED'
  stars = 0
  maxStars = 5
  flashPhase = 0
  flashOn = false
  source = ''
  ambushCount = 0
  nearbyOfficers = 0
  captureCount = 0
  banner = ''
  bannerTimer = 0
  slowMoTimer = 0
  timeScale = 1
  officers = []

  constructor(scene = null) {
    this.scene = scene || null
    this.group = new THREE.Group()
    this.group.name = 'crime-arrest-ambush'
    this.scene?.add?.(this.group)

    this._geos = null
    this._mats = null
    this._ownsSquad = false
    this._captureFinalized = false
  }

  _ensureAssets() {
    if (this._geos && this._mats) return

    this._geos = {
      body: new THREE.BoxGeometry(0.66, 0.78, 0.36),
      legs: new THREE.BoxGeometry(0.5, 0.72, 0.28),
      head: new THREE.SphereGeometry(0.24, 10, 8),
      helm: new THREE.SphereGeometry(0.27, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.62),
      crest: new THREE.BoxGeometry(0.08, 0.18, 0.32),
      shield: new THREE.BoxGeometry(0.44, 0.66, 0.08),
      spear: new THREE.CylinderGeometry(0.032, 0.032, 2.2, 6),
      hpBg: new THREE.PlaneGeometry(0.84, 0.12),
      hpFill: new THREE.PlaneGeometry(0.78, 0.07),
    }

    this._mats = {
      navy: new THREE.MeshStandardMaterial({ color: 0x162447, roughness: 0.6, metalness: 0.2 }),
      dark: new THREE.MeshStandardMaterial({ color: 0x1e222b, roughness: 0.72, metalness: 0.25 }),
      steel: new THREE.MeshStandardMaterial({ color: 0xb6bec8, roughness: 0.28, metalness: 0.82 }),
      crimson: new THREE.MeshStandardMaterial({ color: 0x9e1b24, roughness: 0.85, metalness: 0.05 }),
      skin: new THREE.MeshStandardMaterial({ color: 0xd2a684, roughness: 0.8, metalness: 0.0 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.32, metalness: 0.85 }),
      hpBg: new THREE.MeshBasicMaterial({ color: 0x11161d, side: THREE.DoubleSide }),
      hpFill: new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide }),
    }
  }

  _buildStandaloneOfficer() {
    this._ensureAssets()
    const g = this._geos
    const m = this._mats
    const root = new THREE.Group()

    const legs = new THREE.Mesh(g.legs, m.dark)
    legs.position.y = 0.36
    root.add(legs)

    const body = new THREE.Mesh(g.body, m.navy)
    body.position.y = 1.1
    root.add(body)

    const head = new THREE.Mesh(g.head, m.skin)
    head.position.y = 1.72
    root.add(head)

    const helm = new THREE.Mesh(g.helm, m.steel)
    helm.position.y = 1.78
    root.add(helm)

    const crest = new THREE.Mesh(g.crest, m.crimson)
    crest.position.set(0, 2.02, 0)
    root.add(crest)

    const shield = new THREE.Mesh(g.shield, m.gold)
    shield.position.set(-0.4, 1.06, 0.18)
    shield.rotation.y = 0.2
    root.add(shield)

    const spear = new THREE.Mesh(g.spear, m.steel)
    spear.position.set(0.4, 1.32, 0.16)
    spear.rotation.x = 0.18
    root.add(spear)

    // Floating World-Space HP Bar (shown once damaged)
    const hpBar = new THREE.Group()
    hpBar.position.set(0, 2.38, 0)
    hpBar.visible = false
    const bg = new THREE.Mesh(g.hpBg, m.hpBg)
    const fill = new THREE.Mesh(g.hpFill, m.hpFill)
    fill.position.z = 0.01
    hpBar.add(bg, fill)
    hpBar.userData.fill = fill
    root.add(hpBar)
    root.userData.hpBar = hpBar

    return root
  }

  _clearStandaloneSquad() {
    for (const o of this.officers) {
      if (o.mesh) this.group.remove(o.mesh)
    }
    this.officers.length = 0
    this._ownsSquad = false
  }

  _spawnStandaloneSquad(originPos, count) {
    this._clearStandaloneSquad()
    const cx = originPos?.x ?? 0
    const cy = originPos?.y ?? 0
    const cz = originPos?.z ?? 0
    const baseAngle = Math.random() * Math.PI * 2

    for (let i = 0; i < count; i++) {
      const ang = baseAngle + (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.22
      const radius = RING_MIN + Math.random() * (RING_MAX - RING_MIN)
      const x = cx + Math.cos(ang) * radius
      const z = cz + Math.sin(ang) * radius
      const y = safeGroundY(x, z, cy)

      const mesh = this._buildStandaloneOfficer()
      mesh.position.set(x, y, z)
      mesh.rotation.y = Math.atan2(cx - x, cz - z)
      this.group.add(mesh)

      const o = {
        mesh,
        x,
        y,
        z,
        hp: OFFICER_MAX_HP,
        maxHp: OFFICER_MAX_HP,
        speed: 5.2 + Math.random() * 1.4,
        atkCooldown: 0.6 + Math.random() * 0.8,
        alive: true,
        phase: Math.random() * Math.PI * 2,
      }
      this.officers.push(o)
      this._registerOfficer(o)
    }
    this._ownsSquad = true
  }

  _topUpLawSquad(law, originPos, targetCount) {
    if (!law || !Array.isArray(law.officers) || typeof law._buildOfficerMesh !== 'function') return
    const alive = law.officers.filter((o) => o?.alive).length
    const missing = targetCount - alive
    if (missing <= 0) return

    const cx = originPos?.x ?? 0
    const cy = originPos?.y ?? 0
    const cz = originPos?.z ?? 0

    for (let i = 0; i < missing; i++) {
      const ang = Math.random() * Math.PI * 2
      const radius = RING_MIN + Math.random() * (RING_MAX - RING_MIN)
      const x = cx + Math.cos(ang) * radius
      const z = cz + Math.sin(ang) * radius
      const y = safeGroundY(x, z, cy)

      const mesh = law._buildOfficerMesh()
      mesh.position.set(x, y, z)
      mesh.rotation.y = Math.atan2(cx - x, cz - z)
      law.group?.add?.(mesh)

      law.officers.push({
        mesh,
        x,
        y,
        z,
        hp: OFFICER_MAX_HP,
        maxHp: OFFICER_MAX_HP,
        speed: 5.2 + Math.random() * 1.4,
        atkCooldown: 0.6 + Math.random() * 0.8,
        alive: true,
        flashTimer: 0,
        phase: Math.random() * Math.PI * 2,
      })
    }
  }

  _ringBrassAlarm(game) {
    const sound = game?.sound
    if (!sound) return
    sound.play?.('bell')
    // Extra brass harmonic chime layered safely if WebAudio tone() is exposed
    if (typeof sound.tone === 'function') {
      sound.tone(587.33, 582, 0.9, 0.14, 'sawtooth', 0.0)
      sound.tone(880, 872, 0.85, 0.11, 'triangle', 0.08)
      sound.tone(587.33, 582, 0.95, 0.13, 'sawtooth', 0.36)
      sound.tone(1174.66, 1160, 0.75, 0.08, 'sine', 0.42)
    }
  }

  _getActiveOfficers(game) {
    if (Array.isArray(game?.lawSystem?.officers) && game.lawSystem.officers.length > 0) {
      return game.lawSystem.officers
    }
    return this.officers
  }

  _countNearbyOfficers(game) {
    const pos = game?.pos
    if (!pos) return 0
    const list = this._getActiveOfficers(game)
    let count = 0
    for (const o of list) {
      if (!o?.alive) continue
      const dx = (o.x ?? o.mesh?.position?.x ?? 0) - pos.x
      const dz = (o.z ?? o.mesh?.position?.z ?? 0) - pos.z
      if (Math.hypot(dx, dz) <= NEARBY_RANGE) count++
    }
    return count
  }

  _syncKarmaHud(flash) {
    if (typeof document === 'undefined') return
    const el = document.getElementById('karma')
    if (!el) return

    if (this.state === 'MANHUNT') {
      el.hidden = false
      const stars = '★'.repeat(this.maxStars)
      el.textContent = flash ? `${stars} MANHUNT` : `☆☆☆☆☆ MANHUNT`
      el.style.opacity = flash ? '1' : '0.45'
      el.style.color = flash ? '#ff3b30' : '#ffd166'
    } else if (this.state === 'CAPTURING') {
      el.hidden = false
      el.textContent = BUSTED_BANNER
      el.style.opacity = '1'
      el.style.color = '#ff3b30'
    } else {
      el.style.opacity = ''
      el.style.color = ''
    }
  }

  /**
   * Triggers a 5-star crime alarm, brass bell, panicked Emul callout,
   * and a 12-15 officer ambush squad.
   */
  triggerCrime(game, source = 'npc') {
    const targetCount = randomAmbushCount()
    this.state = 'MANHUNT'
    this.stars = this.maxStars
    this.source = source
    this.ambushCount = targetCount
    this.flashPhase = 0
    this.flashOn = true
    this.slowMoTimer = 0
    this.timeScale = 1
    this._captureFinalized = false
    this._dragElapsed = 0
    this.dragStage = null
    resetHeroPose(game)
    this.banner = 'WANTED — 5 STARS · ROYAL ARMY AMBUSH'
    this.bannerTimer = 5.5

    if (game) {
      game.karma = this.maxStars
      game.toast = this.banner
      game.toastTime = 4.5
    }

    this._ringBrassAlarm(game)

    const callout =
      PIP_CALLOUTS[source] ||
      `EMUL: "Alarm triggered (${source})! Five flashing stars — ${targetCount} Royal Army officers are ambushing us!"`
    game?.say?.(callout, 6.5)

    const law = game?.lawSystem
    if (law) {
      this._clearStandaloneSquad()
      if (law.state !== 'WANTED' || !law.officers?.some((o) => o?.alive)) {
        if (typeof law.triggerCrime === 'function') {
          law.triggerCrime(game, source)
        }
      }
      this._topUpLawSquad(law, game?.pos, targetCount)
      if (Array.isArray(law.officers)) {
        this.ambushCount = Math.min(
          MAX_OFFICERS,
          Math.max(MIN_OFFICERS, law.officers.filter((o) => o?.alive).length),
        )
      }
    } else {
      this._spawnStandaloneSquad(game?.pos, targetCount)
    }

    this._syncKarmaHud(true)
    return this.ambushCount
  }

  /**
   * Triggers slow-mo capture when HP <= 0 or (HP < 15% and >=3 officers nearby).
   * Pass `immediate = true` to finalize imprisonment synchronously.
   */
  checkCapture(game, immediate = false) {
    if (this.state === 'CAPTURING') {
      if (immediate) this._completeCapture(game)
      return true
    }
    if (this.state !== 'MANHUNT') return false

    const hp = game?.hp ?? 0
    const maxHp = Math.max(1, game?.maxHp ?? 120)
    const nearby = this._countNearbyOfficers(game)
    this.nearbyOfficers = nearby

    const shouldCapture = hp <= 0 || (hp / maxHp < 0.15 && nearby >= 3)
    if (!shouldCapture) return false

    this.state = 'CAPTURING'
    this.slowMoTimer = immediate ? 0 : SLOW_MO_DURATION
    this.timeScale = SLOW_MO_SCALE
    this.captureCount++
    this._captureFinalized = false
    this._dragElapsed = 0
    this.dragStage = null
    this.banner = BUSTED_BANNER
    this.bannerTimer = 6.5

    releaseControls(game)

    if (game) {
      game.toast = BUSTED_BANNER
      game.toastTime = 5.5
    }

    this._ringBrassAlarm(game)
    game?.say?.(BUSTED_BANNER, 4.5)
    this._syncKarmaHud(true)

    if (immediate) {
      this._completeCapture(game)
    }
    return true
  }

  _completeCapture(game) {
    if (this._captureFinalized) return
    this._captureFinalized = true
    this.state = 'CAPTURED'
    this.stars = 0
    this.timeScale = 1
    this.slowMoTimer = 0
    this._dragElapsed = 0
    this.dragStage = null
    this._clearStandaloneSquad()
    resetHeroPose(game)
    releaseControls(game)

    if (game) {
      game.karma = 0
    }

    if (typeof game?.prisonSystem?.imprison === 'function') {
      game.prisonSystem.imprison(game)
      if (game?.lawSystem) {
        game.lawSystem.state = 'JAILED'
        game.lawSystem.stars = 0
        game.lawSystem._clearOfficers?.()
      }
    } else if (typeof game?.lawSystem?.busted === 'function') {
      game.lawSystem.busted(game)
    } else if (game) {
      // Standalone fallback so the loop can cleanly reset and repeat
      if (game.maxHp != null) game.hp = game.maxHp
      this.clear(game, 'Released by the Royal Army after brief detention.')
    }

    this._syncKarmaHud(false)
  }

  clear(game, message = '') {
    const wasCapturedFlow = this.state === 'CAPTURING' || this.state === 'CAPTURED'
    this.state = 'CLEAR'
    this.stars = 0
    this.source = ''
    this.ambushCount = 0
    this.nearbyOfficers = 0
    this.banner = ''
    this.bannerTimer = 0
    this.slowMoTimer = 0
    this.timeScale = 1
    this.flashOn = false
    this._captureFinalized = false
    this._dragElapsed = 0
    this.dragStage = null
    this._clearStandaloneSquad()

    if (wasCapturedFlow) {
      resetHeroPose(game)
      releaseControls(game)
    }

    if (game) {
      game.karma = 0
    }
    if (message) {
      game?.say?.(message, 4.5)
    }
    this._syncKarmaHud(false)
  }

  damageOfficers(pos, range, dmg, game) {
    if (game?.lawSystem?.damageOfficers) {
      return game.lawSystem.damageOfficers(pos, range, dmg, game)
    }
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
        hits++
        if (o.hp <= 0) {
          o.alive = false
          if (o.mesh) this.group.remove(o.mesh)
          continue
        }
      }
      aliveLeft++
    }

    if (this.state === 'MANHUNT' && this.officers.length > 0 && aliveLeft === 0) {
      game?.economy?.earn?.(150, game, 'Ambush squad defeated')
      if (game) game.shards = (game.shards || 0) + 20
      this.clear(game, 'EMUL: "You defeated the entire squad! +150 Gold, +20 Shards! Heat cleared!"')
    }
    return hits
  }

  _registerOfficer(o) {
    const reg = this._activeGame?.combatRegistry
    if (!reg?.register) return
    reg.register({
      kind: 'arrest_officer',
      radius: 0.72,
      isAlive: () => o.alive,
      getPos: () => o.mesh.position,
      takeDamage: ({ amount, hitPoint, game: g }) => {
        if (!o.alive) return
        o.hp -= amount
        const bar = o.mesh?.userData?.hpBar
        if (bar) {
          bar.visible = true
          const ratio = Math.max(0.02, o.hp / o.maxHp)
          bar.userData.fill.scale.x = ratio
          bar.userData.fill.position.x = -0.39 * (1 - ratio)
        }
        g?.sound?.play?.('hit')
        g?.dmgPopup?.(hitPoint, String(Math.round(amount)), 'hit')
        if (o.hp <= 0) {
          o.alive = false
          if (o.mesh) this.group.remove(o.mesh)
          if (this.state === 'MANHUNT' && this.officers.every((x) => !x.alive)) {
            g?.economy?.earn?.(150, g, 'Ambush squad defeated')
            if (g) g.shards = (g.shards || 0) + 20
            this.clear(g, 'EMUL: "You defeated the entire squad! +150 Gold, +20 Shards!"')
          }
        }
      },
    })
  }

  _updateStandaloneSquad(dt, time, game) {
    if (!this._ownsSquad || !game?.pos || game.isIndoors) return

    const px = game.pos.x
    const py = game.pos.y
    const pz = game.pos.z
    const godMode = !!game.settings?.godMode
    const dodging = (game.a?.dodge ?? 0) > 0
    const guarding = (game.a?.guard ?? 0) > 0
    let aliveCount = 0

    for (let i = 0; i < this.officers.length; i++) {
      const o = this.officers[i]
      if (!o.alive) continue
      aliveCount++

      const monster=game.armyPatrol?.nearest(o.mesh.position)
      const dx=(monster?.root.position.x ?? px)-o.x
      const dz=(monster?.root.position.z ?? pz)-o.z
      const dist = Math.hypot(dx, dz)

      if (dist > 2.2) {
        const inv = 1 / dist
        o.x += dx * inv * o.speed * dt
        o.z += dz * inv * o.speed * dt
      }

      for (let j = i + 1; j < this.officers.length; j++) {
        const other = this.officers[j]
        if (!other.alive) continue
        const sx = o.x - other.x
        const sz = o.z - other.z
        const sd = Math.hypot(sx, sz)
        if (sd > 0.001 && sd < 2.0) {
          const push = (2.0 - sd) * 0.5 * dt * 4
          const sinv = 1 / sd
          o.x += sx * sinv * push
          o.z += sz * sinv * push
          other.x -= sx * sinv * push
          other.z -= sz * sinv * push
        }
      }

      o.y = safeGroundY(o.x, o.z, py)
      const bob = dist > 2.2 ? Math.abs(Math.sin(time * 8 + o.phase)) * 0.08 : 0
      o.mesh.position.set(o.x, o.y + bob, o.z)
      o.mesh.rotation.y = Math.atan2(dx, dz)
      const hpBar = o.mesh?.userData?.hpBar
      if (hpBar?.visible && game?.cam?.camera) hpBar.lookAt(game.cam.camera.position)
      if(monster){
        o.atkCooldown-=dt
        if(dist<2.7 && o.atkCooldown<=0){
          game.armyPatrol.strike(game,monster,21,o)
          o.atkCooldown=1.15
        }
        continue
      }


      if (dist <= ATTACK_RANGE) {
        o.atkCooldown -= dt
        if (o.atkCooldown <= 0) {
          o.atkCooldown = 1.15 + Math.random() * 0.45
          if (!godMode && !dodging && typeof game.hp === 'number') {
            const dmg = guarding ? Math.max(2, Math.round(BASE_DMG * 0.3)) : BASE_DMG
            game.hp = Math.max(0, game.hp - dmg)
          }
        }
      }
    }

    if (aliveCount === 0 && this.state === 'MANHUNT') {
      this.clear(game, 'EMUL: "You routed the Royal Army ambush! Wanted level cleared."')
    }
  }

  update(dt, time, game) {
    this._activeGame = game
    const step = Math.min(Math.max(dt || 0, 0), 0.1)

    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - step)
    }

    if (this.state === 'CAPTURING') {
      // 3-Stage Physical Capture & Two-Officer Drag-to-Jail Sequence
      this._dragElapsed = (this._dragElapsed || 0) + step
      this.slowMoTimer = Math.max(0, this.slowMoTimer - step)
      this._syncKarmaHud(true)
      const pPos = game?.pos
      const root = game?.hero?.hunter?.root || game?.hero?.root
      if (this._dragElapsed < DRAG_STAGE1_END) {
        // Stage 1 — Subdued / Kneeling Capture (1.5s)
        this.dragStage = 'subdued'
        if (root) root.rotation.x = Math.min(0.42, (this._dragElapsed / DRAG_STAGE1_END) * 0.42)
      } else if (this._dragElapsed < DRAG_STAGE2_END) {
        // Stage 2 — Two-Officer Physical Drag March (4.0s)
        if (this.dragStage !== 'drag') {
          this.dragStage = 'drag'
          game?.say?.('Emul: "Hang on! They’re dragging you toward Bastion Prison! Look for a loose wall or key inside!"', 4.5)
        }
        if (pPos) {
          const prison = game?.prisonSystem?.origin || { x: -220, z: -220 }
          const tx = prison.x - 27,
            tz = prison.z + 8
          const dx = tx - pPos.x,
            dz = tz - pPos.z
          const d = Math.hypot(dx, dz) || 1
          const marchSpd = Math.min(4.8, d * 0.85)
          const nx = pPos.x + (dx / d) * marchSpd * step
          const nz = pPos.z + (dz / d) * marchSpd * step
          const ny = safeGroundY(nx, nz, pPos.y)
          pPos.set(nx, ny, nz)
          game?.state?.relocate?.(pPos)
          if (root) root.rotation.x = 0.49 // ~28 deg slumped forward
          const escorts = this._getActiveOfficers(game).filter((o) => o?.alive).slice(0, 2)
          const yaw = Math.atan2(dx, dz)
          const rightX = Math.cos(yaw),
            rightZ = -Math.sin(yaw)
          escorts.forEach((e, idx) => {
            const side = idx === 0 ? -0.75 : 0.75
            e.x = nx + rightX * side
            e.z = nz + rightZ * side
            e.y = safeGroundY(e.x, e.z, ny)
            if (e.mesh) {
              e.mesh.position.set(e.x, e.y + Math.abs(Math.sin(time * 9 + idx)) * 0.06, e.z)
              e.mesh.rotation.y = yaw
            }
          })
        }
      } else if (this._dragElapsed < DRAG_STAGE3_END) {
        // Stage 3 — Tossed into open cell & Iron Door swung shut (90° hinge)
        if (this.dragStage !== 'cell_lock') {
          this.dragStage = 'cell_lock'
          if (root) root.rotation.x = 0
          game?.sound?.play?.('clang')
          this._completeCapture(game)
          if (game?.prisonSystem) {
            game.prisonSystem.doorOpen = false
            game.prisonSystem.doorTargetAngle = 0
          }
        }
      } else {
        this._dragElapsed = 0
        this.dragStage = null
        if (root) root.rotation.x = 0
        this._completeCapture(game)
      }
      return
    }

    if (this.state === 'CAPTURED') {
      const stillJailed =
        game?.prisonSystem?.state === 'JAILED' ||
        game?.prisonSystem?.imprisoned === true ||
        game?.lawSystem?.state === 'JAILED'
      if (!stillJailed) {
        this.clear(game)
      }
      return
    }

    if (this.state === 'CLEAR') {
      this.timeScale = 1
      this.slowMoTimer = 0
      // Sync if lawSystem started a wanted state externally
      if (game?.lawSystem?.state === 'WANTED') {
        this.triggerCrime(game, game.lawSystem.reason || 'npc')
      }
      return
    }

    // state === 'MANHUNT'
    this.flashPhase += step * 10
    this.flashOn = Math.sin(this.flashPhase) >= 0
    this._syncKarmaHud(this.flashOn)

    const law = game?.lawSystem
    if (law) {
      if (law.state === 'JAILED') {
        this.state = 'CAPTURED'
        this.stars = 0
        this.timeScale = 1
        this.slowMoTimer = 0
        this._dragElapsed = 0
        this.dragStage = null
        this._captureFinalized = true
        this._clearStandaloneSquad()
        resetHeroPose(game)
        releaseControls(game)
        this._syncKarmaHud(false)
        return
      }
      if (law.state === 'CLEAR') {
        this.clear(game)
        return
      }
    } else {
      this._updateStandaloneSquad(step, time, game)
    }

    this.checkCapture(game)
  }

  dispose() {
    this.timeScale = 1
    this.slowMoTimer = 0
    this._dragElapsed = 0
    this.dragStage = null
    this._clearStandaloneSquad()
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
