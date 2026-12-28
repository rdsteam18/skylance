// src/entities/WeaponData.js
// Weapon stats, attack keyframes and pure geometry. Grip is the origin, the weapon points along +Y.
import { Mesh } from '../world/VillageData.js';

const GUARD = {
  upperArmR: [-0.45, 0, -0.25], forearmR: [-1.05, 0, 0], upperArmL: [-0.55, 0, 0.1], forearmL: [-1.2, 0, 0],
  thighL: [-0.4, 0, 0.12], shinL: [0.5, 0, 0], footL: [-0.1, 0, 0], thighR: [0.15, 0, -0.12], shinR: [0.4, 0, 0], footR: [-0.5, 0, 0],
};
const g = (p) => ({ ...GUARD, ...p });
const move = (time, lunge, keys) => ({ time, lunge, combat: true, keys });
const swing = (time, lunge, side) => move(time, lunge, [[0, GUARD, -0.07],
  [0.3, g({ chest: [0, -0.8 * side, 0], spineUpper: [0, -0.3 * side, 0], upperArmR: [-1.7, 0, -0.7], forearmR: [-1.0, 0, 0] }), -0.1],
  [0.55, g({ chest: [0.1, 0.75 * side, 0], spineUpper: [0.05, 0.35 * side, 0], upperArmR: [-1.15, 0, 0.35], forearmR: [-0.15, 0, 0] }), -0.14],
  [1, GUARD, -0.07]]);

export const WEAPON_MOVES = {
  SWORD_A: swing(0.55, 1.2, 1),
  SWORD_B: swing(0.55, 1.2, -1),
  SPEAR_THRUST: move(0.55, 2.0, [[0, GUARD, -0.08],
    [0.3, g({ chest: [0, -0.5, 0], upperArmR: [0.35, 0, -0.2], forearmR: [-1.8, 0, 0] }), -0.12],
    [0.55, g({ spineLower: [0.25, 0, 0], chest: [0, 0.35, 0], upperArmR: [-1.5, 0, 0], forearmR: [-0.1, 0, 0], thighL: [-0.95, 0, 0.1], shinL: [0.9, 0, 0], thighR: [0.6, 0, -0.1] }), -0.18],
    [1, GUARD, -0.08]]),
  HAMMER_SLAM: move(1.1, 0.5, [[0, GUARD, -0.08],
    [0.45, g({ spineLower: [-0.3, 0, 0], upperArmR: [-2.9, 0, -0.15], forearmR: [-0.7, 0, 0] }), 0],
    [0.62, g({ spineLower: [0.55, 0, 0], spineUpper: [0.3, 0, 0], upperArmR: [-0.85, 0, 0.1], forearmR: [-0.2, 0, 0], thighL: [-0.9, 0, 0.18], shinL: [1.1, 0, 0] }), -0.28],
    [0.8, g({ spineLower: [0.5, 0, 0], upperArmR: [-0.8, 0, 0.1], forearmR: [-0.2, 0, 0], shinL: [1.0, 0, 0] }), -0.26],
    [1, GUARD, -0.08]]),
  BOW_SHOT: move(0.95, 0, [[0, GUARD, -0.03],
    [0.3, g({ chest: [0, -1.0, 0], neck: [0, 0.9, 0], upperArmL: [-1.5, 0, 0.75], forearmL: [-0.05, 0, 0], upperArmR: [-1.4, 0, -0.1], forearmR: [-1.6, 0, 0] }), -0.05],
    [0.6, g({ chest: [0, -1.0, 0], neck: [0, 0.9, 0], upperArmL: [-1.5, 0, 0.75], forearmL: [-0.05, 0, 0], upperArmR: [-1.35, 0, -1.0], forearmR: [-2.3, 0, 0] }), -0.05],
    [0.72, g({ chest: [0, -1.0, 0], neck: [0, 0.9, 0], upperArmL: [-1.5, 0, 0.75], forearmL: [-0.05, 0, 0], upperArmR: [-1.2, 0, -1.3], forearmR: [-1.5, 0, 0] }), -0.05],
    [1, GUARD, -0.03]]),
  JAB: move(0.32, 0.8, [[0, GUARD, -0.07], [0.45, g({ chest: [0, 0.45, 0], upperArmL: [-1.55, 0, 0.05], forearmL: [-0.05, 0, 0] }), -0.09], [1, GUARD, -0.07]]),
  CROSS: move(0.42, 1.2, [[0, GUARD, -0.07], [0.45, g({ chest: [0.08, 0.7, 0], upperArmR: [-1.6, 0, 0.15], forearmR: [-0.05, 0, 0] }), -0.12], [1, GUARD, -0.07]]),
};

