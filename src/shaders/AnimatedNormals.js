import * as T from 'three'

const TAU = Math.PI * 2
const appliedMaterials = new WeakSet()

/**
 * Generates a tileable, seamless procedural tangent-space normal map (RGBA8)
 * representing organic rippling waves / breeze micro-detail.
 * Uses strictly periodic integer-frequency wave octaves so all 4 edges wrap seamlessly.
 * WebGL2 / SwiftShader / Mobile safe (no float texture extensions required).
 */
export function createAnimatedNormalTexture(size = 128) {
  const s = Math.max(16, size | 0)
  const data = new Uint8Array(s * s * 4)

  // Periodic wave harmonics (integer fx, fy guarantee seamless tiling on [0, 1))
  const waves = [
    { fx: 2, fy: 1, amp: 0.42, phase: 0.35 },
    { fx: -1, fy: 3, amp: 0.31, phase: 1.72 },
    { fx: 3, fy: 2, amp: 0.22, phase: 2.84 },
    { fx: 4, fy: -3, amp: 0.14, phase: 0.91 },
    { fx: -3, fy: -5, amp: 0.1, phase: 4.15 },
    { fx: 6, fy: 4, amp: 0.065, phase: 5.02 },
    { fx: -5, fy: 7, amp: 0.045, phase: 2.13 },
  ]

  const slopeScale = 0.28
  for (let y = 0; y < s; y++) {
    const v = y / s
    for (let x = 0; x < s; x++) {
      const u = x / s
      let dx = 0
      let dy = 0
      for (let i = 0; i < waves.length; i++) {
        const w = waves[i]
        const ang = TAU * (w.fx * u + w.fy * v) + w.phase
        const c = Math.cos(ang) * w.amp
        dx += c * w.fx
        dy += c * w.fy
      }

      // Tangent-space normal: (-dh/du, -dh/dv, 1) normalized
      const nx = -dx * slopeScale
      const ny = -dy * slopeScale
      const nz = 1.0
      const invLen = 1.0 / Math.hypot(nx, ny, nz)

      const idx = (y * s + x) * 4
      data[idx] = Math.min(255, Math.max(0, Math.round((nx * invLen * 0.5 + 0.5) * 255)))
      data[idx + 1] = Math.min(255, Math.max(0, Math.round((ny * invLen * 0.5 + 0.5) * 255)))
      data[idx + 2] = Math.min(255, Math.max(0, Math.round((nz * invLen * 0.5 + 0.5) * 255)))
      data[idx + 3] = 255
    }
  }

  const tex = new T.DataTexture(data, s, s, T.RGBAFormat, T.UnsignedByteType)
  tex.wrapS = T.RepeatWrapping
  tex.wrapT = T.RepeatWrapping
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.generateMipmaps = true
  tex.colorSpace = T.NoColorSpace
  tex.needsUpdate = true
  return tex
}

/**
 * Dual-octave scrolling tangent-space normal perturbation controller.
 * Shares Vector2 offset uniforms across all attached materials for zero GC per frame.
 */
