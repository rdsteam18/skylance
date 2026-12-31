// src/entities/CharacterAnimationRig.js  (Three.js r180)
// Standalone procedural character animation rig combining 5 techniques:
//   1. Foot IK (TwoBoneIK via ./IKSolver.js)
//   2. Ground alignment (3-point finite-difference slope normal, clamped ±28°)
//   3. Head/neck look-at (local character space, clamped ±58° yaw / ±30° pitch)
//   4. Spring bones (damped Verlet cape chain with wind, velocity lag, turning inertia, step bob)
//   5. Cloth collision (torso sphere + pelvis/thigh capsule push-out constraints)
//
// Zero per-frame GC allocations: all scratch vectors, quaternions, and Eulers are pre-allocated.

import * as THREE from 'three';
import { applyTwoBoneIK, setWorldQuaternion } from './IKSolver.js';

const EPS = 1e-5;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const NORMAL_SAMPLE_EPS = 0.12;
const MAX_SLOPE_RAD = 28 * DEG2RAD;
const BEHIND_LOOK_LIMIT_RAD = 115 * DEG2RAD;
const DEFAULT_MAX_YAW = 1.01;   // ~57.9° (±58°)
const DEFAULT_MAX_PITCH = 0.52; // ~29.8° (±30°)
const DEFAULT_GRAVITY = -9.81;
const CLOTH_MARGIN = 0.02;

const _UP = new THREE.Vector3(0, 1, 0);
const _FWD = new THREE.Vector3(0, 0, 1);

// Module-level scratch objects for zero per-frame allocations (non-reentrant, single JS thread).
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _hipPosL = new THREE.Vector3();
const _hipPosR = new THREE.Vector3();
const _footPosL = new THREE.Vector3();
const _footPosR = new THREE.Vector3();
const _targetPosL = new THREE.Vector3();
const _targetPosR = new THREE.Vector3();
const _poleDir = new THREE.Vector3();
const _groundNormal = new THREE.Vector3();
const _tiltAxis = new THREE.Vector3();
const _slopeQuat = new THREE.Quaternion();
const _charYawQuat = new THREE.Quaternion();
const _baseFootQuat = new THREE.Quaternion();
const _targetWorldQuat = new THREE.Quaternion();
const _pelvisWorldQuat = new THREE.Quaternion();

const _headWorldPos = new THREE.Vector3();
const _refWorldQuat = new THREE.Quaternion();
const _refInvQuat = new THREE.Quaternion();
const _toTarget = new THREE.Vector3();
const _localDir = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _neckTargetQuat = new THREE.Quaternion();
const _headTargetQuat = new THREE.Quaternion();
const _identityQuat = new THREE.Quaternion();

const _capeFwd = new THREE.Vector3();
const _capeUp = new THREE.Vector3();
const _capeRight = new THREE.Vector3();
const _capeVel = new THREE.Vector3();
const _capeAcc = new THREE.Vector3();
const _turnDelta = new THREE.Vector3();
const _torsoCenter = new THREE.Vector3();
const _capA = new THREE.Vector3();
const _capB = new THREE.Vector3();
const _capAB = new THREE.Vector3();
const _capClosest = new THREE.Vector3();
const _capDiff = new THREE.Vector3();
const _capLat = new THREE.Vector3();
const _segDir = new THREE.Vector3();
const _segMid = new THREE.Vector3();
const _segDown = new THREE.Vector3(0, -1, 0);
const _meshQuat = new THREE.Quaternion();
const _meshBasis = new THREE.Matrix4();
const _meshX = new THREE.Vector3();
const _meshY = new THREE.Vector3();
const _meshZ = new THREE.Vector3();

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function expBlend(rate, dt) {
  return 1 - Math.exp(-rate * dt);
}

function isFiniteVec(v) {
  return !!v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

function quatApproxEqual(a, b, tol = 1e-4) {
  const dot = Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w);
  return dot >= 1 - tol;
}

function quatAngleDeg(q) {
  const w = clamp(Math.abs(q.w), 0, 1);
  return 2 * Math.acos(w) * RAD2DEG;
}

/**
 * Push a cloth node strictly outside a body volume (sphere when `a === b`, capsule otherwise).
 * Nodes penetrating the front hemisphere are routed laterally/backward so the cape never pops
 * through the chest onto the front of the character.
 */
