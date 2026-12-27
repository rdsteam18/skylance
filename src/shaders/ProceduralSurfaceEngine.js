import * as T from 'three'
import { PBRMaterialFactory, PBR_PRESETS, createPBRInspector } from './PBRMaterialFactory.js'
import { buildSobelNormalMap, applyDetailNormalRNM } from './NormalMapSystem.js'
import { applySubsurfaceScattering } from './SubsurfaceScattering.js'

/**
 * Ensures `uv1` exists on a BufferGeometry so Three.js `aoMap` evaluates accurately.
 */
export function ensureUV1(geometry) {
  if (geometry?.attributes?.uv && !geometry.attributes.uv1) {
    geometry.setAttribute('uv1', geometry.attributes.uv.clone())
  }
  return geometry
}

/**
 * Generates a procedural thickness mask DataTexture (RGBA8, WebGPU + WebGL2 safe)
 * for Subsurface Scattering (thin at edges/folds, thicker at core/veins).
 */
export function buildThicknessMask(size = 128, falloff = 1.6) {
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    const v = (y / size) * 2 - 1
    for (let x = 0; x < size; x++) {
      const u = (x / size) * 2 - 1
      const dist = Math.min(1, Math.hypot(u, v))
      // Thin near UV borders -> bright transmission value
      const thickness = Math.pow(Math.max(0, 1 - dist), falloff)
      const val = Math.round((1 - thickness) * 255)
      const p = (y * size + x) * 4
      data[p] = data[p + 1] = data[p + 2] = val
      data[p + 3] = 255
    }
  }
  const tex = new T.DataTexture(data, size, size, T.RGBAFormat, T.UnsignedByteType)
  tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping
  tex.minFilter = T.LinearFilter
  tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}

/**
 * Unified Procedural Surface Engine combining:
 *  - Deterministic FastNoiseLite 5-channel PBR synthesis (PBRMaterialFactory)
 *  - Wrapped 3x3 Sobel normal generation & RNM detail normal blending
 *  - Horizon/cavity AO with automatic uv1 binding
 *  - View-dependent back-lit Subsurface Scattering (SSS) translucency
 *  - Real-time channel inspector (Full / Albedo / Normal / Roughness)
 */
export class ProceduralSurfaceEngine {
  factory = new PBRMaterialFactory()
  thicknessTex = null

  buildMaterial(presetName, { tier = 1, maxAnisotropy = 16, repeat = 1, sss = null, detailNormal = null } = {}) {
    const spec = PBRMaterialFactory.tierSpec(tier, maxAnisotropy)
    const mat = this.factory.createMaterial(presetName, {
      size: spec.size,
      anisotropy: spec.anisotropy,
      repeat,
    })
    mat.aoMapIntensity = 1.1
    if (detailNormal) {
      applyDetailNormalRNM(mat, detailNormal, { tiling: 16.0, strength: 0.58 })
    }
    if (sss) {
      applySubsurfaceScattering(mat, sss)
    }
    return mat
  }

  getThicknessMask() {
    if (!this.thicknessTex) this.thicknessTex = buildThicknessMask(128)
    return this.thicknessTex
  }

  dispose() {
    this.factory.dispose()
    this.thicknessTex?.dispose?.()
    this.thicknessTex = null
  }
}

export {
  PBRMaterialFactory,
  PBR_PRESETS,
  createPBRInspector,
  buildSobelNormalMap,
  applyDetailNormalRNM,
  applySubsurfaceScattering,
}
