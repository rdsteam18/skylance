import * as T from 'three'

const _sunOffset = new T.Vector3()
const _snapped = new T.Vector3()

/**
 * Calibrates a directional sun light's PCFSoftShadowMap with anti-acne biases
 * and tier-appropriate resolution (1024 / 2048 / 4096).
 */
export function configureSunShadows(light, tier = 1) {
  const res = [0, 1024, 2048, 2048][Math.max(0, Math.min(3, tier))]
  light.castShadow = res > 0
  light.shadow.bias = -0.0004
  light.shadow.normalBias = 0.025
  light.shadow.radius = 2
  if (res > 0 && light.shadow.mapSize.x !== res) {
    light.shadow.mapSize.setScalar(res)
    if (light.shadow.map) {
      light.shadow.map.dispose()
      light.shadow.map = null
    }
  }
  return res
}

/**
 * Texel-snaps the directional shadow frustum target to the shadow map texel grid
 * so shadows never shimmer or crawl as the player/camera moves across terrain.
 */
export function snapSunShadow(light, targetPos, sunDir, distance = 74) {
  if (!light?.castShadow || !light.shadow?.camera) return
  const cam = light.shadow.camera
  const frustumWidth = cam.right - cam.left
  const mapRes = light.shadow.mapSize.x || 2048
  const texelSize = frustumWidth / mapRes

  // Snap to coarser grid (4 texels) to prevent sub-pixel shadow crawl/flicker on movement
  const snapStep = Math.max(0.25, texelSize * 4)
  _snapped.set(
    Math.floor(targetPos.x / snapStep) * snapStep,
    Math.floor(targetPos.y / snapStep) * snapStep,
    Math.floor(targetPos.z / snapStep) * snapStep,
  )

  light.target.position.copy(_snapped)
  _sunOffset.copy(sunDir).multiplyScalar(distance)
  light.position.copy(_snapped).add(_sunOffset)
  light.target.updateMatrixWorld()
}
