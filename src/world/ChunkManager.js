import * as T from 'three'
import { disposeObject } from '../stability/dispose.mjs'
import { floorAt, ground, noise } from './terrain.js'
import { sampleChunkHeightGrid } from './TerrainErosion.js'
import { buildChunkFoliage } from './FoliageInstancer.js'
import { coast, road, trailD } from './layout.js'

export const WORLD_SIZE = 2400
export const WORLD_HALF = WORLD_SIZE * 0.5 // -1200..+1200
export const CHUNK_SIZE = 96
export const MIN_CHUNK_COORD = Math.floor(-WORLD_HALF / CHUNK_SIZE) // -13
export const MAX_CHUNK_COORD = Math.floor((WORLD_HALF - 1) / CHUNK_SIZE) // 12
export const ACTIVE_SIM_RADIUS = 1.5
export const HYSTERESIS_CHUNKS = 1
export const FRAME_BUDGET_MS = 3.5
export const MAX_CHUNKS_PER_FRAME = 2
export const FADE_DURATION = 0.4
export const DELTA_STORAGE_KEY = 'skylance_chunk_deltas_v1'

// Bounds covered by the eager high-res BVH core terrain (src/world/terrain.js)
const CORE_X_MIN = -640
const CORE_X_MAX = 256
const CORE_Z_MIN = -512
const CORE_Z_MAX = 256

export const TIER_VIEW_DISTANCE = Object.freeze([2, 2, 3, 4])

export function chunkKey(cx, cz) {
  return `${cx},${cz}`
}

export function worldToChunk(x, z) {
  return {
    cx: Math.floor(x / CHUNK_SIZE),
    cz: Math.floor(z / CHUNK_SIZE),
  }
}

export function chunkCenter(cx, cz) {
  return {
    x: cx * CHUNK_SIZE + CHUNK_SIZE * 0.5,
    z: cz * CHUNK_SIZE + CHUNK_SIZE * 0.5,
  }
}

export function viewDistanceForTier(tier = 1) {
  const idx = Math.max(0, Math.min(TIER_VIEW_DISTANCE.length - 1, tier | 0))
  return TIER_VIEW_DISTANCE[idx]
}

/**
 * Globally available lightweight mathematical height lookup spanning the entire
 * 2400m x 2400m world so players, horses, cars, and trains never fall through
 * the ground during chunk streaming transitions.
 */
export function getSurfaceHeight(x, z) {
  if (x >= CORE_X_MIN && x <= CORE_X_MAX && z >= CORE_Z_MIN && z <= CORE_Z_MAX) {
    return floorAt(x, z)
  }
  return sampleOuterHeight(x, z)
}

/**
 * Continuous procedural extension outside the [-640..256] x [-512..256] core
 * region so the world stretches seamlessly to -1200..+1200 without cliff walls.
 */
export function sampleOuterHeight(x, z) {
  const clampedX = Math.max(CORE_X_MIN, Math.min(CORE_X_MAX, x))
  const clampedZ = Math.max(CORE_Z_MIN, Math.min(CORE_Z_MAX, z))
  const edgeBase = ground(clampedX, clampedZ)
  const dx = x - clampedX
  const dz = z - clampedZ
  const distOut = Math.hypot(dx, dz)
  const blend = Math.min(1, distOut / 110)

  // Keep eastern ocean extending smoothly to sea floor beyond coast(z)
  if (x > coast(clampedZ) + 12) {
    return Math.min(-3.8, edgeBase * (1 - blend) - 7.2 * blend + noise(x * 0.9, z * 0.9) * 0.8)
  }

  const macro = noise(x * 0.32, z * 0.32) * 18 + noise(x * 0.85, z * 0.85) * 6.5
  const ridge = Math.max(0, 1 - Math.abs(noise(x * 0.45 + 17, z * 0.45 - 31))) * 14
  const wild = 1.6 + macro + ridge * Math.min(1, distOut / 260)

  // Fade gently near the outer ocean border
  const oceanFactor = Math.max(0, Math.min(1, (Math.max(Math.abs(x), Math.abs(z)) - 1040) / 140))
  const h = edgeBase * (1 - blend) + wild * blend
  return h * (1 - oceanFactor) + -8.5 * oceanFactor
}

