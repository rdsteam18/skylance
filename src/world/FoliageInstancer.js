import * as T from 'three'
import { random, PI, abs, hypot } from '../core/kit.js'
import { ground } from './terrain.js'
import { road, trailD, coast } from './layout.js'
import { gust } from '../shaders/surfaces.js'
import { standard } from '../core/kit.js'

export const FOLIAGE_TIER_BUDGETS = Object.freeze([
  { name: 'Potato', grass: 2600, flowers: 300, trees: 100 },
  { name: 'Low', grass: 6000, flowers: 700, trees: 250 },
  { name: 'Medium', grass: 25000, flowers: 1600, trees: 700 },
  { name: 'Ultra', grass: 60000, flowers: 2800, trees: 1200 },
])

/**
 * High-density GPU instanced wildflower scatter with deterministic seeding,
 * road/track/village/coast exclusion, per-instance color variation, and wind sway.
 */
export function buildWildflowers(parent, count = 1200, seed = 411) {
  const rand = random(seed)
  const geo = new T.OctahedronGeometry(0.14, 0)
  const mat = gust(standard(0xffffff, { roughness: 0.72, metalness: 0 }))
  const mesh = new T.InstancedMesh(geo, mat, count)
  const dummy = new T.Object3D()
  const color = new T.Color()
  const palette = [0xffcf4d, 0xfff2b0, 0xf26b3a, 0x8be9fd, 0xff9ec2]

  let placed = 0
  for (let i = 0; i < count * 3 && placed < count; i++) {
    const z = rand(-340, 140)
    const x = rand(-140, 95)
    if (
      abs(x - road(z)) < 5.5 ||
      abs(x - 13) < 3.5 ||
      trailD(x, z) < 2.2 ||
      x > coast(z) - 8 ||
      hypot(x + 27, z + 366) < 24 ||
      hypot(x, z - 74) < 30 ||
      (abs(x + 220) < 95 && abs(z + 30) < 95) ||
      (abs(x + 220) < 72 && abs(z + 220) < 76)
    ) {
      continue
    }
    const y = ground(x, z)
    if (y < -0.55) continue
    const slope = abs(y - ground(x + 1, z)) + abs(y - ground(x, z + 1))
    if (slope > 0.75) continue

    dummy.position.set(x, y + 0.18, z)
    dummy.rotation.set(0, rand(0, PI * 2), 0)
    const s = rand(0.7, 1.45)
    dummy.scale.set(s, s * rand(0.8, 1.6), s)
    dummy.updateMatrix()
    mesh.setMatrixAt(placed, dummy.matrix)
    color.setHex(palette[placed % palette.length])
    mesh.setColorAt(placed, color)
    placed++
  }

  mesh.count = placed
  mesh.castShadow = false
  mesh.receiveShadow = true
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.computeBoundingSphere()
  parent.add(mesh)
  return mesh
}

/**
 * Instanced swaying shoreline reeds / cattails hugging Emerald Lake, Azure Lake,
 * Silver River, and sandy ocean banks.
 */
export function buildShorelineReeds(parent, count = 420, seed = 623) {
  const rand = random(seed)
  const geo = new T.CylinderGeometry(0.025, 0.06, 1.35, 5)
  geo.translate(0, 0.67, 0)
  const mat = gust(standard(0xffffff, { roughness: 0.85, metalness: 0 }))
  const mesh = new T.InstancedMesh(geo, mat, count)
  const dummy = new T.Object3D()
  const color = new T.Color()
  const palette = [0x4b7b3a, 0x628c3e, 0x809a46, 0x9aa454]

  let placed = 0
  for (let i = 0; i < count * 8 && placed < count; i++) {
    const pick = i % 3
    const x = pick === 0 ? rand(-86, -26) : pick === 1 ? rand(22, 76) : rand(46, 134)
    const z = pick === 0 ? rand(-74, -34) : pick === 1 ? rand(-38, 2) : rand(-36, -6)
    const y = ground(x, z)
    if (y < -1.9 || y > -0.75) continue
    dummy.position.set(x, y - 0.08, z)
    dummy.rotation.set(rand(-0.18, 0.18), rand(0, PI * 2), rand(-0.18, 0.18))
    dummy.scale.set(rand(0.8, 1.35), rand(0.75, 1.45), rand(0.8, 1.35))
    dummy.updateMatrix()
    mesh.setMatrixAt(placed, dummy.matrix)
    color.setHex(palette[placed % palette.length])
    mesh.setColorAt(placed, color)
    placed++
  }

  mesh.count = placed
  mesh.castShadow = false
  mesh.receiveShadow = true
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.computeBoundingSphere()
  parent.add(mesh)
  return mesh
}

/**
 * Unified FoliageInstancer manager exposing tier budget lookup & clean disposal.
 */
export class FoliageInstancer {
  meshes = []

  static budgetFor(tier = 1) {
    return FOLIAGE_TIER_BUDGETS[Math.max(0, Math.min(3, tier))]
  }

  scatterWildflowers(parent, tier = 1) {
    const b = FoliageInstancer.budgetFor(tier)
    const m = buildWildflowers(parent, b.flowers)
    this.meshes.push(m)
    const r = buildShorelineReeds(parent, Math.max(120, Math.round(b.flowers * 0.3)))
    this.meshes.push(r)
    return m
  }

  dispose() {
    for (const m of this.meshes) {
      m.removeFromParent()
      m.geometry?.dispose?.()
      m.material?.dispose?.()
    }
    this.meshes.length = 0
  }
}

