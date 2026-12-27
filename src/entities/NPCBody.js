// src/entities/NPCBody.js
// Pure geometry: builds one continuous, skinned, vertex-coloured adult body from a seed.
// No three.js import, so it also runs in a Web Worker or a test script.
const PI = Math.PI, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const bump = (x, y, cx, cy, sx, sy) => Math.exp(-(((x - cx) / sx) ** 2) - (((y - cy) / sy) ** 2));

export const BONES = [
  // name, parent, world rest position (for a 1.75 m body)
  ['hips', -1, 0, 0.95, 0], ['spine', 0, 0, 1.08, 0], ['chest', 1, 0, 1.24, 0],
  ['neck', 2, 0, 1.46, 0], ['head', 3, 0, 1.53, 0],
  ['upperArmL', 2, 0.19, 1.40, 0], ['forearmL', 5, 0.214, 1.12, 0], ['handL', 6, 0.232, 0.86, 0],
  ['upperArmR', 2, -0.19, 1.40, 0], ['forearmR', 8, -0.214, 1.12, 0], ['handR', 9, -0.232, 0.86, 0],
  ['thighL', 0, 0.092, 0.93, 0], ['shinL', 11, 0.092, 0.51, 0], ['footL', 12, 0.092, 0.085, 0],
  ['thighR', 0, -0.092, 0.93, 0], ['shinR', 14, -0.092, 0.51, 0], ['footR', 15, -0.092, 0.085, 0],
];
const B = {};
BONES.forEach((b, i) => { B[b[0]] = i; });

