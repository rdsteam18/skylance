// src/entities/HeroMoves.js
// Keyframed fighting moves and emotes. Pure data.
// Key: [time 0..1, {joint:[x,y,z]}, pelvisHeightOffset, bodySpinRadians]
// -X swings a limb forward / up, +X bends a knee or leans forward. Arm spread: left +Z, right -Z.
const TAU = Math.PI * 2;

const GUARD = {
  spineLower: [0.08, 0, 0], chest: [0, -0.18, 0], neck: [0, 0.16, 0],
  upperArmL: [-0.55, 0, 0.3], forearmL: [-1.35, 0, 0], upperArmR: [-0.2, 0, -0.35], forearmR: [-1.1, 0, 0],
  thighL: [-0.42, 0, 0.14], shinL: [0.55, 0, 0], footL: [-0.13, 0, 0],
  thighR: [0.12, 0, -0.14], shinR: [0.42, 0, 0], footR: [-0.5, 0, 0],
};
const REST = {
  upperArmL: [0.04, 0, 0.12], forearmL: [-0.18, 0, 0], upperArmR: [0.04, 0, -0.12], forearmR: [-0.18, 0, 0],
  thighL: [-0.04, 0, 0.03], shinL: [0.08, 0, 0], thighR: [-0.04, 0, -0.03], shinR: [0.08, 0, 0],
};
const g = (p) => ({ ...GUARD, ...p });
const r = (p) => ({ ...REST, ...p });

