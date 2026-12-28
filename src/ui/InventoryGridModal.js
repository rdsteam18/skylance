// src/ui/InventoryGridModal.js — Dark-slate tactical 8x5 (40-slot) Inventory Modal & 5-slot Hotbar.
// ZERO external URLs, zero THREE.PointLights.

const STORAGE_KEY = 'skylanceGridInv'
const COLS = 8
const ROWS = 5
const MAX_SLOTS = COLS * ROWS // 40
const STYLE_ID = 'skylance-grid-inv-style'

const WEAPON_IDS = new Set(['twin_blades', 'greatsword', 'crossbow', 'pickaxe'])
const FOOD_IDS = ['meat', 'stew']
const POTION_IDS = ['hp_potion', 'stamina_elixir']

const HOTBAR_SLOTS = [
  { key: 1, type: 'weapon', id: 'twin_blades', label: 'Twin Blades' },
  { key: 2, type: 'weapon', id: 'greatsword', label: 'Greatsword' },
  { key: 3, type: 'weapon', id: 'crossbow', label: 'Crossbow' },
  { key: 4, type: 'food', ids: FOOD_IDS, label: 'Food' },
  { key: 5, type: 'potion', ids: POTION_IDS, label: 'Potion' },
]

// Map our grid weapon IDs to WeaponManager IDs safely
const WEAPON_MANAGER_MAP = {
  twin_blades: ['sabres', 'twin_blades', 'blades', 0],
  greatsword: ['greatsword', 'sword', 1],
  crossbow: ['crossbow', 'bow', 2],
  pickaxe: ['pickaxe', 'pick', 3],
}

export const ITEM_DEFS = {
  // Weapons
  twin_blades: {
    id: 'twin_blades',
    name: 'Twin Vorpal Blades',
    category: 'Weapon',
    stat: '+28 ATK · Dual Fast',
    maxStack: 1,
    action: 'Equip',
  },
  greatsword: {
    id: 'greatsword',
    name: 'Royal Greatsword',
    category: 'Weapon',
    stat: '+46 ATK · Heavy Cleave',
    maxStack: 1,
    action: 'Equip',
  },
  crossbow: {
    id: 'crossbow',
    name: 'Frontier Crossbow',
    category: 'Weapon',
    stat: '+34 RNG · Bolt Shot',
    maxStack: 1,
    action: 'Equip',
  },
  pickaxe: {
    id: 'pickaxe',
    name: 'Mining Pick',
    category: 'Weapon / Tool',
    stat: '+14 ATK · Ore Harvest',
    maxStack: 1,
    action: 'Equip',
  },
  // Food & Potions
  meat: {
    id: 'meat',
    name: 'Roasted Meat',
    category: 'Food',
    stat: '+35 HP',
    heal: 35,
    maxStack: 20,
    action: 'Use',
  },
  stew: {
    id: 'stew',
    name: 'Vorpal Stew',
    category: 'Food',
    stat: '+75 HP',
    heal: 75,
    maxStack: 10,
    action: 'Use',
  },
  hp_potion: {
    id: 'hp_potion',
    name: 'Crimson Health Potion',
    category: 'Potion',
    stat: '+100 HP',
    heal: 100,
    maxStack: 15,
    action: 'Use',
  },
  stamina_elixir: {
    id: 'stamina_elixir',
    name: 'Azure Stamina Elixir',
    category: 'Potion',
    stat: '+100% Stamina',
    stamina: 100,
    maxStack: 15,
    action: 'Use',
  },
  // Quest & Loot
  vorpal_core: {
    id: 'vorpal_core',
    name: 'Vorpal Core',
    category: 'Quest Relic',
    stat: 'Radiant Boss Essence',
    maxStack: 99,
    action: null,
  },
  tide_key: {
    id: 'tide_key',
    name: 'Tide Key',
    category: 'Quest Item',
    stat: 'Unlocks Coastal Gate',
    maxStack: 1,
    action: null,
  },
  pelt: {
    id: 'pelt',
    name: 'Beast Pelt',
    category: 'Loot',
    stat: 'Trade & Crafting Material',
    maxStack: 99,
    action: null,
  },
  tome: {
    id: 'tome',
    name: 'Arcane Tome',
    category: 'Quest / Lore',
    stat: 'Ancient Rail Inscriptions',
    maxStack: 10,
    action: null,
  },
}

