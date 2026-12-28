// src/creatures/CreatureModels.js — original procedural creature designs, built from rigid parts.
import { Builder } from '../entities/NPCBody.js';

const rgb = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const W = [0, 1];
function part(name, parent, at, draw) {
  const g = new Builder();
  draw({
    ball: (x, y, z, rx, ry, rz, col, seg = 14) => g.ball([x, y, z], rx, ry, rz, rgb(col), W, seg),
    limb: (x, y, z, len, r0, r1, col, dz = 0) => g.loft([0, 0.35, 0.7, 1].map((u) => ({ c: [x, y - len * u, z + dz * u], rx: r0 + (r1 - r0) * u, rz: r0 + (r1 - r0) * u, col: rgb(col), w: W })), 8),
    body: (rows, col, seg = 14) => g.loft(rows.map(([z, y, rx, ry]) => ({ c: [0, y, z], rx, rz: ry, col: rgb(col), w: W })), seg, 'z'),
    tri: (a, b, c, col) => {
      const k = rgb(col), ids = [a, b, c].map((p) => g.vert(p, k, W));
      g.idx.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[1]);
    },
  });
  return { name, parent, at, geo: g };
}

const eyes = (p, x, y, z, r, col = 0x14100e) => { p.ball(x, y, z, r, r, r, col, 8); p.ball(-x, y, z, r, r, r, col, 8); };

function quadruped({ len, high, wide, leg, coat, belly, dark, head }) {
  const parts = [part('body', null, [0, high, 0], (p) => {
    p.body([[-len / 2 - 0.05, 0.03, wide * 0.35, wide * 0.4], [-len * 0.32, 0.01, wide, wide * 1.05], [0, -0.02, wide * 0.92, wide * 0.98], [len * 0.3, 0.02, wide * 1.05, wide * 1.15], [len / 2 + 0.03, 0.05, wide * 0.45, wide * 0.5]], coat);
    p.ball(0, -wide * 0.55, 0.02, wide * 0.7, wide * 0.55, len * 0.36, belly);
  })];
  for (const [name, x, z] of [['legFL', 1, 1], ['legFR', -1, 1], ['legBL', 1, -1], ['legBR', -1, -1]]) {
    parts.push(part(name, 'body', [x * wide * 0.62, -wide * 0.35, z * len * 0.34], (p) => {
      const L = high - wide * 0.35;
      p.limb(0, 0.05, 0, L * 0.55, leg * 1.7, leg, coat);
      p.limb(0, 0.05 - L * 0.52, 0, L * 0.45, leg, leg * 0.75, dark);
      p.ball(0, -L + 0.05, 0.015, leg * 1.15, leg * 0.8, leg * 1.5, 0x2a1d16, 8);
    }));
  }
  head(parts);
  return parts;
}

