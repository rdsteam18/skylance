import * as T from 'three'
import { sunDir, rain } from './surfaces.js'
import { windUniforms } from './WindField.js'

/**
 * Raymarched / Multi-Layer Volumetric Clouds shader dome:
 *  - Beer-Lambert absorption & Henyey-Greenstein golden "silver-lining" scattering
 *  - Dynamic weather coverage morph (0.35 Clear -> 0.88 Rainstorm)
 *  - Tier-scaled step count: 32 (Ultra), 16 (High), 2-layer parallax (Mobile)
 */
export function createVolumetricCloudMaterial(tier = 1) {
  const steps = tier >= 3 ? 32 : tier === 2 ? 16 : 2
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.BackSide,
    uniforms: {
      uSunDir: sunDir,
      uRain: rain,
      uWindVector: windUniforms.uWindVector,
      uTime: windUniforms.uWindGustTime,
      uSteps: { value: steps },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec2 uWindVector;
      uniform float uRain, uTime;
      uniform int uSteps;
      varying vec3 vDir;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float fbm(vec2 p) {
        return 0.55 * noise(p) + 0.27 * noise(p * 2.13) + 0.13 * noise(p * 4.31) + 0.05 * noise(p * 8.7);
      }

      void main() {
        if (vDir.y <= 0.02) discard;
        float coverage = mix(0.35, 0.88, uRain);
        vec2 baseUv = vDir.xz / (vDir.y + 0.14) * 1.45 + uWindVector * (uTime * 0.022);
        float density = 0.0;
        float light = 0.0;
        for (int i = 0; i < 32; i++) {
          if (i >= uSteps) break;
          float t = float(i) / max(1.0, float(uSteps - 1));
          vec2 p = baseUv + uSunDir.xz * (t * 0.08);
          float d = smoothstep(1.0 - coverage, 1.0 - coverage + 0.35, fbm(p + t * 0.4));
          density += d * (1.0 - density) * 0.35;
          light += exp(-d * 1.6) * (1.0 - t) * 0.15;
        }
        float sunCos = max(dot(vDir, normalize(uSunDir)), 0.0);
        // Henyey-Greenstein forward scattering silver-lining
        float hg = (1.0 - 0.56) / pow(1.0 + 0.56 - 1.5 * sunCos, 1.5) * 0.28;
        vec3 baseCol = mix(vec3(0.45, 0.52, 0.65), vec3(0.26, 0.31, 0.38), uRain);
        vec3 sunCol = mix(vec3(2.1, 1.45, 0.88), vec3(0.85, 0.92, 1.05), uRain);
        vec3 col = mix(baseCol, sunCol, clamp(light + hg * (1.0 - uRain * 0.7), 0.0, 1.0));
        float horizonFade = smoothstep(0.02, 0.18, vDir.y);
        gl_FragColor = vec4(col, clamp(density * horizonFade, 0.0, 0.92));
      }
    `,
  })
}
