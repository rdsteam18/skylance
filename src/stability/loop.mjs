export const STEP = 1 / 60
export const MAX_DELTA = 0.05

// RAF timestamps are in milliseconds. Physics and rendering use seconds.
export function createFixedLoop({ step, render }) {
  let last = null
  let remainder = 0
  let frameId = null
  let running = false

  function reset() {
    last = null
    remainder = 0
  }

  function frame(now) {
    if (!Number.isFinite(now)) return
    const wasRunning = running
    const delta = last === null ? 0 : Math.min(Math.max((now - last) / 1000, 0), MAX_DELTA)
    last = now
    remainder += delta
    while (remainder + 1e-12 >= STEP) {
      remainder = Math.max(0, remainder - STEP)
      step(STEP)
      if (wasRunning && !running) return
    }
    const alpha = Math.min(1, Math.max(0, remainder / STEP))
    render(alpha, delta, now)
  }

  function tick(now) {
    if (!running) return
    try {
      frame(now)
    } catch (error) {
      stop()
      throw error
    }
    if (running) frameId = requestAnimationFrame(tick)
  }

  function start() {
    if (running) return
    reset()
    running = true
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', reset)
    frameId = requestAnimationFrame(tick)
  }

  function stop() {
    if (running) {
      running = false
      if (frameId !== null) cancelAnimationFrame(frameId)
      frameId = null
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', reset)
    }
    reset()
  }

  return { frame, start, stop, reset }
}
