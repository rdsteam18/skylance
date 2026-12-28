// src/world/VillageData.js
// Pure village generator: geometry arrays, box colliders, spatial grid and doors. No three.js import.
import { rng } from '../entities/NPCBody.js';

export const HALF = 90;            // map is 180 x 180 m
export const STEP = 0.45;          // tallest ledge the player walks up
export const BODY = 1.7, RADIUS = 0.3;
const GRID_CELL = 12;

const rgb = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

export class Mesh {
  constructor() { this.p = []; this.c = []; }
  tri(a, b, c, col) { this.p.push(...a, ...b, ...c); const k = rgb(col); this.c.push(...k, ...k, ...k); }
  quad(a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col); }
  box(x0, y0, z0, x1, y1, z1, col) {
    const v = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
    for (const [a, b, c, d] of [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]]) {
      this.quad(v(a), v(b), v(c), v(d), col);
    }
  }
}

function placer(cx, cz, quarter) {
  const cs = [1, 0, -1, 0][quarter], sn = [0, 1, 0, -1][quarter];
  const pt = (p) => [cx + p[0] * cs + p[2] * sn, p[1], cz - p[0] * sn + p[2] * cs];
  return { pt, quarter };
}

class Part {
  constructor(world, at) { this.world = world; this.at = at; this.mesh = new Mesh(); }
  box(x, y, z, sx, sy, sz, col, solid = true) {
    const a = this.at.pt([x - sx / 2, y, z - sz / 2]), b = this.at.pt([x + sx / 2, y + sy, z + sz / 2]);
    const box = [Math.min(a[0], b[0]), y, Math.min(a[2], b[2]), Math.max(a[0], b[0]), y + sy, Math.max(a[2], b[2])];
    this.mesh.box(...box, col);
    if (solid) this.world.colliders.push(box);
  }
  tri(a, b, c, col) { this.mesh.tri(this.at.pt(a), this.at.pt(b), this.at.pt(c), col); }
}

function wall(part, axis, fixed, from, to, y, h, col, openings = []) {
  const T = 0.24;
  const seg = (a, b, y0, y1, c = col, t = T, solid = true) => {
    if (b - a < 0.01 || y1 - y0 < 0.01) return;
    const m = (a + b) / 2;
    if (axis === 'x') part.box(m, y0, fixed, b - a, y1 - y0, t, c, solid);
    else part.box(fixed, y0, m, t, y1 - y0, b - a, c, solid);
  };
  let cursor = from;
  for (const o of [...openings].sort((p, q) => p.c - q.c)) {
    const a = o.c - o.w / 2, b = o.c + o.w / 2;
    seg(cursor, a, y, y + h);
    seg(a, b, y, y + o.y0);
    seg(a, b, y + o.y1, y + h);
    if (o.glass) {
      seg(a, b, y + o.y0, y + o.y1, 0x9fc6d8, 0.05);
      seg(o.c - 0.03, o.c + 0.03, y + o.y0, y + o.y1, 0x4a3426, T + 0.02, false);
      seg(a, b, y + (o.y0 + o.y1) * 0.5 - 0.025, y + (o.y0 + o.y1) * 0.5 + 0.025, 0x4a3426, T + 0.02, false);
      seg(a - 0.08, b + 0.08, y + o.y0 - 0.07, y + o.y0, 0x4a3426, T + 0.14, false);
      seg(a - 0.08, b + 0.08, y + o.y1, y + o.y1 + 0.08, 0x4a3426, T + 0.1, false);
    }
    cursor = b;
  }
  seg(cursor, to, y, y + h);
}

function roof(part, type, w, d, y, col, wallCol, rise) {
  const x = w / 2 + 0.45, z = d / 2 + 0.45;
  if (type === 'flat') {
    part.box(0, y, 0, w + 0.3, 0.2, d + 0.3, col, false);
    for (const s of [1, -1]) {
      part.box(0, y + 0.2, s * d / 2, w + 0.3, 0.5, 0.2, wallCol, false);
      part.box(s * w / 2, y + 0.2, 0, 0.2, 0.5, d, wallCol, false);
    }
    return;
  }
  const ridge = type === 'gable' ? x : Math.max(0.2, x - z);
  const top = y + rise;
  part.tri([-x, y, z], [x, y, z], [ridge, top, 0], col);
  part.tri([-x, y, z], [ridge, top, 0], [-ridge, top, 0], col);
  part.tri([x, y, -z], [-x, y, -z], [-ridge, top, 0], col);
  part.tri([x, y, -z], [-ridge, top, 0], [ridge, top, 0], col);
  const endCol = type === 'gable' ? wallCol : col;
  part.tri([x, y, z], [x, y, -z], [ridge, top, 0], endCol);
  part.tri([-x, y, -z], [-x, y, z], [-ridge, top, 0], endCol);
}