function resolveCapsuleCollision(node, a, b, radius, fwd, right) {
  let closest = a;
  if (a !== b) {
    _capAB.subVectors(b, a);
    const abLenSq = _capAB.lengthSq();
    const t = abLenSq > 1e-8 ? clamp(_capDiff.subVectors(node, a).dot(_capAB) / abLenSq, 0, 1) : 0;
    _capClosest.copy(a).addScaledVector(_capAB, t);
    closest = _capClosest;
  }

  _capDiff.subVectors(node, closest);
  const distSq = _capDiff.lengthSq();
  const rSq = radius * radius;
  if (distSq >= rSq) return false;

  if (distSq < 1e-10) {
    node.copy(closest).addScaledVector(fwd, -radius);
    return true;
  }

  const fwdDot = _capDiff.dot(fwd);
  if (fwdDot > 0) {
    // Route laterally (along right/left) and strictly backward (-fwd); never push upward over the head.
    const sideDot = right ? _capDiff.dot(right) : 0;
    if (Math.abs(sideDot) > 0.03 && right) {
      _capLat.copy(right).multiplyScalar(sideDot > 0 ? 0.65 : -0.65).addScaledVector(fwd, -0.76).normalize();
      node.copy(closest).addScaledVector(_capLat, radius);
    } else {
      node.copy(closest).addScaledVector(fwd, -radius);
    }
    return true;
  }

  const invDist = 1 / Math.sqrt(distSq);
  node.copy(closest).addScaledVector(_capDiff, radius * invDist);
  return true;
}

export class CharacterAnimationRig {
  /**
   * @param {object} [opts]
   * @param {number} [opts.capeNodes=4]   Total nodes in Verlet chain (index 0 pinned to anchor).
   * @param {number} [opts.capeSegLen=0.24] Distance between consecutive cape nodes (metres).
   */
  constructor({ capeNodes = 4, capeSegLen = 0.24 } = {}) {
    this.capeNodes = Math.max(2, Math.floor(capeNodes) || 4);
    this.capeSegLen = Math.max(0.02, Number.isFinite(capeSegLen) ? capeSegLen : 0.24);

    // Pre-allocated Verlet chain buffers (zero per-frame allocation).
    this._capePos = new Array(this.capeNodes);
    this._capePrev = new Array(this.capeNodes);
    for (let i = 0; i < this.capeNodes; i++) {
      this._capePos[i] = new THREE.Vector3();
      this._capePrev[i] = new THREE.Vector3();
    }
    this._capeInitialized = false;
    this._prevForward = new THREE.Vector3(0, 0, 1);
    this._capeTipLag = 0;
    this._collisionsResolved = 0;

    // Foot IK & ground alignment state.
    this._pelvisOffset = 0;
    this._appliedPelvisOffset = 0;
    this._lastPelvisY = NaN;
    this._leftSlopeQuat = new THREE.Quaternion();
    this._rightSlopeQuat = new THREE.Quaternion();
    this._leftSlopeDeg = 0;
    this._rightSlopeDeg = 0;

    // Head/neck look-at state.
    this._curHeadQuat = new THREE.Quaternion();
    this._curNeckQuat = new THREE.Quaternion();
    this._headBaseQuat = new THREE.Quaternion();
    this._neckBaseQuat = new THREE.Quaternion();
    this._lastWrittenHeadQuat = new THREE.Quaternion();
    this._lastWrittenNeckQuat = new THREE.Quaternion();
    this._hasHeadHistory = false;
    this._hasNeckHistory = false;
    this._headYawDeg = 0;

    // Reused stats object so getStats() allocates nothing.
    this._stats = {
      pelvisOffset: 0,
      leftSlopeDeg: 0,
      rightSlopeDeg: 0,
      headYawDeg: 0,
      capeTipLag: 0,
      collisionsResolved: 0,
    };
  }

  /** Direct read-only reference to the pre-allocated Verlet cape node positions. */
  get capePositions() {
    return this._capePos;
  }

  /**
   * Fast 3-point finite-difference surface normal lookup.
   * Always writes a unit vector pointing upward; NaN-safe fallback to (0, 1, 0).
   *
   * @param {number} x
   * @param {number} z
   * @param {(x: number, z: number) => number} groundFn
   * @param {THREE.Vector3} [outNormal]
   * @returns {THREE.Vector3}
   */
  sampleGroundNormal(x, z, groundFn, outNormal) {
    const out = outNormal || _groundNormal;
    if (typeof groundFn !== 'function' || !Number.isFinite(x) || !Number.isFinite(z)) {
      return out.set(0, 1, 0);
    }

    const e = NORMAL_SAMPLE_EPS;
    const h0 = groundFn(x, z);
    const hx = groundFn(x + e, z);
    const hz = groundFn(x, z + e);
    if (!Number.isFinite(h0) || !Number.isFinite(hx) || !Number.isFinite(hz)) {
      return out.set(0, 1, 0);
    }

    const nx = -(hx - h0) / e;
    const ny = 1;
    const nz = -(hz - h0) / e;
    const lenSq = nx * nx + ny * ny + nz * nz;
    if (!Number.isFinite(lenSq) || lenSq < 1e-10) {
      return out.set(0, 1, 0);
    }
    const inv = 1 / Math.sqrt(lenSq);
    return out.set(nx * inv, ny * inv, nz * inv);
  }

