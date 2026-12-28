// src/game/Survival.js — health, combat hits, loot, eating, crafting and saving. Pure logic.
import { Inventory, ITEMS, RECIPES } from './Items.js';
import { meleeTargets, segmentTarget } from '../creatures/CreatureSim.js';

export const FIRES = [[2.6, -74.6], [-8, 8]];
export const RACK = [7.0, -69];

const START = [['sabres', 1], ['fists', 1], ['sword', 1], ['bow', 1], ['axe', 1], ['pickaxe', 1], ['torch', 1], ['arrows', 20], ['roast', 3]];

export class Survival {
  constructor() {
    this.inv = new Inventory();
    this.hp = 100; this.dead = 0;
    this.messages = [];
    this.target = null; this.targetTime = 0;
    this._swingKey = ''; this._swingTime = 0; this._hit = new Set(); this._out = [];
    for (const [id, n] of START) this.inv.add(id, n);
    ['sabres', 'sword', 'bow', 'roast'].forEach((id, i) => this.inv.assign(i, id));
  }

  say(text) { this.messages.push(text); if (this.messages.length > 4) this.messages.shift(); }

  nearFire(p) { return FIRES.some(([x, z]) => Math.hypot(p.x - x, p.z - z) < 2.6 && p.y < 1.5); }
  nearRack(p) { return Math.hypot(p.x - RACK[0], p.z - RACK[1]) < 2 && p.y < 1.5; }

  takeRack() {
    const got = ['spear', 'hammer'].filter((id) => !this.inv.has(id));
    got.forEach((id) => this.inv.add(id));
    const need = 20 - this.inv.count('arrows');
    if (need > 0) this.inv.add('arrows', need);
    this.say(got.length ? `Took ${got.map((id) => ITEMS[id].name).join(' and ')}` : 'Arrows refilled');
  }

  eat(id) {
    const def = ITEMS[id];
    if (!def || def.type !== 'food') return false;
    if (this.hp >= 100) { this.say('Health is already full'); return false; }
    if (!this.inv.remove(id, 1)) return false;
    this.hp = Math.min(100, this.hp + def.heal);
    this.say(`Ate ${def.name}, +${def.heal} health`);
    return true;
  }

  eatBest() {
    const id = this.inv.bestFood(100 - this.hp);
    if (!id) { this.say('No food. Hunt an animal first'); return false; }
    return this.eat(id);
  }

  craft(i, pos) {
    const r = RECIPES[i], ok = this.inv.craft(r, this.nearFire(pos));
    this.say(ok ? `Made ${r.name}` : r.fire && !this.nearFire(pos) ? 'Stand near a fire to cook' : 'Not enough materials');
    return ok;
  }

  melee(sim, pos, swing) {
    if (!swing) { this._swingKey = ''; return 0; }
    if (swing.key !== this._swingKey || swing.k < this._swingTime) { this._swingKey = swing.key; this._hit.clear(); }
    this._swingTime = swing.k;
    if (swing.k < 0.35 || swing.k > 0.72) return 0;
    const list = meleeTargets(sim, pos, swing.heading, swing.reach, swing.spin ? Math.PI : 1.15, this._hit, this._out);
    let n = 0;
    for (const c of list) {
      this._hit.add(c.id);
      if (sim.damage(c, swing.damage, swing.weapon, pos)) { this.target = c; this.targetTime = 4; n++; }
    }
    return n;
  }

  arrow(sim, from, to, damage) {
    const c = segmentTarget(sim, from, to);
    if (!c || c.def.still) return false;
    sim.damage(c, damage, 'bow', from);
    this.target = c; this.targetTime = 4;
    return true;
  }

  handle(sim, defence, onDrop) {
    for (const e of sim.events) {
      if (e.type === 'hurtPlayer' && !defence.rolling && !this.dead) {
        const blocked = defence.guarding && defence.facing(e.c);
        const amount = blocked ? Math.ceil(e.amount * 0.2) : e.amount;
        this.hp = Math.max(0, this.hp - amount);
        this.say(blocked ? `Blocked, -${amount}` : `${e.c.def.name} hit you, -${amount}`);
        if (!this.hp) { this.dead = 2; this.say('You fell. Waking up at home'); }
      } else if (e.type === 'death') {
        let i = 0;
        for (const [id, n] of Object.entries(e.drops)) {
          onDrop(id, n, { x: e.c.pos.x + Math.cos(i * 2.1) * 0.55, y: e.c.pos.y - e.c.alt, z: e.c.pos.z + Math.sin(i * 2.1) * 0.55 });
          i++;
        }
      } else if (e.type === 'needTool') this.say(`You need the ${ITEMS[e.tool].name.toLowerCase()} for this`);
    }
    sim.events.length = 0;
  }

  update(dt) {
    this.targetTime = Math.max(0, this.targetTime - dt);
    if (this.dead) {
      this.dead -= dt;
      if (this.dead <= 0) { this.dead = 0; this.hp = 100; return true; }
    }
    return false;
  }

  pickup(id, n) {
    const left = this.inv.add(id, n);
    this.say(left ? 'Bag is full' : `+${n} ${ITEMS[id].name}`);
    return left;
  }

  save(storage) { try { storage.setItem('kestrelSave', JSON.stringify({ hp: this.hp, inv: this.inv.serialize() })); } catch {} }
  load(storage) {
    try {
      const d = JSON.parse(storage.getItem('kestrelSave'));
      if (d && this.inv.load(d.inv)) this.hp = Math.min(100, Math.max(1, d.hp || 100));
    } catch {}
  }
}