function furnishings(part, r, w, d, y) {
  const pick = (a) => a[Math.floor(r() * a.length)];
  const wood = pick([0x6b4a2f, 0x8a6238, 0x513826]), cloth = pick([0x9b3b3b, 0x2f5d8c, 0x4f7a4a, 0xc58b32, 0x6b4f86]);
  const L = -w / 2 + 0.2, R = w / 2 - 0.2, Bk = -d / 2 + 0.2;
  part.box(L + 0.75, y, Bk + 1.05, 1.4, 0.45, 2.0, wood);
  part.box(L + 0.75, y + 0.45, Bk + 1.15, 1.3, 0.14, 1.75, cloth, false);
  part.box(L + 0.75, y + 0.59, Bk + 0.35, 0.8, 0.12, 0.35, 0xeee8da, false);
  const tx = R - 1.1, tz = -0.2;
  part.box(tx, y + 0.68, tz, 1.1, 0.08, 0.8, wood);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) part.box(tx + sx * 0.48, y, tz + sz * 0.33, 0.08, 0.68, 0.08, wood, false);
  part.box(tx, y, tz - 0.8, 0.45, 0.45, 0.45, wood);
  part.box(R - 0.9, y, Bk + 0.22, 1.3, 1.7, 0.36, wood);
  for (let i = 0; i < 6; i++) part.box(R - 1.4 + i * 0.2, y + 1.7, Bk + 0.22, 0.13, 0.12 + r() * 0.2, 0.22, pick([0xb8652f, 0x3f6b4a, 0xd9cbb0, 0x50507a]), false);
  part.box(0, y, 0.1, 1.8, 0.015, 1.3, cloth, false);
  if (r() < 0.6) { part.box(L + 0.45, y, d / 2 - 1.0, 0.6, 0.6, 0.6, wood); part.box(L + 0.45, y + 0.6, d / 2 - 1.0, 0.5, 0.4, 0.5, pick([0xa0522d, 0x777777])); }
}

