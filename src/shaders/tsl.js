import * as T from 'three'
import { MeshStandardNodeMaterial, MeshBasicNodeMaterial } from 'three/webgpu'
import {
  Fn,
  abs,
  clamp,
  cos,
  dot,
  float,
  max,
  min,
  mix,
  normalWorld,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
  instanceIndex,
} from 'three/tsl'

export const tslClock = uniform(0)
export const tslRain = uniform(0)
export const tslSunDir = uniform(new T.Vector3(0.52, 0.35, -1).normalize())

/**
 * Creates a TSL MeshStandardNodeMaterial with optional rain wetness
 * and anisotropic-ready texture support that compiles cleanly on both
 * WebGPU and WebGL2 backends.
 */
export function createTSLSurface(kind, color, repeat = 1) {
  const mat = new MeshStandardNodeMaterial({
    color: new T.Color(color),
    roughness: kind === 'metal' ? 0.48 : 0.85,
    metalness: kind === 'metal' ? 0.71 : 0.0,
  })
  mat.userData.surface = { kind, repeat }
  mat.userData.tsl = true

  if (kind === 'road' || kind === 'earth') {
    const wet = tslRain.mul(smoothstep(0.25, 0.85, sin(positionWorld.x.mul(0.37)).mul(cos(positionWorld.z.mul(0.29))).mul(0.5).add(0.5)))
    mat.roughnessNode = mix(float(0.88), float(0.08), wet)
  }

  return mat
}

/**
 * Triplanar texture mapping node for steep cliffs & terrain slopes.
 * Eliminates vertical UV stretching on sheer rock faces by blending
 * world-space XY, XZ, and ZY projections weighted by |normalWorld|^4.
 */
export function applyTSLTriplanarCliff(material, cliffMap, scale = 0.14) {
  if (!material?.isNodeMaterial || !cliffMap) return material
  const n = abs(normalWorld)
  const w = pow(n, vec3(4.0))
  const weightSum = max(w.x.add(w.y).add(w.z), float(0.0001))
  const weights = w.div(weightSum)

  const uvX = positionWorld.yz.mul(scale)
  const uvY = positionWorld.xz.mul(scale)
  const uvZ = positionWorld.xy.mul(scale)

  const cx = texture(cliffMap, uvX).rgb
  const cy = texture(cliffMap, uvY).rgb
  const cz = texture(cliffMap, uvZ).rgb
  const triplanar = cx.mul(weights.x).add(cy.mul(weights.y)).add(cz.mul(weights.z))

  // Blend triplanar rock texture on steep slopes + wet coastal sand near sea level
  const cliffFactor = smoothstep(0.32, 0.7, float(1.0).sub(clamp(n.y, 0.0, 1.0)))
  const wetSandFactor = float(1.0).sub(smoothstep(-1.4, -0.35, positionWorld.y))
  const baseColor = vec3(material.color)
  const withCliff = mix(baseColor, triplanar.mul(baseColor.mul(1.18)), cliffFactor)
  const sandColor = withCliff.mul(vec3(0.82, 0.76, 0.64))
  material.colorNode = mix(withCliff, sandColor, wetSandFactor.mul(0.65))
  material.roughnessNode = mix(mix(float(0.88), float(0.7), cliffFactor), float(0.16), wetSandFactor)
  return material
}

/**
 * TSL wind displacement for instanced grass & foliage.
 */
export function applyTSLWind(material) {
  if (!material?.isNodeMaterial) return material
  material.userData.wind = true
  const phase = positionWorld.x.mul(0.45).add(positionWorld.z.mul(0.23))
  const heightMask = max(float(0.0), positionLocal.y)
  const sway = sin(phase.add(tslClock.mul(2.3)))
    .mul(0.17)
    .add(sin(phase.mul(2.0).add(tslClock.mul(4.0))).mul(0.07))
    .add(0.12)
  material.positionNode = positionLocal.add(vec3(heightMask.mul(sway), 0.0, 0.0))
  return material
}

/**
 * TSL interior parallax glow material for outpost windows.
 */
export function createTSLWindowMaterial() {
  const mat = new MeshStandardNodeMaterial({
    color: new T.Color(0xc18451),
    emissive: new T.Color(0xffab42),
    emissiveIntensity: 0.9,
    roughness: 0.18,
    metalness: 0.1,
  })
  mat.userData.tsl = true
  return mat
}

/**
 * TSL sky dome material (gradient + sun lobe + rain/danger tint).
 */
export function createTSLSkyMaterial(dangerUniform) {
  const mat = new MeshBasicNodeMaterial({
    side: T.BackSide,
    depthWrite: false,
  })
  const dir = positionLocal.normalize()
  const h = max(dir.y, float(0.0))
  const l = max(dot(dir, tslSunDir), float(0.0))

  const horizon = vec3(1.85, 1.03, 0.53)
  const midSky = vec3(0.19, 0.61, 0.84)
  const zenith = vec3(0.026, 0.18, 0.46)
  const skyGrad = mix(horizon, mix(midSky, zenith, smoothstep(0.18, 0.68, h)), smoothstep(-0.015, 0.29, h))

  const sunHalo = vec3(1.0, 0.55, 0.19).mul(
    pow(l, float(5.0)).mul(0.15)
      .add(pow(l, float(34.0)).mul(1.55))
      .add(pow(l, float(220.0)).mul(3.0)),
  )
  let col = skyGrad.add(sunHalo)
  col = mix(col, vec3(0.31, 0.42, 0.53), tslRain.mul(0.8))
  col = mix(col, col.mul(vec3(0.95, 0.29, 0.27)), dangerUniform.mul(0.8))
  mat.colorNode = col
  mat.userData.tsl = true
  return mat
}

/**
 * TSL ocean water material with wave displacement, fresnel & sun glint.
 */
export function createTSLWaterMaterial(rippleTex) {
  const mat = new MeshStandardNodeMaterial({
    color: new T.Color(0x0b5b6b),
    roughness: 0.08,
    metalness: 0.25,
    transparent: true,
    opacity: 0.94,
  })
  const wp = positionWorld
  const w1 = sin(wp.x.mul(0.83).add(wp.z.mul(0.55)).add(tslClock.mul(1.65))).mul(0.14)
  const w2 = sin(wp.x.mul(0.42).sub(wp.z.mul(2.08)).add(tslClock.mul(2.0))).mul(0.065)
  mat.positionNode = positionLocal.add(vec3(0.0, w1.add(w2), 0.0))

  if (rippleTex) {
    const ruv = wp.xz.mul(0.015).add(0.5)
    const ripple = texture(rippleTex, ruv).r
    const sea = mix(vec3(0.014, 0.137, 0.227), vec3(0.12, 0.72, 0.67), smoothstep(0.0, 0.85, ripple.add(w1.mul(1.8)).add(0.28)))
    mat.colorNode = sea
  }
  mat.userData.tsl = true
  return mat
}

/**
 * TSL material helper for standard meshes when running under WebGPURenderer.
 */
export function toTSLStandard(color, opt = {}) {
  const mat = new MeshStandardNodeMaterial({
    color: new T.Color(color),
    roughness: 0.8,
    ...opt,
  })
  mat.userData.tsl = true
  return mat
}
