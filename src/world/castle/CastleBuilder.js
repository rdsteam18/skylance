// src/world/castle/CastleBuilder.js
// Stage 1: Castle Shell, Outer Walls, 4 Watchtowers (spiral stairs), Gatehouse,
// 9 Connected Rooms (with doorway openings), Dungeon Basement, and Spatial Grid.
import * as T from 'three'
import {
  CASTLE_ORIGIN,
  OUTER_WALL,
  TOWERS,
  GATEHOUSE,
  ROOMS,
  DUNGEON,
  FOUNTAIN,
  TRAINING_YARD,
  CastleSpatialGrid,
} from './CastleLayout.js'
import { floorAt } from '../terrain.js'

const MAT_STONE = 0x6f7378
const MAT_DARK_STONE = 0x4b4f54
const MAT_FLOOR = 0x525256
const MAT_PATH = 0xcbbca0
const MAT_GRASS = 0x4e6c3f
const MAT_WOOD = 0x7a5436
const MAT_CARPET = 0x8b1e29
const MAT_WATER = 0x26485c

export class CastleBuilder {
  grid = new CastleSpatialGrid()
  _geometries = []
  _materials = []

  constructor(scene, origin = CASTLE_ORIGIN) {
    this.origin = origin
    this.baseY = floorAt(origin.x, origin.z)
    this.group = new T.Group()
    this.group.name = 'CastleRoot'
    this.group.position.set(origin.x, this.baseY, origin.z)
    scene.add(this.group)

    this._mat = (color, roughness = 0.88, metalness = 0.05) => {
      const m = new T.MeshStandardMaterial({ color, roughness, metalness })
      this._materials.push(m)
      return m
    }

    this.stoneMat = this._mat(MAT_STONE)
    this.darkMat = this._mat(MAT_DARK_STONE)
    this.floorMat = this._mat(MAT_FLOOR, 0.82)
    this.pathMat = this._mat(MAT_PATH, 0.9)
    this.grassMat = this._mat(MAT_GRASS, 0.95)
    this.woodMat = this._mat(MAT_WOOD, 0.8)
    this.carpetMat = this._mat(MAT_CARPET, 0.92)
    this.waterMat = this._mat(MAT_WATER, 0.15, 0.25)

    this._buildGroundAndMoat()
    this._buildOuterWallsAndBattlements()
    this._buildTowersWithSpiralStairs()
    this._buildGatehouseAndBridge()
    this._buildRooms()
    this._buildDungeonBasement()
    this._buildConnectingRoad()
  }

  _box(x, y, z, sx, sy, sz, mat, solid = true) {
    const g = new T.BoxGeometry(sx, sy, sz)
    this._geometries.push(g)
    const m = new T.Mesh(g, mat)
    m.position.set(x, y + sy * 0.5, z)
    m.castShadow = sy > 0.5
    m.receiveShadow = true
    this.group.add(m)
    if (solid) {
      this.grid.add([
        x - sx * 0.5,
        y,
        z - sz * 0.5,
        x + sx * 0.5,
        y + sy,
        z + sz * 0.5,
      ])
    }
    return m
  }

  _buildGroundAndMoat() {
    // Inner courtyard grass slab
    this._box(0, -0.3, 0, OUTER_WALL.x1 * 2, 0.35, OUTER_WALL.z1 * 2, this.grassMat, false)
    // Moat water bed surrounding the outer walls
    for (const [x, z, sx, sz] of [
      [0, -62.5, 126, 11],
      [0, 62.5, 126, 11],
      [-57.5, 0, 11, 136],
      [57.5, 0, 11, 136],
    ]) {
      this._box(x, -1.2, z, sx, 0.25, sz, this.waterMat, false)
    }
    // Garden main stone avenue & fountain base
    this._box(0, 0.04, 31, 8, 0.12, 46, this.pathMat, false)
    const fg = new T.CylinderGeometry(FOUNTAIN.r, FOUNTAIN.r + 0.4, 0.9, 20)
    this._geometries.push(fg)
    const fm = new T.Mesh(fg, this.stoneMat)
    fm.position.set(FOUNTAIN.x, 0.45, FOUNTAIN.z)
    fm.receiveShadow = true
    this.group.add(fm)
    // Training yard sand pad
    const ty = TRAINING_YARD
    this._box((ty.x0 + ty.x1) * 0.5, 0.04, (ty.z0 + ty.z1) * 0.5, ty.x1 - ty.x0, 0.12, ty.z1 - ty.z0, this.pathMat, false)
  }

