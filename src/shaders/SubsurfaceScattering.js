import { sunDir } from './surfaces.js'

/**
 * View-dependent back-lit Subsurface Scattering (SSS) translucency injection
 * for foliage leaves, grass blades, Kestrel's red scarf, Emul's ears, and skin.
 * Safely skips NodeMaterials (WebGPURenderer uses TSL).
 */
export function applySubsurfaceScattering(
  material,
  { color = 0xffbe6b, power = 3.0, distortion = 0.35, scale = 0.42 } = {},
) {
  if (!material || material.isNodeMaterial) return material
  const prev = material.onBeforeCompile
  const tint = [
    ((color >> 16) & 255) / 255,
    ((color >> 8) & 255) / 255,
    (color & 255) / 255,
  ]
  material.onBeforeCompile = (shader) => {
    if (prev) prev.call(material, shader)
    shader.uniforms.uSunDir = sunDir
    shader.uniforms.uSSSTint = { value: tint }
    shader.uniforms.uSSSPower = { value: power }
    shader.uniforms.uSSSDistort = { value: distortion }
    shader.uniforms.uSSSScale = { value: scale }
    shader.fragmentShader =
      'uniform vec3 uSunDir, uSSSTint;\nuniform float uSSSPower, uSSSDistort, uSSSScale;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `vec3 sssL = normalize(uSunDir);
        vec3 sssV = normalize(vViewPosition);
        vec3 sssH = normalize(sssL + normal * uSSSDistort);
        float sssDot = pow(clamp(dot(sssV, -sssH), 0.0, 1.0), uSSSPower);
        outgoingLight += diffuseColor.rgb * uSSSTint * sssDot * uSSSScale;
        #include <opaque_fragment>`,
      )
  }
  material.needsUpdate = true
  return material
}
