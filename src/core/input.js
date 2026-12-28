import * as T from 'three'
import { V, PI, sin, cos, clamp, damp, turn, max, min, hypot } from './kit.js'
import { floorAt } from '../world/terrain.js'
import { activeBVH } from '../world/bvh.js'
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
  constructor(canvas, sound, action) {
    this.canvas = canvas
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
        this.exitLock()
      } else {
        requestLock()
      }
    }
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas
      if (this.locked) this.sandboxLook = false
    })
    document.addEventListener('pointerlockerror', () => {
      this.locked = false
      this.sandboxLook = true
    })
    window.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.code === 'F5') return
      if (e.target.matches('input,select') && e.code !== 'Escape' && e.code !== 'KeyP') return
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code))
        e.preventDefault()
      if (!e.repeat) {
        sound.start()
        down(e.code)
      }
    })
    window.addEventListener('keyup', (e) => up(e.code))
    window.addEventListener('blur', () => {
      this.clear()
      this._lastMouseX = this._lastMouseY = null
    })
    window.addEventListener('pointerdown', () => sound.start(), { capture: true })
    for (let el of document.querySelectorAll('[data-key]')) {
      let k = el.dataset.key
      el.onpointerdown = (e) => {
        e.preventDefault()
        el.setPointerCapture(e.pointerId)
        down(k)
        el.classList.add('lit')
      }
      el.onlostpointercapture = () => {
        up(k)
        el.classList.remove('lit')
      }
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
    canvas.oncontextmenu = (e) => e.preventDefault()
    canvas.onpointerdown = (e) => {
      const x = e.clientX,
        y = e.clientY,
        id = e.pointerId
      if (e.pointerType !== 'touch') {
        if (this.locked) {
          if (e.button === 2) down('KeyQ')
          else if (e.button === 0) action('Attack')
          return
        }
        if (!this.uiOpen) requestLock()
        if (e.button === 2) down('KeyQ')
        else if (e.button === 0 && this.sandboxLook) action('Attack')
        drag = { x, y, id, moved: false, type: e.pointerType }
        return
      }
      canvas.setPointerCapture(id)
      if (drag && !joy) {
        pinch = { id, x, y, d: hypot(x - drag.x, y - drag.y) }
        drag.moved = true
        return
      }
      if (x < innerWidth * 0.43 && !joy) {
        joy = { id, x, y }
        stick.style.left = x + 'px'
        stick.style.top = y + 'px'
        stick.hidden = false
      } else drag = { x, y, id, moved: false, type: e.pointerType }
    }
    const applyLookDelta = (dx, dy) => {
      if (!dx && !dy) return
      const sens = 0.0038
      this.yaw += dx * sens
      this.pitch = clamp(this.pitch + dy * sens, -1.23, 1.44)
      this.lastDrag = performance.now()
    }
    document.addEventListener('mousemove', (e) => {
      if (touch || this.uiOpen) return
      if (this.locked) {
        applyLookDelta(e.movementX || 0, e.movementY || 0)
      } else if (this.sandboxLook) {
        if (this._lastMouseX !== null) {
          applyLookDelta(e.clientX - this._lastMouseX, e.clientY - this._lastMouseY)
        }
        this._lastMouseX = e.clientX
        this._lastMouseY = e.clientY
      }
    })
    canvas.onpointermove = (e) => {
      if (this.locked) return
      if (pinch && drag) {
        const pt = e.pointerId === pinch.id ? pinch : drag
        pt.x = e.clientX
        pt.y = e.clientY
        const d = hypot(pinch.x - drag.x, pinch.y - drag.y),
          change = pinch.d - d
        this.zoom = clamp(this.zoom + change * 0.02, 2.45, 13)
        action('Wheel', change * 4)
        pinch.d = d
        return
      }
      if (joy?.id === e.pointerId) {
        const dx = e.clientX - joy.x,
          dy = e.clientY - joy.y,
          d = max(52, hypot(dx, dy))
        this.stick = { x: dx / d, y: -dy / d }
        stick.firstElementChild.style.transform =
          'translate(' + (dx / d) * 43 + 'px,' + (dy / d) * 43 + 'px)'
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
    canvas.onpointerup = (e) => {
      if (e.button === 2) up('KeyQ')
      if (!this.locked && !this.sandboxLook && drag?.id === e.pointerId && !drag.moved && drag.type !== 'touch') {
        action('Attack')
      }
      if (drag?.id === e.pointerId) drag = null
    }
    canvas.onlostpointercapture = (e) => {
      if (pinch?.id === e.pointerId || drag?.id === e.pointerId) pinch = null
      if (joy?.id === e.pointerId) {
        joy = null
        stick.hidden = true
        this.stick = { x: 0, y: 0 }
      }
      if (drag?.id === e.pointerId) drag = null
      if (e.button === 2) up('KeyQ')
    }
    canvas.onwheel = (e) => {
      this.zoom = clamp(this.zoom + e.deltaY * 0.004, 2.45, 13)
      action('Wheel', e.deltaY)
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
export class CameraRig {
  camera = new T.PerspectiveCamera(55, 1, 0.065, 768)
  yaw = 0
  pitch = 0.126
  distance = 6.32
  target = V()
  free = V()
  snap = true
  _ray = V()
  _side = V()
  _follow = V()
  _back = V()
  _lookTarget = V()
  _testRay = new T.Ray()
  _hit = V()
  update(dt, game) {
    const { input: i, pos, a, view, settings, blocks } = game,
      c = this.camera,
      ride = a.mount,
      free = view !== 'play'
    if (
      ride &&
      ride !== 'train' &&
      !free &&
      performance.now() - i.lastDrag > 2000 &&
      Math.abs(a.speed) > 0.6
    )
      i.yaw = turn(i.yaw, game.yaw, 2.6, dt)
    this.yaw = turn(this.yaw, i.yaw, 22, dt)
    this.pitch = damp(this.pitch, i.pitch, 22, dt)
    const ray = this._ray.set(sin(this.yaw) * cos(this.pitch), -sin(this.pitch), -cos(this.yaw) * cos(this.pitch))
    const side = this._side.set(cos(this.yaw), 0, sin(this.yaw))
    if (free) {
      const { x, y } = i.axis(),
        v = dt * (i.held('ShiftLeft', 'ShiftRight') ? 32 : 9)
      this.free.addScaledVector(ray, y * v).addScaledVector(side, x * v)
      this.free.y += v * (+i.held('Space', 'KeyE') - i.held('ControlLeft', 'KeyQ'))
      this.free.y = clamp(this.free.y, floorAt(this.free.x, this.free.z) + 0.41, 177)
      i.roll += dt * (+i.held('KeyX') - i.held('KeyZ'))
      c.position.copy(this.free)
    } else {
      const follow = this._follow.copy(pos)
      const indoors = !!game.isIndoors
      follow.y += indoors ? 1.72 : ride && ride !== 'train' ? 2.49 : 2.066
      if (this.snap) {
        this.target.copy(follow)
        this.yaw = i.yaw
        this.pitch = i.pitch
      }
      this.target.lerp(follow, 1 - Math.exp(-dt * 19))
      const back = this._back.copy(ray).negate()
      let dist = i.zoom + (ride ? 2.32 : 0) + clamp(1 - c.aspect, 0, 0.6) * 4.6
      if (indoors) dist = min(dist, 2.55)
      if (activeBVH) {
        dist = activeBVH.castCameraRay(this.target, back, dist, blocks, 0.29)
      } else {
        this._testRay.set(this.target, back)
        for (let b of blocks)
          if (this._testRay.intersectBox(b, this._hit))
            dist = min(dist, max(0.39, this._hit.distanceTo(this.target) - 0.29))
      }
      // Also collide camera against the 31-house Village walls so rotating indoors never clips!
      if (game.westVillage?.rayDistance) {
        const vp = game.westVillage.group.position
        const localO = {
          x: this.target.x - vp.x,
          y: this.target.y - vp.y,
          z: this.target.z - vp.z,
        }
        const hitV = game.westVillage.rayDistance(localO, back, dist)
        if (hitV < dist) dist = max(0.6, hitV - 0.28)
      }
      for (let s = 0.38; s < dist; s += 0.28) {
        const q = this._testRay.set(this.target, back).at(s, this._hit)
        if (q.y < floorAt(q.x, q.z) + 0.28) {
          dist = s
          break
        }
      }
      this.distance = this.snap ? dist : min(dist, damp(this.distance, dist, indoors ? 18 : 9, dt))
      this.snap = false
      c.position.copy(this.target).addScaledVector(back, this.distance)
    }
    this._lookTarget.copy(c.position).add(ray)
    c.lookAt(this._lookTarget)
    if (free) c.rotateZ(i.roll)
    c.fov = damp(c.fov, free ? settings.fov : 55 + min(15, Math.abs(a.speed) * 0.62), 9, dt)
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
  }
}
