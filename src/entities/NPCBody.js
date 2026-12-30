// src/entities/NPCBody.js
// Pure geometry: builds one continuous, skinned, vertex-coloured adult villager body from a seed.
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
const HAIR = [0x14100e, 0x2a1b12, 0x4a2e1c, 0x6e4a28, 0x8d8a86, 0x9a3f1e, 0x3b2416, 0xc4954f];
const TOPS = [0x2f5d8c, 0x8c2f39, 0x3f6b4a, 0xd9cbb0, 0x50507a, 0xb06a2c, 0x2c3c4c, 0x7d93a8, 0x6e4b73, 0x9e5c33];
const LOWS = [0x2b2f3a, 0x4a4038, 0x1f2b44, 0x5f5446, 0x38332e, 0x6c6152];
const SHOES = [0x2a1d16, 0x1c1816, 0x5b3821, 0x422a1b, 0x3a322d];
const SCARVES = [0xb33b3b, 0xd49a2a, 0x3a6f6b, 0xd8cbb6, 0x5a4c8c, 0x3c6943, 0x8f4e2a];
const CLOAKS = [0x2c3c52, 0x4a2c38, 0x2c4a38, 0x3c3456, 0x5c3c28, 0x3a3a44];
const APRONS = [0xd8cdb8, 0xc9ba9c, 0x6e4d38, 0x4c3627, 0xb9aa8c, 0x8f7a62];
const PLUMES = [0xc92c2c, 0xd9a12b, 0x2b856b, 0x2d6da3, 0xe8e0cf];
const ROLES = ['villager', 'merchant', 'farmer', 'blacksmith', 'scholar', 'worker', 'guard', 'hunter'];

// Infer rich visual role from explicit traits or existing Skylance seed/trait conventions
function resolveRole(t) {
  if (typeof t.role === 'string' && t.role.length) return t.role.toLowerCase();
  const s = t.seed | 0;
  // Exact mapping for existing Skylance town roster in rides.js
  if (s === 101 || s === 102 || s === 103 || s === 104 || s === 703 || s === 803) return 'guard';
  if (s === 407) return 'hunter';
  if (s === 204 || s === 205 || s === 206 || s === 207 || s === 704 || s === 801) return 'merchant';
  if (s === 307) return 'blacksmith';
  if (s === 610 || s === 512) return 'scholar';
  if (s === 511 || s === 513 || s === 701) return 'farmer';
  if (s === 306) return 'worker';
  if (s === 508 || s === 509 || s === 510 || s === 702 || s === 802) return 'villager';
  // Heuristic fallback for custom seeds
  if (t.outfit === 'jacket' && t.build === 'athletic') return t.top === 0x8c2f39 ? 'hunter' : 'guard';
  return ROLES[Math.abs(s) % (ROLES.length - 2)];
}

export function randomTraits(seed, overrides = {}) {
  const r = rng(seed), pick = (a) => a[Math.floor(r() * a.length)];
  const female = overrides.female !== undefined ? !!overrides.female : r() < 0.5;
  const hairPool = female
    ? ['long', 'long', 'bun', 'ponytail', 'braid', 'curly', 'short']
    : ['short', 'short', 'curly', 'long', 'ponytail', 'bald'];
  const t = {
    seed, female,
    height: female ? lerp(1.55, 1.74, r()) : lerp(1.65, 1.87, r()),
    build: pick(['slim', 'average', 'average', 'athletic', 'heavy']),
    old: r() < 0.14,
    skin: pick(SKIN),
    hair: pick(HAIR),
    hairStyle: pick(hairPool),
    beard: !female && r() < 0.38,
    beardStyle: pick(['full', 'goatee', 'mustache']),
    outfit: pick(['shirt', 'tshirt', 'kurta', 'jacket', 'tunic']),
    top: pick(TOPS),
    bottom: pick(LOWS),
    shoe: pick(SHOES),
    iris: pick([0x2b1a10, 0x4a2c14, 0x3a4a3a, 0x3b5a78, 0x5c3e1e]),
    scarfColor: pick(SCARVES),
    cloakColor: pick(CLOAKS),
    apronColor: pick(APRONS),
    trimColor: pick([0xd6ab4a, 0xd8cbb2, 0x8f2d2d, 0x4f7894, 0x5c7d52]),
    plumeColor: pick(PLUMES),
    hatVariant: Math.floor(r() * 3),
    scarf: r() < 0.45,
    cloak: r() < 0.25,
    apron: r() < 0.3,
    boots: r() < 0.65,
    face: { width: lerp(0.93, 1.07, r()), jaw: lerp(0.88, 1.1, r()), nose: lerp(0.75, 1.3, r()), lips: lerp(0.7, 1.3, r()) },
  };
  if (t.old) t.hair = HAIR[4];
  Object.assign(t, overrides);
  t.role = resolveRole(t);

  // Role-driven visual styling when caller didn't explicitly override a property
  const has = (k) => Object.prototype.hasOwnProperty.call(overrides, k);
  if (t.role === 'guard') {
    if (!has('boots')) t.boots = true;
    if (!has('cloak')) t.cloak = true;
    if (!has('scarf')) t.scarf = false;
    if (!has('apron')) t.apron = false;
    if (!has('plumeColor')) {
      t.plumeColor = t.seed === 703 ? 0x2f8f5b : t.seed === 803 ? 0x2f7eb3 : 0xc9322c;
    }
    if (!has('cloakColor')) {
      t.cloakColor = t.seed === 703 ? 0x234232 : t.seed === 803 ? 0x1b3c57 : 0x7e2124;
    }
    if (!has('trimColor')) t.trimColor = 0xd9b052;
  } else if (t.role === 'hunter') {
    if (!has('boots')) t.boots = true;
    if (!has('cloak')) t.cloak = true;
    if (!has('scarf')) t.scarf = true;
    if (!has('cloakColor')) t.cloakColor = 0x2d4332;
    if (!has('scarfColor')) t.scarfColor = 0x5c3c28;
    if (!has('trimColor')) t.trimColor = 0x9c7244;
    if (!has('apron')) t.apron = false;
  } else if (t.role === 'blacksmith') {
    if (!has('apron')) t.apron = true;
    if (!has('apronColor')) t.apronColor = 0x452d1f;
    if (!has('boots')) t.boots = true;
    if (!has('build')) t.build = 'athletic';
    if (!has('cloak')) t.cloak = false;
    if (!has('scarf')) t.scarf = true;
    if (!has('scarfColor')) t.scarfColor = 0x8f3328;
    if (!has('outfit')) t.outfit = 'tshirt';
  } else if (t.role === 'farmer') {
    if (!has('apron')) t.apron = true;
    if (!has('apronColor')) t.apronColor = 0xcbb793;
    if (!has('boots')) t.boots = true;
    if (!has('scarf')) t.scarf = true;
    if (!has('cloak')) t.cloak = false;
    if (!has('scarfColor')) t.scarfColor = r() < 0.5 ? 0x9e3b31 : 0x486e49;
  } else if (t.role === 'scholar') {
    if (!has('cloak')) t.cloak = true;
    if (!has('scarf')) t.scarf = true;
    if (!has('apron')) t.apron = false;
    if (!has('boots')) t.boots = false;
    if (!has('cloakColor')) t.cloakColor = t.seed === 512 ? 0x4a2958 : 0x262c4a;
    if (!has('scarfColor')) t.scarfColor = t.seed === 512 ? 0xd9a84a : 0x8f313b;
    if (!has('trimColor')) t.trimColor = 0xd9b359;
  } else if (t.role === 'merchant') {
    if (!has('scarf')) t.scarf = true;
    if (!has('apron')) t.apron = r() < 0.65;
    if (!has('apronColor')) t.apronColor = 0xd9ccb2;
    if (!has('cloak')) t.cloak = r() < 0.5;
    if (!has('boots')) t.boots = true;
    if (!has('trimColor')) t.trimColor = 0xdca944;
  } else if (t.role === 'worker') {
    if (!has('apron')) t.apron = true;
    if (!has('apronColor')) t.apronColor = 0x7b634b;
    if (!has('boots')) t.boots = true;
    if (!has('scarf')) t.scarf = true;
    if (!has('cloak')) t.cloak = false;
  } else {
    // villager
    if (!has('apron')) t.apron = t.female ? r() < 0.62 : r() < 0.25;
    if (!has('scarf')) t.scarf = r() < 0.58;
    if (!has('cloak')) t.cloak = r() < 0.22;
    if (!has('boots')) t.boots = r() < 0.5;
  }
  return t;
}

