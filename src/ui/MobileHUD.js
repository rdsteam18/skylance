// src/ui/MobileHUD.js
// Landscape touch HUD. No dependencies.
const ICON = {
  attack: '<path d="M5 19 17 7V4h-3L4 16M4 13l7 7M7 17l-3 3"/>',
  jump: '<path d="M6 12l6-7 6 7M6 19l6-7 6 7"/>',
  dodge: '<path d="M20 12a8 8 0 1 1-3-6.2M17 2v4h-4"/>',
  parry: '<path d="M12 3l8 3v5c0 5-3.5 8.500-8 10-4.500-1.500-8-5-8-10V6z"/>',
  interact: '<path d="M9 12V5a1.500 1.500 0 0 1 3 0v6m0-1a1.500 1.500 0 0 1 3 0v2m0-1a1.500 1.500 0 0 1 3 0v4c0 4-2.500 6-6 6s-4-1-7-7c0-2 2-2 4 1"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  food: '<path d="M4 12h16a8 8 0 0 1-16 0zM9 8c0-2 2-2 2-4M14 8c0-2 2-2 2-4"/>',
  left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>',
  gas: '<path d="M6 14l6-8 6 8M9 14v5h6v-5"/>', brake: '<path d="M6 6h12v12H6z"/>', exit: '<path d="M14 4h6v16h-6M4 12h11m-4-4l4 4-4 4"/>',
};
const icon = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
export const WEAPON_NAMES = ['Sabres', 'Sword', 'Spear', 'Hammer', 'Bow', 'Fists'];

