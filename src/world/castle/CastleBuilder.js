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
  DOORS,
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
const MAT_GOLD = 0xd4a442
const MAT_IRON = 0x2d3238

export class CastleBuilder {
  grid = new CastleSpatialGrid()
  floors = []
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
    this.goldMat = this._mat(MAT_GOLD, 0.35, 0.8)
    this.ironMat = this._mat(MAT_IRON, 0.45, 0.7)
    this.torchMat = new T.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xff9d2e, emissiveIntensity: 2.2 })
    this._materials.push(this.torchMat)

    this._buildGroundAndMoat()
    this._buildOuterWallsAndBattlements()
    this._buildTowersWithSpiralStairs()
    this._buildGatehouseAndBridge()
    this._buildRooms()
    this._buildDoorFrames()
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

  _addFloor(x, z, sx, sz, topY) {
    this.floors.push([x - sx * 0.5, z - sz * 0.5, x + sx * 0.5, z + sz * 0.5, topY])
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
    // Fountain glowing water basin
    const wg = new T.CylinderGeometry(FOUNTAIN.r - 0.35, FOUNTAIN.r - 0.35, 0.18, 20)
    this._geometries.push(wg)
    const wm = new T.Mesh(wg, this.waterMat)
    wm.position.set(FOUNTAIN.x, 0.86, FOUNTAIN.z)
    this.group.add(wm)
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
      this._addFloor(tw.x, tw.z, tw.r * 2.1, tw.r * 2.1, tw.h + 1.0)
      // Glowing corner beacon brazier atop each tower
      this._box(tw.x, tw.h + 1.0, tw.z, 0.9, 0.65, 0.9, this.ironMat, false)
      this._box(tw.x, tw.h + 1.65, tw.z, 0.6, 0.55, 0.6, this.torchMat, false)
      // Exterior wooden spiral stair steps climbing to rampart top (y: 0 -> 8)
      const steps = 16
      for (let i = 0; i < steps; i++) {
        const ang = (i / steps) * Math.PI * 2
        const sx = tw.x + Math.cos(ang) * (tw.r + 1.2)
        const sz = tw.z + Math.sin(ang) * (tw.r + 1.2)
        const sy = (i / steps) * 8.0
        this._box(sx, sy, sz, 1.8, 0.35, 1.1, this.woodMat, false)
        this._addFloor(sx, sz, 2.0, 1.35, sy + 0.35)
      }
    }
  }

  _buildGatehouseAndBridge() {
    // Gatehouse twin flanking pillars + top bridge arch
    this._box(-5.2, 0, 58, 3.2, 10.5, 5.2, this.darkMat)
    this._box(5.2, 0, 58, 3.2, 10.5, 5.2, this.darkMat)
    this._box(0, 6.2, 58, 13.6, 4.2, 5.2, this.darkMat)
    // Raised iron portcullis bars above the archway
    for (let px = -2.4; px <= 2.4; px += 0.8) {
      this._box(px, 4.6, 56, 0.14, 1.9, 0.14, this.ironMat, false)
    }
    // Glowing gatehouse braziers
    for (const sx of [-5.2, 5.2]) {
      this._box(sx, 0, 62.0, 0.9, 1.5, 0.9, this.ironMat, false)
      this._box(sx, 1.5, 62.0, 0.55, 0.5, 0.55, this.torchMat, false)
    }
    // Wooden & iron drawbridge spanning the south moat (z: 57 -> 69)
    this._box(0, 0.08, 63, GATEHOUSE.width, 0.42, 12.6, this.woodMat, false)
    this._addFloor(0, 63, GATEHOUSE.width, 12.6, 0.5)
  }

  _wallWithDoors(axis, fixed, from, to, y, h, thick) {
    const cuts = DOORS.filter(
      (d) =>
        d.axis === axis &&
        Math.abs((axis === 'x' ? d.z : d.x) - fixed) < 0.8 &&
        (axis === 'x' ? d.x : d.z) > from &&
        (axis === 'x' ? d.x : d.z) < to,
    ).sort((a, b) => (axis === 'x' ? a.x - b.x : a.z - b.z))
    let cur = from
    for (const d of cuts) {
      const c = axis === 'x' ? d.x : d.z
      const a = Math.max(cur, c - d.w * 0.5)
      const b = Math.min(to, c + d.w * 0.5)
      if (a - cur > 0.15) {
        const mid = (cur + a) * 0.5
        if (axis === 'x') this._box(mid, y, fixed, a - cur, h, thick, this.stoneMat)
        else this._box(fixed, y, mid, thick, h, a - cur, this.stoneMat)
      }
      // Header lintel above doorway so opening is walkable!
      if (h > d.h + 0.1) {
        if (axis === 'x') this._box(c, y + d.h, fixed, b - a, h - d.h, thick, this.stoneMat)
        else this._box(fixed, y + d.h, c, thick, h - d.h, b - a, this.stoneMat)
      }
      cur = b
    }
    if (to - cur > 0.15) {
      const mid = (cur + to) * 0.5
      if (axis === 'x') this._box(mid, y, fixed, to - cur, h, thick, this.stoneMat)
      else this._box(fixed, y, mid, thick, h, to - cur, this.stoneMat)
    }
  }

  _buildRooms() {
    for (const r of ROOMS) {
      const cx = (r.x0 + r.x1) * 0.5
      const cz = (r.z0 + r.z1) * 0.5
      const w = r.x1 - r.x0
      const d = r.z1 - r.z0
      // Interior floor slab (walkable)
      this._box(cx, 0, cz, w, r.floorY, d, this.floorMat, false)
      this._addFloor(cx, cz, w, d, r.floorY)
      // Structural walls split cleanly around all connected DOORS openings
      const wt = 0.65
      this._wallWithDoors('x', r.z0, r.x0, r.x1, r.floorY, r.h, wt)
      this._wallWithDoors('x', r.z1, r.x0, r.x1, r.floorY, r.h, wt)
      this._wallWithDoors('z', r.x0, r.z0, r.z1, r.floorY, r.h, wt)
      this._wallWithDoors('z', r.x1, r.z0, r.z1, r.floorY, r.h, wt)
      // Grand Throne Hall interior details
      if (r.id === 'throne') {
        this._box(0, r.floorY + 0.02, -14, 4.6, 0.06, 44, this.carpetMat, false)
        // Raised throne dais (walkable) + Golden Royal Throne
        this._box(0, r.floorY, -34, 8, 1.1, 5.5, this.darkMat, false)
        this._addFloor(0, -34, 8, 5.5, r.floorY + 1.1)
        this._box(0, r.floorY + 1.1, -35.2, 2.2, 2.6, 0.55, this.goldMat)
        this._box(0, r.floorY + 1.1, -34.2, 2.2, 0.85, 1.5, this.carpetMat)
        for (const sx of [-1.05, 1.05]) this._box(sx, r.floorY + 1.1, -34.2, 0.35, 1.25, 1.6, this.goldMat)
        // 6 marble pillars + warm glowing torch sconces lining the hall
        for (const px of [-7.5, 7.5]) {
          for (const pz of [-24, -12, 0]) {
            const pg = new T.CylinderGeometry(0.65, 0.72, r.h, 12)
            this._geometries.push(pg)
            const pm = new T.Mesh(pg, this.stoneMat)
            pm.position.set(px, r.floorY + r.h * 0.5, pz)
            pm.castShadow = true
            this.group.add(pm)
            this._box(px + (px < 0 ? 0.85 : -0.85), r.floorY + 3.2, pz, 0.32, 0.55, 0.32, this.torchMat, false)
          }
        }
      }
    }
  }

  _buildDoorFrames() {
    for (const d of DOORS) {
      if (d.kind === 'portcullis') continue
      const mat = d.kind === 'secret' ? this.goldMat : d.kind === 'locked' ? this.ironMat : this.woodMat
      const half = d.w * 0.5
      if (d.axis === 'x') {
        this._box(d.x - half, 0.2, d.z, 0.28, d.h, 0.85, this.darkMat, false)
        this._box(d.x + half, 0.2, d.z, 0.28, d.h, 0.85, this.darkMat, false)
        this._box(d.x, d.h + 0.15, d.z, d.w + 0.56, 0.32, 0.9, this.darkMat, false)
        // Hinged open wooden door leaf swung cleanly to the side so player walks straight through
        if (d.kind === 'hinged') {
          this._box(d.x - half + 0.18, 0.25, d.z + d.w * 0.42, 0.16, d.h - 0.15, d.w * 0.48, mat, false)
        }
      } else {
        this._box(d.x, 0.2, d.z - half, 0.85, d.h, 0.28, this.darkMat, false)
        this._box(d.x, 0.2, d.z + half, 0.85, d.h, 0.28, this.darkMat, false)
        this._box(d.x, d.h + 0.15, d.z, 0.9, 0.32, d.w + 0.56, this.darkMat, false)
        if (d.kind === 'hinged') {
          this._box(d.x + d.w * 0.42, 0.25, d.z - half + 0.18, d.w * 0.48, d.h - 0.15, 0.16, mat, false)
        }
      }
    }
  }

  _buildDungeonBasement() {
    const d = DUNGEON
    this._box((d.x0 + d.x1) * 0.5, d.floorY, (d.z0 + d.z1) * 0.5, d.x1 - d.x0, 0.4, d.z1 - d.z0, this.darkMat, false)
    // Escape tunnel exit archway & glowing lantern marker west of moat
    this._box(d.exitX, 0, d.exitZ, 4.5, 3.2, 4.5, this.darkMat)
    this._box(d.exitX + 2.35, 1.4, d.exitZ, 0.35, 0.5, 0.5, this.torchMat, false)
  }

  _buildConnectingRoad() {
    // Straight stone road connecting south castle drawbridge (z=-152) to north gate of 31-house village (z=-120)
    this._box(0, 0.02, 84, 7.5, 0.14, 32, this.pathMat, false)
  }

  groundAt(worldX, worldZ, worldFeet) {
    const lx = worldX - this.origin.x
    const lz = worldZ - this.origin.z
    if (Math.abs(lx) > 72 || Math.abs(lz) > 78) return -Infinity
    const feet = worldFeet - this.baseY
    let best = -Infinity
    for (let i = 0; i < this.floors.length; i++) {
      const f = this.floors[i]
      if (lx >= f[0] && lx <= f[2] && lz >= f[1] && lz <= f[3] && f[4] <= feet + 0.75 && f[4] > best) {
        best = f[4]
      }
    }
    return best === -Infinity ? -Infinity : best + this.baseY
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