export function rng(seed) {                       // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SKIN = [0xf1c9a5, 0xe0ac82, 0xc98e62, 0xac7349, 0x8a5636, 0x65402a];
const HAIR = [0x14100e, 0x2a1b12, 0x4a2e1c, 0x6e4a28, 0x8d8a86, 0x9a3f1e];
const TOPS = [0x2f5d8c, 0x8c2f39, 0x3f6b4a, 0xd9cbb0, 0x50507a, 0xb06a2c, 0x2c2c34, 0x7d93a8];
const LOWS = [0x2b2f3a, 0x4a4038, 0x1f2b44, 0x6b6253, 0xd6d0c4];
const SHOES = [0x2a1d16, 0x17171a, 0x6b4428, 0xcfccc4];

export function randomTraits(seed, overrides = {}) {
  const r = rng(seed), pick = (a) => a[Math.floor(r() * a.length)];
  const female = r() < 0.5;
  const t = {
    seed, female,
    height: female ? lerp(1.54, 1.74, r()) : lerp(1.64, 1.88, r()),
    build: pick(['slim', 'average', 'average', 'athletic', 'heavy']),
    old: r() < 0.14,
    skin: pick(SKIN), hair: pick(HAIR.slice(0, 4)),
    hairStyle: female ? pick(['long', 'long', 'bun', 'short']) : pick(['short', 'short', 'short', 'long', 'bald']),
    beard: !female && r() < 0.35,
    outfit: pick(['shirt', 'tshirt', 'kurta', 'jacket']),
    top: pick(TOPS), bottom: pick(LOWS), shoe: pick(SHOES), iris: pick([0x2b1a10, 0x4a2c14, 0x3a4a3a, 0x3b5a78]),
    face: { width: lerp(0.93, 1.07, r()), jaw: lerp(0.88, 1.1, r()), nose: lerp(0.75, 1.3, r()), lips: lerp(0.7, 1.3, r()) },
  };
  if (t.old) t.hair = HAIR[4];
  return Object.assign(t, overrides);
}

const rgb = (hex, k = 1) => [((hex >> 16) & 255) / 255 * k, ((hex >> 8) & 255) / 255 * k, (hex & 255) / 255 * k];

// Piecewise-linear table lookup: rows are [y, a, b, ...] sorted by y.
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

// Two-bone blend across a joint: `lo` below yJoint, `hi` above.
function blend(y, yJoint, lo, hi, r = 0.055) {
  const t = smooth((y - (yJoint - r)) / (2 * r));
  return [lo, 1 - t, hi, t];
}

export class Builder {
  constructor() { this.p = []; this.c = []; this.si = []; this.sw = []; this.idx = []; }
  vert(pos, col, w) {
    this.p.push(pos[0], pos[1], pos[2]);
    this.c.push(col[0], col[1], col[2]);
    this.si.push(w[0], w[2] ?? 0, 0, 0);
    this.sw.push(w[1], w[3] ?? 0, 0, 0);
    return this.p.length / 3 - 1;
  }
  // grid[i][j] = vertex ids; `closed` wraps j.
  stitch(grid, flip, closed = true) {
    for (let i = 0; i < grid.length - 1; i++) {
      const n = grid[i].length;
      for (let j = 0; j < (closed ? n : n - 1); j++) {
        const a = grid[i][j], b = grid[i + 1][j], c = grid[i][(j + 1) % n], d = grid[i + 1][(j + 1) % n];
        if (flip) this.idx.push(a, c, b, c, d, b);
        else this.idx.push(a, b, c, c, b, d);
      }
    }
  }
  cap(ring, centre, col, w, flip) {
    const m = this.vert(centre, col, w);
    for (let j = 0; j < ring.length; j++) {
      const a = ring[j], b = ring[(j + 1) % ring.length];
      if (flip) this.idx.push(a, b, m); else this.idx.push(b, a, m);
    }
  }
  // Loft of elliptic rings. axis 'y': ring lies in XZ. axis 'z': ring lies in XY.
  loft(rings, seg, axis = 'y') {
    const grid = rings.map((r) => {
      const ids = [];
      for (let j = 0; j < seg; j++) {
        const a = (j / seg) * TAU, cs = Math.cos(a), sn = Math.sin(a);
        const e = r.square || 1;    // < 1 gives a squarer section
        const x = Math.sign(cs) * Math.abs(cs) ** e * r.rx, o = Math.sign(sn) * Math.abs(sn) ** e * r.rz;
        const pos = axis === 'y' ? [r.c[0] + x, r.c[1], r.c[2] + o] : [r.c[0] + x, r.c[1] + o, r.c[2]];
        ids.push(this.vert(pos, r.col, r.w));
      }
      return ids;
    });
    const k = axis === 'y' ? 1 : 2;
    const increasing = rings[rings.length - 1].c[k] > rings[0].c[k];
    const flip = axis === 'y' ? !increasing : increasing;
    this.stitch(grid, flip);
    const first = rings[0], last = rings[rings.length - 1];
    this.cap(grid[0], first.c, first.col, first.w, flip);
    this.cap(grid[grid.length - 1], last.c, last.col, last.w, !flip);
  }
  ball(c, rx, ry, rz, col, w, seg = 10) {
    const rings = [];
    for (let i = 1; i < 6; i++) {
      const a = -PI / 2 + (i / 6) * PI;
      rings.push({ c: [c[0], c[1] + Math.sin(a) * ry, c[2]], rx: Math.cos(a) * rx, rz: Math.cos(a) * rz, col, w });
    }
    this.loft(rings, seg);
  }
  finish(scale) {
    const p = new Float32Array(this.p.map((v) => v * scale));
    const n = new Float32Array(p.length);
    for (let t = 0; t < this.idx.length; t += 3) {
      const a = this.idx[t] * 3, b = this.idx[t + 1] * 3, c = this.idx[t + 2] * 3;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const i of [a, b, c]) { n[i] += nx; n[i + 1] += ny; n[i + 2] += nz; }
    }
    for (let i = 0; i < n.length; i += 3) {
      const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
      n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
    }
    return {
      position: p, normal: n, color: new Float32Array(this.c),
      skinIndex: new Uint16Array(this.si), skinWeight: new Float32Array(this.sw),
      index: new Uint32Array(this.idx),
    };
  }
}

