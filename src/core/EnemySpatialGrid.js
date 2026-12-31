/**
 * Zero-GC Spatial Hash Grid for enemies, monsters, and combat NPCs.
 * Rebuilt once per frame; each actor queries ONLY the cells intersecting
 * its search radius instead of scanning every actor in the world (O(1) local lookup).
 */
export class EnemySpatialGrid {
  constructor({ cellSize = 12, bucketCount = 512, maxEntries = 512 } = {}) {
    this.cellSize = cellSize
    this.invCell = 1 / cellSize
    this.bucketCount = bucketCount
    this.bucketMask = bucketCount - 1
    this.maxEntries = maxEntries

    // Linked-list head per hash bucket (-1 = empty)
    this._heads = new Int32Array(bucketCount)
    this._heads.fill(-1)
    this._next = new Int32Array(maxEntries)
    this._next.fill(-1)
    this._xs = new Float32Array(maxEntries)
    this._zs = new Float32Array(maxEntries)
    this._cxs = new Int32Array(maxEntries)
    this._czs = new Int32Array(maxEntries)
    this._items = new Array(maxEntries)
    this.count = 0

    this._stats = {
      entries: 0,
      cellSize,
      lastQueryChecked: 0,
      lastQueryHits: 0,
      totalQueries: 0,
    }
  }

  _hash(cx, cz) {
    // Fast spatial mix avoiding clustering on negative world coordinates
    return (((cx * 73856093) ^ (cz * 19349663)) & 0x7fffffff) & this.bucketMask
  }

  clear() {
    this._heads.fill(-1)
    this.count = 0
    this._stats.entries = 0
    this._stats.totalQueries = 0
    this._stats.lastQueryChecked = 0
    this._stats.lastQueryHits = 0
  }

  insert(item, x, z) {
    if (!item || this.count >= this.maxEntries) return false
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false
    const idx = this.count++
    const cx = Math.floor(x * this.invCell)
    const cz = Math.floor(z * this.invCell)
    const h = this._hash(cx, cz)
    this._items[idx] = item
    this._xs[idx] = x
    this._zs[idx] = z
    this._cxs[idx] = cx
    this._czs[idx] = cz
    this._next[idx] = this._heads[h]
    this._heads[h] = idx
    return true
  }

  /**
   * Rebuilds the grid from all live enemy/monster/soldier lists in `game`.
   */
  rebuildFromGame(game) {
    this.clear()
    if (!game) return 0

    const enemies = game.enemies
    if (enemies) {
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i]
        if (!e || e.alive === false || e.hp <= 0) continue
        const p = e.root?.position || e.pos
        if (p) this.insert(e, p.x, p.z)
      }
    }

    const night = game.nightMonsters?.monsters
    if (night) {
      for (let i = 0; i < night.length; i++) {
        const m = night[i]
        if (!m || !m.alive || !m.root?.position) continue
        this.insert(m, m.root.position.x, m.root.position.z)
      }
    }

    const dogs = game.demodogs?.monsters
    if (dogs) {
      for (let i = 0; i < dogs.length; i++) {
        const m = dogs[i]
        if (!m || !m.alive || !m.root?.position) continue
        this.insert(m, m.root.position.x, m.root.position.z)
      }
    }

    const soldiers = game.armyPatrol?.soldiers
    if (soldiers) {
      for (let i = 0; i < soldiers.length; i++) {
        const s = soldiers[i]
        if (!s || !s.alive || !s.root?.position) continue
        this.insert(s, s.root.position.x, s.root.position.z)
      }
    }

    this._stats.entries = this.count
    return this.count
  }

  /**
   * Appends nearby items within `radius` of `(x, z)` into caller-supplied `out` array.
   * Only walks cells covering `[x - r, x + r] x [z - r, z + r]`.
   */
  queryNeighbors(x, z, radius, out, exclude = null) {
    out.length = 0
    if (this.count === 0 || !Number.isFinite(x) || !Number.isFinite(z)) return out
    const r = Math.max(0, radius)
    const rSq = r * r
    const minCx = Math.floor((x - r) * this.invCell)
    const maxCx = Math.floor((x + r) * this.invCell)
    const minCz = Math.floor((z - r) * this.invCell)
    const maxCz = Math.floor((z + r) * this.invCell)

    let checked = 0
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        let idx = this._heads[this._hash(cx, cz)]
        while (idx !== -1) {
          checked++
          if (this._cxs[idx] === cx && this._czs[idx] === cz) {
            const item = this._items[idx]
            if (item !== exclude) {
              const dx = this._xs[idx] - x
              const dz = this._zs[idx] - z
              if (dx * dx + dz * dz <= rSq) {
                out.push(item)
              }
            }
          }
          idx = this._next[idx]
        }
      }
    }

    this._stats.totalQueries++
    this._stats.lastQueryChecked = checked
    this._stats.lastQueryHits = out.length
    return out
  }

  /**
   * Zero-GC helper returning a soft separation vector (fx, fz) away from
   * neighboring actors in adjacent spatial grid cells.
   */
  computeSeparation(self, x, z, radius, outVec) {
    outVec.x = 0
    outVec.z = 0
    if (this.count === 0) return outVec
    const r = Math.max(0.5, radius)
    const rSq = r * r
    const minCx = Math.floor((x - r) * this.invCell)
    const maxCx = Math.floor((x + r) * this.invCell)
    const minCz = Math.floor((z - r) * this.invCell)
    const maxCz = Math.floor((z + r) * this.invCell)

    let fx = 0
    let fz = 0
    let checked = 0
    let hits = 0
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        let idx = this._heads[this._hash(cx, cz)]
        while (idx !== -1) {
          checked++
          if (this._cxs[idx] === cx && this._czs[idx] === cz) {
            const item = this._items[idx]
            if (item !== self) {
              const dx = x - this._xs[idx]
              const dz = z - this._zs[idx]
              const dSq = dx * dx + dz * dz
              if (dSq > 1e-4 && dSq < rSq) {
                const d = Math.sqrt(dSq)
                const push = (r - d) / r
                fx += (dx / d) * push
                fz += (dz / d) * push
                hits++
              }
            }
          }
          idx = this._next[idx]
        }
      }
    }
    this._stats.totalQueries++
    this._stats.lastQueryChecked = checked
    this._stats.lastQueryHits = hits
    outVec.x = fx
    outVec.z = fz
    return outVec
  }

  getStats() {
    return { ...this._stats }
  }
}
