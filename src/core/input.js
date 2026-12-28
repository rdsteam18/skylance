import * as T from 'three'
import { V, PI, sin, cos, clamp, damp, turn, max, min, hypot } from './kit.js'
export {CameraRig} from './CameraRig.js'
export const touch = navigator.maxTouchPoints > 0 || 'ontouchstart' in window
export class Input {
  keys = new Set()
  stick = { x: 0, y: 0 }
  yaw = 0
  pitch = 0.126
  zoom = 6.32
  roll = 0
  lastDrag = 0
  locked = false
  sandboxLook = false
  uiOpen = false
  _lastMouseX = null
  _lastMouseY = null
  attackHeld = false
  _ac = new AbortController()
  _resetTouch = null
  constructor(canvas, sound, action) {
    this.canvas = canvas
    const signal = this._ac.signal
    const down = (key) => {
      this.keys.add(key)
      action(key)
    }
    const up = (key) => this.keys.delete(key)
    const requestLock = () => {
      if (touch || this.uiOpen || this.sandboxLook || document.pointerLockElement === canvas) return
      try {
        const res = canvas.requestPointerLock?.()
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            this.sandboxLook = true
          })
        }
      } catch {
        this.sandboxLook = true
      }
    }
    this.requestLock = requestLock
    this.exitLock = () => {
      try {
        if (document.pointerLockElement) document.exitPointerLock?.()
      } catch {}
    }
    this.setUIOpen = (open) => {
      this.uiOpen = !!open
      if (this.uiOpen) {
        this._lastMouseX = this._lastMouseY = null
        this.attackHeld = false
        this.exitLock()
      } else {
        requestLock()
      }
    }
    document.addEventListener(
      'pointerlockchange',
      () => {
        this.locked = document.pointerLockElement === canvas
        if (this.locked) this.sandboxLook = false
        else this._lastMouseX = this._lastMouseY = null
      },
      { signal },
    )
    document.addEventListener(
      'pointerlockerror',
      () => {
        this.locked = false
        this.sandboxLook = true
      },
      { signal },
    )
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey || e.code === 'F5') return
        const target = e.target
        if (
          (target?.isContentEditable || target?.matches?.('input,select,textarea')) &&
          e.code !== 'Escape' &&
          e.code !== 'KeyP'
        )
          return
        if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code))
          e.preventDefault()
        if (!e.repeat) {
          sound.start()
          down(e.code)
        }
      },
      { signal },
    )
    window.addEventListener('keyup', (e) => up(e.code), { signal })
    window.addEventListener(
      'blur',
      () => {
        this.clear()
        this._lastMouseX = this._lastMouseY = null
        this._resetTouch?.()
      },
      { signal },
    )
    window.addEventListener('pointerdown', () => sound.start(), { capture: true, signal })
    for (let el of document.querySelectorAll('[data-key]')) {
      let k = el.dataset.key
      const releaseKey = () => {
        up(k)
        el.classList.remove('lit')
      }
      el.onpointerdown = (e) => {
        e.preventDefault()
        try {
          el.setPointerCapture?.(e.pointerId)
        } catch {}
        down(k)
        el.classList.add('lit')
      }
      el.onpointerup = releaseKey
      el.onpointercancel = releaseKey
      el.onlostpointercapture = releaseKey
      el.onclick = (e) => {
        if (!e.detail) {
          down(k)
          up(k)
        }
      }
    }
    const stick = document.getElementById('stick')
    let drag = null,
      joy = null,
      pinch = null
    this._resetTouch = () => {
      drag = null
      joy = null
      pinch = null
      if (stick) stick.hidden = true
      this.stick = { x: 0, y: 0 }
    }
    const releasePointer = (e, isUp = false) => {
      if (e.button === 2) up('KeyR')
      if (e.button === 0 || isUp) this.attackHeld = false
      if (
        isUp &&
        !this.locked &&
        !this.sandboxLook &&
        drag?.id === e.pointerId &&
        !drag.moved &&
        drag.type !== 'touch'
      ) {
        action('Attack')
      }
      if (pinch?.id === e.pointerId || drag?.id === e.pointerId) pinch = null
      if (joy?.id === e.pointerId) {
        joy = null
        if (stick) stick.hidden = true
        this.stick = { x: 0, y: 0 }
      }
      if (drag?.id === e.pointerId) drag = null
    }
    canvas.oncontextmenu = (e) => e.preventDefault()
    canvas.onpointerdown = (e) => {
      const x = e.clientX,
        y = e.clientY,
        id = e.pointerId
      if (e.pointerType !== 'touch') {
        if (this.locked) {
          if (e.button === 2) down('KeyR')
          else if (e.button === 0) {
            this.attackHeld = true
            action('Attack')
          }
          return
        }
        if (!this.uiOpen) requestLock()
        if (e.button === 2) down('KeyR')
        else if (e.button === 0) {
          this.attackHeld = true
          if (this.sandboxLook) action('Attack')
        }
        drag = { x, y, id, moved: false, type: e.pointerType }
        return
      }
      try {
        canvas.setPointerCapture?.(id)
      } catch {}
      if (drag && !joy) {
        pinch = { id, x, y, d: hypot(x - drag.x, y - drag.y) }
        drag.moved = true
        return
      }
      if (x < innerWidth * 0.43 && !joy) {
        joy = { id, x, y }
        if (stick) {
          stick.style.left = x + 'px'
          stick.style.top = y + 'px'
          stick.hidden = false
        }
      } else drag = { x, y, id, moved: false, type: e.pointerType }
    }
    const applyLookDelta = (dx, dy) => {
      if (!Number.isFinite(dx) || !Number.isFinite(dy) || (!dx && !dy)) return
      const sens = 0.0038
      this.yaw += dx * sens
      this.pitch = clamp(this.pitch + dy * sens, -1.23, 1.44)
      this.lastDrag = performance.now()
    }
    document.addEventListener(
      'mousemove',
      (e) => {
        if (this.uiOpen) return
        if (this.locked) {
          applyLookDelta(e.movementX || 0, e.movementY || 0)
        } else if (this.sandboxLook || (e.buttons & 1) || (e.buttons & 2)) {
          if (this._lastMouseX !== null) {
            applyLookDelta(e.clientX - this._lastMouseX, e.clientY - this._lastMouseY)
          }
          this._lastMouseX = e.clientX
          this._lastMouseY = e.clientY
        } else {
          this._lastMouseX = e.clientX
          this._lastMouseY = e.clientY
        }
      },
      { signal },
    )
    canvas.onpointermove = (e) => {
      if (this.locked) return
      if (pinch && drag) {
        const pt = e.pointerId === pinch.id ? pinch : drag
        pt.x = e.clientX
        pt.y = e.clientY
        const d = hypot(pinch.x - drag.x, pinch.y - drag.y)
        if (Number.isFinite(d) && Number.isFinite(pinch.d)) {
          const change = pinch.d - d
          this.zoom = clamp(this.zoom + change * 0.02, 2.45, 13)
          action('Wheel', change * 4)
          pinch.d = d
        }
        return
      }
      if (joy?.id === e.pointerId) {
        const dx = e.clientX - joy.x,
          dy = e.clientY - joy.y,
          d = max(52, hypot(dx, dy))
        this.stick = { x: dx / d, y: -dy / d }
        const knob = stick?.firstElementChild
        if (knob) {
          knob.style.transform =
            'translate(' + (dx / d) * 43 + 'px,' + (dy / d) * 43 + 'px)'
        }
      } else if (drag?.id === e.pointerId) {
        let dx = e.clientX - drag.x,
          dy = e.clientY - drag.y
        if (!drag.moved && hypot(dx, dy) < 3) return
        drag.x = e.clientX
        drag.y = e.clientY
        drag.moved = true
        this.yaw += dx * 0.0057
        this.pitch = clamp(this.pitch + dy * 0.005, -1.23, 1.44)
        this.lastDrag = performance.now()
      }
    }
    canvas.onpointerup = (e) => releasePointer(e, true)
    canvas.onpointercancel = (e) => releasePointer(e, false)
    canvas.onlostpointercapture = (e) => releasePointer(e, false)
    canvas.onwheel = (e) => {
      const dy = Number.isFinite(e.deltaY) ? e.deltaY : 0
      this.zoom = clamp(this.zoom + dy * 0.004, 2.45, 13)
      action('Wheel', dy)
    }
  }
  dispose() {
    this._ac.abort()
    this._resetTouch?.()
    if (this.canvas) {
      this.canvas.oncontextmenu = null
      this.canvas.onpointerdown = null
      this.canvas.onpointermove = null
      this.canvas.onpointerup = null
      this.canvas.onpointercancel = null
      this.canvas.onlostpointercapture = null
      this.canvas.onwheel = null
    }
  }
  held(...keys) {
    return keys.some((x) => this.keys.has(x))
  }
  clear() {
    this.keys.clear()
    this.stick = { x: 0, y: 0 }
  }
  axis() {
    const x = +this.held('KeyD', 'ArrowRight') - this.held('KeyA', 'ArrowLeft') + this.stick.x
    const y = +this.held('KeyW', 'ArrowUp') - this.held('KeyS', 'ArrowDown') + this.stick.y
    const d = max(1, hypot(x, y))
    return { x: x / d, y: y / d }
  }
}