  _buildOuterWallsAndBattlements() {
    const { x0, x1, z0, z1, height: H, thick: T_ } = OUTER_WALL
    // North, West, East solid curtain walls
    this._box(0, 0, z0, x1 - x0, H, T_, this.stoneMat)
    this._box(x0, 0, 0, T_, H, z1 - z0, this.stoneMat)
    this._box(x1, 0, 0, T_, H, z1 - z0, this.stoneMat)
    // South wall split around Gatehouse arch (x: -3.5..3.5)
    const halfSpan = x1 - GATEHOUSE.width * 0.5
    this._box(-(GATEHOUSE.width * 0.5 + halfSpan * 0.5), 0, z1, halfSpan, H, T_, this.stoneMat)
    this._box(GATEHOUSE.width * 0.5 + halfSpan * 0.5, 0, z1, halfSpan, H, T_, this.stoneMat)
    // Crenellations / battlements along top
    for (let x = x0 + 2; x <= x1 - 2; x += 6) {
      this._box(x, H, z0, 2.2, 1.3, T_, this.darkMat, false)
      if (Math.abs(x) > 6) this._box(x, H, z1, 2.2, 1.3, T_, this.darkMat, false)
    }
    for (let z = z0 + 2; z <= z1 - 2; z += 6) {
      this._box(x0, H, z, T_, 1.3, 2.2, this.darkMat, false)
      this._box(x1, H, z, T_, 1.3, 2.2, this.darkMat, false)
    }
  }

  _buildTowersWithSpiralStairs() {
    for (const tw of TOWERS) {
      const geo = new T.CylinderGeometry(tw.r, tw.r + 0.4, tw.h, 16)
      this._geometries.push(geo)
      const tower = new T.Mesh(geo, this.darkMat)
      tower.position.set(tw.x, tw.h * 0.5, tw.z)
      tower.castShadow = tower.receiveShadow = true
      this.group.add(tower)
      // Walkable top parapet ring
      const topG = new T.CylinderGeometry(tw.r + 0.8, tw.r + 0.6, 1.2, 16)
      this._geometries.push(topG)
      const topM = new T.Mesh(topG, this.stoneMat)
      topM.position.set(tw.x, tw.h + 0.4, tw.z)
      this.group.add(topM)
      // Exterior wooden spiral stair steps climbing to rampart top (y: 0 -> 8)
      const steps = 16
      for (let i = 0; i < steps; i++) {
        const ang = (i / steps) * Math.PI * 2
        const sx = tw.x + Math.cos(ang) * (tw.r + 1.2)
        const sz = tw.z + Math.sin(ang) * (tw.r + 1.2)
        this._box(sx, (i / steps) * 8.0, sz, 1.8, 0.35, 1.1, this.woodMat)
      }
    }
  }

  _buildGatehouseAndBridge() {
    // Gatehouse twin flanking pillars + top bridge arch
    this._box(-5.2, 0, 58, 3.2, 10.5, 5.2, this.darkMat)
    this._box(5.2, 0, 58, 3.2, 10.5, 5.2, this.darkMat)
    this._box(0, 6.2, 58, 13.6, 4.2, 5.2, this.darkMat)
    // Wooden & iron drawbridge spanning the south moat (z: 57 -> 69)
    this._box(0, 0.08, 63, GATEHOUSE.width, 0.42, 12.6, this.woodMat)
  }