// ---------------------------------------------------------------- torso
// [y, halfWidth, halfDepth, zCentre]
const TORSO_M = [[0.855, 0.075, 0.06, 0], [0.9, 0.15, 0.098, -0.005], [0.97, 0.156, 0.108, -0.008], [1.06, 0.134, 0.09, 0],
  [1.15, 0.142, 0.096, 0.004], [1.27, 0.166, 0.114, 0.008], [1.36, 0.19, 0.11, 0], [1.41, 0.19, 0.09, -0.008], [1.445, 0.145, 0.074, -0.01], [1.475, 0.092, 0.062, -0.008], [1.5, 0.05, 0.05, -0.004]];
const TORSO_F = [[0.855, 0.08, 0.062, 0], [0.9, 0.165, 0.104, -0.008], [0.97, 0.17, 0.112, -0.012], [1.07, 0.112, 0.08, 0],
  [1.15, 0.12, 0.084, 0.002], [1.27, 0.142, 0.11, 0.016], [1.35, 0.158, 0.096, 0.002], [1.405, 0.162, 0.08, -0.008], [1.44, 0.122, 0.066, -0.009], [1.47, 0.076, 0.054, -0.008], [1.494, 0.043, 0.044, -0.004]];
const BUILD = {   // width, depth, limb, belly
  slim: [0.91, 0.88, 0.87, 0], average: [1, 1, 1, 0], athletic: [1.07, 1.02, 1.12, 0], heavy: [1.16, 1.3, 1.2, 0.04],
};

function torsoWeights(y) {
  if (y < 1.16) return blend(y, 1.05, B.hips, B.spine, 0.07);
  return blend(y, 1.23, B.spine, B.chest, 0.07);
}

function buildTorso(g, t, seg) {
  const [bw, bd, , belly] = BUILD[t.build];
  const tab = t.female ? TORSO_F : TORSO_M;
  const top = rgb(t.top), low = rgb(t.bottom), rings = [];
  const waist = 1.0;
  for (let i = 0; i <= 30; i++) {
    const y = lerp(0.855, t.female ? 1.494 : 1.5, i / 30);
    const [, w, d, z] = table(tab, y);
    const b = belly * Math.exp(-(((y - 1.1) / 0.1) ** 2));
    const fit = y > 1.44 ? 1 : bw;
    let col = y < waist ? low : top;
    if (Math.abs(y - waist) < 0.017 && t.outfit !== 'kurta') col = rgb(0x2a1d16);   // belt
    rings.push({ c: [0, y, z + b * 0.8], rx: w * fit + b * 0.4, rz: d * bd + b * 0.5, col, w: torsoWeights(y), square: 0.85 });
  }
  g.loft(rings, seg);

  if (t.outfit === 'kurta') {        // skirt of the kurta follows the thighs
    const grid = [];
    for (let i = 0; i <= 8; i++) {
      const k = i / 8, y = lerp(1.04, 0.6, k), ids = [];
      for (let j = 0; j < seg; j++) {
        const a = (j / seg) * TAU, cs = Math.cos(a), sn = Math.sin(a);
        const leg = smooth(k * 1.4) * 0.9, side = cs >= 0 ? B.thighL : B.thighR;
        const share = leg * smooth(Math.abs(cs) * 1.6 + 0.2);
        const x = cs * lerp(0.139, 0.212, smooth(k * 2.2)) * bw, z = sn * lerp(0.096, 0.155, smooth(k * 2.2)) * bd - 0.004 + belly * (1 - k) * 0.7;
        ids.push(g.vert([x, y, z], rgb(t.top, i === 8 ? 0.65 : 1), [B.hips, 1 - share, side, share]));
      }
      grid.push(ids);
    }
    g.stitch(grid, true);
  }
}

