// src/creatures/CreatureSim.js — creature stats, AI, damage and drops. Pure logic (no three.js).
import { rng } from '../entities/NPCBody.js';

export const SPECIES = {
  deer:    { name: 'Deer', hp: 40, walk: 1.1, run: 6.5, r: 0.5, h: 1.3, flee: 9, drops: { rawMeat: 3, hide: 2 } },
  boar:    { name: 'Boar', hp: 55, walk: 0.9, run: 4.5, r: 0.55, h: 0.9, aggro: 4, damage: 10, drops: { rawMeat: 3, hide: 1 } },
  rabbit:  { name: 'Rabbit', hp: 8, walk: 0.8, run: 5, r: 0.25, h: 0.35, flee: 6, hop: true, drops: { rawMeat: 1 } },
  chicken: { name: 'Chicken', hp: 10, walk: 0.6, run: 3, r: 0.25, h: 0.45, flee: 3.5, drops: { rawChicken: 1, feather: 2 } },
  bird:    { name: 'Wood pigeon', hp: 6, walk: 0.5, run: 7, r: 0.22, h: 0.3, flee: 7, flies: true, drops: { rawChicken: 1, feather: 3 } },
  hawk:    { name: 'Hawk', hp: 14, walk: 7, run: 9, r: 0.4, h: 0.4, flies: true, soar: true, drops: { feather: 5 } },
  wolf:    { name: 'Wolf', hp: 45, walk: 1.3, run: 5.6, r: 0.45, h: 0.8, aggro: 11, damage: 9, drops: { fang: 2, hide: 1, rawMeat: 1 } },
  slime:   { name: 'Moss slime', hp: 30, walk: 0.7, run: 2.2, r: 0.5, h: 0.7, aggro: 8, damage: 7, hop: true, monster: true, drops: { gel: 2 } },
  golem:   { name: 'Stone golem', hp: 180, walk: 0.7, run: 2.4, r: 0.9, h: 2.4, aggro: 10, damage: 24, windup: 1.0, monster: true, drops: { stone: 8, crystal: 3 } },
  stalker: { name: 'Night stalker', hp: 70, walk: 1.2, run: 4.8, r: 0.6, h: 0.9, aggro: 12, damage: 13, monster: true, drops: { fang: 2, crystal: 1 } },
  tree:    { name: 'Tree', hp: 50, r: 0.45, h: 3, still: true, tool: 'axe', drops: { wood: 4 } },
  rock:    { name: 'Rock', hp: 60, r: 0.7, h: 0.9, still: true, tool: 'pickaxe', drops: { stone: 4 } },
};

export const SPAWNS = [
  ['chicken', 7, -34, -10, 9], ['chicken', 5, 34, 10, 9], ['rabbit', 6, -62, 8, 16], ['rabbit', 6, 62, -8, 16],
  ['deer', 4, -68, 70, 14], ['deer', 4, 68, -68, 14], ['boar', 3, 66, 68, 12], ['bird', 8, 10, 8, 10], ['hawk', 2, 0, 20, 40],
  ['wolf', 3, -70, -72, 10], ['slime', 5, 20, 74, 12], ['golem', 1, 74, 40, 4], ['stalker', 2, -74, 40, 6],
  ['tree', 6, -20, 62, 12], ['tree', 5, 62, 24, 10], ['rock', 5, -62, -30, 12], ['rock', 4, 48, 74, 10],
];

const RESPAWN = 45;

export class CreatureSim {
  constructor({ ground = () => 0, collide = null, seed = 7 } = {}) {
    this.ground = ground;
    this.collide = collide;
    this.rand = rng(seed);
    this.list = [];
    this.events = [];
    for (const [kind, n, x, z, spread] of SPAWNS) {
      for (let i = 0; i < n; i++) this.spawn(kind, x + (this.rand() - 0.5) * spread, z + (this.rand() - 0.5) * spread);
    }
  }

