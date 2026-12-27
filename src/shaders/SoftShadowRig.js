import * as T from 'three'

const _snapped = new T.Vector3()
const _offset = new T.Vector3()

/**
 * Stabilized Soft Shadow Rig (PCFSoftShadowMap + texel-snapped frustum + anti-acne biases).
 * Tier resolutions: Potato=0 (blob only), Low=1024, Medium/High=2048, Ultra=4096.
 */
export class SoftShadowRig {
  constructor(light) {
    this.light = light
    this.res = 2048
    light.shadow.bias = -0.00035
    light.shadow.normalBias = 0.022
    light.shadow.radius = 2.2
  }

  configure(tier = 1) {
    const res = [0, 1024, 2048, 4096][Math.max(0, Math.min(3, tier))]
    this.res = res
    this.light.castShadow = res > 0
    if (res > 0 && this.light.shadow.mapSize.x !== res) {
      this.light.shadow.mapSize.setScalar(res)
      if (this.light.shadow.map) {
        this.light.shadow.map.dispose()
        this.light.shadow.map = null
      }
    }
    return res
  }

  update(targetPos, sunDir, distance = 74) {
    if (!this.light.castShadow || !this.light.shadow?.camera) return
    const cam = this.light.shadow.camera
    const frustum = cam.right - cam.left
    const texelSize = frustum / (this.res || 2048)
    const step = Math.max(0.25, texelSize * 4)

    _snapped.set(
      Math.floor(targetPos.x / step) * step,
      Math.floor(targetPos.y / step) * step,
      Math.floor(targetPos.z / step) * step,
    )
    this.light.target.position.copy(_snapped)
    _offset.copy(sunDir).multiplyScalar(distance)
    this.light.position.copy(_snapped).add(_offset)
    this.light.target.updateMatrixWorld()
  }

  dispose() {
    if (this.light.shadow?.map) {
      this.light.shadow.map.dispose()
      this.light.shadow.map = null
    }
  }
}
