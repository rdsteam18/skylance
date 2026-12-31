import * as T from 'three'
import { HeroCharacter } from './HeroCharacter.js'
import { CharacterAnimationRig } from './CharacterAnimationRig.js'
import { disc } from '../core/kit.js'
import { floorAt } from '../world/terrain.js'

/**
 * Single authoritative config table for every combat move:
 * damage, knockback (m/s), stagger, hitStop (s), range (m), lunge (m/s).
 */
export const MOVE_DATA = Object.freeze({
  COMBO_1: { damage: 14, knockback: 6.5, stagger: 12, hitStop: 0.06, range: 3.4, lunge: 1.2 },
  COMBO_2: { damage: 16, knockback: 7.5, stagger: 15, hitStop: 0.065, range: 3.5, lunge: 1.4 },
  COMBO_3: { damage: 26, knockback: 11.5, stagger: 28, hitStop: 0.088, range: 3.9, lunge: 2.0 },
  HIGH_KICK: { damage: 22, knockback: 10.5, stagger: 25, hitStop: 0.075, range: 3.2, lunge: 0.8 },
  SPIN_SLASH: { damage: 28, knockback: 9.0, stagger: 22, hitStop: 0.08, range: 4.1, lunge: 2.2 },
  RISING_SLASH: { damage: 24, knockback: 8.5, stagger: 24, hitStop: 0.075, range: 3.5, lunge: 1.4 },
  GROUND_STRIKE: { damage: 34, knockback: 13.0, stagger: 36, hitStop: 0.09, range: 4.4, lunge: 0.6 },
  DASH_STAB: { damage: 26, knockback: 9.5, stagger: 20, hitStop: 0.07, range: 4.0, lunge: 5.5 },
  SWEEP: { damage: 20, knockback: 11.0, stagger: 30, hitStop: 0.075, range: 3.8, lunge: 0.4 },
})

export const ALL_EMOTES = Object.freeze([
  ['WAVE', 'Wave'],
  ['WEAPON_INSPECT', 'Inspect'],
  ['VICTORY_POSE', 'Victory'],
  ['BOW', 'Bow'],
  ['SALUTE', 'Salute'],
  ['CHEER', 'Cheer'],
  ['TAUNT', 'Taunt'],
  ['STRETCH', 'Stretch'],
  ['SIT_REST', 'Sit'],
  ['ARMS_CROSSED', 'Crossed'],
  ['MEDITATE', 'Meditate'],
])

const EMOTE_ALIAS = {
  Wave: 'WAVE',
  Victory: 'VICTORY_POSE',
  Rest: 'SIT_REST',
  Inspect: 'WEAPON_INSPECT',
}

/**
 * Clean integration adapter around the unmodified HeroCharacter (extends HunterCharacter).
 * Keeps +Z -> -Z heading flip, uniform world scale (1.22), zero per-frame allocations,
 * all 9 attacks, all 11 emotes, BVH Foot IK, coat tails, scarf wind, and vehicle sockets.
 */