export const MODELS = {
  deer: () => quadruped({ len: 0.95, high: 0.82, wide: 0.22, leg: 0.045, coat: 0xa06a3c, belly: 0xe6d3b4, dark: 0x6b4526, head: (parts) => {
    parts.push(part('neck', 'body', [0, 0.1, 0.45], (p) => p.body([[-0.05, -0.02, 0.11, 0.14], [0.14, 0.22, 0.075, 0.095], [0.24, 0.42, 0.065, 0.075]], 0xa06a3c)));
    parts.push(part('head', 'neck', [0, 0.45, 0.26], (p) => {
      p.body([[-0.08, 0, 0.075, 0.085], [0.07, -0.01, 0.062, 0.065], [0.2, -0.05, 0.032, 0.035]], 0xa06a3c);
      p.ball(0, -0.055, 0.21, 0.028, 0.024, 0.025, 0x2a1d16, 8); eyes(p, 0.062, 0.025, 0.05, 0.015);
      for (const s of [1, -1]) {
        p.tri([s * 0.05, 0.05, -0.04], [s * 0.17, 0.13, -0.07], [s * 0.07, 0.11, -0.03], 0xc99a6a);
        p.limb(s * 0.04, 0.32, -0.04, 0.27, 0.01, 0.018, 0xe0d2b0);
        p.tri([s * 0.04, 0.17, -0.04], [s * 0.15, 0.3, -0.02], [s * 0.045, 0.2, -0.045], 0xe0d2b0);
        p.tri([s * 0.04, 0.25, -0.04], [s * 0.1, 0.4, -0.1], [s * 0.045, 0.28, -0.045], 0xe0d2b0);
      }
    }));
    parts.push(part('tail', 'body', [0, 0.08, -0.5], (p) => p.ball(0, 0, -0.05, 0.05, 0.07, 0.08, 0xf2ead8)));
  } }),
  boar: () => quadruped({ len: 0.95, high: 0.55, wide: 0.27, leg: 0.055, coat: 0x4a352a, belly: 0x6b5040, dark: 0x2f221b, head: (parts) => {
    parts.push(part('head', 'body', [0, 0.02, 0.48], (p) => {
      p.body([[-0.1, 0.01, 0.2, 0.2], [0.12, -0.05, 0.13, 0.13], [0.3, -0.1, 0.075, 0.07]], 0x4a352a);
      p.ball(0, -0.1, 0.31, 0.075, 0.062, 0.03, 0x9a6a62, 12); eyes(p, 0.12, 0.03, 0.09, 0.02, 0x701010);
      for (const s of [1, -1]) {
        p.tri([s * 0.06, -0.12, 0.24], [s * 0.15, -0.02, 0.33], [s * 0.09, -0.13, 0.25], 0xf2ead8);
        p.tri([s * 0.1, 0.13, -0.02], [s * 0.18, 0.28, -0.05], [s * 0.17, 0.11, -0.03], 0x2f221b);
      }
    }));
    parts.push(part('mane', 'body', [0, 0.27, 0.1], (p) => { for (let i = 0; i < 7; i++) p.tri([0, 0, 0.28 - i * 0.09], [0, 0.13, 0.2 - i * 0.09], [0, 0, 0.18 - i * 0.09], 0x1c140f); }));
  } }),
  wolf: () => quadruped({ len: 0.9, high: 0.58, wide: 0.19, leg: 0.045, coat: 0x6f747c, belly: 0xc3c4c2, dark: 0x4a4e55, head: (parts) => {
    parts.push(part('head', 'body', [0, 0.14, 0.45], (p) => {
      p.body([[-0.1, -0.02, 0.14, 0.14], [0.1, 0.04, 0.11, 0.11], [0.3, -0.01, 0.045, 0.045]], 0x6f747c);
      p.ball(0, -0.04, 0.17, 0.065, 0.045, 0.12, 0xc3c4c2); p.ball(0, -0.005, 0.31, 0.03, 0.025, 0.025, 0x14100e, 8);
      eyes(p, 0.075, 0.075, 0.17, 0.018, 0xffc940);
      for (const s of [1, -1]) p.tri([s * 0.04, 0.12, 0.05], [s * 0.11, 0.27, 0.02], [s * 0.11, 0.09, 0.04], 0x4a4e55);
    }));
    parts.push(part('tail', 'body', [0, 0.06, -0.47], (p) => p.body([[-0.42, -0.14, 0.02, 0.02], [-0.22, -0.07, 0.08, 0.09], [0, 0, 0.045, 0.05]], 0x6f747c, 10)));
  } }),
  stalker: () => quadruped({ len: 1.15, high: 0.52, wide: 0.22, leg: 0.05, coat: 0x1d1a28, belly: 0x2e2942, dark: 0x0f0d16, head: (parts) => {
    parts.push(part('head', 'body', [0, 0.08, 0.6], (p) => {
      p.body([[-0.1, 0, 0.15, 0.13], [0.14, -0.03, 0.1, 0.075], [0.36, -0.08, 0.025, 0.025]], 0x1d1a28);
      for (const [y, z] of [[0.085, 0.07], [0.055, 0.15]]) eyes(p, 0.075, y, z, 0.022, 0xb45cff);
      for (const s of [1, -1]) p.tri([s * 0.06, -0.08, 0.2], [s * 0.1, -0.2, 0.3], [s * 0.03, -0.09, 0.27], 0xe8e2f5);
    }));
    parts.push(part('mane', 'body', [0, 0.2, 0], (p) => { for (let i = 0; i < 8; i++) p.tri([0, 0, 0.45 - i * 0.13], [0, 0.3 - Math.abs(i - 3) * 0.035, 0.28 - i * 0.13], [0, 0, 0.32 - i * 0.13], 0x8a46d8); }));
    parts.push(part('tail', 'body', [0, 0.02, -0.6], (p) => p.body([[-0.75, 0.1, 0.012, 0.012], [-0.35, -0.04, 0.035, 0.035], [0, 0, 0.07, 0.07]], 0x1d1a28, 8)));
  } }),
  rabbit: () => [
    part('body', null, [0, 0.17, 0], (p) => { p.ball(0, 0, 0, 0.11, 0.12, 0.17, 0xb8a58c); p.ball(0, 0.03, -0.18, 0.045, 0.045, 0.045, 0xf4efe4, 8); }),
    part('head', 'body', [0, 0.1, 0.14], (p) => {
      p.ball(0, 0, 0, 0.078, 0.075, 0.085, 0xb8a58c); eyes(p, 0.058, 0.02, 0.048, 0.014); p.ball(0, -0.012, 0.085, 0.015, 0.012, 0.012, 0xd98a8a, 6);
      for (const s of [1, -1]) p.ball(s * 0.035, 0.15, -0.03, 0.024, 0.105, 0.018, 0xb8a58c, 8);
    }),
    ...[['legFL', 1, 0.09], ['legFR', -1, 0.09], ['legBL', 1, -0.08], ['legBR', -1, -0.08]].map(([n, s, z]) =>
      part(n, 'body', [s * 0.07, -0.06, z], (p) => { p.limb(0, 0, 0, 0.1, 0.035, 0.022, 0xa89478); p.ball(0, -0.1, 0.03, 0.028, 0.018, 0.055, 0xf4efe4, 8); })),
  ],
  chicken: () => fowl({ body: 0xf1ece0, wing: 0xd9d0bc, beak: 0xe8a62c, comb: 0xc8262c, legs: 0xd9962c, size: 1 }),
  bird: () => fowl({ body: 0x6d7f9b, wing: 0x4d5a72, beak: 0x3a3a40, comb: null, legs: 0xb8605a, size: 0.65 }),
  hawk: () => fowl({ body: 0x6b4a30, wing: 0x4a3220, beak: 0xe0b040, comb: null, legs: 0xc99a2c, size: 1, span: 2.4 }),
  slime: () => [
    part('body', null, [0, 0.3, 0], (p) => {
      p.ball(0, 0, 0, 0.45, 0.33, 0.45, 0x58a84a, 22); p.ball(0, -0.2, 0, 0.52, 0.11, 0.52, 0x46883c, 22);
      p.ball(0, 0.28, -0.05, 0.14, 0.1, 0.14, 0x6fbf5c); p.ball(0.11, 0.4, -0.05, 0.075, 0.02, 0.045, 0x9fe070, 8);
      for (const s of [1, -1]) { p.ball(s * 0.15, 0.08, 0.38, 0.085, 0.1, 0.06, 0xf4f4e8); p.ball(s * 0.15, 0.065, 0.438, 0.038, 0.048, 0.02, 0x14100e, 8); }
    }),
  ],
  golem: () => [
    part('body', null, [0, 1.35, 0], (p) => {
      p.ball(0, 0.15, 0, 0.72, 0.58, 0.5, 0x7d7f78, 9); p.ball(0, -0.42, 0, 0.42, 0.32, 0.34, 0x66685f, 8);
      p.ball(0, 0.18, 0.47, 0.15, 0.19, 0.07, 0x57e0d8, 6);
      for (const [x, y, z, r] of [[-0.45, 0.55, 0, 0.24], [0.5, 0.5, -0.1, 0.2], [0.1, 0.7, -0.2, 0.17]]) p.ball(x, y, z, r, r * 0.6, r, 0x5f7a48, 7);
    }),
    part('head', 'body', [0, 0.78, 0.12], (p) => { p.ball(0, 0, 0, 0.25, 0.22, 0.24, 0x8c8e86, 7); eyes(p, 0.1, 0.02, 0.22, 0.042, 0x57e0d8); }),
    ...[['armL', 1], ['armR', -1]].map(([n, s]) => part(n, 'body', [s * 0.82, 0.35, 0], (p) => {
      p.ball(0, 0, 0, 0.27, 0.27, 0.27, 0x66685f, 7); p.limb(s * 0.08, -0.1, 0, 0.62, 0.15, 0.2, 0x7d7f78); p.ball(s * 0.08, -0.92, 0.02, 0.27, 0.25, 0.27, 0x8c8e86, 7);
    })),
    ...[['legFL', 1], ['legFR', -1]].map(([n, s]) => part(n, 'body', [s * 0.3, -0.6, 0], (p) => {
      p.limb(0, 0.05, 0, 0.66, 0.2, 0.17, 0x66685f); p.ball(0, -0.64, 0.07, 0.24, 0.12, 0.31, 0x7d7f78, 7);
    })),
  ],
  tree: () => [
    part('body', null, [0, 0, 0], (p) => p.limb(0, 1.9, 0, 1.9, 0.16, 0.27, 0x6b4a2f)),
    part('crown', 'body', [0, 2.2, 0], (p) => {
      for (const [x, y, z, r, c] of [[0, 0.35, 0, 0.95, 0x4f8a3a], [0.55, 0, 0.2, 0.6, 0x3f7430], [-0.5, 0.05, -0.25, 0.65, 0x5c9a44], [0.1, 0.95, -0.1, 0.55, 0x68a84c]]) p.ball(x, y, z, r, r * 0.8, r, c, 10);
    }),
  ],
  rock: () => [part('body', null, [0, 0.25, 0], (p) => {
    p.ball(0, 0.1, 0, 0.66, 0.48, 0.56, 0x85878a, 8); p.ball(0.42, -0.08, 0.3, 0.36, 0.28, 0.32, 0x707276, 7); p.ball(-0.45, -0.1, -0.2, 0.32, 0.25, 0.36, 0x94969a, 7);
    p.ball(0.1, 0.52, 0.12, 0.1, 0.14, 0.09, 0x6fd8e0, 5);
  })],
};