// ---------------------------------------------------------------- arms, hands, legs, shoes
function buildArm(g, t, side, seg) {
  const L = side > 0, [bw, , limb] = BUILD[t.build];
  const up = L ? B.upperArmL : B.upperArmR, fore = L ? B.forearmL : B.forearmR, hand = L ? B.handL : B.handR;
  const k = limb * (t.female ? 0.84 : 1);
  const rad = [[0.855, 0.025], [0.9, 0.028], [1.0, 0.039], [1.07, 0.042], [1.12, 0.037], [1.18, 0.044], [1.27, 0.049], [1.33, 0.053], [1.385, 0.047], [1.425, 0.022]];
  const sleeveEnd = t.outfit === 'tshirt' ? 1.22 : t.outfit === 'kurta' ? 0.93 : 0.89;
  const skin = rgb(t.skin), top = rgb(t.top), rings = [];
  const xAt = (y) => side * (table([[0.855, 0.232], [1.12, 0.214], [1.33, 0.194], [1.425, 0.158]], y)[1] * (0.35 + 0.65 * (t.female ? bw * 0.91 : bw)) );
  for (let i = 0; i <= 30; i++) {
    const y = lerp(0.855, 1.425, i / 30);
    const cloth = y > sleeveEnd;
    const r = table(rad, y)[1] * k * (cloth ? 1.09 : 1);
    let w;
    if (y < 0.99) w = blend(y, 0.875, hand, fore, 0.03);
    else if (y < 1.27) w = blend(y, 1.12, fore, up);
    else w = blend(y, 1.39, up, B.chest, 0.06);
    rings.push({ c: [xAt(y), y, 0], rx: r, rz: r * 1.04, col: cloth ? top : skin, w });
  }
  g.loft(rings, seg);
  buildHand(g, t, side, xAt(0.855), hand);
}

function buildHand(g, t, side, x, bone) {
  const skin = rgb(t.skin), w = [bone, 1], k = t.female ? 0.88 : 1;
  const palm = [[0.865, 0.017, 0.025], [0.83, 0.019, 0.04], [0.79, 0.017, 0.042], [0.772, 0.012, 0.038]];
  g.loft(palm.map(([y, rx, rz]) => ({ c: [x, y, 0], rx: rx * k, rz: rz * k, col: skin, w, square: 0.8 })), 12);
  const len = [0.068, 0.078, 0.072, 0.056];
  for (let f = 0; f < 4; f++) {
    const z = (0.029 - f * 0.0195) * k, n = len[f] * k, rings = [];
    for (let i = 0; i <= 4; i++) {
      const u = i / 4;
      rings.push({ c: [x - side * u * u * 0.018, 0.782 - u * n, z], rx: lerp(0.0098, 0.0072, u) * k, rz: lerp(0.0098, 0.0072, u) * k, col: skin, w });
    }
    g.loft(rings, 8);
  }
  const thumb = [];
  for (let i = 0; i <= 4; i++) {
    const u = i / 4;
    thumb.push({ c: [x - side * u * 0.012, 0.835 - u * 0.058, (0.028 + Math.sin(u * PI * 0.6) * 0.026) * k], rx: lerp(0.015, 0.008, u) * k, rz: lerp(0.015, 0.008, u) * k, col: skin, w });
  }
  g.loft(thumb, 8);
}