  spawn(kind, x, z) {
    const def = SPECIES[kind];
    const c = { kind, def, home: { x, z }, pos: { x, y: 0, z }, vel: { x: 0, z: 0 }, id: this.list.length };
    this._reset(c);
    this.list.push(c);
    return c;
  }

  _reset(c) {
    c.pos.x = c.home.x; c.pos.z = c.home.z;
    c.hp = c.def.hp; c.state = 'idle'; c.t = this.rand() * 3; c.heading = this.rand() * 6.28;
    c.speed = 0; c.phase = this.rand() * 6; c.hurt = 0; c.cool = 0;
    c.alt = c.def.soar ? 9 : 0;
    c.pos.y = this.ground(c.pos.x, c.pos.z) + c.alt;
  }

  damage(c, amount, tool, from) {
    if (c.state === 'dead') return false;
    if (c.def.tool && tool !== c.def.tool) { this.events.push({ type: 'needTool', tool: c.def.tool }); return false; }
    c.hp -= amount;
    c.hurt = 0.25;
    this.events.push({ type: 'hit', c });
    if (c.hp <= 0) {
      c.hp = 0; c.state = 'dead'; c.t = 0; c.speed = 0;
      this.events.push({ type: 'death', c, drops: c.def.drops });
      return true;
    }
    if (c.def.still) return true;
    if (from) {
      const dx = c.pos.x - from.x, dz = c.pos.z - from.z, d = Math.hypot(dx, dz) || 1, k = 0.35 / (c.def.hp > 100 ? 5 : 1);
      c.pos.x += (dx / d) * k; c.pos.z += (dz / d) * k;
    }
    const fights = c.def.damage !== undefined;
    c.state = fights ? 'chase' : 'flee'; c.t = 0;
    return true;
  }

  update(dt, player) {
    for (let i = 0; i < this.list.length; i++) this._think(this.list[i], dt, player);
  }

  _think(c, dt, player) {
    const d = c.def;
    c.t += dt; c.hurt = Math.max(0, c.hurt - dt); c.cool = Math.max(0, c.cool - dt);
    const dx = player.x - c.pos.x, dz = player.z - c.pos.z, dist = Math.hypot(dx, dz);
    if (c.state === 'dead') {
      if (c.t > RESPAWN && dist > 25) this._reset(c);
      return;
    }
    if (d.still) return;
    const toPlayer = Math.atan2(dx, dz);
    let want = 0, turn = c.heading;

    if (d.soar) {
      const a = Math.atan2(c.pos.x - c.home.x, c.pos.z - c.home.z);
      turn = a + Math.PI / 2 + (Math.hypot(c.pos.x - c.home.x, c.pos.z - c.home.z) > 18 ? 0.5 : 0);
      want = d.walk;
      const low = (c.t % 20) > 16 ? 2.2 : 9;
      c.alt += (low - c.alt) * Math.min(1, dt * 0.9);
    } else {
      if (d.flee && dist < d.flee && c.state !== 'flee') { c.state = 'flee'; c.t = 0; }
      if (d.aggro && dist < d.aggro && (c.state === 'idle' || c.state === 'wander') && Math.abs(player.y - c.pos.y) < 2) { c.state = 'chase'; c.t = 0; }

      if (c.state === 'idle' && c.t > 2 + (c.id % 4)) { c.state = 'wander'; c.t = 0; c.heading = this.rand() * 6.28; }
      else if (c.state === 'wander') {
        want = d.walk; turn = c.heading;
        if (Math.hypot(c.pos.x - c.home.x, c.pos.z - c.home.z) > 9) turn = Math.atan2(c.home.x - c.pos.x, c.home.z - c.pos.z);
        if (c.t > 3) { c.state = 'idle'; c.t = 0; }
      } else if (c.state === 'flee') {
        want = d.run; turn = toPlayer + Math.PI;
        if (dist > (d.flee || 8) * 2.2 && c.t > 2) { c.state = 'idle'; c.t = 0; }
      } else if (c.state === 'chase') {
        turn = toPlayer; want = d.run;
        if (dist < d.r + 0.9) { want = 0; if (!c.cool) { c.state = 'windup'; c.t = 0; } }
        if (dist > (d.aggro || 6) * 2) { c.state = 'idle'; c.t = 0; }
      } else if (c.state === 'windup') {
        turn = toPlayer;
        if (c.t > (d.windup || 0.55)) {
          if (dist < d.r + 1.3 && Math.abs(player.y - c.pos.y) < 1.8) this.events.push({ type: 'hurtPlayer', c, amount: d.damage });
          c.cool = 1.2; c.state = 'chase'; c.t = 0;
        }
      }
      if (d.flies) {
        const target = c.state === 'flee' ? 5.5 : 0;
        c.alt += (target - c.alt) * Math.min(1, dt * 1.8);
        if (c.state !== 'flee' && c.alt > 0.15) want = d.run * 0.4;
      }
    }

    const diff = Math.atan2(Math.sin(turn - c.heading), Math.cos(turn - c.heading));
    c.heading += diff * Math.min(1, dt * (d.hp > 100 ? 2.5 : 7));
    c.speed += (want - c.speed) * Math.min(1, dt * 6);
    c.vel.x = Math.sin(c.heading) * c.speed; c.vel.z = Math.cos(c.heading) * c.speed;
    c.pos.x = Math.max(-88, Math.min(88, c.pos.x + c.vel.x * dt));
    c.pos.z = Math.max(-88, Math.min(88, c.pos.z + c.vel.z * dt));
    if (this.collide && c.alt < 2.5) this.collide(c.pos, c.vel);
    c.pos.y = this.ground(c.pos.x, c.pos.z, c.pos.y) + c.alt;
    c.phase += dt * (d.flies && c.alt > 0.3 ? (d.soar ? 5 : 16) : c.speed * (3.2 / Math.max(0.35, d.h)) + 0.001);
  }
}

