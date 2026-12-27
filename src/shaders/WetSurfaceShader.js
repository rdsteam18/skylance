import { rain, clock } from './surfaces.js'

/**
 * Dynamic Wet Surface & Rain-Puddle shader injection (`onBeforeCompile`):
 *  - Porosity albedo darkening on asphalt, soil, stone, and wood (metals stay bright)
 *  - Noise-driven puddle mask pooling on upward-facing surfaces (worldNormal.y > 0.85)
 *  - Mirror-smooth puddle roughness (0.05) with animated raindrop ripple normals
 *  - Cleanly skips NodeMaterials (WebGPURenderer uses TSL roughness node)
 */
export function applyWetSurfaceShader(material, { porosity = 0.72, puddleScale = 0.14 } = {}) {
  if (!material || material.isNodeMaterial) return material
  const prev = material.onBeforeCompile
  material.onBeforeCompile = (shader) => {
    if (prev) prev.call(material, shader)
    shader.uniforms.uWetness = rain
    shader.uniforms.uWetTime = clock
    shader.uniforms.uPorosity = { value: porosity }
    shader.uniforms.uPuddleScale = { value: puddleScale }
    shader.vertexShader =
      'varying vec3 vWetWPos;\nvarying vec3 vWetWNorm;\n' +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvWetWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWetWNorm = normalize(mat3(modelMatrix) * objectNormal);',
      )
    shader.fragmentShader =
      'uniform float uWetness, uWetTime, uPorosity, uPuddleScale;\nvarying vec3 vWetWPos, vWetWNorm;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float wetDark = uWetness * uPorosity;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.48, wetDark);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          float upMask = smoothstep(0.75, 0.92, vWetWNorm.y);
          float puddleNoise = sin(vWetWPos.x * uPuddleScale * 2.1) * cos(vWetWPos.z * uPuddleScale * 1.7) * 0.5 + 0.5;
          float puddle = uWetness * upMask * smoothstep(0.32, 0.72, puddleNoise);
          roughnessFactor = mix(roughnessFactor, 0.05, puddle);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          if (uWetness > 0.05 && vWetWNorm.y > 0.85) {
            float rip = sin(vWetWPos.x * 9.0 + uWetTime * 7.5) * cos(vWetWPos.z * 9.0 - uWetTime * 6.8);
            normal = normalize(normal + vec3(rip * 0.025 * uWetness, rip * 0.025 * uWetness, 0.0));
          }`,
        )
  }
  material.needsUpdate = true
  return material
}