function buildLeg(g, t, side, seg) {
  const L = side > 0, [bw, , limb] = BUILD[t.build];
  const thigh = L ? B.thighL : B.thighR, shin = L ? B.shinL : B.shinR, foot = L ? B.footL : B.footR;
  const rad = [[0.085, 0.038], [0.16, 0.039], [0.3, 0.052], [0.39, 0.057], [0.51, 0.05], [0.58, 0.057], [0.72, 0.072], [0.86, 0.079], [0.93, 0.069], [0.975, 0.04]];
  const k = (limb * 0.5 + 0.5) * (t.female ? 0.96 : 1);
  const low = rgb(t.bottom), rings = [];
  const x = side * 0.092 * (0.4 + 0.6 * bw);
  for (let i = 0; i <= 36; i++) {
    const y = lerp(0.085, 0.975, i / 36);
    let r = table(rad, y)[1] * k * 1.07;
    if (y < 0.3) r = Math.max(r, 0.05 * k);      // trouser hem stays loose
    let w;
    if (y < 0.28) w = blend(y, 0.1, foot, shin, 0.03);
    else if (y < 0.72) w = blend(y, 0.51, shin, thigh);
    else w = blend(y, 0.93, thigh, B.hips, 0.07);
    rings.push({ c: [x, y, y > 0.9 ? -0.006 : 0], rx: r, rz: r * 1.05, col: low, w });
  }
  g.loft(rings, seg);
  // shoe: lofted front to back, flat sole
  const shoe = rgb(t.shoe), sw = [foot, 1], f = t.female ? 0.9 : 1;
  const prof = [[-0.072, 0.028, 0.035], [-0.05, 0.046, 0.052], [0, 0.05, 0.056], [0.06, 0.052, 0.042], [0.12, 0.05, 0.032], [0.165, 0.04, 0.025], [0.185, 0.02, 0.015]];
  g.loft(prof.map(([z, rx, ry]) => ({ c: [x, ry * f + 0.001, z * f], rx: rx * f, rz: ry * f, col: shoe, w: sw, square: 0.7 })), 14, 'z');
}

// ---------------------------------------------------------------- head, face, hair
// [y, halfWidth, halfDepth, zCentre]
const HEAD = [[1.515, 0.02, 0.022, 0.05], [1.527, 0.038, 0.048, 0.034], [1.545, 0.053, 0.067, 0.022], [1.57, 0.064, 0.079, 0.014],
  [1.6, 0.072, 0.087, 0.008], [1.635, 0.077, 0.092, 0.004], [1.67, 0.079, 0.096, 0.002], [1.705, 0.075, 0.093, -0.002], [1.73, 0.062, 0.078, -0.006], [1.746, 0.04, 0.052, -0.008], [1.753, 0.008, 0.01, -0.008]];

function headPoint(t, y, a, grow = 0) {
  const [, w0, d, zc] = table(HEAD, y);
  const jaw = lerp(t.face.jaw * (t.female ? 0.9 : 1), 1, smooth((y - 1.54) / 0.1));
  const w = w0 * t.face.width * jaw;
  const cs = Math.cos(a), sn = Math.sin(a);
  const x = Math.sign(cs) * Math.abs(cs) ** 0.9 * (w + grow);
  let z = zc + Math.sign(sn) * Math.abs(sn) ** 0.9 * (d + grow);
  if (sn > 0 && !grow) {                                  // sculpt the face
    const front = smooth(sn * 1.4);
    const nose = t.face.nose;
    z += front * (
      0.024 * nose * bump(x, y, 0, 1.607, 0.0095, 0.014)
      + 0.012 * bump(x, y, 0, 1.63, 0.007, 0.024)
      + 0.006 * nose * (bump(x, y, 0.011, 1.601, 0.007, 0.007) + bump(x, y, -0.011, 1.601, 0.007, 0.007))
      - 0.012 * (bump(x, y, 0.031, 1.644, 0.017, 0.012) + bump(x, y, -0.031, 1.644, 0.017, 0.012))
      + 0.006 * bump(x, y, 0, 1.667, 0.052, 0.008)
      + 0.005 * t.face.lips * (bump(x, y, 0, 1.578, 0.022, 0.0045) + bump(x, y, 0, 1.567, 0.019, 0.0045))
      - 0.004 * bump(x, y, 0, 1.5725, 0.024, 0.0018)
      + 0.006 * bump(x, y, 0, 1.533, 0.022, 0.012)
      + 0.004 * (bump(x, y, 0.047, 1.615, 0.018, 0.016) + bump(x, y, -0.047, 1.615, 0.018, 0.016)));
  }
  return [x, y, z];
}

