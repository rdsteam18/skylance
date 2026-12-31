/**
 * Generic pre-allocated Object Pool for enemies.
 * Creates enemy rigs/state once behind the loading screen (`prewarm`),
 * reuses them cleanly on spawn (`acquire`), and parks them invisible on death (`release`)
 * so runtime combat never allocates or disposes geometries/materials.
 */
export class EnemyPool {
  constructor(factories = {}) {
    this.factories = factories
    this._buckets = new Map() // kind -> Array<entity>
    this._stats = {
      created: 0,
      available: 0,
      inUse: 0,
      reused: 0,
      peakInUse: 0,
    }
  }

  registerFactory(kind, factory) {
    this.factories[kind] = factory
    if (!this._buckets.has(kind)) this._buckets.set(kind, [])
  }

  prewarm(counts = {}) {
    for (const [kind, target] of Object.entries(counts)) {
      const factory = this.factories[kind]
      if (!factory) continue
      let list = this._buckets.get(kind)
      if (!list) {
        list = []
        this._buckets.set(kind, list)
      }
      while (list.length < target) {
        const entry = factory(kind)
        if (!entry) break
        if (entry.root) entry.root.visible = false
        entry._pooled = true
        entry._poolKind = kind
        entry.alive = false
        list.push(entry)
        this._stats.created++
        this._stats.available++
      }
    }
    return this._stats.created
  }

  acquire(kind, onReset = null) {
    let list = this._buckets.get(kind)
    let entry = null
    if (list && list.length > 0) {
      entry = list.pop()
      this._stats.available--
      this._stats.reused++
    } else if (this.factories[kind]) {
      entry = this.factories[kind](kind)
      if (entry) {
        entry._pooled = true
        entry._poolKind = kind
        this._stats.created++
      }
    }
    if (!entry) return null
    entry.alive = true
    if (entry.root) {
      entry.root.visible = true
      entry.root.scale.set(1, 1, 1)
    }
    if (onReset) onReset(entry)
    this._stats.inUse++
    if (this._stats.inUse > this._stats.peakInUse) {
      this._stats.peakInUse = this._stats.inUse
    }
    return entry
  }

  release(entry, onPark = null) {
    if (!entry) return false
    const kind = entry._poolKind || entry.kind
    entry.alive = false
    if (entry.root) {
      entry.root.visible = false
      entry.root.position.set(0, -999, 0)
    }
    if (onPark) onPark(entry)
    let list = this._buckets.get(kind)
    if (!list) {
      list = []
      this._buckets.set(kind, list)
    }
    list.push(entry)
    this._stats.inUse = Math.max(0, this._stats.inUse - 1)
    this._stats.available++
    return true
  }

  getAllPooledObjects() {
    const out = []
    for (const list of this._buckets.values()) {
      for (let i = 0; i < list.length; i++) {
        if (list[i]?.root) out.push(list[i].root)
      }
    }
    return out
  }

  getStats() {
    return { ...this._stats }
  }

  dispose(disposeFn = null) {
    for (const list of this._buckets.values()) {
      for (let i = 0; i < list.length; i++) {
        const entry = list[i]
        if (disposeFn) disposeFn(entry)
        else entry?.root?.removeFromParent?.()
      }
      list.length = 0
    }
    this._buckets.clear()
    this._stats.available = 0
    this._stats.inUse = 0
  }
}