  /**
   * Solves foot IK (TwoBoneIK) and sole ground-slope alignment for both legs.
   * Gracefully skips missing joints so any hero/NPC rig layout can use it.
   *
   * @param {object} params
   * @param {object} [params.leftLeg]  { hip, knee, ankle, foot, restFootQuat, soleOffset, poleDir }
   * @param {object} [params.rightLeg] { hip, knee, ankle, foot, restFootQuat, soleOffset, poleDir }
   * @param {THREE.Object3D} [params.pelvis]
   * @param {(x: number, z: number) => number} params.groundFn
   * @param {number} [params.stepHeight=0.52]
   * @param {number} [params.dt=0.016]
   * @param {boolean} [params.isAirborne=false]
   * @param {boolean} [params.isSwimming=false]
   */
  updateFootIKAndSlope({
    leftLeg,
    rightLeg,
    pelvis,
    groundFn,
    stepHeight = 0.52,
    dt = 0.016,
    isAirborne = false,
    isSwimming = false,
  } = {}) {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 1 / 60;
    const blend = expBlend(14, safeDt);
    const slopeBlend = expBlend(12, safeDt);
    const maxStep = Number.isFinite(stepHeight) && stepHeight > 0 ? stepHeight : 0.52;

    // Recover base pelvis Y if caller did not overwrite pelvis.position.y since our last call.
    if (pelvis && Number.isFinite(pelvis.position.y)) {
      if (Number.isFinite(this._lastPelvisY) && Math.abs(pelvis.position.y - this._lastPelvisY) < EPS) {
        pelvis.position.y -= this._appliedPelvisOffset;
      }
      pelvis.updateWorldMatrix(true, true);
    }

    const canGround = !isAirborne && !isSwimming && typeof groundFn === 'function';
    if (!canGround) {
      this._pelvisOffset += (0 - this._pelvisOffset) * blend;
      if (Math.abs(this._pelvisOffset) < 1e-4) this._pelvisOffset = 0;

      if (pelvis) {
        pelvis.position.y += this._pelvisOffset;
        this._appliedPelvisOffset = this._pelvisOffset;
        this._lastPelvisY = pelvis.position.y;
        pelvis.updateWorldMatrix(true, true);
      }

      this._leftSlopeQuat.slerp(_identityQuat, slopeBlend);
      this._rightSlopeQuat.slerp(_identityQuat, slopeBlend);
      this._leftSlopeDeg = quatAngleDeg(this._leftSlopeQuat);
      this._rightSlopeDeg = quatAngleDeg(this._rightSlopeQuat);
      return;
    }

    // Derive character upright yaw quaternion & default forward pole direction.
    this._extractCharYaw(pelvis, leftLeg, rightLeg, _charYawQuat, _poleDir);

    const hasLeft = this._prepareLegTarget(leftLeg, groundFn, maxStep, _hipPosL, _footPosL, _targetPosL);
    const hasRight = this._prepareLegTarget(rightLeg, groundFn, maxStep, _hipPosR, _footPosR, _targetPosR);

    // Compute minimal downward pelvis drop so the lowest grounded foot reaches without hyper-extending.
    let neededDrop = 0;
    if (hasLeft) {
      const dropL = this._computeNeededPelvisDrop(leftLeg, _hipPosL, _targetPosL);
      if (dropL < neededDrop) neededDrop = dropL;
    }
    if (hasRight) {
      const dropR = this._computeNeededPelvisDrop(rightLeg, _hipPosR, _targetPosR);
      if (dropR < neededDrop) neededDrop = dropR;
    }
    neededDrop = clamp(neededDrop, -maxStep, 0);

    this._pelvisOffset += (neededDrop - this._pelvisOffset) * blend;
    if (Math.abs(this._pelvisOffset) < 1e-4 && neededDrop === 0) this._pelvisOffset = 0;

    if (pelvis) {
      pelvis.position.y += this._pelvisOffset;
      this._appliedPelvisOffset = this._pelvisOffset;
      this._lastPelvisY = pelvis.position.y;
      pelvis.updateWorldMatrix(true, true);
    }

    if (hasLeft) {
      this._solveLegIKAndSlope(leftLeg, _targetPosL, _poleDir, _charYawQuat, groundFn, slopeBlend, this._leftSlopeQuat);
      this._leftSlopeDeg = quatAngleDeg(this._leftSlopeQuat);
    } else {
      this._leftSlopeQuat.slerp(_identityQuat, slopeBlend);
      this._leftSlopeDeg = quatAngleDeg(this._leftSlopeQuat);
    }

    if (hasRight) {
      this._solveLegIKAndSlope(rightLeg, _targetPosR, _poleDir, _charYawQuat, groundFn, slopeBlend, this._rightSlopeQuat);
      this._rightSlopeDeg = quatAngleDeg(this._rightSlopeQuat);
    } else {
      this._rightSlopeQuat.slerp(_identityQuat, slopeBlend);
      this._rightSlopeDeg = quatAngleDeg(this._rightSlopeQuat);
    }
  }