function addHouse(world, spec) {
  const { x, z, quarter, w, d, h, wallCol, roofCol, roofType, doorX, seed, mine } = spec;
  const r = rng(seed * 7 + 3);
  const at = placer(x, z, quarter);
  const base = new Part(world, at), upper = new Part(world, at), top = new Part(world, at);
  const FLOOR = 0.15, floors = mine ? 2 : 1;
  const doorW = mine ? 2.2 : 1.4;

  base.box(0, 0, 0, w, FLOOR, d, 0x9a7b58);
  base.box(doorX, 0, d / 2 + 0.55, doorW + 0.8, 0.1, 1.1, 0x8d8a82);
  const win = (c, width = 1.1) => ({ c, w: width, y0: 0.9, y1: 2.0, glass: true });
  const front = [{ c: doorX, w: doorW, y0: 0, y1: 2.35 }];
  for (const c of [-w / 2 + 1.1, w / 2 - 1.1]) if (Math.abs(c - doorX) > (doorW + 1.3) / 2) front.push(win(c));
  wall(base, 'x', d / 2 - 0.12, -w / 2, w / 2, FLOOR, h, wallCol, front);
  wall(base, 'x', -d / 2 + 0.12, -w / 2, w / 2, FLOOR, h, wallCol, [win(0, mine ? 2.4 : 1.2)]);
  for (const s of [1, -1]) {
    wall(base, 'z', s * (w / 2 - 0.12), -d / 2 + 0.24, d / 2 - 0.24, FLOOR, h, wallCol, mine ? [win(-2.6), win(2.6)] : [win(r() * 1.4 - 0.7)]);
  }
  for (const sx of [1, -1]) for (const sz of [1, -1]) base.box(sx * (w / 2 - 0.05), FLOOR, sz * (d / 2 - 0.05), 0.22, h, 0.22, 0x4a3426, false);
  // Non-solid doorframe trim + mounted porch lantern bracket + cap (never floats off wall!)
  for (const s of [-1, 1]) base.box(doorX + s * (doorW / 2 + 0.06), FLOOR, d / 2 - 0.06, 0.12, 2.38, 0.3, 0x4a3426, false);
  base.box(doorX, FLOOR + 2.35, d / 2 - 0.06, doorW + 0.24, 0.12, 0.32, 0x4a3426, false);
  furnishings(base, r, w, d, FLOOR);
  const lx = doorX + doorW / 2 + 0.34;
  base.box(lx, FLOOR + 1.98, d / 2 + 0.08, 0.06, 0.06, 0.24, 0x2e2a28, false);
  base.box(lx, FLOOR + 1.94, d / 2 + 0.16, 0.24, 0.05, 0.22, 0x2e2a28, false);
  base.box(lx, FLOOR + 1.66, d / 2 + 0.16, 0.16, 0.28, 0.14, 0xffc86b, false);
  base.box(lx, FLOOR + 1.62, d / 2 + 0.16, 0.22, 0.04, 0.2, 0x2e2a28, false);
  // Tidy front flower box on opposite side of doorway when wall space permits
  const fx = doorX - doorW / 2 - 0.65;
  if (fx - 0.4 > -w / 2 + 0.25) {
    base.box(fx, FLOOR + 0.02, d / 2 + 0.18, 0.72, 0.26, 0.28, 0x5c3d28, false);
    base.box(fx, FLOOR + 0.28, d / 2 + 0.18, 0.64, 0.14, 0.22, 0x3f6b34, false);
    base.box(fx - 0.16, FLOOR + 0.42, d / 2 + 0.18, 0.1, 0.09, 0.1, 0xd86b52, false);
    base.box(fx + 0.14, FLOOR + 0.42, d / 2 + 0.18, 0.1, 0.09, 0.1, 0xe8c44a, false);
  }

  let roofY = FLOOR + h;
  if (floors === 2) {
    const n = 16, rise = 3.0 / n, run = 0.3, sx = -w / 2 + 2.9, z0 = 3.4;
    for (let i = 0; i < n; i++) base.box(sx, FLOOR, z0 - i * run - run / 2, 1.3, (i + 1) * rise, run, 0x7a5636);
    const hx0 = sx - 0.68, hx1 = sx + 0.68, hz0 = z0 - n * run, hz1 = z0 - 3 * run;
    const Y = FLOOR + 2.8, T = 0.2, slab = (ax, bx, az, bz) =>
      upper.box((ax + bx) / 2, Y, (az + bz) / 2, bx - ax, T, bz - az, 0x9a7b58);
    slab(-w / 2, hx0, -d / 2, d / 2);
    slab(hx1, w / 2, -d / 2, d / 2);
    slab(hx0, hx1, -d / 2, hz0);
    slab(hx0, hx1, hz1, d / 2);
    const U = FLOOR + 3.0;
    upper.box(hx1 + 0.04, U, (hz0 + hz1) / 2, 0.08, 1.0, hz1 - hz0, 0x4a3426);
    upper.box(hx0 - 0.04, U, (hz0 + hz1) / 2, 0.08, 1.0, hz1 - hz0, 0x4a3426);
    upper.box(sx, U, hz1 + 0.04, 1.44, 1.0, 0.08, 0x4a3426);
    wall(upper, 'x', d / 2 - 0.12, -w / 2, w / 2, U, 2.8, wallCol, [win(-4.5), win(0, 2.6), win(4.5)]);
    wall(upper, 'x', -d / 2 + 0.12, -w / 2, w / 2, U, 2.8, wallCol, [win(-3.5), win(3.5)]);
    for (const s of [1, -1]) wall(upper, 'z', s * (w / 2 - 0.12), -d / 2 + 0.24, d / 2 - 0.24, U, 2.8, wallCol, [win(0, 1.8)]);
    furnishings(upper, r, w, d, U);

    base.box(2.6, FLOOR, -d / 2 + 0.5, 2.2, 1.3, 0.55, 0x8d8a82);
    base.box(2.6, FLOOR + 0.2, -d / 2 + 0.79, 1.1, 0.7, 0.04, 0x2a1d16, false);
    base.box(2.6, FLOOR + 0.25, -d / 2 + 0.82, 0.6, 0.3, 0.04, 0xff8a3c, false);
    base.box(2.6, FLOOR, -2.4, 2.4, 0.45, 0.9, 0x7d1f26);
    base.box(2.6, FLOOR + 0.45, -1.98, 2.4, 0.55, 0.2, 0x7d1f26, false);
    base.box(1.0, FLOOR + 0.74, 1.6, 2.6, 0.1, 1.2, 0x6b4a2f);
    for (const x of [-0.1, 2.1]) base.box(x, FLOOR, 1.6, 0.14, 0.74, 0.9, 0x513826);
    for (const x of [0.2, 1.0, 1.8]) for (const z of [0.6, 2.6]) base.box(x, FLOOR, z, 0.45, 0.45, 0.45, 0x8a6238);
    base.box(w / 2 - 0.32, FLOOR + 0.9, 2.8, 0.08, 1.2, 2.2, 0x513826, false);
    for (let i = 0; i < 4; i++) {
      base.box(w / 2 - 0.4, FLOOR + 0.95, 2.05 + i * 0.5, 0.05, 0.3, 0.05, 0x2a1d16, false);
      base.box(w / 2 - 0.4, FLOOR + 1.25, 2.05 + i * 0.5, 0.04, 0.8, 0.09, 0xc9d1d8, false);
    }
    roofY = U + 2.8;
  }
  roof(top, roofType, w, d, roofY, roofCol, wallCol, mine ? 2.8 : 1.3 + r() * 0.8);
  if (r() < 0.65 || mine) {
    top.box(w / 2 - 1.1, roofY, -d / 4, 0.55, 1.9, 0.55, 0x8b4a3a, false);
    top.box(w / 2 - 1.1, roofY + 1.9, -d / 4, 0.68, 0.12, 0.68, 0x4b4442, false);
  }

  if (mine) {
    const fx = w / 2 + 4, fz = d / 2 + 6;
    wall(base, 'x', fz, -fx, fx, 0, 1.2, 0xcabfa8, [{ c: 0, w: 4, y0: 0, y1: 1.2 }]);
    wall(base, 'x', -d / 2 - 3, -fx, fx, 0, 1.2, 0xcabfa8);
    for (const s of [1, -1]) wall(base, 'z', s * fx, -d / 2 - 3, fz, 0, 1.2, 0xcabfa8);
    for (const s of [1, -1]) {
      base.box(s * 2.2, 0, fz, 0.5, 2.0, 0.5, 0x8b4a3a);
      base.box(s * 2.2, 2.0, fz, 0.3, 0.3, 0.3, 0xffc86b, false);
      base.box(s * 2.2, 2.3, fz, 0.44, 0.08, 0.44, 0x2e2a28, false);
    }
  }

  const P = (lx, lz, y = FLOOR) => at.pt([lx, y, lz]);
  const a = P(-w / 2, -d / 2), b = P(w / 2, d / 2);
  world.houses.push({
    id: world.houses.length, mine: !!mine, name: mine ? 'Your house' : `House ${world.houses.length}`,
    base: base.mesh, upper: upper.mesh, roof: top.mesh,
    bounds: [Math.min(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[0], b[0]), Math.max(a[2], b[2])],
    door: { hinge: P(doorX - doorW / 2, d / 2 - 0.12), centre: P(doorX, d / 2 - 0.12), width: doorW, quarter, colour: spec.doorCol, open: 0 },
    inside: P(doorX, d / 2 - 1.3), outside: P(doorX, d / 2 + 2.2, 0),
    spec, at,
  });
}

