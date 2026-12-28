import * as T from 'three'
import {
  V,
  PI,
  TAU,
  cos,
  sin,
  clamp,
  min,
  max,
  damp,
  turn,
  abs,
  hypot,
  distance,
  ring,
  glow,
  group,
  gem,
} from './kit.js'
import { GameState, Mode } from '../stability/state.mjs'
import {
  bounds,
  spawn,
  stable,
  garage,
  ramp,
  arena,
  road,
  sites,
  track,
  trackM,
  coast,
} from '../world/layout.js'
import { ground, floorAt } from '../world/terrain.js'
import { horse, vehicle, train, traffic, villagers } from '../entities/rides.js'
import { rabbit, sentinel } from '../entities/actors.js'
import { createHunterAdapter, MOVE_DATA, ALL_EMOTES } from '../entities/HunterAdapter.js'
export { ALL_EMOTES }
import { effects } from '../entities/effects.js'
import { CameraRig } from './input.js'
export const kits = ['Twin-Blade Striker', 'Mounted Lancer', 'Martial Brawler']
const key = 'skylance:ironrail:v1'
export function load() {
  try {
    const s = JSON.parse(localStorage.getItem(key))
    if (
      s &&
      Array.isArray(s.pos) &&
      s.pos.length === 3 &&
      s.pos.every(Number.isFinite) &&
      Number.isInteger(s.step) &&
      s.step >= 0 &&
      s.step <= 4 &&
      Array.isArray(s.done)
    )
      return s
  } catch {}
  return null
}
const prompts = [
  'Mount a horse at Firstia Stables',
  'Drive a rally car or bike',
  'Board the Iron Rail',
  'Defeat the Tombguard',
  'Explore the frontier',
]
const tips = [
  'The stables are just past the gate. Let’s find a horse!',
  'Ride across the plains. We’ll need wheels at the garage.',
  'Race the train to the crossing and board the rear car!',
  'The Tombguard is winding up. Parry when it strikes!',
  'The Vorpal Core is ours! Let’s check the map for bounties.',
]
export class Game {
  pos = spawn.clone()
  yaw = 0
  time = 0
  saveClock = 0
  view = 'play'
  cameraMode = 'free' // 'free' | 'fps'
  panel = ''
  danger = 0
  toast = ''
  toastTime = 0
  waypoint = null
  cam = new CameraRig()
  hp = 120
  stamina = 100
  vy = 0
  coyote = 0
  jumpBuffer = 0
  done = []
  unlocked = []
  shards = 0
  core = 0
  parts = { wolfFang: 0, crystalCore: 0, rawMeat: 0 }
  upgrades = { blade: 0, vitality: 0, stamina: 0 }
  ambientTimer = 3
  karma = 0
  karmaTimer = 0
  hitStop = 0
  ride = null
  race = null
  hint = ''
  steer = 0
  velocity = V()
  a = {
    speed: 0,
    air: false,
    swimming: false,
    wading: false,
    dodge: 0,
    attack: 0,
    guard: 0,
    combo: 0,
    emote: '',
    emoteTime: 0,
    kit: 0,
    souls: 0,
    look: 0,
    mount: null,
  }
  constructor(scene, blocks, bridges, sound, outpost, settings) {
    Object.assign(this, { scene, blocks, bridges, sound, outpost, settings })
    const save = load()
    this.state = new GameState({ checkpoint: save?.step || 0, hud: {} })
    this.hero = createHunterAdapter(scene, { envMap: scene.environment, qualityTier: 'medium' })
    this.pip = rabbit(scene)
    this.fx = effects(scene, bridges.physics, sound)
    this.rides = [horse(scene), vehicle(scene), vehicle(scene, true)]
    this.train = train(scene)
    this.cars = traffic(scene)
    this.crowd = villagers(scene)
    this.enemies = [arena, V(39, 0, 24)].map((v, i) => ({
      ...sentinel(scene, i === 1),
      elite: i === 1,
      home: v.clone(),
      hp: i ? 88 : 212,
      max: i ? 88 : 212,
      stagger: 0,
      phase: 'wait',
      timer: 0,
    }))
    for (let e of this.enemies) e.root.position.copy(e.home)
    this.gate = ring(scene, glow(0xffb42b, 2), 0, 0, 0, 3, 0.082, 48)
    this.gate.visible = false
    this.markers = sites.map((s) => {
      const g = group(scene, s.x, floorAt(s.x, s.z) + 1.64, s.z)
      gem(g, glow(0x37ffed), 0, 0, 0, 0.149, 0.385, 0.149)
      ring(g, glow(0x81fff1), 0, 0, 0, 0.56, 0.028)
      return g
    })
    this.state.bus.on('change', ({ current, action }) => {
      this.a.mount = current.mountId
      if (action === 'checkpoint') {
        this.sound.play('clear')
        this.say(tips[current.checkpoint])
        this.save()
      }
    })
    this.pip.root.position.copy(this.pos).add(V(1.31, 0, 0.41))
    this.restore(save)
  }
  get step() {
    return this.state.current.checkpoint
  }
  get aboard() {
    return this.a.mount === 'train'
  }
  get paused() {
    return !!this.panel || this.view === 'photo'
  }
  get maxHp() {
    return 120 + this.a.souls * 20 + (this.upgrades?.vitality || 0) * 25
  }
  dmgPopup(worldPos, text, kind = 'hit') {
    this.polish?.popup?.(worldPos, text, kind)
  }
  get goal() {
    if (this.race) return this.race.target
    if (this.missionDirector?.act === 2 && this.missionDirector.target) return this.missionDirector.target
    if (this.step === 0) return this.rides[0].root.position
    if (this.step === 1) return this.rides[1].root.position
    if (this.step === 2) return ramp
    if (this.step === 3) return this.aboard ? track(this.train.m - 4) : this.enemies[0].root.position
    return this.waypoint
  }
  get objective() {
    if (this.race) return this.race.name + '  ·  ' + Math.ceil(this.race.timer) + 's'
    if (this.aboard)
      return this.train.roof > 6
        ? 'Reach the front engine'
        : this.train.parked
          ? 'Exit at the ruins'
          : 'Ride to the Ancient Ruins'
    return prompts[this.step]
  }
  get dialogue() {
    if (this.toastTime > 0) return this.toast
    if (this.aboard)
      return this.train.roof > 6
        ? 'Move forward across the rooftops to the engine!'
        : this.train.parked
          ? 'We’re here. Step off and head west to the arena.'
          : 'Hold on tight. Next stop, the Ancient Ruins!'
    if (this.view === 'drone') return 'Fly over the bridge overlook above 18 m to scan it.'
    if (this.race)
      return this.race.id === 'smash'
        ? 'Break all six cursed targets before time runs out.'
        : 'Stay inside the gold rings. Keep going!'
    return tips[this.step]
  }
  get region() {
    const { x, z } = this.pos
    return z < -318
      ? 'Ancient Ruins'
      : z < -232
        ? 'Railway Bridge'
        : x > 75
          ? 'Coastal Road'
          : z < -47
            ? 'Highway Outpost'
            : z < 42 || abs(x) > 34
              ? 'Golden Plains'
              : 'Firstia Outpost'
  }
  say(text, seconds = 4) {
    this.toast = text
    this.toastTime = seconds
    this.sound.play('pip')
  }
  save() {
    if (this.resetting) return
    const s = {
      pos: this.pos.toArray(),
      yaw: this.yaw,
      step: this.step,
      mount: this.a.mount,
      train: [this.train.m, this.train.roof],
      rides: this.rides.map((o) => [...o.root.position.toArray(), o.root.rotation.y]),
      done: this.done,
      unlocked: this.unlocked,
      shards: this.shards,
      core: this.core,
      souls: this.a.souls,
      kit: this.a.kit,
      hp: this.hp,
      food: this.loot?.foodCount ?? 2,
      looted: this.loot ? [...this.loot.lootedIds] : [],
      parts: this.parts,
      upgrades: this.upgrades,
      mission: this.missionDirector?.serialize?.() || null,
      weapon: this.weapons?.current?.id || 'sabres',
      settings: this.settings,
    }
    try {
      localStorage.setItem(key, JSON.stringify(s))
    } catch {
      this.noSave = true
    }
  }
  restore(s) {
    if (!s) return
    this.pos.fromArray(s.pos)
    this.pos.y = floorAt(this.pos.x, this.pos.z)
    this.yaw = s.yaw || 0
    this.done = s.done
    this.shards = s.shards || 0
    this.core = s.core || 0
    this.unlocked = s.unlocked || []
    this.a.souls = s.souls || 0
    this.a.kit = s.kit || 0
    this.hp = clamp(s.hp || 120, 1, this.maxHp)
    if (s.parts && typeof s.parts === 'object') {
      this.parts = { ...(this.parts || {}), ...s.parts }
    }
    if (s.upgrades && typeof s.upgrades === 'object') {
      this.upgrades = { ...(this.upgrades || {}), ...s.upgrades }
    }
    s.rides?.forEach((p, i) => {
      this.rides[i].root.position.fromArray(p)
      this.rides[i].root.rotation.y = p[3]
    })
    if (s.train) [this.train.m, this.train.roof] = s.train
    if (s.mount === 'train') this.state.mount(Mode.TRAIN, 'train')
    else if (s.mount) {
      this.ride = this.rides.find((o) => o.id === s.mount)
      if (this.ride) this.state.mount(Mode[s.mount.toUpperCase()], s.mount)
    }
    this.pip.root.position.copy(this.pos).add(V(1.3, 0, 0))
  }
  reset() {
    this.resetting = true
    try {
      localStorage.removeItem(key)
    } catch {}
    location.reload()
  }
  teleport(name) {
    if (name === 'Showroom Fleet') {
      this.panel = ''
      this.view = 'play'
      this.ride = null
      this.boarding = null
      const dest = V(4, floorAt(4, -52) + 0.35, -52)
      this.state.relocate(dest)
      this.pos.copy(dest)
      this.yaw = this.input.yaw = -0.65
      this.cam.snap = true
      this.say('AAA Showroom Fleet: Widebody V10, 4×4 Expedition SUV & Frontier Pickup!', 4.5)
      return
    }
    if (name === 'Unstuck Player') {
      this.unstuck()
      return
    }
    if (name === 'Castle Gatehouse') {
      this.panel = ''
      this.view = 'play'
      this.ride = null
      this.boarding = null
      const cx = this.castle?.origin?.x ?? -220
      const cz = (this.castle?.origin?.z ?? -220) + 74
      const dest = V(cx, floorAt(cx, cz) + 0.35, cz)
      this.state.relocate(dest)
      this.pos.copy(dest)
      this.yaw = this.input.yaw = 0
      this.cam.snap = true
      this.say('Castle Stage 1: Walk across the drawbridge into the courtyard & Throne Hall!', 4.5)
      return
    }
    if (name === 'Ashfall Valley') {
      this.panel = ''
      this.view = 'play'
      this.ride = null
      this.boarding = null
      const dest = V(-380, floorAt(-380, -134) + 0.3, -134)
      this.state.relocate(dest)
      this.pos.copy(dest)
      this.cam.snap = true
      this.say('Ashfall Cursed Valley · Touch the crimson altar with [F] to start the war!', 4.8)
      return
    }
    if (name === 'Your House (Village)') {
      this.panel = ''
      this.view = 'play'
      this.ride = null
      this.boarding = null
      const dest = V(-220, floorAt(-220, -82) + 0.3, -82)
      this.state.relocate(dest)
      this.pos.copy(dest)
      this.cam.snap = true
      this.say('Your House · Walk to the front porch and press [F] to visit your room.', 4.5)
      return
    }
    if (name === 'Act 2: Aetherwind') {
      this.panel = ''
      this.view = 'play'
      this.ride = null
      this.boarding = null
      this.missionDirector?.jumpTo?.(1, this)
      return
    }
    if (name === 'Act 2: Sea Shrine Boss') {
      this.panel = ''
      this.view = 'play'
      this.ride = null
      this.boarding = null
      this.missionDirector?.jumpTo?.(4, this)
      return
    }
    if (name === 'Act 3: Citadel Breach') {
      this.panel = ''
      this.view = 'play'
      this.ride = null
      this.boarding = null
      this.missionDirector?.jumpToAct3?.(3, this)
      return
    }
    if (name === 'Act 3: Final Boss (Lycagon)') {
      this.panel = ''
      this.view = 'play'
      this.ride = null
      this.boarding = null
      this.missionDirector?.jumpToAct3?.(5, this)
      return
    }
    const dest = { Outpost: spawn, Stables: stable, Highway: garage, Train: ramp, 'Boss Arena': arena }[
      name
    ].clone()
    dest.z += name === 'Boss Arena' ? 8 : 2
    this.state.relocate(dest)
    this.ride = null
    this.boarding = null
    this.a.speed = 0
    this.velocity.set(0, 0, 0)
    this.yaw = this.input.yaw = 0
    this.vy = 0
    this.a.air = false
    this.pos.copy(dest)
    this.pip.root.position.copy(dest)
    this.cam.snap = true
    this.view = 'play'
    this.panel = ''
    this.race = null
    this.gate.visible = false
  }
  menu(name) {
    this.panel = this.panel === name ? '' : name
    this.input.clear()
    this.input.setUIOpen?.(!!this.panel || this.view === 'photo')
    if (this.panel === 'gear') {
      this.fx.flash(this.pip.root.position, 0x27ffff, 'portal', this.yaw)
      this.sound.play('clear')
    }
  }
  action(k, value) {
    const { input: i, a } = this
    if (k === 'Wheel') {
      if (this.view !== 'play') this.settings.fov = clamp(this.settings.fov + value * 0.024, 28, 92)
      return
    }
    if (k === 'Escape') {
      this.clean = false
      if (this.panel) this.menu('')
      else if (this.view !== 'play') {
        this.view = 'play'
        i.setUIOpen?.(false)
      } else this.menu('settings')
      return
    }
    if (this.panel) {
      if ({ KeyM: 'map', KeyB: 'emotes', KeyI: 'gear' }[k] === this.panel) this.menu('')
      return
    }
    if (k === 'KeyH' && this.view === 'photo') {
      this.clean = !this.clean
      return
    }
    if (k === 'KeyP' || k === 'KeyC') {
      const view = k === 'KeyP' ? 'photo' : 'drone'
      if (this.view === 'play') {
        this.cam.free.copy(this.cam.camera.position)
        this.settings.fov = 55
        i.roll = 0
      }
      this.view = this.view === view ? 'play' : view
      this.cam.snap = true
      this.clean = false
      i.clear()
      i.setUIOpen?.(this.view === 'photo' || !!this.panel)
      return
    }
    if (k === 'KeyM') {
      this.menu('map')
      return
    }
    if (k === 'KeyU') {
      this.unstuck()
      return
    }
    if (k === 'KeyV') {
      this.toggleCameraMode()
      return
    }
    if (k === 'KeyO') {
      this.shopModal?.toggle?.()
      return
    }
    const skillMap = { Digit8: 'whirlwind', Digit9: 'vorpalDash', Digit0: 'warCry', Minus: 'guardBreak' }
    if (skillMap[k] && this.skillsSystem) {
      this.skillsSystem.trigger(skillMap[k], this)
      return
    }
    if (k === 'Tab') {
      const locked = this.polish?.toggleLockOn?.(this)
      if (locked) this.say('Target locked! Press [Tab] to release.', 1.6)
      return
    }
    if (this.view !== 'play') return
    if (k === 'KeyB') this.menu('emotes')
    if (k === 'KeyI') this.menu('gear')
    if (k === 'KeyG') {
      this.bagUI?.toggle?.()
      return
    }
    if (k === 'KeyF') this.interact()
    if (k === 'KeyE' || k === 'Digit1') this.loot?.eat?.(this)
    if (k === 'Space' && !this.ride) {
      this.jumpBuffer = 0.12
    }
    // Special combat moves (keys 2-7)
    const specialMap = {
      Digit2: 'HIGH_KICK',
      Digit3: 'SPIN_SLASH',
      Digit4: 'RISING_SLASH',
      Digit5: 'GROUND_STRIKE',
      Digit6: 'DASH_STAB',
      Digit7: 'SWEEP',
    }
    if (specialMap[k] && !this.ride && this.hero.doMove?.(specialMap[k])) {
      this.specialAttack(specialMap[k])
      return
    }
    if (k === 'KeyR' && !this.ride && a.dodge <= 0 && this.stamina >= 18) {
      this._dodgeSide = -(this._dodgeSide || 1)
      a.dodge = 0.35
      a.attack = 0 // Cancel normal sword swings cleanly into a dodge
      a.dodgeDir = this._dodgeSide
      const mx = (this.input.keys.has('KeyD') ? 1 : 0) - (this.input.keys.has('KeyA') ? 1 : 0)
      const my = (this.input.keys.has('KeyW') ? 1 : 0) - (this.input.keys.has('KeyS') ? 1 : 0)
      if (mx || my) {
        const dyaw = this.input.yaw + Math.atan2(mx, my)
        a.dodgeVec = { x: sin(dyaw), z: -cos(dyaw) }
      } else {
        // Neutral hop backward opposite facing
        a.dodgeVec = { x: -sin(this.yaw), z: cos(this.yaw) }
      }
      this.stamina -= 18
      this.sound.play('slash')
      this.fx?.flash?.(this.pos, 0x38f2ff, 'slash', -this.yaw)
      this.vfx?.emitImpactBurst?.(this.pos, { x: a.dodgeVec.x, z: a.dodgeVec.z }, 10)
    }
    if (k === 'KeyQ' && !this.ride && this.stamina >= 10) {
      a.guard = 0.59
      this.stamina -= 10
      this.sound.play('clang')
    }
    if (k === 'Attack' && (!this.ride || (a.mount === 'horse' && a.kit === 1)) && a.attack < 0.121)
      this.attack()
  }
  specialAttack(moveName) {
    const spec = MOVE_DATA[moveName] || MOVE_DATA.COMBO_1
    this.a.attack = 0.4
    this.a.emote = ''
    this.sound.play('slash')
    this.fx.flash(this.pos, 0x38e8ff, 'slash', -this.yaw)
    this.polish?.spawnSlash?.(this.pos, -this.yaw, 0x38e8ff, 0.35)
    const bonusDmg = (this.upgrades?.blade || 0) * 6
    for (let e of this.enemies) {
      if (!e.root.visible || e.hp <= 0 || distance(this.pos, e.root.position) > spec.range + 1.48) continue
      this.damage(e, spec.damage + this.a.souls * 4 + bonusDmg)
      e.stagger += spec.stagger
      this.hitStop = spec.hitStop
      this.sound.play('clang')
    }
    for (let npc of this.crowd) {
      if (!npc.alive || distance(npc.root.position, this.pos) > spec.range + 1.1) continue
      const dir = npc.root.position.clone().sub(this.pos).setY(0).normalize()
      npc.knock.addScaledVector(dir, spec.knockback)
      npc.hp -= spec.damage
      npc.hitTimer = 0.3
      this.hitStop = spec.hitStop
      this.sound.play('hit')
      this.vfx?.emitImpactBurst?.(npc.root.position, dir, 14)
      this.decals?.spawn?.(npc.root.position)
      if (npc.role === 'guard' || npc.role === 'hunter') npc.hostile = true
      else { npc.panic = 8; this.karma = min(5, this.karma + 1); this.karmaTimer = 18 }
      if (npc.hp <= 0 && this.ragdolls) this.ragdolls.spawnCollapse(npc, dir, spec.knockback)
    }
    for (let it of this.fx.items) if (!it.broken && distance(it.p.position, this.pos) < spec.range) this.break(it)
    this.nightMonsters?.damageNearby?.(this.pos, spec.range, spec.damage + this.a.souls * 4 + bonusDmg, spec.knockback, this)
    this.regionalBosses?.damageNearby?.(this.pos, spec.range, spec.damage + this.a.souls * 4 + bonusDmg, spec.stagger, this)
    this.abyssalBoss?.damageNearby?.(this.pos, spec.range, spec.damage + this.a.souls * 4 + bonusDmg, spec.stagger, this)
    this.lycagon?.damageNearby?.(this.pos, spec.range, spec.damage + this.a.souls * 4 + bonusDmg, spec.stagger, this)
    this.damageMonoliths?.(this.pos, spec.range, spec.damage + bonusDmg)
  }
  attack() {
    const { a, pos, fx } = this
    if (this.weapons && this.weapons.current.id !== 'sabres') {
      this.weapons.attack()
    } else {
      this.hero.triggerAttack?.()
    }
    this.fpView?.triggerSwing?.()
    a.attack = 0.4
    a.combo = (a.combo + 1) % 3
    a.emote = ''
    this.sound.play('slash')
    const wDef = this.weapons?.current
    if (wDef?.id === 'bow') return
    const range = Math.max([3.69, 5.1, 3.19][a.kit], wDef?.reach ? wDef.reach + 1.8 : 0)
    if (this.dummyPos && distance(pos, this.dummyPos) < range + 1.2) {
      const dd = (wDef?.damage || 14) + (this.upgrades?.blade || 0) * 6
      this.dmgPopup?.(this.dummyPos, String(dd), 'crit')
      this.sound.play('hit')
    }
    for (let e of this.enemies) {
      if (!e.root.visible || e.hp <= 0 || distance(pos, e.root.position) > range + 1.48) continue
      const d = pos.clone().sub(e.root.position)
      if (!this.ride) this.yaw = Math.atan2(-d.x, d.z)
      this.damage(
        e,
        ([13, 22, 12][a.kit] + a.souls * 4 + (a.combo === 0 ? 8 : 0)) * (e.phase === 'stagger' ? 2 : 1),
      )
      e.stagger += 10
      this.sound.play('clang')
    }
    const wImpact = {
      sabres: { col: 0x52f2ff, kb: 7.5, hs: 0.045 },
      sword: { col: 0xe6edf2, kb: 10.5, hs: 0.065 },
      spear: { col: 0xffcf55, kb: 9.5, hs: 0.055 },
      hammer: { col: 0xff7a28, kb: 15.0, hs: 0.09 },
      bow: { col: 0x68f5dd, kb: 5.5, hs: 0.04 },
      fists: { col: 0xffffff, kb: 8.5, hs: 0.05 },
    }[wDef?.id] || { col: 0x68ffff, kb: 8.5, hs: 0.045 }
    fx.flash(pos, wImpact.col, 'slash', -this.yaw)
    this.polish?.spawnSlash?.(pos, -this.yaw, wImpact.col, a.combo === 1 ? -0.35 : 0.28)
    for (let it of fx.items) if (!it.broken && distance(it.p.position, pos) < range) this.break(it)
    const bladeMult = 1 + (this.economy?.bladeTier || 0) * 0.25
    const hitDmg = Math.round(([18, 28, 16][a.kit] + a.souls * 4 + (this.upgrades?.blade || 0) * 6) * bladeMult)
    this.nightMonsters?.damageNearby?.(pos, range, hitDmg, wImpact.kb, this)
    this.regionalBosses?.damageNearby?.(pos, range, hitDmg, 18, this)
    this.abyssalBoss?.damageNearby?.(pos, range, hitDmg, 22, this)
    this.lycagon?.damageNearby?.(pos, range, hitDmg, 24, this)
    this.damageMonoliths?.(pos, range, hitDmg)
    this.lawSystem?.damageOfficers?.(pos, range, hitDmg, this)
    this.armyPatrol?.damageNearby?.(pos, range, hitDmg, this)
    this.crimeSystem?.damageOfficers?.(pos, range, hitDmg, this)
    this.combatRegistry?.sweepMelee?.({
      origin: pos,
      yaw: this.yaw,
      range: range + 0.6,
      damage: hitDmg,
      knockback: wImpact.kb,
      attackerType: 'player',
      game: this,
    })
    // Attack any Castle Guard ("sipahi") & trigger Iron Law Wanted Manhunt!
    for (const g of this.castleCrown?.guards || []) {
      if (g.dead || !g.mesh?.visible) continue
      const gp = g.mesh.position
      if (Math.hypot(gp.x - pos.x, gp.z - pos.z) < range + 1.4) {
        g.hp = (g.hp ?? 70) - hitDmg
        this.sound.play('hit')
        this.dmgPopup?.(gp, String(hitDmg), 'hit')
        this.hitStop = wImpact.hs
        if (g.hp <= 0) {
          g.dead = true
          g.mesh.visible = false
          this.economy?.earn?.(35, this, 'Guard defeated')
          this.lawSystem?.triggerCrime?.(this, 'soldier')
        } else {
          this.lawSystem?.triggerCrime?.(this, 'soldier')
        }
      }
    }
    if (this.survival && this.villageWildlife) {
      const lp = {
        x: pos.x - this.villageWildlife.group.position.x,
        y: pos.y - this.villageWildlife.group.position.y,
        z: pos.z - this.villageWildlife.group.position.z,
      }
      const hits = this.survival.melee(this.villageWildlife.sim, lp, {
        key: 'atk_' + a.combo,
        k: 0.5,
        heading: Math.PI - this.yaw,
        weapon: wDef?.id || 'sabres',
        damage: (wDef?.damage || 14) + (this.upgrades?.blade || 0) * 6,
        reach: wDef?.reach || 2.2,
      })
      if (hits > 0) this.sound.play('hit')
    }
    // Combat interaction with living NPCs & Outpost Guards
    for (let npc of this.crowd) {
      if (!npc.alive || distance(npc.root.position, pos) > range + 1.2) continue
      const dir = npc.root.position.clone().sub(pos).setY(0).normalize()
      npc.knock.addScaledVector(dir, 9.5)
      npc.hp -= [18, 28, 16][a.kit]
      npc.hitTimer = 0.25
      this.hitStop = 0.045
      this.sound.play('hit')
      this.vfx?.emitImpactBurst?.(npc.root.position, dir, 14)
      this.decals?.spawn?.(npc.root.position)
      for (let i = 0; i < 8; i++)
        fx.puff(npc.root.position.clone().add(V(0, 1.3, 0)), 0xffe066, 0.32, 2.5, 0.38)
      if (npc.role === 'guard' || npc.role === 'hunter') {
        npc.hostile = true
        npc.speech = 'Halt, Hunter!'
        npc.speechTime = 3.2
      } else {
        npc.panic = 8.0
        npc.speech = ['Whoa! Watch it!', 'Guards! Help!', 'Run for it!'][Math.floor(Math.random() * 3)]
        npc.speechTime = 3.0
        this.karma = min(5, this.karma + 1)
        this.karmaTimer = 18
        for (let g of this.crowd) {
          if (g.role === 'guard' && distance(g.root.position, pos) < 42) {
            g.hostile = true
            g.speech = 'Stop right there!'
            g.speechTime = 2.8
          }
        }
      }
      if (npc.hp <= 0) {
        if (this.ragdolls) this.ragdolls.spawnCollapse(npc, dir, 7.5 + (a.combo === 0 ? 3.5 : 0))
        else {
          npc.alive = false
          npc.root.visible = false
        }
        this.shards += 2
        this.economy?.earn?.(25, this, 'NPC loot')
        this.lawSystem?.triggerCrime?.(this, 'npc')
        if (npc.role !== 'guard') this.karma = min(5, this.karma + 1)
        this.karmaTimer = 22
        this.say(npc.role === 'guard' ? 'Outpost guard defeated! Royal Patrol alerted!' : 'Wanted level increased! Royal Manhunt!', 3.2)
      }
    }
  }
  unstuck() {
    this.pos.y = Math.max(this.pos.y + 1.5, floorAt(this.pos.x, this.pos.z) + 1.2)
    this.vy = 0
    this.a.air = false
    for (const b of this.blocks) {
      if (
        this.pos.x > b.min.x - 0.5 &&
        this.pos.x < b.max.x + 0.5 &&
        this.pos.z > b.min.z - 0.5 &&
        this.pos.z < b.max.z + 0.5
      ) {
        this.pos.x = b.max.x + 1.6
        this.pos.z = b.max.z + 1.6
        break
      }
    }
    this.pos.y = floorAt(this.pos.x, this.pos.z) + 0.25
    this.cam.snap = true
    this.say('Unstuck! Moved safely to open ground.', 2.5)
  }
  toggleCameraMode() {
    this.cameraMode = this.cameraMode === 'free' ? 'fps' : 'free'
    const isFPS = this.cameraMode === 'fps'
    this.fpView?.setActive?.(isFPS, this)
    this.sound.play('latch')
    this.say(isFPS ? 'First-Person View [V]' : 'Free View (360° Orbit) [V]', 2.0)
  }
  damageMonoliths(pos, range, dmg) {
    for (const m of this.eclipseMonoliths || []) {
      if (m.broken) continue
      if (Math.hypot(m.pos.x - pos.x, m.pos.z - pos.z) > range + 2.2) continue
      m.hp -= dmg
      this.sound.play('clang')
      this.vfx?.emitImpactBurst?.(m.pos, { x: 0, z: 1 }, 12)
      this.dmgPopup?.(m.pos, String(Math.round(dmg)), 'hit')
      if (m.hp <= 0) {
        m.broken = true
        m.root.visible = false
        this.sound.play('burst')
        this.vfx?.emitSparks?.(m.pos, 26, 0xd946ef)
        this.say('Eclipse Seal Monolith shattered!', 2.6)
      }
    }
  }
  break(it) {
    this.fx.smash(it)
    this.shards++
    if (this.race?.id === 'smash' && this.fx.items.every((v) => !v.quest || v.broken))
      this.complete('smash')
  }
  damage(e, n) {
    e.hp -= n
    for (let i = 0; i < 13; i++)
      this.fx.puff(e.root.position.clone().add(V(0, 1.53, 0)), 0xffab2b, 0.49, 3, 0.51)
    if (e.hp > 0) return
    e.root.visible = false
    this.a.souls++
    this.hp = this.maxHp
    this.sound.play('burst')
    if (e.elite) this.complete('bounty')
    else {
      this.core = 1
      this.state.setCheckpoint(4)
      this.say('Vorpal Core claimed! Operation Iron Rail is complete.', 7)
    }
  }
  interact() {
    if (this.ashfall?.nearAltar?.(this.pos)) {
      this.ashfall.startWar(this)
      return
    }
    if (this.home?.near()) return this.home.enter()
    const { a, pos, train } = this
    if (this.aboard) {
      if (train.parked && train.roof > 6) {
        this.say('Get to the front engine to enter the ruins.')
        return
      }
      this.state.dismount()
      this.boarding = null
      pos.x -= 6.15
      pos.y = floorAt(pos.x, pos.z)
      this.yaw = this.input.yaw = train.parked ? Math.atan2(arena.x - pos.x, pos.z - arena.z) : 0
      a.speed = 0
      this.cam.snap = true
      this.save()
      return
    }
    if (this.nearTrain()) {
      if (this.ride) {
        this.state.dismount()
        this.ride = null
      }
      if (distance(pos, ramp) < 17 && distance(pos, track(train.m - 39)) > 20)
        train.m = trackM(-202) + 36
      train.roof = 40
      this.state.mount(Mode.TRAIN, 'train')
      if (this.step === 2) this.state.setCheckpoint(3)
      this.boarding = { from: pos.clone(), elapsed: 0 }
      a.air = false
      this.vy = 0
      this.input.yaw = this.yaw = 0
      this.input.pitch = 0.274
      this.sound.play('rail')
      this.say('We made it! Run along the roofs to the engine.')
      return
    }
    if (this.express?.seated) {
      this.express.seated = false
      pos.x -= 2.4
      pos.y = floorAt(pos.x, pos.z)
      this.say('Stepped off the Frontier Line.')
      return
    }
    if (this.express?.isNearSeat?.(pos)) {
      this.express.seated = true
      this.say('Seated on the Frontier Express! Press [F] to stand.', 3.5)
      return
    }
    if (this.nearChest) {
      this.loot.openChest(this.nearChest, this.sound, this.vfx, (t, s) => this.say(t, s))
      this.save()
      return
    }
    if (this.nearDoor) {
      const d = this.nearDoor
      d.open = !d.open
      d.collider.max.y = d.open ? -999 : d.closedMaxY
      this.sound.play('creak')
      return
    }
    if (this.nearMerchant) {
      this.menu('gear')
      return
    }
    if (this.nearCampfire) {
      if ((this.parts?.rawMeat || 0) > 0) {
        this.parts.rawMeat--
        if (this.loot) this.loot.foodCount += 2
        this.sound.play('eat')
        this.vfx?.emitSparks?.(this.nearCampfire.pos, 14, 0xffaa38)
        this.say('Cooked Raw Meat into 2× Roasted Meals! (+35 HP each)', 3.2)
      } else {
        this.dayNight?.advance?.(4)
        this.hp = Math.min(this.maxHp, this.hp + 40)
        this.sound.play('clear')
        this.say(`Rested by the fire! Time is now ${this.dayNight?.formattedTime || 'later'}. (+40 HP)`, 3.2)
      }
      this.save()
      return
    }
    if (this.nearTask) {
      this.begin(this.nearTask)
      return
    }
    if (this.ride && this.ride.id !== 'horse' && this.ride.hp < 100 && distance(pos, garage) < 12) {
      this.ride.hp = 100
      this.sound.play('repair')
      this.say('Vehicle repaired at Firstia Garage!')
      return
    }
    if (this.ride) {
      const dismountFrom = pos.clone()
      this.state.dismount()
      this.ride = null
      pos.x += 1.75 * cos(this.yaw)
      pos.z += 1.75 * sin(this.yaw)
      a.speed = 0
      this.velocity.set(0, 0, 0)
      pos.y = floorAt(pos.x, pos.z)
      // Smooth 0.32s dismount arc
      this.boarding = { from: dismountFrom, elapsed: 0, duration: 0.32, hop: 0.45 }
      this.save()
      return
    }
    const o = this.nearest()
    if (o && distance(o.root.position, pos) < 4.65) {
      const mountFrom = pos.clone()
      this.ride = o
      this.state.mount(Mode[o.id.toUpperCase()], o.id)
      this.boarding = { from: mountFrom, elapsed: 0, duration: 0.34, hop: o.id === 'horse' ? 0.65 : 0.25 }
      pos.copy(o.root.position)
      a.air = false
      this.vy = 0
      a.speed = 0
      this.yaw = this.input.yaw = -o.root.rotation.y
      if (!this.unlocked.includes(o.id)) this.unlocked.push(o.id)
      if ((this.step === 0 && o.id === 'horse') || (this.step === 1 && o.id !== 'horse'))
        this.state.setCheckpoint(this.step + 1)
      this.save()
    } else if (this.step === 0) this.say('Follow the gold diamond to Firstia Stables.')
  }
  nearest() {
    return this.rides.reduce((l, r) =>
      distance(l.root.position, this.pos) < distance(r.root.position, this.pos) ? l : r,
    )
  }
  nearTrain() {
    if (this.aboard) return false
    return (
      (this.step >= 2 && distance(this.pos, ramp) < 16) ||
      this.train.cars.some((c) => distance(c.root.position, this.pos) < 5.3)
    )
  }
  begin(s) {
    if (s.id === 'smash')
      for (let it of this.fx.items)
        if (it.quest) {
          it.p.visible = true
          it.broken = false
        }
    this.race = { ...s, index: 0, timer: s.points ? 36 : 28, target: V(s.x, 0, s.z) }
    this.nextGate()
    this.sound.play('clear')
  }
  nextGate() {
    const q = this.race
    if (!q.points) return
    const p = q.points[q.index]
    if (!p) {
      this.complete(q.id)
      return
    }
    const [x, z] = p
    q.target.set(x, floorAt(x, z) + 2.22, z)
    this.gate.visible = true
    this.gate.position.copy(q.target)
    this.gate.lookAt(this.pos.x, q.target.y, this.pos.z)
  }
  complete(id) {
    if (!this.done.includes(id)) {
      this.done.push(id)
      this.shards += 5
    }
    if (this.race?.id === id) {
      this.race = null
      this.gate.visible = false
    }
    this.say(sites.find((s) => s.id === id).name + ' complete! Five shards earned.')
    this.sound.play('clear')
    this.save()
  }
  activities(dt) {
    const { pos, a, race } = this
    this.nearTask = null
    let nearby
    sites.forEach((s, i) => {
      const m = this.markers[i]
      m.visible = !this.done.includes(s.id) && s.id !== race?.id
      m.rotation.y += dt
      m.position.y = floorAt(s.x, s.z) + 1.66 + 0.18 * sin(this.time * 3)
      if (!m.visible) return
      if (!race && distance(s, pos) < 5) {
        if (s.id === 'smash' || s.id === a.mount) this.nearTask = s
        else if (s.points) nearby = s
      }
      if (
        s.id === 'vista' &&
        this.view === 'drone' &&
        distance(this.cam.free, s) < 23 &&
        this.cam.free.y > 18
      )
        this.complete('vista')
    })
    if (nearby && nearby !== this.lastTrial)
      this.say(
        nearby.name +
          ' · Bring the ' +
          { horse: 'horse', car: 'rally car', bike: 'bike' }[nearby.id] +
          ' here to race.',
      )
    this.lastTrial = nearby
    if (race) {
      race.timer -= dt
      if (race.timer <= 0) {
        this.race = null
        this.gate.visible = false
        this.say('Time’s up! Return to the marker to try again.')
      } else if (race.points && distance(race.target, pos) < 4.75 && a.mount === race.id) {
        race.index++
        this.sound.play('clear')
        this.nextGate()
      }
    }
    this.westVillage?.collide?.(pos)
    this.castle?.collide?.(pos)
    // Track whether player is safely inside ANY house (camera pull-in + enemy sanctuary!)
    this.isIndoors =
      !!this.westVillage?.current ||
      !!this.houses?.some((h) => Math.hypot(pos.x - h.worldPos.x, pos.z - h.worldPos.z) < 4.5 && !h.door.open)
    this.nearDoor = this.houses?.map((h) => h.door).find((d) => distance(d.worldPos, pos) < 3.4) || null
    this.nearChest = this.loot?.chests.find((c) => !c.opened && distance(c.pos, pos) < 2.8) || null
    this.nearMerchant = this.worldFX && distance(this.worldFX.merchantPos, pos) < 3.6
    this.nearCampfire = this.worldFX?.campfires?.find((f) => distance(f.pos, pos) < 3.4) || null
    this.nearExpress = !this.aboard && !this.ride && this.express?.isNearSeat?.(pos)
    const o = this.nearest()
    this.hint = this.ashfall?.getPrompt?.(this.pos)
      ? this.ashfall.getPrompt(this.pos)
      : this.home?.near()
        ? 'Enter My Room'
        : this.express?.seated
      ? 'Stand up'
      : this.aboard
        ? this.train.parked
          ? 'Exit at ruins'
          : 'Leave train'
        : this.nearChest
          ? 'Open chest'
          : this.nearMerchant
            ? 'Merchant Shop'
            : this.nearCampfire
              ? (this.parts?.rawMeat || 0) > 0
                ? 'Cook Raw Meat'
                : 'Wait +4h / Rest'
              : this.nearDoor
                ? this.nearDoor.open
                  ? 'Close door'
                  : 'Open door'
                : this.nearExpress
              ? 'Sit on Express Train'
              : this.nearTrain()
        ? 'Board train'
        : this.nearTask
          ? 'Start ' + this.nearTask.name
          : this.ride
            ? 'Dismount'
            : distance(pos, o.root.position) < 4.65
              ? { horse: 'Mount horse', bike: 'Ride motorcycle', car: 'Drive rally car' }[o.id]
              : ''
    if (this.waypoint && distance(this.waypoint, pos) < 3) {
      this.waypoint = null
      this.say('Waypoint reached.')
    }
  }
  move(dt) {
    const { a, input: i, pos, ride, train } = this
    const { x, y } = this.view === 'play' ? i.axis() : { x: 0, y: 0 }
    let v = V(),
      mag = hypot(x, y),
      sprint =
        (i.held('ShiftLeft', 'ShiftRight') || hypot(i.stick.x, i.stick.y) > 0.83) && this.stamina > 1
    for (let k of ['attack', 'guard', 'dodge', 'emoteTime']) a[k] = max(0, a[k] - dt)
    if (!a.emoteTime || mag) a.emote = ''
    this.stamina = clamp(this.stamina + dt * (mag && sprint && !ride ? -9 : 13), 0, 100)
    if (this.aboard) {
      train.roof = clamp(train.roof - y * dt * (sprint ? 8.6 : 5.37), 3.6, 43.5)
      const pt = track(train.m - train.roof)
      pos.x = pt.x
      pos.z = pt.z
      this.yaw = y < 0 ? PI : 0
      a.speed = train.speed + abs(y) * 5
    } else if (ride) {
      const h = ride.id === 'horse',
        bike = ride.id === 'bike',
        top = h ? 13.5 : bike ? 26 : 22,
        brake = i.held('Space'),
        drift = brake && !h
      const desired = y * (y < 0 ? top * 0.38 : top) * (brake ? 0.25 : 1)
      a.speed = damp(a.speed, desired, y === 0 ? (brake ? 7.5 : 2.8) : h ? 2.8 : 1.65, dt)
      this.steer = damp(this.steer, x, 8, dt)
      this.yaw +=
        this.steer *
        dt *
        (h ? 2.2 : drift ? 2.0 : 1.55) *
        (a.speed < -0.35 ? -1 : 1) *
        (h ? 1 : clamp(abs(a.speed) * 0.39, 0.16, 1))
      v.set(sin(this.yaw), 0, -cos(this.yaw)).multiplyScalar(a.speed)
      this.velocity.lerp(v, 1 - Math.exp(-dt * (drift ? 2.51 : 12)))
      v.copy(this.velocity)
      ride.root.rotation.y = -this.yaw
    } else {
      const yaw = i.yaw + Math.atan2(x, y)
      if (mag > 0.09) this.yaw = turn(this.yaw, yaw, 16, dt)
      a.speed = damp(a.speed, (sprint ? 9.47 : 5.14) * mag * [1, 0.89, 1.08][a.kit], 16, dt)
      if (a.dodge > 0) {
        if (a.dodgeVec) v.set(a.dodgeVec.x, 0, a.dodgeVec.z).multiplyScalar(13.5)
        else {
          const side = a.dodgeDir || 1
          v.set(cos(this.yaw) * side, 0, sin(this.yaw) * side).multiplyScalar(12)
        }
      } else v.set(sin(yaw), 0, -cos(yaw)).multiplyScalar(a.speed)
    }
    if (!this.aboard) {
      const next = pos.clone().addScaledVector(v, dt)
      next.x = clamp(next.x, bounds.left, bounds.right)
      next.z = clamp(next.z, bounds.top, bounds.bottom)
      const rad = ride ? 0.9 : 0.42
      const STEP_H = 0.55
      for (let b of this.blocks) {
        if (
          pos.y + STEP_H >= b.max.y ||
          pos.y + 1.8 < b.min.y ||
          next.x <= b.min.x - rad ||
          next.x >= b.max.x + rad ||
          next.z <= b.min.z - rad ||
          next.z >= b.max.z + rad
        )
          continue
        // Smooth radial capsule push-out / sliding (never snags on corners!)
        const cx = clamp(next.x, b.min.x, b.max.x)
        const cz = clamp(next.z, b.min.z, b.max.z)
        const dx = next.x - cx,
          dz = next.z - cz
        const d2 = dx * dx + dz * dz
        if (d2 > 1e-6 && d2 < rad * rad) {
          const d = Math.sqrt(d2)
          next.x = cx + (dx / d) * rad
          next.z = cz + (dz / d) * rad
        } else if (d2 <= 1e-6) {
          if (pos.x <= b.min.x - rad || pos.x >= b.max.x + rad) next.x = pos.x
          else next.z = pos.z
        }
      }
      // Solid village & castle wall collision right inside movement step
      this.westVillage?.collide?.(next, v)
      this.castle?.collide?.(next)
      // Solid player vs NPC cylinder collision (cannot walk through villagers/guards)
      for (let npc of this.crowd) {
        if (!npc.alive) continue
        const np = npc.root.position
        const dx = next.x - np.x,
          dz = next.z - np.z
        const minR = rad + 0.42
        const d2 = dx * dx + dz * dz
        if (d2 < minR * minR && d2 > 1e-6) {
          const d = Math.sqrt(d2)
          next.x = np.x + (dx / d) * minR
          next.z = np.z + (dz / d) * minR
        }
      }
      // Solid player vs parked vehicles/mounts (cannot clip through car/bike/horse)
      for (let rObj of this.rides) {
        if (rObj === ride) continue
        const rp = rObj.root.position
        const dx = next.x - rp.x,
          dz = next.z - rp.z
        const minR = rad + (rObj.id === 'car' ? 1.45 : 0.85)
        const d2 = dx * dx + dz * dz
        if (d2 < minR * minR && d2 > 1e-6) {
          const d = Math.sqrt(d2)
          next.x = rp.x + (dx / d) * minR
          next.z = rp.z + (dz / d) * minR
        }
      }
      for (let it of this.fx.items) {
        if (it.broken || distance(it.p.position, next) > rad + 0.64 || pos.y > it.bounds.max.y) continue
        if ((ride && abs(a.speed) > 5) || (sprint && mag > 0.6)) {
          this.break(it)
          if (ride && ride.id !== 'horse' && abs(a.speed) > 10) {
            ride.hp = max(0, (ride.hp ?? 100) - Math.min(22, abs(a.speed) * 0.6))
            for (let k = 0; k < 6; k++)
              this.fx.puff(pos.clone().add(V(0, 0.8, 0)), 0xffcf55, 0.28, 3.2, 0.35)
          }
        } else if (distance(next, it.p.position) < distance(pos, it.p.position)) next.copy(pos)
      }
      pos.copy(next)
    }
    const WATER_LEVEL = -1.65
    const terrainFloor = floorAt(pos.x, pos.z)
    const vFloor = this.westVillage?.groundAt?.(pos.x, pos.z, pos.y) ?? -Infinity
    const cFloor = this.castle?.groundAt?.(pos.x, pos.z, pos.y) ?? -Infinity
    const inCastleDungeon =
      cFloor !== -Infinity && cFloor < terrainFloor && this.castle && pos.y < this.castle.baseY + 0.8
    // Fix Rabituza Sky Citadel raised summit arena platform clipping!
    const citDist = Math.hypot(pos.x - -18, pos.z - -295)
    const citFloor = citDist < 22.8 ? floorAt(-18, -295) + 1.08 : -Infinity
    const groundY = this.aboard
      ? 4.278
      : inCastleDungeon
        ? cFloor
        : max(terrainFloor + 0.065, vFloor, cFloor, citFloor)
    const waterDepth = this.aboard || inCastleDungeon ? 0 : WATER_LEVEL - groundY
    a.wading = !this.aboard && !inCastleDungeon && waterDepth > 0.1 && waterDepth < 0.45
    a.swimming = !this.aboard && !inCastleDungeon && !ride && waterDepth >= 0.45
    // Slow movement in shallows & stall cars/bikes in deep water
    if (a.wading && !ride && mag > 0.1) {
      a.speed *= 0.96
      if (Math.random() < 0.35) this.vfx?.emitSplash?.(pos, 2)
    }
    if (ride && ride.id !== 'horse' && waterDepth > 0.75) {
      a.speed *= 0.88
      if (Math.random() < 0.3) this.vfx?.emitSteam?.(pos, 1)
      if (!this.floodWarned || this.time - this.floodWarned > 4) {
        this.floodWarned = this.time
        this.say('Engine flooded! Press [F] to exit and swim.', 3)
      }
    }
    const waveAtPlayer =
      a.swimming || (ride && ride.id === 'horse' && waterDepth > 0.65)
        ? 0.22 * sin(0.32 * (pos.x * 0.84 + pos.z * 0.54) + this.time * 1.35) +
          0.12 * sin(0.68 * (-pos.x * 0.42 + pos.z * 0.91) + this.time * 1.85)
        : 0
    const y0 = a.swimming
      ? WATER_LEVEL - 0.52 + waveAtPlayer
      : ride && ride.id === 'horse' && waterDepth > 0.65
        ? WATER_LEVEL - 0.34 + waveAtPlayer * 0.75
        : groundY
    if (a.swimming && Math.abs(a.speed) > 0.35 && Math.random() < 0.45) {
      this.vfx?.emitSplash?.(V(pos.x, WATER_LEVEL + waveAtPlayer, pos.z), 2)
    }
    // Hold Space = continuous jump (on foot OR horseback!)
    const jumpHeld = this.input?.held?.('Space')
    if (jumpHeld && !a.air && (!this.ride || this.ride.id === 'horse')) {
      this.jumpBuffer = 0.12
    }
    // Coyote time (0.1s) + Jump buffer (0.12s) + crisp asymmetric gravity (16 rising / 22 falling)
    this.coyote = !a.air ? 0.1 : max(0, this.coyote - dt)
    this.jumpBuffer = max(0, this.jumpBuffer - dt)
    if (this.jumpBuffer > 0 && this.coyote > 0 && (!this.ride || this.ride.id === 'horse')) {
      this.vy = this.ride?.id === 'horse' ? 7.4 : 6.2
      a.air = true
      this.coyote = 0
      this.jumpBuffer = 0
      this.sound.tone(174, 454, 0.141)
    }
    if (a.air) {
      this.vy -= dt * (this.vy > 0 ? 16 : 22)
      pos.y += dt * this.vy
      if (pos.y <= y0) {
        a.air = false
        if (this.vy < -4) this.sound.tone(110, 48, 0.14, 0.22, 'triangle')
        this.vy = 0
      }
    }
    if (!a.air) pos.y = y0
    if (this.boarding) {
      const jump = this.boarding
      const dur = jump.duration || 0.75
      const hop = jump.hop ?? 2.64
      const u = clamp((jump.elapsed += dt) / dur, 0, 1)
      const ease = u * u * (3 - 2 * u)
      pos.lerpVectors(jump.from, pos.clone(), ease)
      pos.y += sin(PI * u) * hop
      if (u >= 1) this.boarding = null
    }
    if (ride) ride.root.position.copy(pos)
    for (let o of this.rides)
      if (o === ride || distance(o.root.position, pos) < 60)
        o.update(dt, o === ride ? a.speed : 0, o === ride ? this.steer : 0, o === ride && i.held('Space'), this.bridges.physics)
    const root = this.hero.root
    root.position.copy(pos)
    root.rotation.set(0, -this.yaw, 0)
    if (ride && !this.hero.hunter) {
      root.position.add(ride.seat.clone().applyAxisAngle(V(0, 1, 0), -this.yaw))
      if (ride.body) {
        root.rotation.order = 'YXZ'
        root.rotation.z = ride.body.rotation.z
        root.position.y += ride.body.position.y
      }
    }
    a.look = -sin(i.yaw - this.yaw) * 0.46
    this.hero.pose(dt, this.time, a, ride, this.weather?.wind ?? 1.0, this.vy)
    if (this.boarding) this.hero.shadow.visible = false
    if (abs(a.speed) > 3 && !this.aboard && !a.air && Math.random() < 0.38)
      this.fx.puff(pos, 0xe3ba82, 0.57, 1, 0.54, 0.45)
  }
  companion(dt) {
    const p = this.pip.root,
      { pos, yaw, ride } = this,
      t = this.time
    let dst = pos.clone().add(V(1.26 * cos(yaw) - 0.34 * sin(yaw), 0, 1.26 * sin(yaw) + 0.34 * cos(yaw)))
    if (ride) dst = pos.clone().add(ride.pip.clone().applyAxisAngle(V(0, 1, 0), -yaw))
    if (distance(p.position, dst) > 16) p.position.copy(dst)
    if (!this.a.mount && this.bridges.nav && (!this.nextNav || this.nextNav < t)) {
      this.nextNav = t + 0.21
      this.nav = this.bridges.nav(p.position, dst)
    }
    const d = distance(p.position, dst),
      moving = d > 0.43
    let goal =
      !this.a.mount && this.nav && distance(this.nav, p.position) > 0.34 && d > 1 ? this.nav : dst
    const dir = goal.clone().sub(p.position)
    dir.y = 0
    if (this.a.mount) {
      p.position.copy(dst)
      p.rotation.y = -yaw
    } else {
      p.position.addScaledVector(dir.normalize(), min(d, min(14, d * 5.7) * dt))
      p.position.y = floorAt(p.position.x, p.position.z) + 0.07
      p.rotation.y = turn(p.rotation.y, moving ? Math.atan2(-dir.x, -dir.z) : -yaw, 11, dt)
    }
    this.pip.pose(t, moving && !this.a.mount, !!this.a.mount)
  }
  combat(dt) {
    this.foe = null
    for (let e of this.enemies) {
      const p = e.root.position,
        d = distance(this.pos, p)
      e.root.visible = e.elite ? !this.done.includes('bounty') : this.step === 3 && !this.aboard
      if (!e.root.visible) continue
      e.pose(this.time, e.phase, e.timer)
      if (d > 26) {
        if (e.elite) {
          p.x = e.home.x + sin(this.time * 0.42) * 6
          p.z = e.home.z + cos(this.time * 0.42) * 6
          p.y = floorAt(p.x, p.z)
        }
        continue
      }
      if (this.foe !== e && !e.greeted) {
        this.say(e.elite ? 'An elite ronin! Parry the red flash to stagger it.' : tips[3])
        e.greeted = true
      }
      this.foe = e
      e.timer -= dt
      const dir = this.pos.clone().sub(p)
      dir.y = 0
      dir.normalize()
      e.root.rotation.y = Math.atan2(-dir.x, -dir.z)
      if (e.stagger >= 100) {
        e.phase = 'stagger'
        e.timer = 2.4
        e.stagger = 0
        this.say('Staggered! Strike now!', 2)
      }
      if (e.phase === 'wind') {
        if (e.timer <= 0) {
          e.phase = 'strike'
          e.timer = 0.39
          this.fx.flash(p, 0xff4221)
          this.sound.play('burst')
          if (d < 6.8) {
            if (this.a.guard > 0) {
              this.sound.play('parry')
              e.stagger += 64
              this.damage(e, 19)
              this.fx.flash(this.pos, 0x1dffff)
            } else if (this.a.dodge <= 0 && !this.a.air) {
              this.hp -= e.elite ? 17 : 27
              this.sound.play('hit')
              if (this.hp <= 0) {
                this.hp = this.maxHp
                e.hp = e.max
                this.teleport(e.elite ? 'Outpost' : 'Boss Arena')
                this.say('Back on your feet. Watch for the parry cue!')
              }
            }
          }
        }
      } else if (e.timer <= 0) {
        if (d < 4.7) {
          e.phase = 'wind'
          e.timer = 1.54
        } else {
          e.phase = 'walk'
          p.addScaledVector(dir, dt * 2.66)
          p.y = floorAt(p.x, p.z)
        }
      }
    }
    this.danger = damp(this.danger, this.foe ? 1 : 0, 3, dt)
  }
  ambient(dt) {
    const { pos, time: t, outpost: o, fx } = this
    if (Math.random() < 0.39)
      fx.puff(
        pos.clone().add(V(Math.random() * 14 - 7, Math.random() * 4 + 0.36, Math.random() * 14 - 7)),
        0xffd863,
        0.081,
        0.38,
        2.14,
        0.032,
      )
    if (this.express?.seated) {
      this.express.getActiveSeatWorld(pos)
      this.a.speed = this.express.speed * this.express.length
      this.a.emote = 'SIT_REST'
    }
    if (this.houses) {
      for (const h of this.houses) {
        const targetAng = h.door.open ? Math.PI * 0.5 : 0
        h.door.angle += (targetAng - h.door.angle) * Math.min(1, dt * 7)
        h.door.pivot.rotation.y = h.door.angle
        if (h.hearthLight) h.hearthLight.intensity = 7.0 + sin(t * 13) * 1.1
      }
    }
    this.loot?.update?.(dt, t)
    for (let fan of o.wind) fan.rotation.z += dt * 0.45
    for (let l of o.fire) {
      l.intensity = 5 + sin(t * 16) * 1.27
      if (distance(l.position, pos) < 45 && Math.random() < 0.46)
        fx.puff(l.position, 0xff9221, 1.04, 0.29, 0.62)
    }
    if (distance(this.train.cars[0].root.position, pos) < 110 && Math.random() < 0.54)
      fx.puff(track(this.train.m + 3.2).add(V(0, 4.3, 0)), 0xffeee2, 3.77, 1.56, 2.43, 1.96)
    for (const c of this.cars) {
      const d = distance(c.p.position, pos),
        lane = road(c.z) + c.s * 2.1
      const avoid = d < 10 && abs(lane - pos.x) < 2
      c.z -= c.s * dt * (avoid ? 2 : 10)
      if (c.z < -328) c.z = -79
      if (c.z > -78) c.z = -327
      c.p.position.set(lane + (avoid ? 0.97 * c.s : 0), floorAt(lane, c.z) + 0.09, c.z)
      c.p.rotation.y = Math.atan2(road(c.z - c.s) - road(c.z), -c.s) + PI
    }
    // Smoke from damaged vehicle hood
    if (this.ride && this.ride.id !== 'horse' && (this.ride.hp ?? 100) < 55 && Math.random() < 0.35) {
      fx.puff(this.ride.root.position.clone().add(V(0, 1.15, 0)), this.ride.hp < 25 ? 0x2b2628 : 0x8b8682, 0.85, 0.7, 0.9, 1.8)
    }
    // PK / Wanted Alert cooldown when out of guard combat range
    if (this.karma > 0) {
      const guardNear = this.crowd.some((g) => g.alive && g.hostile && distance(g.root.position, pos) < 30)
      if (!guardNear) {
        this.karmaTimer -= dt
        if (this.karmaTimer <= 0) {
          this.karma = max(0, this.karma - 1)
          this.karmaTimer = 14
          if (this.karma === 0) {
            for (let g of this.crowd) g.hostile = false
            this.say('Wanted alert cleared.')
          }
        }
      } else {
        this.karmaTimer = 16
      }
    }
    for (let [j, c] of this.crowd.entries()) {
      if (!c.alive) continue
      const p = c.root.position
      if (distance(p, pos) > 85) continue
      c.speechTime = max(0, c.speechTime - dt)
      c.hitTimer = max(0, c.hitTimer - dt)
      c.attackCd = max(0, c.attackCd - dt)
      c.panic = max(0, c.panic - dt)
      if (c.knock.lengthSq() > 0.01) {
        p.addScaledVector(c.knock, dt)
        c.knock.multiplyScalar(Math.exp(-dt * 8))
      }
      // Keep NPCs from walking straight through walls/buildings/stalls
      for (let b of this.blocks) {
        const rN = 0.42
        if (
          p.y > b.max.y ||
          p.y + 1.8 < b.min.y ||
          p.x <= b.min.x - rN ||
          p.x >= b.max.x + rN ||
          p.z <= b.min.z - rN ||
          p.z >= b.max.z + rN
        )
          continue
        const dl = p.x - (b.min.x - rN),
          dr = b.max.x + rN - p.x,
          dn = p.z - (b.min.z - rN),
          df = b.max.z + rN - p.z
        const m = Math.min(dl, dr, dn, df)
        if (m === dl) p.x = b.min.x - rN
        else if (m === dr) p.x = b.max.x + rN
        else if (m === dn) p.z = b.min.z - rN
        else p.z = b.max.z + rN
      }
      // Keep NPCs from phasing through moving train carriages
      for (const car of this.train?.cars || []) {
        const cp = car.root.position
        const dx = p.x - cp.x,
          dz = p.z - cp.z
        const d = Math.hypot(dx, dz)
        if (d < 3.6 && d > 0.01) {
          p.x = cp.x + (dx / d) * 3.8
          p.z = cp.z + (dz / d) * 3.8
        }
      }
      const dPlayer = distance(p, pos)
      // High-speed vehicle / horse trampling knockback on NPCs
      if (this.ride && abs(this.a.speed) > 9) {
        this.combatRegistry?.sweepCharge?.({ origin: pos, speed: this.a.speed, radius: 2.2, game: this })
      }
      if (this.ride && abs(this.a.speed) > 9 && dPlayer < 2.2 && c.hitTimer <= 0) {
        const push = p.clone().sub(pos).setY(0).normalize()
        c.knock.addScaledVector(push, abs(this.a.speed) * 0.7)
        c.hitTimer = 0.6
        c.panic = 9
        c.speech = 'Hey! Watch where you drive!'
        c.speechTime = 2.8
        this.sound.play('hit')
        if (c.role !== 'guard') {
          this.karma = min(5, this.karma + 1)
          this.karmaTimer = 18
        } else c.hostile = true
      }
      // Steering: hostile pursuit, panic flee, or calm daily routine
      let dir = V()
      let moveSpd = 0.7 + (j % 4) * 0.14
      const monster = c.role==='guard' && this.armyPatrol?.nearest(p)
      if(monster){
        const q=monster.root.position
        dir.copy(q).sub(p).setY(0)
        c.root.rotation.y=turn(c.root.rotation.y,Math.atan2(-dir.x,-dir.z),12,dt)
        moveSpd=0
        if(dir.lengthSq()>2.6**2)moveSpd=5.6
        else if(c.attackCd<=0){
          c.attackCd=1.05
          this.armyPatrol.strike(this,monster,19,p)
          c.speech='Hold the line!'
          c.speechTime=.65
        }
      } else if (c.hostile && this.karma > 0 && dPlayer < 45 && !this.isIndoors) {
        dir.copy(pos).sub(p).setY(0).normalize()
        moveSpd = dPlayer > 2.6 ? 4.4 : 0
        if (dPlayer < 2.9 && c.attackCd <= 0) {
          c.attackCd = 1.6
          if (this.a.guard > 0) {
            this.sound.play('parry')
            c.knock.addScaledVector(dir, -8)
            fx.flash(pos, 0x1dffff)
          } else if (this.a.dodge <= 0) {
            this.hp = max(0, this.hp - 12)
            this.sound.play('hit')
          }
        }
      } else if (c.fleeTime > 0) {
        c.fleeTime -= dt
        dir.copy(p).sub(c.dangerPoint).setY(0)
        if (dir.lengthSq() < 0.001) dir.x = j % 2 ? 1 : -1
        moveSpd = 5.3
        c.next = null
      } else if (c.panic > 0 && dPlayer < 24) {
        dir.copy(p).sub(pos).setY(0).normalize()
        moveSpd = 4.9
      } else {
        if (distance(p, c.dest) < 1.4) c.dest.z = c.dest.z > c.home.z ? c.home.z - 14 : c.home.z + 14
        if (!c.next || distance(c.next, p) < 0.5) c.next = this.bridges.nav?.(p, c.dest) || c.dest
        dir.copy(c.next).sub(p).setY(0).normalize()
        if (dPlayer < 2) dir.addScaledVector(p.clone().sub(pos).setY(0).normalize(), 1.28)
        for (let k of this.crowd)
          if (k.alive && c !== k && distance(p, k.root.position) < 1.24)
            dir.addScaledVector(p.clone().sub(k.root.position), 1.4)
      }
      if (dir.lengthSq() > 0.001) {
        dir.normalize()
        p.addScaledVector(dir, dt * moveSpd)
        c.root.rotation.y = turn(c.root.rotation.y, Math.atan2(-dir.x, -dir.z), 8, dt)
      }
      p.y = floorAt(p.x, p.z) + 0.04
      // Drive SkinnedMesh NPCCharacter skeletal animation with built-in distance throttling
      if (c.char) {
        const animMode =
          monster && c.attackCd > .78 ? 'STRIKE' :
          c.speechTime > 0 && moveSpd <= 2.6
            ? 'TALK'
            : moveSpd > 2.6
              ? 'RUN'
              : moveSpd > 0.25 && dir.lengthSq() > 0.001
                ? 'WALK'
                : dPlayer < 5.5
                  ? 'WAVE'
                  : 'IDLE'
        const camDist = this.cam.camera.position.distanceTo(p)
        c.char.update(dt, { mode: animMode, speed: moveSpd }, camDist)
      }
      // Look-At IK: turn head toward Kestrel when passing nearby
      if (c.head) {
        const targetYaw =
          dPlayer < 12 ? clamp(Math.atan2(pos.x - p.x, pos.z - p.z) - c.root.rotation.y, -0.7, 0.7) : 0
        c.head.rotation.y = damp(c.head.rotation.y, targetYaw, 6, dt)
      }
    }
  }
  tick(dt) {
    if (!this.paused) {
      if (this.hitStop > 0) {
        this.hitStop = max(0, this.hitStop - dt)
        if (!this.panel) this.cam.update(dt, this)
        return
      }
      this.time += dt
      this.toastTime -= dt
      this.train.update(dt, this.aboard, this.step, this.pos.z)
      this.move(dt)
      this.companion(dt)
      this.ambient(dt)
      this.combat(dt)
      if (this.input?.attackHeld && !this.ride && this.view === 'play' && this.a.attack <= 0.01) {
        this.attack()
      }
      if (this.settings?.godMode) {
        this.hp = this.maxHp
      } else if (this.hp <= 0) {
        if (this.lawSystem?.state === 'WANTED') {
          this.lawSystem.busted(this)
        } else {
          this.hp = this.maxHp
          this.karma = 0
          this.karmaTimer = 0
          this.teleport('Outpost')
          this.sound.play('burst')
          this.say('You fell in battle! Respawned at Firstia Outpost.', 4.5)
        }
      }
      this.activities(dt)
      this.fx.update(dt, this.cam.camera, this.time, this.settings.rain)
      if ((this.saveClock += dt) > 2.6) {
        this.saveClock = 0
        this.save()
      }
    }
    if (!this.panel) this.cam.update(dt, this)
    this.sound.update(
      dt,
      this.a,
      !!this.foe,
      clamp((this.pos.x - coast(this.pos.z) + 17) / 17, 0, 1),
      this.settings.rain,
      this.paused,
      this.cam.camera.position.y < -1.65,
    )
  }
}