export const WEAPONS = [
  { id: 'sabres', name: 'Twin sabres', combo: null, damage: 14, reach: 1.1 },
  { id: 'sword', name: 'Long sword', combo: ['SWORD_A', 'SWORD_B', 'RISING_SLASH'], damage: 22, reach: 1.5, grip: -0.14 },
  { id: 'spear', name: 'Spear', combo: ['SPEAR_THRUST', 'SPEAR_THRUST', 'SWORD_A'], damage: 20, reach: 2.3, grip: 0.42 },
  { id: 'hammer', name: 'War hammer', combo: ['HAMMER_SLAM', 'SWORD_A'], damage: 38, reach: 1.4, grip: 0.24 },
  { id: 'bow', name: 'Bow', combo: ['BOW_SHOT'], damage: 18, reach: 40, hand: 'L' },
  { id: 'fists', name: 'Fists', combo: ['JAB', 'CROSS', 'HIGH_KICK'], damage: 8, reach: 0.8 },
];

const STEEL = 0xc9d1d8, DARK = 0x3a2a20, GOLD = 0xc79a4b, WOOD = 0x7a5232;
const rod = (m, y0, y1, r, col) => m.box(-r, y0, -r, r, y1, r, col);
function blade(m, y0, y1, half, tip, col) {
  const t = 0.007;
  for (const s of [1, -1]) {
    m.quad([0, y0, -half], [s * t, y0, 0], [s * t, y1, 0], [0, y1, -half], col);
    m.quad([s * t, y0, 0], [0, y0, half], [0, y1, half], [s * t, y1, 0], s > 0 ? 0xe6edf2 : col);
    m.tri([0, y1, -half], [s * t, y1, 0], [0, y1 + tip, 0], col);
    m.tri([s * t, y1, 0], [0, y1, half], [0, y1 + tip, 0], col);
  }
}

export function weaponGeometry(id) {
  const m = new Mesh();
  if (id === 'sword') {
    rod(m, -0.2, 0.08, 0.018, DARK); rod(m, -0.245, -0.2, 0.03, GOLD);
    m.box(-0.02, 0.08, -0.13, 0.02, 0.115, 0.13, GOLD);
    blade(m, 0.115, 0.9, 0.035, 0.12, STEEL);
  } else if (id === 'spear') {
    rod(m, -0.7, 1.1, 0.017, WOOD); rod(m, 1.08, 1.14, 0.03, GOLD);
    blade(m, 1.14, 1.24, 0.055, 0.2, STEEL);
    m.tri([0, 1.06, 0.02], [0, 0.86, 0.11], [0, 0.98, 0.02], 0xb0121f);
  } else if (id === 'hammer') {
    rod(m, -0.22, 0.72, 0.022, WOOD); rod(m, -0.25, -0.22, 0.032, GOLD);
    m.box(-0.085, 0.62, -0.17, 0.085, 0.82, 0.17, 0x6c7178);
    for (const z of [-0.2, 0.17]) m.box(-0.095, 0.61, z, 0.095, 0.83, z + 0.03, GOLD);
  } else if (id === 'bow') {
    const pts = [];
    for (let i = 0; i <= 12; i++) { const u = i / 6 - 1; pts.push([u * 0.68, -0.2 * u * u + 0.02]); }
    for (let i = 0; i < 12; i++) {
      const [y0, z0] = pts[i], [y1, z1] = pts[i + 1];
      for (const x of [-0.014, 0.014]) m.quad([x, y0, z0 - 0.015], [x, y1, z1 - 0.015], [x, y1, z1 + 0.015], [x, y0, z0 + 0.015], WOOD);
      for (const dz of [-0.015, 0.015]) m.quad([-0.014, y0, z0 + dz], [0.014, y0, z0 + dz], [0.014, y1, z1 + dz], [-0.014, y1, z1 + dz], WOOD);
    }
    m.box(-0.02, -0.08, -0.005, 0.02, 0.08, 0.045, DARK);
    m.box(-0.002, -0.68, -0.182, 0.002, 0.68, -0.178, 0xe8e4d8);
  } else if (id === 'arrow') {
    rod(m, -0.35, 0.35, 0.008, WOOD); blade(m, 0.35, 0.36, 0.025, 0.08, STEEL);
    for (const z of [-1, 1]) m.tri([0, -0.35, 0], [0, -0.33, z * 0.05], [0, -0.23, 0], 0xb0121f);
  }
  return m;
}
