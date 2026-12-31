import * as T from 'three'
import { standard, tslMode } from '../core/kit.js'
import { packedTextures } from './texture-pack.js'
import {
  tslClock,
  tslRain,
  tslSunDir,
  createTSLSurface,
  applyTSLTriplanarCliff,
  applyTSLWind,
  createTSLWindowMaterial,
} from './tsl.js'

export const clock = { value: 0 },
  rain = { value: 0 },
  sunDir = { value: new T.Vector3(0.52, 0.35, -1).normalize() }

export function syncShaderUniforms(time, rainVal) {
  clock.value = time
  rain.value = rainVal
  tslClock.value = time
  tslRain.value = rainVal
  tslSunDir.value.copy(sunDir.value)
}

export function paintSurface(color, metalness = 0.62) {
  if (tslMode) {
    return createTSLSurface('metal', color, 1)
  }
  return new T.MeshPhysicalMaterial({
    color,
    roughness: 0.22,
    metalness,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    reflectivity: 0.9,
  })
}

export function surface(kind, color, repeat = 1) {
  if (tslMode) {
    return createTSLSurface(kind, color, repeat)
  }
  const thin = ['cloth', 'skin', 'leaf'].includes(kind)
  const m = thin
    ? new T.MeshPhysicalMaterial({
        color,
        roughness: 0.82,
        sheen: 0.45,
        sheenColor: new T.Color(color).lerp(new T.Color(0xffd28a), 0.35),
        thickness: 0.35,
      })
    : standard(color, { roughness: kind === 'metal' ? 0.42 : 1, metalness: kind === 'metal' ? 0.78 : 0 })
  m.userData.surface = { kind, repeat }
  if (thin)
    m.onBeforeCompile = (s) => {
      s.uniforms.thin = { value: m.thicknessMap }
      s.uniforms.sunDir = sunDir
      s.fragmentShader =
        'uniform sampler2D thin;\nuniform vec3 sunDir;\n' +
        s.fragmentShader.replace(
          '#include <opaque_fragment>',
          `float sssBack = pow(max(0.0, dot(normalize(-vViewPosition), normalize(sunDir))), 2.5);
          outgoingLight += diffuseColor.rgb * (0.16 * (1.0 - abs(normal.z)) + 0.28 * sssBack) * vec3(1.15, 0.88, 0.55);
          #include <opaque_fragment>`,
        )
    }
  m.normalScale.setScalar(kind === 'earth' ? 0.48 : 0.72)
  if (kind === 'road' || kind === 'earth')
    m.onBeforeCompile = (s) => {
      s.uniforms.rain = rain
      s.uniforms.t = clock
      s.fragmentShader =
        'uniform float rain,t;\n' +
        s.fragmentShader
          .replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
            #ifdef USE_MAP
              float wet=rain*smoothstep(0.25,0.78,texture2D(map,vMapUv*0.45).g);
            #else
              float wet=rain*0.5;
            #endif
            roughnessFactor=mix(roughnessFactor,.075,wet);diffuseColor.rgb*=1.-.38*wet;`,
          )
          .replace(
            '#include <normal_fragment_maps>',
            `#include <normal_fragment_maps>
            #ifdef USE_MAP
              normal.xy+=wet*.045*sin(180.*vMapUv+t*9.);normal=normalize(normal);
            #endif`,
          )
    }
  return m
}

/**
 * Triplanar cliff shader for steep rock faces & terrain slopes.
 * Works via TSL on WebGPURenderer and GLSL onBeforeCompile on WebGLRenderer.
 */
export function applyTriplanarCliff(material, cliffMap, scale = 0.14) {
  if (!cliffMap) return material
  const isMobile = typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
  if (isMobile) return material
  if (material?.isNodeMaterial) {
    return applyTSLTriplanarCliff(material, cliffMap, scale)
  }
  const prev = material.onBeforeCompile
  material.onBeforeCompile = (s) => {
    if (prev) prev.call(material, s)
    s.uniforms.cliffMap = { value: cliffMap }
    s.uniforms.triScale = { value: scale }
    s.vertexShader =
      'varying vec3 vTriPos; varying vec3 vTriNormal;\n' +
      s.vertexShader.replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvTriPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvTriNormal = normalize(mat3(modelMatrix) * objectNormal);',
      )
    s.fragmentShader =
      'uniform sampler2D cliffMap; uniform float triScale;\nvarying vec3 vTriPos; varying vec3 vTriNormal;\n' +
      s.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec3 tn = abs(normalize(vTriNormal));
        vec3 tw = pow(tn, vec3(4.0));
        tw /= max(tw.x + tw.y + tw.z, 0.0001);
        vec3 triCol = texture2D(cliffMap, vTriPos.yz * triScale).rgb * tw.x
                    + texture2D(cliffMap, vTriPos.xz * triScale).rgb * tw.y
                    + texture2D(cliffMap, vTriPos.xy * triScale).rgb * tw.z;
        float cliffMix = smoothstep(0.35, 0.72, 1.0 - clamp(tn.y, 0.0, 1.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, triCol * diffuseColor.rgb * 1.15, cliffMix);`,
      )
  }
  material.needsUpdate = true
  return material
}

export function gust(m) {
  if (m?.isNodeMaterial) return applyTSLWind(m)
  m.userData.wind = true
  let compile = m.onBeforeCompile
  m.onBeforeCompile = (s) => {
    compile.call(m, s)
    s.uniforms.clock = clock
    s.vertexShader =
      'uniform float clock;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  #ifdef USE_INSTANCING
   float a = dot(instanceMatrix[3].xz,vec2(.45,.23));
   transformed.x+=max(0.,position.y)*(.17*sin(a+clock*2.3)+.07*sin(a*2.+clock*4.)+.12);
  #endif`,
      )
  }
  return m
}

