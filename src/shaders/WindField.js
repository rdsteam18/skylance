import * as T from 'three'

/**
 * Unified World-Space Turbulent Wind Field shared across grass, tree canopies,
 * scarves/cloth, awnings, lanterns, and airborne particles.
 */
export const windUniforms = {
  uWindVector: { value: new T.Vector2(1.0, 0.35) },
  uWindGustTime: { value: 0 },
  uWindStrength: { value: 1.0 },
}

export function updateWindField(time, strength = 1.0, dirX = 1.0, dirZ = 0.35) {
  windUniforms.uWindGustTime.value = time
  windUniforms.uWindStrength.value = strength
  windUniforms.uWindVector.value.set(dirX, dirZ).normalize()
}

/**
 * Hierarchical multi-frequency wind vertex shader injection:
 *  - Macro gust waves traveling across the Golden Plains
 *  - Cantilever trunk/branch bending (pow(height, 2.0) keeps roots pinned)
 *  - High-frequency leaf/cloth flutter
 */
export function applyWindField(material, { amplitude = 0.18, flutter = 0.06 } = {}) {
  if (!material || material.isNodeMaterial) return material
  const prev = material.onBeforeCompile
  material.onBeforeCompile = (shader) => {
    if (prev) prev.call(material, shader)
    shader.uniforms.uWindVector = windUniforms.uWindVector
    shader.uniforms.uWindGustTime = windUniforms.uWindGustTime
    shader.uniforms.uWindStrength = windUniforms.uWindStrength
    shader.uniforms.uWindAmp = { value: amplitude }
    shader.uniforms.uWindFlutter = { value: flutter }
    shader.vertexShader =
      'uniform vec2 uWindVector;\nuniform float uWindGustTime, uWindStrength, uWindAmp, uWindFlutter;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float hMask = clamp(max(0.0, position.y), 0.0, 3.0);
        float bend = hMask * hMask * 0.45;
        vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
        #ifdef USE_INSTANCING
          wp.xz += instanceMatrix[3].xz;
        #endif
        float macro = sin(dot(wp.xz, uWindVector) * 0.22 + uWindGustTime * 1.9);
        float micro = sin(wp.x * 2.1 + wp.z * 1.7 + uWindGustTime * 5.2);
        vec2 disp = uWindVector * (macro * uWindAmp * bend + micro * uWindFlutter * hMask) * uWindStrength;
        transformed.xz += disp;`,
      )
  }
  material.needsUpdate = true
  return material
}
