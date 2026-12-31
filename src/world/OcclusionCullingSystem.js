import * as T from 'three'

const SAFE_NEAR_DIST = 14
const SAFE_NEAR_DIST_SQ = SAFE_NEAR_DIST * SAFE_NEAR_DIST
const MAX_OCCLUDER_DIST = 260
const MAX_OCCLUDER_DIST_SQ = MAX_OCCLUDER_DIST * MAX_OCCLUDER_DIST
const HYSTERESIS_HIDE_FRAMES = 2
const FRUSTUM_PAD = 1.6

/**
 * Fast allocation-free segment-vs-AABB test (Kay-Kajiya slab method).
 * Returns true if segment (ox,oy,oz) -> (ox+dx*maxT, oy+dy*maxT, oz+dz*maxT)
 * hits the box strictly between t=0.02 and t=maxT-0.02.
 */
function segmentHitsAABB(ox, oy, oz, dx, dy, dz, len, minX, minY, minZ, maxX, maxY, maxZ) {
  const tMinLimit = 0.08
  const tMaxLimit = len - 0.15
  if (tMaxLimit <= tMinLimit) return false

  let t0 = tMinLimit
  let t1 = tMaxLimit

  // X slab
  if (Math.abs(dx) < 1e-7) {
    if (ox < minX || ox > maxX) return false
  } else {
    const inv = 1 / dx
    let a = (minX - ox) * inv
    let b = (maxX - ox) * inv
    if (a > b) {
      const tmp = a
      a = b
      b = tmp
    }
    if (a > t0) t0 = a
    if (b < t1) t1 = b
    if (t0 > t1) return false
  }

  // Y slab
  if (Math.abs(dy) < 1e-7) {
    if (oy < minY || oy > maxY) return false
  } else {
    const inv = 1 / dy
    let a = (minY - oy) * inv
    let b = (maxY - oy) * inv
    if (a > b) {
      const tmp = a
      a = b
      b = tmp
    }
    if (a > t0) t0 = a
    if (b < t1) t1 = b
    if (t0 > t1) return false
  }

  // Z slab
  if (Math.abs(dz) < 1e-7) {
    if (oz < minZ || oz > maxZ) return false
  } else {
    const inv = 1 / dz
    let a = (minZ - oz) * inv
    let b = (maxZ - oz) * inv
    if (a > b) {
      const tmp = a
      a = b
      b = tmp
    }
    if (a > t0) t0 = a
    if (b < t1) t1 = b
    if (t0 > t1) return false
  }

  return t1 >= t0
}

/**
 * Proper CPU Conservative Occlusion Culling System for Three.js r180:
 *  - Stage 1: Exact view-frustum culling (THREE.Frustum with safe padding)
 *  - Stage 2: Conservative multi-point ray-vs-AABB occluder testing against solid
 *    buildings, castle walls, and large opaque terrain/structure blockers
 *  - Zero per-frame GC allocations, zero WebGL occlusion-query pipeline stalls
 *  - Anti-flicker hysteresis (instant reveal, 2-frame hide debounce)
 *  - Tracks ONLY objects it hid (`weHid`) so InteriorZoneManager, ChunkManager,
 *    and dead/culled actors are never accidentally re-shown or permanently hidden
 */
export class OcclusionCullingSystem {
  constructor(options = {}) {
    this.enabled = options.enabled !== false
    this.safeNearDist = options.safeNearDist ?? SAFE_NEAR_DIST
    this.safeNearDistSq = this.safeNearDist * this.safeNearDist
    this.hideFrames = options.hideFrames ?? HYSTERESIS_HIDE_FRAMES
    this.updateEvery = Math.max(1, Math.floor(options.updateEvery ?? 2))

    this.occluders = [] // Array<{ minX, minY, minZ, maxX, maxY, maxZ, cx, cy, cz, halfW, halfH, halfD, tag }>
    this.targets = []   // Array<{ obj, radius, height, offsetY, isAlive, checkNear, occlude, occludedStreak, weHid, cachedReason, tag }>

    // Pre-allocated scratch buffers (strictly zero GC per frame)
    this._projScreen = new T.Matrix4()
    this._frustum = new T.Frustum()
    this._sphere = new T.Sphere()
    this._nearOccluders = []
    this._cachedHidden = []
    this._cacheValid = false
    this._frameIndex = 0
    this._lastCamX = 1e9
    this._lastCamY = 1e9
    this._lastCamZ = 1e9
    this._lastVisible = 0
    this._lastOccludersCount = 0
    this._samplePts = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ]