function hashChunk(cx, cz) {
  let h = (cx * 374761393 + cz * 668265263) ^ 0x5bd1e995
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return (h ^ (h >>> 16)) >>> 0
}

function isInsideCoreRect(cx, cz) {
  const minX = cx * CHUNK_SIZE
  const maxX = minX + CHUNK_SIZE
  const minZ = cz * CHUNK_SIZE
  const maxZ = minZ + CHUNK_SIZE
  return maxX > CORE_X_MIN && minX < CORE_X_MAX && maxZ > CORE_Z_MIN && minZ < CORE_Z_MAX
}

function isFullyInsideCore(cx, cz) {
  const minX = cx * CHUNK_SIZE
  const maxX = minX + CHUNK_SIZE
  const minZ = cz * CHUNK_SIZE
  const maxZ = minZ + CHUNK_SIZE
  return minX >= CORE_X_MIN && maxX <= CORE_X_MAX && minZ >= CORE_Z_MIN && maxZ <= CORE_Z_MAX
}

/**
 * Adds smooth aerial-fog dissolve (`uChunkFade`) on WebGL2 materials while
 * remaining 100% safe on WebGPU node materials (graceful no-op fallback).
 */
function attachChunkDissolve(material, uniforms, isWebGPU = false) {
  if (!material || isWebGPU) return
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uChunkFade = uniforms.uChunkFade
    shader.fragmentShader = 'uniform float uChunkFade;\n' + shader.fragmentShader
    if (shader.fragmentShader.includes('#include <fog_fragment>')) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <fog_fragment>',
        `
        #include <fog_fragment>
        #ifdef USE_FOG
          gl_FragColor.rgb = mix(fogColor, gl_FragColor.rgb, clamp(uChunkFade, 0.0, 1.0));
        #else
          gl_FragColor.rgb = mix(vec3(0.55, 0.68, 0.80), gl_FragColor.rgb, clamp(uChunkFade, 0.0, 1.0));
        #endif
        `,
      )
    }
  }
  material.customProgramCacheKey = () => 'skylance_chunk_dissolve_v1'
}

/**
 * Minecraft-style dynamic 3-ring chunk streaming, async generation queue,
 * smooth shader dissolve, persistent delta state, and F3+G border overlay.
 */
export class ChunkManager {
  constructor(scene, game, options = {}) {
    this.scene = scene
    this.game = game
    this.isWebGPU = !!options.isWebGPU
    this.chunkSize = options.chunkSize || CHUNK_SIZE
    this.tier = options.tier ?? game?.graphics?.tier ?? 1
    this.viewDistance = options.viewDistance ?? viewDistanceForTier(this.tier)
    this.manualViewDistance = null
    this.frameBudgetMs = options.frameBudgetMs ?? FRAME_BUDGET_MS
    this.maxChunksPerFrame = options.maxChunksPerFrame ?? MAX_CHUNKS_PER_FRAME
    this.fadeDuration = options.fadeDuration ?? FADE_DURATION
    this.storage = options.storage !== undefined ? options.storage : typeof localStorage !== 'undefined' ? localStorage : null

    this.root = new T.Group()
    this.root.name = 'chunk_streaming_root'
    scene?.add?.(this.root)

    this.borderGroup = new T.Group()
    this.borderGroup.name = 'chunk_border_wireframe'
    this.borderGroup.visible = false
    scene?.add?.(this.borderGroup)

    // Loaded chunk records keyed by "cx,cz"
    this.chunks = new Map()
    // Pending queue of { cx, cz, key, distSq }
    this.queue = []
    this._queuedKeys = new Set()

    // External scene objects registered by world coordinates so Ring 1/2/3 control them cleanly
    // Map<chunkKey, Array<Entry>>
    this.registry = new Map()
    // Persistent chunk delta state keyed by "cx,cz"
    this.deltas = new Map()

    this.playerCx = 0
    this.playerCz = 0
    this.ring1Count = 0
    this.ring2Count = 0
    this.showBorders = false
    this._borderCx = NaN
    this._borderCz = NaN
    this._borderDist = -1
    this._dirtySave = false
    this._saveTimer = 0
    this._disposed = false
    this._lastPrewarmCount = 0
    this._lastBuildMs = 0

    // Shared chunk border line material (zero allocations on toggle)
    this._borderMat = new T.LineBasicMaterial({ color: 0x46ede4, transparent: true, opacity: 0.72, depthTest: true })
    this._activeBorderMat = new T.LineBasicMaterial({ color: 0xffd568, transparent: true, opacity: 0.95, depthTest: false })
    this._borderGeo = null
    this._activeBorderGeo = null

    this._tmpA = new T.Color()
    this._tmpB = new T.Color()

    this.loadDeltas()
  }