const CSS = `
.mh{--u:1;--ink:#f4f1ea;--glass:rgba(14,18,24,.55);--line:rgba(244,241,234,.22);--hp:#e5484d;--st:#e9b949;
  --l:max(10px,env(safe-area-inset-left,0px));--r:max(10px,env(safe-area-inset-right,0px));
  --t:max(8px,env(safe-area-inset-top,0px));--b:max(10px,env(safe-area-inset-bottom,0px));
  position:fixed;inset:0;height:100dvh;z-index:20;pointer-events:none;color:var(--ink);
  font:600 12px/1.25 system-ui,sans-serif;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;opacity:var(--op,1)}
.mh *{box-sizing:border-box}
.mh button{pointer-events:auto;touch-action:none;background:var(--glass);border:1.5px solid var(--line);color:inherit;font:inherit;
  display:grid;place-items:center;padding:0;cursor:pointer}
.mh button.on{background:rgba(233,185,73,.45);border-color:var(--st)}
.mh svg{width:52%;height:52%;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.mh .zone{position:absolute;top:0;bottom:0;pointer-events:auto;touch-action:none}
.mh .lookzone{inset:0;width:100%;height:100%;z-index:0}
.mh .stickhit{position:absolute;left:calc(var(--l) + 6px);bottom:var(--b);width:calc(151.2px*var(--u));height:calc(151.2px*var(--u));
  border-radius:50%;pointer-events:auto;touch-action:none;z-index:2;display:grid;place-items:center}
.mh .stick{position:relative;width:calc(112px*var(--u));height:calc(112px*var(--u));
  border-radius:50%;border:1.5px solid var(--line);background:rgba(14,18,24,.32);opacity:.78;pointer-events:none;transition:opacity .12s,border-color .12s}
.mh .stick.active{opacity:1;border-color:rgba(244,241,234,.55)}
.mh .stick i{position:absolute;left:50%;top:50%;width:44%;height:44%;margin:-22% 0 0 -22%;border-radius:50%;
  background:rgba(244,241,234,.62);transition:transform .12s ease-out}
.mh .stick.active i{transition:none;background:rgba(244,241,234,.82)}
.mh .stick.sprint{border-color:var(--st);box-shadow:0 0 0 4px rgba(233,185,73,.25)}
.mh .id{position:absolute;left:var(--l);top:var(--t);display:flex;gap:8px;align-items:center;z-index:2;pointer-events:none}
.mh .id button{pointer-events:auto}
.mh .crest{width:40px;height:40px;display:grid;place-items:center;background:var(--glass);border:1.5px solid var(--st);transform:rotate(45deg) scale(.78);border-radius:8px}
.mh .crest b{transform:rotate(-45deg);font-size:16px}
.mh .bars{width:min(calc(150px*var(--u)),19vw)}.mh .bar{height:8px;border-radius:4px;background:rgba(0,0,0,.5);overflow:hidden;margin-top:4px}
.mh .bar i{display:block;height:100%;background:var(--hp);transform-origin:left}
.mh .bar.st{height:5px}.mh .bar.st i{background:var(--st)}
.mh .food{width:44px;height:44px;border-radius:12px}
.mh .quest{position:absolute;left:var(--l);top:calc(var(--t) + 48px);max-width:200px;border-radius:10px;padding:6px 10px;text-align:left;display:block!important;min-height:30px;z-index:2}
.mh .quest small{display:block;color:var(--st);font-size:10px;letter-spacing:.06em}.mh .quest.min span{display:none}
.mh .compass{position:absolute;left:50%;top:var(--t);width:min(240px,26vw);height:26px;transform:translateX(-50%);overflow:hidden;
  border-radius:13px;background:var(--glass);border:1px solid var(--line);z-index:1;pointer-events:none}
.mh .compass span{position:absolute;top:4px;left:50%;width:30px;margin-left:-15px;text-align:center}
.mh .compass::after{content:"";position:absolute;left:50%;bottom:0;width:2px;height:6px;background:var(--st)}
.mh .tr{position:absolute;right:var(--r);top:var(--t);display:flex;gap:8px;align-items:flex-start;z-index:2;pointer-events:none}
.mh .tr button{pointer-events:auto}
.mh .map{position:relative;flex:none;width:calc(96px*var(--u));height:calc(96px*var(--u));padding:0;border-radius:50%;overflow:hidden;background:#0d1b28;border:2px solid rgba(255,213,104,.6);box-shadow:0 2px 12px rgba(0,0,0,.5)}
.mh .map canvas{display:block;width:100%;height:100%;border-radius:50%}
.mh .col{display:flex;flex-direction:column;gap:6px;align-items:flex-end}
.mh .clock{background:var(--glass);border:1px solid var(--line);border-radius:9px;padding:4px 8px;font-variant-numeric:tabular-nums}
.mh .menu{width:44px;height:44px;border-radius:12px}
.mh .pad{position:absolute;right:var(--r);bottom:var(--b);width:0;height:0;z-index:2}
.mh .act{position:absolute;border-radius:50%;width:calc(var(--s)*var(--u));height:calc(var(--s)*var(--u));right:calc(var(--x)*var(--u));bottom:calc(var(--y)*var(--u))}
.mh .attack{--s:80px;--x:6px;--y:6px;background:rgba(229,72,77,.6)}
.mh .jump{--s:58px;--x:100px;--y:4px}.mh .dodge{--s:58px;--x:82px;--y:76px}.mh .parry{--s:58px;--x:8px;--y:100px}
.mh .use{--s:54px;--x:170px;--y:44px;border-color:var(--st)}
.mh .use em{position:absolute;bottom:100%;margin-bottom:4px;font-style:normal;white-space:nowrap;background:var(--glass);padding:2px 8px;border-radius:6px}
.mh .weapon{--x:80px;--y:144px;--s:48px;border-radius:14px;font-size:10px;line-height:1.05;padding:0 3px;overflow:hidden;text-overflow:ellipsis}
.mh .weapon.open{background:rgba(233,185,73,.38);border-color:var(--st)}
.mh .wheel{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(var(--b) + 6px);
  max-width:calc(100vw - 260px);min-width:196px;display:flex;flex-wrap:wrap;justify-content:center;gap:6px;
  padding:6px;border-radius:16px;background:rgba(10,14,20,.82);border:1px solid var(--line);
  box-shadow:0 8px 24px rgba(0,0,0,.45);backdrop-filter:blur(6px);pointer-events:auto;touch-action:none;z-index:3}
.mh .wheel button{min-width:calc(62px*var(--u));height:44px;padding:0 8px;border-radius:11px;font-size:10px;line-height:1.1;
  background:rgba(20,26,34,.92);display:flex;align-items:center;justify-content:center;gap:4px;white-space:nowrap}
.mh .wheel button small{font-size:9px;opacity:.65;font-weight:700}
.mh .wheel button span{overflow:hidden;text-overflow:ellipsis;max-width:72px}
.mh .wheel button.on{background:rgba(233,185,73,.42);border-color:var(--st);color:#fff}
.mh .wheel button.on small{opacity:1;color:var(--st)}
.mh .drive{position:absolute;bottom:var(--b);display:flex;gap:12px;align-items:flex-end;z-index:2}
.mh .drive.steer{left:calc(var(--l) + 16px)}.mh .drive.pedal{right:var(--r)}
.mh .drive button{width:calc(72px*var(--u));height:calc(72px*var(--u));border-radius:18px}
.mh .drive .gas{height:calc(104px*var(--u));background:rgba(70,167,88,.55)}
.mh .sheet{position:absolute;inset:0;background:rgba(8,10,14,.82);pointer-events:auto;display:grid;place-content:center;gap:12px;
  padding:var(--t) var(--r) var(--b) var(--l);text-align:center;overflow:auto;z-index:4}
.mh .grid{display:grid;grid-template-columns:repeat(3,120px);gap:10px;justify-content:center}
.mh .grid button{height:46px;border-radius:12px}
.mh label{display:flex;gap:10px;align-items:center;justify-content:space-between;min-height:34px}
.mh input{pointer-events:auto;width:160px}
.mh.lefty .pad{right:auto;left:var(--l)}.mh.lefty .act{right:auto;left:calc(var(--x)*var(--u))}
.mh.lefty .stickhit{left:auto;right:calc(var(--r) + 6px)}
.mh.photo>:not(.lookzone):not(.photoexit){display:none}
.mh .photoexit{position:absolute;right:var(--r);top:var(--t);width:auto;padding:8px 14px;border-radius:10px;z-index:2}
.mh .rotate{display:none}
@media (orientation:portrait){.mh .rotate{display:grid;z-index:5}}
.mh [hidden]{display:none!important}
`;