const DEFAULT_ITEMS = [
  { id: 'twin_blades', n: 1 },
  { id: 'greatsword', n: 1 },
  { id: 'crossbow', n: 1 },
  { id: 'pickaxe', n: 1 },
  { id: 'meat', n: 5 },
  { id: 'stew', n: 2 },
  { id: 'hp_potion', n: 3 },
  { id: 'stamina_elixir', n: 2 },
  { id: 'pelt', n: 4 },
  { id: 'tome', n: 1 },
]

// Crisp inline white vector SVG icons (24x24 viewBox, zero external URLs)
const ICONS = {
  twin_blades: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M19 3L7 15l-2 4 4-2L21 5l-2-2z"/>
    <path d="M5 3l12 12 2 4-4-2L3 5l2-2z"/>
    <path d="M6 14l4 4M18 14l-4 4"/>
  </svg>`,
  greatsword: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 2l2.6 3.2V14h-5.2V5.2L12 2z"/>
    <path d="M6.5 14h11"/>
    <path d="M12 14v5"/>
    <circle cx="12" cy="20.5" r="1.4" fill="currentColor" stroke="none"/>
  </svg>`,
  crossbow: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4 9c4.5-4.5 11.5-4.5 16 0"/>
    <path d="M4 9l8 4 8-4"/>
    <path d="M12 3v18"/>
    <path d="M9.5 5.5L12 3l2.5 2.5"/>
    <path d="M9 19h6"/>
  </svg>`,
  pickaxe: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M5 7c4.5-3.2 9.5-3.2 14 0"/>
    <path d="M12 5.2L12 21"/>
    <path d="M9.2 6.8L12 4.5l2.8 2.3"/>
  </svg>`,
  meat: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <ellipse cx="13.5" cy="10.5" rx="6.2" ry="4.8" transform="rotate(-32 13.5 10.5)"/>
    <circle cx="13.8" cy="10.2" r="1.6"/>
    <path d="M8.5 14.5L5.2 17.8"/>
    <circle cx="4.3" cy="17.2" r="1.1"/>
    <circle cx="5.9" cy="18.8" r="1.1"/>
  </svg>`,
  stew: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4 11h16c0 5-3.3 8.5-8 8.5S4 16 4 11z"/>
    <path d="M2.5 11h19"/>
    <path d="M8 7.5c0-1.2 1-1.2 1-2.5M12 7.5c0-1.2 1-1.2 1-2.5M16 7.5c0-1.2 1-1.2 1-2.5"/>
  </svg>`,
  hp_potion: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M9.5 3h5M10 3v4.5L5.8 14a5.2 5.2 0 0 0 4.5 7h3.4a5.2 5.2 0 0 0 4.5-7L14 7.5V3"/>
    <path d="M7.6 15.2h8.8"/>
    <path d="M12 13.2v4M10 15.2h4"/>
  </svg>`,
  stamina_elixir: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M9 3h6M10 3v4l-3.8 5.4A5.8 5.8 0 0 0 11 21h2a5.8 5.8 0 0 0 4.8-8.6L14 7V3"/>
    <path d="M12.7 10.5L10.3 15h3.4l-2.4 4.2"/>
  </svg>`,
  vorpal_core: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <polygon points="12 2.5 19.5 8 19.5 16 12 21.5 4.5 16 4.5 8"/>
    <polygon points="12 7 15.5 12 12 17 8.5 12"/>
    <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none"/>
  </svg>`,
  tide_key: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="7.5" cy="12" r="4"/>
    <path d="M11.5 12H21"/>
    <path d="M17.5 12v3.5M20.5 12v2.5"/>
  </svg>`,
  pelt: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M7 4c2 1.2 8 1.2 10 0l2.2 3.8-2.4 2.4L19 16.5l-3.5 3.2-3.5-1.4-3.5 1.4L5 16.5l2.2-6.3L4.8 7.8z"/>
    <path d="M12 7v8"/>
  </svg>`,
  tome: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H19v16H7.5A2.5 2.5 0 0 0 5 20.5z"/>
    <path d="M5 20.5A2.5 2.5 0 0 0 7.5 23H19v-5"/>
    <path d="M9.5 7.5h6M9.5 11.5h4.5"/>
  </svg>`,
}

