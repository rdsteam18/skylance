import * as T from 'three'
import { V, PI, sin, cos, clamp, damp, turn, max, min, hypot } from './kit.js'
import { floorAt } from '../world/terrain.js'
import { activeBVH } from '../world/bvh.js'
const WATER_LEVEL = -1.65

function rayAABB(ox, oy, oz, dx, dy, dz, b, maxDist) {
  let lo = 0,
    hi = maxDist
  if (Math.abs(dx) < 1e-8) {
    if (ox < b[0] || ox > b[3]) return maxDist
  } else {
    const inv = 1 / dx
    let t1 = (b[0] - ox) * inv
    let t2 = (b[3] - ox) * inv
    if (t1 > t2) {
      const tmp = t1
      t1 = t2
      t2 = tmp
    }
    if (t1 > lo) lo = t1
    if (t2 < hi) hi = t2
    if (lo > hi) return maxDist
  }
  if (Math.abs(dy) < 1e-8) {
    if (oy < b[1] || oy > b[4]) return maxDist
  } else {
    const inv = 1 / dy
    let t1 = (b[1] - oy) * inv
    let t2 = (b[4] - oy) * inv
    if (t1 > t2) {
      const tmp = t1
      t1 = t2
      t2 = tmp
    }
    if (t1 > lo) lo = t1
    if (t2 < hi) hi = t2
    if (lo > hi) return maxDist
  }
  if (Math.abs(dz) < 1e-8) {
    if (oz < b[2] || oz > b[5]) return maxDist
  } else {
    const inv = 1 / dz
    let t1 = (b[2] - oz) * inv
    let t2 = (b[5] - oz) * inv
    if (t1 > t2) {
      const tmp = t1
      t1 = t2
      t2 = tmp
    }
    if (t1 > lo) lo = t1
    if (t2 < hi) hi = t2
    if (lo > hi) return maxDist
  }
  return lo > 0 && lo < maxDist ? lo : maxDist
}

function castCastleRay(target, dir, maxDist, castle) {
  const boxes = castle?.grid?.all
  if (!boxes?.length) return maxDist
  const cp = castle.group?.position
  const cx = cp ? cp.x : castle.origin?.x
  const cy = cp ? cp.y : castle.baseY
  const cz = cp ? cp.z : castle.origin?.z
  if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(cz)) return maxDist
  const ox = target.x - cx,
    oy = target.y - cy,
    oz = target.z - cz
  if (Math.abs(ox) > 84 + maxDist || Math.abs(oz) > 84 + maxDist) return maxDist
  let best = maxDist
  for (let i = 0; i < boxes.length; i++) {
    const d = rayAABB(ox, oy, oz, dir.x, dir.y, dir.z, boxes[i], best)
    if (d < best) best = d
  }
  return best
}

