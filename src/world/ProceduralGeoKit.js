import * as T from 'three'
import FastNoiseLite from 'fastnoise-lite'

const cache = new Map()

/**
 * Bevelled hard-surface box using ExtrudeGeometry with specular-catching chamfers.
 */
export function bevelBoxGeo(w = 1, h = 1, d = 1, bevel = 0.04, segments = 2) {
  const key = `bb:${w}:${h}:${d}:${bevel}:${segments}`
  if (cache.has(key)) return cache.get(key)
  const hw = Math.max(0.01, w * 0.5 - bevel)
  const hh = Math.max(0.01, h * 0.5 - bevel)
  const shape = new T.Shape()
  shape.moveTo(-hw, -hh)
  shape.lineTo(hw, -hh)
  shape.lineTo(hw, hh)
  shape.lineTo(-hw, hh)
  shape.closePath()
  const geo = new T.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, d - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: segments,
  })
  geo.center()
  geo.computeVertexNormals()
  cache.set(key, geo)
  return geo
}

/**
 * Smooth 3D spline pipe / exhaust / cable / rope via CatmullRomCurve3 + TubeGeometry.
 */
export function splineTubeGeo(points, radius = 0.04, tubularSegments = 16, radialSegments = 8) {
  const vecs = points.map((p) => (p.isVector3 ? p : new T.Vector3(p[0], p[1], p[2])))
  const curve = new T.CatmullRomCurve3(vecs)
  const geo = new T.TubeGeometry(curve, tubularSegments, radius, radialSegments, false)
  geo.computeVertexNormals()
  return geo
}

/**
 * Turned revolution geometry (pillars, clay pots, smokestacks, wheel rims, lanterns)
 * using LatheGeometry with smooth normals.
 */
export function latheGeo(profilePairs, segments = 16) {
  const pts = profilePairs.map(([r, y]) => new T.Vector2(Math.max(0.002, r), y))
  const geo = new T.LatheGeometry(pts, segments)
  geo.computeVertexNormals()
  return geo
}

/**
 * Flared frontier locomotive smokestack profile.
 */
export function smokestackGeo() {
  const key = 'smokestack'
  if (cache.has(key)) return cache.get(key)
  const geo = latheGeo(
    [
      [0.34, 0],
      [0.28, 0.2],
      [0.26, 0.9],
      [0.48, 1.38],
      [0.54, 1.52],
      [0.42, 1.56],
      [0.22, 1.1],
      [0.18, 0.2],
    ],
    16,
  )
  cache.set(key, geo)
  return geo
}

/**
 * Clay amphora / pot profile for destructible village props.
 */
export function clayPotGeo() {
  const key = 'claypot'
  if (cache.has(key)) return cache.get(key)
  const geo = latheGeo(
    [
      [0.18, 0],
      [0.32, 0.16],
      [0.36, 0.38],
      [0.26, 0.58],
      [0.17, 0.68],
      [0.24, 0.78],
      [0.19, 0.8],
    ],
    14,
  )
  cache.set(key, geo)
  return geo
}

/**
 * Fluted classical ruin column profile.
 */
export function flutedColumnGeo(radius = 0.6, height = 2.7) {
  const key = `col:${radius}:${height}`
  if (cache.has(key)) return cache.get(key)
  const geo = latheGeo(
    [
      [radius * 1.18, 0],
      [radius * 1.12, height * 0.08],
      [radius * 0.96, height * 0.14],
      [radius * 0.88, height * 0.86],
      [radius * 1.06, height * 0.93],
      [radius * 1.16, height],
    ],
    12,
  )
  cache.set(key, geo)
  return geo
}

/**
 * Organic noise-sculpted boulder / rock using FastNoiseLite displacement.
 * Every seed produces a unique rock silhouette.
 */
export function sculptedRockGeo(radius = 1, seed = 42, detail = 1) {
  const key = `rock:${radius}:${seed}:${detail}`
  if (cache.has(key)) return cache.get(key)
  const geo = new T.IcosahedronGeometry(radius, detail)
  const noise = new FastNoiseLite(seed)
  noise.SetNoiseType(FastNoiseLite.NoiseType.OpenSimplex2)
  noise.SetFrequency(1.3)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i)
    const d = 1 + noise.GetNoise(x * 1.2, y * 1.2, z * 1.2) * 0.28
    pos.setXYZ(i, x * d, y * d * 0.82, z * d)
  }
  geo.computeVertexNormals()
  cache.set(key, geo)
  return geo
}

/**
 * Clears cached procedural geometries cleanly (call on full teardown).
 */
export function disposeProceduralGeoCache() {
  for (const g of cache.values()) g.dispose()
  cache.clear()
}
