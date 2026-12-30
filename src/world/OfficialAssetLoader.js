import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'

T.Cache.enabled = true

export const OFFICIAL_ASSET_URLS = Object.freeze({
  horse: 'https://threejs.org/examples/models/gltf/Horse.glb',
  soldier: 'https://threejs.org/examples/models/gltf/Soldier.glb',
  xbot: 'https://threejs.org/examples/models/gltf/Xbot.glb',
  car: 'https://threejs.org/examples/models/gltf/ferrari.glb',
  waterNormals: 'https://threejs.org/examples/textures/waternormals.jpg',
  dracoDecoder: 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/',
})

const LOAD_TIMEOUT_MS = 6000

function withTimeout(promise, ms = LOAD_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const id = setTimeout(() => reject(new Error('asset-timeout')), ms)
    promise.then(
      (v) => {
        clearTimeout(id)
        resolve(v)
      },
      (e) => {
        clearTimeout(id)
        reject(e)
      },
    )
  })
}

function groundOnOrigin(obj, targetHeight = 0) {
  obj.updateMatrixWorld(true)
  const box = new T.Box3().setFromObject(obj)
  if (!box.isEmpty()) {
    const size = box.getSize(new T.Vector3())
    if (targetHeight > 0 && size.y > 0.01) {
      const s = targetHeight / size.y
      obj.scale.multiplyScalar(s)
      obj.updateMatrixWorld(true)
      box.setFromObject(obj)
    }
    obj.position.y -= box.min.y
  }
  return box
}

/**
 * Asynchronous official Three.js examples asset loader with:
 *  - THREE.Cache + DRACOLoader + SkeletonUtils cloning
 *  - Strict 6-second timeout & zero-crash silent fallback to procedural assets
 *  - Auto Box3 grounding & PBR shadow/material normalization
 */
export class OfficialAssetLoader {
  constructor() {
    this.loader = new GLTFLoader()
    this.texLoader = new T.TextureLoader()
    this.texLoader.setCrossOrigin('anonymous')
    try {
      const draco = new DRACOLoader()
      draco.setDecoderPath(OFFICIAL_ASSET_URLS.dracoDecoder)
      this.loader.setDRACOLoader(draco)
      this.draco = draco
    } catch {
      this.draco = null
    }
    this._cache = new Map()
    this._status = { horse: 'procedural', soldier: 'procedural', car: 'procedural', waterNormals: 'procedural' }
  }

  get status() {
    return { ...this._status }
  }

  async _loadGLB(key, url) {
    if (this._cache.has(key)) return this._cache.get(key)
    try {
      const gltf = await withTimeout(this.loader.loadAsync(url), LOAD_TIMEOUT_MS)
      this._cache.set(key, gltf)
      this._status[key] = 'official'
      return gltf
    } catch {
      // Offline / blocked / timeout -> silent fallback to existing procedural model
      this._status[key] = 'procedural'
      return null
    }
  }

  async loadHorse({ targetHeight = 1.95, castShadow = false } = {}) {
    const gltf = await this._loadGLB('horse', OFFICIAL_ASSET_URLS.horse)
    if (!gltf?.scene) return null
    const root = gltf.scene.clone(true)
    root.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = castShadow
        o.receiveShadow = true
      }
    })
    const box = groundOnOrigin(root, targetHeight)
    const mixer = gltf.animations?.length ? new T.AnimationMixer(root) : null
    const gallop = mixer && gltf.animations[0] ? mixer.clipAction(gltf.animations[0]) : null
    if (gallop) gallop.play()
    return {
      root,
      box,
      mixer,
      gallop,
      update(dt, speed = 0) {
        if (!mixer) return
        if (gallop) gallop.timeScale = Math.max(0.15, Math.min(2.4, Math.abs(speed) * 0.14))
        mixer.update(dt)
      },
    }
  }

  async loadSoldierTemplate() {
    return this._loadGLB('soldier', OFFICIAL_ASSET_URLS.soldier)
  }

  /**
   * Clones an independent skeletal soldier from `Soldier.glb` with faction tinting.
   */
  cloneSoldier({ tint = 0x3b6ea5, targetHeight = 1.85, castShadow = false } = {}) {
    const gltf = this._cache.get('soldier')
    if (!gltf?.scene) return null
    const root = cloneSkinned(gltf.scene)
    const col = new T.Color(tint)
    root.traverse((o) => {
      if (!o.isMesh) return
      o.castShadow = castShadow
      o.receiveShadow = true
      if (o.material) {
        o.material = o.material.clone()
        o.material.color?.lerp?.(col, 0.35)
      }
    })
    const box = groundOnOrigin(root, targetHeight)
    const mixer = gltf.animations?.length ? new T.AnimationMixer(root) : null
    const actions = {}
    if (mixer) {
      for (const clip of gltf.animations) {
        actions[clip.name.toLowerCase()] = mixer.clipAction(clip)
      }
      actions.idle?.play()
    }
    return { root, box, mixer, actions }
  }

  async loadHeroCar({ paintColor = 0xd92626, targetHeight = 1.32, castShadow = false } = {}) {
    const gltf = await this._loadGLB('car', OFFICIAL_ASSET_URLS.car)
    if (!gltf?.scene) return null
    const root = gltf.scene.clone(true)
    const bodyMat = new T.MeshPhysicalMaterial({
      color: paintColor,
      metalness: 0.72,
      roughness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    })
    const wheels = []
    root.traverse((o) => {
      if (/wheel_(fl|fr|rl|rr)/i.test(o.name)) wheels.push(o)
      if (o.isMesh) {
        o.castShadow = castShadow
        o.receiveShadow = true
        if (/body/i.test(o.name)) o.material = bodyMat
      }
    })
    const box = groundOnOrigin(root, targetHeight)
    return {
      root,
      box,
      wheels,
      setWheelSpin(spin, steer = 0) {
        for (const w of wheels) {
          w.rotation.x = spin
          if (/wheel_f/i.test(w.name)) w.rotation.y = steer
        }
      },
    }
  }

  async loadWaterNormals(anisotropy = 4) {
    if (this._cache.has('waterNormals')) return this._cache.get('waterNormals')
    try {
      const tex = await withTimeout(
        this.texLoader.loadAsync(OFFICIAL_ASSET_URLS.waterNormals),
        LOAD_TIMEOUT_MS,
      )
      tex.wrapS = tex.wrapT = T.RepeatWrapping
      tex.minFilter = T.LinearMipmapLinearFilter
      tex.magFilter = T.LinearFilter
      tex.anisotropy = anisotropy
      this._cache.set('waterNormals', tex)
      this._status.waterNormals = 'official'
      return tex
    } catch {
      this._status.waterNormals = 'procedural'
      return null
    }
  }

  async preloadAll(scene = null, renderer = null, camera = null) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return this.status
    await Promise.allSettled([
      this.loadHorse(),
      this.loadSoldierTemplate(),
      this.loadHeroCar(),
      this.loadWaterNormals(renderer?.capabilities?.getMaxAnisotropy?.() || 4),
    ])
    if (scene && renderer && camera && typeof renderer.compileAsync === 'function') {
      try {
        await renderer.compileAsync(scene, camera)
      } catch {}
    }
    return this.status
  }

  dispose() {
    this.draco?.dispose?.()
    this._cache.clear()
  }
}