const CSS = `
.sk-inv-backdrop{
  position:fixed;inset:0;z-index:68;
  display:flex;align-items:center;justify-content:center;
  background:rgba(9,13,18,.76);
  backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);
  padding:max(12px,env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px)) max(12px,env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px));
  font:13px/1.35 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;
  color:#e6edf3;
}
.sk-inv-backdrop[hidden]{display:none}
.sk-inv-modal{
  position:relative;
  width:min(680px,100%);
  max-height:92vh;
  display:flex;flex-direction:column;gap:12px;
  background:#161b22;
  border:1px solid #2d3540;
  border-radius:10px;
  padding:16px;
  box-sizing:border-box;
  box-shadow:0 24px 64px rgba(0,0,0,.68),inset 0 1px 0 rgba(255,255,255,.04);
}
.sk-inv-head{
  display:flex;align-items:center;gap:12px;
  padding-bottom:10px;
  border-bottom:1px solid #2d3540;
}
.sk-inv-title{
  margin:0;
  font-size:18px;font-weight:700;letter-spacing:.6px;
  color:#eab308;
  text-transform:uppercase;
}
.sk-inv-count{
  margin-left:auto;
  font-size:12px;font-weight:600;
  color:#9da7b3;
  background:#0d1117;
  border:1px solid #2d3540;
  padding:4px 10px;border-radius:6px;
  font-variant-numeric:tabular-nums;
}
.sk-inv-close{
  width:32px;height:32px;
  display:inline-flex;align-items:center;justify-content:center;
  background:#0d1117;color:#e6edf3;
  border:1px solid #2d3540;border-radius:6px;
  font-size:18px;line-height:1;cursor:pointer;
  transition:border-color .14s,color .14s;
}
.sk-inv-close:hover{border-color:#eab308;color:#eab308}
.sk-inv-grid{
  display:grid;
  grid-template-columns:repeat(8,minmax(0,1fr));
  gap:7px;
}
@media(max-width:560px){
  .sk-inv-grid{gap:4px}
}
.sk-inv-cell{
  position:relative;
  aspect-ratio:1/1;
  display:flex;align-items:center;justify-content:center;
  padding:0;
  background:#11161d;
  border:1px solid rgba(45,53,64,.55);
  border-radius:4px;
  color:#f8fafc;
  cursor:pointer;
  transition:background .12s,border-color .12s,transform .1s;
  --b:#2d3540;
  background-image:
    linear-gradient(var(--b),var(--b)),
    linear-gradient(var(--b),var(--b)),
    linear-gradient(var(--b),var(--b)),
    linear-gradient(var(--b),var(--b)),
    linear-gradient(var(--b),var(--b)),
    linear-gradient(var(--b),var(--b)),
    linear-gradient(var(--b),var(--b)),
    linear-gradient(var(--b),var(--b));
  background-repeat:no-repeat;
  background-size:9px 2px,2px 9px,9px 2px,2px 9px,9px 2px,2px 9px,9px 2px,2px 9px;
  background-position:left top,left top,right top,right top,left bottom,left bottom,right bottom,right bottom;
}
.sk-inv-cell:hover{
  background-color:#1c232d;
  --b:#6e7681;
}
.sk-inv-cell.filled:hover{
  --b:#eab308;
  border-color:rgba(234,179,8,.35);
}
.sk-inv-cell.selected{
  background-color:#1f242c;
  --b:#eab308;
  border-color:#eab308;
  box-shadow:0 0 0 1px rgba(234,179,8,.35),inset 0 0 14px rgba(234,179,8,.1);
}
.sk-inv-cell.equipped::after{
  content:'E';
  position:absolute;left:4px;top:3px;
  font-size:9px;font-weight:800;line-height:1;
  color:#161b22;background:#eab308;
  padding:1px 3px;border-radius:2px;
}
.sk-inv-cell svg{
  width:56%;height:56%;
  color:#f8fafc;
  pointer-events:none;
  filter:drop-shadow(0 1px 2px rgba(0,0,0,.55));
}
.sk-inv-qty{
  position:absolute;right:4px;bottom:2px;
  font-size:10px;font-weight:700;line-height:1;
  color:#eab308;
  font-variant-numeric:tabular-nums;
  text-shadow:0 1px 2px #000;
  pointer-events:none;
}
.sk-inv-tip{
  display:flex;align-items:center;justify-content:space-between;gap:12px;
  min-height:56px;
  padding:10px 12px;
  background:#0d1117;
  border:1px solid #2d3540;
  border-radius:6px;
  flex-wrap:wrap;
}
.sk-inv-tip-main{display:flex;align-items:center;gap:10px;min-width:0;flex:1}
.sk-inv-tip-icon{
  width:38px;height:38px;flex-shrink:0;
  display:flex;align-items:center;justify-content:center;
  background:#161b22;border:1px solid #2d3540;border-radius:5px;
  color:#f8fafc;
}
.sk-inv-tip-icon svg{width:24px;height:24px}
.sk-inv-tip-info{display:flex;flex-direction:column;gap:2px;min-width:0}
.sk-inv-tip-name{
  font-size:14px;font-weight:700;color:#f8fafc;
  display:flex;align-items:center;gap:7px;flex-wrap:wrap;
}
.sk-inv-tip-stack{font-size:12px;font-weight:600;color:#eab308}
.sk-inv-tip-meta{font-size:11px;color:#9da7b3}
.sk-inv-tip-stat{color:#c9d1d9;font-weight:600}
.sk-inv-tip-empty{font-size:12px;color:#7d8590;font-style:italic}
.sk-inv-actions{display:flex;align-items:center;gap:6px;flex-shrink:0}
.sk-inv-btn{
  padding:6px 12px;border-radius:5px;
  font:600 12px/1.2 system-ui,sans-serif;
  cursor:pointer;
  border:1px solid #2d3540;
  background:#1f242c;color:#e6edf3;
  transition:border-color .12s,background .12s,color .12s;
}
.sk-inv-btn:hover{border-color:#8b949e;background:#262d36}
.sk-inv-btn.primary{
  background:#eab308;color:#11161d;border-color:#eab308;font-weight:700;
}
.sk-inv-btn.primary:hover{background:#facc15;border-color:#facc15}
.sk-inv-btn.danger:hover{border-color:#f85149;color:#ff7b72}

/* Bottom-Center 5-Slot Hotbar */
.sk-hotbar{
  position:fixed;
  left:50%;bottom:max(14px,env(safe-area-inset-bottom,0px));
  transform:translateX(-50%);
  z-index:45;
  display:flex;align-items:center;gap:6px;
  padding:6px;
  background:rgba(22,27,34,.88);
  backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);
  border:1px solid #2d3540;
  border-radius:8px;
  box-shadow:0 10px 28px rgba(0,0,0,.5);
  pointer-events:auto;
  user-select:none;
}
.sk-hotbar[hidden]{display:none}
.sk-hb-slot{
  position:relative;
  width:50px;height:50px;
  display:flex;align-items:center;justify-content:center;
  padding:0;
  background:#11161d;
  border:1.5px solid #2d3540;
  border-radius:6px;
  color:#f8fafc;
  cursor:pointer;
  transition:border-color .12s,background .12s,transform .1s;
}
.sk-hb-slot:hover{border-color:#6e7681;background:#1c232d}
.sk-hb-slot.active{
  border-color:#eab308;
  background:#1f242c;
  box-shadow:0 0 12px rgba(234,179,8,.28),inset 0 0 10px rgba(234,179,8,.1);
}
.sk-hb-slot.empty{opacity:.42}
.sk-hb-slot svg{width:26px;height:26px;pointer-events:none;color:#f8fafc}
.sk-hb-key{
  position:absolute;left:4px;top:2px;
  font-size:10px;font-weight:700;line-height:1;
  color:#9da7b3;font-variant-numeric:tabular-nums;
  pointer-events:none;
}
.sk-hb-slot.active .sk-hb-key{color:#eab308}
.sk-hb-qty{
  position:absolute;right:4px;bottom:2px;
  font-size:10px;font-weight:700;line-height:1;
  color:#eab308;font-variant-numeric:tabular-nums;
  text-shadow:0 1px 2px #000;
  pointer-events:none;
}
@media(max-width:480px){
  .sk-hb-slot{width:44px;height:44px}
  .sk-hb-slot svg{width:22px;height:22px}
}
`