  _extractCharYaw(pelvis, leftLeg, rightLeg, outYawQuat, outForward) {
    const ref = pelvis || leftLeg?.hip?.parent || rightLeg?.hip?.parent || null;
    if (ref) {
      ref.getWorldQuaternion(_pelvisWorldQuat);
      outForward.copy(_FWD).applyQuaternion(_pelvisWorldQuat);
      outForward.y = 0;
      const lenSq = outForward.lengthSq();
      if (lenSq > 1e-8) {
        outForward.multiplyScalar(1 / Math.sqrt(lenSq));
        const yaw = Math.atan2(outForward.x, outForward.z);
        outYawQuat.setFromAxisAngle(_UP, yaw);
        return;
      }
    }
    outForward.set(0, 0, 1);
    outYawQuat.identity();
  }

  _prepareLegTarget(leg, groundFn, maxStep, outHipPos, outFootPos, outTarget) {
    if (!leg) return false;
    const endBone = leg.ankle || leg.foot;
    if (!leg.hip || !leg.knee || !endBone) return false;

    leg.hip.updateWorldMatrix(true, true);
    leg.hip.getWorldPosition(outHipPos);
    endBone.getWorldPosition(outFootPos);
    if (!isFiniteVec(outHipPos) || !isFiniteVec(outFootPos)) return false;

    const groundY = groundFn(outFootPos.x, outFootPos.z);
    if (!Number.isFinite(groundY)) return false;

    const soleOffset = Number.isFinite(leg.soleOffset) ? leg.soleOffset : 0;
    const rawTargetY = groundY + soleOffset;
    const deltaY = clamp(rawTargetY - outFootPos.y, -maxStep, maxStep);
    outTarget.set(outFootPos.x, outFootPos.y + deltaY, outFootPos.z);
    return true;
  }

  _computeNeededPelvisDrop(leg, hipPos, targetPos) {
    const endBone = leg.ankle || leg.foot;
    leg.knee.getWorldPosition(_vA);
    endBone.getWorldPosition(_vB);
    const lenA = hipPos.distanceTo(_vA);
    const lenB = _vA.distanceTo(_vB);
    if (!Number.isFinite(lenA) || !Number.isFinite(lenB) || lenA < 1e-4 || lenB < 1e-4) return 0;

    const maxReach = (lenA + lenB) * 0.99;
    const dx = targetPos.x - hipPos.x;
    const dz = targetPos.z - hipPos.z;
    const horizSq = dx * dx + dz * dz;
    const maxSq = maxReach * maxReach;
    if (horizSq >= maxSq) {
      // Cannot reach horizontally anyway; bring hip down to target height.
      return Math.min(0, targetPos.y - hipPos.y);
    }

    const availY = Math.sqrt(maxSq - horizSq);
    const maxHipY = targetPos.y + availY;
    return maxHipY < hipPos.y ? maxHipY - hipPos.y : 0;
  }

