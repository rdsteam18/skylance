import * as T from 'three'

/**
 * Custom Screen-Space Ambient Occlusion (SSAO) shader with depth-aware sampling
 * to darken wall/ground contacts, wheel arches, and ruin crevices cleanly.
 */
export const SSAOShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uTexel: { value: new T.Vector2(1 / 1280, 1 / 720) },
    uIntensity: { value: 0.42 },
    uRadius: { value: 3.5 },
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
    uniform float uIntensity, uRadius;
    varying vec2 vUv;
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      float z = texture2D(tDepth, vUv).x;
      if (z >= 0.9999) {
        gl_FragColor = base;
        return;
      }
      float occ = 0.0;
      float invScale = 1.0 / max(0.0002, 1.0 - z);
      for (int i = 0; i < 8; i++) {
        float ang = float(i) * 2.39996;
        vec2 ofs = vec2(cos(ang), sin(ang)) * uTexel * (uRadius + float(i) * 1.15);
        float sz = texture2D(tDepth, clamp(vUv + ofs, 0.0, 1.0)).x;
        float delta = (z - sz) * invScale;
        occ += smoothstep(0.008, 0.055, delta) * (1.0 - smoothstep(0.08, 0.28, delta));
      }
      float ao = clamp(1.0 - occ * (uIntensity / 8.0), 0.35, 1.0);
      gl_FragColor = vec4(base.rgb * ao, base.a);
    }
  `,
}
