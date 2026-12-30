import { damp } from './kit.js'

export const WEATHER_MODES = Object.freeze([
  { id: 'clear', label: 'Clear', sun: 18, rain: 0, wind: 0.95, gustAmp: 0.4, fog: 0.0052, duration: 95 },
  { id: 'overcast', label: 'Overcast', sun: 26, rain: 0.22, wind: 1.45, gustAmp: 0.56, fog: 0.0086, duration: 60 },
  { id: 'storm', label: 'Storm', sun: 12, rain: 0.92, wind: 2.75, gustAmp: 1.15, fog: 0.0128, duration: 55 },
  { id: 'dusk', label: 'Dusk', sun: 8, rain: 0.08, wind: 1.15, gustAmp: 0.44, fog: 0.0102, duration: 65 },
])

/**
 * Smooth dynamic weather state machine with rolling wind gusts, soft aerial fog
 * balance, subtle double-pulse distant sheet lightning, and delayed thunder audio.
 */
export class WeatherSystem {
  mode = 'auto'
  index = 0
  timer = WEATHER_MODES[0].duration
  elapsed = 0
  wind = 0.95
  gust = 0
  windDirX = 1.0
  windDirZ = 0.35
  flash = 0
  secondFlashDelay = -1
  thunderDelay = -1
  nextLightning = 6

  get active() {
    if (this.mode !== 'auto') {
      return WEATHER_MODES.find((w) => w.id === this.mode) || WEATHER_MODES[0]
    }
    return WEATHER_MODES[this.index]
  }

  setMode(mode) {
    this.mode = mode || 'auto'
    const idx = WEATHER_MODES.findIndex((w) => w.id === this.mode)
    if (idx >= 0) this.index = idx
    this.timer = this.active.duration
  }

  update(dt, settings, scene, sound, sky) {
    const safeDt = Math.min(0.1, Math.max(0, dt || 0))
    this.elapsed += safeDt

    if (this.mode === 'auto') {
      this.timer -= safeDt
      if (this.timer <= 0) {
        this.index = (this.index + 1) % WEATHER_MODES.length
        this.timer = WEATHER_MODES[this.index].duration
      }
    }

    const target = this.active
    // Smoothly transition rain; only override sun elevation when user explicitly locked a preset
    // so auto mode flows naturally with DayNightCycle's 24-hour solar arc.
    if (this.mode === 'auto' || settings._weatherLock) {
      settings.rain = damp(settings.rain, target.rain, 0.38, safeDt)
      if (settings._weatherLock) {
        settings.sun = damp(settings.sun, target.sun, 0.3, safeDt)
      }
    }

    // Layered rolling wind gusts so plains, foliage, and clouds feel alive
    const t = this.elapsed
    const slowSquall = 0.5 + 0.5 * Math.sin(t * 0.27 + Math.sin(t * 0.11) * 1.4)
    const midGust = 0.5 + 0.5 * Math.sin(t * 0.83 + 1.2)
    const gustWave = Math.pow(slowSquall, 1.6) * 0.65 + midGust * 0.35
    const targetGust = (gustWave - 0.2) * (target.gustAmp ?? 0.45) * (1 + settings.rain * 0.6)
    this.gust = damp(this.gust, Math.max(0, targetGust), 1.4, safeDt)

    // Gentle wind heading meander (~±16 deg) for natural cross-hill waves
    const dirAngle = 0.336 + Math.sin(t * 0.08) * 0.19 + Math.sin(t * 0.21) * 0.08
    this.windDirX = Math.cos(dirAngle)
    this.windDirZ = Math.sin(dirAngle)

    const targetWind = target.wind + settings.rain * 1.25 + this.gust
    this.wind = damp(this.wind, targetWind, 1.35, safeDt)

    // Soft aerial fog density respecting low-tier far-plane hiding
    if (scene?.fog) {
      const q = Number(settings.quality)
      const tierFloor = q === 0 ? 0.017 : q === 1 ? 0.011 : 0.0046
      const desiredFog = Math.max(tierFloor, target.fog + settings.rain * 0.0034)
      scene.fog.density = damp(scene.fog.density, desiredFog, 0.45, safeDt)
    }

    // Subtle distant sheet-lightning double-pulse during heavy rainstorms (no harsh strobing)
    if (settings.rain > 0.72) {
      this.nextLightning -= safeDt
      if (this.nextLightning <= 0) {
        this.flash = 0.62
        this.secondFlashDelay = Math.random() < 0.55 ? 0.14 + Math.random() * 0.12 : -1
        this.thunderDelay = 0.75 + Math.random() * 1.5
        this.nextLightning = 13 + Math.random() * 14
      }
    }

    if (this.secondFlashDelay >= 0) {
      this.secondFlashDelay -= safeDt
      if (this.secondFlashDelay < 0) {
        this.flash = Math.max(this.flash, 0.44)
      }
    }

    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - safeDt * 1.9)
      if (sky?.light) {
        sky.light.intensity += this.flash * 1.35
      }
    }

    if (this.thunderDelay >= 0) {
      this.thunderDelay -= safeDt
      if (this.thunderDelay < 0) {
        sound?.play?.('thunder')
      }
    }

    return {
      wind: this.wind,
      gust: this.gust,
      flash: this.flash,
      label: target.label,
      dirX: this.windDirX,
      dirZ: this.windDirZ,
    }
  }
}
