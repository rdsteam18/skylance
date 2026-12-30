// src/entities/HeroBody.js
// Continuous athletic body for the hero, authored on the HunterCharacter rest skeleton.
// Pure geometry (no three.js import).
import { Builder } from './NPCBody.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const gauss = (v, c, s) => Math.exp(-(((v - c) / s) ** 2));
const rgb = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

const SKIN = rgb(0xc98e62), SUIT = rgb(0x252a30), ACCENT = rgb(0x8f1520), TROUSER = rgb(0x2f3438), PAD = rgb(0x4a3222);

function table(rows, y) {
  if (y <= rows[0][0]) return rows[0];
  for (let i = 1; i < rows.length; i++) {
    if (y <= rows[i][0]) {
      const t = (y - rows[i - 1][0]) / (rows[i][0] - rows[i - 1][0]);
      return rows[i].map((v, k) => lerp(rows[i - 1][k], v, t));
    }
  }
  return rows[rows.length - 1];
}

// Weights along a bone chain: joints = [[y, boneAbove, halfBlend], ...] in rising y.
function chain(y, first, joints) {
  let lo = first;
  for (const [jy, hi, r] of joints) {
    if (y < jy - r) return [lo, 1];
    if (y < jy + r) { const t = smooth((y - jy + r) / (2 * r)); return [lo, 1 - t, hi, t]; }
    lo = hi;
  }
  return [lo, 1];
}

// Stack of rings with rising y; point(y, angle) returns [x, z, colour].
function surface(g, y0, y1, rows, seg, point, weights) {
  const grid = [];
  const ends = [];
  for (let i = 0; i <= rows; i++) {
    const y = lerp(y0, y1, i / rows), w = weights(y), ids = [];
    let cx = 0, cz = 0, col = null;
    for (let j = 0; j < seg; j++) {
      const [x, z, c] = point(y, (j / seg) * TAU);
      ids.push(g.vert([x, y, z], c, w));
      cx += x / seg; cz += z / seg; col = c;
    }
    grid.push(ids);
    if (i === 0 || i === rows) ends.push([[cx, y, cz], col, w]);
  }
  g.stitch(grid, false);
  g.cap(grid[0], ...ends[0], false);
  g.cap(grid[rows], ...ends[1], true);
}

// [y, halfWidth, halfDepth, zCentre]
const TORSO = [[0.885, 0.07, 0.06, 0], [0.93, 0.14, 0.095, -0.006], [0.99, 0.146, 0.096, -0.008], [1.06, 0.124, 0.084, 0],
  [1.15, 0.134, 0.09, 0.002], [1.27, 0.17, 0.106, 0.004], [1.36, 0.196, 0.11, 0.002], [1.43, 0.2, 0.095, -0.008],
  [1.48, 0.15, 0.078, -0.01], [1.52, 0.085, 0.062, -0.006], [1.548, 0.052, 0.05, -0.004]];
// [y, radius]
const ARM = [[0.91, 0.027], [0.95, 0.03], [1.05, 0.044], [1.11, 0.046], [1.17, 0.037], [1.23, 0.047], [1.3, 0.053], [1.355, 0.05], [1.41, 0.064], [1.455, 0.058], [1.495, 0.026]];
const LEG = [[0.09, 0.04], [0.16, 0.041], [0.3, 0.055], [0.39, 0.061], [0.5, 0.049], [0.58, 0.06], [0.72, 0.077], [0.84, 0.087], [0.92, 0.078], [0.975, 0.042]];

