import * as T from 'three'

/**
 * Zero-GC fixed-size Object Pool for particle structs.
 * Reuses pre-allocated slots via an active count + swap-remove pattern
 * so zero arrays or Vector3/Color objects are allocated per frame.
 */
export class ParticlePool {
  constructor(capacity) {
    this.capacity = capacity
    this.activeCount = 0
    this.px = new Float32Array(capacity)
    this.py = new Float32Array(capacity)
    this.pz = new Float32Array(capacity)
    this.vx = new Float32Array(capacity)
    this.vy = new Float32Array(capacity)
    this.vz = new Float32Array(capacity)
    this.cr = new Float32Array(capacity)
    this.cg = new Float32Array(capacity)
    this.cb = new Float32Array(capacity)
    this.size = new Float32Array(capacity)
    this.life = new Float32Array(capacity)
    this.total = new Float32Array(capacity)
    this._tmpColor = new T.Color()
  }

  spawn(x, y, z, col, w, vx, vy, vz, life) {
    if (this.activeCount >= this.capacity) return -1
    const i = this.activeCount++
    this._tmpColor.set(col)
    this.px[i] = x
    this.py[i] = y
    this.pz[i] = z
    this.vx[i] = vx
    this.vy[i] = vy
    this.vz[i] = vz
    this.cr[i] = this._tmpColor.r
    this.cg[i] = this._tmpColor.g
    this.cb[i] = this._tmpColor.b
    this.size[i] = w
    this.life[i] = life
    this.total[i] = life
    return i
  }

  swapRemove(i) {
    const last = --this.activeCount
    if (i === last) return
    this.px[i] = this.px[last]
    this.py[i] = this.py[last]
    this.pz[i] = this.pz[last]
    this.vx[i] = this.vx[last]
    this.vy[i] = this.vy[last]
    this.vz[i] = this.vz[last]
    this.cr[i] = this.cr[last]
    this.cg[i] = this.cg[last]
    this.cb[i] = this.cb[last]
    this.size[i] = this.size[last]
    this.life[i] = this.life[last]
    this.total[i] = this.total[last]
  }

  step(dt, posArr, colArr, sizeArr) {
    for (let i = this.activeCount - 1; i >= 0; i--) {
      const rem = this.life[i] - dt
      if (rem <= 0) {
        this.swapRemove(i)
        continue
      }
      this.life[i] = rem
      this.px[i] += this.vx[i] * dt
      this.py[i] += this.vy[i] * dt
      this.pz[i] += this.vz[i] * dt
    }
    const n = this.activeCount
    for (let i = 0; i < n; i++) {
      const j = i * 3
      posArr[j] = this.px[i]
      posArr[j + 1] = this.py[i]
      posArr[j + 2] = this.pz[i]
      colArr[j] = this.cr[i]
      colArr[j + 1] = this.cg[i]
      colArr[j + 2] = this.cb[i]
      sizeArr[i] = this.size[i] * (this.life[i] / this.total[i])
    }
    return n
  }
}

/**
 * Ping-Pong Ripple Buffer (DataTexture pair + wave equation solver).
 * Runs smoothly on both WebGPURenderer and WebGLRenderer without needing
 * float render-target extensions. Updates in-place with zero GC allocations.
 */
export class PingPongRippleBuffer {
  constructor(size = 64) {
    this.size = size
    const len = size * size
    this.buffers = [new Float32Array(len), new Float32Array(len)]
    this.readIndex = 0
    this.writeIndex = 1
    this.texData = new Uint8Array(len * 4)
    this.texture = new T.DataTexture(this.texData, size, size, T.RGBAFormat, T.UnsignedByteType)
    this.texture.minFilter = T.LinearFilter
    this.texture.magFilter = T.LinearFilter
    this.texture.wrapS = this.texture.wrapT = T.ClampToEdgeWrapping
    this.texture.needsUpdate = true
    this.damping = 0.96
  }

  disturb(u, v, radius = 2, strength = 0.85) {
    const N = this.size
    const cx = Math.floor(u * N)
    const cy = Math.floor(v * N)
    const buf = this.buffers[this.readIndex]
    for (let dy = -radius; dy <= radius; dy++) {
      const y = cy + dy
      if (y <= 0 || y >= N - 1) continue
      for (let dx = -radius; dx <= radius; dx++) {
        const x = cx + dx
        if (x <= 0 || x >= N - 1) continue
        const dist = Math.hypot(dx, dy)
        if (dist <= radius) {
          buf[y * N + x] += strength * (1 - dist / (radius + 0.5))
        }
      }
    }
  }

  step() {
    const N = this.size
    const prev = this.buffers[this.readIndex]
    const curr = this.buffers[this.writeIndex]
    const data = this.texData
    const damp = this.damping

    for (let y = 1; y < N - 1; y++) {
      const row = y * N
      for (let x = 1; x < N - 1; x++) {
        const i = row + x
        let val =
          (prev[i - 1] + prev[i + 1] + prev[i - N] + prev[i + N]) * 0.5 - curr[i]
        val *= damp
        curr[i] = val
        const byte = Math.max(0, Math.min(255, Math.floor((val * 0.5 + 0.5) * 255)))
        const p = i * 4
        data[p] = byte
        data[p + 1] = byte
        data[p + 2] = 255
        data[p + 3] = 255
      }
    }

    // Ping-pong swap
    const tmp = this.readIndex
    this.readIndex = this.writeIndex
    this.writeIndex = tmp
    this.texture.needsUpdate = true
  }

  dispose() {
    this.texture.dispose()
  }
}