const rgb = (hex, k = 1) => [
  clamp(((hex >> 16) & 255) / 255 * k, 0, 1),
  clamp(((hex >> 8) & 255) / 255 * k, 0, 1),
  clamp((hex & 255) / 255 * k, 0, 1),
];
const shade = (c, k) => [clamp(c[0] * k, 0, 1), clamp(c[1] * k, 0, 1), clamp(c[2] * k, 0, 1)];
const mixCol = (a, b, t) => {
  const k = clamp(t, 0, 1);
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
};

// Piecewise-linear table lookup: rows are [y, a, b, ...] sorted by y.
function table(rows, y) {
  if (y <= rows[0][0]) return rows[0];
  for (let i = 1; i < rows.length; i++) {
    if (y <= rows[i][0]) {
      const span = rows[i][0] - rows[i - 1][0];
      const t = span > 1e-6 ? (y - rows[i - 1][0]) / span : 0;
      return rows[i].map((v, k) => lerp(rows[i - 1][k], v, t));
    }
  }
  return rows[rows.length - 1];
}

// Two-bone blend across a joint: `lo` below yJoint, `hi` above.
function blend(y, yJoint, lo, hi, r = 0.055) {
  const denom = Math.max(1e-5, 2 * r);
  const t = smooth((y - (yJoint - r)) / denom);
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

// ---------------------------------------------------------------- local geometry helpers
const vAdd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vSub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vScale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const vCross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vNorm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

// Box centred at `c` with half-extents (hx, hy, hz), optionally rotated around X/Y/Z (radians).
function addBox(g, c, hx, hy, hz, col, w, rotX = 0, rotY = 0, rotZ = 0, shadeBottom = 0.8) {
  const cx = Math.cos(rotX), sx = Math.sin(rotX);
  const cy = Math.cos(rotY), sy = Math.sin(rotY);
  const cz = Math.cos(rotZ), sz = Math.sin(rotZ);
  const xf = (x, y, z) => {
    // Z -> X -> Y
    let x1 = x * cz - y * sz, y1 = x * sz + y * cz, z1 = z;
    let y2 = y1 * cx - z1 * sx, z2 = y1 * sx + z1 * cx, x2 = x1;
    let x3 = x2 * cy + z2 * sy, z3 = -x2 * sy + z2 * cy, y3 = y2;
    return [c[0] + x3, c[1] + y3, c[2] + z3];
  };
  const colTop = shade(col, 1.06);
  const colBot = shade(col, shadeBottom);
  const faces = [
    [[hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz], [-hx, -hy, hz], col],          // +Z
    [[-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz], [hx, -hy, -hz], colBot],  // -Z
    [[hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], [hx, -hy, hz], col],         // +X
    [[-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz], [-hx, -hy, -hz], col],     // -X
    [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz], colTop],      // +Y
    [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz], colBot],  // -Y
  ];
  for (const [p0, p1, p2, p3, fc] of faces) {
    const i0 = g.vert(xf(...p0), fc, w);
    const i1 = g.vert(xf(...p1), fc, w);
    const i2 = g.vert(xf(...p2), fc, w);
    const i3 = g.vert(xf(...p3), fc, w);
    g.idx.push(i0, i1, i2, i0, i2, i3);
  }
}