function buildSpatialGrid(colliders) {
  const grid = new Map();
  const key = (cx, cz) => `${cx},${cz}`;
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    const x0 = Math.floor(b[0] / GRID_CELL), x1 = Math.floor(b[3] / GRID_CELL);
    const z0 = Math.floor(b[2] / GRID_CELL), z1 = Math.floor(b[5] / GRID_CELL);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const k = key(cx, cz);
        let list = grid.get(k);
        if (!list) { list = []; grid.set(k, list); }
        list.push(b);
      }
    }
  }
  return grid;
}

export function buildVillage(seed = 2026) {
  const r = rng(seed), pick = (a) => a[Math.floor(r() * a.length)];
  const world = { colliders: [], grid: null, houses: [], ground: new Mesh(), scenery: new Mesh() };

  const walls = [0xe8d5b0, 0xd99a6c, 0xbfd0c0, 0xe6e1d3, 0xc7a58f, 0xa9bdd1, 0xe3bd5f, 0xd6a9a9, 0xb7b09c, 0xc98d7a];
  const roofs = [0x8f3b2e, 0x4a5a6a, 0x5f6e3a, 0x6b4330, 0x7a2f48, 0x2f4f4f];
  const used = new Set();
  const look = () => {
    for (;;) {
      const s = { wallCol: pick(walls), roofCol: pick(roofs), roofType: pick(['gable', 'gable', 'hip', 'flat']) };
      const key = `${s.wallCol}-${s.roofCol}-${s.roofType}`;
      if (!used.has(key)) { used.add(key); return s; }
    }
  };

  addHouse(world, { x: 0, z: -70, quarter: 0, w: 16, d: 12, h: 3, doorX: 0.6, seed: 1, mine: true,
    wallCol: 0xf1e3c2, roofCol: 0x7d1f26, roofType: 'hip', doorCol: 0x5a1f1a });

  let n = 0;
  for (const [z, quarter] of [[-48, 0], [-18, 0], [18, 2], [48, 2]]) {
    for (const x of [-68, -53, -28, -15, 15, 28, 53, 68]) {
      if (z === -48 && Math.abs(x) < 20) continue;
      const w = 6 + r() * 3.5, d = 5.6 + r() * 2.4;
      addHouse(world, { x: x + r() * 2 - 1, z: z + r() * 3 - 1.5, quarter, w, d, h: 2.8 + r() * 0.6,
        doorX: (r() - 0.5) * (w - 4), seed: ++n + 10, ...look(), doorCol: pick([0x6b3f24, 0x2f5d8c, 0x3f6b4a, 0x8c2f39]) });
    }
  }

  const g = world.ground;
  g.quad([-HALF, 0, -HALF], [-HALF, 0, HALF], [HALF, 0, HALF], [HALF, 0, -HALF], 0x6e8a4c);
  const road = (x0, z0, x1, z1, y) => g.quad([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], 0xa8926c);
  for (const z of [-34, 0, 34]) road(-HALF + 6, z - 2.5, HALF - 6, z + 2.5, 0.012);
  for (const x of [-40, 0, 40]) road(x - 2.5, x === 0 ? -56 : -HALF + 6, x + 2.5, HALF - 6, 0.018);

  const s = new Part(world, placer(0, 0, 0));
  s.box(8, 0, 8, 2.4, 0.8, 2.4, 0x8d8a82);
  s.box(8, 0.8, 8, 1.8, 0.05, 1.8, 0x3b6f8f, false);
  for (const side of [-1, 1]) {
    s.box(8, 0.8, 8 + side * 1.05, 2.4, 0.22, 0.3, 0x76736c, false);
    s.box(8 + side * 1.05, 0.8, 8, 0.3, 0.22, 1.8, 0x76736c, false);
  }
  for (const dx of [-1, 1]) s.box(8 + dx, 0.8, 8, 0.15, 1.6, 0.15, 0x6b4a2f, false);
  const wellRoof = new Part(world, placer(8, 8, 0)); roof(wellRoof, 'gable', 2, 1.4, 2.4, 0x8f3b2e, 0x8f3b2e, 0.7);
  s.mesh.p.push(...wellRoof.mesh.p); s.mesh.c.push(...wellRoof.mesh.c);
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const x = sx * (8 + i * 4), z = -7;
      s.box(x, 0, z, 2.2, 0.9, 1.0, 0x8a6238);
      for (const p of [-1, 1]) s.box(x + p, 0.9, z, 0.1, 1.4, 0.1, 0x513826, false);
      s.box(x, 2.3, z, 2.6, 0.12, 1.6, [0xb4463c, 0x3f6b8a, 0xc99a3a][i], false);
    }
  }
  const nearHouse = (x, z) => world.houses.some((h) => {
    const m = h.mine ? 9 : 3.5;
    return x > h.bounds[0] - m && x < h.bounds[2] + m && z > h.bounds[1] - m && z < h.bounds[3] + m;
  });
  for (let i = 0, placed = 0; i < 900 && placed < 130; i++) {
    const x = (r() * 2 - 1) * (HALF - 3), z = (r() * 2 - 1) * (HALF - 3);
    if (nearHouse(x, z) || [-34, 0, 34].some((q) => Math.abs(z - q) < 5) || [-40, 0, 40].some((q) => Math.abs(x - q) < 5)
      || (Math.abs(x) < 22 && Math.abs(z) < 14)) continue;
    placed++;
    const h = 1.6 + r() * 1.2, c = pick([0x3f6b34, 0x4f7d3a, 0x2f5a38]);
    s.box(x, 0, z, 0.35, h, 0.35, 0x6b4a2f);
    for (let k = 0; k < 3; k++) {
      const q = 1.5 - k * 0.4, y = h - 0.3 + k * 0.75, apex = [x, y + 1.3, z];
      const v = [[x - q, y, z - q], [x - q, y, z + q], [x + q, y, z + q], [x + q, y, z - q]];
      for (let e = 0; e < 4; e++) s.mesh.tri(v[e], v[(e + 1) % 4], apex, c);
    }
  }
  for (const q of [-1, 1]) {
    s.box(0, 0, q * HALF, HALF * 2, 1.4, 0.6, 0x8d8a82);
    s.box(q * HALF, 0, 0, 0.6, 1.4, HALF * 2, 0x8d8a82);
  }
  world.scenery = s.mesh;
  world.grid = buildSpatialGrid(world.colliders);
  return world;
}

