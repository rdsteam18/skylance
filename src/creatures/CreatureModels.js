// src/creatures/CreatureModels.js — original procedural creature designs, built from rigid parts.
import { Builder } from '../entities/NPCBody.js';

const TAU = Math.PI * 2;
const rgb = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const W = [0, 1];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function part(name, parent, at, draw) {
  const g = new Builder();
  const helpers = {
    ball: (x, y, z, rx, ry, rz, col, seg = 14) => g.ball([x, y, z], rx, ry, rz, rgb(col), W, seg),
    limb: (x, y, z, len, r0, r1, col, dz = 0, dx = 0, seg = 8) => g.loft(
      [0, 0.35, 0.7, 1].map((u) => ({
        c: [x + dx * u, y - len * u, z + dz * u],
        rx: Math.max(0.004, r0 + (r1 - r0) * u),
        rz: Math.max(0.004, r0 + (r1 - r0) * u),
        col: rgb(col), w: W,
      })),
      seg,
    ),
    body: (rows, col, seg = 14) => g.loft(
      rows.map(([z, y, rx, ry, tint]) => ({
        c: [0, y, z],
        rx: Math.max(0.004, rx),
        rz: Math.max(0.004, ry),
        col: rgb(tint ?? col), w: W,
      })),
      seg, 'z',
    ),
    rod: (a, b, r0, r1, col, seg = 7) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const len = Math.hypot(dx, dy, dz);
      if (len < 1e-5) return;
      const ux = dx / len, uy = dy / len, uz = dz / len;
      const refX = Math.abs(uy) < 0.9 ? 0 : 1, refY = Math.abs(uy) < 0.9 ? 1 : 0;
      let sx = -uz * refY, sy = uz * refX, sz = ux * refY - uy * refX;
      const sl = Math.hypot(sx, sy, sz) || 1;
      sx /= sl; sy /= sl; sz /= sl;
      const tx = uy * sz - uz * sy, ty = uz * sx - ux * sz, tz = ux * sy - uy * sx;
      const k = rgb(col);
      const makeRing = (pt, r) => {
        const rr = Math.max(0.004, r), ring = [];
        for (let j = 0; j < seg; j++) {
          const ang = (j / seg) * TAU, cs = Math.cos(ang), sn = Math.sin(ang);
          ring.push(g.vert([pt[0] + (sx * cs + tx * sn) * rr, pt[1] + (sy * cs + ty * sn) * rr, pt[2] + (sz * cs + tz * sn) * rr], k, W));
        }
        return ring;
      };
      const rStart = makeRing(a, r0), rEnd = makeRing(b, r1);
      g.stitch([rStart, rEnd], false);
      g.cap(rStart, a, k, W, false);
      g.cap(rEnd, b, k, W, true);
    },
    tri: (a, b, c, col) => {
      const k = rgb(col), ids = [a, b, c].map((pt) => g.vert(pt, k, W));
      g.idx.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[1]);
    },
    quad: (a, b, c, d, col) => {
      const k = rgb(col), ids = [a, b, c, d].map((pt) => g.vert(pt, k, W));
      g.idx.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3], ids[0], ids[2], ids[1], ids[0], ids[3], ids[2]);
    },
  };
  draw(helpers);
  return { name, parent, at, geo: g };
}

function eyes(p, x, y, z, r, col = 0x14100e, glint = true) {
  for (const s of [1, -1]) {
    p.ball(s * x, y, z, r, r, r * 0.9, col, 8);
    if (glint) p.ball(s * x + s * r * 0.22, y + r * 0.3, z + r * 0.72, r * 0.3, r * 0.3, r * 0.25, 0xf8f8f4, 6);
  }
}

function quadruped({ len, high, wide, leg, coat, belly, dark, hoof = 0x2a1d16, paw = false, rump = null, head }) {
  const parts = [part('body', null, [0, high, 0], (p) => {
    p.body([
      [-len / 2 - 0.06, 0.04, wide * 0.32, wide * 0.38, rump ?? coat],
      [-len * 0.34, 0.03, wide * 0.98, wide * 1.06, coat],
      [-len * 0.05, -0.015, wide * 0.9, wide * 0.96, coat],
      [len * 0.28, 0.025, wide * 1.06, wide * 1.15, coat],
      [len / 2 + 0.05, 0.055, wide * 0.45, wide * 0.5, coat],
    ], coat, 14);
    p.ball(0, -wide * 0.5, 0.02, wide * 0.72, wide * 0.55, len * 0.38, belly, 12);
    // Subtle shoulder & haunch muscle pads
    for (const s of [1, -1]) {
      p.ball(s * wide * 0.6, -wide * 0.05, len * 0.28, wide * 0.44, wide * 0.62, wide * 0.52, coat, 10);
      p.ball(s * wide * 0.58, 0.0, -len * 0.3, wide * 0.44, wide * 0.65, wide * 0.56, coat, 10);
    }
    if (rump) p.ball(0, 0.02, -len * 0.47, wide * 0.52, wide * 0.58, wide * 0.3, rump, 10);
  })];

  for (const [name, x, z] of [['legFL', 1, 1], ['legFR', -1, 1], ['legBL', 1, -1], ['legBR', -1, -1]]) {
    const isBack = z < 0;
    parts.push(part(name, 'body', [x * wide * 0.62, -wide * 0.32, z * len * 0.34], (p) => {
      const L = high - wide * 0.32;
      // Slightly angled upper leg + hock bend on back legs for natural silhouette
      const kneeZ = isBack ? -L * 0.14 : L * 0.04;
      p.rod([0, 0.04, 0], [0, -L * 0.46, kneeZ], leg * (isBack ? 1.85 : 1.6), leg * 1.05, coat, 8);
      p.rod([0, -L * 0.46, kneeZ], [0, -L + 0.05, isBack ? -L * 0.02 : 0.015], leg * 1.05, leg * 0.72, dark, 8);
      if (paw) {
        // Soft sculpted paw with toe pads
        p.ball(0, -L + 0.045, 0.035, leg * 1.25, leg * 0.78, leg * 1.7, dark, 8);
        for (const t of [-0.65, 0, 0.65]) p.ball(t * leg, -L + 0.032, 0.035 + leg * 1.4, leg * 0.42, leg * 0.35, leg * 0.55, hoof, 6);
      } else {
        // Split cloven hoof
        p.ball(0, -L + 0.055, 0.01, leg * 1.05, leg * 0.65, leg * 1.15, dark, 8);
        for (const t of [-0.45, 0.45]) p.ball(t * leg, -L + 0.035, 0.028, leg * 0.52, leg * 0.62, leg * 1.1, hoof, 6);
      }
    }));
  }
  head(parts);
  return parts;
}

