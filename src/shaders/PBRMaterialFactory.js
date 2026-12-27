import * as T from 'three'
import FastNoiseLite from 'fastnoise-lite'
import { tslMode, standard } from '../core/kit.js'

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

/**
 * Tileable periodic noise sampler using FastNoiseLite.
 * Torus-wraps 2D coordinates into 4D-like periodic harmonics for seamless tiling.
 */
function samplePeriodic(noise, u, v, scale) {
  const ax = u * Math.PI * 2
  const ay = v * Math.PI * 2
  const nx = Math.cos(ax) * scale
  const ny = Math.sin(ax) * scale
  const nz = Math.cos(ay) * scale
  const nw = Math.sin(ay) * scale
  // Combine two orthogonal 3D slices for clean seamless 2D tiling without UV seams
  return 0.5 * noise.GetNoise(nx, nz, ny * 0.5) + 0.5 * noise.GetNoise(nz + 17.3, nw, nx * 0.5)
}

/**
 * Preset definitions for Material Maker-inspired procedural PBR surfaces.
 * Albedo luminance is kept strictly inside [0.04, 0.85] for physically accurate PBR.
 */
export const PBR_PRESETS = Object.freeze({
  plainsSoil: {
    seed: 101,
    base: [0.54, 0.44, 0.25],
    cavity: [0.28, 0.22, 0.13],
    edge: [0.72, 0.62, 0.36],
    roughRange: [0.78, 0.95],
    metalness: 0.0,
    normalStrength: 1.9,
    scale: 1.6,
    pattern: 'fbm',
  },
  cliffRock: {
    seed: 202,
    base: [0.42, 0.39, 0.36],
    cavity: [0.18, 0.16, 0.15],
    edge: [0.62, 0.58, 0.54],
    roughRange: [0.65, 0.9],
    metalness: 0.0,
    normalStrength: 2.6,
    scale: 1.9,
    pattern: 'voronoi',
  },
  wetSand: {
    seed: 303,
    base: [0.66, 0.58, 0.44],
    cavity: [0.42, 0.36, 0.26],
    edge: [0.78, 0.72, 0.58],
    roughRange: [0.25, 0.7],
    metalness: 0.0,
    normalStrength: 1.1,
    scale: 2.4,
    pattern: 'grain',
  },
  weatheredTimber: {
    seed: 404,
    base: [0.46, 0.29, 0.18],
    cavity: [0.2, 0.12, 0.08],
    edge: [0.62, 0.43, 0.28],
    roughRange: [0.58, 0.88],
    metalness: 0.0,
    normalStrength: 2.0,
    scale: 2.2,
    pattern: 'wood',
  },
  cobblestone: {
    seed: 505,
    base: [0.5, 0.46, 0.42],
    cavity: [0.16, 0.14, 0.13],
    edge: [0.68, 0.63, 0.56],
    roughRange: [0.48, 0.88],
    metalness: 0.0,
    normalStrength: 2.8,
    scale: 2.6,
    pattern: 'voronoi',
  },
  ruinMasonry: {
    seed: 606,
    base: [0.38, 0.36, 0.41],
    cavity: [0.13, 0.12, 0.16],
    edge: [0.58, 0.54, 0.62],
    roughRange: [0.52, 0.86],
    metalness: 0.05,
    normalStrength: 2.5,
    scale: 2.0,
    pattern: 'voronoi',
    emissive: 0x39e5ff,
    emissiveIntensity: 0.28,
  },
  carPaint: {
    seed: 707,
    base: [0.78, 0.16, 0.12],
    cavity: [0.58, 0.09, 0.08],
    edge: [0.84, 0.28, 0.22],
    roughRange: [0.14, 0.28],
    metalness: 0.68,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    normalStrength: 0.35,
    scale: 3.2,
    pattern: 'metal',
  },
  locomotiveIron: {
    seed: 808,
    base: [0.24, 0.28, 0.32],
    cavity: [0.09, 0.1, 0.12],
    edge: [0.46, 0.5, 0.54],
    roughRange: [0.22, 0.62],
    metalness: 0.92,
    normalStrength: 1.7,
    scale: 2.8,
    pattern: 'metal',
  },
  ceramicMask: {
    seed: 909,
    base: [0.82, 0.79, 0.72],
    cavity: [0.64, 0.6, 0.54],
    edge: [0.85, 0.83, 0.78],
    roughRange: [0.12, 0.26],
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    normalStrength: 0.4,
    scale: 1.8,
    pattern: 'grain',
  },
  damascusBlade: {
    seed: 1010,
    base: [0.68, 0.74, 0.78],
    cavity: [0.32, 0.36, 0.4],
    edge: [0.84, 0.85, 0.85],
    roughRange: [0.1, 0.28],
    metalness: 0.95,
    normalStrength: 0.85,
    scale: 3.4,
    pattern: 'wood',
    emissive: 0x16c8f5,
    emissiveIntensity: 0.35,
  },
})

/**
 * Generates and caches seamless, tileable 5-channel procedural PBR texture sets
 * (Height, Tangent-Space Normal via Sobel, Albedo sRGB, Roughness, AO) using
 * deterministic FastNoiseLite noise with zero external image URLs.
 */
