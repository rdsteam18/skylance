// src/world/WorldSpatialPlanner.js
// Central non-overlapping corridor & footprint reservation system.
import { rail, road } from './layout.js'

export class WorldSpatialPlanner {
  railPts = []
  footprints = []
  railBuffer = 9 // 18m wide total corridor
  roadBuffer = 6 // 12m wide total corridor

  constructor() {
    const pts = rail.getSpacedPoints(180)
    for (let i = 0; i < pts.length; i++) {
      this.railPts.push({ x: pts[i].x, z: pts[i].z })
    }
  }

  nearRail(x, z, buffer = this.railBuffer) {
    const b2 = buffer * buffer
    for (let i = 0; i < this.railPts.length; i += 2) {
      const p = this.railPts[i]
      const dx = x - p.x
      const dz = z - p.z
      if (dx * dx + dz * dz < b2) return true
    }
    return false
  }

  nearRoad(x, z, buffer = this.roadBuffer) {
    return Math.abs(x - road(z)) < buffer
  }

  reserveFootprint(x, z, radius = 6) {
    this.footprints.push({ x, z, r: radius })
  }

  canPlaceBuilding(x, z, radius = 6) {
    if (this.nearRail(x, z, this.railBuffer + radius * 0.4)) return false
    if (this.nearRoad(x, z, this.roadBuffer + radius * 0.4)) return false
    for (const f of this.footprints) {
      const minD = f.r + radius + 2
      const dx = x - f.x
      const dz = z - f.z
      if (dx * dx + dz * dz < minD * minD) return false
    }
    return true
  }

  canPlaceFoliage(x, z) {
    if (this.nearRail(x, z, this.railBuffer)) return false
    if (this.nearRoad(x, z, this.roadBuffer)) return false
    for (const f of this.footprints) {
      const minD = f.r + 2.5
      const dx = x - f.x
      const dz = z - f.z
      if (dx * dx + dz * dz < minD * minD) return false
    }
    return true
  }
}
