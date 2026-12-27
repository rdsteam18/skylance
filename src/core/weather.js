import { damp } from './kit.js'

export const WEATHER_MODES = Object.freeze([
  { id: 'clear', label: 'Clear', sun: 16, rain: 0, wind: 1.0, fog: 0.0068, duration: 90 },
  { id: 'overcast', label: 'Overcast', sun: 28, rain: 0.25, wind: 1.5, fog: 0.011, duration: 60 },
  { id: 'storm', label: 'Storm', sun: 11, rain: 0.92, wind: 2.8, fog: 0.0155, duration: 55 },
  { id: 'dusk', label: 'Dusk', sun: 7, rain: 0.12, wind: 1.25, fog: 0.014, duration: 65 },
])

/**
 * Smooth dynamic weather & day-night cycle state machine with lightning flashes
 * and delayed procedural Web Audio thunder rumbles.
 */
export class WeatherSystem {
  mode = 'auto'
  index = 0
  timer = WEATHER_MODES[0].duration
  wind = 1.0
  flash = 0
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
    if (this.mode === 'auto') {
      this.timer -= dt
      if (this.timer <= 0) {
        this.index = (this.index + 1) % WEATHER_MODES.length
        this.timer = WEATHER_MODES[this.index].duration
      }
    }

    const target = this.active
    // Smoothly transition rain, wind, fog, and sun elevation
    if (this.mode === 'auto' || settings._weatherLock) {
      settings.rain = damp(settings.rain, target.rain, 0.45, dt)
      settings.sun = damp(settings.sun, target.sun, 0.25, dt)
    }
    this.wind = damp(this.wind, target.wind + settings.rain * 1.4, 1.2, dt)

    if (scene?.fog) {
      scene.fog.density = damp(scene.fog.density, target.fog + settings.rain * 0.004, 0.6, dt)
    }

    // Subtle distant sheet-lightning flashes during heavy rainstorms (no harsh strobing)
    if (settings.rain > 0.72) {
      this.nextLightning -= dt
      if (this.nextLightning <= 0) {
        this.flash = 0.65
        this.thunderDelay = 0.8 + Math.random() * 1.6
        this.nextLightning = 14 + Math.random() * 14
      }
    }

    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 1.8)
      if (sky?.light) {
        sky.light.intensity += this.flash * 1.4
      }
    }

    if (this.thunderDelay >= 0) {
      this.thunderDelay -= dt
      if (this.thunderDelay < 0) {
        sound?.play?.('thunder')
      }
    }

    return { wind: this.wind, flash: this.flash, label: target.label }
  }
}