export function createHunterAdapter(scene, { envMap = null, qualityTier = 'medium' } = {}) {
  const root = new T.Group()
  root.name = 'HunterRoot'
  scene.add(root)
  const shadow = disc(root, 0.91)

  // Small fixed zero-GC cache for floorAt(x, z) so groundHeight + sampleGroundNormal +
  // animRig.updateFootIKAndSlope share exact terrain lookups without duplicate calls.
  const _gCap = 8
  const _gCacheX = new Float64Array(_gCap)
  const _gCacheZ = new Float64Array(_gCap)
  const _gCacheY = new Float64Array(_gCap)
  let _gCacheLen = 0
  const _cachedFloorAt = (x, z) => {
    for (let i = 0; i < _gCacheLen; i++) {
      const dx = x - _gCacheX[i]
      const dz = z - _gCacheZ[i]
      if (dx * dx + dz * dz < 1e-6) return _gCacheY[i]
    }
    const y = floorAt(x, z)
    if (_gCacheLen < _gCap) {
      _gCacheX[_gCacheLen] = x
      _gCacheZ[_gCacheLen] = z
      _gCacheY[_gCacheLen] = y
      _gCacheLen++
    }
    return y
  }

  const hunter = new HeroCharacter({
    envMap,
    qualityTier,
    getGroundHeight: _cachedFloorAt,
  })
  // Align HeroCharacter (+Z forward) with Skylance heading (-Z forward)
  // and match hero height (~2.17m) to Skylance's doors, mounts, and NPCs.
  hunter.group.rotation.y = Math.PI
  hunter.group.scale.setScalar(1.22)
  root.add(hunter.group)

  const seatPos = new T.Vector3()
  const seatQuat = new T.Quaternion()
  const windVec = new T.Vector3()
  const targets = {
    leftHand: null,
    rightHand: null,
    leftFoot: null,
    rightFoot: null,
    seatPos,
    seatQuat,
  }
  const state = {
    mode: 'IDLE',
    speed: 0,
    velocity: new T.Vector3(),
    grounded: true,
    groundHeightL: undefined,
    groundHeightR: undefined,
    groundNormalL: new T.Vector3(0, 1, 0),
    groundNormalR: new T.Vector3(0, 1, 0),
    lookYaw: 0,
    lookPitch: 0,
    windVec,
    ikTargets: null,
    gaitPhase: 0,
    lateralAccel: 0,
    vehicleRoll: 0,
  }

  const animRig = new CharacterAnimationRig({ capeNodes: 4, capeSegLen: 0.24 })
  const _footPosL = new T.Vector3()
  const _footPosR = new T.Vector3()
  const _anchorPos = new T.Vector3()
  const _fwd = new T.Vector3()
  const _up = new T.Vector3(0, 1, 0)
  const _right = new T.Vector3()
  const _headTarget = new T.Vector3()
  const _hasLookTarget = { value: false }
  const _groundFn = _cachedFloorAt
  const _j = hunter.joints || {}
  const _leftLeg = { hip: _j.thighL, knee: _j.shinL, ankle: _j.footL, foot: _j.footL, soleOffset: 0.09 }
  const _rightLeg = { hip: _j.thighR, knee: _j.shinR, ankle: _j.footR, foot: _j.footR, soleOffset: 0.09 }

  let lastEmote = ''
  let _lastRootX = NaN
  let _lastRootY = NaN
  let _lastRootZ = NaN
  let _groundSettled = false

  return {
    root,
    shadow,
    hunter,
    animRig,
    getAnimStats() {
      return animRig.getStats()
    },
    setLookTarget(pos) {
      if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y) && Number.isFinite(pos.z)) {
        _headTarget.set(pos.x, pos.y, pos.z)
        _hasLookTarget.value = true
      } else {
        _hasLookTarget.value = false
      }
    },
    setEnvMap(tex) {
      if (!tex) return
      hunter.envMap = tex
      for (const m of Object.values(hunter.mat)) {
        if ('envMap' in m) {
          m.envMap = tex
          m.needsUpdate = true
        }
      }
      if (hunter.body?.material) {
        hunter.body.material.envMap = tex
        hunter.body.material.needsUpdate = true
      }
    },
    triggerAttack() {
      hunter.triggerAttack()
    },
    doMove(name) {
      return hunter.doMove(name)
    },
    get lunge() {
      return hunter.lunge || 0
    },
    get busy() {
      return hunter.busy
    },
    pose(dt, t, a, ride = null, wind = 1.0, vy = 0) {
      const seated = a.mount && a.mount !== 'train'
      const spd = Math.abs(a.speed || 0)

      // Map emote labels to HeroCharacter emotes (cancels automatically on move/attack)
      const emoteKey = EMOTE_ALIAS[a.emote] || a.emote || null
      if (emoteKey !== lastEmote) {
        lastEmote = emoteKey
        hunter.setEmote(emoteKey)
      }

      // Resolve animation mode
      if (a.mount === 'horse') state.mode = 'RIDE_HORSE'
      else if (a.mount === 'car') state.mode = 'DRIVE_CAR'
      else if (a.mount === 'bike') state.mode = 'RIDE_BIKE'
      else if (a.dodge > 0) state.mode = 'DODGE_ROLL'
      else if (a.guard > 0) state.mode = 'PARRY_STANCE'
      else if (a.air) state.mode = vy > 0 ? 'JUMP' : 'FALL'
      else if (spd > 5.0) state.mode = 'SPRINT'
      else if (spd > 2.6) state.mode = 'RUN'
      else if (spd > 0.25) state.mode = 'WALK'
      else state.mode = 'IDLE'

      state.speed = spd
      state.grounded = !a.air
      state.velocity.set(0, vy, spd)
      state.lookYaw = -a.look || 0
      state.lookPitch = 0
      state.windVec.set(1.2 * wind, 0.1, 0.45 * wind)

      const rx = root.position.x
      const ry = root.position.y
      const rz = root.position.z
      const moved = Number.isFinite(_lastRootX)
        ? Math.hypot(rx - _lastRootX, ry - _lastRootY, rz - _lastRootZ)
        : Infinity
      const isStationary = spd < 0.08 && !a.air && moved < 0.02
      const canGround = !seated && !a.swimming
      const needGroundSample = canGround && (!isStationary || !_groundSettled)

      // Populate live terrain heights & slope normals under each foot
      if (canGround && _j.footL && _j.footR) {
        if (needGroundSample) {
          _gCacheLen = 0
          _j.footL.getWorldPosition(_footPosL)
          _j.footR.getWorldPosition(_footPosR)
          state.groundHeightL = _cachedFloorAt(_footPosL.x, _footPosL.z)
          state.groundHeightR = _cachedFloorAt(_footPosR.x, _footPosR.z)
          animRig.sampleGroundNormal(_footPosL.x, _footPosL.z, _groundFn, state.groundNormalL)
          animRig.sampleGroundNormal(_footPosR.x, _footPosR.z, _groundFn, state.groundNormalR)
        }
      } else {
        _gCacheLen = 0
        _groundSettled = false
        state.groundHeightL = undefined
        state.groundHeightR = undefined
        state.groundNormalL.set(0, 1, 0)
        state.groundNormalR.set(0, 1, 0)
      }

      if (seated && ride?.sockets) {
        const s = ride.sockets
        s.seat.getWorldPosition(seatPos)
        s.seat.getWorldQuaternion(seatQuat)
        targets.leftHand = s.leftHand
        targets.rightHand = s.rightHand
        targets.leftFoot = s.leftFoot
        targets.rightFoot = s.rightFoot
        state.ikTargets = targets
        if (ride.id === 'bike' && ride.body) state.vehicleRoll = ride.body.rotation.z
      } else {
        state.ikTargets = null
        state.vehicleRoll = 0
      }

      shadow.visible = !seated && !a.air && !a.swimming
      const targetPitch = a.swimming ? -0.95 : 0
      hunter.group.rotation.x += (targetPitch - hunter.group.rotation.x) * Math.min(1, dt * 7)
      hunter.update(dt, state)

      // Apply animation rig techniques on top of base pose
      hunter.group.getWorldDirection(_fwd)
      _right.crossVectors(_up, _fwd).normalize()
      if (hunter._scarfAnchor) hunter._scarfAnchor.getWorldPosition(_anchorPos)
      else _anchorPos.copy(root.position).setY(root.position.y + 1.65)
      if (needGroundSample) {
        animRig.updateFootIKAndSlope({
          leftLeg: _leftLeg,
          rightLeg: _rightLeg,
          pelvis: _j.pelvis,
          groundFn: _groundFn,
          dt,
          isAirborne: !!a.air,
          isSwimming: !!a.swimming,
        })
        _groundSettled = isStationary
      } else if (!canGround) {
        _groundSettled = false
      }
      _lastRootX = rx
      _lastRootY = ry
      _lastRootZ = rz

      animRig.updateHeadLookAt({
        head: _j.head,
        neck: _j.neck,
        root: hunter.group,
        targetWorldPos: _hasLookTarget.value ? _headTarget : null,
        dt,
      })
      animRig.updateCapeSpringAndCollision({
        anchorWorldPos: _anchorPos,
        forwardDir: _fwd,
        upDir: _up,
        rightDir: _right,
        velocity: state.velocity,
        windVec: state.windVec,
        stepBob: spd > 0.25 && !a.air ? Math.sin(t * 9.5) * Math.min(1, spd * 0.2) : 0,
        dt,
      })
    },
    dispose() {
      hunter.dispose()
      root.removeFromParent()
    },
  }
}
