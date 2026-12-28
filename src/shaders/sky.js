import * as T from 'three'
import { uniform } from 'three/tsl'
import { V, PI, TAU, cos, sin, shape, canvas, random } from '../core/kit.js'
import { clock, rain, sunDir } from './surfaces.js'
import { createTSLSkyMaterial } from './tsl.js'

export function atmosphere(scene, renderer) {
  const isNode = !!renderer?.isWebGPURenderer
  const dangerNode = uniform(0)
  const noise = canvas(256, 256, (c) => {
    const r = random()
    for (let i = 0; i < 65536; i++) {
      let v = r(0, 256) | 0
      c.fillStyle = 'rgb(' + [v, v, v] + ')'
      c.fillRect(i % 256, i >> 8, 1, 1)
    }
  })
  noise.wrapS = noise.wrapT = T.RepeatWrapping
  noise.colorSpace = T.NoColorSpace
  const skyMat = isNode
    ? createTSLSkyMaterial(dangerNode)
    : new T.ShaderMaterial({
        uniforms: { sun: sunDir, t: clock, rain, noiseTex: { value: noise }, danger: { value: 0 } },
        side: T.BackSide,
        depthWrite: false,
        vertexShader: `varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec3 ray;uniform vec3 sun;uniform float rain,t,danger;uniform sampler2D noiseTex;
  float noise2(vec2 p){vec2 f=fract(p);return texture2D(noiseTex,(floor(p)+f*f*(3.-2.*f)+.5)/256.).r;}
  float cloud(vec2 p){return .56*noise2(p)+.26*noise2(p*2.45)+.12*noise2(p*5.3)+.06*noise2(p*11.5);}
  void main(){
   vec3 d=normalize(ray);float h=max(d.y,0.);float l=max(dot(d,sun),0.);
   vec3 col=mix(vec3(1.92,1.10,.58),mix(vec3(.18,.64,.89),vec3(.022,.16,.44),smoothstep(.16,.68,h)),smoothstep(-.02,.27,h));
   vec2 p=d.xz*2.3/(h+.075)+vec2(.021*t,.004*t);
   float a=cloud(p);float shadow=cloud(p+vec2(.14,.22));
   float rim=smoothstep(.46,.62,a)*(1.-smoothstep(.60,.74,a))*pow(l,2.)*1.2;
   vec3 clouds=mix(vec3(.58,.49,.56),vec3(2.45,1.82,1.12),smoothstep(-.15,.11,a-shadow))+vec3(1.0,.82,.46)*rim;
   col=mix(col,clouds,smoothstep(.50,.63,a)*smoothstep(.008,.09,h)*.92);
   col+=vec3(1.,.62,.24)*(.18*pow(l,4.)+1.65*pow(l,30.)+3.2*pow(l,420.)+10.*smoothstep(.9987,.9991,l));
   col=mix(col,vec3(.30,.40,.52),rain*.8);col=mix(col,col*vec3(.95,.29,.27),danger*.8);
   gl_FragColor=vec4(col,1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`,
      })
  const sky = shape(scene, new T.SphereGeometry(680, 48, 24), skyMat)
  sky.renderOrder = -50
  sky.castShadow = sky.receiveShadow = false
  let env = null
  function setEnvironment(on) {
    if (!on) {
      scene.environment = null
      env?.dispose()
      env = null
      return
    }
    if (env) return
    // Linear HDR radiance, including a bright solar lobe for metallic highlights.
    let pixels = new Float32Array(256 * 128 * 4)
    for (let i = 0; i < 32768; i++) {
      const u = ((i % 256) / 256 - 0.5) * TAU,
        v = ((i >> 8) / 128 - 0.5) * PI,
        y = sin(v)
      const s =
        Math.pow(Math.max(0, V(cos(u) * cos(v), y, sin(u) * cos(v)).dot(sunDir.value)), 380) * 34
      pixels.set(
        y < 0
          ? [0.26, 0.18, 0.145, 1]
          : [1.4 - y * 1.18 + s, 1.08 - y * 0.57 + s * 0.69, 0.78 + s * 0.38, 1],
        i * 4,
      )
    }
    const tex = new T.DataTexture(pixels, 256, 128, T.RGBAFormat, T.FloatType)
    tex.needsUpdate = true
    tex.mapping = T.EquirectangularReflectionMapping
    if (!isNode) {
      const pm = new T.PMREMGenerator(renderer)
      env = pm.fromEquirectangular(tex)
      scene.environment = env.texture
      pm.dispose()
    } else {
      env = tex
      scene.environment = tex
    }
    tex.dispose?.()
    scene.environmentIntensity = 1.35
  }
  scene.fog = new T.FogExp2(0xffddaa, 0.0068)
  const light = new T.DirectionalLight(0xffdb94, 3.4)
  const rim = new T.DirectionalLight(0xffca80, 0.95)
  rim.position.set(-18, 12, 24)
  scene.add(light, light.target, rim, new T.HemisphereLight(0x8ed6ff, 0x7c6148, 1.48))
  light.castShadow = true
  Object.assign(light.shadow.camera, { left: -28, right: 28, top: 28, bottom: -28, near: 1, far: 144 })
  light.shadow.bias = -0.00038
  light.shadow.normalBias = 0.027
  light.shadow.radius = 2
  return {
    sky,
    light,
    setEnvironment,
    update(cam, target, elevation, boss) {
      sky.position.copy(cam.position)
      sky.scale.setScalar((cam.far * 0.92) / 680)
      sunDir.value.set(0.162, Math.tan((elevation * PI) / 180), -1).normalize()
      if (isNode) dangerNode.value = boss
      else sky.material.uniforms.danger.value = boss
      light.position.copy(target).addScaledVector(sunDir.value, 74)
      light.target.position.copy(target)
      light.color.set(0xffdfaa).lerp(new T.Color(0xff6353), boss)
      light.intensity = (3.05 + sunDir.value.y * 1.3) * (1 - rain.value * 0.58)
      scene.fog.color
        .set(0xffdeb7)
        .lerp(new T.Color(0x9ba6b0), rain.value)
        .lerp(new T.Color(0xc47370), boss)
    },
  }
}
