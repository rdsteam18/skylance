import * as T from 'three'

/**
 * Volumetric Height Fog density helper + Screen-Space Crepuscular God Rays shader.
 * Automatically attenuates rays when looking away from the sun or during heavy rain.
 */
export function heightFogFactor(worldY, distance, { baseDensity = 0.0068, heightFalloff = 0.045 } = {}) {
  const heightAtten = Math.exp(-Math.max(0, worldY) * heightFalloff)
  return 1 - Math.exp(-distance * baseDensity * (0.45 + 0.55 * heightAtten))
}

export const GodRaysShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uSunScreen: { value: new T.Vector2(0.5, 0.72) },
    uDensity: { value: 0.85 },
    uDecay: { value: 0.94 },
    uWeight: { value: 0.16 },
    uRain: { value: 0 },
    uColor: { value: new T.Color(0xffca7a) },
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
    uniform vec2 uSunScreen;
    uniform float uDensity, uDecay, uWeight, uRain;
    uniform vec3 uColor;
    varying vec2 vUv;
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      if (uSunScreen.x < -0.15 || uSunScreen.x > 1.15 || uSunScreen.y < -0.15 || uSunScreen.y > 1.15) {
        gl_FragColor = base;
        return;
      }
      vec2 delta = (uSunScreen - vUv) * (uDensity / 18.0);
      vec2 uv = vUv;
      float illum = 1.0;
      float rays = 0.0;
      for (int i = 0; i < 18; i++) {
        uv += delta;
        float occ = step(0.9998, texture2D(tDepth, clamp(uv, 0.0, 1.0)).x);
        rays += occ * illum * uWeight;
        illum *= uDecay;
      }
      float atten = max(0.0, 1.0 - length(uSunScreen - vUv)) * (1.0 - uRain * 0.82);
      gl_FragColor = vec4(base.rgb + uColor * (rays / 18.0) * atten * 2.2, base.a);
    }
  `,
}
