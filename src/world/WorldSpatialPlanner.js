// src/world/WorldSpatialPlanner.js
// Central non-overlapping corridor & footprint reservation system.
import { rail, road, coast } from './layout.js'
import { BOSS_ARENAS } from './WorldExpansion.js'

const smooth01 = (v, a, b) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

export const WATER_ZONES = Object.freeze({
  emeraldLake: { x: -56, z: -54, rx: 22 * 1.15, rz: 15 * 1.15 },
  azureLake: { x: 48, z: -18, rx: 20 * 1.15, rz: 16 * 1.15 },
  silverRiver: { x0: 42, x1: 142, halfWidth: 11.0 },
})

export const CASTLE_ZONE = Object.freeze({
  x: -220,
  z: -220,
  hx: 63,
  hz: 68,
  escapeX: -300,
  escapeZ: -180,
  escapeR: 12,
})

export const KEEP_ZONE = Object.freeze({
  x: -320,
  z: 66,
  hx: 30,
  hz: 30,
})

export function silverRiverZ(x) {
  return -18 - 8 * smooth01(x, 48, 130) + Math.sin(x * 0.085) * 4.2
}

export class WorldSpatialPlanner {
  railPts = []
  footprints = []
  railBuffer = 9 // 18m wide total corridor
  roadBuffer = 6 // 12m wide total corridor

  constructor() {
    this.addRailCurve(rail, 220)
  }

  addRailCurve(curve, samples = 180) {
    if (!curve?.getSpacedPoints) return
    const pts = curve.getSpacedPoints(samples)
    for (let i = 0; i < pts.length; i++) {
      this.railPts.push({ x: pts[i].x, z: pts[i].z })
    }
  }

  nearRail(x, z, buffer = this.railBuffer) {
    const b2 = buffer * buffer
    for (let i = 0; i < this.railPts.length; i++) {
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

  nearLake(x, z, buffer = 4) {
    for (const lake of [WATER_ZONES.emeraldLake, WATER_ZONES.azureLake]) {
      const rx = lake.rx + buffer
      const rz = lake.rz + buffer
      const nx = (x - lake.x) / rx
      const nz = (z - lake.z) / rz
      if (nx * nx + nz * nz < 1) return true
    }
    return false
  }

  nearRiver(x, z, buffer = 4) {
    const r = WATER_ZONES.silverRiver
    if (x < r.x0 - buffer || x > r.x1 + buffer) return false
    return Math.abs(z - silverRiverZ(x)) < r.halfWidth + buffer
  }

  nearCoast(x, z, buffer = 6) {
    return x > coast(z) - buffer
  }

  nearWater(x, z, buffer = 4) {
    return this.nearLake(x, z, buffer) || this.nearRiver(x, z, buffer) || this.nearCoast(x, z, buffer)
  }

  nearCastle(x, z, buffer = 6) {
    const c = CASTLE_ZONE
    if (Math.abs(x - c.x) < c.hx + buffer && Math.abs(z - c.z) < c.hz + buffer) return true
    const ex = x - c.escapeX
    const ez = z - c.escapeZ
    const er = c.escapeR + buffer
    return ex * ex + ez * ez < er * er
  }

  nearKeep(x, z, buffer = 6) {
    return Math.abs(x - KEEP_ZONE.x) < KEEP_ZONE.hx + buffer && Math.abs(z - KEEP_ZONE.z) < KEEP_ZONE.hz + buffer
  }

  nearBossArena(x, z, buffer = 4) {
    for (const ba of BOSS_ARENAS) {
      const r = (ba.id === 'rabituza' ? 25 : ba.id === 'tombguard' ? 22 : 17) + buffer
      const dx = x - ba.x
      const dz = z - ba.z
      if (dx * dx + dz * dz < r * r) return true
    }
    return false
  }

  reserveFootprint(x, z, radius = 6) {
    this.footprints.push({ x, z, r: radius })
  }

  canPlaceBuilding(x, z, radius = 6) {
    if (this.nearRail(x, z, this.railBuffer + radius * 0.4)) return false
    if (this.nearRoad(x, z, this.roadBuffer + radius * 0.4)) return false
    if (this.nearWater(x, z, radius + 2)) return false
    if (this.nearCastle(x, z, radius + 4)) return false
    if (this.nearKeep(x, z, radius + 2)) return false
    if (this.nearBossArena(x, z, radius + 2)) return false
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
    if (this.nearWater(x, z, 2)) return false
    if (this.nearCastle(x, z, 2)) return false
    if (this.nearKeep(x, z, 2)) return false
    if (this.nearBossArena(x, z, 2)) return false
    for (const f of this.footprints) {
      const minD = f.r + 2.5
      const dx = x - f.x
      const dz = z - f.z
      if (dx * dx + dz * dz < minD * minD) return false
    }
    return true
  }
}