export function meleeTargets(sim, origin, heading, reach, arc, hit, out) {
  out.length = 0;
  for (const c of sim.list) {
    if (c.state === 'dead' || hit.has(c.id)) continue;
    const dx = c.pos.x - origin.x, dz = c.pos.z - origin.z, d = Math.hypot(dx, dz);
    if (d > reach + c.def.r || c.pos.y > origin.y + 2.3 || c.pos.y + c.def.h < origin.y - 0.4) continue;
    const a = Math.atan2(dx, dz) - heading;
    if (d > c.def.r + 0.4 && Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) > arc) continue;
    out.push(c);
  }
  return out;
}

export function aimTarget(sim, origin, heading, range = 35, arc = 0.45) {
  let best = null, score = Infinity;
  for (const c of sim.list) {
    if (c.state === 'dead' || c.def.still) continue;
    const dx = c.pos.x - origin.x, dz = c.pos.z - origin.z, d = Math.hypot(dx, dz);
    if (d > range) continue;
    const a = Math.atan2(dx, dz) - heading, off = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
    if (off < arc && d * (1 + off * 3) < score) { score = d * (1 + off * 3); best = c; }
  }
  return best;
}

export function segmentTarget(sim, a, b) {
  const vx = b.x - a.x, vy = b.y - a.y, vz = b.z - a.z, len = vx * vx + vy * vy + vz * vz || 1;
  for (const c of sim.list) {
    if (c.state === 'dead') continue;
    const cy = c.pos.y + c.def.h * 0.55;
    const t = Math.max(0, Math.min(1, ((c.pos.x - a.x) * vx + (cy - a.y) * vy + (c.pos.z - a.z) * vz) / len));
    const dx = a.x + vx * t - c.pos.x, dy = a.y + vy * t - cy, dz = a.z + vz * t - c.pos.z;
    const r = c.def.r + 0.12;
    if (dx * dx + dz * dz < r * r && Math.abs(dy) < c.def.h * 0.6 + 0.15) return c;
  }
  return null;
}