  _solveLegIKAndSlope(leg, targetPos, defaultPoleDir, charYawQuat, groundFn, slopeBlend, stateSlopeQuat) {
    const endBone = leg.ankle || leg.foot;
    const footBone = leg.foot || leg.ankle;
    const pole = isFiniteVec(leg.poleDir) ? leg.poleDir : defaultPoleDir;

    applyTwoBoneIK(leg.hip, leg.knee, endBone, targetPos, pole, 1);

    if (!footBone) return;
    this.sampleGroundNormal(targetPos.x, targetPos.z, groundFn, _groundNormal);

    const cosAngle = clamp(_groundNormal.y, -1, 1);
    const rawAngle = Math.acos(cosAngle);
    if (rawAngle > 1e-4) {
      _tiltAxis.crossVectors(_UP, _groundNormal);
      const axisLenSq = _tiltAxis.lengthSq();
      if (axisLenSq > 1e-8) {
        _tiltAxis.multiplyScalar(1 / Math.sqrt(axisLenSq));
        _slopeQuat.setFromAxisAngle(_tiltAxis, Math.min(rawAngle, MAX_SLOPE_RAD));
      } else {
        _slopeQuat.identity();
      }
    } else {
      _slopeQuat.identity();
    }

    stateSlopeQuat.slerp(_slopeQuat, slopeBlend);

    if (leg.restFootQuat) {
      _baseFootQuat.multiplyQuaternions(charYawQuat, leg.restFootQuat);
    } else {
      _baseFootQuat.copy(charYawQuat);
    }

    _targetWorldQuat.multiplyQuaternions(stateSlopeQuat, _baseFootQuat);
    setWorldQuaternion(footBone, _targetWorldQuat);
    footBone.updateWorldMatrix(false, true);
  }

  /**
   * Smoothly rotates the head (and optionally neck) toward targetWorldPos in local character space.
   * Respects human yaw/pitch clamps and returns to neutral when target is null or behind (>115°).
   *
   * @param {object} params
   * @param {THREE.Object3D} params.head
   * @param {THREE.Object3D} [params.neck]
   * @param {THREE.Object3D} [params.root]
   * @param {THREE.Vector3|null} params.targetWorldPos
   * @param {number} [params.dt=0.016]
   * @param {number} [params.maxYaw=1.01]    Radians (~58°).
   * @param {number} [params.maxPitch=0.52]  Radians (~30°).
   * @param {number} [params.blend=1]
   */
  updateHeadLookAt({
    head,
    neck,
    root,
    targetWorldPos,
    dt = 0.016,
    maxYaw = DEFAULT_MAX_YAW,
    maxPitch = DEFAULT_MAX_PITCH,
    blend = 1,
  } = {}) {
    if (!head) return;

    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 1 / 60;
    const w = clamp(Number.isFinite(blend) ? blend : 1, 0, 1);
    const yawLimit = Number.isFinite(maxYaw) && maxYaw >= 0 ? maxYaw : DEFAULT_MAX_YAW;
    const pitchLimit = Number.isFinite(maxPitch) && maxPitch >= 0 ? maxPitch : DEFAULT_MAX_PITCH;

    // Track whether the caller supplied a fresh animated pose or left our last written pose intact.
    if (!this._hasHeadHistory || !quatApproxEqual(head.quaternion, this._lastWrittenHeadQuat)) {
      this._headBaseQuat.copy(head.quaternion);
      this._hasHeadHistory = true;
    }
    if (neck) {
      if (!this._hasNeckHistory || !quatApproxEqual(neck.quaternion, this._lastWrittenNeckQuat)) {
        this._neckBaseQuat.copy(neck.quaternion);
        this._hasNeckHistory = true;
      }
    }

    let desiredYaw = 0;
    let desiredPitch = 0;

    if (w > 0.001 && isFiniteVec(targetWorldPos)) {
      head.updateWorldMatrix(true, false);
      head.getWorldPosition(_headWorldPos);

      const refObj = root || neck?.parent || head.parent || null;
      if (refObj) {
        refObj.updateWorldMatrix(true, false);
        refObj.getWorldQuaternion(_refWorldQuat);
        _refInvQuat.copy(_refWorldQuat).invert();
      } else {
        _refInvQuat.identity();
      }

      _toTarget.subVectors(targetWorldPos, _headWorldPos);
      if (_toTarget.lengthSq() > 1e-6) {
        _localDir.copy(_toTarget).applyQuaternion(_refInvQuat);
        const horiz = Math.hypot(_localDir.x, _localDir.z);
        const rawYaw = Math.atan2(_localDir.x, _localDir.z);

        // Gracefully return to neutral when target is behind the character (>115°).
        if (Math.abs(rawYaw) <= BEHIND_LOOK_LIMIT_RAD) {
          const rawPitch = Math.atan2(_localDir.y, Math.max(horiz, EPS));
          desiredYaw = clamp(rawYaw, -yawLimit, yawLimit) * w;
          desiredPitch = clamp(rawPitch, -pitchLimit, pitchLimit) * w;
        }
      }
    }

    const smoothT = expBlend(10, safeDt);

    // Build exact clamped total look-at quaternion (negative X pitches +Z upward in YXZ).
    _euler.set(-desiredPitch, desiredYaw, 0, 'YXZ');
    _headTargetQuat.setFromEuler(_euler);
    this._curHeadQuat.slerp(_headTargetQuat, smoothT);

    if (neck) {
      // Exact decomposition: neck gets 35%, head gets the remainder so neck * head === _curHeadQuat.
      this._curNeckQuat.copy(_identityQuat).slerp(this._curHeadQuat, 0.35);
      _neckTargetQuat.copy(this._curNeckQuat).invert().multiply(this._curHeadQuat);

      neck.quaternion.multiplyQuaternions(this._neckBaseQuat, this._curNeckQuat);
      this._lastWrittenNeckQuat.copy(neck.quaternion);

      head.quaternion.multiplyQuaternions(this._headBaseQuat, _neckTargetQuat);
      this._lastWrittenHeadQuat.copy(head.quaternion);
    } else {
      head.quaternion.multiplyQuaternions(this._headBaseQuat, this._curHeadQuat);
      this._lastWrittenHeadQuat.copy(head.quaternion);
    }

    _vC.copy(_FWD).applyQuaternion(this._curHeadQuat);
    this._headYawDeg = Math.atan2(_vC.x, _vC.z) * RAD2DEG;
    head.updateWorldMatrix(false, true);
  }