export class PBRMaterialFactory {
  cache = new Map()
  textures = new Set()
  materials = new Set()

  /**
   * Maps quality tier (0..3) to texture resolution & max anisotropy.
   * Potato/Low/Mobile-Balanced: 256, High/Medium: 512, Ultra: 1024.
   */
  static tierSpec(tier = 1, maxAnisotropy = 16) {
    if (tier <= 1) return { size: 256, anisotropy: Math.min(4, maxAnisotropy) }
    if (tier === 2) return { size: 512, anisotropy: Math.min(8, maxAnisotropy) }
    return { size: 1024, anisotropy: Math.min(16, maxAnisotropy) }
  }

  generateSet(presetName, { size = 256, anisotropy = 4, repeat = 1 } = {}) {
    const preset = PBR_PRESETS[presetName] || PBR_PRESETS.plainsSoil
    const key = `${presetName}:${size}:${anisotropy}:${repeat}`
    if (this.cache.has(key)) return this.cache.get(key)

    const fbm = new FastNoiseLite(preset.seed)
    fbm.SetNoiseType(FastNoiseLite.NoiseType.OpenSimplex2)
    fbm.SetFractalType(FastNoiseLite.FractalType.FBm)
    fbm.SetFractalOctaves(4)

    const cell = new FastNoiseLite(preset.seed + 77)
    cell.SetNoiseType(FastNoiseLite.NoiseType.Cellular)
    cell.SetCellularDistanceFunction(FastNoiseLite.CellularDistanceFunction.Euclidean)
    cell.SetCellularReturnType(FastNoiseLite.CellularReturnType.Distance2Sub)

    const len = size * size
    const height = new Float32Array(len)

    // 1. Height / Displacement field (periodic)
    for (let y = 0; y < size; y++) {
      const v = y / size
      for (let x = 0; x < size; x++) {
        const u = x / size
        let h = samplePeriodic(fbm, u, v, preset.scale) * 0.5 + 0.5
        if (preset.pattern === 'voronoi') {
          const crack = clamp01(samplePeriodic(cell, u, v, preset.scale * 1.4) + 0.65)
          h = lerp(crack, h, 0.42)
        } else if (preset.pattern === 'wood') {
          const grain = Math.sin((u * 14 + h * 2.1) * Math.PI * 2) * 0.5 + 0.5
          const plank = (y % Math.max(8, size >> 3)) < 2 ? -0.35 : 0
          h = clamp01(h * 0.45 + grain * 0.55 + plank)
        } else if (preset.pattern === 'metal') {
          const brush = Math.sin((v * 48 + h * 0.8) * Math.PI * 2) * 0.08
          h = clamp01(0.5 + (h - 0.5) * 0.35 + brush)
        } else if (preset.pattern === 'grain') {
          const hf = (((x * 374761393 + y * 668265263) ^ preset.seed) & 255) / 255
          h = clamp01(h * 0.72 + hf * 0.28)
        }
        height[y * size + x] = clamp01(h)
      }
    }

    const albedoData = new Uint8Array(len * 4)
    const normalData = new Uint8Array(len * 4)
    const roughData = new Uint8Array(len * 4)
    const aoData = new Uint8Array(len * 4)
    const heightData = new Uint8Array(len * 4)

    const mask = size - 1
    const str = preset.normalStrength

    for (let y = 0; y < size; y++) {
      const ym = (y - 1) & mask
      const yp = (y + 1) & mask
      for (let x = 0; x < size; x++) {
        const xm = (x - 1) & mask
        const xp = (x + 1) & mask
        const idx = y * size + x
        const p = idx * 4

        const h = height[idx]

        // 2. Sobel tangent-space normal derivative
        const tl = height[ym * size + xm],
          tc = height[ym * size + x],
          tr = height[ym * size + xp]
        const ml = height[y * size + xm],
          mr = height[y * size + xp]
        const bl = height[yp * size + xm],
          bc = height[yp * size + x],
          br = height[yp * size + xp]

        const dX = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * str
        const dY = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * str
        const invLen = 1 / Math.hypot(dX, dY, 1)
        normalData[p] = clamp01((-dX * invLen) * 0.5 + 0.5) * 255
        normalData[p + 1] = clamp01((-dY * invLen) * 0.5 + 0.5) * 255
        normalData[p + 2] = clamp01(invLen * 0.5 + 0.5) * 255
        normalData[p + 3] = 255

        // 3. Ambient Occlusion from local height cavity
        const avg = (tl + tc + tr + ml + mr + bl + bc + br) * 0.125
        const cavity = clamp01((avg - h) * 3.8 + 0.22)
        const ao = clamp01(1 - cavity * 0.65)
        const aoByte = Math.round(ao * 255)
        aoData[p] = aoData[p + 1] = aoData[p + 2] = aoByte
        aoData[p + 3] = 255

        // 4. Albedo with cavity darkening & convex edge wear (clamped to [0.04, 0.85])
        const edgeWear = clamp01((h - avg) * 4.0)
        const r = clamp01(lerp(lerp(preset.cavity[0], preset.base[0], ao), preset.edge[0], edgeWear * 0.55))
        const g = clamp01(lerp(lerp(preset.cavity[1], preset.base[1], ao), preset.edge[1], edgeWear * 0.55))
        const b = clamp01(lerp(lerp(preset.cavity[2], preset.base[2], ao), preset.edge[2], edgeWear * 0.55))
        albedoData[p] = Math.round(Math.min(0.85, Math.max(0.04, r)) * 255)
        albedoData[p + 1] = Math.round(Math.min(0.85, Math.max(0.04, g)) * 255)
        albedoData[p + 2] = Math.round(Math.min(0.85, Math.max(0.04, b)) * 255)
        albedoData[p + 3] = 255

        // 5. Roughness variation (cavities rougher, worn convex edges smoother)
        const rough = lerp(preset.roughRange[0], preset.roughRange[1], clamp01(1 - h * 0.65 + cavity * 0.35))
        const rByte = Math.round(clamp01(rough) * 255)
        roughData[p] = roughData[p + 1] = roughData[p + 2] = rByte
        roughData[p + 3] = 255

        // Height channel (RGBA8 for WebGPU compatibility)
        const hByte = Math.round(h * 255)
        heightData[p] = heightData[p + 1] = heightData[p + 2] = hByte
        heightData[p + 3] = 255
      }
    }

    const mkTex = (data, isSRGB) => {
      const tex = new T.DataTexture(data, size, size, T.RGBAFormat, T.UnsignedByteType)
      tex.wrapS = tex.wrapT = T.RepeatWrapping
      tex.repeat.set(repeat, repeat)
      tex.minFilter = T.LinearMipmapLinearFilter
      tex.magFilter = T.LinearFilter
      tex.generateMipmaps = true
      tex.anisotropy = anisotropy
      if (isSRGB) tex.colorSpace = T.SRGBColorSpace
      tex.needsUpdate = true
      this.textures.add(tex)
      return tex
    }

    const set = {
      map: mkTex(albedoData, true),
      normalMap: mkTex(normalData, false),
      roughnessMap: mkTex(roughData, false),
      aoMap: mkTex(aoData, false),
      heightMap: mkTex(heightData, false),
      preset,
    }
    this.cache.set(key, set)
    return set
  }

