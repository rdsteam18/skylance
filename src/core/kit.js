import * as T from 'three'
import { MeshStandardNodeMaterial } from 'three/webgpu'
export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
export const { sin, cos, PI, abs, min, max, hypot } = Math,
  TAU = 2 * PI
export const { clamp, lerp, damp, smoothstep } = T.MathUtils
export const turn = (a, b, k, dt) => a + Math.atan2(sin(b - a), cos(b - a)) * (1 - Math.exp(-k * dt))
export let tslMode = false
export function setTSLMode(enabled) {
  tslMode = !!enabled
  mats.clear()
}
export function random(seed = 67) {
  return (a = 0, b = 1) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return a + ((b - a) * seed) / 4294967296
  }
}
export const distance = (a, b) => hypot(a.x - b.x, a.z - b.z)
export function at(parent, obj, x = 0, y = 0, z = 0) {
  parent.add(obj)
  obj.position.set(x, y, z)
  return obj
}
export const group = (p, ...pos) => at(p, new T.Group(), ...pos)
const mats = new Map(),
  geos = new Map()
export function standard(color, opt = {}) {
  if (tslMode) {
    const m = new MeshStandardNodeMaterial({ color, roughness: 0.8, ...opt })
    m.userData.tsl = true
    return m
  }
  return new T.MeshStandardMaterial({ color, roughness: 0.8, ...opt })
}
export function mat(c) {
  if (c.isMaterial) return c
  if (!mats.has(c)) mats.set(c, standard(c))
  return mats.get(c)
}
export const glow = (c, p = 1.6) => standard(c, { emissive: c, emissiveIntensity: p })
export function shape(p, g, c, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const m = at(p, new T.Mesh(g, mat(c)), x, y, z)
  m.scale.set(sx, sy, sz)
  m.castShadow = m.receiveShadow = true
  return m
}
const unit = new T.BoxGeometry(),
  rock = new T.DodecahedronGeometry(1, 0),
  oval = new T.SphereGeometry(1, 12, 9)
