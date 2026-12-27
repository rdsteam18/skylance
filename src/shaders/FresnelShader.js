/**
 * Physically accurate Schlick Fresnel F0 reflectance constants & shader hook.
 *   F = F0 + (1 - F0) * pow(1 - dot(N, V), 5)
 */
export const FRESNEL_F0 = Object.freeze({
  water: 0.02,
  wetRoad: 0.02,
  clearcoat: 0.04,
  ceramic: 0.04,
  iron: 0.56,
  vorpalSteel: 0.9,
})

export function schlickFresnel(cosTheta, f0 = FRESNEL_F0.water) {
  const m = Math.max(0, Math.min(1, 1 - cosTheta))
  const m2 = m * m
  return f0 + (1 - f0) * m2 * m2 * m
}

/**
 * Adds a subtle golden-hour grazing Fresnel rim highlight to character,
 * mount, or metallic materials via onBeforeCompile (skips NodeMaterials).
 */
export function applyFresnelRim(material, { f0 = FRESNEL_F0.clearcoat, color = [1.0, 0.82, 0.52], strength = 0.22 } = {}) {
  if (!material || material.isNodeMaterial) return material
  const prev = material.onBeforeCompile
  material.onBeforeCompile = (shader) => {
    if (prev) prev.call(material, shader)
    shader.uniforms.uRimF0 = { value: f0 }
    shader.uniforms.uRimColor = { value: color }
    shader.uniforms.uRimStrength = { value: strength }
    shader.fragmentShader =
      'uniform float uRimF0, uRimStrength;\nuniform vec3 uRimColor;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `float ndv = clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
        float m = 1.0 - ndv;
        float fres = uRimF0 + (1.0 - uRimF0) * (m * m * m * m * m);
        outgoingLight += uRimColor * fres * uRimStrength;
        #include <opaque_fragment>`,
      )
  }
  material.needsUpdate = true
  return material
}
