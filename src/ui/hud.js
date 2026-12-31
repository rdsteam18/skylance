import { icon, portrait } from './icons.js'
import { TacticalMap } from './map.js'
import { kits, ALL_EMOTES } from '../core/game.js'
import { ground } from '../world/terrain.js'
import { touch } from '../core/input.js'
import { V, clamp, PI, sin, cos, distance } from '../core/kit.js'
const $ = (id) => document.getElementById(id)
const button = (key, symbol, label, cap = '') =>
  `<button data-key="${key}" title="${label}" aria-label="${label}">${symbol ? icon(symbol) : ''}${cap ? '<kbd>' + cap + '</kbd>' : ''}<span>${label}</span></button>`
const close = '<button class="close" aria-label="Close">' + icon('close') + '</button>'
const range = (name, label, min, max, step) =>
  `<label>${label}<output data-for="${name}"></output><input type="range" aria-label="${label}" data-setting="${name}" min="${min}" max="${max}" step="${step}"></label>`
const check = (name, label) =>
  `<label class="toggle">${label}<input type="checkbox" data-setting="${name}"></label>`
const lighting = range('sun', 'Sun elevation', 5, 78, 1) + range('rain', 'Rain & wetness', 0, 1, 0.01)
export function layout() {
  document.body.classList.toggle('touch', touch)
  $('ui').innerHTML = `
 <div id="hud">
  <div id="identity"><div class="crest"><div>${icon('hunter')}</div></div>
   <div class="stats"><div class="name">Kestrel <strong id="level">LV. 01</strong><span id="hptext"></span></div>
   <div class="bar"><i id="hp"></i></div><div class="bar thin"><i id="energy"></i></div><button id="food" data-key="KeyE" title="Eat Food (+35 HP)"><kbd>E</kbd><span>🍖 2</span></button></div>
  </div>
  <section id="quest">
   <div class="eyebrow">${icon('gem')} <span id="questkind">MAIN QUEST</span> <div id="steps"></div></div>
   <h2>Operation: Iron Rail</h2><div id="objective"></div>
  </section>
  <canvas id="compass" width="840" height="116"></canvas>
  <div id="clock"></div>
  <button id="radar" aria-label="Tactical map" data-key="KeyM"><canvas id="minimap"></canvas><kbd>M</kbd></button>
  <div id="location">${icon('pin')}<span id="region"></span></div>
  <div id="karma" hidden aria-label="Wanted Alert Level"></div>
  <div id="gold" title="Gold (Mahni) · Press [O] for Shop">🪙 100</div>
  <button id="camMode" title="Switch Camera View [V]">🎥 Free View</button>
  <div id="timetable" hidden></div>
  <div id="bubble" hidden></div>
  <div id="guide">${icon('gem')}<span></span></div>
  <div id="boss" hidden><small id="enemy"></small><div class="bar"><i id="health"></i></div><div class="bar thin"><i id="stagger"></i></div><b id="warning"></b></div>
  <button id="prompt" data-key="KeyF" hidden><kbd>F</kbd><b></b></button>
  <div id="dialog">${portrait}<div><strong>Emul</strong><p id="tip"></p></div><span>◆</span><button id="dialogHide" type="button" aria-label="Hide Emul message" title="Hide Emul">−</button></div>
  <button id="dialogShow" type="button" aria-label="Show Emul message" title="Show Emul" hidden>Emul 💬<i class="dot" hidden></i></button>
  <div id="shortcuts">${button('KeyM', '', 'Map', 'M')}${button('KeyC', '', 'Drone', 'C')}${button('KeyP', '', 'Photo', 'P')}${button('Escape', 'settings', 'Settings')}</div>
  <div id="skills">
   ${button('KeyR', 'dodge', 'Dodge', 'R')}${button('KeyQ', 'shield', 'Parry', 'Q')}${button('Attack', 'sword', 'Attack', 'LMB')}
  </div>
  <div id="weaponBar"></div>
  <button id="kit" data-key="KeyI">${icon('pack')}<span></span><kbd>I</kbd></button>
  <div id="speed" hidden><strong></strong> km/h <b></b></div>
  <div id="mobile">
   <div class="leftRide">${button('KeyA', 'left', 'Left')}${button('KeyD', 'right', 'Right')}</div>
   <div class="rightRide">${button('Attack', 'sword', 'Lance')}${button('KeyS', '', 'Reverse')}${button('KeyF', 'interact', 'Exit')}${button('Space', '', 'Brake')}${button('KeyW', 'jump', 'Gas')}</div>
   <div class="foot">${button('KeyF', 'interact', 'Interact')}${button('KeyQ', 'shield', 'Parry')}${button('KeyR', 'dodge', 'Dodge')}${button('Space', 'jump', 'Jump')}${button('Attack', 'sword', 'Attack')}</div>
   <div class="tools">${button('KeyC', 'drone', 'Drone')}${button('KeyP', 'camera', 'Photo')}${button('KeyI', 'pack', 'Gear')}${button('Escape', 'settings', 'Settings')}</div>
  </div>
 </div>
 <div id="jailBar" hidden>
   <b>BUSTED — ESCAPE THE DUNGEON</b>
   <div>
     <button data-esc="wall">Break Wall</button>
     <button data-esc="key">Steal Key</button>
     <button data-esc="pip">Emul Lockpick</button>
     <button data-esc="bail">Pay Bail (100g / 50◆)</button>
   </div>
 </div>
 <div id="stick" hidden><div></div></div>
 <div id="underwater" hidden></div>
 <div id="fly" hidden>DRONE &nbsp; / &nbsp; <span>WASD move &nbsp;·&nbsp; E / Q altitude &nbsp;·&nbsp; Z / X roll &nbsp;·&nbsp; C return</span><b></b></div>
 <div id="flypad" hidden>${button('KeyE', 'jump', 'Up')}${button('KeyQ', '', 'Down')}${button('KeyC', 'close', 'Return')}</div>
 <div id="modal" hidden>
  <div id="map" hidden><div id="mapArea"><canvas id="fullmap"></canvas><div class="mapTitle"><small>SKYLANCE &nbsp; / &nbsp; FRONTIER</small><h1>Tactical map</h1></div></div><aside>${close}<h2>Map legend</h2><div id="legend"></div><p>Click to set a waypoint. Drag to pan. Scroll to zoom.</p><button id="clear">Clear waypoint</button><button id="center">Recenter</button></aside></div>
  <section class="panel" id="gear" hidden>${close}<small>EMUL’S PORTAL &nbsp; / &nbsp; SHOP</small><h1>Inventoria</h1><p id="inventory"></p><div id="presets"></div><div id="shop"></div><button id="emotesOpen">Emote wheel</button></section>
  <section class="panel" id="emotes" hidden>${close}<small>HUNTER</small><h1>Emotes</h1><div id="emotelist"></div></section>
  <section class="panel" id="settings" hidden>${close}<small>SKYLANCE &nbsp; / &nbsp; PAUSED</small><h1>Field settings</h1>
  <button class="primary" id="continue">Continue</button>
  <h3>Graphics</h3><label>Quality<select data-setting="quality"><option value="-1">Auto</option><option value="0">Potato</option><option value="1">Low</option><option value="2">Medium</option><option value="3">Ultra</option></select></label>
  <label>Weather<select data-setting="weather"><option value="auto">Auto Cycle</option><option value="clear">Clear Golden Hour</option><option value="overcast">Overcast</option><option value="storm">Rainstorm + Lightning</option><option value="dusk">Foggy Dusk</option></select></label>
  <div id="profile"></div>${lighting}${check('post', 'Post-processing')}${check('bloom', 'HDR bloom')}${check('ao', 'Ambient occlusion')}${check('blur', 'Motion blur')}
  <h3>Sound</h3>${range('volume', 'Volume', 0, 1, 0.01)}${check('mute', 'Mute')}
  <h3>Testing</h3>${check('godMode', 'Unlimited HP (God Mode)')}
  <h3>Controls</h3><p>WASD move · Shift sprint · Space jump or drift · Drag orbit · Scroll zoom · Click strike · Q parry · R dodge · F interact or dismount · M map · C drone · P photo · B emotes · I gear · [ developer tools</p>
  <button id="debug">Developer tools</button><button id="reset">Reset progress</button></section>
 </div>
 <section id="photo" class="panel" hidden>${close}<small>SKYLANCE &nbsp; / &nbsp; PAUSED</small><h1>Photo mode</h1>${lighting}${range('fov', 'Field of view', 28, 92, 1)}
 <p>Drag to look · WASD move · E / Q altitude · Z / X roll · Scroll zoom · P exit</p><button id="hideUI">Hide HUD &nbsp; [H]</button><p>Press H or tap the scene to restore.</p></section>`
}
export function hud(game, quality, debug) {
  const map = (game.map = new TacticalMap(game)),
    settings = game.settings
  let last = 0,
    lastPanel = '',
    lastView = '',
    reset = 0,
    dialogHidden = false,
    dialogUnread = false,
    lastDialogue = ''
  try {
    dialogHidden = localStorage.getItem('skylance_dialog_hidden') === '1'
  } catch {}
  const applyDialogState = () => {
    const dlg = $('dialog'),
      showBtn = $('dialogShow')
    if (dlg) {
      dlg.classList.toggle('minimized', dialogHidden)
      dlg.hidden = dialogHidden
      dlg.setAttribute('aria-hidden', String(dialogHidden))
    }
    if (showBtn) {
      showBtn.hidden = !dialogHidden
      const dot = showBtn.querySelector('.dot')
      if (dot) dot.hidden = !dialogUnread
    }
  }
  const setDialogHidden = (hidden) => {
    dialogHidden = !!hidden
    if (!dialogHidden) dialogUnread = false
    try {
      localStorage.setItem('skylance_dialog_hidden', dialogHidden ? '1' : '0')
    } catch {}
    applyDialogState()
  }
  const bindTap = (el, handler) => {
    if (!el) return
    let lastAt = 0
    let armed = false
    const run = (ev) => {
      if (ev?.type === 'pointerup' && ev.pointerType === 'mouse' && ev.button !== 0) return
      const t = performance.now()
      if (t - lastAt < 350) return
      lastAt = t
      handler(ev)
    }
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      e.preventDefault()
      e.stopPropagation()
      armed = true
    })
    el.addEventListener('pointercancel', () => {
      armed = false
    })
    el.addEventListener('pointerup', (e) => {
      e.preventDefault()
      e.stopPropagation()
      if (!armed) return
      armed = false
      run(e)
    })
    el.addEventListener('click', (e) => {
      e.preventDefault()
      e.stopPropagation()
      armed = false
      run(e)
    })
  }
  bindTap($('dialogHide'), () => setDialogHidden(true))
  bindTap($('dialogShow'), () => setDialogHidden(false))
  applyDialogState()
  for (let b of document.querySelectorAll('.close,#continue')) b.onclick = () => game.action('Escape')
  $('hideUI').onclick = () => (game.clean = true)
  $('game').addEventListener('pointerup', () => {
    if (game.clean) game.clean = false
  })
  $('debug').onclick = () => {
    game.menu('')
    debug.show()
  }
  $('emotesOpen').onclick = () => game.menu('emotes')
  $('reset').onclick = () => {
    if (performance.now() < reset) game.reset()
    else {
      reset = performance.now() + 3000
      $('reset').textContent = 'Confirm reset?'
      setTimeout(() => ($('reset').textContent = 'Reset progress'), 3000)
    }
  }
  function bind() {
    for (let el of document.querySelectorAll('[data-setting]')) {
      const k = el.dataset.setting,
        v = settings[k]
      if (['post','bloom','ao','blur'].includes(k)){
        el.disabled=game.graphics?.tier<2
        el.parentElement.style.opacity=el.disabled?.44:1
      }
      if (el.type === 'checkbox') el.checked = v
      else el.value = v
      const label = el.parentNode.querySelector('output')
      if (label)
        label.textContent = k === 'sun' || k === 'fov' ? Math.round(v) + '°' : Math.round(v * 100) + '%'
      el.oninput = () => {
        if (k === 'weather') {
          settings.weather = el.value
          game.weather?.setMode?.(el.value)
          settings._weatherLock = el.value !== 'auto'
        } else {
          settings[k] = el.type === 'checkbox' ? el.checked : +el.value
          if (k === 'rain' || k === 'sun') settings._weatherLock = false
        }
        game.sound.muted = settings.mute
        game.sound.volume = settings.volume
        if (k === 'quality') quality()
        bind()
        game.save()
      }
    }
  }
  bind()
  kits.forEach((label, j) => {
    const b = document.createElement('button')
    b.innerHTML = icon(['sword', 'horse', 'dodge'][j]) + label
    b.onclick = () => {
      game.a.kit = j
      game.menu('')
      game.say(label + ' equipped.')
      game.save()
    }
    $('presets').append(b)
  })
  for (let [id, name] of ALL_EMOTES) {
    const b = document.createElement('button')
    b.textContent = name
    b.onclick = () => {
      game.a.emote = id
      game.a.emoteTime = ['SIT_REST', 'ARMS_CROSSED', 'MEDITATE'].includes(id) ? 999 : 3.2
      game.menu('')
    }
    $('emotelist').append(b)
  }
  function compass() {
    const c = $('compass').getContext('2d'),
      yaw = game.cam.yaw,
      labels = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
    c.clearRect(0, 0, 840, 116)
    c.save()
    c.translate(420, 0)
    c.scale(2, 2)
    c.fillStyle = 'white'
    c.textAlign = 'center'
    c.shadowColor = '#20212a'
    c.shadowBlur = 5
    for (let j = -10; j <= 10; j++) {
      let tick = Math.round((yaw * 24) / PI) + j,
        dx = ((tick * PI) / 24 - yaw) * 169
      if (tick % 6 === 0) {
        c.font = 'bold 15px Inter, sans-serif'
        c.fillText(labels[(tick / 6 + 80) % 8], dx, 23)
      } else c.fillRect(dx, 16, 1.5, tick % 3 === 0 ? 11 : 5)
    }
    c.fillStyle = '#fff'
    c.beginPath()
    c.moveTo(-4, 32)
    c.lineTo(4, 32)
    c.lineTo(0, 38)
    c.fill()
    const p = game.waypoint || game.goal
    if (p) {
      let d = Math.atan2(p.x - game.pos.x, game.pos.z - p.z) - yaw
      c.fillStyle = game.waypoint ? '#35fff3' : '#ffcf57'
      c.translate(clamp(Math.atan2(sin(d), cos(d)) * 169, -178, 178), 44)
      c.rotate(PI / 4)
      c.fillRect(-4, -4, 8, 8)
    }
    c.restore()
  }
  return (now, profile) => {
    const { panel, view, a, foe, cam } = game
    const change = lastPanel !== panel || lastView !== view
    $('ui').classList.toggle('clean', !!game.clean)
    document.body.classList.toggle('panel-open', !!panel)
    $('hud').hidden = !!panel || view === 'photo'
    $('modal').hidden = !panel
    $('photo').hidden = view !== 'photo' || !!panel
    $('fly').hidden = view !== 'drone' || !!panel
    $('flypad').hidden = !touch || view === 'play' || !!panel
    if (change) {
      for (let p of $('modal').children) p.hidden = p.id !== panel
      const pts = game.parts || {}
      $('inventory').textContent =
        game.shards + ' shards · ' + (pts.wolfFang || 0) + ' fangs · ' + (pts.crystalCore || 0) + ' cores · ' + (pts.rawMeat || 0) + ' meat · ' + a.souls + ' Souls'
      const shopEl = $('shop')
      if (shopEl && panel === 'gear') {
        const upg = game.upgrades || { blade: 0, vitality: 0 }
        shopEl.innerHTML = [
          `<button data-buy="blade">Forge Blade +6 DMG (${4 + upg.blade * 3} shards)</button>`,
          `<button data-buy="vitality">Vitality +25 Max HP (${4 + upg.vitality * 3} shards)</button>`,
          `<button data-buy="food">Buy Ration +1 Food (2 shards)</button>`,
          `<button data-buy="cook">Cook Meat → +2 Food (${pts.rawMeat || 0} meat)</button>`,
        ].join('')
        shopEl.querySelectorAll('button').forEach((btn) => {
          btn.onclick = () => {
            const what = btn.dataset.buy
            if (what === 'blade') {
              const cost = 4 + upg.blade * 3
              if (game.shards < cost) return game.say('Not enough shards!', 2)
              game.shards -= cost
              upg.blade++
              game.sound.play('clang')
              game.say(`Blade tempered to Lv.${upg.blade}! (+6 DMG)`, 2.5)
            } else if (what === 'vitality') {
              const cost = 4 + upg.vitality * 3
              if (game.shards < cost) return game.say('Not enough shards!', 2)
              game.shards -= cost
              upg.vitality++
              game.hp = game.maxHp
              game.sound.play('clear')
              game.say(`Max HP boosted to ${game.maxHp}!`, 2.5)
            } else if (what === 'food') {
              if (game.shards < 2) return game.say('Need 2 shards!', 2)
              game.shards -= 2
              if (game.loot) game.loot.foodCount++
              game.sound.play('latch')
              game.say('Bought 1× Frontier Ration!', 2)
            } else if (what === 'cook') {
              if ((pts.rawMeat || 0) < 1) return game.say('Defeat Shadow Wolves for Raw Meat!', 2.5)
              pts.rawMeat--
              if (game.loot) game.loot.foodCount += 2
              game.sound.play('eat')
              game.say('Cooked 2× Roasted Meals!', 2.5)
            }
            lastPanel = ''
            game.save?.()
          }
        })
      }
      Array.from($('presets').children).forEach((b, j) => b.classList.toggle('selected', a.kit === j))
      lastPanel = panel
      lastView = view
      bind()
    }
    if (panel === 'map') {
      map.paint(true)
      return
    }
    if (panel === 'settings') $('profile').textContent = profile
    if (panel) return
    if (view === 'photo') {
      bind()
      return
    }
    const mark = game.waypoint || game.goal,
      g = $('guide')
    g.hidden = true
    if (mark && distance(game.pos, mark) > 4 && view === 'play' && !foe) {
      const v = mark.clone()
      v.y = Math.max(ground(v.x, v.z) + 3.6, game.pos.y + 2.85)
      const d = distance(mark, game.pos)
      v.y += d * 0.084
      v.project(cam.camera)
      if (v.z < 1 && Math.abs(v.x) < 0.96) {
        g.hidden = false
        g.style.left = (v.x + 1) * 50 + '%'
        g.style.top = clamp((1 - v.y) * 50, 16, 70) + '%'
        g.querySelector('span').textContent = Math.round(d) + ' m'
        g.classList.toggle('custom', !!game.waypoint)
      }
    }
    if (now - last < 54 && !change) return
    last = now
    compass()
    if (!document.body.classList.contains('mobile-hud')) map.paint()
    $('hptext').textContent = game.hp + ' / ' + game.maxHp
    $('level').textContent = 'LV. ' + String(1 + a.souls).padStart(2, '0')
    $('hp').style.width = (game.hp / game.maxHp) * 100 + '%'
    $('energy').style.width = game.stamina + '%'
    $('region').textContent = game.region
    const dlgText = game.dialogue || ''
    $('tip').textContent = dlgText
    if (dialogHidden) {
      if ((dlgText && dlgText !== lastDialogue) || game.toastTime > 0) dialogUnread = true
    } else {
      dialogUnread = false
    }
    lastDialogue = dlgText
    applyDialogState()
    const qTitle = document.querySelector('#quest h2')
    if (qTitle && game.missionDirector) qTitle.textContent = game.missionDirector.title
    $('objective').textContent =
      game.missionDirector?.act >= 2 && !game.race ? game.missionDirector.objective : game.objective
    $('questkind').textContent = game.race
      ? 'SIDE ACTIVITY'
      : game.missionDirector?.act === 3
        ? game.missionDirector.act3Step >= 6
          ? 'CAMPAIGN COMPLETE'
          : 'MAIN STORY · ACT 3'
        : game.missionDirector?.act === 2
          ? game.missionDirector.act2Step >= 5
            ? 'ACT 2 COMPLETE'
            : 'MAIN STORY · ACT 2'
          : game.step === 4
            ? 'COMPLETED'
            : 'MAIN QUEST'
    if ($('steps').dataset.n !== String(game.step)) {
      $('steps').innerHTML = Array.from(
        { length: 4 },
        (_, i) => '<i class="' + (i <= game.step ? 'on' : '') + '"></i>',
      ).join('')
      $('steps').dataset.n = game.step
    }
    $('prompt').hidden = !game.hint || view !== 'play'
    $('prompt').querySelector('b').textContent = game.hint
    $('kit').querySelector('span').textContent = kits[a.kit]
    $('skills').hidden = !!game.ride && !(a.mount === 'horse' && a.kit === 1)
    const wb = $('weaponBar')
    if (wb && game.weapons) {
      const count = game.weapons.items.length
      if (wb.dataset.count !== String(count)) {
        wb.dataset.count = String(count)
        wb.innerHTML = game.weapons.items
          .map(
            (it, idx) =>
              `<button data-w="${idx}" title="${it.def.name} [${idx + 1}]"><kbd>${idx + 1}</kbd><span>${it.def.name.split(' ')[0]}</span></button>`,
          )
          .join('')
        const syncActive = () => {
          const activeIdx = game.weapons.next >= 0 ? game.weapons.next : game.weapons.index
          wb.querySelectorAll('button').forEach((b, idx) => b.classList.toggle('active', idx === activeIdx))
        }
        wb.querySelectorAll('button').forEach((btn) => {
          btn.onclick = (e) => {
            e.stopPropagation()
            game.weapons.equip(+btn.dataset.w)
            syncActive()
            game.sound.play('latch')
          }
        })
      }
      const activeIdx = game.weapons.next >= 0 ? game.weapons.next : game.weapons.index
      wb.querySelectorAll('button').forEach((btn, idx) => btn.classList.toggle('active', idx === activeIdx))
    }
    $('speed').hidden = !a.mount
    $('speed').querySelector('strong').textContent = Math.round(Math.abs(a.speed) * 3.6)
    $('speed').querySelector('b').textContent = ['car', 'bike'].includes(a.mount)
      ? 'G' + (1 + Math.floor(Math.abs(a.speed) / 7))
      : a.mount || ''
    const mBoss = game.ashfall?.warActive && game.ashfall?.boss?.alive ? game.ashfall.boss : null
    const lBoss = game.lycagonActive ? game.lycagon : null
    const aBoss = game.abyssalActive ? game.abyssalBoss : null
    const rBoss = game.regionalBosses?.activeBoss
    const shownBoss = mBoss || foe || lBoss || aBoss || rBoss
    $('boss').hidden = !shownBoss
    if (shownBoss) {
      $('enemy').textContent = mBoss
        ? mBoss.name
        : lBoss
        ? lBoss.name
        : aBoss
          ? aBoss.name
          : rBoss
            ? rBoss.name
            : foe.elite
              ? 'ASHEN RONIN'
              : 'TOMBGUARD COLOSSUS'
      $('health').style.width = (shownBoss.hp / shownBoss.max) * 100 + '%'
      $('stagger').style.width = shownBoss.stagger + '%'
      $('warning').textContent =
        shownBoss.phase === 'wind'
          ? shownBoss.timer < 0.56
            ? 'PARRY NOW'
            : 'INCOMING STRIKE'
          : shownBoss.phase === 'stagger'
            ? 'STAGGERED'
            : ''
    }
    document.body.classList.toggle('riding', !!game.ride)
    document.body.classList.toggle('flying', view === 'drone')
    document.body.classList.toggle('lancer', a.mount === 'horse' && a.kit === 1)
    $('fly').querySelector('b').textContent = '  ' + Math.round(cam.free.y) + ' m'
    const tt = $('timetable')
    if (tt && game.express) {
      const showTT = game.express.seated || game.nearExpress
      tt.hidden = !showTT
      if (showTT) tt.textContent = game.express.timetableText
    }
    const clockEl = $('clock')
    if (clockEl && game.dayNight) {
      clockEl.textContent = game.dayNight.phaseIcon + ' ' + game.dayNight.formattedTime
    }
    const foodBtn = $('food')
    if (foodBtn && game.loot) {
      foodBtn.querySelector('span').textContent = '🍖 ' + game.loot.foodCount
    }
    const uw = $('underwater')
    if (uw) uw.hidden = cam.camera.position.y >= -1.65
    // PK / Wanted Alert Stars (1 to 5)
    const karmaEl = $('karma')
    if (karmaEl) {
      const wanted = game.lawSystem?.state === 'WANTED' ? 5 : game.karma
      karmaEl.hidden = !wanted
      if (wanted > 0) karmaEl.textContent = '★'.repeat(wanted) + '☆'.repeat(5 - wanted) + (game.lawSystem?.state === 'WANTED' ? ' MANHUNT' : '')
    }
    const goldEl = $('gold')
    if (goldEl && game.economy) {
      goldEl.textContent = '🪙 ' + game.economy.gold
      if (!goldEl.dataset.wired) {
        goldEl.dataset.wired = '1'
        goldEl.onclick = () => game.shopModal?.toggle?.()
      }
    }
    const camEl = $('camMode')
    if (camEl) {
      camEl.textContent = game.cameraMode === 'fps' ? '👁 First-Person' : '🎥 Free View'
      if (!camEl.dataset.wired) {
        camEl.dataset.wired = '1'
        camEl.onclick = () => game.toggleCameraMode?.()
      }
    }
    const jailBar = $('jailBar')
    if (jailBar && game.lawSystem) {
      const jailed = game.lawSystem.state === 'JAILED'
      jailBar.hidden = !jailed
      if (jailed && !jailBar.dataset.wired) {
        jailBar.dataset.wired = '1'
        jailBar.querySelectorAll('button[data-esc]').forEach((b) => {
          bindTap(b, () => game.lawSystem.tryEscape(b.dataset.esc, game))
        })
      }
    }
    // Floating world-space speech bubble for nearest speaking NPC
    const bub = $('bubble')
    if (bub) {
      const speaker = game.crowd.find((c) => c.alive && c.speechTime > 0 && distance(c.root.position, game.pos) < 28)
      if (speaker && view === 'play' && !panel) {
        const p = V().copy(speaker.root.position).add(V(0, 2.25, 0)).project(cam.camera)
        if (p.z < 1 && p.z > -1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1) {
          bub.textContent = speaker.speech
          bub.style.left = (p.x * 0.5 + 0.5) * innerWidth + 'px'
          bub.style.top = (-p.y * 0.5 + 0.5) * innerHeight + 'px'
          bub.hidden = false
        } else bub.hidden = true
      } else bub.hidden = true
    }
  }
}
