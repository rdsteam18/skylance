import * as T from 'three'

function countTrianglesInObject(obj) {
  let tris = 0
  obj.traverse((n) => {
    if (!n.isMesh || !n.geometry) return
    const g = n.geometry
    const base = g.index ? g.index.count / 3 : (g.attributes?.position?.count || 0) / 3
    tris += n.isInstancedMesh ? base * (n.count || 0) : base
  })
  return Math.round(tris)
}

function avgHexColor(obj, fallback = 0x8b867a) {
  let r = 0
  let g = 0
  let b = 0
  let n = 0
  obj.traverse((node) => {
    if (!node.isMesh || !node.material?.color) return
    r += node.material.color.r
    g += node.material.color.g
    b += node.material.color.b
    n++
  })
  if (n === 0) return fallback
  const col = new T.Color(r / n, g / n, b / n)
  return col.getHex()
}

/**
 * Automatic Distance LOD System (Item #6):
 *  - Builds a genuine lighter low-poly replacement mesh (12 tris box / 20 tris poly)
 *    for distant buildings, vehicles, rides, and props beyond `switchDist`.
 *  - Swaps high-poly group out & low-poly proxy in based on camera distance.
 *  - Tracks EXACT triangle counts BEFORE LOD (full high-poly) vs AFTER LOD (active rendered).
 *  - Uses render-scope `restoreFrame()` so other visibility systems stay clean.
 */
export class LODSystem {
  constructor(scene, { switchDist = 52, enabled = true, updateEvery = 3 } = {}) {
    this.scene = scene
    this.switchDist = switchDist
    this.switchDistSq = switchDist * switchDist
    this.enabled = enabled
    this.updateEvery = Math.max(1, Math.floor(updateEvery))
    this.entries = [] // { high, low, highTris, lowTris, x, y, z, radius, active }
    this.proxyGroup = new T.Group()
    this.proxyGroup.name = 'LODProxies'
    this.scene?.add(this.proxyGroup)

    this._unitBoxGeo = new T.BoxGeometry(1, 1, 1) // 12 triangles exact
    this._unitCylGeo = new T.CylinderGeometry(0.5, 0.5, 1, 6, 1) // 24 triangles exact
    this._tmpBox = new T.Box3()
    this._tmpSize = new T.Vector3()
    this._tmpCenter = new T.Vector3()
    this._swapped = []
    this._cachedSwapped = []
    this._cacheValid = false
    this._frameIndex = 0
    this._lastCamX = 1e9
    this._lastCamY = 1e9
    this._lastCamZ = 1e9
    this._cachedHighCount = 0
    this._cachedTrisBefore = 0
    this._cachedTrisAfter = 0

    this._stats = {
      enabled: this.enabled,
      entries: 0,
      usingLow: 0,
      usingHigh: 0,
      trianglesBefore: 0,
      trianglesAfter: 0,
      trianglesSaved: 0,
      savedPercent: 0,
    }
  }

  register(highObj, { switchDist = this.switchDist, shape = 'box', tag = 'prop' } = {}) {
    if (!highObj) return null
    const highTris = countTrianglesInObject(highObj)
    if (highTris < 60) return null // Skip already ultra-lightweight objects

    highObj.updateMatrixWorld(true)
    this._tmpBox.setFromObject(highObj)
    if (this._tmpBox.isEmpty()) return null
    this._tmpBox.getSize(this._tmpSize)
    this._tmpBox.getCenter(this._tmpCenter)

    const sx = Math.max(0.8, this._tmpSize.x * 0.92)
    const sy = Math.max(0.8, this._tmpSize.y * 0.92)
    const sz = Math.max(0.8, this._tmpSize.z * 0.92)

    const mat = new T.MeshLambertMaterial({ color: avgHexColor(highObj) })
    const geo = shape === 'cyl' ? this._unitCylGeo : this._unitBoxGeo
    const low = new T.Mesh(geo, mat)
    low.scale.set(sx, sy, sz)
    low.position.copy(this._tmpCenter)
    low.visible = false
    low.castShadow = false
    low.receiveShadow = false
    low.userData.isLODProxy = true
    this.proxyGroup.add(low)

    const lowTris = countTrianglesInObject(low)
    const entry = {
      high: highObj,
      low,
      highTris,
      lowTris,
      distSq: switchDist * switchDist,
      cx: this._tmpCenter.x,
      cy: this._tmpCenter.y,
      cz: this._tmpCenter.z,
      tag,
    }
    this.entries.push(entry)
    this._cacheValid = false
    return entry
  }

  registerWorld(game, { isMobile = false } = {}) {
    if (!game) return 0
    const houseDist = isMobile ? 42 : 68
    const vehicleDist = isMobile ? 34 : 52

    for (const h of game.houses || []) {
      if (h?.root) this.register(h.root, { switchDist: houseDist, shape: 'box', tag: 'house' })
    }
    for (const v of game.vehicleFleet?.vehicles || []) {
      if (v?.group) this.register(v.group, { switchDist: vehicleDist, shape: 'box', tag: 'fleet' })
    }
    for (const r of game.rides || []) {
      if (r?.root) this.register(r.root, { switchDist: vehicleDist, shape: 'box', tag: 'ride' })
    }
    for (const c of game.cars || []) {
      if (c?.p) this.register(c.p, { switchDist: vehicleDist, shape: 'box', tag: 'car' })
    }
    if (game.westVillage?.houses) {
      for (const h of game.westVillage.houses) {
        if (h?.roof) {
          this.register(h.roof, { switchDist: houseDist + 10, shape: 'box', tag: 'west_roof' })
        }
      }
    }
    this._stats.entries = this.entries.length
    return this.entries.length
  }