function faceColour(t, x, y, z) {
  const skin = rgb(t.skin);
  let c = skin;
  const mix = (to, k) => { c = c.map((v, i) => lerp(v, to[i], clamp(k, 0, 1))); };
  if (z > 0.04) {
    const lip = Math.max(bump(x, y, 0, 1.5775, 0.021, 0.0046), bump(x, y, 0, 1.567, 0.018, 0.005));
    mix([skin[0] * 0.86, skin[1] * 0.55, skin[2] * 0.55], (lip - 0.25) * 2);
    mix(rgb(t.skin, 0.45), bump(x, y, 0, 1.5724, 0.022, 0.0016));                              // mouth line
    mix([skin[0], skin[1] * 0.86, skin[2] * 0.84], 0.5 * (bump(x, y, 0.047, 1.61, 0.018, 0.015) + bump(x, y, -0.047, 1.61, 0.018, 0.015)));
  }
  if (t.beard && y < 1.598 && z > 0.005) {
    const cover = smooth((1.598 - y) / 0.02) * (1 - bump(x, y, 0, 1.573, 0.026, 0.01));
    mix(rgb(t.hair), cover * 0.85);
  }
  return c;
}

function buildHead(g, t, hi) {
  const hw = [B.head, 1];
  // neck
  const nr = (t.female ? 0.045 : 0.058) * (t.build === 'heavy' ? 1.18 : 1);
  g.loft([1.44, 1.47, 1.5, 1.53, 1.565].map((y) => ({
    c: [0, y, 0.002], rx: nr * (y < 1.45 ? 1.25 : 1), rz: nr, col: rgb(t.skin, 0.93),
    w: blend(y, 1.475, B.chest, y > 1.52 ? B.head : B.neck, 0.035),
  })), 16);
  // skull and face as one surface
  const rows = hi ? 72 : 36, seg = hi ? 72 : 32, grid = [];
  for (let i = 0; i <= rows; i++) {
    const y = lerp(1.515, 1.753, i / rows), ids = [];
    for (let j = 0; j < seg; j++) {
      const p = headPoint(t, y, (j / seg) * TAU);
      ids.push(g.vert(p, faceColour(t, p[0], p[1], p[2]), hw));
    }
    grid.push(ids);
  }
  g.stitch(grid, false);
  g.cap(grid[0], [0, 1.515, 0.05], rgb(t.skin), hw, false);
  g.cap(grid[rows], [0, 1.754, -0.008], rgb(t.skin), hw, true);

  for (const s of [1, -1]) {
    // eyes sit in the sockets: white, iris, pupil, upper lid line, brow
    const ex = s * 0.031 * t.face.width;
    const a = Math.acos(clamp(ex / (0.077 * t.face.width), -1, 1));
    const ez = headPoint(t, 1.644, a)[2] - 0.0035;
    g.ball([ex, 1.644, ez], 0.0125, 0.0068, 0.006, [0.9, 0.88, 0.85], hw, 14);
    g.ball([ex, 1.644, ez + 0.0046], 0.0056, 0.0058, 0.0026, rgb(t.iris), hw, 12);
    g.ball([ex, 1.644, ez + 0.0064], 0.0025, 0.0026, 0.0014, [0.02, 0.02, 0.02], hw, 8);
    const lid = [], brow = [];
    for (let i = 0; i <= 8; i++) {
      const u = i / 8 - 0.5, x = ex + u * 0.028;
      lid.push([x, 1.644 + 0.0074 * (1 - 3 * u * u), ez + 0.0064 - u * u * 0.01]);
      const bx = ex + u * 0.038, ba = Math.acos(clamp(bx / (0.079 * t.face.width), -1, 1));
      const by = 1.663 + 0.004 * (1 - 4 * u * u) + u * s * 0.002;
      brow.push([bx, by, headPoint(t, by, ba)[2] + 0.001]);
    }
    ribbon(g, lid, 0.0017, rgb(t.hair, 0.7), hw);
    ribbon(g, brow, t.female ? 0.0022 : 0.0036, rgb(t.hair, 0.9), hw);
    // ear
    const x = s * 0.079 * t.face.width;
    g.ball([x, 1.63, -0.004], 0.009, 0.027, 0.016, rgb(t.skin, 0.94), hw, 12);
  }
}