/**
 * Deterministic per-chunk procedural foliage generator for ChunkManager:
 *  - detailGroup (Ring 1): wildflowers & swaying grass tufts
 *  - lodGroup    (Ring 2): distant low-poly conical tree silhouettes
 */
export function buildChunkFoliage(
  cx,
  cz,
  chunkSize = 96,
  { seed = 1, tier = 1, getHeight, isExcluded, onMaterial } = {},
) {
  if (typeof getHeight !== 'function') return null
  const rand = random((seed >>> 0) || 1)
  const x0 = cx * chunkSize
  const z0 = cz * chunkSize
  const half = chunkSize * 0.5
  const dummy = new T.Object3D()
  const color = new T.Color()

  const detailGroup = new T.Group()
  detailGroup.name = `chunk_foliage_${cx}_${cz}`
  const lodGroup = new T.Group()
  lodGroup.name = `chunk_lod_${cx}_${cz}`

  // Ring 1 detail flowers/tufts (lightweight per-chunk budget)
  const tuftCap = tier >= 3 ? 28 : tier >= 2 ? 18 : 10
  const tuftMats = []
  const tuftGeo = new T.OctahedronGeometry(0.18, 0)
  const tuftMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0 })
  if (onMaterial) onMaterial(tuftMat)
  const tufts = new T.InstancedMesh(tuftGeo, tuftMat, tuftCap)
  const palette = [0x82b44f, 0x99c255, 0xffd15c, 0xfff0aa, 0x8be0f0]
  let tuftCount = 0
  for (let i = 0; i < tuftCap * 2 && tuftCount < tuftCap; i++) {
    const x = x0 + rand(2, chunkSize - 2)
    const z = z0 + rand(2, chunkSize - 2)
    if (isExcluded && isExcluded(x, z)) continue
    const y = getHeight(x, z)
    if (y < -0.5) continue
    dummy.position.set(x, y + 0.16, z)
    dummy.rotation.set(0, rand(0, PI * 2), 0)
    const s = rand(0.85, 1.85)
    dummy.scale.set(s, s * rand(0.9, 1.9), s)
    dummy.updateMatrix()
    tufts.setMatrixAt(tuftCount, dummy.matrix)
    color.setHex(palette[tuftCount % palette.length])
    tufts.setColorAt(tuftCount, color)
    tuftCount++
  }
  if (tuftCount > 0) {
    tufts.count = tuftCount
    tufts.castShadow = false
    tufts.receiveShadow = false
    tufts.instanceMatrix.needsUpdate = true
    if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true
    tufts.computeBoundingSphere()
    detailGroup.add(tufts)
    tuftMats.push(tuftMat)
  } else {
    tuftGeo.dispose()
    tuftMat.dispose()
  }

  // Ring 2 distant low-poly tree LODs (trunk + foliage cone in 2 cheap InstancedMeshes)
  const treeCap = tier >= 3 ? 10 : tier >= 2 ? 7 : 4
  const trunkGeo = new T.CylinderGeometry(0.18, 0.28, 3.2, 5)
  trunkGeo.translate(0, 1.6, 0)
  const canopyGeo = new T.ConeGeometry(2.2, 5.4, 6)
  canopyGeo.translate(0, 4.9, 0)
  const trunkMat = new T.MeshStandardMaterial({ color: 0x5c402c, roughness: 0.92, metalness: 0 })
  const canopyMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0 })
  if (onMaterial) {
    onMaterial(trunkMat)
    onMaterial(canopyMat)
  }
  const trunks = new T.InstancedMesh(trunkGeo, trunkMat, treeCap)
  const canopies = new T.InstancedMesh(canopyGeo, canopyMat, treeCap)
  const treeColors = [0x3d6d34, 0x4b7e38, 0x355e36, 0x5f853c]
  let treeCount = 0
  for (let i = 0; i < treeCap * 3 && treeCount < treeCap; i++) {
    const x = x0 + rand(4, chunkSize - 4)
    const z = z0 + rand(4, chunkSize - 4)
    if (isExcluded && isExcluded(x, z)) continue
    const y = getHeight(x, z)
    if (y < -0.25) continue
    const slope = abs(y - getHeight(x + 2, z)) + abs(y - getHeight(x, z + 2))
    if (slope > 1.8) continue
    const sc = rand(0.75, 1.45)
    dummy.position.set(x, y - 0.1, z)
    dummy.rotation.set(0, rand(0, PI * 2), 0)
    dummy.scale.set(sc, sc * rand(0.88, 1.25), sc)
    dummy.updateMatrix()
    trunks.setMatrixAt(treeCount, dummy.matrix)
    canopies.setMatrixAt(treeCount, dummy.matrix)
    color.setHex(treeColors[treeCount % treeColors.length])
    canopies.setColorAt(treeCount, color)
    treeCount++
  }
  if (treeCount > 0) {
    trunks.count = treeCount
    canopies.count = treeCount
    trunks.castShadow = false
    canopies.castShadow = false
    trunks.instanceMatrix.needsUpdate = true
    canopies.instanceMatrix.needsUpdate = true
    if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true
    trunks.computeBoundingSphere()
    canopies.computeBoundingSphere()
    lodGroup.add(trunks, canopies)
  } else {
    trunkGeo.dispose()
    canopyGeo.dispose()
    trunkMat.dispose()
    canopyMat.dispose()
  }

  // Keep reference to chunk center unused warnings quiet
  void half
  return {
    detailGroup: tuftCount > 0 ? detailGroup : null,
    lodGroup: treeCount > 0 ? lodGroup : null,
    counts: { tufts: tuftCount, trees: treeCount },
  }
}