  /**
   * Public mathematical height lookup (always available regardless of loaded chunks).
   */
  getSurfaceHeight(x, z) {
    return getSurfaceHeight(x, z)
  }

  setTier(tier) {
    this.tier = tier | 0
    if (this.manualViewDistance === null) {
      this.viewDistance = viewDistanceForTier(this.tier)
      this._borderDist = -1
    }
  }

  setViewDistance(chunks) {
    const v = Math.max(1, Math.min(5, Math.round(Number(chunks) || 2)))
    this.manualViewDistance = v
    this.viewDistance = v
    this._borderDist = -1
  }

  clearManualViewDistance() {
    this.manualViewDistance = null
    this.viewDistance = viewDistanceForTier(this.tier)
    this._borderDist = -1
  }

  setShowBorders(enabled) {
    this.showBorders = !!enabled
    this.borderGroup.visible = this.showBorders
    if (this.showBorders) {
      this._borderCx = NaN
      this._rebuildBorders(this.playerCx, this.playerCz)
    }
  }

  toggleBorders() {
    this.setShowBorders(!this.showBorders)
    return this.showBorders
  }

  /**
   * Registers an existing object/group/actor/house/chest into its spatial chunk.
   * Options:
   *  - kind: 'shell' | 'interior' | 'prop' | 'actor' | 'foliage'
   *  - keepLoaded: if true, object is hidden (never disposed) when outside viewDistance
   *  - isAlive: optional () => boolean guard so dead NPCs/broken crates stay hidden
   *  - sleepFlag: optional object/property setter onRingChange(ring, chunk)
   */
  registerObject(obj, x, z, opts = {}) {
    if (!obj) return null
    const { cx, cz } = worldToChunk(x, z)
    const key = chunkKey(cx, cz)
    let bucket = this.registry.get(key)
    if (!bucket) {
      bucket = []
      this.registry.set(key, bucket)
    }
    const entry = {
      obj,
      x,
      z,
      cx,
      cz,
      kind: opts.kind || 'prop',
      keepLoaded: opts.keepLoaded !== false,
      isAlive: opts.isAlive || null,
      onRingChange: opts.onRingChange || null,
      baseVisible: obj.visible !== false,
    }
    bucket.push(entry)
    // Apply immediately if chunk already exists
    const existing = this.chunks.get(key)
    if (existing) this._applyEntryRing(entry, existing.ring)
    return entry
  }

  /**
   * Registers all enterable regional houses (keeping outer shells visible in Ring 2
   * while sleeping interior props outside Ring 1).
   */
  registerHouses(houses = []) {
    for (const h of houses) {
      if (!h) continue
      const p = h.worldPos || h.root?.position
      if (!p) continue
      const { cx, cz } = worldToChunk(p.x, p.z)
      h.chunkKey = chunkKey(cx, cz)
      if (h.root) {
        this.registerObject(h.root, p.x, p.z, { kind: 'shell', keepLoaded: true })
      }
      if (h.interiorGroup) {
        this.registerObject(h.interiorGroup, p.x, p.z, { kind: 'interior', keepLoaded: true })
      }
    }
  }

