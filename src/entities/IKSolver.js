// src/entities/IKSolver.js  (Three.js r180)
// Analytic two-bone IK. All scratch objects are module level, so the solve path
// creates no objects. Not re-entrant (fine on the single JS thread).
import * as THREE from 'three';

const EPS = 1e-4;

const _dir = new THREE.Vector3();
const _perp = new THREE.Vector3();
const _root = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _end = new THREE.Vector3();
const _newMid = new THREE.Vector3();
const _newEnd = new THREE.Vector3();
const _from = new THREE.Vector3();
const _to = new THREE.Vector3();
const _delta = new THREE.Quaternion();
const _world = new THREE.Quaternion();
const _parent = new THREE.Quaternion();
const _rootAnim = new THREE.Quaternion();
const _midAnim = new THREE.Quaternion();

/**
 * Position-space solve using the law of cosines.
 * midPos and endPos are OVERWRITTEN with the solved positions.
 * Bone lengths are taken from the incoming positions.
 *
 * @param {THREE.Vector3} rootPos  shoulder / hip (world)
 * @param {THREE.Vector3} midPos   elbow / knee (world, in-out)
 * @param {THREE.Vector3} endPos   wrist / ankle (world, in-out)
 * @param {THREE.Vector3} targetPos desired end position (world)
 * @param {THREE.Vector3} poleDir  direction the elbow / knee should point (world)
 * @returns {boolean} false if the target was out of reach and got clamped
 */
export function solveTwoBoneIK(rootPos, midPos, endPos, targetPos, poleDir) {
  const a = rootPos.distanceTo(midPos);
  const b = midPos.distanceTo(endPos);
  if (a < EPS || b < EPS) return false;

  _dir.subVectors(targetPos, rootPos);
  const raw = _dir.length();
  if (raw < EPS) _dir.set(0, -1, 0);
  else _dir.multiplyScalar(1 / raw);

  // Stay a hair inside full extension to avoid knee popping.
  const min = Math.abs(a - b) + EPS;
  const max = (a + b) * 0.999;
  const d = Math.min(max, Math.max(min, raw));

  // Pole projected on the plane perpendicular to the root->target axis.
  _perp.copy(poleDir).addScaledVector(_dir, -poleDir.dot(_dir));
  if (_perp.lengthSq() < EPS) {
    _perp.set(0, 0, 1).addScaledVector(_dir, -_dir.z);
    if (_perp.lengthSq() < EPS) _perp.set(1, 0, 0).addScaledVector(_dir, -_dir.x);
  }
  _perp.normalize();

  const cosA = Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d)));
  const sinA = Math.sqrt(1 - cosA * cosA);

  midPos.copy(rootPos).addScaledVector(_dir, a * cosA).addScaledVector(_perp, a * sinA);
  endPos.copy(rootPos).addScaledVector(_dir, d);
  return raw >= min && raw <= max;
}

/** Set a joint's world rotation (assumes no non-uniform scale up the chain). */
export function setWorldQuaternion(bone, worldQuat) {
  bone.parent.getWorldQuaternion(_parent).invert();
  bone.quaternion.multiplyQuaternions(_parent, worldQuat);
}

// Rotate `bone` so the world direction `from` becomes `to`.
function aimBone(bone, from, to) {
  _delta.setFromUnitVectors(from.normalize(), to.normalize());
  bone.getWorldQuaternion(_world);
  _world.premultiply(_delta);
  setWorldQuaternion(bone, _world);
}

/**
 * Apply the solve to a root -> mid -> end joint chain, on top of the animated pose.
 * weight 0 keeps the animation, 1 is full IK.
 */
export function applyTwoBoneIK(root, mid, end, targetPos, poleDir, weight = 1) {
  if (weight <= 0.001) return true;

  root.getWorldPosition(_root);
  mid.getWorldPosition(_mid);
  end.getWorldPosition(_end);
  _newMid.copy(_mid);
  _newEnd.copy(_end);
  const reached = solveTwoBoneIK(_root, _newMid, _newEnd, targetPos, poleDir);

  _rootAnim.copy(root.quaternion);
  _midAnim.copy(mid.quaternion);

  _from.subVectors(_mid, _root);
  _to.subVectors(_newMid, _root);
  aimBone(root, _from, _to);
  root.updateWorldMatrix(false, true);

  mid.getWorldPosition(_mid);
  end.getWorldPosition(_end);
  _from.subVectors(_end, _mid);
  _to.subVectors(_newEnd, _mid);
  aimBone(mid, _from, _to);

  if (weight < 1) {
    root.quaternion.slerp(_rootAnim, 1 - weight);
    mid.quaternion.slerp(_midAnim, 1 - weight);
  }
  root.updateWorldMatrix(false, true);
  return reached;
}
