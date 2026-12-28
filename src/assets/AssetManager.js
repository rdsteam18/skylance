// src/assets/AssetManager.js
// Centralized manifest-driven GLTF asset loader with persistent Cache Storage API,
// quality-tier gating, concurrency deduplication, retry logic, and safe disposal.
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

const CACHE_NAME = 'skylance-assets-v1'
const TIER_RANK = { potato: 0, low: 1, 'mobile-balanced': 1, medium: 2, high: 2, ultra: 3 }

export class AssetManager {
  manifest = null
  models = new Map()
  pending = new Map()
  stats = { loaded: 0, cachedHits: 0, failed: 0, bytesLoaded: 0 }

  constructor() {
    this.loader = new GLTFLoader()
    this.canCache = typeof caches !== 'undefined' && typeof location !== 'undefined' && location.protocol !== 'file:'
  }

  async loadManifest() {
    if (this.manifest) return this.manifest
    if (typeof location === 'undefined' || location.protocol === 'file:') return null
    try {
      const res = await fetch('./assets/manifest.json', { cache: 'no-cache' })
      if (!res.ok) return null
      this.manifest = await res.json()
      return this.manifest
    } catch {
      return null
    }
  }

  tierAllowed(entry, currentTier = 'medium') {
    const rank = TIER_RANK[String(currentTier).toLowerCase()] ?? 2
    const min = TIER_RANK[String(entry.minTier || 'low').toLowerCase()] ?? 1
    return rank >= min
  }

  async loadGLTF(id, url, { retries = 2 } = {}) {
    if (this.models.has(id)) {
      this.stats.cachedHits++
      return this.models.get(id)
    }
    if (this.pending.has(id)) return this.pending.get(id)

    const p = (async () => {
      if (this.canCache) {
        try {
          const cache = await caches.open(CACHE_NAME)
          const hit = await cache.match(url)
          if (!hit) {
            const net = await fetch(url)
            if (net.ok) await cache.put(url, net.clone()).catch(() => {})
          } else {
            this.stats.cachedHits++
          }
        } catch {}
      }
      let lastErr = null
      for (let i = 0; i <= retries; i++) {
        try {
          const gltf = await new Promise((resolve, reject) => {
            this.loader.load(url, resolve, undefined, reject)
          })
          this.models.set(id, gltf)
          this.stats.loaded++
          return gltf
        } catch (err) {
          lastErr = err
          await new Promise((r) => setTimeout(r, 300 * (i + 1)))
        }
      }
      this.stats.failed++
      throw lastErr
    })()

    this.pending.set(id, p)
    try {
      return await p
    } finally {
      this.pending.delete(id)
    }
  }

  dispose() {
    for (const gltf of this.models.values()) {
      gltf.scene?.traverse?.((n) => {
        if (n.isMesh) {
          n.geometry?.dispose?.()
          if (Array.isArray(n.material)) n.material.forEach((m) => m.dispose?.())
          else n.material?.dispose?.()
        }
      })
    }
    this.models.clear()
    this.pending.clear()
  }
}
