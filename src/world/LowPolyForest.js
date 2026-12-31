import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { floorAt, ground } from './terrain.js'
import { road, rail } from './layout.js'

const { abs, hypot, max, PI } = Math

// Rich stylized indie palette: deep pine, fresh emerald, sage, sunlit olive, golden birch, autumn amber
const CANOPY_PALETTE = [
  0x1f4d36, // deep pine green
  0x26593d, // alpine pine
  0x2e7d47, // fresh emerald
  0x3a8f4c, // sunlit emerald
  0x5d825e, // sage green
  0x6c9169, // misty sage
  0x7a963f, // sunlit olive
  0x8da647, // meadow olive
  0xc8a33a, // warm golden birch
  0xd6b145, // bright birch gold
  0xb8682c, // autumn amber
  0xc97b32, // copper amber
]

const TRUNK_PALETTE = [0x4e3729, 0x5c4030, 0x3f2d23, 0x694a36]

function makeRng(seed = 4202) {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

function buildTrunkGeometry() {
  // Tapered 5-sided low-poly trunk with local origin locked at ground base (y = 0)
  const g = new T.CylinderGeometry(0.16, 0.34, 2.8, 5, 1)
  g.translate(0, 1.4, 0)
  const flat = g.toNonIndexed()
  g.dispose()
  flat.computeVertexNormals()
  return flat
}

function buildCanopyGeometry() {
  // Stylized 3-tiered faceted low-poly conifer / broadleaf hybrid silhouette
  const tiers = [
    { topR: 0.62, botR: 2.25, h: 2.55, y: 2.95, sides: 6, rotY: 0.0, squashZ: 0.94 },
    { topR: 0.38, botR: 1.78, h: 2.35, y: 4.55, sides: 6, rotY: PI / 6 + 0.14, squashZ: 1.05 },
    { topR: 0.05, botR: 1.24, h: 2.25, y: 6.1, sides: 5, rotY: 0.42, squashZ: 0.96 },
  ]

  const parts = tiers.map((t) => {
    const c = new T.CylinderGeometry(t.topR, t.botR, t.h, t.sides, 1)
    c.scale(1, 1, t.squashZ)
    c.rotateY(t.rotY)
    c.translate(0, t.y, 0)
    const nonIdx = c.toNonIndexed()
    c.dispose()
    nonIdx.computeVertexNormals()
    return nonIdx
  })

  const merged = mergeGeometries(parts, false)
  for (const p of parts) p.dispose()
  if (!merged) {
    throw new Error('LowPolyForest: mergeGeometries returned null for canopy tiers')
  }
  merged.computeBoundingBox()
  merged.computeBoundingSphere()
  return merged
}

function applyWindSway(mat, uTime, uWind) {
  const cacheTag = 'lowpoly-forest-wind-v1'
  const hasOwnKey =
    Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') &&
    typeof mat.customProgramCacheKey === 'function'
  const prevKey = hasOwnKey ? mat.customProgramCacheKey.bind(mat) : null
  mat.customProgramCacheKey = () => (prevKey ? `${prevKey()}|${cacheTag}` : cacheTag)

  const prevCompile = mat.onBeforeCompile
  mat.onBeforeCompile = (shader, renderer) => {
    if (typeof prevCompile === 'function') prevCompile.call(mat, shader, renderer)
    shader.uniforms.uTime = uTime
    shader.uniforms.uWind = uWind

    if (!shader.vertexShader.includes('uniform float uTime;')) {
      shader.vertexShader =
        'uniform float uTime;\nuniform float uWind;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
  #ifdef USE_INSTANCING
    float lpPhase = dot(instanceMatrix[3].xz, vec2(0.17, 0.29));
    float lpH = max(0.0, position.y) / 6.5;
    float lpWeight = lpH * lpH * (1.0 + 0.25 * min(lpH, 1.5));
    float lpGust = sin(uTime * 1.45 + lpPhase) * 0.65 + sin(uTime * 2.9 + lpPhase * 1.7) * 0.35;
    float lpCross = cos(uTime * 1.15 + lpPhase * 1.3) * 0.35;
    transformed.x += lpGust * lpWeight * 0.22 * uWind;
    transformed.z += lpCross * lpWeight * 0.14 * uWind;
  #endif`,
        )
    }
  }
  mat.needsUpdate = true
  return mat
}