export function createAnimatedNormalController(normalTex = null) {
  const ownsTexture = !normalTex
  const tex = normalTex || createAnimatedNormalTexture(128)

  // Shared uniform objects (zero allocation inside update())
  const uAnimNormalTex = { value: tex }
  const uNormOffA = { value: new T.Vector2(0, 0) }
  const uNormOffB = { value: new T.Vector2(0, 0) }

  let appliedCount = 0
  let disposed = false

  function wrap01(v) {
    v -= Math.floor(v)
    return v < 0 ? v + 1 : v
  }

  function update(dt, windStrength = 1) {
    if (disposed) return
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0
    const safeWind = Number.isFinite(windStrength) ? windStrength : 1
    const step = safeDt * safeWind

    // Opposing directions and non-harmonic speeds prevent visible looping
    uNormOffA.value.x = wrap01(uNormOffA.value.x + 0.085 * step)
    uNormOffA.value.y = wrap01(uNormOffA.value.y + 0.052 * step)
    uNormOffB.value.x = wrap01(uNormOffB.value.x - 0.063 * step)
    uNormOffB.value.y = wrap01(uNormOffB.value.y + 0.094 * step)
  }

  function applyToMaterial(mat, { scale = 2.4, strength = 0.28, isWater = false } = {}) {
    if (disposed || !mat || mat.isNodeMaterial) return mat
    if (appliedMaterials.has(mat)) return mat
    appliedMaterials.add(mat)

    const uAnimNormScale = { value: scale }
    const uAnimNormStrength = { value: strength }
    const cacheTag = `anim-norm-v1-${isWater ? 'water' : 'surf'}`

    const hasOwnKey =
      Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') &&
      typeof mat.customProgramCacheKey === 'function'
    const prevKey = hasOwnKey ? mat.customProgramCacheKey.bind(mat) : null
    mat.customProgramCacheKey = () => (prevKey ? `${prevKey()}|${cacheTag}` : cacheTag)

    const prevCompile = mat.onBeforeCompile
    mat.onBeforeCompile = (shader, renderer) => {
      if (typeof prevCompile === 'function') prevCompile.call(mat, shader, renderer)

      shader.uniforms.uAnimNormalTex = uAnimNormalTex
      shader.uniforms.uNormOffA = uNormOffA
      shader.uniforms.uNormOffB = uNormOffB
      shader.uniforms.uAnimNormScale = uAnimNormScale
      shader.uniforms.uAnimNormStrength = uAnimNormStrength

      if (!shader.vertexShader.includes('vAnimNormWPos')) {
        shader.vertexShader =
          'varying vec3 vAnimNormWPos;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
  vec4 animNLocal = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
    animNLocal = batchingMatrix * animNLocal;
  #endif
  #ifdef USE_INSTANCING
    animNLocal = instanceMatrix * animNLocal;
  #endif
  vAnimNormWPos = (modelMatrix * animNLocal).xyz;`,
          )
      }

      if (!shader.fragmentShader.includes('uAnimNormalTex')) {
        const uvExpr = isWater
          ? 'vAnimNormWPos.xz * uAnimNormScale'
          : '(vAnimNormWPos.xz + vec2(vAnimNormWPos.y * 0.43, vAnimNormWPos.y * 0.29)) * uAnimNormScale'
        const octBScale = isWater ? '1.63' : '1.37'
        const blendExpr = isWater
          ? '(animN1.xy * 0.55 + animN2.xy * 0.45) * uAnimNormStrength'
          : '(animN1.xy + animN2.xy) * (0.5 * uAnimNormStrength)'

        shader.fragmentShader =
          `uniform sampler2D uAnimNormalTex;
uniform vec2 uNormOffA;
uniform vec2 uNormOffB;
uniform float uAnimNormScale;
uniform float uAnimNormStrength;
varying vec3 vAnimNormWPos;
` +
          shader.fragmentShader.replace(
            '#include <normal_fragment_maps>',
            `#include <normal_fragment_maps>
  {
    vec2 animUv = ${uvExpr};
    vec3 animN1 = texture2D(uAnimNormalTex, animUv + uNormOffA).xyz * 2.0 - 1.0;
    vec3 animN2 = texture2D(uAnimNormalTex, animUv * ${octBScale} + uNormOffB).xyz * 2.0 - 1.0;
    vec2 animPerturb = ${blendExpr};
    vec3 animUp = abs(normal.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 animT = normalize(cross(animUp, normal));
    vec3 animB = cross(normal, animT);
    normal = normalize(normal + animT * animPerturb.x + animB * animPerturb.y);
  }`,
          )
      }
    }

    appliedCount++
    mat.needsUpdate = true
    return mat
  }

  function getStats() {
    return {
      appliedCount,
      textureSize: tex?.image?.width || 0,
      offsetA: { x: uNormOffA.value.x, y: uNormOffA.value.y },
      offsetB: { x: uNormOffB.value.x, y: uNormOffB.value.y },
      disposed,
    }
  }

  function dispose() {
    if (disposed) return
    disposed = true
    if (ownsTexture && tex && typeof tex.dispose === 'function') {
      tex.dispose()
    }
  }

  return {
    texture: tex,
    uniforms: { uAnimNormalTex, uNormOffA, uNormOffB },
    update,
    applyToMaterial,
    getStats,
    dispose,
  }
}