  /**
   * Registers treasure chests and re-applies any saved opened delta on load.
   */
  registerChests(chests = []) {
    for (const c of chests) {
      if (!c?.pos) continue
      const { cx, cz } = worldToChunk(c.pos.x, c.pos.z)
      c.chunkKey = chunkKey(cx, cz)
      if (c.opened) {
        this._ensureDelta(cx, cz).openedChests.add(c.id)
      }
      if (c.root) {
        this.registerObject(c.root, c.pos.x, c.pos.z, { kind: 'interior', keepLoaded: true })
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Persistent Chunk Delta State (localStorage)
  // ---------------------------------------------------------------------------
  _ensureDelta(cx, cz) {
    const key = chunkKey(cx, cz)
    let d = this.deltas.get(key)
    if (!d) {
      d = {
        openedChests: new Set(),
        brokenProps: new Set(),
        unlockedDoors: new Set(),
      }
      this.deltas.set(key, d)
    }
    return d
  }

  getChunkDelta(cx, cz) {
    const d = this.deltas.get(chunkKey(cx, cz))
    if (!d) return { openedChests: [], brokenProps: [], unlockedDoors: [] }
    return {
      openedChests: [...d.openedChests],
      brokenProps: [...d.brokenProps],
      unlockedDoors: [...d.unlockedDoors],
    }
  }

  markChestOpened(x, z, chestId) {
    if (!chestId) return
    const { cx, cz } = worldToChunk(x, z)
    this._ensureDelta(cx, cz).openedChests.add(String(chestId))
    this._dirtySave = true
  }

  markPropBroken(x, z, propId) {
    if (!propId) return
    const { cx, cz } = worldToChunk(x, z)
    this._ensureDelta(cx, cz).brokenProps.add(String(propId))
    this._dirtySave = true
  }

  markDoorUnlocked(x, z, doorId) {
    if (!doorId) return
    const { cx, cz } = worldToChunk(x, z)
    this._ensureDelta(cx, cz).unlockedDoors.add(String(doorId))
    this._dirtySave = true
  }

  applyChunkDeltas(cx, cz, game = this.game) {
    const d = this.deltas.get(chunkKey(cx, cz))
    if (!d || !game) return
    if (d.openedChests.size && game.loot?.chests) {
      for (const c of game.loot.chests) {
        if (!c || c.opened || !d.openedChests.has(String(c.id))) continue
        c.opened = true
        c.lidAngle = -1.65
        if (c.lidPivot) c.lidPivot.rotation.x = -1.65
        if (c.shimmer) c.shimmer.visible = false
        game.loot.lootedIds?.add?.(c.id)
      }
    }
    if (d.brokenProps.size && game.fx?.items) {
      for (const it of game.fx.items) {
        const id = it?.id ?? it?.name
        if (!id || !d.brokenProps.has(String(id))) continue
        it.broken = true
        if (it.p) it.p.visible = false
      }
    }
    if (d.unlockedDoors.size && game.houses) {
      for (const h of game.houses) {
        if (!h || !d.unlockedDoors.has(String(h.id))) continue
        h.unlocked = true
        if (h.door && !h.doorOpen) {
          h.doorOpen = true
          h.doorTargetAngle = Math.PI * 0.48
        }
      }
    }
  }

  saveDeltas() {
    if (!this.storage) return
    try {
      const payload = {}
      for (const [key, d] of this.deltas) {
        if (!d.openedChests.size && !d.brokenProps.size && !d.unlockedDoors.size) continue
        payload[key] = {
          c: [...d.openedChests],
          p: [...d.brokenProps],
          d: [...d.unlockedDoors],
        }
      }
      this.storage.setItem(DELTA_STORAGE_KEY, JSON.stringify(payload))
      this._dirtySave = false
    } catch {}
  }

  loadDeltas() {
    if (!this.storage) return
    try {
      const raw = this.storage.getItem(DELTA_STORAGE_KEY)
      if (!raw) return
      const payload = JSON.parse(raw)
      if (!payload || typeof payload !== 'object') return
      for (const [key, v] of Object.entries(payload)) {
        if (!v || typeof v !== 'object') continue
        this.deltas.set(key, {
          openedChests: new Set(Array.isArray(v.c) ? v.c : []),
          brokenProps: new Set(Array.isArray(v.p) ? v.p : []),
          unlockedDoors: new Set(Array.isArray(v.d) ? v.d : []),
        })
      }
    } catch {}
  }

  // ---------------------------------------------------------------------------
  // Chunk Lifecycle (Build, 3-Ring Visibility, Smooth Dissolve, Dispose)
  // ---------------------------------------------------------------------------
  _createChunk(cx, cz, initialFade = 0) {
    const key = chunkKey(cx, cz)
    if (this.chunks.has(key)) return this.chunks.get(key)

    const group = new T.Group()
    group.name = `chunk_${key}`
    const uniforms = { uChunkFade: { value: initialFade } }
    const hasCoreTerrain = isFullyInsideCore(cx, cz)
    const overlapsCore = isInsideCoreRect(cx, cz)
    const seed = hashChunk(cx, cz)

    let terrainMesh = null
    let foliageGroup = null
    let horizonGroup = null

    // 1. Procedural outer terrain mesh for any chunk extending beyond the eager BVH core
    if (!hasCoreTerrain) {
      const segs = this.tier >= 2 ? 16 : 12
      const grid = sampleChunkHeightGrid(cx, cz, this.chunkSize, segs, sampleOuterHeight)
      const geo = new T.PlaneGeometry(this.chunkSize, this.chunkSize, segs, segs)
      geo.rotateX(-Math.PI / 2)
      const pos = geo.attributes.position
      const colors = new Float32Array(pos.count * 3)
      const minX = cx * this.chunkSize
      const minZ = cz * this.chunkSize
      const A = this._tmpA
      const B = this._tmpB

      for (let i = 0; i < pos.count; i++) {
        const wx = minX + this.chunkSize * 0.5 + pos.getX(i)
        const wz = minZ + this.chunkSize * 0.5 + pos.getZ(i)
        const y = grid.heights[i]
        // Drop overlapping inner skirts slightly below core terrain to prevent z-fighting
        const insideCore =
          overlapsCore && wx > CORE_X_MIN + 0.5 && wx < CORE_X_MAX - 0.5 && wz > CORE_Z_MIN + 0.5 && wz < CORE_Z_MAX - 0.5
        pos.setY(i, insideCore ? y - 1.2 : y)
        const slope = grid.slopes[i]
        const n = noise(wx * 3.1, wz * 3.1)
        A.setHex(0x889b49).lerp(B.setHex(0xd8a842), Math.max(0, Math.min(1, n + 0.52)))
        if (y < -0.6) A.setHex(0xcab37a)
        A.lerp(B.setHex(0x7c7066), Math.max(0, Math.min(1, (slope - 0.45) / 0.85)))
        if (y > 26) A.lerp(B.setHex(0xeef3f8), Math.max(0, Math.min(1, (y - 26) / 14)))
        colors[i * 3] = A.r
        colors[i * 3 + 1] = A.g
        colors[i * 3 + 2] = A.b
      }
      geo.setAttribute('color', new T.BufferAttribute(colors, 3))
      geo.computeVertexNormals()
      const mat = new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.92,
        metalness: 0,
      })
      attachChunkDissolve(mat, uniforms, this.isWebGPU)
      terrainMesh = new T.Mesh(geo, mat)
      terrainMesh.position.set(minX + this.chunkSize * 0.5, 0, minZ + this.chunkSize * 0.5)
      terrainMesh.receiveShadow = this.tier >= 2
      terrainMesh.castShadow = false
      terrainMesh.name = `chunk_terrain_${key}`
      group.add(terrainMesh)
    }

    // 2. Deterministic per-chunk foliage & distant tree LODs (outer chunks only so core keeps hand-placed trees)
    if (!overlapsCore) {
      const center = chunkCenter(cx, cz)
      const isOcean = Math.max(Math.abs(center.x), Math.abs(center.z)) > 1060 || center.x > coast(Math.max(CORE_Z_MIN, Math.min(CORE_Z_MAX, center.z))) + 10
      if (!isOcean) {
        const res = buildChunkFoliage(cx, cz, this.chunkSize, {
          seed,
          tier: this.tier,
          getHeight: sampleOuterHeight,
          isExcluded: (x, z) =>
            Math.abs(x - road(z)) < 6 ||
            trailD(x, z) < 2.5 ||
            x > coast(Math.max(CORE_Z_MIN, Math.min(CORE_Z_MAX, z))) - 4,
          onMaterial: (mat) => attachChunkDissolve(mat, uniforms, this.isWebGPU),
        })
        if (res) {
          foliageGroup = res.detailGroup
          horizonGroup = res.lodGroup
          if (foliageGroup) group.add(foliageGroup)
          if (horizonGroup) group.add(horizonGroup)
        }
      }
    }

    this.root.add(group)
    const chunk = {
      cx,
      cz,
      key,
      group,
      terrainMesh,
      foliageGroup,
      horizonGroup,
      uniforms,
      fade: initialFade,
      ring: 2,
      hasCoreTerrain,
    }
    this.chunks.set(key, chunk)
    this.applyChunkDeltas(cx, cz, this.game)
    return chunk
  }

  _disposeChunk(chunk) {
    if (!chunk) return
    // Hide (never destroy) registered permanent scene actors/houses/chests
    const entries = this.registry.get(chunk.key)
    if (entries) {
      for (let i = 0; i < entries.length; i++) {
        this._applyEntryRing(entries[i], 3)
      }
    }
    // Dispose procedurally created chunk meshes/geometries/materials cleanly
    if (chunk.group) {
      try {
        disposeObject(chunk.group, { protectScene: true })
      } catch {
        chunk.group.removeFromParent()
      }
    }
    this.chunks.delete(chunk.key)
  }

  _applyEntryRing(entry, ring) {
    if (!entry?.obj) return
    const alive = entry.isAlive ? entry.isAlive() : true
    if (entry.onRingChange) entry.onRingChange(ring, entry)
    if (!alive) {
      entry.obj.visible = false
      return
    }
    if (ring === 1) {
      entry.obj.visible = entry.baseVisible
    } else if (ring === 2) {
      // Horizon ring: keep building shells visible, sleep interior furniture & distant props/AI
      if (entry.kind === 'shell') entry.obj.visible = entry.baseVisible
      else entry.obj.visible = false
    } else {
      // Ring 3 (unloaded)
      entry.obj.visible = false
    }
  }

  _updateChunkRing(chunk, dist) {
    const nextRing = dist <= ACTIVE_SIM_RADIUS ? 1 : 2
    if (chunk.ring === nextRing) return
    chunk.ring = nextRing
    if (chunk.foliageGroup) chunk.foliageGroup.visible = nextRing === 1
    if (chunk.horizonGroup) chunk.horizonGroup.visible = true
    const entries = this.registry.get(chunk.key)
    if (entries) {
      for (let i = 0; i < entries.length; i++) {
        this._applyEntryRing(entries[i], nextRing)
      }
    }
  }

  /**
   * Synchronously pre-loads the 3x3 chunk grid around spawn (fade = 1.0)
   * so Kestrel spawns onto solid streamed ground with zero pop-in.
   */
  async prewarm(x, z, renderer = null, camera = null) {
    const { cx, cz } = worldToChunk(x, z)
    this.playerCx = cx
    this.playerCz = cz
    let count = 0
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const tx = cx + dx
        const tz = cz + dz
        if (tx < MIN_CHUNK_COORD || tx > MAX_CHUNK_COORD || tz < MIN_CHUNK_COORD || tz > MAX_CHUNK_COORD) continue
        const ch = this._createChunk(tx, tz, 1.0)
        this._updateChunkRing(ch, Math.hypot(dx, dz))
        count++
      }
    }
    this._lastPrewarmCount = count
    if (renderer && camera) {
      try {
        if (typeof renderer.compileAsync === 'function') await renderer.compileAsync(this.root, camera)
      } catch {}
    }
    this._recount()
    return count
  }

  _recount() {
    let r1 = 0
    let r2 = 0
    for (const ch of this.chunks.values()) {
      if (ch.ring === 1) r1++
      else r2++
    }
    this.ring1Count = r1
    this.ring2Count = r2
  }

  _syncQueue(px, pz) {
    const vd = this.viewDistance
    const vdSq = vd * vd + 0.01
    // Enqueue missing chunks inside circular viewDistance
    for (let dx = -vd; dx <= vd; dx++) {
      for (let dz = -vd; dz <= vd; dz++) {
        const distSq = dx * dx + dz * dz
        if (distSq > vdSq) continue
        const tx = px + dx
        const tz = pz + dz
        if (tx < MIN_CHUNK_COORD || tx > MAX_CHUNK_COORD || tz < MIN_CHUNK_COORD || tz > MAX_CHUNK_COORD) continue
        const key = chunkKey(tx, tz)
        if (this.chunks.has(key) || this._queuedKeys.has(key)) continue
        this._queuedKeys.add(key)
        this.queue.push({ cx: tx, cz: tz, key, distSq })
      }
    }
    // Prune queued entries that are now outside viewDistance & sort closest first
    if (this.queue.length > 0) {
      let write = 0
      const keepSq = (vd + 0.5) * (vd + 0.5)
      for (let i = 0; i < this.queue.length; i++) {
        const item = this.queue[i]
        const distSq = (item.cx - px) * (item.cx - px) + (item.cz - pz) * (item.cz - pz)
        if (this.chunks.has(item.key) || distSq > keepSq) {
          this._queuedKeys.delete(item.key)
          continue
        }
        item.distSq = distSq
        this.queue[write++] = item
      }
      this.queue.length = write
      if (this.queue.length > 1) {
        this.queue.sort((a, b) => a.distSq - b.distSq)
      }
    }
  }

  /**
   * Per-frame streaming update:
   *  - Tracks player (or Drone camera) chunk
   *  - Updates 3-ring states with +1 chunk hysteresis unload buffer
   *  - Processes pending generation queue within strict 3.5ms budget (max 1-2 chunks/frame)
   *  - Advances smooth 0.4s shader dissolve (`uChunkFade`)
   *  - Preserves InteriorZoneManager occlusion culling when player is indoors
   */
  update(dt, focusPos, game = this.game) {
    if (this._disposed || !focusPos) return
    const fx = focusPos.x
    const fz = focusPos.z
    if (!Number.isFinite(fx) || !Number.isFinite(fz)) return

    const { cx, cz } = worldToChunk(fx, fz)
    const movedChunk = cx !== this.playerCx || cz !== this.playerCz
    this.playerCx = cx
    this.playerCz = cz

    // When indoors, keep exterior chunk streaming root hidden without fighting InteriorZoneManager
    const indoors = game?.inInterior === true
    if (indoors) {
      if (this.root.visible) this.root.visible = false
      return
    }
    if (!this.root.visible) this.root.visible = true

    if (movedChunk || this._borderDist !== this.viewDistance || this.queue.length === 0) {
      this._syncQueue(cx, cz)
    }

    // Time-budgeted async-style chunk creation (max 3.5ms & 1-2 chunks/frame)
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()
    let built = 0
    while (this.queue.length > 0 && built < this.maxChunksPerFrame) {
      const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0
      if (built > 0 && elapsed >= this.frameBudgetMs) break
      const next = this.queue.shift()
      this._queuedKeys.delete(next.key)
      if (this.chunks.has(next.key)) continue
      const ch = this._createChunk(next.cx, next.cz, 0)
      const dist = Math.hypot(next.cx - cx, next.cz - cz)
      this._updateChunkRing(ch, dist)
      built++
    }
    this._lastBuildMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0

    // Update fade-in dissolve, ring transitions, and +1 hysteresis unload buffer
    const unloadRadius = this.viewDistance + HYSTERESIS_CHUNKS
    const stepFade = dt > 0 ? dt / this.fadeDuration : 0
    const toUnload = []
    for (const ch of this.chunks.values()) {
      const dist = Math.hypot(ch.cx - cx, ch.cz - cz)
      if (dist > unloadRadius) {
        toUnload.push(ch)
        continue
      }
      if (ch.fade < 1) {
        ch.fade = Math.min(1, ch.fade + stepFade)
        ch.uniforms.uChunkFade.value = ch.fade
      }
      this._updateChunkRing(ch, dist)
    }
    for (let i = 0; i < toUnload.length; i++) {
      this._disposeChunk(toUnload[i])
    }

    this._recount()

    if (this.showBorders && (cx !== this._borderCx || cz !== this._borderCz || this.viewDistance !== this._borderDist)) {
      this._rebuildBorders(cx, cz)
    }

    // Throttled delta persistence
    if (this._dirtySave) {
      this._saveTimer += Math.max(0, dt || 0)
      if (this._saveTimer >= 1.2) {
        this._saveTimer = 0
        this.saveDeltas()
      }
    }
  }

  /**
   * F3+G style chunk border wireframe overlay around active chunk & neighbors.
   */
  _rebuildBorders(cx, cz) {
    this._borderCx = cx
    this._borderCz = cz
    this._borderDist = this.viewDistance
    const r = Math.min(3, this.viewDistance)
    const verts = []
    const activeVerts = []
    const cs = this.chunkSize
    const yMin = -6
    const yMax = 42

    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const x0 = (cx + dx) * cs
        const z0 = (cz + dz) * cs
        const x1 = x0 + cs
        const z1 = z0 + cs
        const target = dx === 0 && dz === 0 ? activeVerts : verts
        const yFloor = getSurfaceHeight((x0 + x1) * 0.5, (z0 + z1) * 0.5) + 0.35
        // Horizontal perimeter at terrain height + elevated guide ring
        target.push(x0, yFloor, z0, x1, yFloor, z0)
        target.push(x1, yFloor, z0, x1, yFloor, z1)
        target.push(x1, yFloor, z1, x0, yFloor, z1)
        target.push(x0, yFloor, z1, x0, yFloor, z0)
        // Corner pillars
        target.push(x0, yMin, z0, x0, yMax, z0)
        if (dx === r) target.push(x1, yMin, z0, x1, yMax, z0)
        if (dz === r) target.push(x0, yMin, z1, x0, yMax, z1)
        if (dx === r && dz === r) target.push(x1, yMin, z1, x1, yMax, z1)
      }
    }

    this.borderGroup.clear()
    this._borderGeo?.dispose?.()
    this._activeBorderGeo?.dispose?.()

    this._borderGeo = new T.BufferGeometry()
    this._borderGeo.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
    this.borderGroup.add(new T.LineSegments(this._borderGeo, this._borderMat))

    this._activeBorderGeo = new T.BufferGeometry()
    this._activeBorderGeo.setAttribute('position', new T.Float32BufferAttribute(activeVerts, 3))
    const activeLines = new T.LineSegments(this._activeBorderGeo, this._activeBorderMat)
    activeLines.renderOrder = 9999
    this.borderGroup.add(activeLines)
  }

  isChunkActive(x, z) {
    const { cx, cz } = worldToChunk(x, z)
    const ch = this.chunks.get(chunkKey(cx, cz))
    return !!ch && ch.ring === 1
  }

  getStats() {
    return {
      cx: this.playerCx,
      cz: this.playerCz,
      activeChunks: this.chunks.size,
      ring1: this.ring1Count,
      ring2: this.ring2Count,
      queuedChunks: this.queue.length,
      viewDistance: this.viewDistance,
      buildMs: Number(this._lastBuildMs.toFixed(2)),
      showBorders: this.showBorders,
      prewarmed: this._lastPrewarmCount,
    }
  }

  dispose() {
    if (this._dirtySave) this.saveDeltas()
    this._disposed = true
    for (const ch of [...this.chunks.values()]) {
      this._disposeChunk(ch)
    }
    this.queue.length = 0
    this._queuedKeys.clear()
    this._borderGeo?.dispose?.()
    this._activeBorderGeo?.dispose?.()
    this._borderMat?.dispose?.()
    this._activeBorderMat?.dispose?.()
    this.borderGroup.removeFromParent()
    this.root.removeFromParent()
  }
}