export const MODELS = {
  deer: () => quadruped({
    len: 0.98, high: 0.86, wide: 0.21, leg: 0.042, coat: 0xa46d3e, belly: 0xebd9bc, dark: 0x674122, hoof: 0x241913, rump: 0xf4ecdc,
    head: (parts) => {
      // Subtle dorsal stripe + pale flank spots via extra torso detail on neck base
      parts.push(part('neck', 'body', [0, 0.11, 0.44], (p) => {
        p.body([[-0.06, -0.02, 0.125, 0.155, 0xa46d3e], [0.13, 0.21, 0.08, 0.098, 0xa46d3e], [0.25, 0.43, 0.064, 0.075, 0x996438]], 0xa46d3e, 12);
        // Cream throat patch
        p.rod([0, 0.02, 0.08], [0, 0.38, 0.26], 0.055, 0.038, 0xebd9bc, 8);
      }));
      parts.push(part('head', 'neck', [0, 0.46, 0.26], (p) => {
        // Sculpted deer cranium + tapered muzzle + pale chin
        p.body([[-0.09, 0.01, 0.078, 0.088, 0xa46d3e], [0.06, -0.005, 0.064, 0.068, 0xa46d3e], [0.22, -0.055, 0.032, 0.034, 0x8b5830]], 0xa46d3e, 12);
        p.ball(0, -0.065, 0.16, 0.028, 0.02, 0.06, 0xebd9bc, 8);
        p.ball(0, -0.05, 0.23, 0.029, 0.024, 0.026, 0x1e1612, 8);
        eyes(p, 0.062, 0.028, 0.048, 0.016, 0x16110e, true);
        // Branched 3D antlers (beam + brow tine + crown fork)
        for (const s of [1, -1]) {
          const base = [s * 0.038, 0.068, -0.03];
          const mid = [s * 0.11, 0.21, -0.06];
          const tip = [s * 0.18, 0.37, -0.09];
          p.rod(base, mid, 0.018, 0.014, 0xdfd0b0, 7);
          p.rod(mid, tip, 0.014, 0.007, 0xe8ddc2, 6);
          p.rod([s * 0.068, 0.13, -0.042], [s * 0.11, 0.22, 0.065], 0.012, 0.006, 0xe8ddc2, 6);
          p.rod([s * 0.13, 0.27, -0.07], [s * 0.095, 0.39, -0.01], 0.011, 0.006, 0xe8ddc2, 6);
          p.rod([s * 0.135, 0.28, -0.075], [s * 0.24, 0.34, -0.04], 0.01, 0.005, 0xe8ddc2, 6);
        }
      }));
      // Articulated alert ears with warm pink inner lining
      for (const [n, s] of [['earL', 1], ['earR', -1]]) {
        parts.push(part(n, 'head', [s * 0.055, 0.065, -0.04], (p) => {
          p.tri([0, 0, 0], [s * 0.11, 0.11, -0.04], [s * 0.03, 0.125, 0.015], 0xa46d3e);
          p.tri([s * 0.012, 0.012, 0.006], [s * 0.092, 0.098, -0.025], [s * 0.032, 0.105, 0.018], 0xd9a28c);
        }));
      }
      // Fluffy white-tipped tail flag
      parts.push(part('tail', 'body', [0, 0.09, -0.51], (p) => {
        p.rod([0, 0, 0], [0, 0.04, -0.14], 0.046, 0.028, 0xf6efe0, 8);
        p.rod([0, 0.02, -0.01], [0, 0.055, -0.11], 0.036, 0.018, 0x8b5830, 7);
      }));
    },
  }),

  boar: () => quadruped({
    len: 0.96, high: 0.56, wide: 0.28, leg: 0.056, coat: 0x4c362a, belly: 0x6f5342, dark: 0x2e2019, hoof: 0x1a1310,
    head: (parts) => {
      parts.push(part('head', 'body', [0, 0.03, 0.48], (p) => {
        // Thick wedge skull + shoulder brow + tapered snout
        p.body([[-0.12, 0.02, 0.22, 0.22, 0x4c362a], [0.11, -0.04, 0.14, 0.135, 0x442f24], [0.31, -0.095, 0.08, 0.072, 0x3b281f]], 0x4c362a, 12);
        // Flat fleshy snout disc with nostrils
        p.ball(0, -0.1, 0.32, 0.078, 0.064, 0.032, 0xa26e66, 12);
        for (const s of [1, -1]) p.ball(s * 0.026, -0.096, 0.348, 0.014, 0.018, 0.01, 0x281614, 6);
        // Fierce red-amber eyes with dark brow ridge
        eyes(p, 0.13, 0.035, 0.085, 0.022, 0x921a16, true);
        for (const s of [1, -1]) p.rod([s * 0.09, 0.068, 0.07], [s * 0.155, 0.052, 0.095], 0.018, 0.014, 0x241812, 6);
        // Curved ivory tusks sweeping upward & outward
        for (const s of [1, -1]) {
          const t0 = [s * 0.062, -0.125, 0.235];
          const t1 = [s * 0.135, -0.095, 0.295];
          const t2 = [s * 0.155, 0.01, 0.315];
          p.rod(t0, t1, 0.022, 0.016, 0xeee5d0, 7);
          p.rod(t1, t2, 0.016, 0.005, 0xf8f3e6, 6);
        }
      }));
      for (const [n, s] of [['earL', 1], ['earR', -1]]) {
        parts.push(part(n, 'head', [s * 0.12, 0.15, -0.03], (p) => {
          p.tri([0, 0, 0], [s * 0.09, 0.15, -0.03], [s * 0.07, -0.01, 0.02], 0x2e2019);
          p.tri([s * 0.015, 0.01, 0.008], [s * 0.072, 0.12, -0.01], [s * 0.055, 0.008, 0.022], 0x7c554a);
        }));
      }
      // Bristled dorsal mane ridge
      parts.push(part('mane', 'body', [0, 0.27, 0.12], (p) => {
        for (let i = 0; i < 8; i++) {
          const h = 0.15 - Math.abs(i - 2) * 0.014;
          p.tri([0, -0.01, 0.3 - i * 0.095], [0, h, 0.22 - i * 0.095], [0, -0.01, 0.19 - i * 0.095], i % 2 ? 0x1a120d : 0x281c14);
        }
      }));
      // Curled tufted tail
      parts.push(part('tail', 'body', [0, 0.04, -0.51], (p) => {
        p.rod([0, 0, 0], [0, 0.07, -0.1], 0.024, 0.018, 0x3b281f, 6);
        p.rod([0, 0.07, -0.1], [0.02, 0.14, -0.06], 0.018, 0.012, 0x2e2019, 6);
        p.ball(0.02, 0.15, -0.06, 0.028, 0.03, 0.028, 0x1c140f, 7);
      }));
    },
  }),

  wolf: () => quadruped({
    len: 0.94, high: 0.6, wide: 0.19, leg: 0.044, coat: 0x6f757e, belly: 0xc9cac8, dark: 0x454a52, hoof: 0x1e1d20, paw: true,
    head: (parts) => {
      // Thick pale chest ruff for a recognizable wolf silhouette
      parts.push(part('head', 'body', [0, 0.14, 0.46], (p) => {
        p.ball(0, -0.07, -0.04, 0.16, 0.16, 0.11, 0xb8bab9, 10);
        p.body([[-0.11, -0.01, 0.145, 0.14, 0x5c616a], [0.1, 0.035, 0.112, 0.108, 0x6f757e], [0.31, -0.01, 0.044, 0.042, 0x545962]], 0x6f757e, 12);
        // Cream lower muzzle & chin + black nose
        p.ball(0, -0.042, 0.175, 0.066, 0.044, 0.125, 0xd4d5d2, 10);
        p.ball(0, -0.004, 0.32, 0.032, 0.026, 0.026, 0x14100e, 8);
        // Subtle fang hint
        for (const s of [1, -1]) p.tri([s * 0.026, -0.025, 0.25], [s * 0.032, -0.056, 0.265], [s * 0.016, -0.028, 0.275], 0xf0ece0);
        // Amber predator eyes + dark mask
        eyes(p, 0.074, 0.072, 0.165, 0.019, 0xffc636, true);
        for (const s of [1, -1]) p.rod([s * 0.045, 0.098, 0.15], [s * 0.098, 0.085, 0.16], 0.012, 0.01, 0x3b3f47, 6);
      }));
      // Tall articulated wolf ears with cream inner fur
      for (const [n, s] of [['earL', 1], ['earR', -1]]) {
        parts.push(part(n, 'head', [s * 0.075, 0.12, 0.03], (p) => {
          p.tri([-s * 0.025, 0, 0.01], [s * 0.04, 0.165, -0.025], [s * 0.042, -0.01, -0.005], 0x454a52);
          p.tri([-s * 0.012, 0.01, 0.018], [s * 0.034, 0.138, 0.0], [s * 0.03, 0.0, 0.014], 0xd2d0ca);
        }));
      }
      // Thick bushy wolf tail with dark tip
      parts.push(part('tail', 'body', [0, 0.07, -0.49], (p) => {
        p.body([[-0.48, -0.15, 0.022, 0.022, 0x2f333a], [-0.27, -0.08, 0.088, 0.096, 0x5c616a], [-0.08, -0.02, 0.068, 0.072, 0x6f757e], [0, 0, 0.045, 0.05, 0x6f757e]], 0x6f757e, 10);
      }));
    },
  }),

  stalker: () => quadruped({
    len: 1.2, high: 0.54, wide: 0.21, leg: 0.048, coat: 0x1b1728, belly: 0x2f2948, dark: 0x0d0b15, hoof: 0x8a46d8, paw: true,
    head: (parts) => {
      parts.push(part('head', 'body', [0, 0.09, 0.62], (p) => {
        p.body([[-0.11, 0.01, 0.16, 0.135, 0x1b1728], [0.14, -0.025, 0.1, 0.076, 0x231d34], [0.38, -0.085, 0.025, 0.024, 0x14111f]], 0x1b1728, 12);
        // Four glowing violet predator eyes
        eyes(p, 0.074, 0.088, 0.065, 0.024, 0xc36cff, true);
        eyes(p, 0.062, 0.054, 0.155, 0.018, 0x9b45f5, true);
        // Razor fangs
        for (const s of [1, -1]) {
          p.tri([s * 0.055, -0.072, 0.2], [s * 0.095, -0.21, 0.295], [s * 0.025, -0.085, 0.275], 0xece6f8);
          p.tri([s * 0.032, -0.08, 0.29], [s * 0.048, -0.15, 0.34], [s * 0.015, -0.085, 0.33], 0xd9cef0);
        }
      }));
      // Swept-back obsidian ear-horns
      for (const [n, s] of [['earL', 1], ['earR', -1]]) {
        parts.push(part(n, 'head', [s * 0.085, 0.11, -0.04], (p) => {
          p.rod([0, 0, 0], [s * 0.08, 0.14, -0.16], 0.026, 0.008, 0x8a46d8, 6);
        }));
      }
      // Glowing violet dorsal crystal spines
      parts.push(part('mane', 'body', [0, 0.2, 0], (p) => {
        for (let i = 0; i < 8; i++) {
          const z = 0.44 - i * 0.135;
          const h = 0.31 - Math.abs(i - 2.8) * 0.035;
          p.tri([0, -0.01, z + 0.03], [0, h, z - 0.14], [0, -0.01, z - 0.1], i % 2 ? 0xa355f2 : 0x7634c4);
        }
      }));
      // Long whipping tail with barbed violet crystal stinger
      parts.push(part('tail', 'body', [0, 0.03, -0.62], (p) => {
        p.body([[-0.82, 0.12, 0.014, 0.014, 0x8a46d8], [-0.42, -0.05, 0.036, 0.036, 0x262038], [0, 0, 0.072, 0.072, 0x1b1728]], 0x1b1728, 8);
        p.tri([0, 0.12, -0.78], [0, 0.2, -0.95], [0, 0.05, -0.82], 0xb968ff);
      }));
    },
  }),

  rabbit: () => [
    part('body', null, [0, 0.175, 0], (p) => {
      p.ball(0, 0, 0, 0.115, 0.122, 0.175, 0xbaa78e, 14);
      p.ball(0, -0.055, 0.02, 0.085, 0.068, 0.125, 0xf2ece0, 10);
      // Plump hind haunches
      for (const s of [1, -1]) p.ball(s * 0.075, -0.015, -0.07, 0.062, 0.078, 0.088, 0xa8957c, 10);
    }),
    part('tail', 'body', [0, 0.025, -0.175], (p) => {
      p.ball(0, 0.01, -0.025, 0.052, 0.052, 0.052, 0xf8f3ea, 10);
    }),
    part('head', 'body', [0, 0.105, 0.145], (p) => {
      p.ball(0, 0, 0, 0.082, 0.076, 0.09, 0xbaa78e, 12);
      // Cheek puffs + twitching pink nose + glossy eyes
      for (const s of [1, -1]) p.ball(s * 0.036, -0.02, 0.062, 0.036, 0.028, 0.034, 0xf2ece0, 8);
      eyes(p, 0.062, 0.024, 0.046, 0.015, 0x16110e, true);
      p.ball(0, -0.01, 0.092, 0.016, 0.013, 0.013, 0xd98484, 6);
    }),
    // Long articulated ears with warm pink interiors
    ...[['earL', 1], ['earR', -1]].map(([n, s]) =>
      part(n, 'head', [s * 0.034, 0.055, -0.025], (p) => {
        p.rod([0, 0, 0], [s * 0.025, 0.18, -0.04], 0.025, 0.019, 0xbaa78e, 8);
        p.rod([s * 0.002, 0.02, 0.012], [s * 0.023, 0.16, -0.018], 0.015, 0.011, 0xe0a2a2, 6);
      })
    ),
    ...[['legFL', 1, 0.09, false], ['legFR', -1, 0.09, false], ['legBL', 1, -0.08, true], ['legBR', -1, -0.08, true]].map(([n, s, z, back]) =>
      part(n, 'body', [s * 0.072, -0.06, z], (p) => {
        p.limb(0, 0, 0, 0.1, back ? 0.04 : 0.032, 0.022, 0xa49076);
        p.ball(0, -0.1, back ? 0.045 : 0.025, back ? 0.032 : 0.025, 0.018, back ? 0.07 : 0.042, 0xf6f1e8, 8);
      })
    ),
  ],

  chicken: () => fowl({ body: 0xf4efe4, wing: 0xd8ceb8, tip: 0xbfb298, beak: 0xeda626, comb: 0xd02628, wattle: true, legs: 0xdc9428, size: 1, tailStyle: 'fan' }),
  bird: () => fowl({ body: 0x73849f, wing: 0x515f77, tip: 0x2f3644, neckBand: 0xe6e8ee, wingBar: 0xdee4ee, beak: 0x3b3a40, comb: null, legs: 0xbf635c, size: 0.68, tailStyle: 'flat' }),
  hawk: () => fowl({ body: 0x6c4a2e, belly: 0xd8c3a0, wing: 0x4b311e, tip: 0x2b1c12, wingBar: 0x8b6240, beak: 0xe8b234, comb: null, legs: 0xd8a22a, size: 1.05, span: 2.55, raptor: true, tailStyle: 'raptor' }),

  slime: () => [
    part('body', null, [0, 0.3, 0], (p) => {
      // Soft multi-layered moss slime dome
      p.ball(0, 0, 0, 0.45, 0.33, 0.45, 0x58ad4a, 22);
      p.ball(0, -0.19, 0, 0.53, 0.115, 0.53, 0x428638, 22);
      // Side bubble nubs & glistening mossy cap
      p.ball(0.32, -0.05, 0.18, 0.11, 0.085, 0.11, 0x73c460, 10);
      p.ball(-0.28, -0.08, -0.22, 0.09, 0.07, 0.09, 0x4e9942, 10);
      p.ball(0, 0.28, -0.04, 0.16, 0.11, 0.16, 0x6ec25a, 12);
      // Cute double sprouting leaves on crown
      p.rod([0, 0.32, -0.04], [0.02, 0.44, -0.04], 0.02, 0.014, 0x4b8a34, 6);
      p.ball(0.11, 0.43, -0.03, 0.085, 0.022, 0.048, 0x9ce36a, 8);
      p.ball(-0.08, 0.41, -0.07, 0.068, 0.02, 0.04, 0x86d458, 8);
      // Expressive glossy eyes with pupils & catchlights
      for (const s of [1, -1]) {
        p.ball(s * 0.155, 0.075, 0.38, 0.09, 0.105, 0.062, 0xf6f6ec, 10);
        p.ball(s * 0.155, 0.062, 0.438, 0.042, 0.052, 0.022, 0x14100e, 8);
        p.ball(s * 0.135, 0.098, 0.448, 0.016, 0.018, 0.012, 0xffffff, 6);
      }
    }),
  ],

  golem: () => [
    part('body', null, [0, 1.38, 0], (p) => {
      // Massive granite chest + waist core + belt stone
      p.ball(0, 0.16, 0, 0.74, 0.6, 0.52, 0x7c7f78, 10);
      p.ball(0, -0.4, 0, 0.44, 0.32, 0.36, 0x62655d, 9);
      // Glowing cyan rune core on chest & back crystal cluster
      p.ball(0, 0.18, 0.48, 0.16, 0.21, 0.075, 0x57e0d8, 8);
      p.ball(0, 0.18, 0.52, 0.09, 0.12, 0.04, 0xb8fffb, 6);
      p.rod([0.12, 0.45, -0.35], [0.28, 0.92, -0.52], 0.09, 0.02, 0x57e0d8, 6);
      p.rod([-0.14, 0.42, -0.36], [-0.26, 0.78, -0.48], 0.075, 0.018, 0x45c8d0, 6);
      // Lush moss shoulder pads
      for (const [x, y, z, r] of [[-0.48, 0.58, 0, 0.26], [0.52, 0.52, -0.08, 0.22], [0.08, 0.73, -0.2, 0.18], [-0.22, 0.68, 0.14, 0.14]]) {
        p.ball(x, y, z, r, r * 0.58, r, 0x5b7c46, 8);
      }
    }),
    part('head', 'body', [0, 0.8, 0.12], (p) => {
      p.ball(0, 0, 0, 0.26, 0.23, 0.25, 0x8d9088, 8);
      // Heavy overhanging stone brow ridge + glowing rune eyes
      p.ball(0, 0.1, 0.19, 0.24, 0.06, 0.1, 0x62655d, 7);
      p.ball(0, -0.14, 0.16, 0.17, 0.07, 0.1, 0x6f726a, 7);
      eyes(p, 0.1, 0.015, 0.23, 0.044, 0x57e0d8, false);
    }),
    ...[['armL', 1], ['armR', -1]].map(([n, s]) => part(n, 'body', [s * 0.84, 0.36, 0], (p) => {
      p.ball(0, 0, 0, 0.29, 0.28, 0.28, 0x62655d, 8);
      p.limb(s * 0.08, -0.1, 0, 0.64, 0.16, 0.22, 0x7c7f78);
      // Glowing cyan wrist band + heavy boulder fist
      p.ball(s * 0.08, -0.68, 0, 0.2, 0.06, 0.2, 0x57e0d8, 8);
      p.ball(s * 0.08, -0.94, 0.02, 0.29, 0.26, 0.29, 0x8d9088, 8);
    })),
    ...[['legFL', 1], ['legFR', -1]].map(([n, s]) => part(n, 'body', [s * 0.32, -0.6, 0], (p) => {
      p.limb(0, 0.05, 0, 0.66, 0.21, 0.18, 0x62655d);
      p.ball(0, -0.32, 0.06, 0.17, 0.11, 0.16, 0x8d9088, 7);
      p.ball(0, -0.64, 0.08, 0.25, 0.125, 0.33, 0x7c7f78, 8);
    })),
  ],

  tree: () => [
    part('body', null, [0, 0, 0], (p) => {
      p.limb(0, 1.95, 0, 1.95, 0.15, 0.28, 0x6b4a2f, 0, 0, 10);
      // Flared surface roots for groundedness
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + 0.3;
        p.rod([Math.cos(a) * 0.14, 0.28, Math.sin(a) * 0.14], [Math.cos(a) * 0.42, 0.02, Math.sin(a) * 0.42], 0.1, 0.04, 0x5a3c24, 6);
      }
    }),
    part('crown', 'body', [0, 2.2, 0], (p) => {
      for (const [x, y, z, r, c] of [
        [0, 0.36, 0, 0.96, 0x4b8736],
        [0.56, 0.02, 0.2, 0.62, 0x3b6f2d],
        [-0.52, 0.06, -0.24, 0.66, 0x599742],
        [0.12, 0.96, -0.1, 0.56, 0x69ab4d],
        [-0.2, -0.12, 0.45, 0.52, 0x3f7630],
      ]) p.ball(x, y, z, r, r * 0.8, r, c, 10);
    }),
  ],

  rock: () => [part('body', null, [0, 0.25, 0], (p) => {
    p.ball(0, 0.1, 0, 0.66, 0.48, 0.56, 0x85878a, 8);
    p.ball(0.42, -0.08, 0.3, 0.36, 0.28, 0.32, 0x707276, 7);
    p.ball(-0.45, -0.1, -0.2, 0.32, 0.25, 0.36, 0x94969a, 7);
    // Moss cap + glowing cyan crystal cluster
    p.ball(-0.18, 0.42, 0.06, 0.28, 0.09, 0.26, 0x5e8244, 7);
    p.rod([0.1, 0.44, 0.12], [0.16, 0.72, 0.18], 0.08, 0.018, 0x6fd8e0, 5);
    p.rod([0.22, 0.38, 0.06], [0.34, 0.58, 0.02], 0.055, 0.014, 0x57e0d8, 5);
  })],
};

