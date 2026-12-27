import * as T from 'three'

const BIOME_BOUNCE = Object.freeze({
  plains: new T.Color(0xb8894a),
  coast: new T.Color(0x4a8fa8),
  forest: new T.Color(0x4f6d3a),
  ruins: new T.Color(0x5c5372),
})

/**
 * Biome-aware Spherical Harmonics LightProbe & ground albedo bounce interpolator.
 * Smoothly shifts indirect bounce color as Kestrel moves between Golden Plains,
 * Coast, Forest, and Ancient Ruins so shadowed undersides stay richly tinted.
 */
export class GlobalIllumination {
  probe = new T.LightProbe(new T.SphericalHarmonics3(), 0.72)
  currentBounce = BIOME_BOUNCE.plains.clone()
  skyColor = new T.Color(0x7dd3fc)
  targetColor = new T.Color()

  constructor(scene) {
    this.scene = scene
    scene.add(this.probe)
    this._updateSH()
  }

  _updateSH() {
    const sh = this.probe.sh
    sh.zero()
    // L0 ambient fill (average of sky + ground bounce)
    const r0 = (this.skyColor.r + this.currentBounce.r) * 0.5
    const g0 = (this.skyColor.g + this.currentBounce.g) * 0.5
    const b0 = (this.skyColor.b + this.currentBounce.b) * 0.5
    sh.coefficients[0].set(r0, g0, b0)
    // L1 vertical sky-vs-ground directional band (coefficient 1 = Y)
    sh.coefficients[1].set(
      (this.skyColor.r - this.currentBounce.r) * 0.35,
      (this.skyColor.g - this.currentBounce.g) * 0.35,
      (this.skyColor.b - this.currentBounce.b) * 0.35,
    )
  }

  update(dt, pos, { rain = 0, coastX = 72 } = {}) {
    if (pos.x > coastX - 10) this.targetColor.copy(BIOME_BOUNCE.coast)
    else if (pos.z < -315) this.targetColor.copy(BIOME_BOUNCE.ruins)
    else if (pos.x < -30) this.targetColor.copy(BIOME_BOUNCE.forest)
    else this.targetColor.copy(BIOME_BOUNCE.plains)

    const t = 1 - Math.exp(-dt * 2.2)
    this.currentBounce.lerp(this.targetColor, t)
    this.probe.intensity = 0.72 * (1 - rain * 0.25)
    this._updateSH()
  }

  dispose() {
    this.probe.removeFromParent()
  }
}
