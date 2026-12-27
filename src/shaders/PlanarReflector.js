import * as T from 'three'

/**
 * Half-resolution real-time Planar Reflection pass for coastal water & wet plazas
 * on Ultra tier. Automatically skips on Mobile-Balanced / High or inland positions
 * and cleans up GPU render targets cleanly.
 */
export class PlanarReflector {
  constructor(waterLevel = -1.65, scale = 0.5) {
    this.waterLevel = waterLevel
    this.scale = scale
    this.mirrorCam = new T.PerspectiveCamera()
    this.textureMatrix = new T.Matrix4()
    this.renderTarget = new T.WebGLRenderTarget(
      Math.max(1, Math.floor(innerWidth * scale)),
      Math.max(1, Math.floor(innerHeight * scale)),
      { type: T.HalfFloatType },
    )
    this._dir = new T.Vector3()
    this._look = new T.Vector3()
  }

  get texture() {
    return this.renderTarget.texture
  }

  resize(width, height) {
    const rw = Math.max(1, Math.floor(width * this.scale))
    const rh = Math.max(1, Math.floor(height * this.scale))
    if (this.renderTarget.width !== rw || this.renderTarget.height !== rh) {
      this.renderTarget.setSize(rw, rh)
    }
  }

  render(renderer, scene, mainCam, waterMesh, tier = 1) {
    if (tier < 3 || renderer?.isWebGPURenderer) return false
    const nearCoast = mainCam.position.x > 42 || Math.abs(mainCam.position.z + 280) < 70
    if (!nearCoast) return false

    this.mirrorCam.copy(mainCam)
    this.mirrorCam.position.y = 2 * this.waterLevel - mainCam.position.y
    this.mirrorCam.up.set(0, -1, 0)
    mainCam.getWorldDirection(this._dir)
    this._dir.y *= -1
    this._look.copy(this.mirrorCam.position).add(this._dir)
    this.mirrorCam.lookAt(this._look)
    this.mirrorCam.updateMatrixWorld()
    this.mirrorCam.updateProjectionMatrix()

    const prevVis = waterMesh.visible
    waterMesh.visible = false
    const prevTarget = renderer.getRenderTarget()
    renderer.setRenderTarget(this.renderTarget)
    renderer.render(scene, this.mirrorCam)
    renderer.setRenderTarget(prevTarget)
    waterMesh.visible = prevVis

    this.textureMatrix.multiplyMatrices(
      this.mirrorCam.projectionMatrix,
      this.mirrorCam.matrixWorldInverse,
    )
    return true
  }

  dispose() {
    this.renderTarget.dispose()
  }
}