function safeMinClearY(x, z) {
  const fy = floorAt(x, z)
  const safeF = Number.isFinite(fy) ? fy : -10
  return safeF < WATER_LEVEL ? WATER_LEVEL + 0.28 : safeF + 0.28
}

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
      if (e.button === 2) up('KeyQ')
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
          if (e.button === 2) down('KeyQ')
          else if (e.button === 0) {
            this.attackHeld = true
            action('Attack')
          }
          return
        }
        if (!this.uiOpen) requestLock()
        if (e.button === 2) down('KeyQ')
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
    if (!Number.isFinite(dt) || dt < 0) dt = 0
    const { input: i, pos, a, view, settings, blocks } = game,
      c = this.camera,
      ride = a?.mount,
      free = view !== 'play'
    if (!Number.isFinite(i.yaw)) i.yaw = 0
    if (!Number.isFinite(i.pitch)) i.pitch = 0.126
    if (!Number.isFinite(i.zoom)) i.zoom = 6.32
    if (!Number.isFinite(this.yaw)) this.yaw = i.yaw
    if (!Number.isFinite(this.pitch)) this.pitch = i.pitch
    const speed = Number.isFinite(a?.speed) ? Math.abs(a.speed) : 0
    if (
      ride &&
      ride !== 'train' &&
      !free &&
      performance.now() - i.lastDrag > 2000 &&
      speed > 0.6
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
      const fy = floorAt(this.free.x, this.free.z)
      this.free.y = clamp(this.free.y, (Number.isFinite(fy) ? fy : -10) + 0.41, 177)
      i.roll += dt * (+i.held('KeyX') - i.held('KeyZ'))
      c.position.copy(this.free)
    } else if (game.cameraMode === 'fps') {
      // True First-Person eye-level view (with subtle riding/driving cockpit offset)
      c.position.set(pos.x, pos.y + (ride ? 2.15 : 1.78), pos.z)
      this.target.copy(c.position)
      this.snap = false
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
      const aspect = Number.isFinite(c.aspect) && c.aspect > 0 ? c.aspect : 1
      let dist = i.zoom + (ride ? 2.32 : 0) + clamp(1 - aspect, 0, 0.6) * 4.6
      if (indoors) dist = min(dist, 2.55)
      if (!Number.isFinite(dist) || dist < 0.39) dist = 0.39
      if (activeBVH) {
        const bvhDist = activeBVH.castCameraRay(this.target, back, dist, blocks || [], 0.29)
        if (Number.isFinite(bvhDist) && bvhDist >= 0) dist = min(dist, bvhDist)
      } else if (blocks) {
        this._testRay.set(this.target, back)
        for (let b of blocks)
          if (this._testRay.intersectBox(b, this._hit))
            dist = min(dist, max(0.39, this._hit.distanceTo(this.target) - 0.29))
      }
      // Also collide camera against the 31-house Village walls so rotating indoors never clips!
      const vp = game.westVillage?.group?.position
      if (
        game.westVillage?.rayDistance &&
        vp &&
        Number.isFinite(vp.x) &&
        Number.isFinite(vp.y) &&
        Number.isFinite(vp.z)
      ) {
        const lx = this.target.x - vp.x,
          ly = this.target.y - vp.y,
          lz = this.target.z - vp.z
        if (Math.abs(lx) <= 95 + dist && Math.abs(lz) <= 95 + dist) {
          const hitV = game.westVillage.rayDistance({ x: lx, y: ly, z: lz }, back, dist)
          if (Number.isFinite(hitV) && hitV >= 0 && hitV < dist) {
            dist = hitV > 0.67 ? hitV - 0.28 : max(0.15, hitV * 0.6)
          }
        }
      }
      // Also collide camera against the Stage 1 Castle walls and watchtowers.
      if (game.castle?.grid?.all) {
        const hitC = castCastleRay(this.target, back, dist, game.castle)
        if (Number.isFinite(hitC) && hitC >= 0 && hitC < dist) {
          dist = hitC > 0.67 ? hitC - 0.29 : max(0.15, hitC * 0.6)
        }
      }
      const targetFloor = floorAt(this.target.x, this.target.z)
      const underground = Number.isFinite(targetFloor) && this.target.y < targetFloor - 0.5
      if (!underground) {
        for (let s = 0.38; s <= dist; s += 0.28) {
          const q = this._testRay.set(this.target, back).at(s, this._hit)
          if (q.y < safeMinClearY(q.x, q.z)) {
            dist = s
            break
          }
        }
      }
      if (!Number.isFinite(dist) || dist < 0.15) dist = 0.15
      const damped = Number.isFinite(this.distance)
        ? damp(this.distance, dist, indoors ? 18 : 9, dt)
        : dist
      this.distance = this.snap ? dist : min(dist, damped)
      if (!Number.isFinite(this.distance) || this.distance < 0.15) this.distance = dist
      this.snap = false
      c.position.copy(this.target).addScaledVector(back, this.distance)
      if (!underground) {
        const finalMinY = safeMinClearY(c.position.x, c.position.z)
        if (c.position.y < finalMinY) c.position.y = finalMinY
      }
    }
    this._lookTarget.copy(c.position).add(ray)
    c.lookAt(this._lookTarget)
    if (free) c.rotateZ(i.roll)
    const freeFov = Number.isFinite(settings?.fov) ? settings.fov : 55
    c.fov = damp(c.fov, free ? freeFov : 55 + min(15, speed * 0.62), 9, dt)
    c.updateProjectionMatrix()
    c.updateMatrixWorld()
  }
}
