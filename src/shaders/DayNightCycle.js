import * as T from 'three'
import { random } from '../core/kit.js'

// Cyclic 24-hour keyframe ramps for lush golden warmth & crisp cool shadows
// [hour, sunHex, sunScale, hemiSkyHex, hemiGroundHex, hemiInt, rimHex, rimInt, fogHex, envInt]
const SKY_RAMPS = Object.freeze([
  { h: 0.0, sun: 0x8db8ff, sunS: 0.14, hSky: 0x4565a0, hGnd: 0x1d2c3f, hInt: 0.72, rim: 0x7aa8ee, rimI: 0.34, fog: 0x1a2842, env: 0.46 },
  { h: 4.5, sun: 0x88b0f0, sunS: 0.18, hSky: 0x4b689f, hGnd: 0x223042, hInt: 0.78, rim: 0x88a4dc, rimI: 0.38, fog: 0x24314f, env: 0.52 },
  { h: 6.2, sun: 0xffb38a, sunS: 0.68, hSky: 0x90b2e8, hGnd: 0x4d5a52, hInt: 1.18, rim: 0xffa676, rimI: 0.68, fog: 0xe2bdb2, env: 0.96 },
  { h: 8.5, sun: 0xffe8bf, sunS: 0.96, hSky: 0x84cbf8, hGnd: 0x5c6e58, hInt: 1.38, rim: 0xffd79e, rimI: 0.78, fog: 0xd6e1ea, env: 1.26 },
  { h: 12.5, sun: 0xfff3d8, sunS: 1.05, hSky: 0x7cc8ff, hGnd: 0x5b7058, hInt: 1.44, rim: 0xffe3b5, rimI: 0.74, fog: 0xcbe0f0, env: 1.34 },
  { h: 16.5, sun: 0xffdda0, sunS: 1.0, hSky: 0x80c5ff, hGnd: 0x586b58, hInt: 1.42, rim: 0xffbe74, rimI: 0.96, fog: 0xf1d6b2, env: 1.34 },
  { h: 18.6, sun: 0xffa263, sunS: 0.76, hSky: 0x7685c8, hGnd: 0x484b58, hInt: 1.16, rim: 0xff9359, rimI: 0.88, fog: 0xd69f8f, env: 1.02 },
  { h: 20.0, sun: 0x829de0, sunS: 0.24, hSky: 0x4f64a4, hGnd: 0x263246, hInt: 0.84, rim: 0x8fa8e6, rimI: 0.45, fog: 0x2b3656, env: 0.58 },
  { h: 24.0, sun: 0x8db8ff, sunS: 0.14, hSky: 0x4565a0, hGnd: 0x1d2c3f, hInt: 0.72, rim: 0x7aa8ee, rimI: 0.34, fog: 0x1a2842, env: 0.46 },
])

const _colRainFog = new T.Color(0x94a3b2)
const _colBossFog = new T.Color(0xc26e6b)
const _colEclipseFog = new T.Color(0x4b2458)
const _colEclipseMoon = new T.Color(0xd946ef)
const _colMoon = new T.Color(0x9bc4ff)
const _colLightning = new T.Color(0xdcebff)
const _colTmpA = new T.Color()
const _colTmpB = new T.Color()

function smooth01(t) {
  const c = Math.max(0, Math.min(1, t))
  return c * c * (3 - 2 * c)
}

function sampleRamp(hour, out) {
  const h = ((hour % 24) + 24) % 24
  let a = SKY_RAMPS[0]
  let b = SKY_RAMPS[1]
  for (let i = 0; i < SKY_RAMPS.length - 1; i++) {
    if (h >= SKY_RAMPS[i].h && h <= SKY_RAMPS[i + 1].h) {
      a = SKY_RAMPS[i]
      b = SKY_RAMPS[i + 1]
      break
    }
  }
  const span = Math.max(0.0001, b.h - a.h)
  const t = smooth01((h - a.h) / span)

  out.sun.lerpColors(_colTmpA.setHex(a.sun), _colTmpB.setHex(b.sun), t)
  out.hSky.lerpColors(_colTmpA.setHex(a.hSky), _colTmpB.setHex(b.hSky), t)
  out.hGnd.lerpColors(_colTmpA.setHex(a.hGnd), _colTmpB.setHex(b.hGnd), t)
  out.rim.lerpColors(_colTmpA.setHex(a.rim), _colTmpB.setHex(b.rim), t)
  out.fog.lerpColors(_colTmpA.setHex(a.fog), _colTmpB.setHex(b.fog), t)
  out.sunS = a.sunS + (b.sunS - a.sunS) * t
  out.hInt = a.hInt + (b.hInt - a.hInt) * t
  out.rimI = a.rimI + (b.rimI - a.rimI) * t
  out.env = a.env + (b.env - a.env) * t
}

