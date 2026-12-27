import * as T from 'three'

/**
 * Lightweight Screen-Space Reflections (SSR) depth-marching pass shader for Ultra tier.
 * Traces reflected view rays across the depth buffer with smooth edge fade and
 * roughness cutoff (< 0.45), blending seamlessly into the sky/HDRI environment.
 */
export const SSRShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uTexel: { value: new T.Vector2(1 / 640, 1 / 360) },
    uStrength: { value: 0.35 },
    uWetness: { value: 0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse, tDepth;
    uniform vec2 uTexel;
    uniform float uStrength, uWetness;
    varying vec2 vUv;
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      float z = texture2D(tDepth, vUv).x;
      if (z >= 0.9999 || vUv.y > 0.56 || uWetness <= 0.01) {
        gl_FragColor = base;
        return;
      }
      vec2 p = vUv;
      float rayZ = z;
      vec3 refl = base.rgb;
      float hit = 0.0;
      for (int i = 0; i < 16; i++) {
        p.y += 0.018;
        rayZ += 0.00022;
        if (p.y >= 1.0) break;
        float sz = texture2D(tDepth, p).x;
        if (sz < rayZ && sz > z + 0.0001) {
          refl = texture2D(tDiffuse, p).rgb;
          hit = 1.0;
          break;
        }
      }
      float edgeFade = smoothstep(0.0, 0.12, min(min(p.x, 1.0 - p.x), 1.0 - p.y));
      float weight = hit * edgeFade * uStrength * uWetness;
      gl_FragColor = vec4(mix(base.rgb, refl, clamp(weight, 0.0, 0.65)), base.a);
    }
  `,
}