/**
 * Checks whether (x, z) is clear of roads, rail tracks, water, village, castle,
 * hubs, settlements, and arenas.
 */
function createClearanceChecker(railPts) {
  return function isClear(x, z) {
    // Water / lakes / river / ocean
    const gy = ground(x, z)
    if (gy < -0.35) return false
    const fy = floorAt(x, z)
    if (fy < -0.35) return false

    // Steep cliff check so trees don't float awkwardly on vertical walls
    const slope = max(abs(ground(x + 1.5, z) - gy), abs(ground(x, z + 1.5) - gy))
    if (slope > 1.85) return false

    // Main road (>= 10m margin)
    if (abs(x - road(z)) < 10) return false

    // West Village
    if (abs(x + 220) < 98 && abs(z + 30) < 98) return false

    // Castle & moat
    if (abs(x + 220) < 78 && abs(z + 220) < 82) return false

    // Ashfall Valley Maidan battlefield plain
    if (hypot(x + 435, z + 135) < 106) return false

    // Firstia center hub
    if (hypot(x, z - 72) < 32) return false

    // Aetherwind
    if (hypot(x + 72, z + 135) < 26) return false

    // Tidewatch
    if (hypot(x - 68, z + 86) < 26) return false

    // Citadel / arenas
    if (hypot(x + 85, z + 305) < 30) return false
    if (hypot(x + 27, z + 366) < 30) return false

    // Rail tracks (>= 8m margin against 140 spaced points)
    for (let i = 0; i < railPts.length; i++) {
      if (hypot(x - railPts[i].x, z - railPts[i].z) < 8) return false
    }

    return true
  }
}

/**
 * Builds an ultra-lightweight indie-style low-poly forest across the Skylance open world.
 * Strictly 2 InstancedMesh draw calls total (1 trunks + 1 merged multi-tier canopies),
 * with GPU vertex-shader wind sway locked at the roots and zero per-frame JS matrix loops.
 */