function fowl({ body, wing, beak, comb, legs, size: s, span = 1 }) {
  return [
    part('body', null, [0, 0.25 * s, 0], (p) => {
      p.ball(0, 0, 0, 0.12 * s, 0.12 * s, 0.17 * s, body);
      for (const x of [-0.06, 0, 0.06]) p.tri([x * s * 0.5, 0.02 * s, -0.14 * s], [x * s * 1.8, 0.11 * s, -0.33 * s], [(x + 0.04) * s, 0.02 * s, -0.15 * s], wing);
    }),
    part('head', 'body', [0, 0.11 * s, 0.13 * s], (p) => {
      p.ball(0, 0.035 * s, 0, 0.06 * s, 0.07 * s, 0.062 * s, body); eyes(p, 0.047 * s, 0.05 * s, 0.028 * s, 0.011 * s);
      p.tri([-0.022 * s, 0.045 * s, 0.055 * s], [0, 0.02 * s, 0.13 * s], [0.022 * s, 0.045 * s, 0.055 * s], beak);
      p.tri([0, 0.052 * s, 0.055 * s], [0, 0.02 * s, 0.13 * s], [0, 0.012 * s, 0.055 * s], beak);
      if (comb) for (let i = 0; i < 3; i++) p.ball(0, 0.11 * s, (0.025 - i * 0.026) * s, 0.012 * s, 0.025 * s, 0.016 * s, comb, 6);
    }),
    ...[['wingL', 1], ['wingR', -1]].map(([n, x]) => part(n, 'body', [x * 0.1 * s, 0.035 * s, 0], (p) => {
      const w = 0.3 * s * span;
      p.tri([0, 0, 0.09 * s], [x * w * 0.6, 0.01, 0.06 * s], [0, 0, -0.1 * s], wing);
      p.tri([x * w * 0.6, 0.01, 0.06 * s], [x * w, 0, -0.07 * s], [0, 0, -0.1 * s], body);
    })),
    ...[['legFL', 1], ['legFR', -1]].map(([n, x]) => part(n, 'body', [x * 0.05 * s, -0.09 * s, 0], (p) => {
      p.limb(0, 0, 0, 0.16 * s, 0.014 * s, 0.01 * s, legs);
      p.tri([0, -0.155 * s, 0], [-0.035 * s, -0.16 * s, 0.07 * s], [0.035 * s, -0.16 * s, 0.07 * s], legs);
    })),
  ];
}