  /**
   * Simulates a damped Verlet cape chain with distance constraints and strict body push-out
   * collision against a torso sphere and a pelvis/thigh capsule.
   *
   * @param {object} params
   * @param {THREE.Vector3} params.anchorWorldPos
   * @param {THREE.Vector3} [params.forwardDir]
   * @param {THREE.Vector3} [params.upDir]
   * @param {THREE.Vector3} [params.rightDir]
   * @param {THREE.Vector3} [params.velocity]
   * @param {THREE.Vector3} [params.windVec]
   * @param {number} [params.stepBob=0]
   * @param {number} [params.dt=0.016]
   * @param {THREE.Object3D[]|null} [params.capeMeshes=null]
   * @param {number} [params.torsoRadius=0.22]
   * @param {number} [params.thighRadius=0.20]
   */
  updateCapeSpringAndCollision({
    anchorWorldPos,
    forwardDir,
    upDir,
    rightDir,
    velocity,
    windVec,
    stepBob = 0,
    dt = 0.016,
    capeMeshes = null,
    torsoRadius = 0.22,
    thighRadius = 0.20,
  } = {}) {
    if (!isFiniteVec(anchorWorldPos)) return;

    const rawDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 1 / 60;
    const n = this.capeNodes;
    const segLen = this.capeSegLen;

    // Build safe orthonormal reference frame.
    if (isFiniteVec(upDir) && upDir.lengthSq() > 1e-8) {
      _capeUp.copy(upDir).normalize();
    } else {
      _capeUp.set(0, 1, 0);
    }

    if (isFiniteVec(forwardDir) && forwardDir.lengthSq() > 1e-8) {
      _capeFwd.copy(forwardDir).normalize();
    } else {
      _capeFwd.set(0, 0, 1);
    }

    if (isFiniteVec(rightDir) && rightDir.lengthSq() > 1e-8) {
      _capeRight.copy(rightDir).normalize();
    } else {
      _capeRight.crossVectors(_capeUp, _capeFwd);
      if (_capeRight.lengthSq() > 1e-8) _capeRight.normalize();
      else _capeRight.set(1, 0, 0);
    }

    // Initialize chain behind the back on first call or after reset().
    if (!this._capeInitialized) {
      for (let i = 0; i < n; i++) {
        this._capePos[i]
          .copy(anchorWorldPos)
          .addScaledVector(_capeUp, -i * segLen)
          .addScaledVector(_capeFwd, -(0.04 * i + (i > 0 ? 0.06 : 0)));
        this._capePrev[i].copy(this._capePos[i]);
      }
      this._prevForward.copy(_capeFwd);
      this._capeInitialized = true;
    }

    // Turning inertia impulse from frame-to-frame heading change.
    _turnDelta.subVectors(_capeFwd, this._prevForward).multiplyScalar(1 / Math.max(rawDt, 0.008));
    this._prevForward.copy(_capeFwd);
    const turnSq = _turnDelta.lengthSq();
    if (turnSq > 100) _turnDelta.multiplyScalar(10 / Math.sqrt(turnSq));

    // Body collision volumes (offset forward into torso/pelvis/thighs from back anchor).
    const rTorso = (Number.isFinite(torsoRadius) && torsoRadius > 0 ? torsoRadius : 0.22) + CLOTH_MARGIN;
    const rThigh = (Number.isFinite(thighRadius) && thighRadius > 0 ? thighRadius : 0.20) + CLOTH_MARGIN;

    _torsoCenter.copy(anchorWorldPos).addScaledVector(_capeFwd, 0.13).addScaledVector(_capeUp, -0.18);
    _capA.copy(anchorWorldPos).addScaledVector(_capeFwd, 0.11).addScaledVector(_capeUp, -0.42);
    _capB.copy(anchorWorldPos).addScaledVector(_capeFwd, 0.10).addScaledVector(_capeUp, -0.88);

    const hasVel = isFiniteVec(velocity);
    const hasWind = isFiniteVec(windVec);
    const bob = Number.isFinite(stepBob) ? stepBob : 0;

    // Sub-step Verlet integration for stability across variable frame rates.
    const subSteps = Math.min(4, Math.max(1, Math.ceil(rawDt / 0.02)));
    const subDt = rawDt / subSteps;
    const subDtSq = subDt * subDt;
    const damping = Math.exp(-3.2 * subDt);

    let resolved = 0;

    for (let s = 0; s < subSteps; s++) {
      this._capePos[0].copy(anchorWorldPos);
      this._capePrev[0].copy(anchorWorldPos);

      for (let i = 1; i < n; i++) {
        const pos = this._capePos[i];
        const prev = this._capePrev[i];
        const depthT = i / (n - 1);

        _capeVel.subVectors(pos, prev).multiplyScalar(damping);
        prev.copy(pos);

        // Gravity + wind + velocity lag + turning inertia + step-bob swing.
        _capeAcc.set(0, DEFAULT_GRAVITY, 0);
        if (hasWind) {
          _capeAcc.addScaledVector(windVec, 0.7 + 0.9 * depthT);
        }
        if (hasVel) {
          _capeAcc.addScaledVector(velocity, -(2.4 + 2.8 * depthT));
        }
        _capeAcc.addScaledVector(_turnDelta, -1.8 * depthT);
        if (bob !== 0) {
          _capeAcc
            .addScaledVector(_capeFwd, -Math.abs(bob) * 3.8 * depthT)
            .addScaledVector(_capeRight, bob * 2.2 * depthT);
        }

        pos.add(_capeVel).addScaledVector(_capeAcc, subDtSq);
      }

      // Distance + cloth-vs-body collision relaxation.
      for (let iter = 0; iter < 3; iter++) {
        this._capePos[0].copy(anchorWorldPos);
        for (let i = 1; i < n; i++) {
          const pPrev = this._capePos[i - 1];
          const pCur = this._capePos[i];

          // Enforce exact segment length from parent node downward.
          _vD.subVectors(pCur, pPrev);
          const lenSq = _vD.lengthSq();
          if (lenSq > 1e-10) {
            pCur.copy(pPrev).addScaledVector(_vD, segLen / Math.sqrt(lenSq));
          } else {
            pCur.copy(pPrev).addScaledVector(_capeUp, -segLen);
          }

          if (resolveCapsuleCollision(pCur, _torsoCenter, _torsoCenter, rTorso, _capeFwd, _capeRight)) resolved++;
          if (resolveCapsuleCollision(pCur, _capA, _capB, rThigh, _capeFwd, _capeRight)) resolved++;
        }
      }
    }

    // Update optional cape mesh transforms (supports segment-count or node-count arrays).
    if (Array.isArray(capeMeshes) && capeMeshes.length > 0) {
      const segMode = capeMeshes.length === n - 1;
      const count = Math.min(capeMeshes.length, segMode ? n - 1 : n);
      for (let i = 0; i < count; i++) {
        const mesh = capeMeshes[i];
        if (!mesh) continue;
        if (segMode) {
          const a = this._capePos[i];
          const b = this._capePos[i + 1];
          _segMid.addVectors(a, b).multiplyScalar(0.5);
          _segDir.subVectors(b, a);
          mesh.position.copy(_segMid);
        } else {
          const a = this._capePos[i];
          const b = this._capePos[Math.min(i + 1, n - 1)];
          mesh.position.copy(a);
          if (i < n - 1) _segDir.subVectors(b, a);
          else _segDir.subVectors(a, this._capePos[i - 1]);
        }

        const dirLenSq = _segDir.lengthSq();
        if (dirLenSq > 1e-10) {
          _segDir.multiplyScalar(1 / Math.sqrt(dirLenSq));
          // Align local -Y down the segment and local +Z outward along the back normal.
          _meshY.copy(_segDir).negate();
          _meshZ.copy(_capeFwd).negate();
          _meshX.crossVectors(_meshY, _meshZ);
          if (_meshX.lengthSq() > 1e-8) {
            _meshX.normalize();
            _meshZ.crossVectors(_meshX, _meshY).normalize();
            _meshBasis.makeBasis(_meshX, _meshY, _meshZ);
            mesh.quaternion.setFromRotationMatrix(_meshBasis);
          } else {
            _meshQuat.setFromUnitVectors(_segDown, _segDir);
            mesh.quaternion.copy(_meshQuat);
          }
        }
      }
    }

    const tip = this._capePos[n - 1];
    this._capeTipLag = Math.hypot(tip.x - anchorWorldPos.x, tip.z - anchorWorldPos.z);
    this._collisionsResolved += resolved;
  }