function ensureStyles() {
  if (typeof document === 'undefined') return
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = CSS
  document.head.append(style)
}

export class InventoryGridModal {
  constructor(game, { parent = document.body } = {}) {
    this.game = game || {}
    this.parent = parent || document.body
    this.maxSlots = MAX_SLOTS
    this.slots = new Array(MAX_SLOTS).fill(null)
    this.isOpen = false
    this.selectedIndex = -1
    this.equippedWeapon = 'twin_blades'
    this.activeHotbarSlot = 1
    this._disposed = false
    this._ac = new AbortController()

    ensureStyles()
    this._load()
    this._buildDOM()
    this._bindEvents()
    this._renderGrid()
    this._renderTooltip()
    this._renderHotbar()
  }

  _buildDOM() {
    // Modal backdrop + dialog
    const backdrop = document.createElement('div')
    backdrop.className = 'sk-inv-backdrop'
    backdrop.hidden = true
    backdrop.setAttribute('role', 'dialog')
    backdrop.setAttribute('aria-modal', 'true')
    backdrop.setAttribute('aria-label', 'Inventory')

    const modal = document.createElement('div')
    modal.className = 'sk-inv-modal'

    const head = document.createElement('div')
    head.className = 'sk-inv-head'

    const title = document.createElement('h2')
    title.className = 'sk-inv-title'
    title.textContent = 'Inventory'

    this._countEl = document.createElement('span')
    this._countEl.className = 'sk-inv-count'

    const closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.className = 'sk-inv-close'
    closeBtn.setAttribute('aria-label', 'Close inventory')
    closeBtn.textContent = '×'
    closeBtn.addEventListener('click', () => this.close())

    head.append(title, this._countEl, closeBtn)

    this._gridEl = document.createElement('div')
    this._gridEl.className = 'sk-inv-grid'

    this._cellEls = []
    for (let i = 0; i < MAX_SLOTS; i++) {
      const cell = document.createElement('button')
      cell.type = 'button'
      cell.className = 'sk-inv-cell'
      cell.dataset.slot = String(i)
      cell.setAttribute('aria-label', `Slot ${i + 1}`)
      cell.addEventListener('click', () => {
        this.selectedIndex = i
        this._renderGrid()
        this._renderTooltip()
      })
      cell.addEventListener('dblclick', () => {
        if (this.slots[i]) this._primaryAction(i)
      })
      cell.addEventListener('pointerenter', () => {
        if (this.selectedIndex < 0 && this.slots[i]) this._renderTooltip(i)
      })
      cell.addEventListener('pointerleave', () => {
        if (this.selectedIndex < 0) this._renderTooltip(-1)
      })
      this._cellEls.push(cell)
      this._gridEl.append(cell)
    }

    this._tipEl = document.createElement('div')
    this._tipEl.className = 'sk-inv-tip'

    modal.append(head, this._gridEl, this._tipEl)
    backdrop.append(modal)
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) this.close()
    })

    // Bottom-center 5-slot hotbar
    const hotbar = document.createElement('div')
    hotbar.className = 'sk-hotbar'
    hotbar.setAttribute('role', 'toolbar')
    hotbar.setAttribute('aria-label', 'Hotbar')

    this._hbEls = []
    for (const def of HOTBAR_SLOTS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'sk-hb-slot'
      btn.dataset.hotbar = String(def.key)
      btn.title = `[${def.key}] ${def.label}`
      btn.addEventListener('click', () => this.selectHotbar(def.key))
      this._hbEls.push(btn)
      hotbar.append(btn)
    }

    this.el = backdrop
    this.hotbarEl = hotbar
    this.parent.append(backdrop, hotbar)
  }

  _bindEvents() {
    const signal = this._ac.signal
    window.addEventListener(
      'keydown',
      (e) => {
        if (this._disposed) return
        const tag = e.target?.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return

        if (e.code === 'Escape' && this.isOpen) {
          e.preventDefault()
          this.close()
          return
        }
        if (e.code === 'KeyI' || e.code === 'Tab') {
          if (e.code === 'Tab' && !this.isOpen) return // don't hijack Tab unless closing? allow I always
          if (e.code === 'KeyI') {
            e.preventDefault()
            this.toggle()
          }
          return
        }
        if (!this.isOpen && !this._isModalOrPhotoBlocking()) {
          if (e.code === 'Digit1') this.selectHotbar(1)
          else if (e.code === 'Digit2') this.selectHotbar(2)
          else if (e.code === 'Digit3') this.selectHotbar(3)
          else if (e.code === 'Digit4') this.selectHotbar(4)
          else if (e.code === 'Digit5') this.selectHotbar(5)
        }
      },
      { signal },
    )
  }

  _load() {
    let loaded = false
    try {
      const raw = globalThis.localStorage?.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.slots) ? parsed.slots : null
        if (arr) {
          this.slots = new Array(MAX_SLOTS).fill(null)
          for (let i = 0; i < MAX_SLOTS && i < arr.length; i++) {
            const s = arr[i]
            if (s && typeof s.id === 'string' && ITEM_DEFS[s.id] && Number(s.n) > 0) {
              this.slots[i] = { id: s.id, n: Math.floor(Number(s.n)) }
            }
          }
          if (parsed?.equippedWeapon && WEAPON_IDS.has(parsed.equippedWeapon)) {
            this.equippedWeapon = parsed.equippedWeapon
          }
          loaded = true
        }
      }
    } catch {
      // Ignore corrupt storage
    }

    if (!loaded) {
      this.slots = new Array(MAX_SLOTS).fill(null)
      for (let i = 0; i < DEFAULT_ITEMS.length && i < MAX_SLOTS; i++) {
        this.slots[i] = { id: DEFAULT_ITEMS[i].id, n: DEFAULT_ITEMS[i].n }
      }
      this._save()
    }
  }

  _save() {
    try {
      globalThis.localStorage?.setItem(
        STORAGE_KEY,
        JSON.stringify({
          slots: this.slots,
          equippedWeapon: this.equippedWeapon,
        }),
      )
    } catch {
      // Storage unavailable or full
    }
  }

  _usedSlots() {
    let used = 0
    for (let i = 0; i < MAX_SLOTS; i++) if (this.slots[i]) used++
    return used
  }

  countItem(id) {
    let total = 0
    for (let i = 0; i < MAX_SLOTS; i++) {
      const s = this.slots[i]
      if (s && s.id === id) total += s.n
    }
    return total
  }

  getSlots() {
    return this.slots.map((s) => (s ? { id: s.id, n: s.n } : null))
  }

  addItem(id, n = 1) {
    const def = ITEM_DEFS[id]
    const amount = Math.floor(Number(n))
    if (!def || amount <= 0) return false

    const maxStack = def.maxStack || 1
    let rem = amount

    // Fill existing stacks first
    for (let i = 0; i < MAX_SLOTS && rem > 0; i++) {
      const s = this.slots[i]
      if (s && s.id === id && s.n < maxStack) {
        const take = Math.min(maxStack - s.n, rem)
        s.n += take
        rem -= take
      }
    }

    // Check if enough empty slots exist for the remainder
    if (rem > 0) {
      const slotsNeeded = Math.ceil(rem / maxStack)
      let emptyCount = 0
      for (let i = 0; i < MAX_SLOTS; i++) if (!this.slots[i]) emptyCount++
      if (emptyCount < slotsNeeded) {
        if (rem === amount) {
          this.game.say?.('Bag Full!')
          return false
        }
        // Place what fits into empty slots, then notify Bag Full!
        for (let i = 0; i < MAX_SLOTS && rem > 0; i++) {
          if (!this.slots[i]) {
            const take = Math.min(maxStack, rem)
            this.slots[i] = { id, n: take }
            rem -= take
          }
        }
        this._save()
        this._refreshAll()
        this.game.say?.('Bag Full!')
        return false
      }

      for (let i = 0; i < MAX_SLOTS && rem > 0; i++) {
        if (!this.slots[i]) {
          const take = Math.min(maxStack, rem)
          this.slots[i] = { id, n: take }
          rem -= take
        }
      }
    }

    this._save()
    this._refreshAll()
    return true
  }

  removeItem(id, n = 1) {
    let rem = Math.floor(Number(n))
    if (rem <= 0) return false
    let removed = 0
    for (let i = MAX_SLOTS - 1; i >= 0 && rem > 0; i--) {
      const s = this.slots[i]
      if (s && s.id === id) {
        const take = Math.min(s.n, rem)
        s.n -= take
        rem -= take
        removed += take
        if (s.n <= 0) this.slots[i] = null
      }
    }
    if (removed > 0) {
      if (this.selectedIndex >= 0 && !this.slots[this.selectedIndex]) this.selectedIndex = -1
      this._save()
      this._refreshAll()
    }
    return removed > 0
  }

  _equipWeapon(id) {
    if (!WEAPON_IDS.has(id)) return false
    this.equippedWeapon = id
    if (id === 'twin_blades') this.activeHotbarSlot = 1
    else if (id === 'greatsword') this.activeHotbarSlot = 2
    else if (id === 'crossbow') this.activeHotbarSlot = 3

    const wm = this.game.weaponManager || this.game.weapons
    if (wm?.equip) {
      const candidates = WEAPON_MANAGER_MAP[id] || [id]
      for (const c of candidates) {
        if (wm.equip(c)) break
      }
    }
    this.game.onEquip?.(id)
    this.game.say?.(`Equipped ${ITEM_DEFS[id]?.name || id}`)
    this._save()
    this._refreshAll()
    return true
  }

  _consumeItem(id, slotIndex = -1) {
    const def = ITEM_DEFS[id]
    if (!def || (!def.heal && !def.stamina)) return false

    let used = false
    if (slotIndex >= 0 && this.slots[slotIndex]?.id === id) {
      this.slots[slotIndex].n -= 1
      if (this.slots[slotIndex].n <= 0) {
        this.slots[slotIndex] = null
        if (this.selectedIndex === slotIndex) this.selectedIndex = -1
      }
      used = true
    } else {
      used = this.removeItem(id, 1)
    }

    if (!used) return false

    if (def.heal) {
      if (typeof this.game.heal === 'function') {
        this.game.heal(def.heal)
      } else if (typeof this.game.hp === 'number') {
        const maxHp = this.game.maxHp || 100
        this.game.hp = Math.min(maxHp, this.game.hp + def.heal)
      } else if (this.game.survival?.heal) {
        this.game.survival.heal(def.heal)
      }
      this.game.say?.(`Used ${def.name} (+${def.heal} HP)`)
    } else if (def.stamina) {
      if (typeof this.game.restoreStamina === 'function') {
        this.game.restoreStamina(def.stamina)
      } else if (typeof this.game.stamina === 'number') {
        const maxStam = this.game.maxStamina || 100
        this.game.stamina = Math.min(maxStam, this.game.stamina + def.stamina)
      } else if (this.game.survival && typeof this.game.survival.stamina === 'number') {
        this.game.survival.stamina = Math.min(100, this.game.survival.stamina + def.stamina)
      }
      this.game.say?.(`Used ${def.name} (+Stamina)`)
    }

    this._save()
    this._refreshAll()
    return true
  }

  _primaryAction(index) {
    const slot = this.slots[index]
    if (!slot) return
    const def = ITEM_DEFS[slot.id]
    if (!def) return
    if (WEAPON_IDS.has(slot.id)) {
      this._equipWeapon(slot.id)
    } else if (def.heal || def.stamina) {
      this._consumeItem(slot.id, index)
    }
  }

  _dropSlot(index) {
    const slot = this.slots[index]
    if (!slot) return
    const def = ITEM_DEFS[slot.id]
    slot.n -= 1
    if (slot.n <= 0) {
      this.slots[index] = null
      if (this.selectedIndex === index) this.selectedIndex = -1
    }
    this.game.say?.(`Dropped ${def?.name || slot.id}`)
    this._save()
    this._refreshAll()
  }

  selectHotbar(n) {
    const slotNum = Number(n)
    const def = HOTBAR_SLOTS.find((h) => h.key === slotNum)
    if (!def) return false

    if (def.type === 'weapon') {
      if (this.countItem(def.id) <= 0) {
        this.game.say?.(`${ITEM_DEFS[def.id]?.name || def.label} not in bag`)
        return false
      }
      return this._equipWeapon(def.id)
    }

    if (def.type === 'food' || def.type === 'potion') {
      const targetId = def.ids.find((id) => this.countItem(id) > 0)
      if (!targetId) {
        this.game.say?.(`No ${def.label.toLowerCase()} left!`)
        return false
      }
      return this._consumeItem(targetId)
    }

    return false
  }

  open() {
    if (this._disposed || this.isOpen) return
    this.isOpen = true
    this.el.hidden = false
    this._refreshAll()
    this.update()
    if (this.game.input?.setUIOpen) {
      this.game.input.setUIOpen(true)
    } else {
      if (this.game.input) this.game.input.uiOpen = true
      try {
        if (document.pointerLockElement) document.exitPointerLock?.()
      } catch {}
    }
  }

  close() {
    if (this._disposed || !this.isOpen) return
    this.isOpen = false
    this.el.hidden = true
    this.selectedIndex = -1
    if (this.game.input?.setUIOpen) {
      this.game.input.setUIOpen(false)
    } else {
      if (this.game.input) this.game.input.uiOpen = false
      try {
        const canvas = this.game.canvas || this.game.input?.canvas
        if (canvas && !this.game.input?.sandboxLook && !this._isModalOrPhotoBlocking()) {
          canvas.requestPointerLock?.()?.catch?.(() => {})
        }
      } catch {}
    }
    this.update()
  }

  toggle(force) {
    const next = force === undefined ? !this.isOpen : Boolean(force)
    if (next) this.open()
    else this.close()
  }

  _isModalOrPhotoBlocking() {
    return Boolean(
      this.isOpen ||
        this.game.photoMode ||
        this.game.isPhotoMode ||
        this.game.shopOpen ||
        this.game.shop?.isOpen ||
        this.game.modalOpen,
    )
  }

  update() {
    if (this._disposed) return
    const hideHotbar = this._isModalOrPhotoBlocking()
    this.hotbarEl.hidden = hideHotbar
  }

  _refreshAll() {
    this._renderGrid()
    this._renderTooltip()
    this._renderHotbar()
  }

  _renderGrid() {
    const used = this._usedSlots()
    this._countEl.textContent = `${used} / ${MAX_SLOTS} Slots`

    for (let i = 0; i < MAX_SLOTS; i++) {
      const cell = this._cellEls[i]
      const slot = this.slots[i]
      cell.classList.toggle('filled', Boolean(slot))
      cell.classList.toggle('selected', i === this.selectedIndex)
      cell.classList.toggle('equipped', Boolean(slot && WEAPON_IDS.has(slot.id) && slot.id === this.equippedWeapon))

      if (slot && ITEM_DEFS[slot.id]) {
        const def = ITEM_DEFS[slot.id]
        const qtyHtml = slot.n > 1 ? `<span class="sk-inv-qty">×${slot.n}</span>` : ''
        cell.innerHTML = `${ICONS[slot.id] || ''}${qtyHtml}`
        cell.setAttribute('aria-label', `${def.name} ×${slot.n}`)
        cell.title = `${def.name}${slot.n > 1 ? ` (×${slot.n})` : ''}`
      } else {
        cell.innerHTML = ''
        cell.setAttribute('aria-label', `Empty slot ${i + 1}`)
        cell.title = ''
      }
    }
  }

  _renderTooltip(hoverIndex) {
    const idx = hoverIndex !== undefined ? hoverIndex : this.selectedIndex
    const slot = idx >= 0 && idx < MAX_SLOTS ? this.slots[idx] : null

    if (!slot || !ITEM_DEFS[slot.id]) {
      this._tipEl.innerHTML = `<span class="sk-inv-tip-empty">Select an item slot to inspect stats, equip, use, or drop.</span>`
      return
    }

    const def = ITEM_DEFS[slot.id]
    const main = document.createElement('div')
    main.className = 'sk-inv-tip-main'

    const icon = document.createElement('div')
    icon.className = 'sk-inv-tip-icon'
    icon.innerHTML = ICONS[slot.id] || ''

    const info = document.createElement('div')
    info.className = 'sk-inv-tip-info'

    const nameRow = document.createElement('div')
    nameRow.className = 'sk-inv-tip-name'
    const nameSpan = document.createElement('span')
    nameSpan.textContent = def.name
    const stackSpan = document.createElement('span')
    stackSpan.className = 'sk-inv-tip-stack'
    stackSpan.textContent = `x${slot.n}`
    nameRow.append(nameSpan, stackSpan)

    const metaRow = document.createElement('div')
    metaRow.className = 'sk-inv-tip-meta'
    const catSpan = document.createElement('span')
    catSpan.textContent = `${def.category} · `
    const statSpan = document.createElement('span')
    statSpan.className = 'sk-inv-tip-stat'
    statSpan.textContent = def.stat
    metaRow.append(catSpan, statSpan)

    info.append(nameRow, metaRow)
    main.append(icon, info)

    const actions = document.createElement('div')
    actions.className = 'sk-inv-actions'

    if (def.action) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'sk-inv-btn primary'
      btn.textContent =
        def.action === 'Equip' && this.equippedWeapon === slot.id ? 'Equipped' : def.action
      btn.addEventListener('click', () => this._primaryAction(idx))
      actions.append(btn)
    }

    const dropBtn = document.createElement('button')
    dropBtn.type = 'button'
    dropBtn.className = 'sk-inv-btn danger'
    dropBtn.textContent = 'Drop'
    dropBtn.addEventListener('click', () => this._dropSlot(idx))
    actions.append(dropBtn)

    this._tipEl.replaceChildren(main, actions)
  }

  _renderHotbar() {
    for (let i = 0; i < HOTBAR_SLOTS.length; i++) {
      const def = HOTBAR_SLOTS[i]
      const btn = this._hbEls[i]

      if (def.type === 'weapon') {
        const owned = this.countItem(def.id) > 0
        const active = this.equippedWeapon === def.id
        btn.classList.toggle('active', active)
        btn.classList.toggle('empty', !owned)
        btn.innerHTML = `<span class="sk-hb-key">${def.key}</span>${ICONS[def.id] || ''}`
      } else {
        let total = 0
        let iconId = def.ids[0]
        for (const id of def.ids) {
          const c = this.countItem(id)
          if (c > 0 && total === 0) iconId = id
          total += c
        }
        btn.classList.toggle('active', false)
        btn.classList.toggle('empty', total <= 0)
        btn.innerHTML = `<span class="sk-hb-key">${def.key}</span>${ICONS[iconId] || ''}<span class="sk-hb-qty">${total}</span>`
      }
    }
  }

  dispose() {
    if (this._disposed) return
    this._disposed = true
    this._ac.abort()
    this.el?.remove()
    this.hotbarEl?.remove()
  }
}