export const MOVES = {
  // ---- fighting style: low dual-blade stance, spins and kicks
  HIGH_KICK: { time: 0.75, combat: true, lunge: 0.8, keys: [
    [0, GUARD, -0.08],
    [0.25, g({ thighR: [-1.2, 0, -0.1], shinR: [1.9, 0, 0], spineLower: [-0.05, 0, 0] }), -0.03],
    [0.45, g({ thighR: [-2.05, 0, -0.12], shinR: [0.1, 0, 0], footR: [0.4, 0, 0], spineLower: [-0.28, 0, 0], spineUpper: [-0.12, 0, 0], upperArmR: [0.55, 0, -0.6], upperArmL: [-0.8, 0, 0.5] }), 0],
    [0.65, g({ thighR: [-1.1, 0, -0.1], shinR: [1.6, 0, 0] }), -0.05],
    [1, GUARD, -0.08]] },
  SPIN_SLASH: { time: 0.8, combat: true, lunge: 2.2, keys: [
    [0, GUARD, -0.1, 0],
    [0.2, g({ chest: [0, -0.6, 0], upperArmR: [-1.3, 0, -0.3], forearmR: [-1.4, 0, 0] }), -0.18, -0.4],
    [0.7, g({ upperArmL: [-0.15, 0, 1.45], forearmL: [-0.15, 0, 0], upperArmR: [-0.15, 0, -1.45], forearmR: [-0.15, 0, 0], chest: [0, 0.2, 0] }), -0.08, TAU + 0.3],
    [1, GUARD, -0.08, TAU]] },
  RISING_SLASH: { time: 0.7, combat: true, lunge: 1.4, keys: [
    [0, GUARD, -0.08],
    [0.28, g({ spineLower: [0.5, 0, 0], upperArmL: [0.5, 0, 0.3], upperArmR: [0.5, 0, -0.3], thighL: [-1.1, 0, 0.15], shinL: [1.5, 0, 0], shinR: [1.3, 0, 0] }), -0.3],
    [0.52, g({ spineLower: [-0.22, 0, 0], chest: [-0.15, 0, 0], upperArmL: [-2.8, 0, 0.35], upperArmR: [-2.6, 0, -0.35], forearmL: [-0.2, 0, 0], forearmR: [-0.3, 0, 0], thighL: [-0.9, 0, 0.05], shinL: [1.5, 0, 0], thighR: [0.2, 0, -0.05], shinR: [0.2, 0, 0] }), 0.3],
    [1, GUARD, -0.08]] },
  GROUND_STRIKE: { time: 1.0, combat: true, lunge: 0.6, keys: [
    [0, GUARD, -0.08],
    [0.35, g({ spineLower: [-0.3, 0, 0], upperArmL: [-2.9, 0, 0.2], upperArmR: [-2.9, 0, -0.2], forearmL: [-0.7, 0, 0], forearmR: [-0.7, 0, 0], thighL: [-1.2, 0, 0.1], shinL: [1.8, 0, 0], thighR: [-0.6, 0, -0.1], shinR: [1.6, 0, 0] }), 0.35],
    [0.52, g({ spineLower: [0.55, 0, 0], spineUpper: [0.3, 0, 0], neck: [-0.5, 0, 0], upperArmL: [-0.9, 0, 0.35], upperArmR: [-0.9, 0, -0.35], forearmL: [-0.2, 0, 0], forearmR: [-0.2, 0, 0], thighL: [-1.45, 0, 0.2], shinL: [1.75, 0, 0], thighR: [0.15, 0, -0.15], shinR: [1.7, 0, 0] }), -0.46],
    [0.75, g({ spineLower: [0.5, 0, 0], neck: [-0.4, 0, 0], upperArmL: [-0.8, 0, 0.4], upperArmR: [-0.8, 0, -0.4], thighL: [-1.45, 0, 0.2], shinL: [1.75, 0, 0], shinR: [1.7, 0, 0] }), -0.45],
    [1, GUARD, -0.08]] },
  DASH_STAB: { time: 0.55, combat: true, lunge: 5.5, keys: [
    [0, GUARD, -0.1],
    [0.25, g({ upperArmR: [0.6, 0, -0.3], forearmR: [-1.9, 0, 0], chest: [0, -0.5, 0] }), -0.2],
    [0.5, g({ spineLower: [0.4, 0, 0], chest: [0.05, 0.45, 0], neck: [-0.3, -0.35, 0], upperArmR: [-1.65, 0, -0.05], forearmR: [-0.05, 0, 0], upperArmL: [0.8, 0, 0.4], thighL: [-1.15, 0, 0.08], shinL: [1.05, 0, 0], thighR: [0.75, 0, -0.08], shinR: [0.25, 0, 0] }), -0.22],
    [1, GUARD, -0.08]] },
  SWEEP: { time: 0.8, combat: true, lunge: 0.4, keys: [
    [0, GUARD, -0.1, 0],
    [0.22, g({ spineLower: [0.55, 0, 0], thighL: [-1.7, 0, 0.3], shinL: [2.1, 0, 0], thighR: [-0.3, 0, -0.9], shinR: [0.2, 0, 0] }), -0.5, -0.5],
    [0.72, g({ spineLower: [0.55, 0, 0], thighL: [-1.7, 0, 0.3], shinL: [2.1, 0, 0], thighR: [-0.5, 0, -1.1], shinR: [0.05, 0, 0], upperArmL: [-0.6, 0, 1.1] }), -0.5, TAU],
    [1, GUARD, -0.08, TAU]] },

  // ---- emotes
  BOW: { time: 2.2, keys: [[0, REST],
    [0.35, r({ spineLower: [0.45, 0, 0], spineUpper: [0.35, 0, 0], neck: [0.2, 0, 0], upperArmR: [-0.6, 0, 0.3], forearmR: [-1.5, 0, 0] })],
    [0.65, r({ spineLower: [0.45, 0, 0], spineUpper: [0.35, 0, 0], neck: [0.2, 0, 0], upperArmR: [-0.6, 0, 0.3], forearmR: [-1.5, 0, 0] })],
    [1, REST]] },
  SALUTE: { time: 2.0, keys: [[0, REST],
    [0.2, r({ upperArmR: [-0.4, 0, -1.5], forearmR: [0, 0, -2.5], chest: [-0.07, 0, 0] })],
    [0.8, r({ upperArmR: [-0.4, 0, -1.5], forearmR: [0, 0, -2.5], chest: [-0.07, 0, 0] })],
    [1, REST]] },
  ARMS_CROSSED: { time: 0.6, loop: true, keys: [[0, REST],
    [1, r({ upperArmL: [-0.35, -0.55, 0.15], forearmL: [-1.75, 0, 0], upperArmR: [-0.5, 0.55, -0.15], forearmR: [-1.6, 0, 0], chest: [-0.06, 0, 0], thighL: [-0.04, 0, 0.09], thighR: [-0.04, 0, -0.09] })]] },
  CHEER: { time: 2.0, keys: [[0, REST],
    [0.18, r({ upperArmL: [-2.6, 0, 0.45], upperArmR: [-2.6, 0, -0.45], forearmL: [-1.2, 0, 0], forearmR: [-1.2, 0, 0] }), -0.1],
    [0.38, r({ upperArmL: [-2.95, 0, 0.3], upperArmR: [-2.95, 0, -0.3], chest: [-0.2, 0, 0], neck: [-0.2, 0, 0] }), 0.12],
    [0.58, r({ upperArmL: [-2.6, 0, 0.45], upperArmR: [-2.6, 0, -0.45], forearmL: [-1.2, 0, 0], forearmR: [-1.2, 0, 0] }), -0.08],
    [0.78, r({ upperArmL: [-2.95, 0, 0.3], upperArmR: [-2.95, 0, -0.3], chest: [-0.2, 0, 0] }), 0.1],
    [1, REST]] },
  MEDITATE: { time: 1.2, loop: true, floor: true, keys: [[0, REST],
    [1, r({ thighL: [-1.45, 0, 0.95], shinL: [2.35, 0, 0], thighR: [-1.55, 0, -0.95], shinR: [2.35, 0, 0], upperArmL: [-0.35, 0, 0.35], upperArmR: [-0.35, 0, -0.35], forearmL: [-0.75, 0, 0], forearmR: [-0.75, 0, 0] }), -0.74]] },
  TAUNT: { time: 1.8, keys: [[0, REST],
    [0.25, r({ upperArmR: [-1.4, 0, -0.1], forearmR: [-0.5, 0, 0], chest: [0, 0.25, 0], pelvis: [0, 0, 0.07], head: [-0.1, 0, 0.1] })],
    [0.42, r({ upperArmR: [-1.4, 0, -0.1], forearmR: [-1.6, 0, 0], chest: [0, 0.25, 0], head: [-0.1, 0, 0.1] })],
    [0.58, r({ upperArmR: [-1.4, 0, -0.1], forearmR: [-0.5, 0, 0], chest: [0, 0.25, 0], head: [-0.1, 0, 0.1] })],
    [0.74, r({ upperArmR: [-1.4, 0, -0.1], forearmR: [-1.6, 0, 0], chest: [0, 0.25, 0] })],
    [1, REST]] },
  STRETCH: { time: 3.0, keys: [[0, REST],
    [0.3, r({ upperArmL: [-3.0, 0, -0.1], upperArmR: [-3.0, 0, 0.1], spineLower: [-0.15, 0, 0], chest: [-0.15, 0, 0] })],
    [0.5, r({ upperArmL: [-3.0, 0, -0.1], upperArmR: [-3.0, 0, 0.1], spineLower: [0, 0, 0.3], chest: [0, 0, 0.2] })],
    [0.75, r({ upperArmL: [-3.0, 0, -0.1], upperArmR: [-3.0, 0, 0.1], spineLower: [0, 0, -0.3], chest: [0, 0, -0.2] })],
    [1, REST]] },
};

