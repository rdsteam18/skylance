const actions = {
  Space: 'jump', KeyF: 'interact', KeyC: 'drone',
  Escape: 'back', KeyR: 'reset',
}
const held = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight',
  'KeyQ', 'KeyE', 'ControlLeft', 'ControlRight', 'Space'])

export class InputManager {
  #events = new AbortController()
  #keys = new Set()
  #buttons = new Map()
  #pointers = new Map()
  #joystick = null
  #stickX = 0
  #stickY = 0
  #sample = { x:0, y:0, climb:0, sprint:false }

  constructor(canvas, state) {
    this.bus = state.bus
    this.stick = document.getElementById('stick')
    this.knob = this.stick.firstElementChild
    const listen = (node, type, callback, options = {}) =>
      node.addEventListener(type, callback, { ...options, signal: this.#events.signal })
    if (navigator.maxTouchPoints > 0 || 'ontouchstart' in window) {
      document.body.classList.add('touch')
    }
    const action = name => this.bus.emit('input:action', name)
    listen(window, 'keydown', e => {
      if (e.altKey || e.metaKey || e.ctrlKey && e.code !== 'ControlLeft' && e.code !== 'ControlRight') return
      const target = e.composedPath()[0]
      if (target.isContentEditable || target.matches?.('input, textarea, select')) return
      if (!actions[e.code] && !held.has(e.code)) return
      if (target.matches?.('button') && e.code === 'Space') return
      e.preventDefault()
      this.#keys.add(e.code)
      if (!e.repeat && actions[e.code]) action(actions[e.code])
    })
    listen(window, 'keyup', e => this.#keys.delete(e.code))
    listen(window, 'blur', () => this.reset())
    listen(document, 'visibilitychange', () => this.reset())
    listen(canvas, 'contextmenu', e => e.preventDefault())
    listen(canvas, 'wheel', e => {
      e.preventDefault()
      this.bus.emit('input:zoom', Math.sign(e.deltaY) * 0.52)
    }, { passive: false })
    listen(canvas, 'pointerdown', e => {
      const touch = e.pointerType !== 'mouse'
      if (touch) document.body.classList.add('touch')
      if (e.button !== 0 && e.button !== 2) return
      e.preventDefault()
      canvas.setPointerCapture(e.pointerId)
      const point = { x: e.clientX, y: e.clientY, distance: 0, touch, button: e.button }
      this.#pointers.set(e.pointerId, point)
      if (touch && e.clientX < canvas.clientWidth * 0.46 && this.#joystick === null) {
        this.#joystick = e.pointerId
        this.stick.hidden = false
        this.stick.style.left = e.clientX + 'px'
        this.stick.style.top = e.clientY + 'px'
      }
    })
    listen(canvas, 'pointermove', e => {
      const point = this.#pointers.get(e.pointerId)
      if (!point) return
      const dx = e.clientX - point.x, dy = e.clientY - point.y
      if (this.#joystick === e.pointerId) {
        const length = Math.hypot(dx, dy)
        const scale = Math.max(48, length)
        this.#stickX = length > 5 ? dx / scale : 0
        this.#stickY = length > 5 ? -dy / scale : 0
        this.knob.style.transform = 'translate(' + this.#stickX * 42 + 'px,' + -this.#stickY * 42 + 'px)'
        this.stick.classList.toggle('sprint', length > 39)
        return
      }
      point.distance += Math.hypot(dx, dy)
      const other = [...this.#pointers].find(([id]) => id !== this.#joystick && id !== e.pointerId)
      if (other && point.touch) {
        const b = other[1]
        const oldDist = Math.hypot(point.x - b.x, point.y - b.y)
        this.bus.emit('input:zoom', (oldDist - Math.hypot(e.clientX - b.x, e.clientY - b.y)) * 0.028)
      } else {
        this.bus.emit('input:look', { dx, dy })
      }
      point.x = e.clientX
      point.y = e.clientY
    })
    const release = e => {
      const p = this.#pointers.get(e.pointerId)
      if (!p) return
      if (e.pointerId === this.#joystick) this.#resetStick()
      if (e.type === 'pointerup' && !p.touch && p.distance < 5 && p.button === 0) action('attack')
      this.#pointers.delete(e.pointerId)
    }
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(canvas, name, release)

    for (const button of document.querySelectorAll('[data-act]')) {
      // Mobile browsers can suppress synthetic clicks after a drag, a
      // viewport change or another finger holding the virtual joystick.
      let consumedTouch = false
      listen(button, 'click', e => {
        if (!button.dataset.hold && (!consumedTouch || e.detail===0)) action(button.dataset.act)
        consumedTouch = false
        button.blur()
      })
      listen(button, 'pointerdown', e => {
        consumedTouch = e.pointerType !== 'mouse' && button.dataset.act !== 'debug'
        if (!button.dataset.hold) {
          if (consumedTouch) action(button.dataset.act)
          return
        }
        button.setPointerCapture(e.pointerId)
        this.#buttons.set(e.pointerId, button.dataset.hold)
        if (button.dataset.act === 'jump') action('jump')
      })
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        listen(button, type, e => this.#buttons.delete(e.pointerId))
      }
    }
    this.off = [
      this.bus.on('controls:step', () => this.bus.emit('input:motion', this.sample())),
      this.bus.on('change', ({ action }) => {
        if (['teleport', 'view', 'mount', 'dismount'].includes(action)) this.reset()
      }),
      this.bus.on('engine:lost', () => this.reset()),
      this.bus.on('engine:dispose', () => this.dispose()),
    ]
  }

  #active(name) {
    if (this.#keys.has(name)) return true
    if (this.#buttons.size) for (const held of this.#buttons.values()) if (name===held) return true
    return false
  }

  sample() {
    const x = this.#active('KeyD') - this.#active('KeyA') + this.#stickX
    const y = this.#active('KeyW') - this.#active('KeyS') + this.#stickY
    const length = Math.max(1, Math.hypot(x, y))
    const out=this.#sample
    out.x=x/length
    out.y=y/length
    out.climb=Number(this.#active('Space') || this.#active('KeyE')) -
      Number(this.#active('KeyQ') || this.#active('ControlLeft') || this.#active('ControlRight'))
    out.sprint=this.#active('ShiftLeft') || this.#active('ShiftRight') ||
      Math.hypot(this.#stickX, this.#stickY)>0.81
    return out
  }

  #resetStick() {
    this.#stickX = this.#stickY = 0
    this.#joystick = null
    this.stick.hidden = true
    this.stick.classList.remove('sprint')
    this.knob.style.transform = ''
  }

  reset() {
    this.#resetStick()
    this.#keys.clear()
    this.#pointers.clear()
    this.#buttons.clear()
  }

  dispose() {
    this.reset()
    this.#events.abort()
    this.off.forEach(off => off())
  }
}