  /**
   * Convenience orchestrator invoking all 5 animation techniques for whatever joints are provided.
   *
   * @param {number} dt
   * @param {object} [ctx]
   * @returns {object} Live rig stats.
   */
  update(dt, ctx = {}) {
    if (!ctx) return this.getStats();

    if (ctx.leftLeg || ctx.rightLeg) {
      this.updateFootIKAndSlope({
        leftLeg: ctx.leftLeg,
        rightLeg: ctx.rightLeg,
        pelvis: ctx.pelvis,
        groundFn: ctx.groundFn,
        stepHeight: ctx.stepHeight,
        dt,
        isAirborne: ctx.isAirborne,
        isSwimming: ctx.isSwimming,
      });
    }

    if (ctx.head) {
      this.updateHeadLookAt({
        head: ctx.head,
        neck: ctx.neck,
        root: ctx.root,
        targetWorldPos: ctx.targetWorldPos,
        dt,
        maxYaw: ctx.maxYaw,
        maxPitch: ctx.maxPitch,
        blend: ctx.lookAtBlend ?? ctx.blend ?? 1,
      });
    }

    if (ctx.anchorWorldPos) {
      this.updateCapeSpringAndCollision({
        anchorWorldPos: ctx.anchorWorldPos,
        forwardDir: ctx.forwardDir,
        upDir: ctx.upDir,
        rightDir: ctx.rightDir,
        velocity: ctx.velocity,
        windVec: ctx.windVec,
        stepBob: ctx.stepBob,
        dt,
        capeMeshes: ctx.capeMeshes,
        torsoRadius: ctx.torsoRadius,
        thighRadius: ctx.thighRadius,
      });
    }

    return this.getStats();
  }