const smooth = (t) => t * t * (3 - 2 * t);

/** Writes the pose at k (0..1) into `pose` (x,y,z per joint). Returns [pelvisOffset, spin]. */
export function sampleMove(move, k, index, pose, out) {
  const keys = move.keys;
  let i = 1;
  while (i < keys.length - 1 && k > keys[i][0]) i++;
  const a = keys[i - 1], b = keys[i];
  const span = b[0] - a[0];
  const t = span > 1e-6 ? smooth(Math.min(1, Math.max(0, (k - a[0]) / span))) : 1;
  pose.fill(0);
  for (const name in b[1]) if (!a[1][name]) add(pose, index[name], b[1][name], t);
  for (const name in a[1]) add(pose, index[name], a[1][name], 1 - t);
  for (const name in b[1]) if (a[1][name]) add(pose, index[name], b[1][name], t);
  out[0] = (a[2] || 0) + ((b[2] || 0) - (a[2] || 0)) * t;
  out[1] = (a[3] || 0) + ((b[3] || 0) - (a[3] || 0)) * t;
  return out;
}

function add(pose, j, v, w) {
  if (j === undefined || !v) return;
  pose[j * 3] += v[0] * w; pose[j * 3 + 1] += v[1] * w; pose[j * 3 + 2] += v[2] * w;
}