// Tube loft along an arbitrary 3D polyline `pts` with per-point radius `rads` (and optional color/weight fn).
function addTube(g, pts, rads, seg, colFn, wFn, closedEnds = true, aspect = 1) {
  if (pts.length < 2) return;
  const grid = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const tan = vNorm(vSub(next, prev));
    const upRef = Math.abs(tan[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const right = vNorm(vCross(upRef, tan));
    const fwd = vNorm(vCross(tan, right));
    const r = Array.isArray(rads) ? rads[i] : rads;
    const col = typeof colFn === 'function' ? colFn(i, pts.length) : colFn;
    const w = typeof wFn === 'function' ? wFn(i, p) : wFn;
    const ring = [];
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * TAU;
      const off = vAdd(vScale(right, Math.cos(a) * r), vScale(fwd, Math.sin(a) * r * aspect));
      ring.push(g.vert(vAdd(p, off), col, w));
    }
    grid.push(ring);
  }
  g.stitch(grid, false, true);
  if (closedEnds) {
    const c0 = typeof colFn === 'function' ? colFn(0, pts.length) : colFn;
    const c1 = typeof colFn === 'function' ? colFn(pts.length - 1, pts.length) : colFn;
    const w0 = typeof wFn === 'function' ? wFn(0, pts[0]) : wFn;
    const w1 = typeof wFn === 'function' ? wFn(pts.length - 1, pts[pts.length - 1]) : wFn;
    g.cap(grid[0], pts[0], c0, w0, false);
    g.cap(grid[grid.length - 1], pts[pts.length - 1], c1, w1, true);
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

function torsoRadiusAt(t, y) {
  const [bw, bd, , belly] = BUILD[t.build];
  const tab = t.female ? TORSO_F : TORSO_M;
  const [, w, d, z] = table(tab, y);
  const b = belly * Math.exp(-(((y - 1.1) / 0.1) ** 2));
  const fit = y > 1.44 ? 1 : bw;
  return { rx: w * fit + b * 0.4, rz: d * bd + b * 0.5, zc: z + b * 0.8 };
}

function buildTorso(g, t, seg) {
  const [bw, bd, , belly] = BUILD[t.build];
  const tab = t.female ? TORSO_F : TORSO_M;
  const top = rgb(t.top), low = rgb(t.bottom), trim = rgb(t.trimColor), skin = rgb(t.skin);
  const leather = rgb(0x3a2518), brass = rgb(0xd4aa49), steel = rgb(0x9ca7b4), steelDk = rgb(0x636d78);
  const waist = 1.0;
  const isGuard = t.role === 'guard';
  const isHunter = t.role === 'hunter';
  const isScholar = t.role === 'scholar';
  const isMerchant = t.role === 'merchant';
  const isBlacksmith = t.role === 'blacksmith';
  const isFarmer = t.role === 'farmer';

  // Loft torso grid with rich per-vertex cloth folds, lapels, vests, lacing, belts & collar AO
  const rows = 30, grid = [];
  for (let i = 0; i <= rows; i++) {
    const u = i / rows;
    const y = lerp(0.855, t.female ? 1.494 : 1.5, u);
    const [, w, d, z] = table(tab, y);
    const b = belly * Math.exp(-(((y - 1.1) / 0.1) ** 2));
    const fit = y > 1.44 ? 1 : bw;
    const rx = w * fit + b * 0.4;
    const rz = d * bd + b * 0.5;
    const zc = z + b * 0.8;
    const wt = torsoWeights(y);
    const ids = [];

    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * TAU, cs = Math.cos(a), sn = Math.sin(a);
      const px = Math.sign(cs) * Math.abs(cs) ** 0.85 * rx;
      const pz = zc + Math.sign(sn) * Math.abs(sn) ** 0.85 * rz;

      // Subtle vertical cloth wrinkle modulation
      const fold = 1 + 0.045 * Math.sin(a * 9 + y * 5.2) * (y > 1.02 && y < 1.42 ? 1 : 0.4);
      let col = y < waist ? shade(low, fold * lerp(0.84, 1.0, smooth((y - 0.855) / 0.12))) : shade(top, fold);

      // Guard breastplate / brigandine chest shading
      if (isGuard && y > 1.08 && y < 1.44) {
        const chestPlate = smooth((y - 1.09) / 0.05) * smooth((1.43 - y) / 0.04);
        const plateGrad = lerp(0.82, 1.14, smooth((sn + 0.3) * 0.7)) * (0.94 + 0.06 * Math.sin(y * 42));
        col = mixCol(col, shade(steel, plateGrad), chestPlate * 0.65);
        // Vertical central heraldic tabard stripe on front & back
        if (Math.abs(px) < 0.065 && Math.abs(sn) > 0.55) {
          col = mixCol(col, rgb(t.cloakColor), 0.92);
          if (Math.abs(px) > 0.052) col = trim;
          // Simple diamond chest crest on front
          if (sn > 0.5 && Math.abs(px) * 1.4 + Math.abs(y - 1.29) < 0.048) {
            col = shade(trim, 1.08);
          }
        }
        // Shoulder trim straps
        if (y > 1.38 && Math.abs(px) > 0.05 && Math.abs(px) < 0.125) col = shade(leather, 0.95);
      } else {
        // Jacket / Vest front lapel opening & inner shirt
        if ((t.outfit === 'jacket' || isMerchant || isHunter) && y > 1.02 && y < 1.44 && sn > 0.55) {
          const openW = lerp(0.025, 0.055, smooth((y - 1.18) / 0.25));
          if (Math.abs(px) < openW) {
            col = mixCol(shade(rgb(0xe8dec8), fold), top, 0.18);
          } else if (Math.abs(px) < openW + 0.014) {
            col = mixCol(shade(top, 0.65), trim, isMerchant ? 0.85 : 0.3);
          }
        }
        // V-neck collar & subtle chest skin peak for shirt/tunic/kurta/farmer/villager
        if (y > 1.37 && y < 1.47 && sn > 0.55) {
          const vHalf = lerp(0.008, 0.048, smooth((y - 1.37) / 0.095));
          if (Math.abs(px) < vHalf) col = shade(skin, 0.92);
          else if (Math.abs(px) < vHalf + 0.015) col = isScholar || isMerchant ? trim : shade(top, 0.72);
        }
        // Laced bodice or collar buttons
        if ((t.female && (t.role === 'villager' || t.role === 'farmer')) && y > 1.03 && y < 1.29 && sn > 0.6) {
          const corset = Math.abs(px) < 0.075 || Math.abs(sn) > 0.78;
          if (corset && y < 1.24) {
            col = mixCol(shade(rgb(0x4a3126), fold), shade(top, 0.58), 0.35);
            if (Math.abs(px) < 0.026 && Math.sin(y * 120) > 0.55) col = rgb(0xe0d2b6);
          }
        }
        // Collar rim trim at top of shirt
        if (y >= 1.425 && y <= 1.46 && Math.abs(sn) <= 0.7) {
          col = shade(isScholar ? trim : top, 0.74);
        }
        // Farmer / Worker suspenders
        if ((isFarmer || t.role === 'worker') && y > 1.02 && y < 1.42 && Math.abs(px) > 0.068 && Math.abs(px) < 0.098 && Math.abs(sn) > 0.25) {
          col = shade(leather, 1.08);
        }
        // Blacksmith soot smudges near chest/waist
        if (isBlacksmith && y > 1.0 && y < 1.38) {
          const soot = 0.25 * bump(px, y, 0.04, 1.18, 0.09, 0.12);
          col = shade(col, 1 - soot);
        }
        // Scholar ornate sash trim
        if (isScholar && Math.abs(px) < 0.038 && sn > 0.6 && y > 1.02 && y < 1.42) {
          col = trim;
        }
      }

      // Rich leather belt with brass buckle & AO under belt
      if (t.outfit !== 'kurta' || isGuard || isHunter || isMerchant || isBlacksmith || isScholar) {
        if (Math.abs(y - waist) < 0.022) {
          col = isGuard ? shade(steelDk, 0.85) : leather;
          if (sn > 0.82 && Math.abs(px) < 0.032) {
            col = Math.abs(px) < 0.02 && Math.abs(y - waist) < 0.01 ? shade(brass, 0.6) : brass;
          } else if (Math.abs(y - waist) > 0.016) {
            col = shade(col, 0.7);
          }
        } else if (y > waist - 0.036 && y < waist + 0.036) {
          col = shade(col, 0.8); // contact AO around belt
        }
      }

      // Hunter diagonal leather strap on chest
      if (isHunter && y > 1.03 && y < 1.43) {
        const diag = px - (y - 1.24) * 0.68;
        if (Math.abs(diag) < 0.021) col = shade(leather, 1.05);
      }

      ids.push(g.vert([px, y, pz], col, wt));
    }
    grid.push(ids);
  }
  g.stitch(grid, false);
  const bot = torsoRadiusAt(t, 0.855), topR = torsoRadiusAt(t, t.female ? 1.494 : 1.5);
  g.cap(grid[0], [0, 0.855, bot.zc], shade(low, 0.7), torsoWeights(0.855), false);
  g.cap(grid[rows], [0, t.female ? 1.494 : 1.5, topR.zc], shade(skin, 0.9), torsoWeights(1.5), true);

  // Tunic / Kurta / Scholar Robe / Guard Tabard skirt following the thighs
  const skirtMode =
    t.role === 'scholar' ? 'robe'
      : t.outfit === 'kurta' || t.outfit === 'tunic' ? 'tunic'
        : isGuard ? 'tabard'
          : (t.female && (t.role === 'villager' || t.role === 'farmer')) ? 'skirt'
            : (isMerchant || isHunter || t.outfit === 'jacket') ? 'coat'
              : null;

  if (skirtMode) {
    const skirtBottom = skirtMode === 'robe' ? 0.24 : skirtMode === 'skirt' ? 0.44 : skirtMode === 'tabard' ? 0.62 : skirtMode === 'coat' ? 0.68 : 0.6;
    const skirtTop = skirtMode === 'coat' ? 1.01 : 1.03;
    const skirtRows = skirtMode === 'robe' ? 12 : 9;
    const sGrid = [];
    const baseHex = skirtMode === 'tabard' ? t.cloakColor : skirtMode === 'skirt' ? t.bottom : t.top;
    const skirtCol = rgb(baseHex);
    const flare = skirtMode === 'skirt' ? 0.275 : skirtMode === 'robe' ? 0.235 : 0.21;
    const flareZ = skirtMode === 'skirt' ? 0.205 : skirtMode === 'robe' ? 0.175 : 0.155;

    for (let i = 0; i <= skirtRows; i++) {
      const k = i / skirtRows;
      const y = lerp(skirtTop, skirtBottom, k);
      const ids = [];
      for (let j = 0; j < seg; j++) {
        const a = (j / seg) * TAU, cs = Math.cos(a), sn = Math.sin(a);
        // Tabard has side slits (only front & back flaps), coat has front opening
        const pleat = 1 + 0.065 * Math.sin(a * 10 + (skirtMode === 'robe' ? 0.4 : 0)) * smooth(k * 1.4);
        const leg = smooth(k * 1.3) * 0.92;
        const side = cs >= 0 ? B.thighL : B.thighR;
        const share = skirtMode === 'robe'
          ? smooth((k - 0.12) / 0.8) * 0.72 * smooth(Math.abs(cs) * 1.35 + 0.15)
          : leg * smooth(Math.abs(cs) * 1.6 + 0.2);

        const rx = lerp(0.145, flare, smooth(k * 1.9)) * bw * pleat;
        const rz = lerp(0.104, flareZ, smooth(k * 1.9)) * bd * pleat;
        let x = cs * rx;
        let z = sn * rz - 0.005 + belly * (1 - k) * 0.7;

        // Open front gap slightly for long coats so trousers peek through cleanly
        if (skirtMode === 'coat' && sn > 0.65 && Math.abs(cs) < 0.35 && k > 0.15) {
          z -= 0.025 * smooth((k - 0.15) / 0.4);
        }
        // Color with ornate hem band & subtle bottom AO
        let col = shade(skirtCol, lerp(0.98, 0.72, k * 0.9) * (0.94 + 0.06 * Math.sin(a * 10)));
        if (i >= skirtRows - 1 && (isScholar || isGuard || isMerchant || skirtMode === 'skirt' || skirtMode === 'tunic')) {
          col = mixCol(col, trim, skirtMode === 'skirt' ? 0.6 : 0.88);
        }
        if (skirtMode === 'tabard' && Math.abs(sn) > 0.45 && Math.abs(cs) > 0.55) {
          col = trim;
        }
        const wt = skirtMode === 'robe' && k > 0.55
          ? [cs >= 0 ? B.shinL : B.shinR, smooth((k - 0.55) / 0.4) * 0.45, side, 1 - smooth((k - 0.55) / 0.4) * 0.45]
          : [B.hips, 1 - share, side, share];
        ids.push(g.vert([x, y, z], col, wt));
      }
      sGrid.push(ids);
    }
    g.stitch(sGrid, true);
  }

  // Belt buckle raised block for crisp silhouette
  addBox(g, [0, waist, (torsoRadiusAt(t, waist).rz + 0.008)], 0.028, 0.022, 0.009, brass, [B.hips, 0.9, B.spine, 0.1]);

  // Layered Apron (blacksmith leather bib, farmer linen bib, merchant/villager/worker waist apron)
  if (t.apron) buildApron(g, t, seg);

  // Flowing Cloak / Ranger Mantle / Guard Shoulder Cape
  if (t.cloak) buildCloak(g, t, seg);

  // Guard steel pauldrons (shoulder guards)
  if (isGuard) buildPauldrons(g, t);

  // Draped Neck Scarf / Kerchief / Fur collar
  if (t.scarf) buildScarf(g, t, seg);
}

function buildApron(g, t, seg) {
  const [bw, bd] = BUILD[t.build];
  const fullBib = t.role === 'blacksmith' || t.role === 'worker' || t.role === 'farmer';
  const apCol = rgb(t.apronColor);
  const strapCol = t.role === 'blacksmith' ? rgb(0x2c1c12) : shade(apCol, 0.72);
  const brass = rgb(0xd4aa49);
  const yBot = t.role === 'blacksmith' ? 0.54 : t.role === 'merchant' ? 0.68 : 0.62;
  const yTop = fullBib ? 1.32 : 1.015;
  const rows = fullBib ? 10 : 6;
  const cols = Math.max(8, Math.floor(seg * 0.35));
  const halfAng = t.role === 'blacksmith' ? 0.92 : t.role === 'merchant' ? 0.68 : 0.78;
  const grid = [];

  for (let i = 0; i <= rows; i++) {
    const k = i / rows;
    const y = lerp(yTop, yBot, k);
    const { rx, rz, zc } = torsoRadiusAt(t, clamp(y, 0.9, 1.4));
    const widthScale = y > 1.04 ? lerp(0.76, 1.02, smooth((1.32 - y) / 0.28)) : 1.0;
    const flare = y < 0.96 ? lerp(1, 1.24, smooth((0.96 - y) / 0.38)) : 1;
    const ids = [];

    for (let j = 0; j <= cols; j++) {
      const u = j / cols;
      const a = PI * 0.5 + (u - 0.5) * 2 * halfAng * widthScale;
      const cs = Math.cos(a), sn = Math.sin(a);
      const px = cs * (rx + 0.012) * flare * (y < 0.92 ? bw * 0.95 : 1);
      const pz = zc + sn * (rz + 0.016) * (y < 0.92 ? bd * 0.98 : 1);
      let col = shade(apCol, lerp(1.03, 0.74, k * 0.85));
      // Edge stitching & blacksmith forge soot / pocket
      if (j === 0 || j === cols || i === rows || (fullBib && i === 0)) {
        col = shade(apCol, 0.62);
      }
      if (t.role === 'blacksmith' && i === rows - 2 && Math.abs(u - 0.5) < 0.22) {
        col = shade(apCol, 0.55); // bottom char smudge
      }
      if (t.role === 'merchant' && i >= rows - 1) {
        col = mixCol(col, rgb(t.trimColor), 0.75);
      }
      let wt;
      if (y > 1.04) wt = torsoWeights(y);
      else {
        const legShare = smooth((1.0 - y) / 0.32) * 0.72;
        wt = [B.hips, 1 - legShare, px >= 0 ? B.thighL : B.thighR, legShare];
      }
      ids.push(g.vert([px, y, pz], col, wt));
    }
    grid.push(ids);
  }
  g.stitch(grid, true, false);

  // Front apron pocket + brass rivets for blacksmith / worker
  if (t.role === 'blacksmith' || t.role === 'worker') {
    const rPocket = torsoRadiusAt(t, 1.09);
    addBox(g, [0, 1.09, rPocket.zc + rPocket.rz + 0.022], 0.068, 0.05, 0.01, shade(apCol, 0.82), torsoWeights(1.09));
    // Bib shoulder straps going over chest & shoulders
    for (const s of [1, -1]) {
      const pts = [
        [s * 0.075, 1.31, rPocket.zc + 0.11],
        [s * 0.088, 1.43, 0.04],
        [s * 0.092, 1.455, -0.02],
        [s * 0.072, 1.36, -0.105],
        [s * 0.055, 1.06, -0.105],
      ];
      addTube(g, pts, 0.013, 6, strapCol, (i, p) => torsoWeights(clamp(p[1], 1.0, 1.46)), true, 0.45);
      addBox(g, [s * 0.075, 1.31, rPocket.zc + 0.122], 0.012, 0.012, 0.008, brass, [B.chest, 1]);
    }
  }
}

function buildCloak(g, t, seg) {
  const [bw, bd] = BUILD[t.build];
  const colBase = rgb(t.cloakColor);
  const colTrim = rgb(t.trimColor);
  const isLong = t.role === 'scholar' || t.role === 'hunter';
  const yTop = 1.455;
  const yBot = t.role === 'scholar' ? 0.34 : t.role === 'hunter' ? 0.56 : 0.72;
  const rows = isLong ? 12 : 8;
  const cols = Math.max(10, Math.floor(seg * 0.5));
  const spread = t.role === 'guard' ? 0.95 : t.role === 'scholar' ? 1.18 : 1.08;
  const grid = [];

  for (let i = 0; i <= rows; i++) {
    const k = i / rows;
    const y = lerp(yTop, yBot, k);
    const wave = Math.sin(k * PI) * 0.035;
    const ids = [];
    for (let j = 0; j <= cols; j++) {
      const u = j / cols;
      // Wrap around the back (-Z is PI * 1.5)
      const a = PI * 1.5 + (u - 0.5) * 2 * spread * lerp(0.88, 1.16, smooth(k * 1.3));
      const cs = Math.cos(a), sn = Math.sin(a);
      const pleat = 1 + 0.095 * Math.sin((u - 0.5) * PI * 7) * smooth(k * 1.5);
      const rx = lerp(0.185, isLong ? 0.28 : 0.25, smooth(k * 1.4)) * bw * pleat;
      const rz = lerp(0.118, isLong ? 0.215 : 0.17, smooth(k * 1.5)) * bd + wave;
      const x = cs * rx;
      const z = sn * rz - 0.015 - k * (isLong ? 0.07 : 0.055);

      let col = shade(colBase, lerp(1.04, 0.7, k * 0.85) * (0.9 + 0.1 * Math.cos((u - 0.5) * PI * 7)));
      // Ornate border trim at bottom and edges
      if (i === rows || (t.role === 'scholar' && i === rows - 1) || j === 0 || j === cols) {
        if (t.role === 'guard' || t.role === 'scholar' || t.role === 'merchant') {
          col = mixCol(col, colTrim, i >= rows - 1 ? 0.88 : 0.55);
        } else {
          col = shade(colBase, 0.62);
        }
      }
      // Subtle asymmetric tattered edge on hunter cloak
      const yAdj = t.role === 'hunter' && i === rows ? y + 0.035 * Math.sin(u * PI * 5) : y;
      let wt;
      if (y > 1.24) wt = [B.chest, 0.9, B.spine, 0.1];
      else if (y > 0.96) wt = blend(y, 1.1, B.hips, B.spine, 0.1);
      else {
        const legShare = smooth((0.96 - y) / 0.55) * 0.45;
        wt = [B.hips, 1 - legShare, x >= 0 ? B.thighL : B.thighR, legShare];
      }
      ids.push(g.vert([x, yAdj, z], col, wt));
    }
    grid.push(ids);
  }
  g.stitch(grid, true, false);

  // Mantle shoulder drape & decorative brass chest clasp
  const rTop = torsoRadiusAt(t, 1.41);
  const mantle = [];
  const mCols = 14;
  for (let i = 0; i <= 3; i++) {
    const k = i / 3;
    const y = lerp(1.455, 1.365, k);
    const ids = [];
    for (let j = 0; j < mCols; j++) {
      const a = (j / mCols) * TAU;
      const rx = lerp(0.11, rTop.rx + 0.048, k);
      const rz = lerp(0.082, rTop.rz + 0.04, k);
      const col = i === 3 ? mixCol(colBase, colTrim, 0.65) : shade(colBase, lerp(1.06, 0.9, k));
      ids.push(g.vert([Math.cos(a) * rx, y, Math.sin(a) * rz - 0.008], col, [B.chest, 1]));
    }
    mantle.push(ids);
  }
  g.stitch(mantle, false, true);

  // Clasp brooch at front chest
  const brass = rgb(0xd9b355);
  g.ball([0, 1.405, rTop.rz + 0.025], 0.022, 0.018, 0.012, brass, [B.chest, 1], 10);
}

function buildPauldrons(g, t) {
  const [bw] = BUILD[t.build];
  const steel = rgb(0x9eaab7), rim = rgb(t.trimColor);
  for (const s of [1, -1]) {
    const up = s > 0 ? B.upperArmL : B.upperArmR;
    const xBase = s * 0.195 * bw;
    // Layered dome shoulder plates
    for (let plate = 0; plate < 2; plate++) {
      const dy = plate * -0.055;
      const rx = 0.068 - plate * 0.008;
      const ry = 0.046;
      const rz = 0.072 - plate * 0.008;
      const col = plate === 0 ? shade(steel, 1.08) : shade(steel, 0.88);
      const wt = plate === 0 ? [B.chest, 0.65, up, 0.35] : [up, 0.82, B.chest, 0.18];
      g.ball([xBase + s * plate * 0.012, 1.408 + dy, 0], rx, ry, rz, col, wt, 12);
    }
    // Gold/brass crest ridge along top of pauldron
    addBox(g, [xBase, 1.448, 0], 0.014, 0.01, 0.052, rim, [B.chest, 0.7, up, 0.3], 0, 0, s * 0.25);
  }
}

function buildScarf(g, t, seg) {
  const col = rgb(t.scarfColor);
  const dark = shade(col, 0.72);
  const stripe = mixCol(col, rgb(0xf0e4c8), 0.38);
  const rings = [];
  const rScarf = Math.max(10, Math.floor(seg * 0.65));
  for (let i = 0; i <= 4; i++) {
    const u = i / 4;
    const y = lerp(1.425, 1.495, u);
    const bulge = Math.sin(u * PI) * 0.016;
    const c = i === 2 ? stripe : u < 0.25 || u > 0.75 ? dark : col;
    rings.push({
      c: [0, y, 0.008],
      rx: lerp(0.112, 0.082, u) + bulge,
      rz: lerp(0.095, 0.072, u) + bulge,
      col: c,
      w: blend(y, 1.465, B.chest, B.neck, 0.03),
      square: 0.92,
    });
  }
  g.loft(rings, rScarf);

  // Draped hanging scarf tail down the front chest
  const side = (t.seed % 2 === 0 ? 1 : -1) * 0.055;
  const tailPts = [
    [side, 1.435, 0.092],
    [side * 1.15, 1.34, 0.125],
    [side * 1.05, 1.24, 0.128],
    [side * 0.92, 1.15, 0.118],
  ];
  addTube(g, tailPts, [0.028, 0.03, 0.028, 0.022], 8,
    (i) => (i === 2 ? stripe : i === 3 ? dark : col),
    (i, p) => torsoWeights(p[1]), true, 0.38);
}

// ---------------------------------------------------------------- arms, hands, legs, boots
function buildArm(g, t, side, seg) {
  const L = side > 0, [bw, , limb] = BUILD[t.build];
  const up = L ? B.upperArmL : B.upperArmR, fore = L ? B.forearmL : B.forearmR, hand = L ? B.handL : B.handR;
  const k = limb * (t.female ? 0.84 : 1);
  const rad = [[0.855, 0.025], [0.9, 0.028], [1.0, 0.039], [1.07, 0.042], [1.12, 0.037], [1.18, 0.044], [1.27, 0.049], [1.33, 0.053], [1.385, 0.047], [1.425, 0.022]];
  const sleeveEnd = (t.outfit === 'tshirt' || t.role === 'blacksmith') ? 1.20
    : t.role === 'farmer' ? 1.09
      : t.outfit === 'kurta' ? 0.93 : 0.89;
  const hasBracer = t.role === 'guard' || t.role === 'hunter' || t.role === 'blacksmith' || t.role === 'worker';
  const bracerCol = t.role === 'guard' ? rgb(0x8d99a6) : rgb(0x4a2f1e);
  const trimCol = rgb(t.trimColor);
  const skin = rgb(t.skin), top = rgb(t.top), rings = [];
  const xAt = (y) => side * (table([[0.855, 0.232], [1.12, 0.214], [1.33, 0.194], [1.425, 0.158]], y)[1] * (0.35 + 0.65 * (t.female ? bw * 0.91 : bw)));

  for (let i = 0; i <= 28; i++) {
    const y = lerp(0.855, 1.425, i / 28);
    const cloth = y > sleeveEnd;
    const bracer = hasBracer && y >= 0.89 && y <= 1.06;
    const cuff = cloth && y < sleeveEnd + 0.028;
    const r = table(rad, y)[1] * k * (cloth ? 1.12 : bracer ? 1.14 : 1);
    let col = skin;
    if (cloth) {
      col = cuff ? (t.role === 'farmer' || t.role === 'blacksmith' ? shade(rgb(0xe8dec8), 0.92) : mixCol(shade(top, 0.76), trimCol, t.role === 'scholar' || t.role === 'merchant' ? 0.7 : 0.2)) : top;
    } else if (bracer) {
      col = y < 0.915 || y > 1.035 ? shade(bracerCol, 0.72) : bracerCol;
      if (t.role === 'guard' && y > 0.96 && y < 0.985) col = trimCol;
    }
    let w;
    if (y < 0.99) w = blend(y, 0.875, hand, fore, 0.03);
    else if (y < 1.27) w = blend(y, 1.12, fore, up);
    else w = blend(y, 1.39, up, B.chest, 0.06);
    rings.push({ c: [xAt(y), y, 0], rx: r, rz: r * 1.04, col, w });
  }
  g.loft(rings, seg);
  buildHand(g, t, side, xAt(0.855), hand);
}

function buildHand(g, t, side, x, bone) {
  const gloved = t.role === 'guard' || t.role === 'blacksmith' || t.role === 'hunter';
  const col = gloved ? rgb(t.role === 'guard' ? 0x5c636b : 0x3b2619) : rgb(t.skin);
  const w = [bone, 1], k = t.female ? 0.88 : 1;
  const palm = [[0.865, 0.017, 0.025], [0.83, 0.019, 0.04], [0.79, 0.017, 0.042], [0.772, 0.012, 0.038]];
  g.loft(palm.map(([y, rx, rz]) => ({ c: [x, y, 0], rx: rx * k, rz: rz * k, col, w, square: 0.8 })), 10);
  const len = [0.068, 0.078, 0.072, 0.056];
  for (let f = 0; f < 4; f++) {
    const z = (0.029 - f * 0.0195) * k, n = len[f] * k, rings = [];
    for (let i = 0; i <= 3; i++) {
      const u = i / 3;
      rings.push({ c: [x - side * u * u * 0.018, 0.782 - u * n, z], rx: lerp(0.0098, 0.0072, u) * k, rz: lerp(0.0098, 0.0072, u) * k, col, w });
    }
    g.loft(rings, 6);
  }
  const thumb = [];
  for (let i = 0; i <= 3; i++) {
    const u = i / 3;
    thumb.push({ c: [x - side * u * 0.012, 0.835 - u * 0.058, (0.028 + Math.sin(u * PI * 0.6) * 0.026) * k], rx: lerp(0.015, 0.008, u) * k, rz: lerp(0.015, 0.008, u) * k, col, w });
  }
  g.loft(thumb, 6);
}

function buildLeg(g, t, side, seg) {
  const L = side > 0, [bw, , limb] = BUILD[t.build];
  const thigh = L ? B.thighL : B.thighR, shin = L ? B.shinL : B.shinR, foot = L ? B.footL : B.footR;
  const rad = [[0.085, 0.038], [0.16, 0.039], [0.3, 0.052], [0.39, 0.057], [0.51, 0.05], [0.58, 0.057], [0.72, 0.072], [0.86, 0.079], [0.93, 0.069], [0.975, 0.04]];
  const k = (limb * 0.5 + 0.5) * (t.female ? 0.96 : 1);
  const low = rgb(t.bottom), shoe = rgb(t.shoe), trim = rgb(t.trimColor);
  const bootTop = t.boots ? (t.role === 'guard' || t.role === 'hunter' ? 0.42 : 0.34) : 0.14;
  const bootCol = t.role === 'guard' ? rgb(0x3a3e47) : shade(shoe, 1.04);
  const rings = [];
  const x = side * 0.092 * (0.4 + 0.6 * bw);

  for (let i = 0; i <= 32; i++) {
    const y = lerp(0.085, 0.975, i / 32);
    const inBoot = y <= bootTop;
    const cuff = t.boots && y >= bootTop - 0.045 && y <= bootTop;
    let r = table(rad, y)[1] * k * (inBoot ? 1.16 : 1.07);
    if (cuff) r *= 1.11;
    if (y < 0.3 && !t.boots) r = Math.max(r, 0.05 * k);
    let col = low;
    if (inBoot) {
      col = cuff ? shade(bootCol, 0.78) : bootCol;
      if (t.role === 'guard' && y > 0.25 && y < 0.30) col = mixCol(col, rgb(0x9ca7b4), 0.75); // shin greave band
      if (t.boots && y > bootTop - 0.024 && y < bootTop - 0.01 && (t.role === 'guard' || t.role === 'merchant')) {
        col = trim;
      }
    }
    let w;
    if (y < 0.28) w = blend(y, 0.1, foot, shin, 0.03);
    else if (y < 0.72) w = blend(y, 0.51, shin, thigh);
    else w = blend(y, 0.93, thigh, B.hips, 0.07);
    rings.push({ c: [x, y, y > 0.9 ? -0.006 : 0], rx: r, rz: r * 1.05, col, w });
  }
  g.loft(rings, seg);

  // Boot / Shoe with sturdy flat sole & raised heel cap
  const sw = [foot, 1], f = t.female ? 0.91 : 1;
  const prof = [[-0.076, 0.03, 0.038], [-0.05, 0.048, 0.056], [0, 0.052, 0.059], [0.06, 0.054, 0.044], [0.125, 0.051, 0.034], [0.172, 0.04, 0.026], [0.192, 0.02, 0.015]];
  g.loft(prof.map(([z, rx, ry]) => ({ c: [x, ry * f + 0.002, z * f], rx: rx * f, rz: ry * f, col: bootCol, w: sw, square: 0.72 })), 12, 'z');
  // Dark sole layer
  addBox(g, [x, 0.009 * f, 0.052 * f], 0.046 * f, 0.009 * f, 0.125 * f, shade(bootCol, 0.45), sw);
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
  if (t.beard && z > 0.005) {
    if (t.beardStyle === 'mustache') {
      const m = bump(x, y, 0, 1.588, 0.028, 0.009);
      mix(rgb(t.hair), m * 0.9);
    } else if (t.beardStyle === 'goatee') {
      const gMask = smooth((1.575 - y) / 0.016) * (1 - smooth((Math.abs(x) - 0.024) / 0.014));
      const mMask = bump(x, y, 0, 1.588, 0.024, 0.007);
      mix(rgb(t.hair), Math.max(gMask, mMask) * 0.88);
    } else {
      const cover = y < 1.598 ? smooth((1.598 - y) / 0.02) * (1 - bump(x, y, 0, 1.573, 0.026, 0.01)) : 0;
      mix(rgb(t.hair), cover * 0.86);
    }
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
  })), 14);
  // skull and face as one surface
  const rows = hi ? 64 : 34, seg = hi ? 64 : 30, grid = [];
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
    g.ball([ex, 1.644, ez], 0.0125, 0.0068, 0.006, [0.9, 0.88, 0.85], hw, 12);
    g.ball([ex, 1.644, ez + 0.0046], 0.0056, 0.0058, 0.0026, rgb(t.iris), hw, 10);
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
    g.ball([x, 1.63, -0.004], 0.009, 0.027, 0.016, rgb(t.skin, 0.94), hw, 10);
  }

  // Sculpted volume for full beards so blacksmiths/elders have bold silhouettes
  if (t.beard && t.beardStyle === 'full' && !t.female) {
    const hairCol = rgb(t.hair);
    g.ball([0, 1.54, 0.056], 0.052, 0.044, 0.034, shade(hairCol, 0.92), hw, 12);
    g.ball([0, 1.505, 0.052], 0.036, 0.028, 0.022, shade(hairCol, 0.8), hw, 10);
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
  const hw = [B.head, 1];
  const covered = t.role === 'guard' || t.role === 'scholar' || t.role === 'hunter';
  if (t.hairStyle === 'bald' && !covered) return;
  const col = rgb(t.hair);
  const ribbonCol = rgb(t.scarfColor);

  // Under-cap hair layer (skip high crown bump if wearing helmet/hood)
  if (t.hairStyle !== 'bald') {
    const grid = [], rows = covered ? 8 : 14;
    const growScale = covered ? 0.003 : 0.012;
    for (let i = 0; i <= rows; i++) {
      const u = i / rows, ids = [];
      for (let j = 0; j < seg; j++) {
        const a = (j / seg) * TAU, sn = Math.sin(a);
        const line = sn > 0 ? lerp(1.645, t.female ? 1.698 : 1.706, smooth(sn * 1.5)) : lerp(1.645, 1.568, smooth(-sn * 1.4));
        const y = lerp(line, 1.753, u);
        const strand = 1 + 0.16 * Math.sin(a * 23 + u * 4) * Math.sin(a * 7 + 1.3);
        const p = headPoint(t, y, a, 0.0025 + growScale * smooth(u * 2.5) * strand);
        if (i === rows && !covered) p[1] += 0.012;
        ids.push(g.vert(p, shade(col, strand), hw));
      }
      grid.push(ids);
    }
    g.stitch(grid, false);
    g.cap(grid[rows], [0, covered ? 1.756 : 1.767, -0.008], col, hw, true);
  }

  // Flowing back hair styles (only show full tops when not hidden inside helmet/hood)
  if (t.hairStyle === 'long' && t.role !== 'guard') {
    const curtain = [];
    const n = 18;
    for (let i = 0; i <= 10; i++) {
      const u = i / 10, y = lerp(1.68, t.female ? 1.37 : 1.47, u), ids = [];
      for (let j = 0; j <= n; j++) {
        const a = lerp(PI * 0.97, PI * 2.03, j / n);
        const strand = 1 + 0.14 * Math.sin(j * 2.9 + u * 3) * Math.sin(j * 0.8);
        const rx = (lerp(0.092, 0.112, u) - 0.02 * smooth((u - 0.8) / 0.2)) * strand;
        const rz = lerp(0.108, 0.128, smooth(u)) * strand;
        const ww = blend(y, 1.49, B.chest, B.head, 0.07);
        ids.push(g.vert([Math.cos(a) * rx, y, Math.sin(a) * rz - 0.005], shade(col, strand), ww));
      }
      curtain.push(ids);
    }
    g.stitch(curtain, false, false);
  } else if (t.hairStyle === 'bun' && !covered) {
    g.ball([0, 1.66, -0.122], 0.052, 0.05, 0.044, col, hw, 12);
    // Decorative cloth hair tie around bun
    g.ball([0, 1.66, -0.098], 0.036, 0.035, 0.012, ribbonCol, hw, 10);
  } else if (t.hairStyle === 'ponytail' && t.role !== 'guard') {
    const pts = [[0, 1.67, -0.098], [0, 1.64, -0.145], [0, 1.54, -0.165], [0, 1.43, -0.155], [0, 1.37, -0.138]];
    addTube(g, pts, [0.024, 0.036, 0.032, 0.022, 0.009], 8,
      (i) => (i === 0 ? ribbonCol : shade(col, lerp(1.06, 0.78, i / 4))),
      (i, p) => blend(p[1], 1.50, B.chest, B.head, 0.06));
  } else if (t.hairStyle === 'braid' && t.role !== 'guard') {
    const side = t.female ? 0.055 : 0;
    const pts = [[side * 0.2, 1.63, -0.1], [side * 0.7, 1.56, -0.125], [side, 1.47, -0.115], [side * 0.9, 1.37, -0.095], [side * 0.85, 1.29, -0.085]];
    addTube(g, pts, [0.022, 0.026, 0.022, 0.018, 0.009], 7,
      (i) => (i === 4 ? ribbonCol : shade(col, i % 2 === 0 ? 1.04 : 0.82)),
      (i, p) => blend(p[1], 1.50, B.chest, B.head, 0.06));
  } else if (t.hairStyle === 'curly' && !covered) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const cx = Math.cos(a) * 0.064, cz = Math.sin(a) * 0.072 - 0.008;
      if (Math.sin(a) > 0.72) continue; // keep eyes clear
      g.ball([cx, 1.715 + (i % 2) * 0.015, cz], 0.044, 0.042, 0.044, shade(col, 0.92 + (i % 3) * 0.06), hw, 8);
    }
  }
}

