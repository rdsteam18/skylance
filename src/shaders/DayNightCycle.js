import * as T from 'three'
import { random } from '../core/kit.js'

/**
 * Continuous 24-Hour Dynamic Day-Night Cycle:
 *  - 1 real minute = 1 in-game hour (starts at Golden Hour 16:30)
 *  - Smooth sun/moon elevation & moonlight tint transitions
 *  - Procedural starfield dome (fades in smoothly after dusk)
 *  - Automatic night lantern/window boost between 19:00 and 06:00
 */
export class DayNightCycle {
  hour = 16.5 // 16:30 Golden Hour
  hoursPerSecond = 1 / 60
  sunsetWarned = false

  constructor(scene) {
    this.scene = scene
    // Procedural starfield dome (zero external assets)
    const rand = random(314)
    const count = 900
    const pos = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const theta = rand(0, Math.PI * 2)
      const phi = Math.acos(rand(0.12, 1))
      const r = 520
      pos[i * 3] = Math.sin(phi) * Math.cos(theta) * r
      pos[i * 3 + 1] = Math.cos(phi) * r
      pos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r
    }
    const starGeo = new T.BufferGeometry()
    starGeo.setAttribute('position', new T.BufferAttribute(pos, 3))
    this.starMat = new T.PointsMaterial({
      color: 0xe6f2ff,
      size: 2.2,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    })
    this.stars = new T.Points(starGeo, this.starMat)
    this.stars.frustumCulled = false
    scene.add(this.stars)

    // Cool silver-blue moonlight for nocturnal visibility
    this.moonLight = new T.DirectionalLight(0x9bc4ff, 0)
    this.moonLight.position.set(-40, 60, -30)
    scene.add(this.moonLight)
  }

  get isNight() {
    return this.hour >= 20 || this.hour < 5
  }

  get isDark() {
    return this.hour >= 19 || this.hour < 6
  }

  get phaseIcon() {
    if (this.hour >= 5.5 && this.hour < 8) return '🌅'
    if (this.hour >= 8 && this.hour < 18) return '☀️'
    if (this.hour >= 18 && this.hour < 20) return '🌇'
    return '🌙'
  }

  get formattedTime() {
    const h = Math.floor(this.hour) % 24
    const m = Math.floor((this.hour % 1) * 60)
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
  }

  advance(hours = 4) {
    this.hour = (this.hour + hours + 24) % 24
    if (this.hour < 19) this.sunsetWarned = false
  }

  update(dt, camPos, settings, game) {
    if (!game?.paused) {
      this.hour = (this.hour + this.hoursPerSecond * dt) % 24
    }
    this.stars.position.copy(camPos)

    // Darkness factor 0 (day) -> 1 (midnight)
    let nightFactor = 0
    if (this.hour >= 19 && this.hour < 21) nightFactor = (this.hour - 19) / 2
    else if (this.hour >= 21 || this.hour < 4.5) nightFactor = 1
    else if (this.hour >= 4.5 && this.hour < 6.5) nightFactor = 1 - (this.hour - 4.5) / 2

    this.starMat.opacity = nightFactor * 0.9
    this.stars.visible = nightFactor > 0.02 || !!game?.missionDirector?.eclipseActive
    if (game?.missionDirector?.eclipseActive) {
      this.moonLight.color.setHex(0xd946ef)
      this.moonLight.intensity = 1.25
    } else {
      this.moonLight.color.setHex(0x9bc4ff)
      this.moonLight.intensity = nightFactor * 0.85
    }

    // Smoothly reset warning before next evening
    if (this.hour < 19) this.sunsetWarned = false
    if (!this.sunsetWarned && this.hour >= 19.75 && this.hour < 20.1) {
      this.sunsetWarned = true
      game?.say?.('Careful! Night is falling — Shadow Wolves and Night Monsters are waking up outside the villages!', 6)
    }

    // Gently lower sun elevation near dusk/dawn when user isn't dragging the slider
    if (game?.weather?.mode === 'auto') {
      const targetElev = nightFactor > 0.6 ? 6 : 16 + Math.sin(((this.hour - 6) / 12) * Math.PI) * 28
      settings.sun += (Math.max(5, targetElev) - settings.sun) * Math.min(1, dt * 0.5)
    }

    return { nightFactor, isNight: this.isNight, isDark: this.isDark }
  }

  dispose() {
    this.stars.removeFromParent()
    this.stars.geometry.dispose()
    this.starMat.dispose()
    this.moonLight.removeFromParent()
  }
}