// Thin front-facing strip through `pts` (ordered by increasing x).
function ribbon(g, pts, half, col, w) {
  const grid = pts.map(([x, y, z], i) => {
    const h = half * (i === 0 || i === pts.length - 1 ? 0.35 : 1);
    return [g.vert([x, y - h, z], col, w), g.vert([x, y + h, z], col, w)];
  });
  g.stitch(grid, true, false);
}

function buildHair(g, t, seg) {
  if (t.hairStyle === 'bald') return;
  const col = rgb(t.hair), w = [B.head, 1], grid = [], rows = 16;
  for (let i = 0; i <= rows; i++) {
    const u = i / rows, ids = [];
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * TAU, sn = Math.sin(a);
      // hairline: high on the forehead, low at the nape
      const line = sn > 0 ? lerp(1.645, t.female ? 1.7 : 1.708, smooth(sn * 1.5)) : lerp(1.645, 1.57, smooth(-sn * 1.4));
      const y = lerp(line, 1.753, u);
      const strand = 1 + 0.16 * Math.sin(a * 23 + u * 4) * Math.sin(a * 7 + 1.3);
      const p = headPoint(t, y, a, 0.0025 + 0.011 * smooth(u * 2.5) * strand);
      if (i === rows) p[1] += 0.012;
      ids.push(g.vert(p, [col[0] * strand, col[1] * strand, col[2] * strand], w));
    }
    grid.push(ids);
  }
  g.stitch(grid, false);
  g.cap(grid[rows], [0, 1.767, -0.008], col, w, true);

  if (t.hairStyle === 'long') {       // curtain behind the ears, down to the shoulders
    const curtain = [];
    const n = 24;
    for (let i = 0; i <= 12; i++) {
      const u = i / 12, y = lerp(1.69, t.female ? 1.37 : 1.47, u), ids = [];
      for (let j = 0; j <= n; j++) {
        const a = lerp(PI * 0.97, PI * 2.03, j / n);
        const strand = 1 + 0.14 * Math.sin(j * 2.9 + u * 3) * Math.sin(j * 0.8);
        const rx = (lerp(0.092, 0.11, u) - 0.02 * smooth((u - 0.8) / 0.2)) * strand;
        const rz = lerp(0.108, 0.125, smooth(u)) * strand;
        const ww = blend(y, 1.49, B.chest, B.head, 0.07);
        ids.push(g.vert([Math.cos(a) * rx, y, Math.sin(a) * rz - 0.004], [col[0] * strand, col[1] * strand, col[2] * strand], ww));
      }
      curtain.push(ids);
    }
    g.stitch(curtain, false, false);
  }
  if (t.hairStyle === 'bun') g.ball([0, 1.66, -0.12], 0.05, 0.048, 0.042, col, w, 16);
}

/** @returns geometry arrays plus the scaled rest position of every bone */
export function buildNPCBody(traits, detail = 'high') {
  const hi = detail === 'high';
  const seg = hi ? 28 : 16;
  const g = new Builder();
  buildTorso(g, traits, hi ? 36 : 20);
  for (const side of [1, -1]) { buildArm(g, traits, side, seg); buildLeg(g, traits, side, seg); }
  buildHead(g, traits, hi);
  buildHair(g, traits, hi ? 56 : 28);
  const scale = traits.height / 1.754;
  const bw = BUILD[traits.build][0];
  const bones = BONES.map(([name, parent, x, y, z]) => {
    let bx = x;
    if (/Arm|hand/.test(name)) bx = x * (0.35 + 0.65 * (traits.female ? bw * 0.91 : bw));
    else if (/thigh|shin|foot/.test(name)) bx = x * (0.4 + 0.6 * bw);
    return { name, parent, position: [bx * scale, y * scale, z * scale] };
  });
  return { ...g.finish(scale), bones, scale };
}