function fowl({ body, belly = null, wing, tip = null, neckBand = null, wingBar = null, beak, comb, wattle = false, legs, size: s, span = 1, raptor = false, tailStyle = 'flat' }) {
  const featherTip = tip ?? wing;
  return [
    part('body', null, [0, 0.25 * s, 0], (p) => {
      p.ball(0, 0, 0, 0.125 * s, 0.12 * s, 0.18 * s, body, 14);
      if (belly) p.ball(0, -0.035 * s, 0.04 * s, 0.1 * s, 0.085 * s, 0.13 * s, belly, 10);
      if (neckBand) p.ball(0, 0.075 * s, 0.085 * s, 0.076 * s, 0.036 * s, 0.068 * s, neckBand, 10);
    }),
    // Articulated tail fan (bobs for chickens, fans/tilts for hawks & pigeons)
    part('tail', 'body', [0, 0.025 * s, -0.145 * s], (p) => {
      if (tailStyle === 'fan') {
        for (const x of [-0.07, -0.035, 0, 0.035, 0.07]) {
          p.tri([x * s * 0.4, 0, 0], [x * s * 2.0, 0.15 * s, -0.19 * s], [(x + 0.035) * s * 0.65, 0.02 * s, -0.02 * s], Math.abs(x) > 0.05 ? featherTip : wing);
        }
      } else if (tailStyle === 'raptor') {
        for (let i = -2; i <= 2; i++) {
          const x0 = i * 0.025 * s, x1 = i * 0.085 * s;
          p.tri([x0 - 0.015 * s, 0, 0], [x1, -0.01 * s, -0.34 * s], [x0 + 0.015 * s, 0, 0], Math.abs(i) === 2 ? featherTip : wing);
        }
      } else {
        for (const x of [-0.05, 0, 0.05]) {
          p.tri([x * s * 0.5, 0, 0], [x * s * 1.9, 0.04 * s, -0.21 * s], [(x + 0.03) * s, 0.01 * s, -0.02 * s], featherTip);
        }
      }
    }),
    part('head', 'body', [0, 0.115 * s, 0.135 * s], (p) => {
      p.ball(0, 0.035 * s, 0, 0.062 * s, 0.072 * s, 0.065 * s, body, 12);
      eyes(p, 0.048 * s, 0.05 * s, 0.03 * s, 0.012 * s, raptor ? 0xe6a820 : 0x16110e, true);
      if (raptor) {
        // Fierce raptor brow + hooked golden beak
        for (const side of [1, -1]) p.rod([side * 0.03 * s, 0.07 * s, 0.025 * s], [side * 0.058 * s, 0.062 * s, 0.038 * s], 0.009 * s, 0.008 * s, wing, 5);
        p.rod([0, 0.042 * s, 0.05 * s], [0, 0.032 * s, 0.115 * s], 0.026 * s, 0.014 * s, beak, 7);
        p.rod([0, 0.032 * s, 0.112 * s], [0, 0.004 * s, 0.132 * s], 0.013 * s, 0.004 * s, 0x26201a, 6);
      } else {
        // Sculpted upper + lower beak
        p.tri([-0.022 * s, 0.046 * s, 0.052 * s], [0, 0.022 * s, 0.132 * s], [0.022 * s, 0.046 * s, 0.052 * s], beak);
        p.tri([0, 0.052 * s, 0.052 * s], [0, 0.022 * s, 0.132 * s], [0, 0.014 * s, 0.052 * s], beak);
        p.tri([-0.014 * s, 0.02 * s, 0.052 * s], [0, 0.01 * s, 0.11 * s], [0.014 * s, 0.02 * s, 0.052 * s], beak);
      }
      if (comb) {
        for (let i = 0; i < 3; i++) p.ball(0, (0.112 - i * 0.008) * s, (0.025 - i * 0.027) * s, 0.013 * s, 0.027 * s, 0.017 * s, comb, 7);
      }
      if (wattle) p.ball(0, -0.005 * s, 0.062 * s, 0.014 * s, 0.026 * s, 0.014 * s, comb, 6);
    }),
    // Layered wings with covert bar & primary feather tips
    ...[['wingL', 1], ['wingR', -1]].map(([n, x]) => part(n, 'body', [x * 0.105 * s, 0.036 * s, 0], (p) => {
      const w = 0.31 * s * span;
      p.quad([0, 0, 0.095 * s], [x * w * 0.56, 0.012 * s, 0.075 * s], [x * w * 0.52, -0.004 * s, -0.105 * s], [0, -0.005 * s, -0.105 * s], wing);
      if (wingBar) p.tri([x * w * 0.22, 0.014 * s, 0.03 * s], [x * w * 0.54, 0.016 * s, 0.04 * s], [x * w * 0.4, 0.008 * s, -0.055 * s], wingBar);
      p.tri([x * w * 0.55, 0.01 * s, 0.072 * s], [x * w, 0.005 * s, -0.03 * s], [x * w * 0.5, -0.004 * s, -0.105 * s], body);
      // Primary feather fingers at wingtip
      for (let i = 0; i < (raptor ? 4 : 2); i++) {
        const fz = -0.02 * s - i * 0.032 * s;
        p.tri([x * w * 0.72, 0.004 * s, fz + 0.02 * s], [x * w * (1.08 - i * 0.06), 0.008 * s, fz - 0.045 * s], [x * w * 0.62, 0.0, fz - 0.028 * s], featherTip);
      }
    })),
    // Scaly legs & splayed toes/talons
    ...[['legFL', 1], ['legFR', -1]].map(([n, x]) => part(n, 'body', [x * 0.052 * s, -0.09 * s, 0], (p) => {
      if (raptor) p.ball(0, -0.02 * s, 0, 0.042 * s, 0.055 * s, 0.045 * s, body, 7);
      p.limb(0, 0, 0, 0.16 * s, 0.014 * s, 0.01 * s, legs);
      for (const ang of [-0.55, 0, 0.55]) {
        p.rod([0, -0.155 * s, 0], [Math.sin(ang) * 0.055 * s, -0.16 * s, Math.cos(ang) * 0.068 * s], 0.009 * s, 0.004 * s, legs, 5);
      }
      // Back dewclaw / talon
      p.rod([0, -0.152 * s, 0], [0, -0.16 * s, -0.042 * s], 0.008 * s, 0.004 * s, legs, 5);
    })),
  ];
}