// ---------------------------------------------------------------- hats, helmets, hoods & headwear
function buildHeadwear(g, t, hi) {
  const hw = [B.head, 1];
  const seg = hi ? 24 : 16;

  if (t.role === 'guard') {
    // Crested Town Guard Steel Helmet + Flowing Plume
    const steel = rgb(0xa5b0bc), rim = rgb(t.trimColor), plume = rgb(t.plumeColor);
    const rings = [];
    for (let i = 0; i <= 7; i++) {
      const u = i / 7;
      const a = lerp(0.02, PI * 0.5, u);
      const y = 1.66 + Math.sin(a) * 0.125;
      const flare = i === 0 ? 1.15 : 1.0;
      const rx = (0.095 * Math.cos(a) + 0.006) * flare * t.face.width;
      const rz = (0.114 * Math.cos(a) + 0.006) * flare;
      const col = i === 0 ? shade(steel, 0.72) : i === 1 ? rim : shade(steel, lerp(0.95, 1.18, u));
      rings.push({ c: [0, y, -0.005], rx: Math.max(0.006, rx), rz: Math.max(0.006, rz), col, w: hw });
    }
    g.loft(rings, seg);
    // Steel nose guard / brow peak
    addBox(g, [0, 1.665, 0.105], 0.046, 0.008, 0.022, rim, hw, 0.18, 0, 0);
    // Side cheek flaps
    for (const s of [1, -1]) {
      addBox(g, [s * 0.088 * t.face.width, 1.622, 0.015], 0.009, 0.042, 0.036, shade(steel, 0.88), hw, 0, 0, -s * 0.08);
    }
    // Raised crest ridge
    addBox(g, [0, 1.792, -0.008], 0.012, 0.022, 0.082, rim, hw);
    // Sweeping vibrant plume arcing over crown & back
    const pPts = [
      [0, 1.795, 0.055],
      [0, 1.848, 0.01],
      [0, 1.855, -0.06],
      [0, 1.81, -0.125],
      [0, 1.72, -0.158],
      [0, 1.625, -0.165],
    ];
    addTube(g, pPts, [0.018, 0.032, 0.036, 0.032, 0.024, 0.011], 8,
      (i) => shade(plume, lerp(1.12, 0.78, i / 5)), hw, true, 0.6);
  } else if (t.role === 'farmer') {
    // Wide woven straw hat with dark ribbon band
    const straw = rgb(0xd9be6e), strawDark = rgb(0xb39448), band = rgb(t.scarfColor);
    const brim = [
      { c: [0, 1.69, -0.006], rx: 0.255, rz: 0.265, col: strawDark, w: hw },
      { c: [0, 1.702, -0.006], rx: 0.242, rz: 0.252, col: straw, w: hw },
      { c: [0, 1.708, -0.006], rx: 0.112, rz: 0.125, col: strawDark, w: hw },
      { c: [0, 1.722, -0.006], rx: 0.104, rz: 0.118, col: band, w: hw },
      { c: [0, 1.745, -0.006], rx: 0.101, rz: 0.114, col: band, w: hw },
      { c: [0, 1.788, -0.006], rx: 0.088, rz: 0.102, col: straw, w: hw },
      { c: [0, 1.808, -0.006], rx: 0.064, rz: 0.075, col: shade(straw, 1.06), w: hw },
      { c: [0, 1.802, -0.006], rx: 0.022, rz: 0.028, col: strawDark, w: hw },
    ];
    g.loft(brim, seg);
  } else if (t.role === 'scholar' || t.role === 'hunter') {
    // Draped medieval hood (flowing slightly back behind skull)
    const hoodCol = rgb(t.cloakColor);
    const trim = rgb(t.trimColor);
    const rings = [
      { c: [0, 1.56, -0.02], rx: 0.115, rz: 0.128, col: shade(hoodCol, 0.8), w: blend(1.56, 1.52, B.chest, B.head, 0.04) },
      { c: [0, 1.625, -0.024], rx: 0.108, rz: 0.132, col: hoodCol, w: hw },
      { c: [0, 1.685, -0.022], rx: 0.102, rz: 0.132, col: hoodCol, w: hw },
      { c: [0, 1.742, -0.018], rx: 0.09, rz: 0.122, col: shade(hoodCol, 1.08), w: hw },
      { c: [0, 1.775, -0.032], rx: 0.06, rz: 0.095, col: shade(hoodCol, 1.06), w: hw },
      { c: [0, 1.762, -0.105], rx: 0.032, rz: 0.048, col: shade(hoodCol, 0.92), w: hw },
      { c: [0, 1.71, -0.165], rx: 0.014, rz: 0.018, col: shade(hoodCol, 0.72), w: hw },
    ];
    g.loft(rings, seg);
    // Decorative brow trim arc on scholar hood
    if (t.role === 'scholar') {
      const arc = [];
      for (let i = 0; i <= 8; i++) {
        const a = lerp(PI * 0.2, PI * 0.8, i / 8);
        arc.push([Math.cos(a) * 0.092, 1.685 + Math.sin(a) * 0.056, Math.sin(a) * 0.088 + 0.022]);
      }
      addTube(g, arc, 0.008, 6, trim, hw);
    }
  } else if (t.role === 'merchant') {
    const hatCol = rgb(t.cloakColor), trim = rgb(t.trimColor);
    if (t.hatVariant === 0) {
      // Feathered merchant beret/cap
      g.loft([
        { c: [0, 1.69, -0.004], rx: 0.092, rz: 0.108, col: trim, w: hw },
        { c: [0, 1.715, -0.006], rx: 0.126, rz: 0.138, col: hatCol, w: hw },
        { c: [0.018, 1.755, -0.012], rx: 0.138, rz: 0.145, col: shade(hatCol, 1.1), w: hw },
        { c: [0.028, 1.778, -0.018], rx: 0.072, rz: 0.078, col: shade(hatCol, 0.9), w: hw },
      ], seg);
      // Jaunty feather tucked into band
      const fPts = [[0.095, 1.718, 0.02], [0.132, 1.785, -0.01], [0.145, 1.848, -0.065], [0.132, 1.875, -0.105]];
      addTube(g, fPts, [0.006, 0.018, 0.015, 0.004], 6, rgb(t.plumeColor), hw, true, 0.35);
    } else if (t.hatVariant === 1) {
      // Rolled spice-merchant turban
      const wrap = rgb(t.scarfColor);
      g.loft([
        { c: [0, 1.682, -0.004], rx: 0.098, rz: 0.114, col: shade(wrap, 0.85), w: hw },
        { c: [0, 1.72, -0.008], rx: 0.126, rz: 0.138, col: wrap, w: hw },
        { c: [0, 1.762, -0.01], rx: 0.116, rz: 0.126, col: shade(wrap, 1.08), w: hw },
        { c: [0, 1.792, -0.008], rx: 0.062, rz: 0.072, col: shade(wrap, 0.92), w: hw },
      ], seg);
      g.ball([0, 1.73, 0.126], 0.016, 0.022, 0.011, trim, hw, 8);
    } else {
      // Smart brimmed traveler hat
      g.loft([
        { c: [0, 1.695, -0.004], rx: 0.185, rz: 0.195, col: shade(hatCol, 0.78), w: hw },
        { c: [0, 1.706, -0.004], rx: 0.104, rz: 0.118, col: trim, w: hw },
        { c: [0, 1.73, -0.004], rx: 0.098, rz: 0.112, col: trim, w: hw },
        { c: [0, 1.788, -0.006], rx: 0.082, rz: 0.094, col: hatCol, w: hw },
      ], seg);
    }
  } else if (t.role === 'blacksmith' || t.role === 'worker') {
    // Tied bandana / headband (blacksmith) or flat cap (worker)
    if (t.role === 'blacksmith') {
      const bandCol = rgb(t.scarfColor);
      g.loft([
        { c: [0, 1.678, -0.002], rx: 0.092 * t.face.width, rz: 0.108, col: shade(bandCol, 0.85), w: hw },
        { c: [0, 1.706, -0.002], rx: 0.093 * t.face.width, rz: 0.109, col: bandCol, w: hw },
      ], seg);
      // Tied knot tails fluttering behind head
      for (const s of [1, -1]) {
        const tail = [[0, 1.688, -0.108], [s * 0.026, 1.652, -0.135], [s * 0.042, 1.605, -0.14]];
        addTube(g, tail, [0.012, 0.014, 0.008], 6, shade(bandCol, 0.8), hw, true, 0.4);
      }
    } else {
      // Worker cloth flat cap
      const capCol = rgb(0x4a463d);
      g.loft([
        { c: [0, 1.688, -0.002], rx: 0.092, rz: 0.108, col: shade(capCol, 0.78), w: hw },
        { c: [0, 1.725, 0.005], rx: 0.104, rz: 0.12, col: capCol, w: hw },
        { c: [0, 1.758, 0.002], rx: 0.088, rz: 0.102, col: shade(capCol, 1.12), w: hw },
      ], seg);
      addBox(g, [0, 1.69, 0.108], 0.072, 0.009, 0.036, shade(capCol, 0.65), hw, 0.14);
    }
  } else if (t.female && t.seed % 2 === 0) {
    // Villager tied head kerchief
    const kCol = rgb(t.scarfColor);
    g.loft([
      { c: [0, 1.682, -0.008], rx: 0.092, rz: 0.11, col: shade(kCol, 0.85), w: hw },
      { c: [0, 1.73, -0.012], rx: 0.088, rz: 0.105, col: kCol, w: hw },
      { c: [0, 1.762, -0.016], rx: 0.056, rz: 0.068, col: shade(kCol, 1.08), w: hw },
    ], seg);
  }
}