  /** Live telemetry metrics (reuses internal object for zero allocations). */
  getStats() {
    const s = this._stats;
    s.pelvisOffset = this._pelvisOffset;
    s.leftSlopeDeg = this._leftSlopeDeg;
    s.rightSlopeDeg = this._rightSlopeDeg;
    s.headYawDeg = this._headYawDeg;
    s.capeTipLag = this._capeTipLag;
    s.collisionsResolved = this._collisionsResolved;
    return s;
  }

  /** Clears velocity, spring, pelvis, slope, and look-at history cleanly (e.g. on teleport). */
  reset() {
    this._capeInitialized = false;
    this._prevForward.set(0, 0, 1);
    this._capeTipLag = 0;
    this._collisionsResolved = 0;
    for (let i = 0; i < this.capeNodes; i++) {
      this._capePos[i].set(0, 0, 0);
      this._capePrev[i].set(0, 0, 0);
    }

    this._pelvisOffset = 0;
    this._appliedPelvisOffset = 0;
    this._lastPelvisY = NaN;
    this._leftSlopeQuat.identity();
    this._rightSlopeQuat.identity();
    this._leftSlopeDeg = 0;
    this._rightSlopeDeg = 0;

    this._curHeadQuat.identity();
    this._curNeckQuat.identity();
    this._headBaseQuat.identity();
    this._neckBaseQuat.identity();
    this._lastWrittenHeadQuat.identity();
    this._lastWrittenNeckQuat.identity();
    this._hasHeadHistory = false;
    this._hasNeckHistory = false;
    this._headYawDeg = 0;

    const s = this._stats;
    s.pelvisOffset = 0;
    s.leftSlopeDeg = 0;
    s.rightSlopeDeg = 0;
    s.headYawDeg = 0;
    s.capeTipLag = 0;
    s.collisionsResolved = 0;
  }
}
