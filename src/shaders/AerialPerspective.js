import * as T from 'three'
import { sunDir, rain } from './surfaces.js'

/**
 * Physically inspired Rayleigh (cool atmospheric blue) & Mie (warm golden sun)
 * Aerial Perspective with exponential altitude falloff.
 * Skips NodeMaterials cleanly (WebGPURenderer uses TSL fog).
 */
export function applyAerialPerspective(
  material,
  { density = 0.0055, heightFalloff = 0.045, rayleighColor = 0x7cb0e0, mieColor = 0xffca7a } = {},
) {
  if (!material || material.isNodeMaterial) return material
  const prev = material.onBeforeCompile
  const rCol = new T.Color(rayleighColor)
  const mCol = new T.Color(mieColor)
  material.onBeforeCompile = (shader) => {
    if (prev) prev.call(material, shader)
    shader.uniforms.uAPSunDir = sunDir
    shader.uniforms.uAPRain = rain
    shader.uniforms.uAPDensity = { value: density }
    shader.uniforms.uAPFalloff = { value: heightFalloff }
    shader.uniforms.uAPRayleigh = { value: rCol }
    shader.uniforms.uAPMie = { value: mCol }
    shader.vertexShader =
      'varying vec3 vAPWorldPos;\n' +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvAPWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      )
    shader.fragmentShader =
      'uniform vec3 uAPSunDir, uAPRayleigh, uAPMie;\nuniform float uAPDensity, uAPFalloff, uAPRain;\nvarying vec3 vAPWorldPos;\n' +
      shader.fragmentShader.replace(
        '#include <fog_fragment>',
        `vec3 apRay = vAPWorldPos - cameraPosition;
        float apDist = length(apRay);
        vec3 apDir = apRay / max(apDist, 0.001);
        float apAlt = exp(-max(0.0, vAPWorldPos.y) * uAPFalloff);
        float apFactor = clamp(1.0 - exp(-apDist * uAPDensity * (0.45 + 0.55 * apAlt)), 0.0, 0.88);
        float mie = pow(max(dot(apDir, normalize(uAPSunDir)), 0.0), 8.0) * (1.0 - uAPRain * 0.85);
        vec3 apColor = mix(uAPRayleigh, uAPMie, mie);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, apColor, apFactor);`,
      )
  }
  material.needsUpdate = true
  return material
}
