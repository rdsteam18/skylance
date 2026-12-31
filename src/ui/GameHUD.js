// src/ui/GameHUD.js
// Tactical Army Squad Bar, RPG Soldier Recruitment Modal & Colossal Obsidian Dragon Boss Bar.
// - Dark-slate & gold glass aesthetic matching Skylance HUD.
// - Automatically hidden under `body.panel-open` (so [M] Tactical Map hides it completely).
// - ZERO backdrop-filter blur on mobile devices.
// - Stops propagation on pointerdown/pointerup/click so MobileHUD .lookzone never steals taps.
// - Safe no-op in headless Node environments where `document` is undefined.

import { SOLDIER_CLASSES, MAX_ARMY_SIZE } from '../story/ArmyBuilderAndDragonWar.js'

const STYLE_ID = 'skylance-army-hud-style'

const HUD_CSS = `
.sk-army-hud{
  position:fixed;
  top:256px;
  left:var(--pad,20px);
  width:274px;
  z-index:26;
  padding:9px 11px 10px;
  border-radius:12px;
  background:linear-gradient(155deg,rgba(14,22,34,.90),rgba(9,14,22,.92));
  border:1px solid rgba(233,185,73,.52);
  box-shadow:0 8px 24px rgba(0,0,0,.42);
  color:#f4efe2;
  font:12px/1.3 Inter,system-ui,-apple-system,Segoe UI,sans-serif;
  backdrop-filter:blur(7px);
  -webkit-backdrop-filter:blur(7px);
  pointer-events:auto;
}
.sk-army-hud[hidden]{display:none!important}
.sk-army-top{
  display:flex;align-items:center;justify-content:space-between;gap:6px;
  margin-bottom:6px;
}
.sk-army-count{
  font-weight:800;font-size:12px;letter-spacing:.35px;color:#ffd97d;
}
.sk-army-vet{
  font-size:10px;font-weight:700;padding:2px 7px;border-radius:999px;
  background:rgba(255,210,77,.18);border:1px solid rgba(255,210,77,.65);
  color:#ffe999;white-space:nowrap;
}
.sk-army-vet[hidden]{display:none}
.sk-army-chips{
  display:flex;gap:5px;flex-wrap:wrap;margin-bottom:7px;
}
.sk-army-chip{
  flex:1 1 auto;text-align:center;
  padding:3px 6px;border-radius:7px;
  background:rgba(255,255,255,.06);
  border:1px solid rgba(255,255,255,.12);
  font-size:11px;font-weight:600;color:#dce3f0;white-space:nowrap;
}
.sk-army-cmds{
  display:grid;grid-template-columns:repeat(3,1fr);gap:5px;
}
.sk-army-cmd{
  min-height:30px;padding:4px 4px;border-radius:7px;
  border:1px solid rgba(255,255,255,.18);
  background:rgba(255,255,255,.06);
  color:#e4e9f5;font:700 10.5px/1.15 Inter,system-ui,sans-serif;
  cursor:pointer;touch-action:manipulation;
  transition:background .12s,border-color .12s,color .12s;
}
.sk-army-cmd kbd{
  display:inline-block;padding:0 4px;margin-right:2px;border-radius:3px;
  background:rgba(0,0,0,.38);color:#ffd97d;font:700 9.5px/1.3 monospace;
}
.sk-army-cmd:hover{background:rgba(255,255,255,.14)}
.sk-army-cmd.active{
  background:rgba(233,185,73,.26);
  border-color:#ffd05d;
  color:#fff2c2;
  box-shadow:0 0 10px rgba(233,185,73,.28);
}

/* Colossal Obsidian Dragon Boss Bar */
.sk-dragon-boss{
  position:fixed;
  top:18px;left:50%;transform:translateX(-50%);
  width:min(460px,calc(100vw - 28px));
  z-index:28;
  padding:8px 14px 10px;
  border-radius:12px;
  background:linear-gradient(180deg,rgba(28,12,18,.94),rgba(14,8,12,.94));
  border:1.5px solid rgba(255,92,51,.72);
  box-shadow:0 10px 28px rgba(0,0,0,.55),0 0 18px rgba(255,60,20,.2);
  color:#fff1e6;
  font:12px/1.2 Inter,system-ui,sans-serif;
  pointer-events:none;
}
.sk-dragon-boss[hidden]{display:none!important}
.sk-dragon-head{
  display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;
}
.sk-dragon-name{
  font-weight:800;font-size:12.5px;letter-spacing:.9px;color:#ffb48a;
}
.sk-dragon-weak{
  padding:2px 8px;border-radius:999px;
  background:rgba(255,179,71,.2);border:1px solid #ffb347;
  color:#ffe29a;font-size:10px;font-weight:800;letter-spacing:.5px;white-space:nowrap;
}
.sk-dragon-track{
  height:11px;border-radius:999px;background:rgba(0,0,0,.58);
  border:1px solid rgba(255,255,255,.16);overflow:hidden;
}
.sk-dragon-fill{
  height:100%;width:100%;
  background:linear-gradient(90deg,#c8102e,#ff4d1a,#ffb347);
  transition:width .14s ease-out;
}
.sk-dragon-hp{
  margin-top:4px;text-align:right;font-size:10.5px;font-weight:700;color:#ffd8bf;
}

/* RPG Soldier Recruitment Modal */
.sk-recruit-backdrop{
  position:fixed;inset:0;z-index:80;
  display:flex;align-items:center;justify-content:center;
  background:rgba(5,9,16,.72);
  backdrop-filter:blur(7px);
  -webkit-backdrop-filter:blur(7px);
  padding:max(12px,env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px)) max(12px,env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px));
  font:13.5px/1.4 Inter,system-ui,-apple-system,Segoe UI,sans-serif;
  color:#f4efe2;
  pointer-events:auto;
}
.sk-recruit-backdrop[hidden]{display:none!important}
.sk-recruit-card{
  width:min(460px,100%);
  max-height:92vh;
  overflow-y:auto;
  background:linear-gradient(165deg,rgba(18,26,40,.97),rgba(10,14,22,.98));
  border:1.5px solid rgba(233,185,73,.78);
  border-radius:16px;
  box-shadow:0 20px 50px rgba(0,0,0,.68),0 0 24px rgba(233,185,73,.14);
  padding:16px;
}
.sk-recruit-head{
  display:flex;align-items:flex-start;justify-content:space-between;gap:10px;
  padding-bottom:11px;border-bottom:1px solid rgba(233,185,73,.28);
}
.sk-recruit-head h2{margin:0;font-size:18px;color:#ffe08a}
.sk-recruit-head small{display:block;font-size:11.5px;color:#aab6cc;letter-spacing:.3px;margin-top:2px}
.sk-recruit-x{
  min-width:36px;min-height:36px;border-radius:9px;
  border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.07);
  color:#f4efe2;font-size:18px;line-height:1;cursor:pointer;touch-action:manipulation;
}
.sk-recruit-classes{
  display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin:13px 0;
}
.sk-recruit-cls{
  padding:9px 6px;border-radius:10px;text-align:center;
  border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05);
  color:#d9e0ef;font:700 11.5px/1.25 Inter,system-ui,sans-serif;
  cursor:pointer;touch-action:manipulation;
}
.sk-recruit-cls.active{
  border-color:#ffd05d;background:rgba(233,185,73,.22);color:#fff0bd;
}
.sk-recruit-desc{
  font-size:12px;color:#c2cde0;margin:0 0 11px;
}
.sk-recruit-stats{
  display:flex;flex-direction:column;gap:7px;margin-bottom:12px;
  padding:10px 12px;border-radius:10px;
  background:rgba(0,0,0,.32);border:1px solid rgba(255,255,255,.1);
}
.sk-stat-row{display:flex;align-items:center;gap:8px;font-size:11.5px}
.sk-stat-row span{width:54px;font-weight:700;color:#b8c4d9}
.sk-stat-bar{flex:1;height:7px;border-radius:999px;background:rgba(255,255,255,.12);overflow:hidden}
.sk-stat-bar i{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#e9b949,#ffd97d)}
.sk-stat-bar.hp i{background:linear-gradient(90deg,#22c55e,#86efac)}
.sk-stat-bar.spd i{background:linear-gradient(90deg,#38bdf8,#93c5fd)}
.sk-stat-val{width:46px;text-align:right;font-weight:700;color:#f4efe2}
.sk-recruit-special{
  font-size:11.5px;font-weight:600;color:#ffd97d;
  padding:6px 10px;border-radius:8px;
  background:rgba(233,185,73,.1);border:1px solid rgba(233,185,73,.28);
  margin-bottom:12px;
}
.sk-recruit-meta{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  margin-bottom:12px;font-size:12.5px;
}
.sk-recruit-cost{
  font-weight:800;padding:4px 10px;border-radius:999px;
  background:rgba(233,185,73,.18);border:1px solid rgba(233,185,73,.65);color:#ffe494;
}
.sk-recruit-cost.free{
  background:rgba(34,197,94,.2);border-color:rgba(74,222,128,.7);color:#86efac;
}
.sk-recruit-actions{display:flex;gap:8px}
.sk-recruit-btn{
  flex:1;min-height:44px;border-radius:10px;font:800 13.5px/1 Inter,system-ui,sans-serif;
  cursor:pointer;touch-action:manipulation;border:1px solid transparent;
}
.sk-recruit-btn.primary{
  background:linear-gradient(180deg,#f0c251,#c69224);
  border-color:#ffd874;color:#171206;
}
.sk-recruit-btn.primary:disabled{
  opacity:.45;cursor:not-allowed;background:rgba(255,255,255,.1);
  border-color:rgba(255,255,255,.22);color:#cbd5e1;
}
.sk-recruit-btn.cancel{
  flex:0 0 100px;background:rgba(255,255,255,.08);
  border-color:rgba(255,255,255,.22);color:#e2e8f0;
}

/* Hide completely when Tactical Map / any panel is open */
body.panel-open .sk-army-hud,
body.panel-open .sk-dragon-boss,
body.panel-open .sk-recruit-backdrop{
  display:none!important;
}

/* Mobile-friendly: ZERO backdrop-filter blur + compact sizing */
@media (pointer:coarse),(max-width:900px){
  .sk-army-hud,
  .sk-recruit-backdrop{
    backdrop-filter:none!important;
    -webkit-backdrop-filter:none!important;
  }
  .sk-army-hud{
    top:auto;
    bottom:136px;
    left:max(10px,env(safe-area-inset-left,0px));
    width:228px;
    padding:7px 8px;
  }
  .sk-army-cmd{min-height:32px;font-size:10px}
  .sk-army-cmd kbd{display:none}
}
body.mobile-hud .sk-army-hud,
body.touch .sk-army-hud,
body.mobile-hud .sk-recruit-backdrop,
body.touch .sk-recruit-backdrop{
  backdrop-filter:none!important;
  -webkit-backdrop-filter:none!important;
}
`