/**
 * Continuous 24-Hour Dynamic Day-Night Cycle:
 *  - 1 real minute = 1 in-game hour (starts at Golden Hour 16:30)
 *  - Smooth dawn / day / golden hour / dusk / night color ramps applied to
 *    existing scene lights & fog (zero extra PointLights, zero shader stalls)
 *  - Twinkling multi-colored procedural starfield dome & soft moon halo disc
 *  - Automatic night lantern/window boost & eclipse mood transitions
 */
export class DayNightCycle {
  hour = 16.5 // 16:30 Golden Hour
  hoursPerSecond = 1 / 60
  sunsetWarned = false
  elapsed = 0
  _cachedLights = null
  _ramp = {
    sun: new T.Color(),
    hSky: new T.Color(),
    hGnd: new T.Color(),
    rim: new T.Color(),
    fog: new T.Color(),
    sunS: 1,
    hInt: 1.4,
    rimI: 0.9,
    env: 1.3,
  }

  constructor(scene) {
    this.scene = scene

    // Procedural twinkling starfield dome with subtle color temperatures (zero external assets)
    const rand = random(314)
    const count = 1100
    const pos = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    const phases = new Float32Array(count)
    const sizes = new Float32Array(count)
    const starPalette = [
      [0.92, 0.96, 1.0], // blue-white
      [1.0, 0.98, 0.92], // crisp white
      [1.0, 0.88, 0.72], // warm amber
      [0.78, 0.88, 1.0], // ice blue
    ]
    for (let i = 0; i < count; i++) {
      const theta = rand(0, Math.PI * 2)
      const phi = Math.acos(rand(0.08, 1))
      const r = 520
      pos[i * 3] = Math.sin(phi) * Math.cos(theta) * r
      pos[i * 3 + 1] = Math.cos(phi) * r
      pos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r
      const tint = starPalette[Math.floor(rand(0, starPalette.length))]
      const lum = rand(0.6, 1.0)
      colors[i * 3] = tint[0] * lum
      colors[i * 3 + 1] = tint[1] * lum
      colors[i * 3 + 2] = tint[2] * lum
      phases[i] = rand(0, Math.PI * 2)
      sizes[i] = Math.pow(rand(0, 1), 2.4) * 2.8 + 1.4
    }
    const starGeo = new T.BufferGeometry()
    starGeo.setAttribute('position', new T.BufferAttribute(pos, 3))
    starGeo.setAttribute('aColor', new T.BufferAttribute(colors, 3))
    starGeo.setAttribute('aPhase', new T.BufferAttribute(phases, 1))
    starGeo.setAttribute('aSize', new T.BufferAttribute(sizes, 1))

    const starMat = new T.ShaderMaterial({
      uniforms: {
        uOpacity: { value: 0 },
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: T.AdditiveBlending,
      vertexShader: `
        attribute vec3 aColor;
        attribute float aPhase;
        attribute float aSize;
        uniform float uTime;
        varying vec3 vColor;
        varying float vTwinkle;
        varying float vElev;
        void main() {
          vColor = aColor;
          vTwinkle = 0.68 + 0.32 * sin(uTime * (1.2 + mod(aPhase, 1.8)) + aPhase);
          vElev = normalize(position).y;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * (0.85 + 0.25 * vTwinkle);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec3 vColor;
        varying float vTwinkle;
        varying float vElev;
        void main() {
          vec2 d = gl_PointCoord - 0.5;
          float r = dot(d, d);
          if (r > 0.25) discard;
          float glow = exp(-r * 16.0);
          float horizon = smoothstep(0.06, 0.28, vElev);
          gl_FragColor = vec4(vColor, glow * vTwinkle * horizon * uOpacity);
        }
      `,
    })
    // Preserve `.opacity` property compatibility for any external code inspecting `starMat.opacity`
    Object.defineProperty(starMat, 'opacity', {
      get: () => starMat.uniforms.uOpacity.value,
      set: (v) => {
        starMat.uniforms.uOpacity.value = v
      },
    })
    this.starMat = starMat
    this.stars = new T.Points(starGeo, this.starMat)
    this.stars.frustumCulled = false
    this.stars.renderOrder = -40
    scene.add(this.stars)

    // Soft glowing moon disc & halo (zero extra PointLights)
    const moonGeo = new T.PlaneGeometry(58, 58)
    this.moonMat = new T.ShaderMaterial({
      uniforms: {
        uColor: { value: new T.Color(0xdcebff) },
        uOpacity: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: T.AdditiveBlending,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float d = length(p);
          if (d > 1.0) discard;
          float disc = smoothstep(0.24, 0.19, d);
          float halo = exp(-d * 3.6) * 0.42;
          float alpha = (disc * 0.92 + halo) * uOpacity;
          gl_FragColor = vec4(uColor * (disc * 0.25 + 1.0), alpha);
        }
      `,
    })
    this.moonDisc = new T.Mesh(moonGeo, this.moonMat)
    this.moonDisc.frustumCulled = false
    this.moonDisc.renderOrder = -39
    scene.add(this.moonDisc)

    // Cool silver-blue moonlight for nocturnal visibility
    this.moonLight = new T.DirectionalLight(0x9bc4ff, 0)
    this.moonLight.position.set(-40, 60, -30)
    scene.add(this.moonLight)
  }

  _resolveSceneLights() {
    if (this._cachedLights) return this._cachedLights
    let sun = null
    let rim = null
    let hemi = null
    for (const child of this.scene.children) {
      if (child.isHemisphereLight && !hemi) hemi = child
      else if (child.isDirectionalLight && child !== this.moonLight) {
        if (child.castShadow && !sun) sun = child
        else if (!rim) rim = child
      }
    }
    if (sun || hemi || rim) {
      this._cachedLights = { sun, rim, hemi }
    }
    return this._cachedLights || { sun: null, rim: null, hemi: null }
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
    const safeDt = Math.min(0.1, Math.max(0, dt || 0))
    if (!game?.paused) {
      this.hour = (this.hour + this.hoursPerSecond * safeDt) % 24
      this.elapsed += safeDt
    }
    this.stars.position.copy(camPos)
    this.starMat.uniforms.uTime.value = this.elapsed

    // Darkness factor 0 (day) -> 1 (midnight)
    let nightFactor = 0
    if (this.hour >= 18.5 && this.hour < 20.8) nightFactor = smooth01((this.hour - 18.5) / 2.3)
    else if (this.hour >= 20.8 || this.hour < 4.5) nightFactor = 1
    else if (this.hour >= 4.5 && this.hour < 6.8) nightFactor = 1 - smooth01((this.hour - 4.5) / 2.3)

    const rainAmt = settings?.rain || 0
    const danger = game?.danger || 0
    const eclipse = !!game?.missionDirector?.eclipseActive
    const flash = game?.weather?.flash || 0

    // Sample smooth 24-hour palette
    sampleRamp(this.hour, this._ramp)
    const r = this._ramp

    // Stars & moon fade gently with clouds/rain
    const clearSky = 1 - rainAmt * 0.72
    this.starMat.uniforms.uOpacity.value = nightFactor * 0.92 * clearSky
    this.stars.visible = nightFactor > 0.01

    // Arc moon cleanly across the night sky
    const moonPhase = ((this.hour + 12) % 24) / 24
    const moonAngle = (moonPhase - 0.5) * Math.PI * 1.45
    const mx = -Math.sin(moonAngle) * 280 - 60
    const my = Math.max(20, Math.cos(moonAngle) * 240 + 50)
    const mz = -360
    this.moonDisc.position.set(camPos.x + mx, camPos.y + my, camPos.z + mz)
    this.moonDisc.lookAt(camPos)
    this.moonDisc.visible = nightFactor > 0.02 || eclipse
    this.moonMat.uniforms.uOpacity.value = (eclipse ? 0.95 : nightFactor * 0.88) * clearSky
    this.moonMat.uniforms.uColor.value.copy(eclipse ? _colEclipseMoon : _colMoon)

    this.moonLight.position.set(mx * 0.25, my * 0.35 + 20, mz * 0.18)
    if (eclipse) {
      this.moonLight.color.copy(_colEclipseMoon)
      this.moonLight.intensity = 1.28 + flash * 0.8
    } else {
      this.moonLight.color.copy(_colMoon)
      this.moonLight.intensity = nightFactor * 0.95 + flash * 0.75
    }

    // Apply cohesive atmospheric color ramps to existing scene lights (no new lights)
    const lights = this._resolveSceneLights()
    if (lights.sun) {
      lights.sun.color.copy(r.sun)
      if (danger > 0) lights.sun.color.lerp(_colBossFog, danger * 0.55)
      if (flash > 0) lights.sun.color.lerp(_colLightning, Math.min(0.65, flash * 0.7))
      const baseInt = (3.05 + Math.sin(Math.max(0.05, Math.min(0.95, r.sunS)) * Math.PI * 0.5) * 0.45) * r.sunS
      lights.sun.intensity = baseInt * (1 - rainAmt * 0.55) + flash * 1.4
    }
    if (lights.hemi) {
      lights.hemi.color.copy(r.hSky)
      lights.hemi.groundColor.copy(r.hGnd)
      if (rainAmt > 0) {
        lights.hemi.color.lerp(_colRainFog, rainAmt * 0.55)
        lights.hemi.groundColor.lerp(_colRainFog, rainAmt * 0.35)
      }
      if (eclipse) lights.hemi.color.lerp(_colEclipseMoon, 0.35)
      lights.hemi.intensity = r.hInt * (1 - rainAmt * 0.18) + flash * 0.45
    }
    if (lights.rim) {
      lights.rim.color.copy(r.rim)
      lights.rim.intensity = r.rimI * (1 - rainAmt * 0.48)
    }

    if (this.scene?.fog) {
      this.scene.fog.color.copy(r.fog)
      if (rainAmt > 0) this.scene.fog.color.lerp(_colRainFog, rainAmt * 0.68)
      if (eclipse) this.scene.fog.color.lerp(_colEclipseFog, 0.55)
      if (danger > 0) this.scene.fog.color.lerp(_colBossFog, danger * 0.65)
      if (flash > 0) this.scene.fog.color.lerp(_colLightning, Math.min(0.45, flash * 0.45))
    }

    if (this.scene?.environment) {
      this.scene.environmentIntensity = r.env * (1 - rainAmt * 0.28)
    }

    // Smoothly reset warning before next evening
    if (this.hour < 19) this.sunsetWarned = false
    if (!this.sunsetWarned && this.hour >= 19.75 && this.hour < 20.1) {
      this.sunsetWarned = true
      game?.say?.('Careful! Night is falling — Shadow Wolves and Night Monsters are waking up outside the villages!', 6)
    }

    // Smoothly arc sun elevation over the day when weather isn't locked by the user
    if (game?.weather?.mode === 'auto') {
      const arc = Math.sin(((this.hour - 5.5) / 13.5) * Math.PI)
      const targetElev = nightFactor > 0.65 ? 5.5 : 8 + Math.max(0, arc) * 32
      settings.sun += (Math.max(5, targetElev) - settings.sun) * Math.min(1, safeDt * 0.45)
    }

    return { nightFactor, isNight: this.isNight, isDark: this.isDark }
  }

  dispose() {
    this.stars.removeFromParent()
    this.stars.geometry.dispose()
    this.starMat.dispose()
    this.moonDisc.removeFromParent()
    this.moonDisc.geometry.dispose()
    this.moonMat.dispose()
    this.moonLight.removeFromParent()
  }
}