// ---------------------------------------------------------------- role accessories
function buildAccessories(g, t) {
  const [bw, bd] = BUILD[t.build];
  const leather = rgb(0x4b2f1d), leatherLt = rgb(0x784c2e), brass = rgb(0xd9b04c);
  const wood = rgb(0x6c472b), iron = rgb(0x525a64), ironLt = rgb(0x8c97a3);

  if (t.role === 'guard') {
    // Heater Shield strapped to LEFT forearm (keeps RIGHT hand free for rides.js spear!)
    const sW = [B.forearmL, 0.85, B.handL, 0.15];
    const sx = 0.285 * (t.female ? bw * 0.91 : bw);
    const sy = 1.03, sz = 0.025;
    const faceCol = rgb(t.cloakColor);
    const rimCol = rgb(t.trimColor);
    // Curved heater profile built as stacked horizontal slats/box layers
    const layers = [
      { dy: 0.16, hw: 0.16, hh: 0.09 },
      { dy: -0.01, hw: 0.15, hh: 0.085 },
      { dy: -0.15, hw: 0.112, hh: 0.062 },
      { dy: -0.25, hw: 0.058, hh: 0.045 },
    ];
    for (const l of layers) {
      addBox(g, [sx, sy + l.dy, sz], 0.016, l.hh, l.hw, rimCol, sW);
      addBox(g, [sx + 0.012, sy + l.dy, sz], 0.01, l.hh * 0.82, l.hw * 0.82, faceCol, sW);
    }
    // Heraldic vertical band + central steel boss
    addBox(g, [sx + 0.021, sy - 0.01, sz], 0.008, 0.205, 0.024, rimCol, sW);
    g.ball([sx + 0.026, sy + 0.04, sz], 0.022, 0.048, 0.048, ironLt, sW, 10);
    // Belt pouch on right hip
    addBox(g, [-0.165 * bw, 0.94, 0.02], 0.028, 0.042, 0.044, leather, [B.hips, 1]);
  } else if (t.role === 'blacksmith') {
    // Forged Blacksmith Hammer held firmly in RIGHT hand (handR)
    const hW = [B.handR, 1];
    const hx = -0.232 * (t.female ? bw * 0.91 : bw);
    const hy = 0.78;
    // Wooden handle extending forward (+Z) and slightly down
    const handlePts = [[hx, hy + 0.06, -0.1], [hx, hy + 0.01, 0.06], [hx, hy - 0.03, 0.28], [hx, hy - 0.06, 0.43]];
    addTube(g, handlePts, [0.017, 0.019, 0.017, 0.02], 7, wood, hW);
    // Steel neck collar
    addBox(g, [hx, hy - 0.055, 0.39], 0.026, 0.026, 0.022, ironLt, hW, 0.14);
    // Heavy chamfered hammer head
    addBox(g, [hx, hy - 0.062, 0.415], 0.044, 0.092, 0.042, iron, hW, 0.14);
    addBox(g, [hx, hy + 0.03, 0.402], 0.038, 0.016, 0.036, ironLt, hW, 0.14);
    addBox(g, [hx, hy - 0.155, 0.428], 0.032, 0.018, 0.028, ironLt, hW, 0.14);
    // Forging tongs/pouch on hip belt
    addBox(g, [0.168 * bw, 0.92, -0.02], 0.026, 0.055, 0.042, leather, [B.hips, 1]);
  } else if (t.role === 'merchant') {
    // Cross-body leather satchel & strap
    const sPts = [
      [-0.12 * bw, 1.41, 0.02],
      [-0.04, 1.24, 0.122 * bd],
      [0.09 * bw, 1.06, 0.108 * bd],
      [0.18 * bw, 0.94, 0.01],
      [0.06, 1.18, -0.118 * bd],
      [-0.11 * bw, 1.41, -0.04],
    ];
    addTube(g, sPts, 0.016, 6, leather, (i, p) => torsoWeights(clamp(p[1], 0.95, 1.44)), true, 0.45);
    // Satchel box on left hip
    const hipW = [B.hips, 0.85, B.thighL, 0.15];
    const sx = 0.185 * bw;
    addBox(g, [sx, 0.89, 0.01], 0.052, 0.095, 0.105, leatherLt, hipW, 0, 0, 0.12);
    // Satchel flap + brass buckle
    addBox(g, [sx + 0.036, 0.935, 0.01], 0.024, 0.048, 0.108, leather, hipW, 0, 0, 0.12);
    addBox(g, [sx + 0.059, 0.905, 0.01], 0.008, 0.018, 0.02, brass, hipW, 0, 0, 0.12);
    // Plump coin pouch on right hip
    g.ball([-0.165 * bw, 0.935, 0.045], 0.034, 0.042, 0.036, rgb(0x8c5a2b), [B.hips, 1], 8);
  } else if (t.role === 'scholar') {
    // Diagonal scroll tube across back + clasped leather tome satchel at hip
    const tubePts = [[-0.14, 1.42, -0.138 * bd], [-0.04, 1.24, -0.15 * bd], [0.11, 1.0, -0.142 * bd]];
    addTube(g, tubePts, 0.032, 8, (i) => (i === 1 ? leather : brass), [B.chest, 0.7, B.spine, 0.3]);
    // Book satchel on hip
    const hipW = [B.hips, 0.85, B.thighL, 0.15];
    addBox(g, [0.178 * bw, 0.88, 0.01], 0.042, 0.098, 0.088, rgb(0x522922), hipW);
    addBox(g, [0.22, 0.88, 0.01], 0.008, 0.088, 0.072, rgb(0xd9caa4), hipW); // pages hint
    addBox(g, [0.226, 0.88, 0.01], 0.006, 0.016, 0.022, brass, hipW);
  } else if (t.role === 'farmer') {
    // Woven harvest pouch & golden wheat sheaf tucked at hip
    const hipW = [B.hips, 0.9, B.thighR, 0.1];
    addBox(g, [-0.165 * bw, 0.92, 0.03], 0.034, 0.052, 0.055, rgb(0x9e8253), hipW);
    const straw = rgb(0xe3bd56), tie = rgb(0x7c4828);
    const wheatPts = [[-0.17 * bw, 0.84, -0.02], [-0.195 * bw, 1.0, -0.015], [-0.215 * bw, 1.16, -0.005]];
    addTube(g, wheatPts, [0.024, 0.016, 0.036], 7, (i) => (i === 1 ? tie : straw), hipW);
  } else if (t.role === 'hunter') {
    // Back arrow quiver with fletched arrows (right hand free for rides.js blade!)
    const qPts = [[0.11, 1.41, -0.145 * bd], [0.03, 1.24, -0.155 * bd], [-0.06, 1.05, -0.145 * bd]];
    addTube(g, qPts, [0.038, 0.034, 0.026], 8, leather, [B.chest, 0.78, B.spine, 0.22]);
    // 3 arrow shafts + bright feathers peeking out
    for (let a = 0; a < 3; a++) {
      const ox = 0.092 + a * 0.016, oz = -0.138 * bd - (a % 2) * 0.016;
      addTube(g, [[ox, 1.40, oz], [ox + 0.038, 1.53, oz - 0.012]], 0.006, 5, (i) => (i === 1 ? rgb(0xd9d2c0) : wood), [B.chest, 1]);
    }
    // Hip belt pouches
    addBox(g, [0.165 * bw, 0.93, 0.02], 0.03, 0.044, 0.048, leather, [B.hips, 1]);
    addBox(g, [-0.165 * bw, 0.93, -0.01], 0.028, 0.04, 0.044, leatherLt, [B.hips, 1]);
  } else if (t.role === 'worker') {
    // Belt tool pouch + wooden sweeping broom / stave in right hand
    addBox(g, [0.165 * bw, 0.92, 0.02], 0.034, 0.052, 0.052, leather, [B.hips, 1]);
    addBox(g, [-0.162 * bw, 0.92, 0.01], 0.028, 0.042, 0.042, leatherLt, [B.hips, 1]);
    const hW = [B.handR, 1];
    const hx = -0.232 * (t.female ? bw * 0.91 : bw);
    // Compact wooden mallet tucked in right hand (great for building/working & safe in WAVE)
    addTube(g, [[hx, 0.78, -0.08], [hx, 0.75, 0.25]], 0.015, 6, wood, hW);
    addBox(g, [hx, 0.75, 0.26], 0.038, 0.068, 0.036, rgb(0x8a633b), hW);
  } else if (t.seed % 3 === 0) {
    // Villager woven waist satchel
    addBox(g, [0.168 * bw, 0.91, 0.015], 0.034, 0.058, 0.062, leatherLt, [B.hips, 0.9, B.thighL, 0.1]);
  }
}

/** @returns geometry arrays plus the scaled rest position of every bone */
export function buildNPCBody(traits, detail = 'high') {
  const t = traits && traits.role ? traits : { ...traits, role: resolveRole(traits || {}) };
  const hi = detail === 'high';
  const seg = hi ? 24 : 14;
  const g = new Builder();
  buildTorso(g, t, hi ? 32 : 18);
  for (const side of [1, -1]) { buildArm(g, t, side, seg); buildLeg(g, t, side, seg); }
  buildHead(g, t, hi);
  buildHair(g, t, hi ? 44 : 24);
  buildHeadwear(g, t, hi);
  buildAccessories(g, t);

  const scale = (t.height || 1.754) / 1.754;
  const bw = BUILD[t.build]?.[0] || 1;
  const bones = BONES.map(([name, parent, x, y, z]) => {
    let bx = x;
    if (/Arm|hand/.test(name)) bx = x * (0.35 + 0.65 * (t.female ? bw * 0.91 : bw));
    else if (/thigh|shin|foot/.test(name)) bx = x * (0.4 + 0.6 * bw);
    return { name, parent, position: [bx * scale, y * scale, z * scale] };
  });
  return { ...g.finish(scale), bones, scale };
}
