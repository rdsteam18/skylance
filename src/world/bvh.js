import * as T from 'three'
import {
  computeBoundsTree,
  disposeBoundsTree,
  acceleratedRaycast,
} from 'three-mesh-bvh'

let patched = false
export function patchThreeBVH() {
  if (patched) return
  patched = true
  T.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree
  T.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree
  T.Mesh.prototype.raycast = acceleratedRaycast
}

/**
 * Spatial BVH index over terrain chunks for O(log N) raycasts:
 *  - terrain height queries
 *  - Foot IK
 *  - vehicle wheel suspension
 *  - third-person camera collision
 *
 * Uses strictly pre-allocated scratch objects (zero per-frame GC allocations).
 */
export class TerrainBVH {
  chunks = []
  chunkBounds = []
  raycaster = new T.Raycaster()
  _origin = new T.Vector3()
  _down = new T.Vector3(0, -1, 0)
  _hits = []
  _boxRay = new T.Ray()
  _boxHit = new T.Vector3()
  _nearby = []

  constructor(chunks = []) {
    patchThreeBVH()
    this.raycaster.firstHitOnly = true
    this.build(chunks)
  }

  build(chunks) {
    this.dispose()
    this.chunks = chunks
    this.chunkBounds = []
    for (let i = 0; i < chunks.length; i++) {
      const m = chunks[i]
      if (!m?.geometry) continue
      if (!m.geometry.boundsTree) {
        m.geometry.computeBoundsTree({ maxLeafTris: 16 })
      }
      m.updateMatrixWorld(true)
      const box = new T.Box3().setFromObject(m)
      this.chunkBounds.push(box)
    }
  }

  /**
   * Downward vertical BVH raycast at (x, z).
   * Falls back to analytic height function if outside terrain mesh bounds.
   */
  heightAt(x, z, fallbackY = 0) {
    this._origin.set(x, 120, z)
    this.raycaster.set(this._origin, this._down)
    this.raycaster.near = 0
    this.raycaster.far = 220

    let found = false
    let bestY = -Infinity

    for (let i = 0; i < this.chunks.length; i++) {
      const b = this.chunkBounds[i]
      if (!b || x < b.min.x || x > b.max.x || z < b.min.z || z > b.max.z) continue
      this._hits.length = 0
      this.chunks[i].raycast(this.raycaster, this._hits)
      if (this._hits.length > 0) {
        const y = this._hits[0].point.y
        if (!found || y > bestY) {
          bestY = y
          found = true
        }
      }
    }
    return found ? bestY : fallbackY
  }

  /**
   * Third-person camera collision raycast against BVH terrain chunks and AABB blocks.
   * Zero allocations per call.
   */
  castCameraRay(origin, dir, maxDist, blocks, clearance = 0.29) {
    let dist = maxDist
    this._boxRay.set(origin, dir)

    // 1. Check static obstacle AABBs
    for (let i = 0; i < blocks.length; i++) {
      if (this._boxRay.intersectBox(blocks[i], this._boxHit)) {
        const d = origin.distanceTo(this._boxHit) - clearance
        if (d < dist) dist = d > 0.39 ? d : 0.39
      }
    }

    // 2. Check BVH terrain chunks along the camera ray
    this.raycaster.set(origin, dir)
    this.raycaster.near = 0.1
    this.raycaster.far = dist
    for (let i = 0; i < this.chunks.length; i++) {
      const b = this.chunkBounds[i]
      if (!b || !this._boxRay.intersectsBox(b)) continue
      this._hits.length = 0
      this.chunks[i].raycast(this.raycaster, this._hits)
      if (this._hits.length > 0) {
        const d = this._hits[0].distance - clearance
        if (d < dist) {
          dist = d > 0.39 ? d : 0.39
          this.raycaster.far = dist
        }
      }
    }

    return dist
  }

  dispose() {
    for (let i = 0; i < this.chunks.length; i++) {
      this.chunks[i]?.geometry?.disposeBoundsTree?.()
    }
    this.chunks = []
    this.chunkBounds = []
  }
}

// Active singleton reference for fast queries in actors/rides/camera without plumbing everywhere.
export let activeBVH = null
export function setActiveBVH(bvh) {
  activeBVH = bvh
}