const SHORT_NAMES = {
  sabres: 'Sabres',
  sword: 'Sword',
  spear: 'Spear',
  hammer: 'Hammer',
  bow: 'Bow',
  fists: 'Fists',
};

function normalizeWeapon(w, i) {
  if (typeof w === 'string') {
    const id = w.toLowerCase();
    return { id, name: SHORT_NAMES[id] || w, fullName: w };
  }
  const def = w?.def || w;
  const id = String(def?.id || `w${i}`).toLowerCase();
  const fullName = String(def?.name || SHORT_NAMES[id] || WEAPON_NAMES[i] || `W${i + 1}`);
  const name = SHORT_NAMES[id] || fullName;
  return { id, name, fullName };
}

export class MobileHUD {
  constructor({ parent = document.body, on = {} } = {}) {
    this.on = on;
    this.move = { x: 0, y: 0, sprint: false };
    this.look = { x: 0, y: 0 };
    this.zoomDelta = 0;
    this.drive = { steer: 0, gas: false, brake: false };
    this._left = false;
    this._right = false;
    this.mode = 'foot';
    this.weapon = 0;
    this._weapons = [];
    this._weaponsSig = '';
    this._pendingWeapon = null;
    this._pendingUntil = 0;
    this._held = new Map();
    this._holdSeq = 0;
    this._stickId = null;
    this._stickReset = null;
    this._lookPtrs = new Map();
    this._midPrev = null;
    this._pinchPrevDist = null;
    this._lookReset = null;
    this.style = document.createElement('style');
    this.style.textContent = CSS;
    document.head.append(this.style);
    const el = this.el = document.createElement('div');
    el.className = 'mh';
    el.innerHTML = `
      <div class="zone lookzone"></div><div class="stickhit"><div class="stick"><i></i></div></div>
      <div class="id"><div class="crest"><b>K</b></div>
        <div class="bars"><div>Kestrel · Lv 1</div><div class="bar hp"><i></i></div><div class="bar st"><i></i></div></div>
        <button class="food" aria-label="Eat food">${icon('food')}</button></div>
      <button class="quest"><small>MAIN QUEST</small><span></span></button>
      <div class="compass"></div>
      <div class="tr"><div class="col"><div class="clock">16:30</div><button class="menu" aria-label="Menu">${icon('menu')}</button></div>
        <button class="map" aria-label="Open map"><canvas width="192" height="192"></canvas></button></div>
      <div class="pad">
        <button class="act attack" aria-label="Attack">${icon('attack')}</button>
        <button class="act jump" aria-label="Jump">${icon('jump')}</button>
        <button class="act dodge" aria-label="Dodge">${icon('dodge')}</button>
        <button class="act parry" aria-label="Parry">${icon('parry')}</button>
        <button class="act use" aria-label="Interact" hidden>${icon('interact')}<em></em></button>
        <button class="act weapon" aria-label="Change weapon" aria-expanded="false"></button></div>
      <div class="wheel" hidden></div>
      <div class="drive steer" hidden><button data-d="left" aria-label="Steer left">${icon('left')}</button><button data-d="right" aria-label="Steer right">${icon('right')}</button></div>
      <div class="drive pedal" hidden><button data-d="exit" aria-label="Exit vehicle">${icon('exit')}</button><button data-d="brake" aria-label="Brake">${icon('brake')}</button><button data-d="gas" class="gas" aria-label="Gas">${icon('gas')}</button></div>
      <div class="sheet main" hidden><div class="grid">
        ${['Map', 'Drone', 'Photo', 'Bag', 'Gear', 'Emotes', 'Lock-On', 'Debug', 'Settings', 'Fullscreen'].map((n) => `<button data-t="${n}">${n}</button>`).join('')}
        </div><button data-t="Resume" style="height:44px;border-radius:12px">Resume</button></div>
      <div class="sheet settings" hidden><div>
        <label>Button size <input type="range" data-s="u" min="0.85" max="1.2" step="0.05"></label>
        <label>HUD opacity <input type="range" data-s="op" min="0.4" max="1" step="0.05"></label>
        <label>Camera speed <input type="range" data-s="cam" min="0.5" max="2" step="0.1"></label>
        <label>Left-handed <input type="checkbox" data-s="lefty"></label></div>
        <button data-t="Resume" style="height:44px;width:200px;margin:auto;border-radius:12px">Done</button></div>
      <button class="photoexit" hidden>Exit photo mode</button>
      <div class="sheet rotate"><div>Rotate your phone to landscape</div></div>`;
    parent.append(el);
    this.$ = (s) => el.querySelector(s);
    this._build();
    this._loadSettings();
    this._onHide = () => this.releaseAll();
    document.addEventListener('visibilitychange', this._onHide);
    window.addEventListener('blur', this._onHide);
  }

