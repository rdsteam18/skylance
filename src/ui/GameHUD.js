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
  width:258px;
  z-index:34;
  padding:8px 10px 9px;
  border-radius:12px;
  background:linear-gradient(155deg,rgba(14,22,34,.92),rgba(9,14,22,.94));
  border:1px solid rgba(233,185,73,.58);
  box-shadow:0 8px 24px rgba(0,0,0,.44);
  color:#f4efe2;
  font:12px/1.3 Inter,system-ui,-apple-system,Segoe UI,sans-serif;
  backdrop-filter:blur(7px);
  -webkit-backdrop-filter:blur(7px);
  pointer-events:auto;
}
.sk-army-hud[hidden],
.sk-army-pill[hidden]{display:none!important}
.sk-army-pill{
  position:fixed;
  top:256px;
  left:var(--pad,20px);
  z-index:34;
  display:inline-flex;align-items:center;gap:6px;
  min-height:34px;padding:5px 12px;
  border-radius:999px;
  background:rgba(12,20,32,.92);
  border:1px solid rgba(233,185,73,.68);
  box-shadow:0 6px 18px rgba(0,0,0,.42);
  color:#ffe28a;
  font:800 11.5px/1 Inter,system-ui,-apple-system,sans-serif;
  letter-spacing:.3px;
  cursor:pointer;touch-action:manipulation;pointer-events:auto;
  white-space:nowrap;
}
.sk-army-pill:active{background:rgba(233,185,73,.25)}
.sk-army-top{
  display:flex;align-items:center;justify-content:space-between;gap:6px;
  margin-bottom:5px;
}
.sk-army-title-wrap{
  display:flex;align-items:center;gap:5px;min-width:0;
}
.sk-army-count{
  font-weight:800;font-size:11.5px;letter-spacing:.3px;color:#ffd97d;white-space:nowrap;
}
.sk-army-vet{
  font-size:9.5px;font-weight:700;padding:1px 6px;border-radius:999px;
  background:rgba(255,210,77,.18);border:1px solid rgba(255,210,77,.65);
  color:#ffe999;white-space:nowrap;
}
.sk-army-vet[hidden]{display:none}
.sk-army-hide{
  flex:none;width:28px;height:28px;min-width:28px;min-height:28px;
  border-radius:50%;padding:0;
  border:1px solid rgba(255,244,205,.38);
  background:rgba(8,16,26,.78);
  color:#ffeab3;font:700 16px/1 Inter,system-ui,sans-serif;
  cursor:pointer;touch-action:manipulation;
}
.sk-army-hide:hover,.sk-army-hide:active{
  border-color:#ffd05d;background:rgba(233,185,73,.24);color:#ffd05d;
}
.sk-army-chips{
  display:flex;gap:4px;flex-wrap:nowrap;margin-bottom:6px;
}
.sk-army-chip{
  flex:1 1 0;text-align:center;
  padding:2px 4px;border-radius:6px;
  background:rgba(255,255,255,.06);
  border:1px solid rgba(255,255,255,.12);
  font-size:10.5px;font-weight:600;color:#dce3f0;white-space:nowrap;
}
.sk-army-cmds{
  display:grid;grid-template-columns:repeat(3,1fr);gap:4px;
}
.sk-army-cmd{
  min-height:28px;padding:3px 3px;border-radius:7px;
  border:1px solid rgba(255,255,255,.18);
  background:rgba(255,255,255,.06);
  color:#e4e9f5;font:700 10px/1.1 Inter,system-ui,sans-serif;
  cursor:pointer;touch-action:manipulation;
  transition:background .12s,border-color .12s,color .12s;
  white-space:nowrap;
}
.sk-army-cmd kbd{
  display:inline-block;padding:0 3px;margin-right:2px;border-radius:3px;
  background:rgba(0,0,0,.38);color:#ffd97d;font:700 9px/1.3 monospace;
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
  z-index:35;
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

/* RPG Soldier Recruitment Modal — Flex Column with Pinned Action Footer (never clips on landscape phones!) */
.sk-recruit-backdrop{
  position:fixed;inset:0;z-index:95;
  display:flex;align-items:center;justify-content:center;
  background:rgba(5,9,16,.76);
  backdrop-filter:blur(7px);
  -webkit-backdrop-filter:blur(7px);
  padding:max(8px,env(safe-area-inset-top,0px)) max(10px,env(safe-area-inset-right,0px)) max(8px,env(safe-area-inset-bottom,0px)) max(10px,env(safe-area-inset-left,0px));
  font:13px/1.35 Inter,system-ui,-apple-system,Segoe UI,sans-serif;
  color:#f4efe2;
  pointer-events:auto;
}
.sk-recruit-backdrop[hidden]{display:none!important}
.sk-recruit-card{
  width:min(480px,100%);
  max-height:calc(100dvh - max(16px, env(safe-area-inset-top, 0px) + env(safe-area-inset-bottom, 0px)));
  display:flex;flex-direction:column;overflow:hidden;
  background:linear-gradient(165deg,rgba(18,26,40,.98),rgba(10,14,22,.99));
  border:1.5px solid rgba(233,185,73,.82);
  border-radius:14px;
  box-shadow:0 20px 50px rgba(0,0,0,.72),0 0 24px rgba(233,185,73,.14);
}
.sk-recruit-head{
  flex:0 0 auto;
  display:flex;align-items:center;justify-content:space-between;gap:10px;
  padding:10px 14px 8px;
  border-bottom:1px solid rgba(233,185,73,.28);
}
.sk-recruit-head h2{margin:0;font-size:17px;color:#ffe08a;line-height:1.15}
.sk-recruit-head small{display:block;font-size:11px;color:#aab6cc;letter-spacing:.3px;margin-top:2px}
.sk-recruit-x{
  flex:none;width:36px;height:36px;min-width:36px;min-height:36px;border-radius:9px;
  border:1px solid rgba(255,255,255,.26);background:rgba(255,255,255,.08);
  color:#f4efe2;font-size:19px;line-height:1;cursor:pointer;touch-action:manipulation;
}
.sk-recruit-body{
  flex:1 1 auto;min-height:0;overflow-y:auto;
  padding:9px 14px 8px;
}
.sk-recruit-classes{
  display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:8px;
}
.sk-recruit-cls{
  display:flex;align-items:center;justify-content:center;gap:5px;
  padding:7px 5px;border-radius:9px;text-align:center;
  border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05);
  color:#d9e0ef;font:700 11px/1.15 Inter,system-ui,sans-serif;
  cursor:pointer;touch-action:manipulation;white-space:nowrap;
}
.sk-recruit-cls.active{
  border-color:#ffd05d;background:rgba(233,185,73,.24);color:#fff0bd;
}
.sk-recruit-desc{
  font-size:11.5px;color:#c2cde0;margin:0 0 8px;
}
.sk-recruit-stats{
  display:flex;flex-direction:column;gap:5px;margin-bottom:8px;
  padding:8px 10px;border-radius:9px;
  background:rgba(0,0,0,.32);border:1px solid rgba(255,255,255,.1);
}
.sk-stat-row{display:flex;align-items:center;gap:8px;font-size:11px}
.sk-stat-row span{width:46px;font-weight:700;color:#b8c4d9;flex:none}
.sk-stat-bar{flex:1;height:6px;border-radius:999px;background:rgba(255,255,255,.12);overflow:hidden}
.sk-stat-bar i{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#e9b949,#ffd97d)}
.sk-stat-bar.hp i{background:linear-gradient(90deg,#22c55e,#86efac)}
.sk-stat-bar.spd i{background:linear-gradient(90deg,#38bdf8,#93c5fd)}
.sk-stat-val{min-width:62px;text-align:right;font-weight:700;color:#f4efe2;white-space:nowrap;flex:none}
.sk-recruit-special{
  font-size:11px;font-weight:600;color:#ffd97d;
  padding:5px 9px;border-radius:7px;
  background:rgba(233,185,73,.1);border:1px solid rgba(233,185,73,.28);
}
.sk-recruit-footer{
  flex:0 0 auto;
  padding:8px 14px 10px;
  border-top:1px solid rgba(255,255,255,.1);
  background:rgba(9,13,21,.96);
}
.sk-recruit-meta{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  margin-bottom:7px;font-size:12px;
}
.sk-recruit-cost{
  font-weight:800;padding:3px 9px;border-radius:999px;
  background:rgba(233,185,73,.18);border:1px solid rgba(233,185,73,.65);color:#ffe494;
}
.sk-recruit-cost.free{
  background:rgba(34,197,94,.2);border-color:rgba(74,222,128,.7);color:#86efac;
}
.sk-recruit-actions{display:flex;gap:8px}
.sk-recruit-btn{
  flex:1;min-height:40px;border-radius:9px;font:800 13px/1 Inter,system-ui,sans-serif;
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
  flex:0 0 92px;background:rgba(255,255,255,.08);
  border-color:rgba(255,255,255,.22);color:#e2e8f0;
}

/* Hide completely when Tactical Map / any panel is open */
body.panel-open .sk-army-hud,
body.panel-open .sk-army-pill,
body.panel-open .sk-dragon-boss,
body.panel-open .sk-recruit-backdrop{
  display:none!important;
}

/* Mobile-friendly: ZERO backdrop-filter blur + compact sizing above joystick */
@media (pointer:coarse),(max-width:900px){
  .sk-army-hud,
  .sk-army-pill,
  .sk-recruit-backdrop{
    backdrop-filter:none!important;
    -webkit-backdrop-filter:none!important;
  }
  .sk-army-hud{
    top:calc(max(10px,env(safe-area-inset-top,0px)) + 112px);
    left:max(10px,env(safe-area-inset-left,0px));
    width:214px;
    padding:6px 8px 7px;
  }
  .sk-army-pill{
    top:calc(max(10px,env(safe-area-inset-top,0px)) + 112px);
    left:max(10px,env(safe-area-inset-left,0px));
    min-height:30px;padding:4px 10px;font-size:11px;
  }
  .sk-army-count{font-size:11px}
  .sk-army-hide{width:26px;height:26px;min-width:26px;min-height:26px;font-size:15px}
  .sk-army-cmd{min-height:28px;font-size:9.5px;padding:2px}
  .sk-army-cmd kbd{display:none}
}
@media (max-height:520px){
  .sk-recruit-card{width:min(540px,100%);border-radius:12px}
  .sk-recruit-head{padding:7px 12px 6px}
  .sk-recruit-head h2{font-size:15.5px}
  .sk-recruit-body{padding:7px 12px 6px}
  .sk-recruit-classes{margin-bottom:6px;gap:5px}
  .sk-recruit-cls{padding:5px 4px;font-size:10.5px}
  .sk-recruit-desc{font-size:11px;margin:0 0 6px}
  .sk-recruit-stats{padding:6px 9px;gap:4px;margin-bottom:6px}
  .sk-recruit-special{padding:4px 8px;font-size:10.5px}
  .sk-recruit-footer{padding:6px 12px 8px}
  .sk-recruit-meta{margin-bottom:5px;font-size:11.5px}
  .sk-recruit-btn{min-height:36px;font-size:12.5px}
}
body.mobile-hud .sk-army-hud,
body.touch .sk-army-hud,
body.mobile-hud .sk-army-pill,
body.touch .sk-army-pill,
body.mobile-hud .sk-recruit-backdrop,
body.touch .sk-recruit-backdrop{
  backdrop-filter:none!important;
  -webkit-backdrop-filter:none!important;
}
`

const ARMY_HUD_HIDE_KEY = 'skylance_army_hud_hidden'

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
    this._armyHidden = false
    try {
      this._armyHidden = globalThis.localStorage?.getItem(ARMY_HUD_HIDE_KEY) === '1'
    } catch {}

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

  _setArmyHidden(hidden) {
    this._armyHidden = !!hidden
    try {
      globalThis.localStorage?.setItem(ARMY_HUD_HIDE_KEY, this._armyHidden ? '1' : '0')
    } catch {}
    this.update()
  }

  _bindTap(el, handler) {
    if (!el) return
    let armed = false
    let lastAt = 0
    const fire = (e) => {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
      if (now - lastAt < 300) return
      lastAt = now
      handler(e)
    }
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      e.preventDefault()
      e.stopPropagation()
      armed = true
    })
    el.addEventListener('pointercancel', () => { armed = false })
    el.addEventListener('pointerup', (e) => {
      e.preventDefault()
      e.stopPropagation()
      if (!armed) return
      armed = false
      fire(e)
    })
    el.addEventListener('click', (e) => {
      e.preventDefault()
      e.stopPropagation()
      fire(e)
    })
  }

  _buildSquadBar() {
    const bar = document.createElement('section')
    bar.className = 'sk-army-hud'
    bar.hidden = true
    bar.setAttribute('aria-label', 'Frontier Army Squad')
    bar.innerHTML = `
      <div class="sk-army-top">
        <div class="sk-army-title-wrap">
          <span class="sk-army-count">Army: 0 / ${MAX_ARMY_SIZE}</span>
          <span class="sk-army-vet" hidden>★ 0</span>
        </div>
        <button type="button" class="sk-army-hide" aria-label="Hide Army Bar" title="Hide Army Bar">−</button>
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
    this._bindTap(bar.querySelector('.sk-army-hide'), () => this._setArmyHidden(true))
    bar.querySelectorAll('.sk-army-cmd').forEach((btn) => {
      this._bindTap(btn, () => {
        const cmd = btn.dataset.cmd
        this.armySystem?.setCommand?.(cmd, this.game)
        this.update(this.armySystem?.getSquadStats?.(), this.armySystem?.getActiveBoss?.())
      })
    })
    const pill = document.createElement('button')
    pill.type = 'button'
    pill.className = 'sk-army-pill'
    pill.hidden = true
    pill.setAttribute('aria-label', 'Show Army Bar')
    pill.textContent = `🛡 Army 0/${MAX_ARMY_SIZE} ▾`
    this._guardPointer(pill)
    this._bindTap(pill, () => this._setArmyHidden(false))

    this.squadEl = bar
    this.squadPillEl = pill
    this._countEl = bar.querySelector('.sk-army-count')
    this._vetEl = bar.querySelector('.sk-army-vet')
    this._chipShield = bar.querySelector('[data-chip="shield"]')
    this._chipArcher = bar.querySelector('[data-chip="archer"]')
    this._chipCavalry = bar.querySelector('[data-chip="cavalry"]')
    this._cmdBtns = [...bar.querySelectorAll('.sk-army-cmd')]
    this.parent.appendChild(bar)
    this.parent.appendChild(pill)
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
        <div class="sk-recruit-body">
          <div class="sk-recruit-classes">
            ${Object.values(SOLDIER_CLASSES).map((c) => `
              <button type="button" class="sk-recruit-cls ${c.id === spec.id ? 'active' : ''}" data-class="${c.id}">
                <span>${c.icon}</span>
                <span>${c.name}</span>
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
        </div>
        <div class="sk-recruit-footer">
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
      </div>
    `

    const card = this.modalEl.querySelector('.sk-recruit-card')
    this._guardPointer(card)

    this.modalEl.querySelectorAll('[data-class]').forEach((btn) => {
      this._bindTap(btn, () => {
        this._selectedClass = btn.dataset.class
        this._renderRecruitCard()
      })
    })
    this.modalEl.querySelectorAll('[data-action="close"]').forEach((btn) => {
      this._bindTap(btn, () => this.closeRecruitModal())
    })
    const recruitBtn = this.modalEl.querySelector('[data-action="recruit"]')
    if (recruitBtn) {
      this._bindTap(recruitBtn, () => {
        if (recruitBtn.disabled) return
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
      if (this.squadPillEl) this.squadPillEl.hidden = true
    } else {
      const alive = s.alive ?? s.total
      const max = s.max ?? MAX_ARMY_SIZE
      if (this._armyHidden) {
        this.squadEl.hidden = true
        if (this.squadPillEl) {
          this.squadPillEl.hidden = false
          this.squadPillEl.textContent = `🛡 Army ${alive}/${max} ▾`
        }
      } else {
        this.squadEl.hidden = false
        if (this.squadPillEl) this.squadPillEl.hidden = true
        this._countEl.textContent = `Army: ${alive} / ${max}`
        if (s.veterans > 0) {
          this._vetEl.hidden = false
          this._vetEl.textContent = `★ ${s.veterans}`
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
    this.squadPillEl?.remove?.()
    this.bossEl?.remove?.()
    this.modalEl?.remove?.()
  }
}
