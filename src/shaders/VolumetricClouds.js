import * as T from 'three'
import { sunDir, rain } from './surfaces.js'
import { windUniforms } from './WindField.js'

/**
 * Multi-Layer Volumetric Clouds shader dome (WebGL2-safe, zero extra lights):
 *  - Rotated-octave domain-warped FBM for billowing stylized cumulus silhouettes
 *  - Beer-Lambert absorption + powder edge glow & soft Henyey-Greenstein silver lining
 *  - Automatic Dawn / Day / Golden Hour / Dusk / Night / Storm color ramps from sun elevation
 *  - Secondary high-altitude wispy cirrus layer on Medium/Ultra tiers
 *  - Tier-scaled steps: 24 (Ultra), 14 (High/Med), 4-step parallax (Low/Mobile)
 */
export function createVolumetricCloudMaterial(tier = 1) {
  const steps = tier >= 3 ? 24 : tier === 2 ? 14 : 4
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.BackSide,
    uniforms: {
      uSunDir: sunDir,
      uRain: rain,
      uWindVector: windUniforms.uWindVector,
      uWindGust: windUniforms.uWindGust,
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
      uniform float uRain, uTime, uWindGust;
      uniform int uSteps;
      varying vec3 vDir;

      const mat2 OCT_ROT = mat2(0.80, 0.60, -0.60, 0.80);

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.54;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = OCT_ROT * p * 2.07 + vec2(13.1, 7.7);
          a *= 0.48;
        }
        return v;
      }

      void main() {
        if (vDir.y <= 0.015) discard;
        vec3 sDir = normalize(uSunDir);
        float sElev = clamp(sDir.y, -0.3, 1.0);
        float driftSpeed = 0.018 * (0.85 + 0.15 * uWindGust);
        vec2 windShift = uWindVector * (uTime * driftSpeed);

        float coverage = mix(0.40, 0.86, uRain);
        vec2 baseUv = vDir.xz / (vDir.y + 0.15) * 1.42 + windShift;

        // Subtle wind warp for billowing cumulus shapes
        vec2 warp = vec2(fbm(baseUv * 0.72 + vec2(0.0, 2.4)), fbm(baseUv * 0.72 + vec2(4.2, 1.1))) - 0.5;
        vec2 warpedUv = baseUv + warp * 0.24;

        float density = 0.0;
        float transmittance = 1.0;
        float lightAccum = 0.0;
        float thresh = 1.0 - coverage;

        for (int i = 0; i < 24; i++) {
          if (i >= uSteps) break;
          float t = float(i) / max(1.0, float(uSteps - 1));
          vec2 sampleUv = warpedUv + sDir.xz * (t * 0.055) + vec2(t * 0.14, -t * 0.06);
          float n = fbm(sampleUv * (1.0 + t * 0.08));
          float d = smoothstep(thresh, thresh + 0.34, n);
          // Beer-Lambert absorption + powder effect for sunlit cloud crests
          float shadowSample = smoothstep(thresh, thresh + 0.38, fbm(sampleUv + sDir.xz * 0.11));
          float optical = exp(-shadowSample * 2.1);
          float powder = 1.0 - exp(-d * 2.8);
          float stepAlpha = d * 0.28 * (1.0 - t * 0.35);
          lightAccum += transmittance * optical * mix(0.55, 1.15, powder) * stepAlpha;
          transmittance *= (1.0 - stepAlpha);
          density += (1.0 - density) * stepAlpha * 1.15;
          if (density > 0.96) break;
        }

        // High-altitude wispy cirrus layer on medium/ultra tiers
        float cirrus = 0.0;
        if (uSteps >= 12) {
          vec2 cUv = vDir.xz / (vDir.y + 0.28) * 2.3 + windShift * 0.55 + vec2(12.0, -4.0);
          float cShape = fbm(vec2(cUv.x * 1.7, cUv.y * 0.72));
          cirrus = smoothstep(0.58, 0.86, cShape) * 0.28 * (1.0 - density * 0.85) * (1.0 - uRain * 0.7);
        }

        float sunCos = max(dot(vDir, sDir), 0.0);
        // Energy-balanced Henyey-Greenstein silver lining (no hard clipping disc)
        float g = 0.68;
        float hgRaw = (1.0 - g * g) / pow(max(0.08, 1.0 + g * g - 2.0 * g * sunCos), 1.5);
        float hg = clamp(hgRaw * 0.12, 0.0, 0.85) * (1.0 - uRain * 0.78);

        // Smooth sun-elevation color ramps (night -> dawn/dusk -> golden hour -> crisp day)
        float dayAmt = smoothstep(-0.04, 0.28, sElev);
        float goldenAmt = smoothstep(0.0, 0.20, sElev) * (1.0 - smoothstep(0.24, 0.58, sElev));
        float sunsetAmt = smoothstep(-0.06, 0.06, sElev) * (1.0 - smoothstep(0.08, 0.28, sElev));

        vec3 baseNight = vec3(0.10, 0.14, 0.24);
        vec3 baseDay = vec3(0.46, 0.55, 0.72);
        vec3 baseSunset = vec3(0.42, 0.36, 0.50);
        vec3 baseCol = mix(baseNight, baseDay, dayAmt);
        baseCol = mix(baseCol, baseSunset, sunsetAmt * 0.65);
        baseCol = mix(baseCol, vec3(0.24, 0.29, 0.36), uRain);

        vec3 sunNight = vec3(0.32, 0.42, 0.64);
        vec3 sunDay = vec3(1.18, 1.14, 1.08);
        vec3 sunGolden = vec3(1.42, 1.02, 0.66);
        vec3 sunSunset = vec3(1.52, 0.78, 0.48);
        vec3 sunCol = mix(sunNight, sunDay, dayAmt);
        sunCol = mix(sunCol, sunGolden, goldenAmt * 0.75);
        sunCol = mix(sunCol, sunSunset, sunsetAmt * 0.78);
        sunCol = mix(sunCol, vec3(0.68, 0.74, 0.82), uRain * 0.85);

        float lit = clamp(lightAccum / max(0.08, density) + hg * (1.0 - density * 0.4), 0.0, 1.0);
        vec3 cloudCol = mix(baseCol, sunCol, lit);
        // Subtle warm silver-lining boost along thin sunlit rims
        cloudCol += sunCol * hg * (1.0 - density * 0.6) * 0.28;

        vec3 cirrusCol = mix(baseCol, sunCol, 0.82);
        float totalAlpha = clamp(density + cirrus, 0.0, 0.90);
        vec3 finalCol = mix(cirrusCol, cloudCol, clamp(density / max(0.001, totalAlpha), 0.0, 1.0));

        float horizonFade = smoothstep(0.015, 0.19, vDir.y);
        gl_FragColor = vec4(finalCol, totalAlpha * horizonFade);
      }
    `,
  })
}
