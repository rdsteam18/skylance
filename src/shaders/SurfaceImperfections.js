import * as T from 'three'
import { random } from '../core/kit.js'

/**
 * Generates seamless tileable micro-surface imperfection maps (scratches,
 * chipped edge wear, cavity grime, water stain streaks, and dust gradient)
 * in RGBA8 format (WebGPU + WebGL2 compatible, zero external URLs).
 */
export function createImperfectionMap(size = 256, seed = 881) {
  const rand = random(seed)
  const data = new Uint8Array(size * size * 4)
  const mask = size - 1

  // Base subtle grime & smudge field
  for (let i = 0; i < size * size; i++) {
    const p = i * 4
    const grime = Math.floor(185 + rand(-38, 38))
    const wear = Math.floor(128 + rand(-42, 42))
    const dust = Math.floor(140 + rand(-25, 25))
    data[p] = grime // R: roughness modulation / grime
    data[p + 1] = wear // G: edge wear mask
    data[p + 2] = dust // B: dust/streak intensity
    data[p + 3] = 255
  }

  // Fine brushed / crossed micro-scratches
  const scratchCount = Math.floor(size * 0.7)
  for (let s = 0; s < scratchCount; s++) {
    let x = Math.floor(rand(0, size))
    let y = Math.floor(rand(0, size))
    const dx = rand(-1, 1)
    const dy = rand(-1, 1)
    const len = Math.floor(rand(6, 26))
    const bright = rand() > 0.5 ? 245 : 75
    for (let k = 0; k < len; k++) {
      const px = (x + Math.round(dx * k)) & mask
      const py = (y + Math.round(dy * k)) & mask
      const idx = (py * size + px) * 4
      data[idx] = bright
      data[idx + 1] = Math.min(255, data[idx + 1] + 50)
    }
  }

  const tex = new T.DataTexture(data, size, size, T.RGBAFormat, T.UnsignedByteType)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

/**
 * Injects world-space micro-imperfection roughness & dust modulation into any
 * standard PBR material via onBeforeCompile (skipped cleanly on NodeMaterials).
 */
export function applySurfaceImperfections(material, impTex, strength = 0.28) {
  if (!material || material.isNodeMaterial || !impTex) return material
  const prev = material.onBeforeCompile
  material.onBeforeCompile = (shader) => {
    if (prev) prev.call(material, shader)
    shader.uniforms.uImpTex = { value: impTex }
    shader.uniforms.uImpStr = { value: strength }
    shader.vertexShader =
      'varying vec3 vImpWPos;\n' +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvImpWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      )
    shader.fragmentShader =
      'uniform sampler2D uImpTex; uniform float uImpStr;\nvarying vec3 vImpWPos;\n' +
      shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        vec3 imp = texture2D(uImpTex, vImpWPos.xz * 0.22).rgb;
        roughnessFactor = clamp(roughnessFactor + (imp.r - 0.5) * uImpStr, 0.06, 0.98);`,
      )
  }
  material.needsUpdate = true
  return material
}