export function buildLowPolyForest(scene, { isMobile = false, tier = 1, seed = 4202 } = {}) {
  const targetCount = isMobile || tier <= 1 ? 75 : tier === 2 ? 180 : 260
  const rng = makeRng(seed)
  const railPts = rail.getSpacedPoints(140)
  const isClear = createClearanceChecker(railPts)

  // Placement regions balanced across playable vistas, hills, village outskirts, and northern highlands
  const minX = -465
  const maxX = 122
  const minZ = -415
  const maxZ = 172

  const placed = []
  let minSpacing = targetCount <= 75 ? 11.0 : targetCount <= 180 ? 8.5 : 7.0
  const maxAttempts = targetCount * 40
  let attempts = 0

  while (placed.length < targetCount && attempts < maxAttempts) {
    attempts++
    if (attempts === Math.floor(maxAttempts * 0.65) && placed.length < targetCount) {
      minSpacing *= 0.72
    }

    // Mix broad scatter with natural clustered grove bias
    const x = minX + rng() * (maxX - minX)
    const z = minZ + rng() * (maxZ - minZ)
    if (!isClear(x, z)) continue

    let tooClose = false
    for (let i = 0; i < placed.length; i++) {
      const p = placed[i]
      const dx = x - p.x
      const dz = z - p.z
      if (dx * dx + dz * dz < minSpacing * minSpacing) {
        tooClose = true
        break
      }
    }
    if (tooClose) continue

    const y = ground(x, z)
    const baseScale = 0.72 + rng() * (1.65 - 0.72)
    const heightStretch = 0.88 + rng() * 0.28
    const rotY = rng() * PI * 2
    const tiltX = (rng() - 0.5) * 0.06
    const tiltZ = (rng() - 0.5) * 0.06

    placed.push({
      x,
      y,
      z,
      scale: baseScale,
      heightStretch,
      rotY,
      tiltX,
      tiltZ,
      radius: 0.34 * baseScale,
    })
  }

  const count = placed.length

  // Shared wind uniforms (zero GC per frame)
  const uTime = { value: 0 }
  const uWind = { value: 1 }

  const trunkGeo = buildTrunkGeometry()
  const canopyGeo = buildCanopyGeometry()

  const trunkMat = applyWindSway(
    new T.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.0,
      flatShading: true,
    }),
    uTime,
    uWind,
  )

  const canopyMat = applyWindSway(
    new T.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.0,
      flatShading: true,
    }),
    uTime,
    uWind,
  )

  const trunks = new T.InstancedMesh(trunkGeo, trunkMat, max(1, count))
  const canopies = new T.InstancedMesh(canopyGeo, canopyMat, max(1, count))
  trunks.name = 'LowPolyForestTrunks'
  canopies.name = 'LowPolyForestCanopies'
  trunks.count = count
  canopies.count = count

  // Shadows tuned per device tier
  trunks.castShadow = !isMobile
  trunks.receiveShadow = true
  canopies.castShadow = !isMobile && tier >= 2
  canopies.receiveShadow = true

  const dummy = new T.Object3D()
  const col = new T.Color()
  const hsl = { h: 0, s: 0, l: 0 }

  for (let i = 0; i < count; i++) {
    const p = placed[i]
    // Sink trunk slightly (-0.18m) so roots stay seated on sloped terrain
    dummy.position.set(p.x, p.y - 0.18, p.z)
    dummy.rotation.set(p.tiltX, p.rotY, p.tiltZ)
    dummy.scale.set(p.scale, p.scale * p.heightStretch, p.scale)
    dummy.updateMatrix()

    trunks.setMatrixAt(i, dummy.matrix)
    canopies.setMatrixAt(i, dummy.matrix)

    // Subtle bark variation
    col.setHex(TRUNK_PALETTE[Math.floor(rng() * TRUNK_PALETTE.length)])
    col.getHSL(hsl)
    col.setHSL(hsl.h + (rng() - 0.5) * 0.02, hsl.s, Math.min(0.8, Math.max(0.12, hsl.l + (rng() - 0.5) * 0.06)))
    trunks.setColorAt(i, col)

    // Rich canopy palette + subtle per-tree HSL shift so no two trees look identical
    const pIdx = Math.floor(rng() * CANOPY_PALETTE.length)
    col.setHex(CANOPY_PALETTE[pIdx])
    col.getHSL(hsl)
    col.setHSL(
      (hsl.h + (rng() - 0.5) * 0.035 + 1) % 1,
      Math.min(0.95, Math.max(0.15, hsl.s + (rng() - 0.5) * 0.08)),
      Math.min(0.75, Math.max(0.14, hsl.l + (rng() - 0.5) * 0.09)),
    )
    canopies.setColorAt(i, col)
  }

  trunks.instanceMatrix.needsUpdate = true
  canopies.instanceMatrix.needsUpdate = true
  if (trunks.instanceColor) trunks.instanceColor.needsUpdate = true
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true

  trunks.computeBoundingSphere()
  canopies.computeBoundingSphere()
  if (trunks.boundingSphere) trunks.boundingSphere.radius += 2.5
  if (canopies.boundingSphere) canopies.boundingSphere.radius += 3.0

  const root = new T.Group()
  root.name = 'LowPolyForest'
  root.add(trunks)
  root.add(canopies)
  if (scene && typeof scene.add === 'function') scene.add(root)

  let disposed = false

  function update(time, windStrength = 1) {
    if (disposed) return
    uTime.value = Number.isFinite(time) ? time : 0
    uWind.value = Number.isFinite(windStrength) ? windStrength : 1
  }

  function getStats() {
    return {
      count,
      targetCount,
      drawCalls: 2,
      tier,
      isMobile,
      trunkVerts: trunkGeo.attributes.position.count,
      canopyVerts: canopyGeo.attributes.position.count,
      windTime: uTime.value,
      windStrength: uWind.value,
      disposed,
    }
  }

  function dispose() {
    if (disposed) return
    disposed = true
    trunkGeo.dispose()
    canopyGeo.dispose()
    trunkMat.dispose()
    canopyMat.dispose()
    if (root.parent) root.parent.remove(root)
  }

  return {
    root,
    trunks,
    canopies,
    count,
    positions: placed,
    update,
    getStats,
    dispose,
  }
}
