const GRID_SIZE = 21 // 21x21 cells centered on the player (odd so player sits in middle cell)
const CELL_SIZE = 6.0 // 6m per cell -> 126m x 126m shared flow field
const INF = 1e9
const REBUILD_MOVE_SQ = 4.5 * 4.5
const REBUILD_INTERVAL = 0.65

/**
 * One Shared Flow Field Pathfinding System centered on the player.
 * Instead of running A* separately per enemy, a single BFS/integration pass
 * computes the optimal direction vector to the player for the entire 126m x 126m
 * neighborhood, avoiding walls, houses, deep water, and the castle moat.
 * Zero per-frame GC allocations.
 */
export class FlowFieldSystem {
  constructor({ gridSize = GRID_SIZE, cellSize = CELL_SIZE } = {}) {
    this.gridSize = gridSize
    this.cellSize = cellSize
    this.invCell = 1 / cellSize
    this.half = Math.floor(gridSize / 2)
    const count = gridSize * gridSize

    this.blocked = new Uint8Array(count)
    this.dist = new Float32Array(count)
    this.dirX = new Float32Array(count)
    this.dirZ = new Float32Array(count)
    this._queue = new Int32Array(count)

    this.originX = 0
    this.originZ = 0
    this._lastPlayerX = 1e9
    this._lastPlayerZ = 1e9
    this._timer = 0
    this._stats = {
      gridSize,
      cellSize,
      rebuilds: 0,
      blockedCells: 0,
      lastMs: 0,
    }
  }

  _inBounds(ix, iz) {
    return ix >= 0 && iz >= 0 && ix < this.gridSize && iz < this.gridSize
  }

  _markRect(minX, minZ, maxX, maxZ) {
    const N = this.gridSize
    const x0 = Math.max(0, Math.floor((minX - this.originX) * this.invCell))
    const z0 = Math.max(0, Math.floor((minZ - this.originZ) * this.invCell))
    const x1 = Math.min(N - 1, Math.floor((maxX - this.originX) * this.invCell))
    const z1 = Math.min(N - 1, Math.floor((maxZ - this.originZ) * this.invCell))
    for (let iz = z0; iz <= z1; iz++) {
      const row = iz * N
      for (let ix = x0; ix <= x1; ix++) {
        this.blocked[row + ix] = 1
      }
    }
  }

  _rebuild(playerX, playerZ, isWalkable = null, game = null) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const N = this.gridSize
    const half = this.half
    const cs = this.cellSize
    const count = N * N

    const centerCellX = Math.floor(playerX * this.invCell)
    const centerCellZ = Math.floor(playerZ * this.invCell)
    this.originX = (centerCellX - half) * cs
    this.originZ = (centerCellZ - half) * cs
    this._lastPlayerX = playerX
    this._lastPlayerZ = playerZ

    this.blocked.fill(0)
    this.dist.fill(INF)
    this.dirX.fill(0)
    this.dirZ.fill(0)

    // 1. Mark houses & large solid static blocks impassable
    if (game?.houses) {
      for (let i = 0; i < game.houses.length; i++) {
        const h = game.houses[i]
        const p = h?.worldPos || h?.root?.position
        const fp = h?.footprint
        if (!p || !fp) continue
        const pad = Math.max(fp[0], fp[1]) * 0.45
        this._markRect(p.x - pad, p.z - pad, p.x + pad, p.z + pad)
      }
    }
    if (game?.blocks) {
      for (let i = 0; i < game.blocks.length; i++) {
        const b = game.blocks[i]
        if (!b || b.treeRadius) continue
        const dx = b.max.x - b.min.x
        const dz = b.max.z - b.min.z
        const dy = b.max.y - b.min.y
        if (dx >= 2.2 && dz >= 2.2 && dy >= 2.0) {
          this._markRect(b.min.x, b.min.z, b.max.x, b.max.z)
        }
      }
    }

    // 2. Mark deep water / moat cells impassable if callback provided
    let blockedCount = 0
    if (isWalkable) {
      for (let iz = 0; iz < N; iz++) {
        const wz = this.originZ + (iz + 0.5) * cs
        const row = iz * N
        for (let ix = 0; ix < N; ix++) {
          const i = row + ix
          if (this.blocked[i]) {
            blockedCount++
            continue
          }
          const wx = this.originX + (ix + 0.5) * cs
          if (!isWalkable(wx, wz)) {
            this.blocked[i] = 1
            blockedCount++
          }
        }
      }
    } else {
      for (let i = 0; i < count; i++) if (this.blocked[i]) blockedCount++
    }

    // Player cell is always reachable seed (even if hugging a wall/shoreline)
    const goalIx = half
    const goalIz = half
    const goalIdx = goalIz * N + goalIx
    this.blocked[goalIdx] = 0
    this.dist[goalIdx] = 0

    // 3. Single BFS wave outward from player (4-neighbor + diagonal corner safety)
    const q = this._queue
    let qHead = 0
    let qTail = 0
    q[qTail++] = goalIdx

