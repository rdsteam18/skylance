import * as T from 'three'

/**
 * Procedural Rayleigh & Mie Golden Hour HDRI environment & PMREM IBL baker.
 * Zero external .hdr/.exr files required.
 */
export class HDRIEnvironment {
  envRT = null
  pmrem = null
  lastElevation = -999
  lastRain = -999

  constructor(renderer, scene) {
    this.renderer = renderer
    this.scene = scene
    this.isNode = !!renderer?.isWebGPURenderer
    if (!this.isNode) {
      this.pmrem = new T.PMREMGenerator(renderer)
      this.pmrem.compileEquirectangularShader?.()
    }
  }

  /**
   * Bakes an equirectangular Golden Hour HDR radiance map (warm amber horizon,
   * deep azure zenith, Mie sun lobe) into scene.environment via PMREMGenerator.
   * Throttled so it only re-bakes when sun elevation or rain changes meaningfully.
   */
  bake(sunDir, rain = 0, force = false) {
    const elev = sunDir.y
    if (!force && Math.abs(elev - this.lastElevation) < 0.04 && Math.abs(rain - this.lastRain) < 0.12) {
      return this.scene.environment
    }
    this.lastElevation = elev
    this.lastRain = rain

    const W = 128,
      H = 64
    const data = new Float32Array(W * H * 4)
    const dir = new T.Vector3()
    const tau = Math.PI * 2
    const halfPi = Math.PI * 0.5

    for (let y = 0; y < H; y++) {
      const v = (y / H - 0.5) * Math.PI
      const sinV = Math.sin(v)
      const cosV = Math.cos(v)
      for (let x = 0; x < W; x++) {
        const u = (x / W - 0.5) * tau
        dir.set(Math.cos(u) * cosV, sinV, Math.sin(u) * cosV)
        const sunDot = Math.max(0, dir.dot(sunDir))
        const mie = Math.pow(sunDot, 220) * (1 - rain * 0.85) * 18.0
        const h = Math.max(0, sinV)
        const idx = (y * W + x) * 4

        if (sinV < 0) {
          // Warm ground bounce
          data[idx] = 0.28 * (1 - rain * 0.35)
          data[idx + 1] = 0.21 * (1 - rain * 0.3)
          data[idx + 2] = 0.17 * (1 - rain * 0.2)
        } else {
          // Rayleigh sky gradient + Mie sun lobe + rain overcast blend
          const sr = 1.45 - h * 1.15 + mie
          const sg = 1.05 - h * 0.55 + mie * 0.72
          const sb = 0.72 + h * 0.38 + mie * 0.42
          const overcast = 0.48
          data[idx] = sr + (overcast - sr) * rain * 0.7
          data[idx + 1] = sg + (overcast * 1.08 - sg) * rain * 0.7
          data[idx + 2] = sb + (overcast * 1.2 - sb) * rain * 0.7
        }
        data[idx + 3] = 1
      }
    }

    const eqTex = new T.DataTexture(data, W, H, T.RGBAFormat, T.FloatType)
    eqTex.mapping = T.EquirectangularReflectionMapping
    eqTex.needsUpdate = true

    if (this.envRT) {
      this.envRT.dispose()
      this.envRT = null
    }

    if (this.pmrem) {
      this.envRT = this.pmrem.fromEquirectangular(eqTex)
      this.scene.environment = this.envRT.texture
      eqTex.dispose()
    } else {
      this.envRT = eqTex
      this.scene.environment = eqTex
    }
    this.scene.environmentIntensity = 0.58 - rain * 0.15
    return this.scene.environment
  }

  /**
   * Balanced cool sky-to-earth HemisphereLight pairing with golden-hour sun (#ffcf86).
   */
  static createHemisphereFill(intensity = 1.45) {
    return new T.HemisphereLight(0x7dd3fc, 0x5c4938, intensity)
  }

  dispose() {
    if (this.envRT) this.envRT.dispose()
    this.pmrem?.dispose?.()
    this.envRT = null
    this.pmrem = null
  }
}