export function windowMaterial() {
  if (tslMode) return createTSLWindowMaterial()
  const m = standard(0xc18451, { emissive: 0xffab42, roughness: 0.14, metalness: 0.2 })
  m.onBeforeCompile = (s) => {
    s.vertexShader =
      'varying vec3 viewRay; varying vec2 pane; varying vec3 wPos;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  mat4 M=modelMatrix;
  #ifdef USE_INSTANCING
   M=M*instanceMatrix;
  #endif
  wPos=(M*vec4(position,1.)).xyz;
  viewRay=(vec4(wPos-cameraPosition,0.)*M).xyz;pane=uv;`,
      )
    s.fragmentShader =
      'varying vec3 viewRay; varying vec2 pane; varying vec3 wPos;\n' +
      s.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
   vec3 d=normalize(viewRay);vec2 p=pane-.5;vec2 hit=(sign(d.xy)*.5-p)/(d.xy+1.e-5);
   float depth=min(.78,min(hit.x,hit.y));vec2 room=p+depth*d.xy;
   float roomSeed=fract(sin(dot(floor(wPos.xz*.5+wPos.y*.3),vec2(12.9898,78.233)))*43758.5453);
   float furn=step(room.y,-.13)*step(abs(room.x+(roomSeed-.5)*.28),.26);
   float lamp=smoothstep(.45,.0,length(room-vec2((roomSeed-.5)*.3,.25)));
   vec3 warmTint=mix(vec3(1.65,1.05,.62),vec3(.75,1.15,1.45),step(.78,roomSeed));
   float lit=mix(.22,.95,smoothstep(.15,.45,roomSeed));
   totalEmissiveRadiance*=lit*(.26+(.48+depth)*(1.-furn*.82)+lamp*.45)*warmTint;
  `,
      )
  }
  return m
}

// Material variants share color references so curses, brakes and damage still animate.
export function materialController(renderer, scene, maxAnisotropy = 8) {
  const format = renderer.extensions?.has?.('WEBGL_compressed_texture_s3tc')
    ? T.RGB_S3TC_DXT1_Format
    : renderer.extensions?.has?.('WEBGL_compressed_texture_etc')
      ? T.RGB_ETC2_Format
      : null
  const variants = new WeakMap(),
    originals = new WeakMap()
  const maps = new Map()
  function lightMaterial(m) {
    if (m?.isNodeMaterial) return m
    if (variants.has(m)) return variants.get(m)
    const out = new T.MeshLambertMaterial({
      map: m.map,
      side: m.side,
      vertexColors: m.vertexColors,
      emissiveMap: m.emissiveMap,
      flatShading: m.flatShading,
    })
    out.color = m.color
    out.emissive = m.emissive
    Object.defineProperty(out, 'emissiveIntensity', {
      get: () => m.emissiveIntensity,
      configurable: true,
    })
    if (m.userData.wind) gust(out)
    if (['earth', 'road'].includes(m.userData.surface?.kind))
      out.onBeforeCompile = (s) => {
        s.uniforms.rain = rain
        s.fragmentShader =
          'uniform float rain;\n' +
          s.fragmentShader.replace(
            '#include <map_fragment>',
            '#include <map_fragment>\ndiffuseColor.rgb*=1.-rain*.32;',
          )
      }
    variants.set(m, out)
    return out
  }
  return (profile) => {
    for (const pack of maps.values()) for (const t of Object.values(pack)) t.dispose()
    maps.clear()
    const seen = new Set()
    scene.traverse((o) => {
      if (!o.isMesh) return
      const src = originals.get(o) || o.material
      if (!src?.isMeshStandardMaterial && !src?.isNodeMaterial) return
      originals.set(o, src)
      const spec = src.userData?.surface
      if (spec && !seen.has(src)) {
        const { kind, repeat } = spec,
          id = kind + repeat
        if (!maps.has(id))
          maps.set(id, packedTextures(kind, profile.texture, format, repeat, maxAnisotropy))
        const { map, orm, normalMap } = maps.get(id)
        const hadMap = !!src.map, hadNormal = !!src.normalMap, hadOrm = !!src.roughnessMap, hadMetal = !!src.metalnessMap
        src.map = map
        src.normalMap = normalMap || null
        src.aoMap = src.roughnessMap = orm || null
        if (src.isMeshPhysicalMaterial) src.thicknessMap = orm || null
        if (kind === 'metal') src.metalnessMap = orm || null
        if (hadMap !== !!src.map || hadNormal !== !!src.normalMap || hadOrm !== !!src.roughnessMap || hadMetal !== !!src.metalnessMap) {
          src.needsUpdate = true
        }
        if (variants.has(src)) variants.get(src).map = map
        seen.add(src)
      }
      o.material = profile.shadow || src?.isNodeMaterial ? src : lightMaterial(src)
    })
    return format === T.RGB_S3TC_DXT1_Format ? 'BC1' : format ? 'ETC2' : 'RGBA4'
  }
}
