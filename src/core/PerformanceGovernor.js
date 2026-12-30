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
  trimLevel = 0

  constructor(onRatioChange, { isMobile = false, onTrimBudget = null } = {}) {
    this.onRatioChange = onRatioChange
    this.isMobile = !!isMobile
    this.onTrimBudget = onTrimBudget
    // Mobile strictly forbids dropping below 1.15x pixelRatio so edges & text stay razor-sharp!
    this.steps = this.isMobile ? [1.15, 1.25, 1.35] : [0.7, 0.8, 0.9, 1.0, 1.25, 1.5]
    this.stepIdx = this.isMobile ? 2 : 2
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
      if (this.avgMs > 20) {
        this.slowTime += dtSec
        this.fastTime = 0
        if (this.slowTime > 3.5) {
          this.slowTime = 0
          if (this.isMobile && this.onTrimBudget && this.trimLevel < 2) {
            // Trim draw distance & grass count first on mobile instead of blurring pixels
            this.trimLevel++
            this.onTrimBudget(this.trimLevel)
          } else if (this.stepIdx > 0) {
            this.stepIdx--
            this.onRatioChange?.(this.steps[this.stepIdx])
          }
        }
      } else if (this.avgMs < 13.5) {
        this.fastTime += dtSec
        this.slowTime = 0
        if (this.fastTime > 12.0) {
          this.fastTime = 0
          if (this.stepIdx < this.steps.length - 1) {
            this.stepIdx++
            this.onRatioChange?.(this.steps[this.stepIdx])
          } else if (this.isMobile && this.onTrimBudget && this.trimLevel > 0) {
            this.trimLevel--
            this.onTrimBudget(this.trimLevel)
          }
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
      trimLevel: this.trimLevel,
    }
  }
}