  _hold(button, down, up) {
    const bid = ++this._holdSeq;
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const key = `btn:${bid}:${e.pointerId}`;
      this._release(key);
      try { button.setPointerCapture(e.pointerId); } catch {}
      button.classList.add('on');
      navigator.vibrate?.(10);
      this._held.set(key, () => { button.classList.remove('on'); up?.(); });
      down();
    });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(t, (e) => this._release(`btn:${bid}:${e.pointerId}`));
    }
  }

  _release(key) {
    const f = this._held.get(key);
    if (f) { this._held.delete(key); f(); }
  }

  releaseAll() {
    for (const key of [...this._held.keys()]) this._release(key);
    this._stickReset?.();
    this._lookReset?.();
    this.move.x = 0; this.move.y = 0; this.move.sprint = false;
    this.look.x = 0; this.look.y = 0;
    this.zoomDelta = 0;
    this.drive.steer = 0; this.drive.gas = false; this.drive.brake = false;
    this._left = false; this._right = false;
    this.el.querySelectorAll('button.on').forEach((b) => {
      if (!b.closest('.wheel')) b.classList.remove('on');
    });
    const knob = this.$('.stick i');
    if (knob) knob.style.transform = '';
    const stick = this.$('.stick');
    if (stick) stick.classList.remove('sprint', 'active');
    this._setWheelOpen(false);
  }

  _setWheelOpen(open) {
    const wheel = this.$('.wheel');
    const btn = this.$('.weapon');
    if (wheel) wheel.hidden = !open;
    if (btn) {
      btn.classList.toggle('open', !!open);
      btn.setAttribute('aria-expanded', String(!!open));
    }
  }

  _build() {
    const on = this.on;
    this._hold(this.$('.attack'), () => on.attack?.());
    this._hold(this.$('.jump'), () => on.jump?.());
    this._hold(this.$('.dodge'), () => on.dodge?.());
    this._hold(this.$('.parry'), () => on.parry?.(true), () => on.parry?.(false));
    this._hold(this.$('.use'), () => on.interact?.());
    this._hold(this.$('.food'), () => on.food?.());
    this._hold(this.$('.weapon'), () => this._setWheelOpen(this.$('.wheel').hidden));

    // Prevent container chrome/gaps from leaking pointerdown into .lookzone
    for (const sel of ['.wheel', '.quest', '.menu', '.map', '.photoexit']) {
      this.$(sel)?.addEventListener('pointerdown', (e) => e.stopPropagation());
    }

    this.setWeapons(WEAPON_NAMES);
    this.setWeapon(0);

    const d = this.drive;
    const axis = () => { d.steer = (this._right ? 1 : 0) - (this._left ? 1 : 0); };
    this._hold(this.$('[data-d=left]'), () => { this._left = true; axis(); }, () => { this._left = false; axis(); });
    this._hold(this.$('[data-d=right]'), () => { this._right = true; axis(); }, () => { this._right = false; axis(); });
    this._hold(this.$('[data-d=gas]'), () => { d.gas = true; }, () => { d.gas = false; });
    this._hold(this.$('[data-d=brake]'), () => { d.brake = true; }, () => { d.brake = false; });
    this._hold(this.$('[data-d=exit]'), () => on.interact?.());

    this.$('.quest').addEventListener('click', () => this.$('.quest').classList.toggle('min'));
    this.$('.menu').addEventListener('click', () => { this.releaseAll(); this.$('.main').hidden = false; });
    this.$('.map').addEventListener('click', () => on.tool?.('Map'));
    this.$('.photoexit').addEventListener('click', () => { this.el.classList.remove('photo'); this.$('.photoexit').hidden = true; on.tool?.('Photo'); });
    this.el.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => {
      const name = b.dataset.t;
      this.$('.main').hidden = true; this.$('.settings').hidden = true;
      if (name === 'Settings') this.$('.settings').hidden = false;
      else if (name === 'Photo') { this.el.classList.add('photo'); this.$('.photoexit').hidden = false; on.tool?.('Photo'); }
      else if (name === 'Fullscreen') this.fullscreen();
      else if (name !== 'Resume') on.tool?.(name);
    }));
    this._stick();
    this._look();
    this.setHeading(0);
  }

  _stick() {
    const hit = this.$('.stickhit'), stick = this.$('.stick'), knob = stick.firstElementChild;
    const reset = () => {
      this._stickId = null;
      this.move.x = 0; this.move.y = 0; this.move.sprint = false;
      knob.style.transform = '';
      stick.classList.remove('sprint', 'active');
    };
    this._stickReset = reset;

    const update = (e) => {
      const rect = stick.getBoundingClientRect();
      const R = rect.width / 2;
      if (!Number.isFinite(R) || R < 1) return;
      const ox = rect.left + R, oy = rect.top + R;
      let x = (e.clientX - ox) / R, y = (e.clientY - oy) / R;
      const len = Math.hypot(x, y);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(len)) return;
      this.move.sprint = len > 1.35;
      if (len > 1) { x /= len; y /= len; }
      const dead = len < 0.12;
      this.move.x = dead ? 0 : x;
      this.move.y = dead ? 0 : -y;
      knob.style.transform = `translate(${x * R * 0.7}px,${y * R * 0.7}px)`;
      stick.classList.toggle('sprint', this.move.sprint);
    };

    hit.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this._stickId !== null && this._stickId !== e.pointerId) return;
      if (this._stickId === e.pointerId) reset();
      this._stickId = e.pointerId;
      stick.classList.add('active');
      try { hit.setPointerCapture(e.pointerId); } catch {}
      update(e);
    });
    hit.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this._stickId) return;
      update(e);
    });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      hit.addEventListener(t, (e) => { if (e.pointerId === this._stickId) reset(); });
    }
  }

  _look() {
    const zone = this.$('.lookzone');
    const seedAnchor = () => {
      const n = this._lookPtrs.size;
      if (n === 0) {
        this._midPrev = null;
        this._pinchPrevDist = null;
      } else if (n === 1) {
        const a = this._lookPtrs.values().next().value;
        this._midPrev = { x: a.x, y: a.y };
        this._pinchPrevDist = null;
      } else {
        const it = this._lookPtrs.values();
        const a = it.next().value, b = it.next().value;
        this._midPrev = { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
        this._pinchPrevDist = Math.hypot(a.x - b.x, a.y - b.y);
      }
    };

    this._lookReset = () => {
      this._lookPtrs.clear();
      this._midPrev = null;
      this._pinchPrevDist = null;
      this.look.x = 0; this.look.y = 0;
      this.zoomDelta = 0;
    };

    zone.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (this._lookPtrs.size >= 2 && !this._lookPtrs.has(e.pointerId)) return;
      if (this._lookPtrs.size === 0 && !this.$('.wheel').hidden) this._setWheelOpen(false);
      e.preventDefault();
      this._lookPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { zone.setPointerCapture(e.pointerId); } catch {}
      seedAnchor();
    });
    zone.addEventListener('pointermove', (e) => {
      const pt = this._lookPtrs.get(e.pointerId);
      if (!pt) return;
      pt.x = e.clientX;
      pt.y = e.clientY;
      const k = this.settings?.cam ?? 1;
      if (this._lookPtrs.size === 1) {
        if (this._midPrev) {
          const dx = pt.x - this._midPrev.x, dy = pt.y - this._midPrev.y;
          if (Number.isFinite(dx) && Number.isFinite(dy)) {
            this.look.x += dx * k;
            this.look.y += dy * k;
          }
        }
        this._midPrev = { x: pt.x, y: pt.y };
        this._pinchPrevDist = null;
      } else {
        const it = this._lookPtrs.values();
        const a = it.next().value, b = it.next().value;
        const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5;
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (this._midPrev) {
          const dx = mx - this._midPrev.x, dy = my - this._midPrev.y;
          if (Number.isFinite(dx) && Number.isFinite(dy)) {
            this.look.x += dx * k;
            this.look.y += dy * k;
          }
        }
        if (this._pinchPrevDist !== null && Number.isFinite(dist)) {
          const dz = this._pinchPrevDist - dist;
          if (Number.isFinite(dz)) this.zoomDelta += dz;
        }
        this._midPrev = { x: mx, y: my };
        this._pinchPrevDist = dist;
      }
    });
    const end = (e) => {
      if (!this._lookPtrs.has(e.pointerId)) return;
      this._lookPtrs.delete(e.pointerId);
      seedAnchor();
    };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(t, end);
  }

  takeLook(out = {}) {
    out.x = Number.isFinite(this.look.x) ? this.look.x : 0;
    out.y = Number.isFinite(this.look.y) ? this.look.y : 0;
    this.look.x = this.look.y = 0;
    return out;
  }

  takeZoom() {
    const z = this.zoomDelta;
    this.zoomDelta = 0;
    return Number.isFinite(z) ? z : 0;
  }

  _loadSettings() {
    this.settings = { u: innerHeight < 380 ? 0.9 : 1, op: 1, cam: 1, lefty: false };
    try { Object.assign(this.settings, JSON.parse(localStorage.getItem('mobileHud') || '{}')); } catch {}
    this.el.querySelectorAll('[data-s]').forEach((input) => {
      const k = input.dataset.s;
      if (input.type === 'checkbox') input.checked = this.settings[k]; else input.value = this.settings[k];
      input.addEventListener('input', () => {
        this.settings[k] = input.type === 'checkbox' ? input.checked : Number(input.value);
        this._applySettings();
        try { localStorage.setItem('mobileHud', JSON.stringify(this.settings)); } catch {}
      });
    });
    this._applySettings();
  }

  _applySettings() {
    this.el.style.setProperty('--u', this.settings.u);
    this.el.style.setProperty('--op', this.settings.op);
    this.el.classList.toggle('lefty', this.settings.lefty);
  }

  async fullscreen() {
    try {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      await screen.orientation?.lock?.('landscape');
    } catch {}
  }

  setMode(mode) {
    if (mode === this.mode) return;
    this.releaseAll();
    this.mode = mode;
    const foot = mode === 'foot';
    this.$('.pad').hidden = !foot; this.$('.stickhit').hidden = !foot;
    this.$('.food').hidden = !foot; this._setWheelOpen(false);
    this.$('.steer').hidden = foot; this.$('.pedal').hidden = foot;
  }

  setStats(hp, stamina) {
    this.$('.hp i').style.transform = `scaleX(${hp})`;
    this.$('.st i').style.transform = `scaleX(${stamina})`;
  }
  setQuest(act, text) { this.$('.quest small').textContent = act; this.$('.quest span').textContent = text; }
  setClock(h, m) { this.$('.clock').textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; }

  setWeapons(list) {
    if (!Array.isArray(list) || !list.length) return;
    const normalized = list.map((w, i) => normalizeWeapon(w, i));
    const sig = normalized.map((w) => `${w.id}:${w.name}`).join('|');
    if (sig === this._weaponsSig) return;
    this._weapons = normalized;
    this._weaponsSig = sig;
    const wheel = this.$('.wheel');
    wheel.innerHTML = '';
    normalized.forEach((w, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', w.fullName);
      const idx = document.createElement('small');
      idx.textContent = String(i + 1);
      const label = document.createElement('span');
      label.textContent = w.name;
      b.append(idx, label);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        navigator.vibrate?.(10);
        this._pendingWeapon = i;
        this._pendingUntil = performance.now() + 900;
        this._applyWeaponUI(i);
        this._setWheelOpen(false);
        this.on.weapon?.(i);
      });
      wheel.append(b);
    });
    const active = this._pendingWeapon !== null ? this._pendingWeapon : this.weapon;
    this._applyWeaponUI(Math.min(active, normalized.length - 1));
  }

  _applyWeaponUI(i) {
    const max = Math.max(0, this._weapons.length - 1);
    const idx = Math.max(0, Math.min(max, Number.isFinite(i) ? i : 0));
    this.weapon = idx;
    const w = this._weapons[idx];
    const btn = this.$('.weapon');
    if (btn) btn.textContent = w ? w.name : (WEAPON_NAMES[idx] || '');
    this.$('.wheel')?.querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k === idx));
  }

  setWeapon(i) {
    if (this._pendingWeapon !== null) {
      if (i === this._pendingWeapon) {
        this._pendingWeapon = null;
        this._pendingUntil = 0;
      } else if (performance.now() < this._pendingUntil) {
        this._applyWeaponUI(this._pendingWeapon);
        return;
      } else {
        this._pendingWeapon = null;
        this._pendingUntil = 0;
      }
    }
    this._applyWeaponUI(i);
  }

  setInteract(label) {
    this.$('.use').hidden = !label;
    if (label) this.$('.use em').textContent = label;
  }
  setHeading(h) {
    const c = this.$('.compass');
    if (!this._marks) {
      this._marks = ['N', 'E', 'S', 'W'].map((t) => { const s = document.createElement('span'); s.textContent = t; c.append(s); return s; });
    }
    this._marks.forEach((s, i) => {
      const d = Math.atan2(Math.sin(i * Math.PI / 2 - h), Math.cos(i * Math.PI / 2 - h));
      s.style.transform = `translateX(${d * 75}px)`;
    });
  }
  drawMinimap(fn) {
    const c = this.$('.map canvas');
    if (c) fn(c.getContext('2d'), c.width, c);
  }

  dispose() {
    this.releaseAll();
    document.removeEventListener('visibilitychange', this._onHide);
    window.removeEventListener('blur', this._onHide);
    this.el.remove(); this.style.remove();
  }
}