    this._stats = {
      enabled: this.enabled,
      total: 0,
      visible: 0,
      frustumCulled: 0,
      wallOccluded: 0,
      occluders: 0,
      ms: 0,
    }
  }

  /**
   * Registers a solid opaque AABB occluder (buildings, castle walls, large rocks).
   * Shrinks bounds slightly inward (0.18m) so thin edges/doorframes never falsely hide objects.
   */
  addOccluderBox(minX, minY, minZ, maxX, maxY, maxZ, tag = 'box') {
    const shrink = 0.18
    const x0 = minX + shrink
    const z0 = minZ + shrink
    const x1 = maxX - shrink
    const z1 = maxZ - shrink
    const y0 = minY
    const y1 = maxY - 0.1
    if (x1 - x0 < 2.2 || z1 - z0 < 2.2 || y1 - y0 < 2.2) return null
    const occ = {
      minX: x0,
      minY: y0,
      minZ: z0,
      maxX: x1,
      maxY: y1,
      maxZ: z1,
      cx: (x0 + x1) * 0.5,
      cy: (y0 + y1) * 0.5,
      cz: (z0 + z1) * 0.5,
      tag,
    }
    this.occluders.push(occ)
    return occ
  }

  addOccluderFromBox3(box, tag = 'block') {
    if (!box?.min || !box?.max) return null
    return this.addOccluderBox(box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z, tag)
  }

  /**
   * Auto-builds solid building occluders from regional houses (`game.houses`),
   * `westVillage` houses, Castle outer walls, and large solid `blocks`.
   */
  populateFromWorld(game) {
    if (!game) return

    // 1. Regional enterable houses (Firstia, Aetherwind, Tidewatch)
    for (const h of game.houses || []) {
      const p = h?.worldPos || h?.root?.position
      const fp = h?.footprint
      if (!p || !fp) continue
      const ang = h.root?.rotation?.y || 0
      const ca = Math.abs(Math.cos(ang))
      const sa = Math.abs(Math.sin(ang))
      const w = fp[0] || 6
      const d = fp[1] || 6
      const hx = (w * ca + d * sa) * 0.5
      const hz = (d * ca + w * sa) * 0.5
      const height = h.style === 'townhouse' ? 6.1 : h.style === 'manor' ? 4.5 : 3.4
      this.addOccluderBox(p.x - hx, p.y, p.z - hz, p.x + hx, p.y + height, p.z + hz, 'house')
    }

    // 1b. West Village 31-house block occluders (translated by westVillage.group.position)
    const wv = game.westVillage
    const wvp = wv?.group?.position
    if (wv?.houses && wvp) {
      for (const h of wv.houses) {
        const b = h?.data?.bounds
        if (!b) continue
        const height = h.data.mine ? 5.8 : h.upper ? 5.4 : 3.2
        this.addOccluderBox(
          wvp.x + b[0],
          wvp.y + 0.15,
          wvp.z + b[1],
          wvp.x + b[2],
          wvp.y + 0.15 + height,
          wvp.z + b[3],
          'west_house',
        )
      }
    }

    // 2. Castle Stage 1 outer keep walls (around castle origin)
    const co = game.castle?.origin
    if (co) {
      const oy = co.y ?? 2
      // 4 massive outer bastion curtain walls enclosing (-52..+52, -57..+57)
      this.addOccluderBox(co.x - 52, oy, co.z - 57, co.x + 52, oy + 11, co.z - 51, 'castle_wall')
      this.addOccluderBox(co.x - 52, oy, co.z + 51, co.x - 8, oy + 11, co.z + 57, 'castle_wall')
      this.addOccluderBox(co.x + 8, oy, co.z + 51, co.x + 52, oy + 11, co.z + 57, 'castle_wall')
      this.addOccluderBox(co.x - 52, oy, co.z - 51, co.x - 46, oy + 11, co.z + 51, 'castle_wall')
      this.addOccluderBox(co.x + 46, oy, co.z - 51, co.x + 52, oy + 11, co.z + 51, 'castle_wall')
    }

    // 3. Large solid static blocks (opaque buildings/pillars/cliffs only, skip trees/fences)
    for (const b of game.blocks || []) {
      if (!b || b.treeRadius) continue
      const dx = b.max.x - b.min.x
      const dy = b.max.y - b.min.y
      const dz = b.max.z - b.min.z
      if (dx >= 4.0 && dz >= 4.0 && dy >= 3.2) {
        this.addOccluderFromBox3(b, 'block')
      }
    }

    this._stats.occluders = this.occluders.length
  }

  /**
   * Registers a cullable world object/actor/prop group.
   * Safe for dynamically spawned or toggled objects because we never override
   * an object that was already hidden externally (unless WE hid it).
   */
  registerTarget(obj, { radius = 2.0, height = 2.4, offsetY = 1.1, isAlive = null, occlude = true, tag = 'prop' } = {}) {
    if (!obj) return null
    const entry = {
      obj,
      radius,
      height,
      offsetY,
      isAlive,
      occlude,
      occludedStreak: 0,
      weHid: false,
      cachedReason: 0,
      tag,
    }
    this.targets.push(entry)
    this._cacheValid = false
    return entry
  }

  registerWorldTargets(game) {
    if (!game) return
    for (const h of game.houses || []) {
      if (h?.root) {
        const w = h.footprint?.[0] ?? 7
        const d = h.footprint?.[1] ?? 7
        this.registerTarget(h.root, {
          radius: Math.max(w, d) * 0.72 + 1.5,
          height: 7.0,
          offsetY: 2.8,
          occlude: false, // houses act as occluders themselves; frustum cull only so walls stay solid
          tag: 'house',
        })
      }
    }
    for (const c of game.crowd || []) {
      if (c?.root) {
        this.registerTarget(c.root, {
          radius: 1.2,
          height: 2.0,
          offsetY: 1.0,
          isAlive: () => c.alive !== false,
          tag: 'npc',
        })
      }
    }
    for (const it of game.fx?.items || []) {
      if (it?.p) {
        this.registerTarget(it.p, {
          radius: 1.6,
          height: 1.8,
          offsetY: 0.9,
          isAlive: () => !it.broken,
          tag: 'crate',
        })
      }
    }
    for (const r of game.rides || []) {
      if (r?.root) {
        this.registerTarget(r.root, { radius: 2.8, height: 2.4, offsetY: 1.2, tag: 'ride' })
      }
    }
    for (const c of game.cars || []) {
      if (c?.p) {
        this.registerTarget(c.p, { radius: 3.4, height: 2.2, offsetY: 1.0, tag: 'traffic' })
      }
    }
    for (const v of game.vehicleFleet?.vehicles || []) {
      if (v?.group) {
        this.registerTarget(v.group, { radius: 3.4, height: 2.2, offsetY: 1.0, tag: 'fleet' })
      }
    }
    for (const e of game.enemies || []) {
      if (e?.root) {
        this.registerTarget(e.root, {
          radius: 2.8,
          height: 4.5,
          offsetY: 2.2,
          isAlive: () => e.alive !== false && e.hp > 0,
          tag: 'enemy',
        })
      }
    }
    for (const s of game.armyPatrol?.soldiers || []) {
      if (s?.root) {
        this.registerTarget(s.root, {
          radius: 1.2,
          height: 2.1,
          offsetY: 1.0,
          isAlive: () => s.alive !== false,
          tag: 'soldier',
        })
      }
    }
  }

  _restoreAllWeHid() {
    this._cachedHidden.length = 0
    this._cacheValid = false
    this._frameIndex = 0
    for (let i = 0; i < this.targets.length; i++) {
      const t = this.targets[i]
      if (t.weHid) {
        t.weHid = false
        t.occludedStreak = 0
        t.cachedReason = 0
        if (!t.isAlive || t.isAlive()) t.obj.visible = true
      }
    }
  }

  /**
   * Restores only the targets hidden during the current render pass WITHOUT
   * clearing `occludedStreak` or the frame-throttled hidden cache, so
   * AI/cullers/InteriorZoneManager see clean visibility between frames while
   * anti-flicker hysteresis and skipped-frame caching stay intact.
   */
  restoreFrame() {
    for (let i = 0; i < this.targets.length; i++) {
      const t = this.targets[i]
      if (t.weHid) {
        t.weHid = false
        if (!t.isAlive || t.isAlive()) t.obj.visible = true
      }
    }
  }

  setEnabled(enabled) {
    const next = !!enabled
    if (this.enabled === next) return
    this.enabled = next
    this._stats.enabled = next
    this._cachedHidden.length = 0
    this._cacheValid = false
    this._frameIndex = 0
    if (!next) this._restoreAllWeHid()
  }

  /**
   * Tests whether ALL 5 conservative sample points of a target are strictly
   * blocked behind at least one nearby solid occluder box.
   */
  _isOccludedByWalls(camX, camY, camZ, tx, ty, tz, r, h) {
    const nOcc = this._nearOccluders.length
    if (nOcc === 0) return false

    const pts = this._samplePts
    pts[0][0] = tx;     pts[0][1] = ty;           pts[0][2] = tz
    pts[1][0] = tx - r; pts[1][1] = ty + h * 0.4; pts[1][2] = tz
    pts[2][0] = tx + r; pts[2][1] = ty + h * 0.4; pts[2][2] = tz
    pts[3][0] = tx;     pts[3][1] = ty + h * 0.4; pts[3][2] = tz - r
    pts[4][0] = tx;     pts[4][1] = ty + h * 0.4; pts[4][2] = tz + r

    for (let p = 0; p < 5; p++) {
      const sx = pts[p][0]
      const sy = pts[p][1]
      const sz = pts[p][2]
      const vx = sx - camX
      const vy = sy - camY
      const vz = sz - camZ
      const len = Math.hypot(vx, vy, vz)
      if (len < 1.0) return false
      const invL = 1 / len
      const dx = vx * invL
      const dy = vy * invL
      const dz = vz * invL

      let blocked = false
      for (let i = 0; i < nOcc; i++) {
        const o = this._nearOccluders[i]
        // Skip occluder if the sample point itself is inside it (e.g. actor inside own house!)
        if (sx >= o.minX && sx <= o.maxX && sy >= o.minY && sy <= o.maxY && sz >= o.minZ && sz <= o.maxZ) {
          continue
        }
        if (segmentHitsAABB(camX, camY, camZ, dx, dy, dz, len, o.minX, o.minY, o.minZ, o.maxX, o.maxY, o.maxZ)) {
          blocked = true
          break
        }
      }
      // Conservative rule: if ANY sample point is visible, target is NOT occluded
      if (!blocked) return false
    }
    return true
  }

  /**
   * Runs one fast occlusion culling pass after `graphics.cull()` & `interiorZones.update()`.
   */
  update(camera, game = null) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const total = this.targets.length
    if (!this.enabled || !camera || game?.inInterior === true) {
      if (game?.inInterior !== true) {
        this._restoreAllWeHid()
      } else {
        this._cachedHidden.length = 0
        this._cacheValid = false
        this._frameIndex = 0
      }
      this._stats.total = total
      this._stats.visible = 0
      this._stats.frustumCulled = 0
      this._stats.wallOccluded = 0
      this._stats.occluders = this.occluders.length
      this._stats.ms = 0
      return this._stats
    }

    const camX = camera.position.x
    const camY = camera.position.y
    const camZ = camera.position.z
    const dcx = camX - this._lastCamX
    const dcy = camY - this._lastCamY
    const dcz = camZ - this._lastCamZ
    const camJumped = dcx * dcx + dcy * dcy + dcz * dcz > 25.0
    const needFull = !this._cacheValid || camJumped || this._frameIndex % this.updateEvery === 0
    this._frameIndex++

    if (!needFull) {
      // Skipped frame: re-hide already-verified hidden entries in O(hidden) (~0.02ms)
      let frustumCulled = 0
      let wallOccluded = 0
      const cached = this._cachedHidden
      for (let i = 0; i < cached.length; i++) {
        const t = cached[i]
        const obj = t.obj
        if (!obj) continue
        if (t.isAlive && !t.isAlive()) {
          t.weHid = false
          t.occludedStreak = 0
          continue
        }
        if (!obj.visible && !t.weHid) {
          t.occludedStreak = 0
          continue
        }
        if (obj.visible) {
          obj.visible = false
          t.weHid = true
        }
        if (t.cachedReason === 1) frustumCulled++
        else wallOccluded++
      }
      const ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0
      this._stats.enabled = true
      this._stats.total = total
      this._stats.visible = this._lastVisible
      this._stats.frustumCulled = frustumCulled
      this._stats.wallOccluded = wallOccluded
      this._stats.occluders = this._lastOccludersCount
      this._stats.ms = Number(ms.toFixed(2))
      return this._stats
    }

    this._lastCamX = camX
    this._lastCamY = camY
    this._lastCamZ = camZ
    this._cachedHidden.length = 0

    camera.updateMatrixWorld()
    this._projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this._frustum.setFromProjectionMatrix(this._projScreen)

    // Pre-collect nearby occluders excluding any box containing the camera itself
    const nearOcc = this._nearOccluders
    nearOcc.length = 0
    for (let i = 0; i < this.occluders.length; i++) {
      const o = this.occluders[i]
      if (camX >= o.minX - 0.5 && camX <= o.maxX + 0.5 && camY >= o.minY - 0.5 && camY <= o.maxY + 0.5 && camZ >= o.minZ - 0.5 && camZ <= o.maxZ + 0.5) {
        continue
      }
      const ox = o.cx - camX
      const oz = o.cz - camZ
      if (ox * ox + oz * oz > MAX_OCCLUDER_DIST_SQ) continue
      nearOcc.push(o)
    }

    let visible = 0
    let frustumCulled = 0
    let wallOccluded = 0
    const sphere = this._sphere

    for (let i = 0; i < total; i++) {
      const t = this.targets[i]
      const obj = t.obj
      if (!obj) continue

      // Never override dead/broken/externally hidden objects
      if (t.isAlive && !t.isAlive()) {
        t.weHid = false
        t.occludedStreak = 0
        t.cachedReason = 0
        continue
      }
      if (!obj.visible && !t.weHid) {
        t.occludedStreak = 0
        t.cachedReason = 0
        continue
      }

      const p = obj.position
      const px = p.x
      const py = p.y + t.offsetY
      const pz = p.z
      const dx = px - camX
      const dy = py - camY
      const dz = pz - camZ
      const dSq = dx * dx + dy * dy + dz * dz

      // Always keep immediate nearby objects visible (zero near-camera popping)
      if (dSq <= this.safeNearDistSq) {
        if (t.weHid) {
          obj.visible = true
          t.weHid = false
        }
        t.occludedStreak = 0
        t.cachedReason = 0
        visible++
        continue
      }

      // Stage 1: Exact view-frustum culling
      sphere.center.set(px, py, pz)
      sphere.radius = t.radius + FRUSTUM_PAD
      let hiddenReason = 0 // 0=visible, 1=frustum, 2=wall
      if (!this._frustum.intersectsSphere(sphere)) {
        hiddenReason = 1
      } else if (t.occlude && nearOcc.length > 0) {
        // Stage 2: Conservative wall/building occlusion test
        if (this._isOccludedByWalls(camX, camY, camZ, px, py, pz, t.radius * 0.65, t.height * 0.5)) {
          hiddenReason = 2
        }
      }

      if (hiddenReason > 0) {
        t.occludedStreak++
        if (t.occludedStreak >= this.hideFrames || t.weHid) {
          if (obj.visible) {
            obj.visible = false
            t.weHid = true
          }
          t.cachedReason = hiddenReason
          this._cachedHidden.push(t)
          if (hiddenReason === 1) frustumCulled++
          else wallOccluded++
        } else {
          t.cachedReason = 0
          visible++
        }
      } else {
        // Instant reveal when entering view/clearing occluder
        t.occludedStreak = 0
        t.cachedReason = 0
        if (t.weHid) {
          obj.visible = true
          t.weHid = false
        }
        visible++
      }
    }

    this._lastVisible = visible
    this._lastOccludersCount = nearOcc.length
    this._cacheValid = true

    const ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0
    this._stats.enabled = true
    this._stats.total = total
    this._stats.visible = visible
    this._stats.frustumCulled = frustumCulled
    this._stats.wallOccluded = wallOccluded
    this._stats.occluders = nearOcc.length
    this._stats.ms = Number(ms.toFixed(2))
    return this._stats
  }

  getStats() {
    return { ...this._stats }
  }

  dispose() {
    this._restoreAllWeHid()
    this.occluders.length = 0
    this.targets.length = 0
  }
}