export function buildHeroBody(B, detail = 'high') {
  const g = new Builder();
  const hi = detail !== 'low';
  const rows = hi ? 56 : 28, seg = hi ? 40 : 20;

  surface(g, 0.885, 1.548, hi ? 72 : 36, hi ? 56 : 28, (y, a) => {
    const [, w, d, zc] = table(TORSO, y);
    const cs = Math.cos(a), sn = Math.sin(a);
    const x = Math.sign(cs) * Math.abs(cs) ** 0.82 * w;
    let z = zc + Math.sign(sn) * Math.abs(sn) ** 0.82 * d;
    if (sn > 0) {
      const f = smooth(sn * 1.6), ax = Math.abs(x);
      let abs = 0;
      for (const ry of [1.085, 1.14, 1.195]) abs += gauss(y, ry, 0.022) * gauss(ax, 0.033, 0.022);
      z += f * (0.014 * gauss(ax, 0.078, 0.055) * gauss(y, 1.365, 0.045)      // pectorals
        - 0.005 * gauss(x, 0, 0.012) * gauss(y, 1.36, 0.07)                    // sternum
        - 0.006 * gauss(ax, 0.09, 0.07) * gauss(y, 1.29, 0.012)                // under-pec line
        + 0.007 * abs - 0.004 * gauss(x, 0, 0.009) * gauss(y, 1.14, 0.08));
    } else {
      z += 0.008 * smooth(-sn * 1.6) * gauss(x, 0, 0.014) * gauss(y, 1.26, 0.18);   // spine groove
    }
    let col = y < 1.03 ? TROUSER : SUIT;
    if (y > 1.03 && Math.abs(cs) > 0.93) col = ACCENT;
    if (y > 1.5) col = SKIN;
    return [x, z, col];
  }, (y) => chain(y, B.pelvis, [[1.05, B.spineLower, 0.055], [1.17, B.spineUpper, 0.055], [1.3, B.chest, 0.06], [1.53, B.neck, 0.03]]));

  surface(g, 1.49, 1.66, 12, 24, (y, a) => {
    const r = table([[1.49, 0.072], [1.53, 0.056], [1.62, 0.052], [1.66, 0.05]], y)[1];
    return [Math.cos(a) * r, Math.sin(a) * r, SKIN];
  }, (y) => chain(y, B.chest, [[1.52, B.neck, 0.025], [1.61, B.head, 0.025]]));

  for (const side of [1, -1]) {
    const S = side > 0 ? 'L' : 'R';
    surface(g, 0.91, 1.495, rows, seg, (y, a) => {
      const r = table(ARM, y)[1];
      const cs = Math.cos(a), sn = Math.sin(a), out = Math.max(0, cs * side);
      const k = 1
        + 0.16 * gauss(y, 1.27, 0.045) * Math.max(0, sn)        // biceps
        + 0.12 * gauss(y, 1.32, 0.05) * Math.max(0, -sn)        // triceps
        + 0.1 * gauss(y, 1.4, 0.035) * out                      // deltoid
        - 0.07 * gauss(y, 1.355, 0.012) * out;                  // deltoid insertion
      const xc = side * table([[1.4, 0.197], [1.495, 0.165]], y)[1];
      return [xc + cs * r * k, sn * r * k, SKIN];
    }, (y) => chain(y, B['hand' + S], [[0.915, B['forearm' + S], 0.028], [1.17, B['upperArm' + S], 0.058], [1.44, B['clavicle' + S], 0.065]]));

    surface(g, 0.09, 0.975, rows, seg, (y, a) => {
      const r = table(LEG, y)[1];
      const cs = Math.cos(a), sn = Math.sin(a);
      const k = 1
        + 0.1 * gauss(y, 0.68, 0.11) * Math.max(0, sn)          // quads
        + 0.17 * gauss(y, 0.36, 0.06) * Math.max(0, -sn)        // calf
        + 0.06 * gauss(y, 0.5, 0.025) * Math.max(0, sn);        // knee cap
      const pad = Math.abs(y - 0.5) < 0.055 && sn > 0.45;
      return [side * 0.095 + cs * r * k, sn * r * k * 1.04, pad ? PAD : TROUSER];
    }, (y) => chain(y, B['foot' + S], [[0.11, B['shin' + S], 0.042], [0.5, B['thigh' + S], 0.072], [0.93, B.pelvis, 0.078]]));
  }
  return g.finish(1);
}
