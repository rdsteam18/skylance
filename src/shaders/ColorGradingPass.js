import * as T from 'three'

/**
 * Filmic ACES Split-Tone Color Grading shader pass:
 *  - Warm golden highlights (#fff1d6) & cool slate-teal shadows (#cbe0f5)
 *  - Weather-reactive saturation/contrast shift (vibrant clear -> moody storm)
 *  - Subtle lens vignette & adjustable exposure/saturation uniforms
 */
export const ColorGradingShader = {
  uniforms: {
    tDiffuse: { value: null },
    uExposure: { value: 1.02 },
    uSaturation: { value: 1.08 },
    uContrast: { value: 1.04 },
    uRain: { value: 0 },
    uVignette: { value: 0.28 },
    uHighlights: { value: new T.Color(0xfff1d6) },
    uShadows: { value: new T.Color(0xcbe0f5) },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uExposure, uSaturation, uContrast, uRain, uVignette;
    uniform vec3 uHighlights, uShadows;
    varying vec2 vUv;

    void main() {
      vec3 col = texture2D(tDiffuse, vUv).rgb * uExposure;
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));

      // Split-tone grade (cool slate-teal shadows -> warm golden highlights)
      vec3 grade = mix(uShadows, uHighlights, smoothstep(0.18, 0.82, luma));
      col *= mix(vec3(1.0), grade, 0.24 + uRain * 0.08);

      // Weather-adaptive saturation & contrast
      float sat = mix(uSaturation, 0.78, uRain);
      col = mix(vec3(luma), col, sat);
      col = (col - 0.5) * mix(uContrast, 1.08, uRain) + 0.5;
      col = max(col, vec3(0.0));

      // Subtle lens vignette
      vec2 d = vUv - 0.5;
      col *= 1.0 - dot(d, d) * uVignette;

      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
}