  _buildRooms() {
    for (const r of ROOMS) {
      const cx = (r.x0 + r.x1) * 0.5
      const cz = (r.z0 + r.z1) * 0.5
      const w = r.x1 - r.x0
      const d = r.z1 - r.z0
      // Interior floor slab
      this._box(cx, 0, cz, w, r.floorY, d, this.floorMat)
      // Outer shell wall pillars (leaving wide south doorway clear to enter!)
      const wt = 0.65
      this._box(cx, r.floorY, r.z0, w, r.h, wt, this.stoneMat)
      this._box(r.x0, r.floorY, cz, wt, r.h, d, this.stoneMat)
      this._box(r.x1, r.floorY, cz, wt, r.h, d, this.stoneMat)
      const doorW = r.id === 'throne' ? 4.4 : 2.8
      const sideW = (w - doorW) * 0.5
      this._box(r.x0 + sideW * 0.5, r.floorY, r.z1, sideW, r.h, wt, this.stoneMat)
      this._box(r.x1 - sideW * 0.5, r.floorY, r.z1, sideW, r.h, wt, this.stoneMat)
      // Red velvet carpet runner inside Grand Throne Hall
      if (r.id === 'throne') {
        this._box(0, r.floorY + 0.02, -14, 4.6, 0.06, 44, this.carpetMat, false)
        // Raised throne dais
        this._box(0, r.floorY, -34, 8, 1.1, 5.5, this.darkMat)
        // 6 marble pillars lining the hall
        for (const px of [-7.5, 7.5]) {
          for (const pz of [-24, -12, 0]) {
            const pg = new T.CylinderGeometry(0.65, 0.72, r.h, 12)
            this._geometries.push(pg)
            const pm = new T.Mesh(pg, this.stoneMat)
            pm.position.set(px, r.floorY + r.h * 0.5, pz)
            pm.castShadow = true
            this.group.add(pm)
          }
        }
      }
    }
  }

  _buildDungeonBasement() {
    const d = DUNGEON
    this._box((d.x0 + d.x1) * 0.5, d.floorY, (d.z0 + d.z1) * 0.5, d.x1 - d.x0, 0.4, d.z1 - d.z0, this.darkMat)
    // Escape tunnel exit marker west of moat
    this._box(d.exitX, 0, d.exitZ, 4.5, 3.2, 4.5, this.darkMat)
  }

  _buildConnectingRoad() {
    // Straight stone road connecting south castle drawbridge (z=-152) to north gate of 31-house village (z=-120)
    this._box(0, 0.02, 84, 7.5, 0.14, 32, this.pathMat, false)
  }

  collide(worldPos) {
    const lx = worldPos.x - this.origin.x
    const ly = worldPos.y - this.baseY
    const lz = worldPos.z - this.origin.z
    if (Math.abs(lx) > 72 || Math.abs(lz) > 78) return
    const list = this.grid.query(lx, lz)
    const R = 0.45
    for (let i = 0; i < list.length; i++) {
      const b = list[i]
      if (b[4] <= ly + 0.55 || b[1] >= ly + 1.8) continue
      const cx = Math.max(b[0], Math.min(b[3], lx))
      const cz = Math.max(b[2], Math.min(b[5], lz))
      const dx = lx - cx
      const dz = lz - cz
      const d2 = dx * dx + dz * dz
      if (d2 >= R * R) continue
      if (d2 > 1e-8) {
        const dist = Math.sqrt(d2)
        worldPos.x += (dx / dist) * (R - dist)
        worldPos.z += (dz / dist) * (R - dist)
      }
    }
  }

  dispose() {
    this._geometries.forEach((g) => g.dispose())
    this._materials.forEach((m) => m.dispose())
    this.group.removeFromParent()
  }
}
