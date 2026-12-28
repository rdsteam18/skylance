// src/ui/ShopModal.js — Skylance dark-slate & gold glass merchant modal.
import {
  BLADE_TIERS,
  FOOD_ITEMS,
  LOOT_PRICES,
  MAX_BLADE_TIER,
  MAX_VEHICLE_TIER,
} from '../story/EconomySystem.js'

const STYLE_ID = 'skylance-shop-style'

const SHOP_CSS = `
.sk-shop-backdrop{
  position:fixed;inset:0;z-index:65;
  display:flex;align-items:center;justify-content:center;
  background:rgba(6,10,18,.72);
  backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);
  padding:max(12px,env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px)) max(12px,env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px));
  font:14px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;
  color:#f4efe2;
}
.sk-shop-backdrop[hidden]{display:none}
.sk-shop-panel{
  width:min(560px,100%);max-height:92vh;
  display:flex;flex-direction:column;
  background:linear-gradient(165deg,rgba(20,26,38,.94),rgba(11,15,24,.96));
  border:1.5px solid rgba(233,185,73,.75);
  border-radius:16px;
  box-shadow:0 18px 48px rgba(0,0,0,.62),0 0 24px rgba(233,185,73,.14);
  overflow:hidden;
}
.sk-shop-head{
  display:flex;align-items:center;justify-content:space-between;gap:10px;
  padding:14px 16px;
  border-bottom:1px solid rgba(233,185,73,.28);
  background:rgba(233,185,73,.07);
}
.sk-shop-title{display:flex;flex-direction:column;gap:2px}
.sk-shop-title h2{margin:0;font-size:17px;letter-spacing:.4px;color:#ffd97d}
.sk-shop-title small{font-size:11px;color:#b8c0d4}
.sk-shop-gold{
  margin-left:auto;
  padding:6px 12px;border-radius:999px;
  background:rgba(233,185,73,.16);
  border:1px solid rgba(233,185,73,.6);
  color:#ffe296;font-weight:700;font-size:13px;white-space:nowrap;
}
.sk-shop-close{
  min-width:40px;min-height:40px;border-radius:10px;
  border:1px solid rgba(255,255,255,.22);
  background:rgba(255,255,255,.06);
  color:#f4efe2;font-size:18px;line-height:1;cursor:pointer;
  touch-action:manipulation;
}
.sk-shop-close:hover{background:rgba(255,255,255,.14)}
.sk-shop-tabs{
  display:grid;grid-template-columns:repeat(4,1fr);gap:6px;
  padding:10px 14px;
  border-bottom:1px solid rgba(255,255,255,.1);
}
@media(max-width:480px){
  .sk-shop-tabs{grid-template-columns:repeat(2,1fr)}
}
.sk-shop-tab{
  min-height:42px;padding:8px 6px;border-radius:10px;
  border:1px solid rgba(255,255,255,.16);
  background:rgba(255,255,255,.05);
  color:#d9dee9;font:600 12px/1.2 system-ui,sans-serif;
  cursor:pointer;touch-action:manipulation;transition:background .15s,border-color .15s;
}
.sk-shop-tab.active{
  background:rgba(233,185,73,.22);
  border-color:#e9b949;
  color:#ffe7a8;
}
.sk-shop-body{
  padding:14px 16px 16px;
  overflow-y:auto;display:flex;flex-direction:column;gap:10px;
}
.sk-shop-card{
  display:flex;align-items:center;justify-content:space-between;gap:12px;
  padding:12px 14px;border-radius:12px;
  background:rgba(255,255,255,.045);
  border:1px solid rgba(255,255,255,.12);
}
.sk-shop-card.owned{
  border-color:rgba(94,238,160,.45);
  background:rgba(94,238,160,.07);
}
.sk-shop-card.current{
  border-color:rgba(233,185,73,.65);
  background:rgba(233,185,73,.1);
}
.sk-shop-card-info{display:flex;flex-direction:column;gap:3px;min-width:0}
.sk-shop-card-info strong{font-size:14px;color:#f8f3e6}
.sk-shop-card-info span{font-size:12px;color:#aab4ca}
.sk-shop-btn{
  flex-shrink:0;min-height:44px;min-width:104px;
  padding:8px 14px;border-radius:10px;
  border:1px solid #e9b949;
  background:linear-gradient(180deg,#e9b949,#c49228);
  color:#181409;font:700 13px/1.1 system-ui,sans-serif;
  cursor:pointer;touch-action:manipulation;
}
.sk-shop-btn:hover:not(:disabled){filter:brightness(1.08)}
.sk-shop-btn:disabled{
  cursor:not-allowed;opacity:.45;
  background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.2);color:#cfd5e2;
}
.sk-shop-btn.sell{
  width:100%;min-height:48px;font-size:14px;
}
.sk-shop-badge{
  font-size:11px;font-weight:700;padding:4px 8px;border-radius:999px;
  background:rgba(94,238,160,.16);color:#7cf2b4;white-space:nowrap;
}
.sk-shop-empty{
  text-align:center;padding:18px 12px;color:#9ea9c0;font-size:13px;
}
`