  createMaterial(presetName, opt = {}) {
    const set = this.generateSet(presetName, opt)
    const p = set.preset
    const baseOpts = {
      map: set.map,
      normalMap: set.normalMap,
      roughnessMap: set.roughnessMap,
      aoMap: set.aoMap,
      aoMapIntensity: 1.0,
      metalness: p.metalness ?? 0,
      roughness: 1.0,
      ...(p.emissive ? { emissive: p.emissive, emissiveIntensity: p.emissiveIntensity ?? 0.3 } : {}),
    }
    const mat = tslMode
      ? standard(0xffffff, baseOpts)
      : p.clearcoat
        ? new T.MeshPhysicalMaterial({
            ...baseOpts,
            clearcoat: p.clearcoat,
            clearcoatRoughness: p.clearcoatRoughness ?? 0.08,
          })
        : new T.MeshStandardMaterial(baseOpts)
    mat.userData.pbrPreset = presetName
    this.materials.add(mat)
    return mat
  }

  dispose() {
    for (const t of this.textures) t.dispose()
    for (const m of this.materials) m.dispose()
    this.textures.clear()
    this.materials.clear()
    this.cache.clear()
  }
}

/**
 * Real-time PBR Channel Calibration Inspector (Full / Albedo / Normal / Roughness).
 * Toggled cleanly from the Developer Debug Drawer (`[` key).
 */
export function createPBRInspector(scene) {
  const normalMat = new T.MeshNormalMaterial()
  const roughMat = new T.MeshBasicMaterial({ color: 0xb0b0b0, wireframe: false })
  let current = 'full'
  const origMaps = new WeakMap()

  return {
    get mode() {
      return current
    },
    setMode(mode) {
      if (mode === current) return
      current = mode
      if (mode === 'full') {
        scene.overrideMaterial = null
        scene.traverse((o) => {
          if (o.isMesh && origMaps.has(o)) {
            o.material = origMaps.get(o)
          }
        })
      } else if (mode === 'normal') {
        scene.overrideMaterial = normalMat
      } else if (mode === 'roughness') {
        scene.overrideMaterial = roughMat
      } else if (mode === 'albedo') {
        scene.overrideMaterial = null
        scene.traverse((o) => {
          if (!o.isMesh || !o.material?.isMeshStandardMaterial) return
          if (!origMaps.has(o)) origMaps.set(o, o.material)
          const src = origMaps.get(o)
          o.material = new T.MeshBasicMaterial({
            color: src.color,
            map: src.map,
            vertexColors: src.vertexColors,
            side: src.side,
          })
        })
      }
    },
    dispose() {
      this.setMode('full')
      normalMat.dispose()
      roughMat.dispose()
    },
  }
}
