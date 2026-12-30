// src/creatures/CreatureSim.js — creature stats, AI, damage and drops. Pure logic (no three.js).
import { rng } from '../entities/NPCBody.js';

export const SPECIES = {
  deer:    { name: 'Deer', hp: 40, walk: 1.1, run: 6.5, r: 0.5, h: 1.3, flee: 9, social: true, drops: { rawMeat: 3, hide: 2 } },
  boar:    { name: 'Boar', hp: 55, walk: 0.9, run: 4.5, r: 0.55, h: 0.9, aggro: 4.5, damage: 10, social: true, drops: { rawMeat: 3, hide: 1 } },
  rabbit:  { name: 'Rabbit', hp: 8, walk: 0.85, run: 5.2, r: 0.25, h: 0.35, flee: 6.5, hop: true, social: true, drops: { rawMeat: 1 } },
  chicken: { name: 'Chicken', hp: 10, walk: 0.65, run: 3.1, r: 0.25, h: 0.45, flee: 3.8, social: true, drops: { rawChicken: 1, feather: 2 } },
  bird:    { name: 'Wood pigeon', hp: 6, walk: 0.55, run: 7.2, r: 0.22, h: 0.3, flee: 7, flies: true, social: true, drops: { rawChicken: 1, feather: 3 } },
  hawk:    { name: 'Hawk', hp: 14, walk: 7.2, run: 9.4, r: 0.4, h: 0.4, flies: true, soar: true, drops: { feather: 5 } },
  wolf:    { name: 'Wolf', hp: 45, walk: 1.35, run: 5.6, r: 0.45, h: 0.8, aggro: 11, damage: 9, social: true, drops: { fang: 2, hide: 1, rawMeat: 1 } },
  slime:   { name: 'Moss slime', hp: 30, walk: 0.72, run: 2.2, r: 0.5, h: 0.7, aggro: 8, damage: 7, hop: true, monster: true, drops: { gel: 2 } },
  golem:   { name: 'Stone golem', hp: 180, walk: 0.7, run: 2.4, r: 0.9, h: 2.4, aggro: 10, damage: 24, windup: 1.0, monster: true, drops: { stone: 8, crystal: 3 } },
  stalker: { name: 'Night stalker', hp: 70, walk: 1.25, run: 4.9, r: 0.6, h: 0.9, aggro: 12, damage: 13, monster: true, drops: { fang: 2, crystal: 1 } },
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
const WORLD_BOUND = 88;
const DEFAULT_WATER_Y = -1.85;
const TAU = Math.PI * 2;
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const finiteOr = (v, fb = 0) => (Number.isFinite(v) ? v : fb);

export class CreatureSim {
  constructor({ ground = () => 0, collide = null, seed = 7, waterY = DEFAULT_WATER_Y } = {}) {
    this.ground = ground;
    this.collide = collide;
    this.waterY = Number.isFinite(waterY) ? waterY : DEFAULT_WATER_Y;
    this.rand = rng(seed);
    this.list = [];
    this.events = [];
    for (const [kind, n, x, z, spread] of SPAWNS) {
      for (let i = 0; i < n; i++) this.spawn(kind, x + (this.rand() - 0.5) * spread, z + (this.rand() - 0.5) * spread);
    }
  }

  _groundY(x, z, prevY = 0) {
    const fallback = finiteOr(prevY, 0);
    const y = this.ground(finiteOr(x, 0), finiteOr(z, 0), fallback);
    return Number.isFinite(y) ? y : fallback;
  }

  _findDrySpot(x, z, def) {
    let cx = Math.max(-WORLD_BOUND, Math.min(WORLD_BOUND, finiteOr(x, 0)));
    let cz = Math.max(-WORLD_BOUND, Math.min(WORLD_BOUND, finiteOr(z, 0)));
    if (def.flies) return { x: cx, z: cz, y: this._groundY(cx, cz, 0) };
    let y = this._groundY(cx, cz, 0);
    if (y >= this.waterY) return { x: cx, z: cz, y };
    // Spiral search for nearby dry ground outside deep water.
    for (let r = 3; r <= 30; r += 3) {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU;
        const tx = Math.max(-WORLD_BOUND, Math.min(WORLD_BOUND, cx + Math.sin(a) * r));
        const tz = Math.max(-WORLD_BOUND, Math.min(WORLD_BOUND, cz + Math.cos(a) * r));
        const ty = this._groundY(tx, tz, y);
        if (ty >= this.waterY) return { x: tx, z: tz, y: ty };
      }
    }
    return { x: cx, z: cz, y };
  }

  spawn(kind, x, z) {
    const def = SPECIES[kind];
    const c = { kind, def, home: { x: finiteOr(x, 0), z: finiteOr(z, 0) }, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, z: 0 }, id: this.list.length };
    this._reset(c);
    this.list.push(c);
    return c;
  }

  _reset(c) {
    const spot = this._findDrySpot(c.home.x, c.home.z, c.def);
    c.home.x = spot.x; c.home.z = spot.z;
    c.pos.x = spot.x; c.pos.z = spot.z;
    c.vel.x = 0; c.vel.z = 0;
    c.hp = c.def.hp;
    c.state = 'idle';
    c.t = this.rand() * 2.5;
    c.stateDur = 2.0 + this.rand() * 3.5;
    c.heading = this.rand() * TAU;
    c.wanderDir = c.heading;
    c.turnRate = 0;
    c.speed = 0;
    c.phase = this.rand() * TAU;
    c.hurt = 0;
    c.cool = 0;
    c.alertAngle = 0;
    c.sepX = 0; c.sepZ = 0;
    c.cohX = 0; c.cohZ = 0;
    c.cohort = 0;
    c.soarDir = (c.id % 2 === 0 ? 1 : -1);
    c.alt = c.def.soar ? 8.5 + (c.id % 3) * 1.4 : 0;
    c.flightTimer = 0;
    c.pos.y = spot.y + c.alt;
  }

  damage(c, amount, tool, from) {
    if (c.state === 'dead') return false;
    if (c.def.tool && tool !== c.def.tool) { this.events.push({ type: 'needTool', tool: c.def.tool }); return false; }
    c.hp -= amount;
    c.hurt = 0.25;
    this.events.push({ type: 'hit', c });
    if (c.hp <= 0) {
      c.hp = 0; c.state = 'dead'; c.t = 0; c.speed = 0; c.turnRate = 0;
      this.events.push({ type: 'death', c, drops: c.def.drops });
      return true;
    }
    if (c.def.still) return true;
    if (from && Number.isFinite(from.x) && Number.isFinite(from.z)) {
      const dx = c.pos.x - from.x, dz = c.pos.z - from.z, d = Math.hypot(dx, dz) || 1;
      const k = 0.35 / (c.def.hp > 100 ? 5 : 1);
      const nx = Math.max(-WORLD_BOUND, Math.min(WORLD_BOUND, c.pos.x + (dx / d) * k));
      const nz = Math.max(-WORLD_BOUND, Math.min(WORLD_BOUND, c.pos.z + (dz / d) * k));
      if (c.def.flies || this._groundY(nx, nz, c.pos.y) >= this.waterY) {
        c.pos.x = nx; c.pos.z = nz;
      }
    }
    const fights = c.def.damage !== undefined;
    c.state = fights ? 'chase' : 'flee';
    c.t = 0;
    c.stateDur = fights ? 6 : 4;
    if (!fights) this._alertHerd(c);
    return true;
  }

  _alertHerd(source) {
    if (!source.def.social || source.def.damage !== undefined) return;
    for (let i = 0; i < this.list.length; i++) {
      const o = this.list[i];
      if (o === source || o.state === 'dead' || o.state === 'flee' || o.kind !== source.kind) continue;
      const d = Math.hypot(o.pos.x - source.pos.x, o.pos.z - source.pos.z);
      if (d < 7.5) {
        o.state = d < 4.5 ? 'flee' : 'alert';
        o.t = 0;
        o.stateDur = 0.45 + this.rand() * 0.4;
      }
    }
  }

  _computeFlocking() {
    const list = this.list;
    const n = list.length;
    for (let i = 0; i < n; i++) {
      const c = list[i];
      c.sepX = 0; c.sepZ = 0; c.cohX = 0; c.cohZ = 0; c.cohort = 0;
    }
    for (let i = 0; i < n; i++) {
      const a = list[i];
      if (a.state === 'dead' || a.def.still) continue;
      for (let j = i + 1; j < n; j++) {
        const b = list[j];
        if (b.state === 'dead') continue;
        // Flying hawks/birds stay separated mostly in 3D altitude
        if (Math.abs(a.alt - b.alt) > 2.2) continue;
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
        const distSq = dx * dx + dz * dz;
        if (distSq > 196 || distSq < 1e-6) continue;
        const dist = Math.sqrt(distSq);
        const nx = dx / dist, nz = dz / dist;

        // Separation from trees/rocks/creatures
        const same = a.kind === b.kind;
        const pad = b.def.still ? 0.85 : (same ? 0.95 : 0.65);
        const minSep = (a.def.r + b.def.r) * (same ? 2.4 : 1.7) + pad;
        if (dist < minSep) {
          const w = (minSep - dist) / minSep;
          const push = w * w * (b.def.still ? 2.2 : 1.6);
          a.sepX -= nx * push; a.sepZ -= nz * push;
          if (!b.def.still) { b.sepX += nx * push; b.sepZ += nz * push; }
        }

        // Soft herd/flock cohesion for social species
        if (same && a.def.social && !b.def.still && dist > minSep * 1.1 && dist < 13) {
          a.cohX += b.pos.x; a.cohZ += b.pos.z; a.cohort++;
          b.cohX += a.pos.x; b.cohZ += a.pos.z; b.cohort++;
        }
      }
    }
  }

  _avoidWaterHeading(c, desiredHeading) {
    if (c.def.flies) return desiredHeading;
    const lookFar = Math.max(2.0, c.def.r * 2.8 + c.speed * 0.45);
    const fx = c.pos.x + Math.sin(desiredHeading) * lookFar;
    const fz = c.pos.z + Math.cos(desiredHeading) * lookFar;
    if (this._groundY(fx, fz, c.pos.y) >= this.waterY) return desiredHeading;
    // Probe left & right arcs to smoothly steer along the shoreline
    for (const offset of [0.65, -0.65, 1.3, -1.3, 2.1, -2.1]) {
      const cand = desiredHeading + offset;
      const tx = c.pos.x + Math.sin(cand) * lookFar;
      const tz = c.pos.z + Math.cos(cand) * lookFar;
      if (this._groundY(tx, tz, c.pos.y) >= this.waterY) return cand;
    }
    return Math.atan2(c.home.x - c.pos.x, c.home.z - c.pos.z);
  }

  update(dt, player) {
    const safeDt = Math.min(Math.max(finiteOr(dt, 0), 0), 0.1);
    if (safeDt <= 0) return;
    const p = {
      x: finiteOr(player?.x, 1e6),
      y: finiteOr(player?.y, 0),
      z: finiteOr(player?.z, 1e6),
    };
    this._computeFlocking();
    for (let i = 0; i < this.list.length; i++) this._think(this.list[i], safeDt, p);
  }

  _think(c, dt, player) {
    const d = c.def;
    c.t += dt;
    c.hurt = Math.max(0, c.hurt - dt);
    c.cool = Math.max(0, c.cool - dt);
    const dx = player.x - c.pos.x, dz = player.z - c.pos.z, dist = Math.hypot(dx, dz);
    if (c.state === 'dead') {
      if (c.t > RESPAWN && dist > 25) this._reset(c);
      return;
    }
    if (d.still) return;

    const toPlayer = Math.atan2(dx, dz);
    let want = 0, turn = c.heading;
    let turnSpeed = d.hp > 100 ? 2.6 : (c.state === 'flee' || c.state === 'chase' ? 8.5 : 4.8);
    c.alertAngle *= Math.max(0, 1 - dt * 4);

    if (d.soar) {
      const hdx = c.pos.x - c.home.x, hdz = c.pos.z - c.home.z;
      const hd = Math.hypot(hdx, hdz);
      const a = Math.atan2(hdx, hdz);
      const pull = hd > 20 ? 0.58 * c.soarDir : hd < 9 ? -0.35 * c.soarDir : 0;
      turn = a + c.soarDir * (Math.PI / 2) + pull + Math.sin(c.t * 0.28 + c.id) * 0.22;
      const cycle = (c.t + c.id * 5) % 24;
      const targetAlt = cycle > 18.5 ? 3.2 : 8.5 + Math.sin(c.t * 0.35 + c.id) * 1.8;
      want = cycle > 18.5 ? d.run * 0.92 : d.walk;
      c.alt += (targetAlt - c.alt) * Math.min(1, dt * 0.85);
      turnSpeed = 2.6;
    } else {
      // Alert & flee reactions for prey
      if (d.flee) {
        const alertRange = d.flee * 1.48;
        if (dist < d.flee && c.state !== 'flee') {
          c.state = 'flee'; c.t = 0; c.stateDur = 2.4 + this.rand() * 1.5;
          this._alertHerd(c);
        } else if (dist < alertRange && (c.state === 'idle' || c.state === 'wander') && !d.soar) {
          c.state = 'alert'; c.t = 0; c.stateDur = 0.65 + this.rand() * 0.55;
        }
      }
      // Aggro reaction for predators / monsters
      if (d.aggro && dist < d.aggro && (c.state === 'idle' || c.state === 'wander' || c.state === 'alert') && Math.abs(player.y - c.pos.y) < 2.2) {
        c.state = 'chase'; c.t = 0;
      }

      if (c.state === 'idle') {
        want = 0;
        if (c.t > c.stateDur) {
          c.state = 'wander'; c.t = 0;
          c.stateDur = 2.6 + this.rand() * 3.8;
          // Slight preference to stay near home & herd
          const hdist = Math.hypot(c.pos.x - c.home.x, c.pos.z - c.home.z);
          if (hdist > 10) c.wanderDir = Math.atan2(c.home.x - c.pos.x, c.home.z - c.pos.z) + (this.rand() - 0.5) * 0.8;
          else if (c.cohort > 0 && this.rand() < 0.65) {
            const cx = c.cohX / c.cohort - c.pos.x, cz = c.cohZ / c.cohort - c.pos.z;
            c.wanderDir = Math.atan2(cx, cz) + (this.rand() - 0.5) * 1.1;
          } else c.wanderDir = c.heading + (this.rand() - 0.5) * 2.4;
          if (d.flies && !d.soar && this.rand() < 0.28) c.flightTimer = 2.0 + this.rand() * 2.2;
        }
      } else if (c.state === 'alert') {
        want = 0;
        turn = toPlayer;
        c.alertAngle = wrapAngle(toPlayer - c.heading);
        turnSpeed = 6.2;
        if (d.flee && dist > d.flee * 1.75 && c.t > c.stateDur) { c.state = 'idle'; c.t = 0; c.stateDur = 2 + this.rand() * 2; }
        else if (d.flee && c.t > c.stateDur * 1.6 && dist < d.flee * 1.35) { c.state = 'flee'; c.t = 0; }
      } else if (c.state === 'wander') {
        want = d.walk * (0.85 + 0.15 * Math.sin(c.t * 0.9 + c.id));
        // Gentle meandering drift
        c.wanderDir += Math.sin(c.t * 0.85 + c.id * 1.7) * dt * 0.45;
        let sx = Math.sin(c.wanderDir), sz = Math.cos(c.wanderDir);
        // Pull back softly if drifting far from home
        const hdx = c.home.x - c.pos.x, hdz = c.home.z - c.pos.z;
        const hdist = Math.hypot(hdx, hdz);
        if (hdist > 11) {
          const hw = Math.min(1.6, (hdist - 11) * 0.22);
          sx += (hdx / hdist) * hw; sz += (hdz / hdist) * hw;
        }
        // Soft herd cohesion
        if (c.cohort > 0 && d.social) {
          const cx = c.cohX / c.cohort - c.pos.x, cz = c.cohZ / c.cohort - c.pos.z;
          const cd = Math.hypot(cx, cz) || 1;
          sx += (cx / cd) * 0.35; sz += (cz / cd) * 0.35;
        }
        // Separation from nearby creatures / trees / rocks
        sx += c.sepX * 0.9; sz += c.sepZ * 0.9;
        turn = Math.atan2(sx, sz);
        turnSpeed = 3.6;
        if (c.t > c.stateDur && c.flightTimer <= 0) {
          c.state = 'idle'; c.t = 0; c.stateDur = 1.8 + this.rand() * 3.8;
        }
      } else if (c.state === 'flee') {
        want = d.run;
        // Evasive weave + separation so fleeing animals don't stack in a single line
        const weave = Math.sin(c.t * 3.4 + c.id * 1.3) * 0.24;
        const fx = Math.sin(toPlayer + Math.PI + weave) + c.sepX * 0.45;
        const fz = Math.cos(toPlayer + Math.PI + weave) + c.sepZ * 0.45;
        turn = Math.atan2(fx, fz);
        if (dist > (d.flee || 8) * 2.15 && c.t > 2.2) {
          c.state = 'idle'; c.t = 0; c.stateDur = 2.5 + this.rand() * 2.5;
        }
      } else if (c.state === 'chase') {
        turn = toPlayer;
        if (c.sepX !== 0 || c.sepZ !== 0) {
          turn = Math.atan2(Math.sin(toPlayer) + c.sepX * 0.4, Math.cos(toPlayer) + c.sepZ * 0.4);
        }
        want = d.run;
        if (dist < d.r + 0.95) { want = 0; if (!c.cool) { c.state = 'windup'; c.t = 0; } }
        if (dist > (d.aggro || 6) * 2.1) { c.state = 'idle'; c.t = 0; c.stateDur = 2 + this.rand() * 2; }
      } else if (c.state === 'windup') {
        turn = toPlayer; want = 0;
        if (c.t > (d.windup || 0.55)) {
          if (dist < d.r + 1.35 && Math.abs(player.y - c.pos.y) < 1.9) this.events.push({ type: 'hurtPlayer', c, amount: d.damage });
          c.cool = 1.2; c.state = 'chase'; c.t = 0;
        }
      }

      if (d.flies) {
        if (c.flightTimer > 0) c.flightTimer = Math.max(0, c.flightTimer - dt);
        const target = c.state === 'flee' ? 5.5 : (c.flightTimer > 0 ? 2.6 + Math.sin(c.t * 1.4 + c.id) * 0.45 : 0);
        c.alt += (target - c.alt) * Math.min(1, dt * (target > c.alt ? 2.1 : 1.5));
        if (c.alt > 0.25 && c.state !== 'flee') want = Math.max(want, d.run * 0.48);
      }
    }

    // Keep land animals steered away from deep water
    turn = this._avoidWaterHeading(c, turn);

    const diff = wrapAngle(turn - c.heading);
    const maxStep = Math.min(1, dt * turnSpeed);
    const dHeading = diff * maxStep;
    c.heading = wrapAngle(c.heading + dHeading);
    c.turnRate = dt > 1e-4 ? Math.max(-5, Math.min(5, dHeading / dt)) : 0;

    // Smooth acceleration/deceleration
    const accel = want > c.speed ? (c.state === 'flee' || c.state === 'chase' ? 7.5 : 4.2) : 6.0;
    c.speed += (want - c.speed) * Math.min(1, dt * accel);
    if (c.speed < 0.01) c.speed = 0;

    const prevX = c.pos.x, prevZ = c.pos.z, prevY = c.pos.y;
    const prevGroundY = prevY - c.alt;
    c.vel.x = Math.sin(c.heading) * c.speed;
    c.vel.z = Math.cos(c.heading) * c.speed;
    let nx = Math.max(-WORLD_BOUND, Math.min(WORLD_BOUND, prevX + c.vel.x * dt));
    let nz = Math.max(-WORLD_BOUND, Math.min(WORLD_BOUND, prevZ + c.vel.z * dt));

    // Hard water boundary guard for non-flying creatures
    if (!d.flies && prevGroundY >= this.waterY) {
      const nextGY = this._groundY(nx, nz, prevGroundY);
      if (nextGY < this.waterY) {
        // Try axis-sliding along shoreline
        if (this._groundY(nx, prevZ, prevGroundY) >= this.waterY) nz = prevZ;
        else if (this._groundY(prevX, nz, prevGroundY) >= this.waterY) nx = prevX;
        else { nx = prevX; nz = prevZ; c.speed *= 0.25; }
        c.wanderDir = wrapAngle(c.heading + Math.PI * 0.75);
      }
    }

    c.pos.x = nx; c.pos.z = nz;
    if (this.collide && c.alt < 2.5) {
      const beforeX = c.pos.x, beforeZ = c.pos.z;
      this.collide(c.pos, c.vel);
      if (!Number.isFinite(c.pos.x) || !Number.isFinite(c.pos.z)) { c.pos.x = beforeX; c.pos.z = beforeZ; }
      const pushX = c.pos.x - beforeX, pushZ = c.pos.z - beforeZ;
      const pushed = Math.hypot(pushX, pushZ);
      if (pushed > 0.015) {
        // Smoothly deflect heading away from wall/building obstacle
        const away = Math.atan2(pushX, pushZ);
        const tangent = wrapAngle(away + (diff >= 0 ? Math.PI * 0.5 : -Math.PI * 0.5));
        c.heading = wrapAngle(c.heading + wrapAngle(tangent - c.heading) * Math.min(1, dt * 8));
        c.wanderDir = c.heading;
      }
    }

    c.pos.x = Math.max(-WORLD_BOUND, Math.min(WORLD_BOUND, finiteOr(c.pos.x, prevX)));
    c.pos.z = Math.max(-WORLD_BOUND, Math.min(WORLD_BOUND, finiteOr(c.pos.z, prevZ)));
    c.pos.y = this._groundY(c.pos.x, c.pos.z, prevGroundY) + finiteOr(c.alt, 0);

    // Smooth locomotion phase driving walk/trot/gallop/hop/flap animations
    const flying = d.flies && c.alt > 0.3;
    const strideFreq = flying ? (d.soar ? 3.8 : 16.5) : (c.speed * (3.25 / Math.max(0.35, d.h)));
    c.phase += dt * (strideFreq + (flying ? 0 : 0.001));
    if (c.phase > TAU * 64) c.phase -= TAU * 64;
  }
}

export function meleeTargets(sim, origin, heading, reach, arc, hit, out) {
  out.length = 0;
  for (const c of sim.list) {
    if (c.state === 'dead' || hit.has(c.id)) continue;
    const dx = c.pos.x - origin.x, dz = c.pos.z - origin.z, d = Math.hypot(dx, dz);
    if (d > reach + c.def.r || c.pos.y > origin.y + 2.3 || c.pos.y + c.def.h < origin.y - 0.4) continue;
    const a = Math.atan2(dx, dz) - heading;
    if (d > c.def.r + 0.4 && Math.abs(wrapAngle(a)) > arc) continue;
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
    const a = Math.atan2(dx, dz) - heading, off = Math.abs(wrapAngle(a));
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