    while (qHead < qTail) {
      const cur = q[qHead++]
      const ix = cur % N
      const iz = (cur - ix) / N
      const cd = this.dist[cur]

      // 4 cardinal neighbors
      if (ix > 0) {
        const n = cur - 1
        if (!this.blocked[n] && this.dist[n] > cd + 1) {
          this.dist[n] = cd + 1
          q[qTail++] = n
        }
      }
      if (ix < N - 1) {
        const n = cur + 1
        if (!this.blocked[n] && this.dist[n] > cd + 1) {
          this.dist[n] = cd + 1
          q[qTail++] = n
        }
      }
      if (iz > 0) {
        const n = cur - N
        if (!this.blocked[n] && this.dist[n] > cd + 1) {
          this.dist[n] = cd + 1
          q[qTail++] = n
        }
      }
      if (iz < N - 1) {
        const n = cur + N
        if (!this.blocked[n] && this.dist[n] > cd + 1) {
          this.dist[n] = cd + 1
          q[qTail++] = n
        }
      }
    }

    // 4. Compute smooth normalized gradient vector per cell pointing downhill toward player
    for (let iz = 0; iz < N; iz++) {
      const row = iz * N
      for (let ix = 0; ix < N; ix++) {
        const i = row + ix
        const cDist = this.dist[i]
        if (cDist >= INF || cDist === 0) continue

        let bestD = cDist
        let bx = 0
        let bz = 0
        for (let oz = -1; oz <= 1; oz++) {
          const nz = iz + oz
          if (nz < 0 || nz >= N) continue
          for (let ox = -1; ox <= 1; ox++) {
            if (ox === 0 && oz === 0) continue
            const nx = ix + ox
            if (nx < 0 || nx >= N) continue
            // Don't cut diagonally through blocked corners
            if (ox !== 0 && oz !== 0 && (this.blocked[iz * N + nx] || this.blocked[nz * N + ix])) {
              continue
            }
            const nd = this.dist[nz * N + nx]
            if (nd < bestD) {
              bestD = nd
              bx = ox
              bz = oz
            }
          }
        }
        const len = Math.hypot(bx, bz)
        if (len > 1e-4) {
          this.dirX[i] = bx / len
          this.dirZ[i] = bz / len
        }
      }
    }

    const ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0
    this._stats.rebuilds++
    this._stats.blockedCells = blockedCount
    this._stats.lastMs = Number(ms.toFixed(2))
  }

  _hasActiveEnemies(game) {
    if (!game) return false
    const night = game.nightMonsters?.monsters
    if (night) {
      for (let i = 0; i < night.length; i++) {
        const m = night[i]
        if (m && m.alive !== false && (m.hp === undefined || m.hp > 0)) return true
      }
    }
    const dogs = game.demodogs?.monsters
    if (dogs) {
      for (let i = 0; i < dogs.length; i++) {
        const m = dogs[i]
        if (m && m.alive !== false && (m.hp === undefined || m.hp > 0)) return true
      }
    }
    const enemies = game.enemies
    if (enemies) {
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i]
        if (e && e.alive !== false && (e.hp === undefined || e.hp > 0)) return true
      }
    }
    return false
  }

  /**
   * Rebuilds only when active enemies exist AND the player moved > 4.5m or interval elapsed.
   */
  update(dt, playerPos, game = null, isWalkable = null) {
    if (!playerPos || !Number.isFinite(playerPos.x) || !Number.isFinite(playerPos.z)) return
    if (game && !this._hasActiveEnemies(game)) return
    this._timer -= Math.max(0, dt || 0)
    const dx = playerPos.x - this._lastPlayerX
    const dz = playerPos.z - this._lastPlayerZ
    if (this._timer <= 0 || dx * dx + dz * dz >= REBUILD_MOVE_SQ) {
      this._timer = REBUILD_INTERVAL
      this._rebuild(playerPos.x, playerPos.z, isWalkable, game)
    }
  }

  forceRebuild(playerPos, game = null, isWalkable = null) {
    if (!playerPos) return
    this._timer = REBUILD_INTERVAL
    this._rebuild(playerPos.x, playerPos.z, isWalkable, game)
  }

  /**
   * Samples the shared flow field at `(x, z)` in O(1).
   * Writes unit direction into `out` (`{ x, z }`) and returns true if a valid
   * flow direction was found (false -> caller falls back to direct vector).
   */
  sample(x, z, out) {
    const ix = Math.floor((x - this.originX) * this.invCell)
    const iz = Math.floor((z - this.originZ) * this.invCell)
    if (!this._inBounds(ix, iz)) return false
    const i = iz * this.gridSize + ix
    const vx = this.dirX[i]
    const vz = this.dirZ[i]
    if (vx === 0 && vz === 0) return false
    out.x = vx
    out.z = vz
    return true
  }

  getStats() {
    return { ...this._stats }
  }
}
