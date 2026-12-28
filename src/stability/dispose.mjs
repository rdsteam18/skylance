// Gather GPU allocations by identity so a shared uniform, repeated material
// slot or instanced mesh is released only once per batch.
function collect(objects) {
  const allocations = new Set()
  const visited = new Set()
  function add(asset) {
    if (asset && typeof asset.dispose === 'function') allocations.add(asset)
  }
  function textures(value) {
    if (!value || typeof value !== 'object' || visited.has(value)) return
    visited.add(value)
    if (value.isTexture) add(value)
    else {
      const proto = Object.getPrototypeOf(value)
      if (Array.isArray(value) || proto === Object.prototype || proto === null) {
        for (const child of Object.values(value)) textures(child)
      }
    }
  }
  function material(value) {
    if (Array.isArray(value)) return value.forEach(material)
    if (!value || typeof value !== 'object' || allocations.has(value)) return
    add(value)
    for (const field of Object.values(value)) if (field?.isTexture) add(field)
    textures(value.uniforms)
  }
  function visit(node) {
    if (!node) return
    add(node.geometry)
    material(node.material)
    material(node.customDepthMaterial)
    material(node.customDistanceMaterial)
    add(node.skeleton)
    add(node.shadow)
    if (node.isInstancedMesh) {
      add(node)
    } else if (node.isBatchedMesh) {
      const alreadyDisposed =
        '_matricesTexture' in node &&
        node._matricesTexture === null &&
        node._indirectTexture === null &&
        node._colorsTexture === null
      if (!alreadyDisposed) add(node)
    }
    if (node.isScene) {
      textures(node.background)
      textures(node.environment)
      material(node.overrideMaterial)
    }
  }
  for (const item of objects) {
    if (item?.traverse) item.traverse(visit)
    else if (item?.isMaterial) material(item)
    else add(item)
  }
  return allocations
}

function disposeBatchedMesh(mesh, ownsGeometry) {
  // Real Three.js r180 BatchedMesh.dispose() unconditionally disposes geometry and
  // assumes _matricesTexture/_indirectTexture are non-null, throwing on re-dispose.
  if (!('_matricesTexture' in mesh)) {
    mesh.dispose()
    return
  }
  if (ownsGeometry && mesh.geometry) mesh.geometry.dispose()
  if (mesh._matricesTexture) {
    mesh._matricesTexture.dispose()
    mesh._matricesTexture = null
  }
  if (mesh._indirectTexture) {
    mesh._indirectTexture.dispose()
    mesh._indirectTexture = null
  }
  if (mesh._colorsTexture) {
    mesh._colorsTexture.dispose()
    mesh._colorsTexture = null
  }
}

// Supply a batch of expired objects for one scene scan per frame. A cache
// of pooled resources can be protected by passing it as 'retain'.
export function disposeObject(object, { retain = [], protectScene = true } = {}) {
  const roots = new Set(Array.isArray(object) ? object : [object])
  const protectedObjects = new Set(retain)
  for (const root of roots) {
    if (protectScene && root?.parent) {
      let ancestor = root.parent
      while (ancestor.parent) ancestor = ancestor.parent
      if (!roots.has(ancestor)) protectedObjects.add(ancestor)
    }
    root?.removeFromParent?.()
  }
  const owned = collect(roots)
  for (const shared of collect(protectedObjects)) owned.delete(shared)
  const errors = []
  for (const resource of owned) {
    try {
      if (resource.isBatchedMesh) disposeBatchedMesh(resource, owned.has(resource.geometry))
      else resource.dispose()
    } catch (error) {
      errors.push(error)
    }
  }
  if (errors.length) throw new AggregateError(errors, 'GPU cleanup failed')
  return owned.size
}
