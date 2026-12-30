import * as T from 'three'

/**
 * Unified World-Space Turbulent Wind Field shared across grass, tree canopies,
 * scarves/cloth, awnings, lanterns, clouds, and airborne particles.
 */
export const windUniforms = {
  uWindVector: { value: new T.Vector2(1.0, 0.35).normalize() },
  uWindGustTime: { value: 0 },
  uWindStrength: { value: 1.0 },
  uWindGust: { value: 1.0 },
  uWindTurbulence: { value: 0.35 },
}

export function updateWindField(time, strength = 1.0, dirX, dirZ) {
  const safeStrength = Number.isFinite(strength) ? Math.max(0, strength) : 1.0
  windUniforms.uWindGustTime.value = time
  windUniforms.uWindStrength.value = safeStrength

  // Gentle rolling gust envelope & turbulence so grass/canopies breathe organically
  const gustWave = 0.5 + 0.5 * Math.sin(time * 0.42 + Math.sin(time * 0.17) * 1.6)
  const microRipple = 0.5 + 0.5 * Math.sin(time * 1.15 + 0.8)
  windUniforms.uWindGust.value = 0.72 + Math.pow(gustWave, 1.5) * 0.7 + microRipple * 0.18
  windUniforms.uWindTurbulence.value = Math.min(1.8, 0.25 + safeStrength * 0.28 + gustWave * 0.3)

  if (typeof dirX === 'number' && typeof dirZ === 'number') {
    const len = Math.hypot(dirX, dirZ)
    if (len > 1e-4) windUniforms.uWindVector.value.set(dirX / len, dirZ / len)
  } else {
    // Organic gentle meander when caller only supplies (time, strength)
    const angle = 0.336 + Math.sin(time * 0.09) * 0.2 + Math.sin(time * 0.23) * 0.07
    windUniforms.uWindVector.value.set(Math.cos(angle), Math.sin(angle))
  }
}

/**
 * Hierarchical multi-frequency wind vertex shader injection:
 *  - Two non-parallel traveling gust wave bands (breaks up repetitive stripes)
 *  - Rolling gust envelope across the Golden Plains & hillside canopies
 *  - Cantilever trunk/branch bending with subtle arc-length droop (roots pinned)
 *  - Cross-wind high-frequency leaf/cloth flutter
 */
export function applyWindField(material, { amplitude = 0.18, flutter = 0.06 } = {}) {
  if (!material || material.isNodeMaterial) return material
  const prev = material.onBeforeCompile
  material.onBeforeCompile = (shader) => {
    if (prev) prev.call(material, shader)
    shader.uniforms.uWindVector = windUniforms.uWindVector
    shader.uniforms.uWindGustTime = windUniforms.uWindGustTime
    shader.uniforms.uWindStrength = windUniforms.uWindStrength
    shader.uniforms.uWindGust = windUniforms.uWindGust
    shader.uniforms.uWindTurbulence = windUniforms.uWindTurbulence
    shader.uniforms.uWindAmp = { value: amplitude }
    shader.uniforms.uWindFlutter = { value: flutter }
    shader.vertexShader =
      `uniform vec2 uWindVector;
uniform float uWindGustTime, uWindStrength, uWindGust, uWindTurbulence, uWindAmp, uWindFlutter;
` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float hMask = clamp(max(0.0, position.y), 0.0, 2.8);
        float bend = min(2.2, hMask * hMask * 0.42);
        #ifdef USE_INSTANCING
          vec3 wp = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
        #else
          vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
        #endif
        vec2 perp = vec2(-uWindVector.y, uWindVector.x);
        // Primary rolling gust wave + diagonal secondary ripple to eliminate uniform stripes
        float p1 = dot(wp.xz, uWindVector) * 0.095 - uWindGustTime * 1.45;
        float p2 = dot(wp.xz, normalize(uWindVector + perp * 0.55)) * 0.21 - uWindGustTime * 2.25;
        float macro = sin(p1) * 0.62 + sin(p2 + sin(p1 * 0.5)) * 0.38;
        float gustCrest = 0.72 + 0.55 * smoothstep(-0.35, 0.85, macro);
        float micro = sin(wp.x * 2.3 + wp.z * 1.9 + uWindGustTime * 5.4);
        float crossF = cos(wp.x * 1.7 - wp.z * 2.5 + uWindGustTime * 4.3);
        float force = uWindStrength * uWindGust;
        vec2 sway = uWindVector * (macro * uWindAmp * bend * gustCrest);
        vec2 flutterDisp = (uWindVector * micro + perp * crossF * 0.65) * (uWindFlutter * hMask * uWindTurbulence);
        vec2 disp = (sway + flutterDisp) * force;
        transformed.xz += disp;
        // Subtle arc-preserving dip so tall grass/branches flex instead of stretching
        transformed.y -= min(hMask * 0.22, dot(disp, disp) * 0.18 / max(0.35, hMask));`,
      )
  }
  material.needsUpdate = true
  return material
}
