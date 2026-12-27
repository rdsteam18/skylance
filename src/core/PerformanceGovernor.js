/**
 * Real-time Frame-Time & Dynamic Resolution Governor with 60-frame rolling window,
 * strict anti-blink hysteresis, and live profiler metrics for the Debug Drawer.
 */
export class PerformanceGovernor {
  samples = new Float32Array(60)
  index = 0
  count = 0
  sumMs = 0
  avgMs = 16.67
  fps = 60
  lastNow = null
  slowTime = 0
  fastTime = 0
  steps = [0.75, 1.0, 1.25, 1.5]
  stepIdx = 2

  constructor(onRatioChange) {
    this.onRatioChange = onRatioChange
  }

  sample(now, { paused = false, renderer = null } = {}) {
    if (paused) {
      this.lastNow = null
      this.slowTime = 0
      this.fastTime = 0
      return this.snapshot(renderer)
    }

    if (this.lastNow !== null) {
      const dtMs = Math.min(250, Math.max(0.1, now - this.lastNow))
      if (this.count >= 60) this.sumMs -= this.samples[this.index]
      else this.count++
      this.samples[this.index] = dtMs
      this.sumMs += dtMs
      this.index = (this.index + 1) % 60
      this.avgMs = this.sumMs / this.count
      this.fps = Math.round(1000 / Math.max(1, this.avgMs))

      const dtSec = dtMs / 1000
      if (this.avgMs > 22) {
        this.slowTime += dtSec
        this.fastTime = 0
        // Require 4s of sustained slow frames before stepping resolution down (no blinking)
        if (this.slowTime > 4.0 && this.stepIdx > 0) {
          this.stepIdx--
          this.slowTime = 0
          this.onRatioChange?.(this.steps[this.stepIdx])
        }
      } else if (this.avgMs < 13.5) {
        this.fastTime += dtSec
        this.slowTime = 0
        // Require 12s of sustained fast frames before stepping resolution up
        if (this.fastTime > 12.0 && this.stepIdx < this.steps.length - 1) {
          this.stepIdx++
          this.fastTime = 0
          this.onRatioChange?.(this.steps[this.stepIdx])
        }
      } else {
        this.slowTime = Math.max(0, this.slowTime - dtSec * 0.5)
        this.fastTime = 0
      }
    }
    this.lastNow = now
    return this.snapshot(renderer)
  }

  snapshot(renderer) {
    const info = renderer?.info?.render
    const mem = typeof performance !== 'undefined' && performance.memory
      ? Math.round(performance.memory.usedJSHeapSize / (1024 * 1024))
      : null
    return {
      fps: this.fps,
      frameMs: Math.round(this.avgMs * 10) / 10,
      calls: info?.calls ?? 0,
      triangles: info?.triangles ?? 0,
      heapMB: mem,
      ratio: this.steps[this.stepIdx],
    }
  }
}
