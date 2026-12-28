import {StaticColliderGrid} from '../../physics/StaticColliderGrid.js'
// src/world/castle/CastleBuilder.js
// Stage 2: Royal Castle with walkable perimeter ramparts & 4 corner spiral stairs,
// Barracks->Dungeon staircase with iron cells & emissive braziers (zero extra PointLights),
// richly furnished interiors across all 9 rooms, and courtyard gardens/banners/training yard.
import * as T from 'three'
import {batch} from '../../core/kit.js'
import {
  CASTLE_ORIGIN,
  OUTER_WALL,
  TOWERS,
  GATEHOUSE,
  ROOMS,
  DOORS,
  DUNGEON,
  DUNGEON_STAIR,
  RAMPART,
  SPIRAL_STAIRS,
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
const MAT_DARK_WOOD = 0x4a2f1d
const MAT_LINEN = 0xe8dfd0
const MAT_CARPET = 0x8b1e29
const MAT_BLUE = 0x22426e
const MAT_WATER = 0x26485c
const MAT_GOLD = 0xd4a442
const MAT_BRASS = 0xb58d3d
const MAT_IRON = 0x2d3238
const MAT_FOLIAGE = 0x2f5e2c
const MAT_FOLIAGE_LIGHT = 0x487d3c

export class CastleBuilder {
  grid = new CastleSpatialGrid()
  floors = []
  solids = new StaticColliderGrid()
  _start = new T.Vector3()
  _end = new T.Vector3()
  _geometries = []
  _geoCache = new Map()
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
    this._emissiveMat = (color, emissive, intensity = 2.0, roughness = 0.4) => {
      const m = new T.MeshStandardMaterial({ color, emissive, emissiveIntensity: intensity, roughness })
      this._materials.push(m)
      return m
    }

    this.stoneMat = this._mat(MAT_STONE)
    this.darkMat = this._mat(MAT_DARK_STONE)
    this.floorMat = this._mat(MAT_FLOOR, 0.82)
    this.pathMat = this._mat(MAT_PATH, 0.9)
    this.grassMat = this._mat(MAT_GRASS, 0.95)
    this.woodMat = this._mat(MAT_WOOD, 0.8)
    this.darkWoodMat = this._mat(MAT_DARK_WOOD, 0.82)
    this.linenMat = this._mat(MAT_LINEN, 0.92)
    this.carpetMat = this._mat(MAT_CARPET, 0.92)
    this.blueMat = this._mat(MAT_BLUE, 0.9)
    this.waterMat = this._mat(MAT_WATER, 0.15, 0.25)
    this.goldMat = this._mat(MAT_GOLD, 0.32, 0.82)
    this.brassMat = this._mat(MAT_BRASS, 0.38, 0.72)
    this.ironMat = this._mat(MAT_IRON, 0.45, 0.7)
    this.foliageMat = this._mat(MAT_FOLIAGE, 0.92, 0.02)
    this.foliageLightMat = this._mat(MAT_FOLIAGE_LIGHT, 0.9, 0.02)
    this.torchMat = this._emissiveMat(0xffd27a, 0xff9d2e, 2.2)
    this.emberMat = this._emissiveMat(0xff6b24, 0xff3b08, 2.1)
    this.arcaneMat = this._emissiveMat(0x7be0ff, 0x2699ff, 1.9, 0.25)
    this.rubyMat = this._emissiveMat(0xd42240, 0x69091a, 0.85, 0.22)
    this.emeraldMat = this._emissiveMat(0x21b85c, 0x0a4d24, 0.85, 0.22)

    this._buildGroundAndMoat()
    this._buildOuterWallsAndBattlements()
    this._buildTowersAndSpiralStairs()
    this._buildGatehouseAndBridge()
    this._buildRooms()
    this._buildDoorFrames()
    this._buildDungeonBasement()
    this._buildCourtyardProps()
    this._buildConnectingRoad()
    for(const t of TOWERS)for(let j=0;j<6;j++){
      const a=j*Math.PI/3+Math.PI/6
      this.solids.round(t.x+5.25*Math.cos(a),t.h,t.z+5.25*Math.sin(a),.42,5.8)
    }
    this.solids.build()
    // Static masonry shares draw calls by material and sector. Keep gate out of batches.
    this.gate.removeFromParent()
    batch(this.group,32)
    this.group.add(this.gate)
  }

  _geoBox(sx, sy, sz) {
    const k = `b:${sx.toFixed(2)},${sy.toFixed(2)},${sz.toFixed(2)}`
    let g = this._geoCache.get(k)
    if (!g) {
      g = new T.BoxGeometry(sx, sy, sz)
      this._geoCache.set(k, g)
      this._geometries.push(g)
    }
    return g
  }

  _geoCyl(rt, rb, h, seg = 12) {
    const k = `c:${rt.toFixed(2)},${rb.toFixed(2)},${h.toFixed(2)},${seg}`
    let g = this._geoCache.get(k)
    if (!g) {
      g = new T.CylinderGeometry(rt, rb, h, seg)
      this._geoCache.set(k, g)
      this._geometries.push(g)
    }
    return g
  }

  _box(x, y, z, sx, sy, sz, mat, solid = true, rotY = 0) {
    const m = new T.Mesh(this._geoBox(sx, sy, sz), mat)
    m.position.set(x, y + sy * 0.5, z)
    if (rotY) m.rotation.y = rotY
    m.castShadow = sy > 0.5
    m.receiveShadow = true
    this.group.add(m)
    if (solid || (sy>=.42 && sy<5 && y>=0 && sx<5 && sz<5 && y<2 && mat!==this.foliageLightMat)) {
      this.solids.box(x,y,z,sx,sy,sz,rotY)
      const c = Math.abs(Math.cos(rotY))
      const s = Math.abs(Math.sin(rotY))
      const hx = (sx * c + sz * s) * 0.5
      const hz = (sx * s + sz * c) * 0.5
      this.grid.add([x - hx, y, z - hz, x + hx, y + sy, z + hz])
    }
    return m
  }

  _cyl(x, y, z, rt, rb, h, mat, seg = 12, castShadow = true) {
    const m = new T.Mesh(this._geoCyl(rt, rb, h, seg), mat)
    m.position.set(x, y + h * 0.5, z)
    if (castShadow && h>=.56 && Math.max(rt,rb)<2 && y<3)
      this.solids.round(x,y,z,Math.max(rt,rb),h)
    m.castShadow = castShadow
    m.receiveShadow = true
    this.group.add(m)
    return m
  }

  _addFloor(x, z, sx, sz, topY, angle=0) {
    this.solids.slab(x,topY,z,sx,sz,angle)
    this.floors.push([x - sx * 0.5, z - sz * 0.5, x + sx * 0.5, z + sz * 0.5, topY])
  }

  // Reusable emissive brazier (ZERO PointLights — WebGL2 safe)
  _buildBrazier(x, y, z, scale = 1, flameMat = this.torchMat) {
    this.solids.round(x,y,z,.31*scale,1.2*scale)
    this._box(x, y, z, 0.72 * scale, 0.18 * scale, 0.72 * scale, this.ironMat, false)
    this._cyl(x, y + 0.18 * scale, z, 0.16 * scale, 0.24 * scale, 0.72 * scale, this.ironMat, 8, false)
    this._cyl(x, y + 0.88 * scale, z, 0.48 * scale, 0.26 * scale, 0.34 * scale, this.ironMat, 8, false)
    this._box(x, y + 1.18 * scale, z, 0.42 * scale, 0.46 * scale, 0.42 * scale, flameMat, false, 0.35)
    this._box(x, y + 1.24 * scale, z, 0.34 * scale, 0.38 * scale, 0.34 * scale, this.emberMat, false, 1.1)
  }

  _buildWallSconce(x, y, z, dx = 0, dz = 0) {
    this._box(x, y, z, 0.22, 0.42, 0.22, this.ironMat, false)
    this._box(x + dx * 0.16, y + 0.36, z + dz * 0.16, 0.24, 0.4, 0.24, this.torchMat, false, 0.4)
  }

  _buildBanner(x, y, z, rotY = 0, height = 3.2, width = 1.1, clothMat = this.carpetMat) {
    const g = new T.Group()
    g.position.set(x, y, z)
    g.rotation.y = rotY
    const rod = new T.Mesh(this._geoBox(width + 0.35, 0.1, 0.1), this.goldMat)
    rod.position.set(0, height, 0)
    const cloth = new T.Mesh(this._geoBox(width, height, 0.08), clothMat)
    cloth.position.set(0, height * 0.5, 0.02)
    const trim = new T.Mesh(this._geoBox(width * 0.28, height * 0.72, 0.1), this.goldMat)
    trim.position.set(0, height * 0.54, 0.03)
    const hem = new T.Mesh(this._geoBox(width + 0.04, 0.18, 0.1), this.goldMat)
    hem.position.set(0, 0.18, 0.03)
    g.add(rod, cloth, trim, hem)
    this.group.add(g)
  }

  _buildFlagPole(x, y, z, h = 5.5, clothMat = this.carpetMat) {
    this.solids.round(x,y,z,.12,h)
    this._cyl(x, y, z, 0.09, 0.12, h, this.ironMat, 8, false)
    this._box(x, y + h, z, 0.22, 0.24, 0.22, this.goldMat, false)
    this._box(x + 1.1, y + h - 0.9, z, 2.1, 1.15, 0.08, clothMat, false)
    this._box(x + 1.1, y + h - 0.55, z, 1.9, 0.24, 0.1, this.goldMat, false)
  }

  _buildBookcase(x, y, z, w = 3.2, rotY = 0) {
    const g = new T.Group()
    g.position.set(x, y, z)
    g.rotation.y = rotY
    const h = 3.8
    const d = 0.75
    const frame = new T.Mesh(this._geoBox(w, h, d), this.darkWoodMat)
    frame.position.set(0, h * 0.5, 0)
    frame.castShadow = true
    frame.receiveShadow = true
    g.add(frame)
    const bookMats = [this.carpetMat, this.blueMat, this.emeraldMat, this.goldMat, this.linenMat, this.woodMat]
    for (let row = 0; row < 4; row++) {
      const sy = 0.48 + row * 0.85
      const shelf = new T.Mesh(this._geoBox(w - 0.16, 0.08, d + 0.06), this.woodMat)
      shelf.position.set(0, sy - 0.28, 0.02)
      g.add(shelf)
      const count = Math.max(4, Math.floor((w - 0.4) / 0.46))
      for (let i = 0; i < count; i++) {
        const bx = -w * 0.5 + 0.36 + (i / (count - 1 || 1)) * (w - 0.72)
        const bh = 0.46 + ((i * 7 + row * 3) % 3) * 0.08
        const bk = new T.Mesh(this._geoBox(0.32, bh, 0.38), bookMats[(i + row * 2) % bookMats.length])
        bk.position.set(bx, sy + bh * 0.5 - 0.24, 0.22)
        g.add(bk)
      }
    }
    this.group.add(g)
    // Register collision bounding box
    const c = Math.abs(Math.cos(rotY))
    const s = Math.abs(Math.sin(rotY))
    const hx = (w * c + d * s) * 0.5
    const hz = (w * s + d * c) * 0.5
    this.solids.box(x,y,z,hx*2,h,hz*2)
    this.grid.add([x - hx, y, z - hz, x + hx, y + h, z + hz])
  }

  _buildChest(x, y, z, rotY = 0, openGold = false) {
    this.solids.box(x,y,z,1.54,1.14,.98,rotY)
    const g = new T.Group()
    g.position.set(x, y, z)
    g.rotation.y = rotY
    const body = new T.Mesh(this._geoBox(1.5, 0.82, 0.92), this.darkWoodMat)
    body.position.set(0, 0.41, 0)
    const bandL = new T.Mesh(this._geoBox(0.1, 0.86, 0.98), this.goldMat)
    bandL.position.set(-0.52, 0.43, 0)
    const bandR = new T.Mesh(this._geoBox(0.1, 0.86, 0.98), this.goldMat)
    bandR.position.set(0.52, 0.43, 0)
    const lock = new T.Mesh(this._geoBox(0.22, 0.24, 0.14), this.goldMat)
    lock.position.set(0, 0.62, 0.48)
    g.add(body, bandL, bandR, lock)
    if (openGold) {
      const lid = new T.Mesh(this._geoBox(1.52, 0.28, 0.92), this.darkWoodMat)
      lid.position.set(0, 1.18, -0.35)
      lid.rotation.x = -0.95
      const gold = new T.Mesh(this._geoBox(1.25, 0.28, 0.7), this.goldMat)
      gold.position.set(0, 0.86, 0)
      g.add(lid, gold)
    } else {
      const lid = new T.Mesh(this._geoBox(1.54, 0.32, 0.96), this.woodMat)
      lid.position.set(0, 0.96, 0)
      g.add(lid)
    }
    this.group.add(g)
  }

  _buildBanquetTable(x, y, z, len = 10.5) {
    // Tabletop & trestle legs
    this._box(x, y + 0.76, z, 2.5, 0.16, len, this.woodMat, true)
    this._box(x, y + 0.92, z, 1.5, 0.04, len - 0.5, this.linenMat, false)
    for (const lz of [-len * 0.38, 0, len * 0.38]) {
      this._box(x, y, z + lz, 2.0, 0.76, 0.24, this.darkWoodMat, false)
    }
    // Flanking benches
    for (const sx of [-1.95, 1.95]) {
      this._box(x + sx, y + 0.42, z, 0.6, 0.12, len - 0.8, this.woodMat, true)
      for (const lz of [-len * 0.35, len * 0.35]) {
        this._box(x + sx, y, z + lz, 0.48, 0.42, 0.22, this.darkWoodMat, false)
      }
    }
    // Golden trenchers, goblets & centerpiece candelabra
    for (let dz = -len * 0.38; dz <= len * 0.38; dz += 1.9) {
      for (const sx of [-0.65, 0.65]) {
        this._cyl(x + sx, y + 0.96, z + dz, 0.24, 0.2, 0.05, this.goldMat, 10, false)
        this._cyl(x + sx * 0.65, y + 0.96, z + dz + 0.32, 0.08, 0.06, 0.22, this.brassMat, 8, false)
      }
    }
    for (const dz of [-len * 0.22, len * 0.22]) {
      this._cyl(x, y + 0.96, z + dz, 0.12, 0.22, 0.46, this.brassMat, 8, false)
      this._box(x, y + 1.42, z + dz, 0.14, 0.24, 0.14, this.torchMat, false)
    }
  }

  _buildWeaponRack(x, y, z, rotY = 0) {
    const g = new T.Group()
    g.position.set(x, y, z)
    g.rotation.y = rotY
    const base = new T.Mesh(this._geoBox(2.4, 0.22, 0.72), this.darkWoodMat)
    base.position.set(0, 0.11, 0)
    const back = new T.Mesh(this._geoBox(2.2, 1.9, 0.16), this.woodMat)
    back.position.set(0, 1.05, -0.22)
    const rail = new T.Mesh(this._geoBox(2.2, 0.14, 0.28), this.darkWoodMat)
    rail.position.set(0, 1.4, -0.04)
    g.add(base, back, rail)
    for (let i = -2; i <= 2; i++) {
      const px = i * 0.42
      const shaft = new T.Mesh(this._geoBox(0.08, 2.35, 0.08), i % 2 === 0 ? this.ironMat : this.woodMat)
      shaft.position.set(px, 1.38, 0.08)
      const tip = new T.Mesh(this._geoBox(0.18, 0.45, 0.05), this.ironMat)
      tip.position.set(px, 2.48, 0.08)
      const guard = new T.Mesh(this._geoBox(0.32, 0.08, 0.1), this.brassMat)
      guard.position.set(px, i % 2 === 0 ? 1.05 : 2.15, 0.08)
      g.add(shaft, tip, guard)
    }
    this.group.add(g)
  }

  _buildArmorStand(x, y, z, rotY = 0) {
    const g = new T.Group()
    g.position.set(x, y, z)
    g.rotation.y = rotY
    const plinth = new T.Mesh(this._geoBox(1.1, 0.28, 1.1), this.darkMat)
    plinth.position.set(0, 0.14, 0)
    const legs = new T.Mesh(this._geoBox(0.56, 0.9, 0.34), this.ironMat)
    legs.position.set(0, 0.72, 0)
    const chest = new T.Mesh(this._geoBox(0.76, 0.78, 0.44), this.ironMat)
    chest.position.set(0, 1.54, 0)
    const trim = new T.Mesh(this._geoBox(0.18, 0.72, 0.48), this.goldMat)
    trim.position.set(0, 1.54, 0)
    const pauldrons = new T.Mesh(this._geoBox(1.12, 0.28, 0.42), this.ironMat)
    pauldrons.position.set(0, 1.88, 0)
    const helm = new T.Mesh(this._geoCyl(0.22, 0.26, 0.42, 8), this.ironMat)
    helm.position.set(0, 2.26, 0)
    const plume = new T.Mesh(this._geoBox(0.12, 0.36, 0.46), this.carpetMat)
    plume.position.set(0, 2.58, -0.04)
    const shield = new T.Mesh(this._geoBox(0.58, 0.88, 0.1), this.blueMat)
    shield.position.set(0.52, 1.26, 0.22)
    shield.rotation.y = -0.3
    const boss = new T.Mesh(this._geoBox(0.18, 0.18, 0.14), this.goldMat)
    boss.position.set(0.52, 1.28, 0.25)
    g.add(plinth, legs, chest, trim, pauldrons, helm, plume, shield, boss)
    this.group.add(g)
  }

  _buildTree(x, z, scale = 1) {
    this._cyl(x, 0, z, 0.32 * scale, 0.46 * scale, 2.6 * scale, this.darkWoodMat, 8)
    this._cyl(x, 2.2 * scale, z, 0.45 * scale, 2.2 * scale, 2.1 * scale, this.foliageMat, 7)
    this._cyl(x, 3.6 * scale, z, 0.32 * scale, 1.75 * scale, 1.85 * scale, this.foliageLightMat, 7)
    this._cyl(x, 4.9 * scale, z, 0.12 * scale, 1.15 * scale, 1.55 * scale, this.foliageMat, 7)
    this.solids.round(x,0,z,.5*scale,3*scale)
    this.grid.add([x - 0.5 * scale, 0, z - 0.5 * scale, x + 0.5 * scale, 3.0 * scale, z + 0.5 * scale])
  }

  _buildGroundAndMoat() {
    // Inner courtyard grass slab
    // Leave an actual opening through the courtyard slab for the dungeon stairs.
    const ds=DUNGEON_STAIR
    for(const [x0,x1,z0,z1] of [[-52,ds.x0,-57,57],[ds.x1,52,-57,57],[ds.x0,ds.x1,-57,ds.z0],[ds.x0,ds.x1,ds.z1,57]]){
      this._box((x0+x1)/2,-.3,(z0+z1)/2,x1-x0,.35,z1-z0,this.grassMat,false)
      this._addFloor((x0+x1)/2,(z0+z1)/2,x1-x0,z1-z0,.05)
    }
    this._addFloor(0,31,8,46,.16)
    this._addFloor(-24,31,40,3.2,.15)
    this._addFloor(36.5,29.5,19,29,.16)
    this._addFloor(0,84,7.5,32,.16)
    this.solids.round(0,0,31,4.9,1.4)
    this.grid.add([-4.9,0,26.1,4.9,1.4,35.9])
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
    this._box(-24, 0.04, 31, 40, 0.11, 3.2, this.pathMat, false)
    // Fountain stone basin + water + sculpted tiered spout
    this._cyl(FOUNTAIN.x, 0, FOUNTAIN.z, FOUNTAIN.r, FOUNTAIN.r + 0.4, 0.9, this.stoneMat, 20)
    this._cyl(FOUNTAIN.x, 0.77, FOUNTAIN.z, FOUNTAIN.r - 0.35, FOUNTAIN.r - 0.35, 0.18, this.waterMat, 20, false)
    this._cyl(FOUNTAIN.x, 0.85, FOUNTAIN.z, 0.55, 0.85, 1.8, this.stoneMat, 12)
    this._cyl(FOUNTAIN.x, 2.55, FOUNTAIN.z, 1.55, 0.65, 0.38, this.stoneMat, 14)
    this._cyl(FOUNTAIN.x, 2.86, FOUNTAIN.z, 0.45, 0.5, 0.85, this.arcaneMat, 10, false)
    // Training yard sand pad
    const ty = TRAINING_YARD
    this._box((ty.x0 + ty.x1) * 0.5, 0.04, (ty.z0 + ty.z1) * 0.5, ty.x1 - ty.x0, 0.12, ty.z1 - ty.z0, this.pathMat, false)
  }

  _buildOuterWallsAndBattlements() {
    const { x0, x1, z0, z1, height: H, thick: T_ } = OUTER_WALL
    const rw = RAMPART.width
    const dt = RAMPART.deckThick
    const rh = RAMPART.railH

    // North, West, East solid curtain walls
    this._box(0, 0, z0, 90, H, T_, this.stoneMat)
    this._box(x0, 0, 0, T_, H, 100, this.stoneMat)
    this._box(x1, 0, 0, T_, H, 100, this.stoneMat)
    // South wall split around Gatehouse arch (x: -3.5..3.5)
    const halfSpan = 45 - GATEHOUSE.width * 0.5
    this._box(-(GATEHOUSE.width * 0.5 + halfSpan * 0.5), 0, z1, halfSpan, H, T_, this.stoneMat)
    this._box(GATEHOUSE.width * 0.5 + halfSpan * 0.5, 0, z1, halfSpan, H, T_, this.stoneMat)

    // Widened walkable perimeter rampart walkways (topY = H = 8.0)
    // North rampart: x: -44..44, z: -57.6..-54.0
    this._box(0, H - dt, -55.8, 88, dt, rw, this.stoneMat, false)
    this._addFloor(0, -55.8, 88, rw, H)
    // South rampart: x: -44..44, z: 54.0..57.6 (continuous across flattened gatehouse deck!)
    this._box(0, H - dt, 55.8, 88, dt, rw, this.stoneMat, false)
    this._addFloor(0, 55.8, 88, rw, H)
    // West rampart: x: -52.6..-49.0, z: -49..49
    this._box(-50.8, H - dt, 0, rw, dt, 98, this.stoneMat, false)
    this._addFloor(-50.8, 0, rw, 98, H)
    // East rampart: x: 49.0..52.6, z: -49..49
    this._box(50.8, H - dt, 0, rw, dt, 98, this.stoneMat, false)
    this._addFloor(50.8, 0, rw, 98, H)

    // Stone corbels under inner walkway overhang for medieval depth
    for (let x = -40; x <= 40; x += 8) {
      this._box(x, H - 1.2, -54.8, 0.85, 0.9, 1.5, this.darkMat, false)
      if (Math.abs(x) > 5) this._box(x, H - 1.2, 54.8, 0.85, 0.9, 1.5, this.darkMat, false)
    }
    for (let z = -44; z <= 44; z += 8) {
      this._box(-49.8, H - 1.2, z, 1.5, 0.9, 0.85, this.darkMat, false)
      this._box(49.8, H - 1.2, z, 1.5, 0.9, 0.85, this.darkMat, false)
    }

    // Low inner parapet safety rails along ramparts (leaving corner gallery openings clear)
    this._box(0, H, -54.0, 81.2, rh, 0.36, this.darkMat, true)
    this._box(0, H, 54.0, 81.2, rh, 0.36, this.darkMat, true)
    this._box(-49.0, H, 0, 0.36, rh, 91.2, this.darkMat, true)
    this._box(49.0, H, 0, 0.36, rh, 91.2, this.darkMat, true)

    // Outer solid parapet curb + crenellations / battlements along outer rim (prevents walking off into moat)
    this._box(0, H, -57.7, 88, 0.72, 0.55, this.darkMat, true)
    this._box(0, H, 57.7, 88, 0.72, 0.55, this.darkMat, true)
    this._box(-52.7, H, 0, 0.55, 0.72, 98, this.darkMat, true)
    this._box(52.7, H, 0, 0.55, 0.72, 98, this.darkMat, true)

    for (let x = -42; x <= 42; x += 6) {
      this._box(x, H, z0 - 0.5, 2.2, 1.35, 1.1, this.darkMat, false)
      if (Math.abs(x) > 6) this._box(x, H, z1 + 0.5, 2.2, 1.35, 1.1, this.darkMat, false)
    }
    for (let z = -44; z <= 44; z += 6) {
      this._box(x0 - 0.5, H, z, 1.1, 1.35, 2.2, this.darkMat, false)
      this._box(x1 + 0.5, H, z, 1.1, 1.35, 2.2, this.darkMat, false)
    }

    // Emissive rampart braziers spaced along the upper wall walk
    for (const bx of [-30, -10, 10, 30]) {
      this._buildBrazier(bx, H, -55.8, 0.72)
      this._buildBrazier(bx, H, 55.8, 0.72)
    }
    for (const bz of [-30, 0, 30]) {
      this._buildBrazier(-50.8, H, bz, 0.72)
      this._buildBrazier(50.8, H, bz, 0.72)
    }

    // Outer decorative royal banners hanging from the south curtain wall
    for (const bx of [-28, -16, 16, 28]) {
      this._buildBanner(bx, 3.6, 58.35, 0, 3.6, 1.3, bx === -16 || bx === 16 ? this.blueMat : this.carpetMat)
    }
  }

  _buildTowersAndSpiralStairs() {
    const H = RAMPART.y
    const dt = RAMPART.deckThick

    for (const tw of TOWERS) {
      // Hollow masonry shell. The courtyard opening also connects to the wall walk.
      const entry=tw.z<0?Math.PI/2:-Math.PI/2
      const N=16, pitch=2*Math.PI/N
      const deck=tw.h
      this._cyl(tw.x,-1.6,tw.z,6.25,6.55,1.66,this.darkMat,16)
      this._addFloor(tw.x,tw.z,11,11,.06)
      this._cyl(tw.x,0,tw.z,1.16,1.2,deck,this.darkMat,12)
      for(let j=0;j<N;j++){
        const a=entry+j*pitch,dx=Math.cos(a),dz=Math.sin(a)
        const x=tw.x+dx*5.65,z=tw.z+dz*5.65
        const wall=(y,h)=>this._box(x,y,z,1.08,h,2.51,this.darkMat,true,-a)
        if(j===0){wall(3.25,H-3.25);wall(H+3.25,deck-H-3.25)}
        else wall(0,deck)
        this._box(x,deck-.4,z,2.75,.4,2.87,this.stoneMat,false,-a)
        this._addFloor(x,z,2.75,2.87,deck,-a)
        if(j%2===0)this._box(tw.x+dx*6.35,deck,tw.z+dz*6.35,.68,1.12,1.45,this.darkMat,true,-a)
      }
      for(const y of [H,deck]){
        const z=tw.z+Math.sin(entry)*(y===H?5.15:3.65)
        this._box(tw.x,y-.32,z,2.28,.32,y===H?5.9:2.9,this.stoneMat,false)
        this._addFloor(tw.x,z,2.28,y===H?5.9:2.9,y)
      }
      // Three turns, two to the rampart and one to the open watch deck.
      for(let i=1;i<=72;i++){
        const a=entry+i*Math.PI/12
        const x=tw.x+2.72*Math.cos(a),z=tw.z+2.72*Math.sin(a)
        const top=i<=48?H*i/48:H+(deck-H)*(i-48)/24
        this._box(x,top-.26,z,3.12,.26,1.14,this.stoneMat,false,-a)
        this._addFloor(x,z,3.12,1.14,top,-a)
      }
      this._buildBrazier(tw.x,deck,tw.z,.85)
    }

    // Build 4 walkable L-shaped Corner Gallery decks wrapping around each watchtower at y = 8.0
    // Connects North/South ramparts seamlessly to West/East ramparts AND each spiral stair top!
    for (const sxSign of [-1, 1]) {
      for (const szSign of [-1, 1]) {
        // Horizontal arm running inward from West/East rampart (z: ±45.9..±48.9)
        const hx = sxSign * 46.6
        const hz = szSign * 47.4
        this._box(hx, H - dt, hz, 12.0, dt, 3.0, this.stoneMat, false)
        this._addFloor(hx, hz, 12.0, 3.0, H)
        // Vertical arm running along courtyard face of tower to North/South rampart (x: ±40.6..±43.6)
        const vx = sxSign * 42.1
        const vz = szSign * 51.75
        this._box(vx, H - dt, vz, 3.0, dt, 11.7, this.stoneMat, false)
        this._addFloor(vx, vz, 3.0, 11.7, H)
        // Stone support pier holding up the inner corner of the gallery
        this._box(sxSign * 41.4, 0, szSign * 46.6, 1.1, H, 1.1, this.darkMat, true)
        // Outer corner guardrails (leaving spiral stair landing at x = ±45.0 open!)
        this._box(vx - sxSign * 1.4, H, szSign * 52.8, 0.3, RAMPART.railH, 8.8, this.darkMat, true)
        this._box(sxSign * 42.1, H, szSign * 46.0, 2.8, RAMPART.railH, 0.3, this.darkMat, true)
        this._buildBrazier(sxSign * 42.1, H, szSign * 47.4, 0.68)
      }
    }

    // Build 4 courtyard-side helical Spiral Staircases climbing smoothly 0 -> 8.0
    for (const st of SPIRAL_STAIRS) {
      // Central stone newel column
      this._cyl(st.x, 0, st.z, st.rIn, st.rIn + 0.08, st.topY + 0.9, this.darkMat, 12)
      this.grid.add([st.x - 0.55, 0, st.z - 0.55, st.x + 0.55, st.topY + 0.9, st.z + 0.55])

      const rMid = (st.rIn + st.rOut) * 0.5 + 0.2
      const treadW = st.rOut - st.rIn + 0.25
      for (let i = 0; i < st.steps; i++) {
        // Winds full 360° ending at st.endAng directly in front of the Corner Gallery landing!
        const frac = (i+1) / st.steps
        const ang = st.endAng - (1 - frac) * Math.PI * 2
        const sx = st.x + Math.cos(ang) * rMid
        const sz = st.z + Math.sin(ang) * rMid
        const topY = ((i + 1) / st.steps) * st.topY
        const treadH = 0.38
        // Step block oriented radially around the center pole
        this._box(sx, topY - treadH, sz, treadW, treadH, 1.15, i % 2 === 0 ? this.woodMat : this.stoneMat, false, -ang)
        // Walkable axis-aligned floor slab covering each step cleanly
        this._addFloor(sx,sz,treadW,1.15,topY,-ang)
        // Outer wooden baluster post on every 2nd step for visual clarity
        if (i % 2 === 1) {
          const px = st.x + Math.cos(ang) * (st.rOut + 0.05)
          const pz = st.z + Math.sin(ang) * (st.rOut + 0.05)
          this._box(px, topY, pz, 0.14, 0.95, 0.14, this.darkWoodMat, false)
        }
      }

      // Top landing bridge connecting step 19 cleanly into the L-shaped Corner Gallery
      const bMinZ = Math.min(st.z + Math.sin(st.endAng) * rMid, st.bridgeToZ)
      const bMaxZ = Math.max(st.z + Math.sin(st.endAng) * rMid, st.bridgeToZ)
      const bz = (bMinZ + bMaxZ) * 0.5
      const bLen = Math.max(1.8, bMaxZ - bMinZ + 1.0)
      this._box(st.x, st.topY - dt, bz, 2.8, dt, bLen, this.stoneMat, false)
      this._addFloor(st.x, bz, 2.8, bLen, st.topY)
      // Glowing lantern capping the spiral newel column
      this._buildBrazier(st.x, st.topY + 0.9, st.z, 0.65)
    }
  }

  _buildGatehouseAndBridge() {
    // Gatehouse flanking guard towers shifted just outside z=57.6 so south rampart walk stays 100% open!
    this._box(-5.4, 0, 60.0, 3.2, 10.6, 4.4, this.darkMat)
    this._box(5.4, 0, 60.0, 3.2, 10.6, 4.4, this.darkMat)
    this._box(0,5.5,58.9,14,RAMPART.y-5.5,6.6,this.darkMat)
    this._addFloor(0,58.9,14,6.6,RAMPART.y)
    for(const side of [-1,1]){
      this._box(3.85*side,0,62.15,.64,3.5,.76,this.stoneMat)
      this._box(3.85*side,3.27,62.15,.9,.35,1,this.darkMat)
    }
    // Contiguous stone voussoirs spring directly from both gatehouse piers.
    for(let i=0;i<16;i++){
      const a=i*Math.PI/16,b=(i+1)*Math.PI/16
      const x=3.86*Math.cos(a),y=3.45+2.1*Math.sin(a)
      const dx=3.86*Math.cos(b)-x,dy=3.45+2.1*Math.sin(b)-y
      const m=this._box(x+dx/2,y+dy/2-.36,62.15,Math.hypot(dx,dy)+.09,.72,.68,this.stoneMat,false)
      m.rotation.z=Math.atan2(dy,dx)
    }
    this.gate=new T.Group()
    this.gate.name='Portcullis'
    this.group.add(this.gate)
    this.gateOpen=false
    for(let i=-6;i<=6;i++)this.gate.attach(this._box(i*.52,.1,56,.14,5.35,.18,this.ironMat,false))
    for(const y of [.42,2.4,4.77])this.gate.attach(this._box(0,y,56,6.98,.21,.21,this.ironMat,false))
    this.gateBlock=this.solids.box(0,0,56,7,5.5,.26)
    this.gateRay=[-3.5,0,55.87,3.5,5.5,56.13]
    this.grid.add(this.gateRay)
    for (const sx of [-5.4, 5.4]) {
      this._buildBrazier(sx, 0, 63.0, 1.0)
      this._buildBanner(sx, 4.2, 62.28, 0, 4.2, 1.45, this.carpetMat)
      this._buildBrazier(sx, 10.6, 60.0, 0.8)
    }
    // Wooden & iron drawbridge spanning the south moat (z: 57 -> 69)
    this._box(0, 0.08, 63, GATEHOUSE.width, 0.42, 12.6, this.woodMat, false)
    this._addFloor(0, 63, GATEHOUSE.width, 12.6, 0.5)
    for (const sx of [-GATEHOUSE.width * 0.5 + 0.2, GATEHOUSE.width * 0.5 - 0.2]) {
      this._box(sx, 0.5, 63, 0.24, 0.9, 12.4, this.darkWoodMat, true)
    }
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
      // Header lintel above doorway so opening is unobstructed!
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

      if (r.id === 'barracks') {
        // Cut a real walkable stairwell opening through Barracks floor descending to Dungeon!
        const ds = DUNGEON_STAIR
        const slabs = [
          // East main section
          [ds.x1, r.x1, r.z0, r.z1],
          // West thin margin
          [r.x0, ds.x0, r.z0, r.z1],
          // South entry apron leading to stairs
          [ds.x0, ds.x1, ds.z1, r.z1],
          // North margin behind stairwell
          [ds.x0, ds.x1, r.z0, ds.z0],
        ]
        for (const [ax0, ax1, az0, az1] of slabs) {
          this._box((ax0 + ax1) * 0.5, 0, (az0 + az1) * 0.5, ax1 - ax0, r.floorY, az1 - az0, this.floorMat, false)
          this._addFloor((ax0 + ax1) * 0.5, (az0 + az1) * 0.5, ax1 - ax0, az1 - az0, r.floorY)
        }
      } else {
        this._box(cx, 0, cz, w, r.floorY, d, this.floorMat, false)
        this._addFloor(cx, cz, w, d, r.floorY)
      }

      if(r.id!=='throne')this._box(cx,r.floorY+r.h-.24,cz,w+.3,.24,d+.3,this.darkMat,false)
      // Structural walls split cleanly around all connected DOORS openings
      const wt = 0.65
      this._wallWithDoors('x', r.z0, r.x0, r.x1, r.floorY, r.h, wt)
      this._wallWithDoors('x', r.z1, r.x0, r.x1, r.floorY, r.h, wt)
      this._wallWithDoors('z', r.x0, r.z0, r.z1, r.floorY, r.h, wt)
      this._wallWithDoors('z', r.x1, r.z0, r.z1, r.floorY, r.h, wt)

      // Interior room furnishings (all doorways kept 100% clear!)
      if (r.id === 'throne') this._furnishThroneHall(r)
      else if (r.id === 'barracks') this._furnishBarracks(r)
      else if (r.id === 'mess') this._furnishMessHall(r)
      else if (r.id === 'armory') this._furnishArmory(r)
      else if (r.id === 'forge') this._furnishForge(r)
      else if (r.id === 'library') this._furnishLibrary(r)
      else if (r.id === 'study') this._furnishSecretStudy(r)
      else if (r.id === 'vault') this._furnishTreasuryVault(r)
      else if (r.id === 'guest') this._furnishGuestRoom(r)
    }
  }

  _furnishThroneHall(r) {
    const fy = r.floorY
    // Grand crimson runner carpet (shifted slightly clear of secret door at north end)
    this._box(0, fy + 0.02, -10.5, 4.8, 0.05, 36.5, this.carpetMat, false)
    this._box(0, fy + 0.03, -10.5, 3.6, 0.05, 35.5, this.carpetMat, false)
    this._addFloor(0,-10.5,4.8,36.5,fy+.08)
    // Raised royal dais shifted forward to z=-32.2 so secret passage behind leads to throne_study (0, -38)!
    this._box(0, fy, -32.2, 8.6, 1.1, 5.2, this.darkMat, false)
    this._addFloor(0, -32.2, 8.6, 5.2, fy + 1.1)
    // Front walk-up steps to dais
    this._box(0, fy, -29.0, 5.2, 0.36, 1.2, this.stoneMat, false)
    this._addFloor(0, -29.0, 5.2, 1.2, fy + 0.36)
    this._box(0, fy, -29.9, 5.2, 0.72, 1.0, this.stoneMat, false)
    this._addFloor(0, -29.9, 5.2, 1.0, fy + 0.72)
    // Golden Royal Throne
    this._box(0, fy + 1.1, -33.2, 1.48, 2.1, 0.36, this.goldMat)
    this._box(0, fy + 3.14, -33.2, .89, .36, 0.45, this.rubyMat, false)
    this._box(0, fy + 1.1, -32.56, 1.34, .53, 1.14, this.carpetMat)
    for (const sx of [-.68, .68]) this._box(sx, fy + 1.1, -32.56, .18, .84, 1.14, this.goldMat)
    // 6 marble pillars + warm glowing torch sconces + hanging royal banners
    for (const px of [-7.8, 7.8]) {
      for (const pz of [-24, -12, 0]) {
        this._cyl(px, fy, pz, 0.65, 0.74, r.h, this.stoneMat, 12)
        this.grid.add([px - 0.72, fy, pz - 0.72, px + 0.72, fy + r.h, pz + 0.72])
        this._buildWallSconce(px + (px < 0 ? 0.85 : -0.85), fy + 3.2, pz, px < 0 ? 1 : -1, 0)
        this._buildBanner(px + (px < 0 ? 0.8 : -0.8), fy + 5.2, pz, px < 0 ? Math.PI * 0.5 : -Math.PI * 0.5, 4.0, 1.25, pz === -12 ? this.blueMat : this.carpetMat)
      }
    }
    // 4 flanking golden braziers
    for (const [bx, bz] of [[-5.6, -28.0], [5.6, -28.0], [-4.5, 5.2], [4.5, 5.2]]) {
      this._buildBrazier(bx, fy, bz, 0.92)
    }
  }

  _furnishBarracks(r) {
    const fy = r.floorY
    // 4 cozy guard bunk beds along east wall (leaving wide clear path to throne_w at z=-4)
    for (const bz of [4.2, 0.2, -9.2, -13.2]) {
      const bx = -16.8
      // Frame & corner posts
      this._box(bx, fy, bz, 3.0, 0.48, 1.65, this.darkWoodMat, true)
      for (const [px, pz] of [[-1.4, -0.75], [1.4, -0.75], [-1.4, 0.75], [1.4, 0.75]]) {
        this._box(bx + px, fy, bz + pz, 0.16, 2.2, 0.16, this.darkWoodMat, false)
      }
      // Lower & upper mattresses, blankets & pillows
      this._box(bx, fy + 0.48, bz, 2.75, 0.24, 1.45, this.linenMat, false)
      this._box(bx - 0.35, fy + 0.72, bz, 1.9, 0.08, 1.42, this.blueMat, false)
      this._box(bx + 0.95, fy + 0.72, bz, 0.55, 0.16, 0.95, this.linenMat, false)
      this._box(bx, fy + 1.55, bz, 2.85, 0.16, 1.55, this.woodMat, false)
      this._box(bx, fy + 1.71, bz, 2.65, 0.22, 1.42, this.linenMat, false)
      this._box(bx - 0.35, fy + 1.93, bz, 1.85, 0.08, 1.4, this.carpetMat, false)
      // Footlocker chest at foot of bed
      this._buildChest(bx - 2.35, fy, bz, Math.PI * 0.5)
    }
    // Guard duty table & stools near south-central area (clear of barracks_s at x=-27, z=8)
    this._box(-22.2, fy + 0.72, 2.2, 2.4, 0.14, 1.4, this.woodMat, true)
    for (const [lx, lz] of [[-23.2, 1.7], [-21.2, 1.7], [-23.2, 2.7], [-21.2, 2.7]]) {
      this._box(lx, fy, lz, 0.18, 0.72, 0.18, this.darkWoodMat, false)
    }
    this._box(-22.2, fy + 0.86, 2.2, 0.65, 0.05, 0.5, this.linenMat, false)
    this._box(-21.5, fy + 0.86, 2.2, 0.18, 0.3, 0.18, this.torchMat, false)
    // Weapon rack along north-west wall (clear of barracks_mess at x=-27, z=-16)
    this._buildWeaponRack(-32.2, fy, -14.8, 0)
    // Torch sconces flanking the dungeon stairwell descent
    this._buildBrazier(-38.8, fy, 4.9, 0.75)
    this._buildBrazier(-34.2, fy, 4.9, 0.75)
    this._buildWallSconce(-14.6, fy + 2.8, 3.0, -1, 0)
    this._buildWallSconce(-14.6, fy + 2.8, -11.0, -1, 0)
  }

  _furnishMessHall(r) {
    const fy = r.floorY
    // Two grand royal banquet tables flanking clear central N-S aisle (x=-27)
    this._buildBanquetTable(-34.2, fy, -27.0, 12.0)
    this._buildBanquetTable(-19.8, fy, -27.0, 12.0)
    // Overhead iron ring chandeliers (emissive candles only — zero PointLights)
    for (const cx of [-34.2, -19.8]) {
      this._cyl(cx, fy + 4.4, -27.0, 0.08, 0.08, 1.4, this.ironMat, 6, false)
      this._box(cx, fy + 4.3, -27.0, 2.4, 0.14, 0.2, this.ironMat, false)
      this._box(cx, fy + 4.3, -27.0, 0.2, 0.14, 2.4, this.ironMat, false)
      for (const [ox, oz] of [[-1.1, 0], [1.1, 0], [0, -1.1], [0, 1.1]]) {
        this._box(cx + ox, fy + 4.44, -27.0 + oz, 0.16, 0.28, 0.16, this.torchMat, false)
      }
    }
    // Ale barrels & serving sideboard along east wall
    for (const bz of [-20.5, -22.1, -32.2, -33.8]) {
      this._cyl(-15.2, fy, bz, 0.56, 0.56, 1.2, this.darkWoodMat, 10)
      this._cyl(-15.2, fy + 0.25, bz, 0.58, 0.58, 0.08, this.ironMat, 10, false)
      this._cyl(-15.2, fy + 0.9, bz, 0.58, 0.58, 0.08, this.ironMat, 10, false)
    }
    // Royal banners on north & south walls
    this._buildBanner(-33.5, fy + 1.8, -37.55, 0, 3.0, 1.1, this.carpetMat)
    this._buildBanner(-20.5, fy + 1.8, -37.55, 0, 3.0, 1.1, this.carpetMat)
    this._buildBrazier(-38.6, fy, -17.5, 0.78)
    this._buildBrazier(-15.4, fy, -17.5, 0.78)
  }

  _furnishArmory(r) {
    const fy = r.floorY
    // Clear central avenue (x=24.5..29.5) and west avenue to throne_e (z=-6.5..-1.5)
    this._box(27.0, fy + 0.02, -4.0, 3.0, 0.04, 21.0, this.blueMat, false)
    // 4 tall weapon racks symmetrically placed
    this._buildWeaponRack(33.2, fy, -10.8, 0)
    this._buildWeaponRack(33.2, fy, 2.8, Math.PI)
    this._buildWeaponRack(20.6, fy, -10.8, 0)
    this._buildWeaponRack(20.6, fy, 2.8, Math.PI)
    // 4 gleaming suits of armor along the east wall
    for (const az of [-12.0, -6.5, -1.0, 4.5]) {
      this._buildArmorStand(38.2, fy, az, -Math.PI * 0.5)
    }
    // Armorer inspection bench & iron chest
    this._box(33.2, fy + 0.72, -4.0, 2.6, 0.16, 1.5, this.darkWoodMat, true)
    this._box(33.2, fy, -4.0, 2.2, 0.72, 1.1, this.woodMat, false)
    this._box(33.2, fy + 0.88, -4.0, 1.3, 0.08, 0.22, this.ironMat, false)
    this._buildChest(20.6, fy, -13.6, 0)
    this._buildBrazier(24.0, fy, 5.5, 0.8)
    this._buildBrazier(30.0, fy, 5.5, 0.8)
    this._buildBrazier(24.0, fy, -13.5, 0.8)
    this._buildBrazier(30.0, fy, -13.5, 0.8)
  }

  _furnishForge(r) {
    const fy = r.floorY
    // Grand stone smelting furnace hearth against the west wall
    this._box(16.6, fy, -27.0, 4.2, 5.8, 6.2, this.darkMat, true)
    // Glowing molten forge firebox & embers (emissive only, zero PointLights!)
    this._box(18.6, fy + 0.6, -27.0, 0.7, 1.8, 3.6, this.emberMat, false)
    this._box(18.75, fy + 0.75, -27.0, 0.5, 1.3, 2.6, this.torchMat, false)
    this._box(16.6, fy + 5.8, -27.0, 2.0, 1.8, 2.0, this.darkMat, false)
    // Glowing Master Anvil on thick oak stump right in front of the furnace
    this._cyl(21.4, fy, -27.0, 0.58, 0.66, 0.75, this.darkWoodMat, 10)
    this._box(21.4, fy + 0.75, -27.0, 1.35, 0.42, 0.65, this.ironMat, true)
    this._box(22.1, fy + 0.92, -27.0, 0.65, 0.25, 0.36, this.ironMat, false)
    // Red-hot glowing ingot & hammer resting on anvil!
    this._box(21.35, fy + 1.17, -27.0, 0.52, 0.14, 0.24, this.emberMat, false)
    this._box(21.35, fy + 1.24, -27.25, 0.12, 0.12, 0.65, this.woodMat, false)
    // Water quenching trough beside anvil
    this._box(21.4, fy, -23.0, 1.8, 0.85, 1.2, this.darkMat, true)
    this._box(21.4, fy + 0.72, -23.0, 1.45, 0.14, 0.9, this.waterMat, false)
    // Coal bin & iron ore stacks
    this._box(16.8, fy, -34.2, 3.2, 0.9, 2.8, this.darkWoodMat, true)
    this._box(16.8, fy + 0.7, -34.2, 2.7, 0.65, 2.3, this.ironMat, false)
    // Master workbench along east wall + supply crates
    this._box(37.6, fy + 0.78, -27.0, 2.2, 0.18, 7.6, this.woodMat, true)
    this._box(37.6, fy, -27.0, 1.8, 0.78, 7.0, this.darkWoodMat, false)
    this._box(37.6, fy + 0.96, -28.6, 0.85, 0.12, 0.28, this.ironMat, false)
    this._box(37.6, fy + 0.96, -25.2, 0.26, 0.38, 0.26, this.torchMat, false)
    this._buildWeaponRack(18.0, fy, -18.5, 0)
    this._buildBrazier(24.0, fy, -35.8, 0.82)
  }

  _furnishLibrary(r) {
    const fy = r.floorY
    // Tall bookshelves packed with colorful tomes lining the north & west walls
    for (const bx of [-36.2, -31.8, -27.4, -22.8, -18.2, -13.6]) {
      this._buildBookcase(bx, fy, -49.0, 3.6, 0)
    }
    this._buildBookcase(-38.9, fy, -44.0, 4.4, Math.PI * 0.5)
    // Two freestanding bookcases flanking the central aisle (leaving clear sightline to lib_study secret door!)
    this._buildBookcase(-33.8, fy, -43.8, 3.8, Math.PI * 0.5)
    this._buildBookcase(-20.4, fy, -43.8, 3.8, Math.PI * 0.5)
    // Arcane woven rug
    this._box(-26.8, fy + 0.02, -43.8, 8.6, 0.04, 6.2, this.blueMat, false)
    // Cozy scholar reading tables + glowing potion flasks
    for (const [tx, tz] of [[-15.4, -41.4], [-36.0, -40.8]]) {
      this._box(tx, fy + 0.72, tz, 2.5, 0.14, 1.4, this.woodMat, true)
      this._box(tx, fy, tz, 2.1, 0.72, 1.0, this.darkWoodMat, false)
      this._box(tx - 0.55, fy + 0.86, tz, 0.58, 0.08, 0.44, this.linenMat, false)
      this._cyl(tx + 0.55, fy + 0.86, tz + 0.15, 0.12, 0.18, 0.34, this.arcaneMat, 8, false)
      this._cyl(tx + 0.25, fy + 0.86, tz - 0.2, 0.1, 0.15, 0.28, this.emeraldMat, 8, false)
    }
    // Glowing alchemist brass orrery/lamp pedestal near center-north
    this._cyl(-27.0, fy, -46.8, 0.42, 0.56, 1.15, this.darkMat, 10)
    this._box(-27.0, fy + 1.25, -46.8, 0.62, 0.62, 0.62, this.arcaneMat, false, 0.6)
    this._buildBrazier(-11.4, fy, -40.2, 0.72)
  }

  _furnishSecretStudy(r) {
    const fy = r.floorY
    // Keep cross-aisle between lib_study (-9,-44), throne_study (0,-38), study_vault (9,-44) wide open!
    this._box(0, fy + 0.02, -44.0, 12.0, 0.04, 4.4, this.carpetMat, false)
    // Grand north bookshelves
    this._buildBookcase(-5.4, fy, -49.0, 3.8, 0)
    this._buildBookcase(0, fy, -49.0, 3.4, 0)
    this._buildBookcase(5.4, fy, -49.0, 3.8, 0)
    // Arcane scholar writing desk (west-north corner)
    this._box(-4.6, fy + 0.74, -47.1, 2.6, 0.14, 1.35, this.darkWoodMat, true)
    this._box(-4.6, fy, -47.1, 2.2, 0.74, 1.0, this.woodMat, false)
    this._box(-4.9, fy + 0.88, -47.1, 0.65, 0.06, 0.48, this.linenMat, false)
    this._box(-3.8, fy + 0.88, -47.1, 0.24, 0.42, 0.24, this.arcaneMat, false)
    // Glowing crystal oracle orb on brass pedestal (east-north corner)
    this._cyl(4.6, fy, -47.1, 0.44, 0.62, 1.2, this.brassMat, 10)
    this._box(4.6, fy + 1.32, -47.1, 0.68, 0.68, 0.68, this.arcaneMat, false, 0.78)
    // Tall standing floor candelabras in SW & SE corners
    this._buildBrazier(-7.0, fy, -40.0, 0.72)
    this._buildBrazier(7.0, fy, -40.0, 0.72)
  }

  _furnishTreasuryVault(r) {
    const fy = r.floorY
    // Plush dark vault carpet
    this._box(16.5, fy + 0.02, -44.0, 10.5, 0.04, 7.6, this.carpetMat, false)
    // Glittering stepped golden coin piles along east wall
    for (const [px, pz, s] of [[21.4, -44.0, 1.2], [20.6, -47.4, 1.0], [20.6, -40.6, 1.0]]) {
      this._cyl(px, fy, pz, 0.85 * s, 1.65 * s, 0.55 * s, this.goldMat, 10, false)
      this._cyl(px, fy + 0.52 * s, pz, 0.4 * s, 0.92 * s, 0.48 * s, this.goldMat, 10, false)
      this._box(px, fy + 0.96 * s, pz, 0.35 * s, 0.3 * s, 0.35 * s, s > 1.1 ? this.rubyMat : this.emeraldMat, false)
    }
    // 4 Royal Treasure Chests (centerpiece chest open brimming with gold!)
    this._buildChest(16.8, fy, -47.8, 0, true)
    this._buildChest(19.2, fy, -45.6, -Math.PI * 0.5, false)
    this._buildChest(16.8, fy, -40.2, Math.PI, true)
    this._buildChest(14.0, fy, -47.8, 0, false)
    // Gold bullion stacks & jeweled crown relic pedestal
    for (let i = 0; i < 3; i++) {
      this._box(14.0 + i * 0.42, fy + 0.05, -40.5, 0.36, 0.24, 0.72, this.goldMat, false)
      this._box(14.2 + i * 0.42, fy + 0.29, -40.5, 0.36, 0.24, 0.72, this.goldMat, false)
    }
    this._cyl(16.6, fy, -44.0, 0.46, 0.58, 1.1, this.darkMat, 10)
    this._cyl(16.6, fy + 1.1, -44.0, 0.34, 0.28, 0.32, this.goldMat, 8, false)
    this._box(16.6, fy + 1.42, -44.0, 0.28, 0.28, 0.28, this.rubyMat, false, 0.65)
    // Warm golden emissive vault braziers
    this._buildBrazier(11.4, fy, -40.2, 0.75)
    this._buildBrazier(11.4, fy, -47.8, 0.75)
  }

  _furnishGuestRoom(r) {
    const fy = r.floorY
    // Plush woven royal carpet centered in front of the bed
    this._box(31.8, fy + 0.02, -44.0, 6.8, 0.05, 5.4, this.blueMat, false)
    this._box(31.8, fy + 0.03, -44.0, 5.6, 0.05, 4.2, this.carpetMat, false)
    // Grand four-poster Royal Canopy Bed along north-east wall
    const bx = 36.2
    const bz = -45.6
    this._box(bx, fy, bz, 3.2, 0.62, 4.2, this.darkWoodMat, true)
    this._box(bx, fy + 0.62, bz, 2.95, 0.28, 3.9, this.linenMat, false)
    this._box(bx, fy + 0.9, bz + 0.55, 2.9, 0.14, 2.65, this.carpetMat, false)
    this._box(bx - 0.65, fy + 0.9, bz - 1.25, 0.95, 0.22, 0.68, this.goldMat, false)
    this._box(bx + 0.65, fy + 0.9, bz - 1.25, 0.95, 0.22, 0.68, this.goldMat, false)
    for (const [px, pz] of [[-1.55, -2.0], [1.55, -2.0], [-1.55, 2.0], [1.55, 2.0]]) {
      this._box(bx + px, fy, bz + pz, 0.22, 3.5, 0.22, this.darkWoodMat, false)
    }
    this._box(bx, fy + 3.45, bz, 3.35, 0.34, 4.3, this.carpetMat, false)
    this._box(bx, fy + 3.35, bz, 3.42, 0.12, 4.38, this.goldMat, false)
    // Bedside nightstand & glowing candle
    this._box(36.8, fy, -42.0, 1.0, 0.82, 0.95, this.woodMat, false)
    this._box(36.8, fy + 0.82, -42.0, 0.2, 0.36, 0.2, this.torchMat, false)
    // Wardrobe armoire & cozy fireplace along north-west wall
    this._box(26.6, fy, -48.6, 2.8, 3.4, 1.15, this.darkWoodMat, true)
    this._box(30.6, fy, -49.0, 2.8, 2.6, 1.15, this.darkMat, true)
    this._box(30.6, fy + 0.35, -48.4, 1.4, 0.95, 0.35, this.emberMat, false)
    // Reading chair & small tea table against west wall
    this._box(25.8, fy, -43.8, 1.25, 0.6, 1.25, this.carpetMat, false)
    this._box(25.3, fy + 0.6, -43.8, 0.26, 0.95, 1.25, this.darkWoodMat, false)
    this._cyl(27.5, fy, -43.8, 0.56, 0.45, 0.72, this.woodMat, 10)
    this._cyl(27.5, fy + 0.72, -43.8, 0.14, 0.14, 0.28, this.brassMat, 8, false)
    // Foot bench chest at foot of bed
    this._buildChest(33.2, fy, -45.6, -Math.PI * 0.5)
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
        // Open door leaf swung fully clear to the side so player walks straight through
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

  _buildCellBars(x, z0, z1, y, h, doorOpen = false) {
    const mid = (z0 + z1) * 0.5
    const len = z1 - z0
    // Top, middle & bottom iron rails (with door cutout if open)
    if (!doorOpen) {
      this._box(x, y + h - 0.18, mid, 0.18, 0.18, len, this.ironMat, true)
      this._box(x, y + h * 0.48, mid, 0.16, 0.14, len, this.ironMat, false)
      this._box(x, y + 0.08, mid, 0.18, 0.18, len, this.ironMat, false)
      for (let z = z0 + 0.35; z <= z1 - 0.35; z += 0.58) {
        this._box(x, y, z, 0.11, h, 0.11, this.ironMat, true)
      }
    } else {
      // Leave central 1.9m doorway open so player can walk inside the cell!
      const d0 = mid - 0.95
      const d1 = mid + 0.95
      this._box(x, y + h - 0.18, mid, 0.18, 0.18, len, this.ironMat, false)
      for (let z = z0 + 0.3; z < d0; z += 0.56) {
        this._box(x, y, z, 0.11, h, 0.11, this.ironMat, true)
      }
      for (let z = d1 + 0.25; z <= z1 - 0.25; z += 0.56) {
        this._box(x, y, z, 0.11, h, 0.11, this.ironMat, true)
      }
      // Barred iron cell door swung ajar into the corridor
      this._box(x + (x < -27 ? 0.85 : -0.85), y, d0, 1.65, h - 0.25, 0.12, this.ironMat, false)
    }
  }

  _buildDungeonBasement() {
    const d = DUNGEON
    const ds = DUNGEON_STAIR
    const fy = d.floorY
    const cx = (d.x0 + d.x1) * 0.5
    const cz = (d.z0 + d.z1) * 0.5
    const w = d.x1 - d.x0
    const depth = d.z1 - d.z0

    // Main walkable Dungeon Floor (top surface EXACTLY at d.floorY = -5.0)
    this._box(cx, fy - 0.4, cz, w, 0.4, depth, this.darkMat, false)
    this._addFloor(cx, cz, w, depth, fy)

    // Solid Dungeon perimeter stone walls (y: -5.0 -> 0.0) — south wall split around stairwell opening!
    this._box(cx, fy, d.z0, w, 5.0, 0.65, this.darkMat, true)
    this._box(d.x0, fy, cz, 0.65, 5.0, depth, this.darkMat, true)
    this._box(d.x1, fy, cz, 0.65, 5.0, depth, this.darkMat, true)
    this._box((d.x0 + ds.x0) * 0.5, fy, d.z1, ds.x0 - d.x0, 5.0, 0.65, this.darkMat, true)
    this._box((ds.x1 + d.x1) * 0.5, fy, d.z1, d.x1 - ds.x1, 5.0, 0.65, this.darkMat, true)
    // Back wall beneath Barracks stair entrance (y: -5.0 -> 0.2, never blocks entry above y=0.2)
    this._box((ds.x0 + ds.x1) * 0.5, fy, ds.z1+.25, ds.x1 - ds.x0, ds.topY - fy-.4, 0.5, this.darkMat, true)

    // Walkable stone stairwell descending from Barracks (y=0.2, z=4.5) down to Dungeon (y=-5.0, z=-9.5)
    const stairW = ds.x1 - ds.x0
    const stairX = (ds.x0 + ds.x1) * 0.5
    const run = ds.z1 - ds.z0
    const drop = ds.topY - ds.botY
    for (let i = 0; i < ds.steps; i++) {
      const f = (i + 1) / ds.steps
      const topY = ds.topY - f * drop
      const sz = ds.z1 - (i + 0.5) * (run / ds.steps)
      const treadD = run / ds.steps + 0.14
      this._box(stairX, topY - 0.45, sz, stairW - 0.15, 0.45, treadD, this.stoneMat, false)
      this._addFloor(stairX, sz, stairW, treadD + 0.18, topY)
    }
    // Safety stone balustrades along Barracks floor opening (south entrance z=4.5 left 100% open!)
    this._box(ds.x0, ds.topY, (ds.z0 + ds.z1) * 0.5, 0.34, 0.95, run, this.darkMat, true)
    this._box(ds.x1, ds.topY, (ds.z0 + ds.z1) * 0.5, 0.34, 0.95, run, this.darkMat, true)
    this._box(stairX, ds.topY, ds.z0, stairW + 0.34, 0.95, 0.34, this.darkMat, true)
    // Enclosed stone stairwell walls below floor level (east wall stops at z=-6.5 for wide arrival archway)
    this._box(ds.x0, fy, (ds.z0 + ds.z1) * 0.5, 0.34, drop, run, this.darkMat, true)
    this._box(ds.x1, fy, (-6.5 + ds.z1) * 0.5, 0.34, drop, ds.z1 - -6.5, this.darkMat, true)
    // Glowing torches lining the descending subterranean stairwell
    this._buildWallSconce(ds.x1 - 0.25, -0.6, 1.0, -1, 0)
    this._buildWallSconce(ds.x1 - 0.25, -2.5, -4.0, -1, 0)
    this._buildWallSconce(ds.x0 + 0.25, -2.5, -4.0, 1, 0)

    // 6 Dungeon Cells (3 West x:-40..-30, 3 East x:-24..-14) along central corridor x:-30..-24
    const cellBounds = [[-30.0, -23.5], [-23.5, -17.0], [-17.0, -10.5]]
    // Cell dividing walls
    for (const wz of [-23.5, -17.0, -10.5]) {
      this._box(-35.0, fy, wz, 10.0, 4.7, 0.48, this.darkMat, true)
      this._box(-19.0, fy, wz, 10.0, 4.7, 0.48, this.darkMat, true)
    }
    // Iron cell bars + cell interiors (2 cells ajar to explore!)
    cellBounds.forEach(([z0, z1], idx) => {
      const midZ = (z0 + z1) * 0.5
      this._buildCellBars(-30.0, z0, z1, fy, 4.6, idx === 1)
      this._buildCellBars(-24.0, z0, z1, fy, 4.6, idx === 2)
      // Prisoner wooden bunks inside each cell
      this._box(-37.8, fy, midZ, 2.2, 0.48, 1.05, this.darkWoodMat, true)
      this._box(-16.2, fy, midZ, 2.2, 0.48, 1.05, this.darkWoodMat, true)
      this._box(-38.3, fy + 0.48, midZ, 1.1, 0.14, 0.9, this.linenMat, false)
      this._box(-15.7, fy + 0.48, midZ, 1.1, 0.14, 0.9, this.linenMat, false)
    })

    // 8 glowing emissive Dungeon Braziers (ZERO extra PointLights!)
    for (const bz of [-11.5, -18.5, -25.5]) {
      this._buildBrazier(-28.6, fy, bz, 0.72, this.emberMat)
      this._buildBrazier(-25.4, fy, bz, 0.72, this.emberMat)
    }
    // Arrival vestibule braziers flanking stair exit
    this._buildBrazier(-39.0, fy, -8.5, 0.8)
    this._buildBrazier(-33.8, fy, -8.5, 0.8)

    // North escape passage archway hint inside dungeon
    this._box(-27.0, fy, -29.3, 3.6, 3.4, 0.8, this.ironMat, false)
    this._box(-27.0, fy + 1.8, -28.8, 0.5, 0.6, 0.5, this.arcaneMat, false)

    // Exterior escape tunnel exit archway & glowing lantern marker west of moat
    this._box(d.exitX, 0, d.exitZ, 4.5, 3.2, 4.5, this.darkMat)
    this._box(d.exitX + 2.35, 1.4, d.exitZ, 0.35, 0.5, 0.5, this.torchMat, false)
  }

  _buildCourtyardProps() {
    // Royal banners & braziers lining the grand south avenue from gatehouse to throne hall
    for (const bz of [16, 24, 38, 46]) {
      for (const sx of [-5.2, 5.2]) {
        this._buildFlagPole(sx, 0, bz, 4.8, bz === 24 || bz === 38 ? this.blueMat : this.carpetMat)
      }
    }
    for (const bz of [13, 49]) {
      this._buildBrazier(-5.2, 0, bz, 0.8)
      this._buildBrazier(5.2, 0, bz, 0.8)
    }

    // Lush courtyard oak trees (kept clear of spiral stairs, avenues & rooms!)
    for (const [tx, tz, sc] of [
      [-15, 20, 1.1], [-28, 19, 1.25], [-36, 22, 1.0],
      [-16, 42, 1.15], [-30, 41, 1.05], [-36, 36, 0.95],
      [14, 21, 1.05], [16, 42, 1.15],
    ]) {
      this._buildTree(tx, tz, sc)
    }

    // Clipped emerald boxwood hedges framing the garden lawn & fountain square
    for (const [hx, hz, sx, sz] of [
      [-18, 28, 10, 1.25], [-18, 34, 10, 1.25],
      [-32, 28, 8, 1.25], [-32, 34, 8, 1.25],
      [-9, 21, 1.25, 9], [-9, 41, 1.25, 9],
      [9, 21, 1.25, 9], [9, 41, 1.25, 9],
    ]) {
      this._box(hx, 0, hz, sx, 1.25, sz, this.foliageMat, true)
      this._box(hx, 1.15, hz, sx - 0.16, 0.25, sz - 0.16, this.foliageLightMat, false)
    }

    // Colorful garden flower patches
    const fMats = [this.rubyMat, this.goldMat, this.arcaneMat]
    for (let i = 0; i < 6; i++) {
      const fx = -14 - (i % 3) * 7.5
      const fz = i < 3 ? 26.8 : 35.2
      this._box(fx, 0.08, fz, 1.2, 0.24, 0.85, this.foliageLightMat, false)
      this._box(fx - 0.25, 0.28, fz, 0.26, 0.22, 0.26, fMats[i % 3], false)
      this._box(fx + 0.25, 0.28, fz + 0.12, 0.22, 0.2, 0.22, fMats[(i + 1) % 3], false)
    }

    // Stone garden benches facing the fountain
    for (const [bx, bz, rot] of [[-7.2, 31, Math.PI * 0.5], [7.2, 31, -Math.PI * 0.5]]) {
      this._box(bx, 0, bz, 2.4, 0.52, 0.72, this.stoneMat, true, rot)
      this._box(bx, 0.52, bz, 2.6, 0.12, 0.82, this.darkMat, false, rot)
    }

    // Training Yard (SE courtyard — clear of SE spiral stair at (45, 43))
    for (const [dx, dz] of [[31.5, 22.0], [36.5, 22.0], [34.0, 29.0]]) {
      this._cyl(dx, 0, dz, 0.12, 0.16, 2.1, this.darkWoodMat, 8)
      this._box(dx, 1.15, dz, 1.5, 0.18, 0.18, this.woodMat, false)
      this._cyl(dx, 0.9, dz, 0.36, 0.32, 0.95, this.pathMat, 8)
      this._box(dx, 1.95, dz, 0.36, 0.36, 0.36, this.linenMat, false)
    }
    // Archery targets along east side of training yard
    for (const tz of [19.5, 25.0, 30.5]) {
      this._box(42.2, 0, tz, 0.35, 1.9, 0.35, this.darkWoodMat, false)
      this._cyl(41.9, 0.95, tz, 0.72, 0.72, 0.18, this.linenMat, 12, false)
      this._box(41.72, 1.0, tz, 0.14, 0.9, 0.9, this.carpetMat, false)
      this._box(41.68, 1.25, tz, 0.12, 0.4, 0.4, this.goldMat, false)
    }
    this._buildWeaponRack(29.0, 0, 17.5, 0)
  }

  _buildConnectingRoad() {
    // Straight stone road connecting south castle drawbridge (z=-152) to north gate of 31-house village (z=-120)
    this._box(0, 0.02, 84, 7.5, 0.14, 32, this.pathMat, false)
  }

  nearGate(p){
    return Math.abs(p.x-this.origin.x)<3.7 && Math.abs(p.z-this.origin.z-56)<4 && Math.abs(p.y-this.baseY)<3
  }
  toggleGate(p){
    if(this.gateOpen && Math.abs(p.z-this.origin.z-56)<1.2)return false
    this.gateOpen=!this.gateOpen
    this.gate.position.y=this.gateOpen?5.45:0
    this.gateBlock.min.y=this.gateRay[1]=this.gate.position.y
    this.gateBlock.max.y=this.gateRay[4]=this.gate.position.y+5.5
    return true
  }
  belowGround(x,z,feet){
    x-=this.origin.x;z-=this.origin.z
    const ds=DUNGEON_STAIR
    return (x>ds.x0 && x<ds.x1 && z>ds.z0 && z<ds.z1) ||
      (feet<this.baseY-.55 && x>=DUNGEON.x0 && x<=DUNGEON.x1 && z>=DUNGEON.z0 && z<=DUNGEON.z1)
  }
  groundAt(x,z,feet){
    const lx=x-this.origin.x,lz=z-this.origin.z
    if(Math.abs(lx)>88 || lz< -76 || lz>106)return -Infinity
    const level=this.belowGround(x,z,feet)?feet:Math.max(feet,this.baseY)
    return this.baseY+this.solids.height(lx,lz,level-this.baseY)
  }
  slide(from,to,r=.42,h=2.18){
    const o=this.group.position
    if(Math.abs(to.x-o.x)>88 || Math.abs(to.z-o.z)>106)return
    this._start.copy(from).sub(o)
    this._end.copy(to).sub(o)
    this.solids.move(this._start,this._end,r,h)
    to.copy(this._end).add(o)
  }
  collide(p){this.slide(p,p)}

  dispose() {
    this.group.traverse(m=>{if(m.isBatchedMesh||m.isInstancedMesh)m.dispose()})
    this._geometries.forEach((g) => g.dispose())
    this._geoCache.clear()
    this._materials.forEach((m) => m.dispose())
    this.group.removeFromParent()
  }
}