export function animateCreature(c, set, time, out) {
  const d = c.def, moving = Math.min(1, c.speed / Math.max(0.4, d.walk || 1));
  const s = Math.sin(c.phase), flying = d.flies && c.alt > 0.3;
  out.y = 0; out.sy = 1;
  if (d.still) { set('body', 0, 0, c.hurt * Math.sin(time * 50) * 0.3); return out; }
  if (d.hop) { const h = Math.abs(Math.sin(c.phase * 0.5)) * moving; out.y = h * (c.kind === 'slime' ? 0.35 : 0.22); out.sy = 1 + (h - 0.4) * 0.3 * moving + Math.sin(time * 3 + c.id) * 0.05; }
  const amp = 0.65 * moving;
  set('legFL', flying ? 1.1 : s * amp, 0, 0); set('legFR', flying ? 1.1 : -s * amp, 0, 0);
  set('legBL', -s * amp, 0, 0); set('legBR', s * amp, 0, 0);
  const flap = flying ? Math.sin(c.phase) * (d.soar ? 0.3 : 1.1) : -1.3;
  set('wingL', 0, flying ? 0 : 1.35, flying ? flap : -0.25); set('wingR', 0, flying ? 0 : -1.35, flying ? -flap : 0.25);
  set('tail', 0, Math.sin(time * 3 + c.id) * 0.3, 0);
  const graze = c.state === 'idle' && (c.kind === 'deer' || c.kind === 'chicken' || c.kind === 'bird') && Math.sin(time * 0.7 + c.id * 2) > 0.2;
  set('neck', graze ? 1.1 : s * 0.05 * moving, 0, 0);
  set('head', graze && c.kind !== 'deer' ? 0.9 + Math.sin(time * 9) * 0.25 : 0, c.state === 'idle' ? Math.sin(time * 0.6 + c.id) * 0.5 : 0, 0);
  const wind = c.state === 'windup' ? Math.min(1, c.t / (d.windup || 0.55)) : 0;
  if (c.kind === 'golem') { set('armL', -2.6 * wind - s * amp * 0.5, 0, 0.1); set('armR', -2.6 * wind + s * amp * 0.5, 0, -0.1); set('body', -0.15 * wind, 0, s * 0.07 * moving); }
  else { set('body', wind ? -0.3 * wind : s * s * 0.04 * moving, 0, 0); out.y += wind * 0.08; }
  return out;
}
