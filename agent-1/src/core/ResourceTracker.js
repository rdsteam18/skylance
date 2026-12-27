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
    else if (Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype) {
      for (const child of Object.values(value)) textures(child)
    }
  }
  function material(value) {
    if (Array.isArray(value)) return value.forEach(material)
    if (!value || allocations.has(value)) return
    add(value)
    for (const field of Object.values(value)) if (field?.isTexture) add(field)
    textures(value.uniforms)
  }
  function visit(node) {
    if (!node.isBatchedMesh) add(node.geometry)
    material(node.material)
    material(node.customDepthMaterial)
    material(node.customDistanceMaterial)
    add(node.skeleton)
    add(node.shadow)
    if (node.isInstancedMesh || node.isBatchedMesh) add(node)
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
    try { resource.dispose() } catch (error) { errors.push(error) }
  }
  if (errors.length) throw new AggregateError(errors, 'GPU cleanup failed')
  return owned.size
}


export class ResourceTracker {
  #tracked = new Set()
  #expired = new Set()

  track(asset) {
    this.#tracked.add(asset)
    return asset
  }

  // The end-of-frame flush batches transient debris and particle systems.
  expire(asset) {
    this.#tracked.delete(asset)
    this.#expired.add(asset)
  }

  flush() {
    if (!this.#expired.size) return
    const expired = [...this.#expired]
    this.#expired.clear()
    disposeObject(expired, { retain: this.#tracked })
  }

  dispose() {
    const all = [...this.#tracked, ...this.#expired]
    this.#tracked.clear()
    this.#expired.clear()
    disposeObject(all, { protectScene: false })
  }
}