export function animateCreature(c, set, time, out) {
  const d = c.def;
  const speed = Number.isFinite(c.speed) ? c.speed : 0;
  const walkRef = Math.max(0.4, d.walk || 1);
  const moving = Math.min(1, speed / walkRef);
  const gallop = Math.max(0, Math.min(1, (speed / walkRef - 1.15) / 1.4));
  const s = Math.sin(c.phase);
  const c2 = Math.cos(c.phase);
  const flying = Boolean(d.flies && c.alt > 0.3);
  const alert = c.state === 'alert' ? 1 : 0;
  const turnRate = clamp(Number.isFinite(c.turnRate) ? c.turnRate : 0, -4, 4);
  const breath = Math.sin(time * (c.kind === 'golem' ? 1.4 : c.kind === 'rabbit' ? 4.2 : 2.3) + c.id * 1.7);

  out.y = 0;
  out.sy = 1 + breath * (d.still ? 0 : c.kind === 'golem' ? 0.014 : 0.025);
  out.rx = 0;
  out.rz = 0;

  if (d.still) {
    out.sy = 1;
    const sway = c.kind === 'tree' ? Math.sin(time * 0.9 + c.id * 1.3) * 0.02 : 0;
    const chop = c.hurt * Math.sin(time * 50) * 0.3;
    set('body', 0, 0, sway + chop);
    set('crown', Math.sin(time * 1.1 + c.id) * 0.025, 0, sway * 1.4);
    return out;
  }

  // Hopping species (rabbit, slime): squash-and-stretch + parabolic bounce + pitch
  if (d.hop) {
    const hopWave = Math.abs(Math.sin(c.phase * 0.5));
    const h = hopWave * moving;
    const hopHeight = c.kind === 'slime' ? 0.38 : 0.24;
    out.y = h * hopHeight;
    const airStretch = (hopWave - 0.38) * 0.34 * moving;
    out.sy = 1 + airStretch + breath * (c.kind === 'slime' ? 0.065 : 0.025);
    out.rx = c.kind === 'rabbit' ? Math.cos(c.phase * 0.5) * -0.22 * moving : 0;
  }

  // Quadruped trot vs gallop leg gait
  const trotAmp = 0.62 * moving;
  const gallopAmp = 0.85 * moving;
  const frontPhaseL = s;
  const frontPhaseR = gallop > 0.01 ? -s + (s + Math.sin(c.phase - 0.35)) * gallop : -s;
  const backPhaseL = gallop > 0.01 ? -s + (-Math.sin(c.phase + 0.55) + s) * gallop : -s;
  const backPhaseR = gallop > 0.01 ? s + (-Math.sin(c.phase + 0.2) - s) * gallop : s;
  const amp = trotAmp + (gallopAmp - trotAmp) * gallop;

  if (d.flies) {
    const legTuck = flying ? 1.18 : 0;
    set('legFL', flying ? legTuck : s * 0.55 * moving, 0, 0);
    set('legFR', flying ? legTuck : -s * 0.55 * moving, 0, 0);
  } else {
    set('legFL', frontPhaseL * amp, 0, 0);
    set('legFR', frontPhaseR * amp, 0, 0);
    set('legBL', backPhaseL * amp, 0, 0);
    set('legBR', backPhaseR * amp, 0, 0);
  }

  // Wings: soaring thermal glide vs crisp flapping flight vs tucked feathers
  let flap = -1.35;
  if (flying) {
    if (d.soar) {
      // Hawks glide flat most of the time with slow lazy adjustments
      const thermal = Math.sin(time * 0.6 + c.id) > 0.55 ? 0.35 : 0.08;
      flap = Math.sin(c.phase) * thermal + 0.06;
    } else {
      flap = Math.sin(c.phase) * 1.12;
    }
  } else if (c.kind === 'chicken' && c.state === 'flee') {
    // Panicked chickens flutter their wings while bolting
    flap = Math.sin(time * 24 + c.id) * 0.75 + 0.35;
  }
  const wingFlap = flying || (c.kind === 'chicken' && c.state === 'flee');
  set('wingL', 0, wingFlap ? 0 : 1.38, wingFlap ? flap : -0.25);
  set('wingR', 0, wingFlap ? 0 : -1.38, wingFlap ? -flap : 0.25);

  // Expressive tail animation (flagging deer, wagging wolf, bobbing rabbit, banking hawk)
  const tailBaseY = Math.sin(time * (c.state === 'flee' ? 9 : 2.8) + c.id) * (c.kind === 'wolf' ? 0.38 : 0.25);
  let tailX = 0, tailZ = 0;
  if (c.kind === 'deer') {
    tailX = c.state === 'flee' || alert ? -0.95 : -0.1 + breath * 0.05;
  } else if (c.kind === 'wolf') {
    tailX = c.state === 'chase' ? 0.15 : -0.22;
  } else if (c.kind === 'rabbit') {
    tailX = moving > 0.1 ? s * 0.3 : breath * 0.08;
  } else if (c.kind === 'hawk' && flying) {
    tailX = 0.06;
    tailZ = clamp(-turnRate * 0.3, -0.45, 0.45);
  } else if (c.kind === 'chicken' || c.kind === 'bird') {
    tailX = flying ? -0.12 : 0.15 + Math.abs(s) * 0.12 * moving;
  } else if (c.kind === 'stalker') {
    tailX = 0.18 + Math.sin(time * 4.2 + c.id) * 0.14;
  }
  set('tail', tailX, tailBaseY, tailZ);

  // Ears: alert pricking forward, fleeing pinned back, gentle idle ear flicks
  const earFlick = Math.sin(time * 3.1 + c.id * 4.3) > 0.94 ? 0.32 : 0;
  if (c.state === 'flee' || c.state === 'chase') {
    set('earL', -0.45, 0, -0.15);
    set('earR', -0.45, 0, 0.15);
  } else if (alert) {
    set('earL', 0.28, 0.12, 0.05);
    set('earR', 0.28, -0.12, -0.05);
  } else {
    set('earL', 0.04 + breath * 0.03 + earFlick, 0, 0.04);
    set('earR', 0.04 + breath * 0.03, 0, -0.04);
  }

  // Head & neck: grazing, alert threat tracking, chicken head-bob, idle curiosity
  const graze = c.state === 'idle' && (c.kind === 'deer' || c.kind === 'chicken' || c.kind === 'bird' || c.kind === 'rabbit') && Math.sin(time * 0.65 + c.id * 2.1) > 0.28;
  const idleLookYaw = Math.sin(time * 0.55 + c.id * 1.9) * 0.48 + Math.sin(time * 1.3 + c.id) * 0.08;
  const headYaw = alert ? clamp(c.alertAngle || 0, -0.85, 0.85) : (c.state === 'idle' ? idleLookYaw : clamp(turnRate * 0.25, -0.35, 0.35));

  if (c.kind === 'deer') {
    const neckPitch = graze ? 1.05 + Math.sin(time * 4.5 + c.id) * 0.07 : (alert ? -0.18 : (c.state === 'flee' ? -0.1 : breath * 0.035 + s * 0.06 * moving));
    set('neck', neckPitch, headYaw * 0.35, 0);
    set('head', graze ? -0.35 : (alert ? 0.15 : -breath * 0.02), headYaw * 0.65, 0);
  } else if (c.kind === 'chicken' || c.kind === 'bird') {
    const peck = graze ? 0.92 + Math.sin(time * 10 + c.id) * 0.24 : (moving > 0.1 && !flying ? Math.sin(c.phase * 2) * 0.16 : breath * 0.04);
    set('head', flying ? -0.12 : peck, headYaw, 0);
  } else if (c.kind === 'rabbit') {
    const nibble = graze ? 0.28 + Math.sin(time * 9 + c.id) * 0.06 : breath * 0.03;
    set('head', alert ? -0.15 : nibble, headYaw, 0);
  } else {
    set('head', alert ? -0.12 : (graze ? 0.35 : breath * 0.03), headYaw, 0);
  }

  // Body pitch, banking roll & windup attacks
  const wind = c.state === 'windup' ? Math.min(1, c.t / (d.windup || 0.55)) : 0;
  if (c.kind === 'golem') {
    set('armL', -2.6 * wind - s * amp * 0.48, 0, 0.12);
    set('armR', -2.6 * wind + s * amp * 0.48, 0, -0.12);
    out.rx = -0.16 * wind;
    out.rz = s * 0.065 * moving;
    out.y += Math.abs(s) * 0.05 * moving + wind * 0.06;
  } else if (d.soar && flying) {
    out.rx = clamp(Math.sin(c.t * 0.35 + c.id) * 0.08, -0.18, 0.18);
    out.rz = clamp(-turnRate * 0.62, -0.58, 0.58);
    out.y += Math.sin(time * 1.4 + c.id) * 0.06;
  } else {
    const gallopPitch = gallop * c2 * 0.13;
    out.rx = wind ? -0.32 * wind : gallopPitch;
    out.rz = clamp(-turnRate * 0.14 * moving, -0.22, 0.22) + (c.kind === 'chicken' ? s * 0.07 * moving : 0);
    if (!d.hop && !flying) out.y += Math.abs(s) * (0.045 + gallop * 0.09) * moving;
    out.y += wind * 0.08;
  }

  set('body', out.rx, 0, out.rz);
  return out;
}
