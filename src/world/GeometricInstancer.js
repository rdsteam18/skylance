import * as T from 'three'

/**
 * Unified Geometric Instancing helper for repetitive hard-surface structures
 * (railway sleepers, steel rail bolts, bridge rivets, fence posts, lanterns, rubble).
 * Computes accurate bounding spheres for frustum culling and exposes clean disposal.
 */
export class GeometricInstancer {
  meshes = []

  addInstances(parent, geometry, material, transforms, colors = null, { castShadow = false, receiveShadow = true } = {}) {
    if (!transforms.length) return null
    const mesh = new T.InstancedMesh(geometry, material, transforms.length)
    const tmp = new T.Color()
    for (let i = 0; i < transforms.length; i++) {
      mesh.setMatrixAt(i, transforms[i])
      if (colors && colors[i] !== undefined) {
        tmp.set(colors[i])
        mesh.setColorAt(i, tmp)
      }
    }
    mesh.castShadow = castShadow
    mesh.receiveShadow = receiveShadow
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
    parent.add(mesh)
    this.meshes.push(mesh)
    return mesh
  }

  dispose() {
    for (const m of this.meshes) {
      m.removeFromParent()
      m.geometry?.dispose?.()
      m.material?.dispose?.()
    }
    this.meshes.length = 0
  }
}
