import * as T from 'three'
import { clock, sunDir, rain } from './surfaces.js'

const MAX_WAKES = 16

/**
 * Standalone custom GLSL coastal & river water shader specification featuring:
 *  - 4 layered Gerstner waves
 *  - Dual-frequency scrolling ripple normals
 *  - Depth-based absorption (turquoise shallows -> deep indigo)
 *  - Animated shoreline foam
 *  - Schlick Fresnel (F0 = 0.02) sky reflection
 *  - Dynamic entity wake ring buffer (uWakePoints[16]) & raindrop splash rings
 */
export function createWaterShaderMaterial(rippleTex = null, reflectionTex = null) {
  const wakes = Array.from({ length: MAX_WAKES }, () => new T.Vector4(0, 0, -9999, 0))
  return new T.ShaderMaterial({
    uniforms: {
      clock,
      sunDir,
      rain,
      uWaterLevel: { value: -1.65 },
      uRippleTex: { value: rippleTex },
      uReflectTex: { value: reflectionTex },
      uReflectOn: { value: false },
      uProj: { value: new T.Matrix4() },
      uWakePoints: { value: wakes },
    },
    vertexShader: `
      uniform float clock;
      attribute float waterDepth;
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying float vDepth;
      void gerstner(vec2 d, float k, float amp, float speed) {
        float a = k * dot(vWorldPos.xz, d) + clock * speed;
        vWorldPos.xz += d * cos(a) * amp * 0.48;
        vWorldPos.y += amp * sin(a);
        vNormal.xz -= d * k * amp * cos(a);
      }
      void main() {
        vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
        vNormal = vec3(0.0, 1.0, 0.0);
        vDepth = waterDepth;
        gerstner(vec2(0.83, 0.55), 0.9, 0.14, 1.65);
        gerstner(vec2(0.20, -0.98), 2.1, 0.065, 2.05);
        gerstner(vec2(-0.76, 0.65), 3.4, 0.04, 2.65);
        gerstner(vec2(0.92, 0.39), 5.1, 0.024, 3.25);
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
      }
    `,
    fragmentShader: `
      uniform float clock, rain;
      uniform vec3 sunDir;
      uniform bool uReflectOn;
      uniform sampler2D uReflectTex;
      uniform mat4 uProj;
      uniform vec4 uWakePoints[${MAX_WAKES}];
      varying vec3 vWorldPos, vNormal;
      varying float vDepth;
      void main() {
        vec3 n = normalize(vNormal);
        // Dual scrolling detail ripples
        vec2 p = vWorldPos.xz;
        float r1 = sin(p.x * 2.1 + clock * 1.9) * cos(p.y * 1.8 - clock * 1.5);
        float r2 = sin(p.x * 4.3 - clock * 2.8) * cos(p.y * 4.7 + clock * 2.2);
        n = normalize(n + vec3(r1 * 0.04 + r2 * 0.025, 0.0, r1 * 0.03 - r2 * 0.02));
        // Expanding wake rings from moving entities
        float wakeFoam = 0.0;
        for (int i = 0; i < ${MAX_WAKES}; i++) {
          vec4 wk = uWakePoints[i];
          if (wk.w <= 0.0) continue;
          float d = distance(p, wk.xy);
          float ring = sin(d * 5.0 - clock * 7.0) * exp(-d * 0.32) * wk.w;
          wakeFoam += max(0.0, ring) * 0.35;
        }
        // Raindrop splash ripples during storm weather
        if (rain > 0.05) {
          vec2 cell = fract(p * 0.9) - 0.5;
          float drop = smoothstep(0.32, 0.05, abs(length(cell) - fract(clock * 1.6 + dot(floor(p * 0.9), vec2(0.37, 0.71))) * 0.45));
          wakeFoam += drop * rain * 0.22;
        }
        vec3 eye = normalize(cameraPosition - vWorldPos);
        vec3 refl = reflect(-eye, n);
        // Schlick Fresnel with water F0 = 0.02
        float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(n, eye), 0.0), 5.0);
        vec3 sky = mix(vec3(1.82, 0.98, 0.55), vec3(0.09, 0.42, 0.69), smoothstep(0.0, 0.65, refl.y));
        if (uReflectOn) {
          vec4 q = uProj * vec4(vWorldPos, 1.0);
          vec2 uv = q.xy / q.w * 0.5 + 0.5 + n.xz * 0.03;
          if (all(lessThan(abs(uv - 0.5), vec2(0.5)))) sky = texture2D(uReflectTex, uv).rgb;
        }
        vec3 shallow = vec3(0.14, 0.74, 0.68);
        vec3 deep = vec3(0.012, 0.125, 0.22);
        vec3 sea = mix(shallow, deep, smoothstep(0.4, 5.5, vDepth + n.x * 0.35));
        float foam = (1.0 - smoothstep(0.05, 0.62, vDepth + n.z * 0.4 + 0.14 * sin(clock + p.x))) * 0.88 + wakeFoam;
        vec3 sunSpec = vec3(1.0, 0.74, 0.38) * pow(max(0.0, dot(refl, sunDir)), 140.0) * 4.5;
        vec3 color = mix(sea, sky, fresnel) + sunSpec + vec3(0.95, 0.97, 1.0) * min(foam, 1.0);
        float fog = smoothstep(85.0, 290.0, distance(vWorldPos, cameraPosition));
        gl_FragColor = vec4(mix(color, vec3(1.0, 0.72, 0.46), fog), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}
