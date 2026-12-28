// src/game/Items.js — item table and inventory rules. Pure logic.
export const ITEMS = {
  sabres:  { name: 'Twin sabres', type: 'weapon', icon: 'SB' }, fists: { name: 'Fists', type: 'weapon', icon: 'FS' },
  sword:   { name: 'Long sword', type: 'weapon', icon: 'SW' }, spear: { name: 'Spear', type: 'weapon', icon: 'SP' },
  hammer:  { name: 'War hammer', type: 'weapon', icon: 'HM' }, bow: { name: 'Bow', type: 'weapon', icon: 'BW' },
  axe:     { name: 'Axe', type: 'tool', icon: 'AX', info: 'Cuts trees for wood' },
  pickaxe: { name: 'Pickaxe', type: 'tool', icon: 'PX', info: 'Breaks rocks for stone' },
  torch:   { name: 'Torch', type: 'tool', icon: 'TC', info: 'Lights your way' },
  rawMeat:    { name: 'Raw meat', type: 'food', icon: 'RM', stack: 20, heal: 6, info: 'Cook it for more health' },
  rawChicken: { name: 'Raw chicken', type: 'food', icon: 'RC', stack: 20, heal: 4, info: 'Cook it for more health' },
  roast:      { name: 'Roast meat', type: 'food', icon: 'RO', stack: 20, heal: 35 },
  chicken:    { name: 'Roast chicken', type: 'food', icon: 'CH', stack: 20, heal: 25 },
  potion:     { name: 'Health potion', type: 'food', icon: 'HP', stack: 10, heal: 60 },
  arrows:  { name: 'Arrows', type: 'material', icon: 'AR', stack: 99 }, wood: { name: 'Wood', type: 'material', icon: 'WD', stack: 99 },
  stone:   { name: 'Stone', type: 'material', icon: 'ST', stack: 99 }, hide: { name: 'Hide', type: 'material', icon: 'HD', stack: 50 },
  feather: { name: 'Feather', type: 'material', icon: 'FT', stack: 50 }, fang: { name: 'Fang', type: 'material', icon: 'FG', stack: 50 },
  gel:     { name: 'Slime gel', type: 'material', icon: 'GL', stack: 50 }, crystal: { name: 'Crystal', type: 'material', icon: 'CR', stack: 50 },
};

export const RECIPES = [
  { name: 'Roast meat', need: { rawMeat: 1 }, gives: ['roast', 1], fire: true },
  { name: 'Roast chicken', need: { rawChicken: 1 }, gives: ['chicken', 1], fire: true },
  { name: '5 arrows', need: { wood: 1, feather: 1 }, gives: ['arrows', 5] },
  { name: 'Health potion', need: { gel: 2, crystal: 1 }, gives: ['potion', 1] },
];

export class Inventory {
  constructor(size = 24) {
    this.slots = Array(size).fill(null);
    this.quick = [null, null, null, null];
    this.onChange = null;
  }

  count(id) { return this.slots.reduce((s, v) => s + (v && v.id === id ? v.n : 0), 0); }
  has(id) { return this.count(id) > 0; }

  add(id, n = 1) {
    const def = ITEMS[id];
    if (!def) return n;
    const max = def.stack || 1;
    if (max === 1 && this.has(id)) return 0;
    for (const s of this.slots) {
      if (n && s && s.id === id && s.n < max) { const k = Math.min(n, max - s.n); s.n += k; n -= k; }
    }
    for (let i = 0; i < this.slots.length && n; i++) {
      if (!this.slots[i]) { const k = Math.min(n, max); this.slots[i] = { id, n: k }; n -= k; }
    }
    this._changed();
    return n;
  }

  remove(id, n = 1) {
    if (this.count(id) < n) return false;
    for (let i = this.slots.length - 1; i >= 0 && n; i--) {
      const s = this.slots[i];
      if (!s || s.id !== id) continue;
      const k = Math.min(n, s.n);
      s.n -= k; n -= k;
      if (!s.n) this.slots[i] = null;
    }
    this._changed();
    return true;
  }

  canCraft(r, nearFire) { return (!r.fire || nearFire) && Object.entries(r.need).every(([id, n]) => this.count(id) >= n); }

  craft(r, nearFire) {
    if (!this.canCraft(r, nearFire)) return false;
    const backup = this.slots.map((s) => s && { ...s });
    for (const [id, n] of Object.entries(r.need)) this.remove(id, n);
    if (this.add(r.gives[0], r.gives[1])) { this.slots = backup; this._changed(); return false; }
    return true;
  }

  assign(slot, id) {
    this.quick = this.quick.map((q) => (q === id ? null : q));
    this.quick[slot] = id;
    this._changed();
  }

  bestFood(missing) {
    const foods = this.slots.filter((s) => s && ITEMS[s.id].type === 'food').map((s) => s.id);
    foods.sort((a, b) => ITEMS[a].heal - ITEMS[b].heal);
    return foods.find((id) => ITEMS[id].heal >= missing) || foods.pop() || null;
  }

  serialize() { return { slots: this.slots, quick: this.quick }; }
  load(data) {
    if (!data || !Array.isArray(data.slots)) return false;
    this.slots = this.slots.map((_, i) => (data.slots[i] && ITEMS[data.slots[i].id] ? { ...data.slots[i] } : null));
    this.quick = this.quick.map((_, i) => (ITEMS[data.quick?.[i]] ? data.quick[i] : null));
    this._changed();
    return true;
  }

  _changed() { if (this.onChange) this.onChange(); }
}