export const box = (p, c, x, y, z, w, h, d) => shape(p, unit, c, x, y, z, w, h, d)
export const gem = (p, c, x, y, z, w, h = w, d = w) => shape(p, rock, c, x, y, z, w, h, d)
export const ball = (p, c, x, y, z, w, h = w, d = w) => shape(p, oval, c, x, y, z, w, h, d)
export function cyl(p, c, x, y, z, top, bottom, h, n = 10) {
  if(bottom===0){
    const tip='tip/'+n
    if(!geos.has(tip))geos.set(tip,new T.CylinderGeometry(1,0,1,n))
    return shape(p,geos.get(tip),c,x,y,z,top,h,top)
  }
  const r = Math.round((top / bottom) * 100) / 100,
    key = r + '/' + n
  if (!geos.has(key)) geos.set(key, new T.CylinderGeometry(r, 1, 1, n))
  return shape(p, geos.get(key), c, x, y, z, bottom, h, bottom)
}
export function rod(p, c, a, b, r, r2 = r, n = 8) {
  const u = V(...a),
    v = V(...b),
    m = cyl(p, c, ...u.clone().lerp(v, 0.5).toArray(), r2, r, u.distanceTo(v), n)
  m.quaternion.setFromUnitVectors(V(0, 1), v.sub(u).normalize())
  return m
}
export function ring(p, c, x, y, z, r, t, n = 32) {
  const key = 'r' + [r, t, n]
  if (!geos.has(key)) geos.set(key, new T.TorusGeometry(r, t, 6, n))
  return shape(p, geos.get(key), c, x, y, z)
}
export function canvas(w, h, draw) {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  draw(el.getContext('2d'), w, h)
  const t = new T.CanvasTexture(el)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  return t
}
export function spriteMap() {
  return canvas(64, 64, (c) => {
    let g = c.createRadialGradient(32, 32, 0, 32, 32, 31)
    g.addColorStop(0, 'white')
    g.addColorStop(0.28, '#ffffff94')
    g.addColorStop(1, '#ffffff00')
    c.fillStyle = g
    c.fillRect(0, 0, 64, 64)
  })
}
// Batch varied architectural props inside spatial cells using THREE.BatchedMesh
// (one draw call per material per cell instead of one per geometry type).
export function batch(parent, cell = 40) {
  const bins = new Map(),
    base = mat(0xffffff)
  parent.updateWorldMatrix(true, true)
  const inv = parent.matrixWorld.clone().invert()
  parent.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isBatchedMesh) return
    const m = inv.clone().multiply(o.matrixWorld),
      v = V().setFromMatrixPosition(m)
    const plain = mats.get(o.material.color?.getHex()) === o.material,
      material = plain ? base : o.material
    const id = [material.id, Math.floor(v.x / cell), Math.floor(v.z / cell)].join()
    if (!bins.has(id)) bins.set(id, { material, plain, items: [] })
    bins.get(id).items.push([o.geometry, m, o.material.color])
  })
  parent.clear()
  for (const { material, plain, items } of bins.values()) {
    // Collect unique geometries in this spatial cell
    const geoMap = new Map()
    let totalVerts = 0
    let totalIndices = 0
    for (const [g] of items) {
      if (geoMap.has(g)) continue
      const pos = g.attributes?.position
      if (!pos) continue
      geoMap.set(g, -1)
      totalVerts += pos.count
      totalIndices += g.index ? g.index.count : pos.count
    }

    // Use THREE.BatchedMesh when multiple varied geometries share the material
    if (geoMap.size > 1 && typeof T.BatchedMesh === 'function' && totalVerts > 0) {
      try {
        const batched = new T.BatchedMesh(
          items.length,
          totalVerts + 64,
          totalIndices + 192,
          material,
        )
        for (const g of geoMap.keys()) {
          geoMap.set(g, batched.addGeometry(g))
        }
        items.forEach(([g, m, c]) => {
          const gid = geoMap.get(g)
          if (gid === undefined || gid < 0) return
          const iid = batched.addInstance(gid)
          batched.setMatrixAt(iid, m)
          if (plain && c) batched.setColorAt(iid, c)
        })
        batched.computeBoundingBox()
        batched.computeBoundingSphere()
        batched.castShadow = batched.receiveShadow = true
        parent.add(batched)
        continue
      } catch {
        // Fallback to InstancedMesh below if geometry attributes mismatch
      }
    }

    // Single-geometry fallback (e.g., identical foliage/props): InstancedMesh
    const byGeo = new Map()
    for (const item of items) {
      if (!byGeo.has(item[0])) byGeo.set(item[0], [])
      byGeo.get(item[0]).push(item)
    }
    for (const [g, list] of byGeo) {
      const obj = new T.InstancedMesh(g, material, list.length)
      list.forEach(([, m, c], i) => {
        obj.setMatrixAt(i, m)
        if (plain && c) obj.setColorAt(i, c)
      })
      obj.computeBoundingSphere()
      obj.castShadow = obj.receiveShadow = true
      parent.add(obj)
    }
  }
}
export function disc(p, r, z = 0) {
  const m = shape(
    p,
    new T.PlaneGeometry(r * 2, r * 2),
    new T.MeshBasicMaterial({
      map: (disc.tex ??= spriteMap()),
      color: 0x1d1012,
      transparent: true,
      depthWrite: false,
      opacity: 0.84,
    }),
    0,
    0.025,
    z,
  )
  m.rotation.x = -PI / 2
  m.castShadow = m.receiveShadow = false
  return m
}
// Preserve the animation hierarchy but submit identical animated parts together.
export function rigBatches(scene, roots) {
  const sets = new Map()
  for (const root of roots)
    root.traverse((m) => {
      if (!m.isMesh || m.isInstancedMesh || !mats.has(m.material.color?.getHex())) return
      if (mats.get(m.material.color.getHex()) !== m.material) return
      if (!sets.has(m.geometry)) sets.set(m.geometry, [])
      sets.get(m.geometry).push(m)
    })
  const list = []
  for (const [g, parts] of sets) {
    if (parts.length < 3) continue
    const instance = new T.InstancedMesh(g, mat(0xffffff), parts.length)
    for (const part of parts) part.layers.disableAll()
    instance.castShadow = instance.receiveShadow = true
    instance.frustumCulled = false
    scene.add(instance)
    list.push([instance, parts])
  }
  return () => {
    for (const root of roots) root.updateMatrixWorld()
    for (const [batch, parts] of list) {
      let n = 0
      for (const m of parts) {
        let p = m
        while (p?.visible) p = p.parent
        if (p) continue
        batch.setMatrixAt(n, m.matrixWorld)
        batch.setColorAt(n++, m.material.color)
      }
      batch.count = n
      batch.instanceMatrix.needsUpdate = true
      if (batch.instanceColor) batch.instanceColor.needsUpdate = true
    }
  }
}