function stopEvt(e) {
  e.stopPropagation()
}

export class GameHUD {
  constructor(armySystem, game = null, { parent = null } = {}) {
    this.armySystem = armySystem
    this.game = game
    this._selectedClass = 'shield'
    this._pendingSoldier = null
    this._pendingInfo = null
    this._modalOpen = false
    this._disposed = false

    if (typeof globalThis.document === 'undefined') {
      this._headless = true
      return
    }
    this._headless = false
    this.parent = parent || document.body

    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = HUD_CSS
      document.head.appendChild(style)
    }

    this._buildSquadBar()
    this._buildBossBar()
    this._buildRecruitModal()

    this._onKeyDown = (e) => this._handleKey(e)
    globalThis.window?.addEventListener?.('keydown', this._onKeyDown)

    if (this.armySystem) {
      this.update(this.armySystem.getSquadStats?.(), this.armySystem.getActiveBoss?.())
    }
  }

  _guardPointer(el) {
    if (!el) return
    el.addEventListener('pointerdown', stopEvt)
    el.addEventListener('pointerup', stopEvt)
    el.addEventListener('click', stopEvt)
  }

  _buildSquadBar() {
    const bar = document.createElement('section')
    bar.className = 'sk-army-hud'
    bar.hidden = true
    bar.setAttribute('aria-label', 'Frontier Army Squad')
    bar.innerHTML = `
      <div class="sk-army-top">
        <span class="sk-army-count">Army: 0 / ${MAX_ARMY_SIZE} Soldiers</span>
        <span class="sk-army-vet" hidden>★ 0 Vet</span>
      </div>
      <div class="sk-army-chips">
        <span class="sk-army-chip" data-chip="shield">🛡 0</span>
        <span class="sk-army-chip" data-chip="archer">🏹 0</span>
        <span class="sk-army-chip" data-chip="cavalry">🐴 0</span>
      </div>
      <div class="sk-army-cmds">
        <button type="button" class="sk-army-cmd active" data-cmd="FOLLOW"><kbd>Z</kbd>Follow</button>
        <button type="button" class="sk-army-cmd" data-cmd="CHARGE"><kbd>X</kbd>Charge</button>
        <button type="button" class="sk-army-cmd" data-cmd="SHIELD_WALL"><kbd>C</kbd>Shield Wall</button>
      </div>
    `
    this._guardPointer(bar)
    bar.querySelectorAll('.sk-army-cmd').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault()
        e.stopPropagation()
        const cmd = btn.dataset.cmd
        this.armySystem?.setCommand?.(cmd, this.game)
        this.update(this.armySystem?.getSquadStats?.(), this.armySystem?.getActiveBoss?.())
      })
    })
    this.squadEl = bar
    this._countEl = bar.querySelector('.sk-army-count')
    this._vetEl = bar.querySelector('.sk-army-vet')
    this._chipShield = bar.querySelector('[data-chip="shield"]')
    this._chipArcher = bar.querySelector('[data-chip="archer"]')
    this._chipCavalry = bar.querySelector('[data-chip="cavalry"]')
    this._cmdBtns = [...bar.querySelectorAll('.sk-army-cmd')]
    this.parent.appendChild(bar)
  }

  _buildBossBar() {
    const el = document.createElement('div')
    el.className = 'sk-dragon-boss'
    el.hidden = true
    el.innerHTML = `
      <div class="sk-dragon-head">
        <span class="sk-dragon-name">OBSIDIAN ABYSSAL DRAGON</span>
        <span class="sk-dragon-weak">WEAK POINT: CHEST CORE</span>
      </div>
      <div class="sk-dragon-track"><div class="sk-dragon-fill"></div></div>
      <div class="sk-dragon-hp">1650 / 1650 HP</div>
    `
    this.bossEl = el
    this._bossNameEl = el.querySelector('.sk-dragon-name')
    this._bossFillEl = el.querySelector('.sk-dragon-fill')
    this._bossHpEl = el.querySelector('.sk-dragon-hp')
    this.parent.appendChild(el)
  }

  _buildRecruitModal() {
    const bd = document.createElement('div')
    bd.className = 'sk-recruit-backdrop'
    bd.hidden = true
    bd.setAttribute('role', 'dialog')
    bd.setAttribute('aria-modal', 'true')
    bd.setAttribute('aria-label', 'Soldier Recruitment')
    this._guardPointer(bd)
    bd.addEventListener('click', (e) => {
      if (e.target === bd) this.closeRecruitModal()
    })
    this.modalEl = bd
    this.parent.appendChild(bd)
  }

  _handleKey(e) {
    if (this._disposed) return
    const tag = e.target?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return

    if (e.code === 'Escape' && this._modalOpen) {
      e.preventDefault()
      this.closeRecruitModal()
      return
    }

    if (this._modalOpen) return
    if (document.body?.classList?.contains('panel-open')) return
    if (this.game?.view === 'drone' || this.game?.view === 'photo') return
    if (!this.armySystem) return

    if (e.code === 'KeyZ') {
      this.armySystem.setCommand?.('FOLLOW', this.game)
      this.update()
    } else if (e.code === 'KeyX') {
      this.armySystem.setCommand?.('CHARGE', this.game)
      this.update()
    } else if (e.code === 'KeyC') {
      const stats = this.armySystem.getSquadStats?.()
      if (stats?.total > 0) {
        this.armySystem.setCommand?.('SHIELD_WALL', this.game)
        this.update()
      }
    }
  }

  isModalOpen() {
    return this._modalOpen
  }

  openRecruitModal(soldier, info = null) {
    if (this._headless) return
    this._pendingSoldier = soldier || null
    this._pendingInfo = info || {
      name: soldier?.name || 'Frontier Guard',
      title: `${soldier?.garrison || 'Frontier'} Garrison`,
      suggestedClass: 'shield',
    }
    this._selectedClass = SOLDIER_CLASSES[this._pendingInfo.suggestedClass]
      ? this._pendingInfo.suggestedClass
      : 'shield'
    this._modalOpen = true
    this.modalEl.hidden = false
    this._renderRecruitCard()
  }

  closeRecruitModal() {
    this._modalOpen = false
    this._pendingSoldier = null
    this._pendingInfo = null
    if (!this._headless && this.modalEl) this.modalEl.hidden = true
  }

  _renderRecruitCard() {
    if (this._headless || !this.modalEl) return
    const info = this._pendingInfo || { name: 'Frontier Guard', title: 'Garrison Soldier' }
    const spec = SOLDIER_CLASSES[this._selectedClass] || SOLDIER_CLASSES.shield
    const cost = this.armySystem?.getRecruitCost?.(spec.id, this.game) ?? spec.cost
    const gold = typeof this.game?.economy?.gold === 'number'
      ? this.game.economy.gold
      : (this.game?.gold ?? 0)
    const stats = this.armySystem?.getSquadStats?.() || { total: 0, max: MAX_ARMY_SIZE }
    const full = stats.total >= stats.max
    const canAfford = cost === 0 || gold >= cost
    const canRecruit = !full && canAfford

    const hpPct = Math.min(100, Math.round((spec.hp / 160) * 100))
    const dmgPct = Math.min(100, Math.round((spec.dmg / 30) * 100))
    const spdPct = Math.min(100, Math.round((spec.speed / 12) * 100))

    this.modalEl.innerHTML = `
      <div class="sk-recruit-card">
        <div class="sk-recruit-head">
          <div>
            <h2>${info.name}</h2>
            <small>${info.title} · Army ${stats.total}/${stats.max}</small>
          </div>
          <button type="button" class="sk-recruit-x" data-action="close" aria-label="Close">&times;</button>
        </div>
        <div class="sk-recruit-classes">
          ${Object.values(SOLDIER_CLASSES).map((c) => `
            <button type="button" class="sk-recruit-cls ${c.id === spec.id ? 'active' : ''}" data-class="${c.id}">
              <div>${c.icon}</div>
              <div>${c.name}</div>
            </button>
          `).join('')}
        </div>
        <p class="sk-recruit-desc">${spec.desc}</p>
        <div class="sk-recruit-stats">
          <div class="sk-stat-row"><span>HP</span><div class="sk-stat-bar hp"><i style="width:${hpPct}%"></i></div><b class="sk-stat-val">${spec.hp}</b></div>
          <div class="sk-stat-row"><span>DMG</span><div class="sk-stat-bar"><i style="width:${dmgPct}%"></i></div><b class="sk-stat-val">${spec.dmg}</b></div>
          <div class="sk-stat-row"><span>SPEED</span><div class="sk-stat-bar spd"><i style="width:${spdPct}%"></i></div><b class="sk-stat-val">${spec.speed} m/s</b></div>
        </div>
        <div class="sk-recruit-special">★ ${spec.special}</div>
        <div class="sk-recruit-meta">
          <span>Your Gold: <b>${gold}g</b></span>
          <span class="sk-recruit-cost ${cost === 0 ? 'free' : ''}">${cost === 0 ? 'FREE' : `${cost} Gold`}</span>
        </div>
        <div class="sk-recruit-actions">
          <button type="button" class="sk-recruit-btn cancel" data-action="close">Close</button>
          <button type="button" class="sk-recruit-btn primary" data-action="recruit" ${canRecruit ? '' : 'disabled'}>
            ${full ? 'Army Full (20/20)' : !canAfford ? `Need ${cost} Gold` : `Recruit (${cost === 0 ? 'FREE' : `${cost}g`})`}
          </button>
        </div>
      </div>
    `

    const card = this.modalEl.querySelector('.sk-recruit-card')
    this._guardPointer(card)

    this.modalEl.querySelectorAll('[data-class]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault()
        e.stopPropagation()
        this._selectedClass = btn.dataset.class
        this._renderRecruitCard()
      })
    })
    this.modalEl.querySelectorAll('[data-action="close"]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault()
        e.stopPropagation()
        this.closeRecruitModal()
      })
    })
    const recruitBtn = this.modalEl.querySelector('[data-action="recruit"]')
    if (recruitBtn) {
      recruitBtn.addEventListener('click', (e) => {
        e.preventDefault()
        e.stopPropagation()
        const res = this.armySystem?.recruitSoldier?.(this._selectedClass, this.game, this._pendingSoldier)
        if (res?.ok) {
          this.closeRecruitModal()
          this.update()
        } else {
          this._renderRecruitCard()
        }
      })
    }
  }

  update(stats = null, boss = null) {
    if (this._headless || this._disposed) return
    const s = stats || this.armySystem?.getSquadStats?.() || {
      total: 0, alive: 0, max: MAX_ARMY_SIZE, shield: 0, archer: 0, cavalry: 0, veterans: 0, command: 'FOLLOW',
    }
    const b = boss !== undefined ? boss : this.armySystem?.getActiveBoss?.()

    if (s.total <= 0) {
      this.squadEl.hidden = true
    } else {
      this.squadEl.hidden = false
      this._countEl.textContent = `Army: ${s.alive ?? s.total} / ${s.max ?? MAX_ARMY_SIZE} Soldiers`
      if (s.veterans > 0) {
        this._vetEl.hidden = false
        this._vetEl.textContent = `★ ${s.veterans} Veteran`
      } else {
        this._vetEl.hidden = true
      }
      this._chipShield.textContent = `🛡 ${s.shield}`
      this._chipArcher.textContent = `🏹 ${s.archer}`
      this._chipCavalry.textContent = `🐴 ${s.cavalry}`
      for (const btn of this._cmdBtns) {
        btn.classList.toggle('active', btn.dataset.cmd === s.command)
      }
    }

    if (b && b.maxHp > 0) {
      this.bossEl.hidden = false
      this._bossNameEl.textContent = b.name || 'OBSIDIAN ABYSSAL DRAGON'
      const pct = Math.max(0, Math.min(100, (b.hp / b.maxHp) * 100))
      this._bossFillEl.style.width = `${pct.toFixed(1)}%`
      this._bossHpEl.textContent = `${Math.max(0, Math.round(b.hp))} / ${b.maxHp} HP`
    } else {
      this.bossEl.hidden = true
    }
  }

  dispose() {
    if (this._disposed) return
    this._disposed = true
    if (this._headless) return
    globalThis.window?.removeEventListener?.('keydown', this._onKeyDown)
    this.squadEl?.remove?.()
    this.bossEl?.remove?.()
    this.modalEl?.remove?.()
  }
}