// ---------------------------------------------------------------- O(1) spatial grid collision queries
function cellAt(world, x, z) {
  return world.grid?.get(`${Math.floor(x / GRID_CELL)},${Math.floor(z / GRID_CELL)}`) || world.colliders;
}

export function groundAt(world, x, z, feet) {
  let best = 0;
  const list = cellAt(world, x, z);
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    if (x >= b[0] && x <= b[3] && z >= b[2] && z <= b[5] && b[4] > best && b[4] <= feet + STEP) best = b[4];
  }
  return best;
}

export function collide(world, pos, vel) {
  const list = cellAt(world, pos.x, pos.z);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (b[4] <= pos.y + STEP || b[1] >= pos.y + BODY) continue;
      const cx = pos.x < b[0] ? b[0] : pos.x > b[3] ? b[3] : pos.x;
      const cz = pos.z < b[2] ? b[2] : pos.z > b[5] ? b[5] : pos.z;
      const dx = pos.x - cx, dz = pos.z - cz, d2 = dx * dx + dz * dz;
      if (d2 >= RADIUS * RADIUS) continue;
      if (d2 > 1e-10) {
        const d = Math.sqrt(d2), k = (RADIUS - d) / d;
        pos.x += dx * k; pos.z += dz * k;
      } else {
        const l = pos.x - b[0], r = b[3] - pos.x, n = pos.z - b[2], f = b[5] - pos.z, m = Math.min(l, r, n, f);
        if (m === l) pos.x = b[0] - RADIUS; else if (m === r) pos.x = b[3] + RADIUS;
        else if (m === n) pos.z = b[2] - RADIUS; else pos.z = b[5] + RADIUS;
      }
      if (vel) { if (Math.abs(dx) > Math.abs(dz)) vel.x = 0; else vel.z = 0; }
    }
  }
}

export function rayDistance(world, ox, oy, oz, dx, dy, dz, max) {
  let best = max;
  const ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9);
  const list = world.colliders;
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    let a = (b[0] - ox) * ix, c = (b[3] - ox) * ix;
    let lo = Math.min(a, c), hi = Math.max(a, c);
    a = (b[1] - oy) * iy; c = (b[4] - oy) * iy; lo = Math.max(lo, Math.min(a, c)); hi = Math.min(hi, Math.max(a, c));
    a = (b[2] - oz) * iz; c = (b[5] - oz) * iz; lo = Math.max(lo, Math.min(a, c)); hi = Math.min(hi, Math.max(a, c));
    if (hi >= lo && lo > 0 && lo < best) best = lo;
  }
  return best;
}

export function houseAt(world, x, z) {
  for (let i = 0; i < world.houses.length; i++) {
    const b = world.houses[i].bounds;
    if (x > b[0] && x < b[2] && z > b[1] && z < b[3]) return world.houses[i];
  }
  return null;
}
