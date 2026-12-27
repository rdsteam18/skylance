import * as T from 'three'

/**
 * Sobel Tangent-Space Normal Map generator (RGBA8 linear, WebGPU + WebGL2 safe)
 * from any scalar Float32Array heightfield.
 */
export function buildSobelNormalMap(height, size, strength = 2.0, repeat = 1) {
  const data = new Uint8Array(size * size * 4)
  const mask = size - 1
  for (let y = 0; y < size; y++) {
    const ym = (y - 1) & mask
    const yp = (y + 1) & mask
    for (let x = 0; x < size; x++) {
      const xm = (x - 1) & mask
      const xp = (x + 1) & mask
      const tl = height[ym * size + xm],
        tc = height[ym * size + x],
        tr = height[ym * size + xp]
      const ml = height[y * size + xm],
        mr = height[y * size + xp]
      const bl = height[yp * size + xm],
        bc = height[yp * size + x],
        br = height[yp * size + xp]
      const dX = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * strength
      const dY = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * strength
      const invLen = 1 / Math.hypot(dX, dY, 1)
      const p = (y * size + x) * 4
      data[p] = Math.round(((-dX * invLen) * 0.5 + 0.5) * 255)
      data[p + 1] = Math.round(((-dY * invLen) * 0.5 + 0.5) * 255)
      data[p + 2] = Math.round((invLen * 0.5 + 0.5) * 255)
      data[p + 3] = 255
    }
  }
  const tex = new T.DataTexture(data, size, size, T.RGBAFormat, T.UnsignedByteType)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.repeat.set(repeat, repeat)
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

/**
 * Reoriented Normal Mapping (RNM) detail normal blend shader hook.
 * Fades high-frequency micro-relief out cleanly with camera distance to avoid aliasing.
 */
export function applyDetailNormalRNM(material, detailNormalMap, { tiling = 16.0, strength = 0.65 } = {}) {
  if (!material || material.isNodeMaterial || !detailNormalMap) return material
  const prev = material.onBeforeCompile
  material.onBeforeCompile = (shader) => {
    if (prev) prev.call(material, shader)
    shader.uniforms.uDetailNormal = { value: detailNormalMap }
    shader.uniforms.uDetailTile = { value: tiling }
    shader.uniforms.uDetailStr = { value: strength }
    shader.vertexShader =
      'varying vec2 vRNMUv;\nvarying float vRNMDist;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvRNMUv = uv;\nvRNMDist = length((modelMatrix * vec4(transformed, 1.0)).xyz - cameraPosition);',
      )
    shader.fragmentShader =
      'uniform sampler2D uDetailNormal;\nuniform float uDetailTile, uDetailStr;\nvarying vec2 vRNMUv;\nvarying float vRNMDist;\n' +
      shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        float rnmFade = smoothstep(26.0, 5.0, vRNMDist) * uDetailStr;
        if (rnmFade > 0.01) {
          vec3 n1 = normalize(normal) + vec3(0.0, 0.0, 1.0);
          vec3 n2 = (texture2D(uDetailNormal, vRNMUv * uDetailTile).xyz * 2.0 - 1.0) * vec3(-1.0, -1.0, 1.0);
          vec3 rnm = normalize(n1 * dot(n1, n2) - n2 * n1.z);
          normal = normalize(mix(normal, rnm, rnmFade));
        }`,
      )
  }
  material.needsUpdate = true
  return material
}
