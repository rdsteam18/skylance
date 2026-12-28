// src/ui/InventoryUI.js — 24-slot bag screen, quick slots, crafting, and item details.
import { ITEMS, RECIPES } from '../game/Items.js';

const TABS = [['all', 'All'], ['weapon', 'Weapons'], ['tool', 'Tools'], ['food', 'Food'], ['material', 'Materials']];
const CSS = `
.bag{position:fixed;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;background:rgba(8,10,14,.78);color:#f4f1ea;font:13px/1.35 system-ui,sans-serif;
  padding:max(8px,env(safe-area-inset-top,0px)) max(10px,env(safe-area-inset-right,0px)) max(8px,env(safe-area-inset-bottom,0px)) max(10px,env(safe-area-inset-left,0px))}
.bag[hidden]{display:none}
.bag .win{width:min(720px,100%);max-height:100%;display:flex;flex-direction:column;gap:8px;background:#1b2028;border:1px solid #ffffff22;border-radius:14px;padding:10px;box-sizing:border-box}
.bag button{background:#2a313c;color:inherit;border:1.5px solid #ffffff22;border-radius:8px;font:inherit;cursor:pointer;touch-action:manipulation}
.bag button:disabled{opacity:.4}
.bag .head{display:flex;gap:6px;flex-wrap:wrap}.bag .head button{padding:6px 10px}.bag .head .x{margin-left:auto}
.bag button.sel{border-color:#e9b949;background:#4a4128}
.bag .body{display:flex;gap:10px;min-height:0;flex:1}
.bag .grid{flex:1;display:grid;grid-template-columns:repeat(auto-fill,minmax(62px,1fr));grid-auto-rows:56px;gap:6px;overflow:auto;align-content:start}
.bag .cell{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:2px;overflow:hidden}
.bag .cell b{font-size:15px}.bag .cell span{font-size:9px;opacity:.8;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}
.bag i{position:absolute;right:4px;top:2px;font-style:normal;font-size:10px;color:#e9b949}
.bag .side{width:210px;overflow:auto;display:flex;flex-direction:column;gap:6px}.bag .side button{padding:7px;text-align:left}
.bag .row{display:flex;gap:4px}.bag .row button{flex:1;text-align:center}
`;

export class InventoryUI {
  constructor(game, { getPosition, onEquip, parent = document.body } = {}) {
    this.game = game; this.getPosition = getPosition; this.onEquip = onEquip;
    this.tab = 'all'; this.selected = null; this.equipped = 'sabres';
    const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
    this.el = document.createElement('div'); this.el.className = 'bag'; this.el.hidden = true;
    parent.append(this.el);
    game.inv.onChange = () => this.render();
    this.render();
  }

  get open() { return !this.el.hidden; }
  toggle(force) { this.el.hidden = force === undefined ? !this.el.hidden : !force; if (this.open) this.render(); }

  use(id) {
    const def = ITEMS[id];
    if (!def || !this.game.inv.has(id)) return;
    if (def.type === 'food') this.game.eat(id);
    else if (def.type !== 'material') this.onEquip?.(id);
    this.render();
  }

  setEquipped(id) { this.equipped = id; this.render(); }

  _cell(id, n, cls, click) {
    const b = document.createElement('button');
    b.className = cls;
    if (id) b.innerHTML = `<b>${ITEMS[id].icon}</b><span>${ITEMS[id].name}</span>${n > 1 || ITEMS[id].stack ? `<i>${n}</i>` : ''}`;
    b.addEventListener('click', click);
    return b;
  }

  render() {
    if (!this.open) return;
    const inv = this.game.inv;
    const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    const button = (text, fn, cls = '', off = false) => { const b = make('button', cls, text); b.disabled = off; b.addEventListener('click', fn); return b; };
    const head = make('div', 'head');
    TABS.forEach(([id, name]) => head.append(button(name, () => { this.tab = id; this.render(); }, this.tab === id ? 'sel' : '')));
    head.append(button('Close', () => this.toggle(false), 'x'));
    const grid = make('div', 'grid');
    const shown = inv.slots.filter((s) => s && ITEMS[s.id] && (this.tab === 'all' || ITEMS[s.id].type === this.tab));
    shown.forEach((s) => grid.append(this._cell(s.id, s.n, `cell${this.selected === s.id ? ' sel' : ''}`, () => { this.selected = s.id; this.render(); })));
    const side = make('div', 'side');
    const id = this.selected && inv.has(this.selected) ? this.selected : null;
    if (id) {
      const def = ITEMS[id];
      side.append(make('strong', '', `${def.name} x${inv.count(id)}`));
      if (def.info) side.append(make('div', '', def.info));
      if (def.heal) side.append(make('div', '', `Restores ${def.heal} health`));
      if (def.type !== 'material') {
        side.append(button(def.type === 'food' ? 'Eat' : 'Equip', () => this.use(id)));
        side.append(make('div', '', 'Put in quick slot'));
        const row = make('div', 'row');
        inv.quick.forEach((q, i) => row.append(button(String(i + 1), () => inv.assign(i, id), q === id ? 'sel' : '')));
        side.append(row);
      }
      if (def.type === 'food' || def.type === 'material') side.append(button('Throw away one', () => inv.remove(id, 1)));
    } else side.append(make('div', '', 'Tap an item to see it.'));
    side.append(make('strong', '', 'Make'));
    const fire = this.game.nearFire(this.getPosition());
    RECIPES.forEach((r, i) => {
      const need = Object.entries(r.need).map(([k, n]) => `${n} ${ITEMS[k].name.toLowerCase()}`).join(' + ');
      side.append(button(`${r.name}: ${need}${r.fire ? ' (near fire)' : ''}`, () => { this.game.craft(i, this.getPosition()); this.render(); }, '', !inv.canCraft(r, fire)));
    });
    const body = make('div', 'body'); body.append(grid, side);
    const win = make('div', 'win'); win.append(head, body);
    this.el.replaceChildren(win);
  }
}