  update(camera, game = null) {
    this._swapped.length = 0
    const n = this.entries.length

    if (!this.enabled || !camera || game?.inInterior === true) {
      this._cacheValid = false
      this._cachedSwapped.length = 0
      this._frameIndex = 0
      let trisBefore = 0
      let trisAfter = 0
      let usingHigh = 0
      for (let i = 0; i < n; i++) {
        const e = this.entries[i]
        e.low.visible = false
        if (e.high.visible) {
          trisBefore += e.highTris
          trisAfter += e.highTris
          usingHigh++
        }
      }
      this._stats.enabled = this.enabled
      this._stats.entries = n
      this._stats.usingLow = 0
      this._stats.usingHigh = usingHigh
      this._stats.trianglesBefore = trisBefore
      this._stats.trianglesAfter = trisAfter
      this._stats.trianglesSaved = 0
      this._stats.savedPercent = 0
      return this._stats
    }

    const camX = camera.position.x
    const camY = camera.position.y
    const camZ = camera.position.z

    const dcx = camX - this._lastCamX
    const dcy = camY - this._lastCamY
    const dcz = camZ - this._lastCamZ
    const camMovedFar = dcx * dcx + dcy * dcy + dcz * dcz > 3.5 * 3.5
    const needFull = !this._cacheValid || camMovedFar || this._frameIndex % this.updateEvery === 0
    this._frameIndex++

    if (!needFull) {
      // Skipped frame: re-apply cached swapped low-poly entries in O(swapped) (~0.01ms)
      let usingLow = 0
      let trisBefore = this._cachedTrisBefore
      let trisAfter = this._cachedTrisAfter
      const cached = this._cachedSwapped
      for (let i = 0; i < cached.length; i++) {
        const e = cached[i]
        if (!e.high || !e.high.visible) {
          if (e.low) e.low.visible = false
          trisBefore -= e.highTris
          trisAfter -= e.lowTris
          continue
        }
        e.high.visible = false
        e.low.visible = true
        this._swapped.push(e)
        usingLow++
      }
      if (trisBefore < 0) trisBefore = 0
      if (trisAfter < 0) trisAfter = 0
      const saved = Math.max(0, trisBefore - trisAfter)
      this._stats.enabled = true
      this._stats.entries = n
      this._stats.usingLow = usingLow
      this._stats.usingHigh = this._cachedHighCount
      this._stats.trianglesBefore = trisBefore
      this._stats.trianglesAfter = trisAfter
      this._stats.trianglesSaved = saved
      this._stats.savedPercent = trisBefore > 0 ? Math.round((saved / trisBefore) * 100) : 0
      return this._stats
    }

    let trisBefore = 0
    let trisAfter = 0
    let usingLow = 0
    let usingHigh = 0
    this._cachedSwapped.length = 0
    this._lastCamX = camX
    this._lastCamY = camY
    this._lastCamZ = camZ

    for (let i = 0; i < n; i++) {
      const e = this.entries[i]
      if (!e.high.visible) {
        e.low.visible = false
        continue
      }
      trisBefore += e.highTris

      // Dynamic objects (rides, cars) track live position
      const px = e.high.position ? e.high.position.x : e.cx
      const py = e.high.position ? e.high.position.y : e.cy
      const pz = e.high.position ? e.high.position.z : e.cz
      const useStaticCenter = e.tag === 'house' || e.tag === 'west_roof'
      const tx = useStaticCenter ? e.cx : px
      const ty = useStaticCenter ? e.cy : py + 1.0
      const tz = useStaticCenter ? e.cz : pz

      const dx = tx - camX
      const dy = ty - camY
      const dz = tz - camZ
      if (dx * dx + dy * dy + dz * dz > e.distSq) {
        if (!useStaticCenter) {
          e.low.position.set(tx, ty, tz)
        }
        this._swapped.push(e)
        this._cachedSwapped.push(e)
        e.high.visible = false
        e.low.visible = true
        trisAfter += e.lowTris
        usingLow++
      } else {
        e.low.visible = false
        trisAfter += e.highTris
        usingHigh++
      }
    }

    this._cachedHighCount = usingHigh
    this._cachedTrisBefore = trisBefore
    this._cachedTrisAfter = trisAfter
    this._cacheValid = true

    const saved = Math.max(0, trisBefore - trisAfter)
    this._stats.enabled = true
    this._stats.entries = n
    this._stats.usingLow = usingLow
    this._stats.usingHigh = usingHigh
    this._stats.trianglesBefore = trisBefore
    this._stats.trianglesAfter = trisAfter
    this._stats.trianglesSaved = saved
    this._stats.savedPercent = trisBefore > 0 ? Math.round((saved / trisBefore) * 100) : 0
    return this._stats
  }

  restoreFrame() {
    for (let i = 0; i < this._swapped.length; i++) {
      const e = this._swapped[i]
      e.high.visible = true
      e.low.visible = false
    }
    this._swapped.length = 0
  }

  setEnabled(on) {
    this.enabled = !!on
    this._stats.enabled = this.enabled
    if (!this.enabled) {
      this._cacheValid = false
      this._cachedSwapped.length = 0
      this._frameIndex = 0
      this.restoreFrame()
    }
  }

  getStats() {
    return { ...this._stats }
  }

  dispose() {
    this._cacheValid = false
    this._cachedSwapped.length = 0
    this._frameIndex = 0
    this.restoreFrame()
    for (let i = 0; i < this.entries.length; i++) {
      this.entries[i].low.material?.dispose?.()
    }
    this.entries.length = 0
    this._unitBoxGeo.dispose()
    this._unitCylGeo.dispose()
    this.proxyGroup.removeFromParent()
  }
}