const TABS = [
  { id: 'forge', label: 'Blacksmith Forge' },
  { id: 'tavern', label: 'Tavern Food' },
  { id: 'garage', label: 'Garage & Stables' },
  { id: 'sell', label: 'Sell Loot' },
]

export class ShopModal {
  tab = 'forge'
  isOpen = false

  constructor(game, economy, { parent = document.body } = {}) {
    this.game = game
    this.economy = economy || game?.economy
    this.parent = parent

    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = SHOP_CSS
      document.head.appendChild(style)
    }

    this.el = document.createElement('div')
    this.el.className = 'sk-shop-backdrop'
    this.el.hidden = true
    this.el.setAttribute('role', 'dialog')
    this.el.setAttribute('aria-modal', 'true')
    this.el.setAttribute('aria-label', 'Firstia Merchant & Forge')
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) this.close()
    })
    this.parent.appendChild(this.el)

    this._onKeyDown = (e) => {
      if (e.key === 'Escape' && this.isOpen) this.close()
    }
    window.addEventListener('keydown', this._onKeyDown)

    if (this.economy) {
      const prev = this.economy.onChange
      this.economy.onChange = (eco) => {
        prev?.(eco)
        if (this.isOpen) this.render()
      }
    }
  }

  open() {
    this.isOpen = true
    this.el.hidden = false
    this.render()
  }

  close() {
    this.isOpen = false
    this.el.hidden = true
  }

  toggle(force) {
    const next = force === undefined ? !this.isOpen : Boolean(force)
    if (next) this.open()
    else this.close()
  }

  _el(tag, className, text) {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text !== undefined && text !== null) node.textContent = text
    return node
  }

  _renderForge(body) {
    const eco = this.economy
    for (const def of BLADE_TIERS) {
      const isCurrent = eco.bladeTier === def.tier
      const isOwned = eco.bladeTier > def.tier
      const isNext = eco.bladeTier + 1 === def.tier

      const card = this._el(
        'div',
        `sk-shop-card${isCurrent ? ' current' : isOwned ? ' owned' : ''}`,
      )
      const info = this._el('div', 'sk-shop-card-info')
      info.appendChild(this._el('strong', '', `Tier ${def.tier + 1}: ${def.name}`))
      info.appendChild(this._el('span', '', `${def.desc} (×${def.dmgMult.toFixed(2)} DMG)`))
      card.appendChild(info)

      if (isCurrent) {
        card.appendChild(this._el('span', 'sk-shop-badge', def.tier === MAX_BLADE_TIER ? 'MAXED' : 'EQUIPPED'))
      } else if (isOwned) {
        card.appendChild(this._el('span', 'sk-shop-badge', 'FORGED'))
      } else if (isNext) {
        const btn = this._el('button', 'sk-shop-btn', `Forge ${def.cost}g`)
        btn.disabled = eco.gold < def.cost
        btn.addEventListener('click', () => {
          eco.upgradeBlade(this.game)
          this.render()
        })
        card.appendChild(btn)
      } else {
        const btn = this._el('button', 'sk-shop-btn', 'Locked')
        btn.disabled = true
        card.appendChild(btn)
      }
      body.appendChild(card)
    }
  }

  _renderTavern(body) {
    const eco = this.economy
    for (const item of Object.values(FOOD_ITEMS)) {
      const card = this._el('div', 'sk-shop-card')
      const info = this._el('div', 'sk-shop-card-info')
      info.appendChild(this._el('strong', '', item.name))
      info.appendChild(this._el('span', '', item.desc))
      card.appendChild(info)

      const btn = this._el('button', 'sk-shop-btn', `Buy ${item.cost}g`)
      btn.disabled = eco.gold < item.cost
      btn.addEventListener('click', () => {
        eco.buyFood(item.id, this.game)
        this.render()
      })
      card.appendChild(btn)
      body.appendChild(card)
    }
  }

  _renderGarage(body) {
    const eco = this.economy
    const cost = eco.vehicleTuneCost
    const curBonus = eco.vehicleTier * 15

    const card = this._el('div', 'sk-shop-card current')
    const info = this._el('div', 'sk-shop-card-info')
    info.appendChild(this._el('strong', '', `Mount & Vehicle Tuning (Tier ${eco.vehicleTier}/${MAX_VEHICLE_TIER})`))
    info.appendChild(
      this._el(
        'span',
        '',
        cost === null
          ? `Max tune reached! Current speed & gallop bonus: +${curBonus}%.`
          : `Current bonus: +${curBonus}%. Next tune adds +15% speed & gallop.`,
      ),
    )
    card.appendChild(info)

    if (cost === null) {
      card.appendChild(this._el('span', 'sk-shop-badge', 'MAXED'))
    } else {
      const btn = this._el('button', 'sk-shop-btn', `Tune ${cost}g`)
      btn.disabled = eco.gold < cost
      btn.addEventListener('click', () => {
        eco.tuneVehicle(this.game)
        this.render()
      })
      card.appendChild(btn)
    }
    body.appendChild(card)
  }

  _renderSell(body) {
    const eco = this.economy
    const counts = eco.getLootCounts(this.game)
    let totalGold = 0

    for (const [key, def] of Object.entries(LOOT_PRICES)) {
      const qty = counts[key] || 0
      const value = qty * def.price
      totalGold += value

      const card = this._el('div', 'sk-shop-card')
      const info = this._el('div', 'sk-shop-card-info')
      info.appendChild(this._el('strong', '', `${def.name} ×${qty}`))
      info.appendChild(this._el('span', '', `${def.price}g each • Total: ${value}g`))
      card.appendChild(info)
      card.appendChild(this._el('span', 'sk-shop-badge', qty > 0 ? `+${value}g` : '0'))
      body.appendChild(card)
    }

    if (totalGold <= 0) {
      body.appendChild(this._el('div', 'sk-shop-empty', 'Hunt monsters & wildlife to collect drops to sell for Gold.'))
    }

    const sellBtn = this._el(
      'button',
      'sk-shop-btn sell',
      totalGold > 0 ? `Sell All Loot (+${totalGold}g)` : 'No Loot to Sell',
    )
    sellBtn.disabled = totalGold <= 0
    sellBtn.addEventListener('click', () => {
      eco.sellLoot(this.game)
      this.render()
    })
    body.appendChild(sellBtn)
  }

  render() {
    if (!this.economy) return
    const panel = this._el('div', 'sk-shop-panel')

    // Header
    const head = this._el('div', 'sk-shop-head')
    const title = this._el('div', 'sk-shop-title')
    title.appendChild(this._el('h2', '', 'Firstia Market & Forge'))
    title.appendChild(this._el('small', '', 'Twin Blades • Tavern • Stables • Loot'))
    head.appendChild(title)
    head.appendChild(this._el('div', 'sk-shop-gold', `${this.economy.gold} g`))
    const closeBtn = this._el('button', 'sk-shop-close', '×')
    closeBtn.setAttribute('aria-label', 'Close shop')
    closeBtn.addEventListener('click', () => this.close())
    head.appendChild(closeBtn)
    panel.appendChild(head)

    // Tabs
    const tabs = this._el('div', 'sk-shop-tabs')
    for (const t of TABS) {
      const btn = this._el('button', `sk-shop-tab${this.tab === t.id ? ' active' : ''}`, t.label)
      btn.addEventListener('click', () => {
        this.tab = t.id
        this.render()
      })
      tabs.appendChild(btn)
    }
    panel.appendChild(tabs)

    // Body
    const body = this._el('div', 'sk-shop-body')
    if (this.tab === 'forge') this._renderForge(body)
    else if (this.tab === 'tavern') this._renderTavern(body)
    else if (this.tab === 'garage') this._renderGarage(body)
    else this._renderSell(body)
    panel.appendChild(body)

    this.el.replaceChildren(panel)
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown)
    this.el.remove()
  }
}
