import * as T from 'three'
import { V, shape, tslMode } from '../core/kit.js'
import { ground } from '../world/terrain.js'
import { clock, sunDir } from './surfaces.js'
import { PingPongRippleBuffer } from '../core/pool.js'
import { createTSLWaterMaterial } from './tsl.js'

export function ocean(scene, { isMobile = false } = {}) {
  const ripples = new PingPongRippleBuffer(64)
  const rt = tslMode ? null : new T.WebGLRenderTarget(512, 320, { type: T.HalfFloatType })
  const mirror = new T.PerspectiveCamera(),
    proj = new T.Matrix4(),
    wake = V(),
    _tmpDir = V()
  const segX = isMobile ? 64 : 120
  const segZ = isMobile ? 76 : 140
  const g = new T.PlaneGeometry(580, 880, segX, segZ).rotateX(-Math.PI / 2)
  const p = g.attributes.position,
    depth = []
  for (let i = 0; i < p.count; i++)
    depth.push(Math.max(0, -ground(p.getX(i) + 180, p.getZ(i) - 120) - 1.65))
  g.setAttribute('waterDepth', new T.Float32BufferAttribute(depth, 1))
  const mat = tslMode
    ? createTSLWaterMaterial(ripples.texture)
    : new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          clock,
          sunDir,
          wake: { value: wake },
          rippleTex: { value: ripples.texture },
          image: { value: rt.texture },
          proj: { value: proj },
          reflectOn: { value: false },
        },
        vertexShader: `uniform float clock;uniform vec3 wake;attribute float waterDepth;varying vec3 P,N;varying float depth,crest;
 void wave(vec2 d,float k,float amp,float speed,float swell){
  float a=k*dot(P.xz,d)+clock*speed;
  float h=amp*swell;
  P.xz+=d*cos(a)*h*.55;
  float dy=h*sin(a);
  P.y+=dy;
  crest+=max(0.,sin(a))*h;
  N.xz-=d*k*h*cos(a);
 }
 void main(){
  P=(modelMatrix*vec4(position,1.)).xyz;
  N=vec3(0.,1.,0.);
  depth=waterDepth;
  crest=0.;
  float swell=smoothstep(0.05,1.8,depth);
  // 5 layered rolling Gerstner waves (visible lehre in ocean, lakes, and rivers)
  wave(vec2(.84,.54),0.32,.26,1.35,0.45+0.55*swell);
  wave(vec2(-.42,.91),0.68,.15,1.85,0.45+0.55*swell);
  wave(vec2(.28,-.96),1.38,.09,2.35,0.5+0.5*swell);
  wave(vec2(.92,.39),2.65,.05,2.95,0.65+0.35*swell);
  wave(vec2(-.78,-.62),4.4,.026,3.6,0.75+0.25*swell);
  // Expanding concentric wake ring around swimming player
  float r=distance(P.xz,wake.xz);
  float ring=exp(-r*.22)*sin(r*4.8-clock*6.5)*smoothstep(0.,0.35,depth);
  P.y+=.12*ring;
  crest+=max(0.,ring)*.28;
  gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
 }`,
        fragmentShader: `uniform sampler2D image,rippleTex;uniform bool reflectOn;uniform mat4 proj;uniform vec3 sunDir;uniform float clock;varying float depth,crest;varying vec3 P,N;
 float caustic(vec2 uv,float t){
  float c1=sin(uv.x*2.4+t*1.6+sin(uv.y*1.9-t*1.1));
  float c2=cos(uv.y*2.7-t*1.4+cos(uv.x*2.1+t*1.2));
  return pow(max(0.,(c1+c2)*.5),3.);
 }
 void main(){
  vec3 n=normalize(N);
  vec3 eye=normalize(cameraPosition-P);
  vec3 r=reflect(-eye,n);
  // Dual-octave scrolling ripple micro-normals for sparkling surface detail
  float rip1=texture2D(rippleTex,fract(P.xz*.022+vec2(clock*.015,clock*.008))).r-.5;
  float rip2=texture2D(rippleTex,fract(P.xz*.048-vec2(clock*.011,-clock*.014))).r-.5;
  float micro=sin(P.x*2.1+clock*2.2)*cos(P.z*1.9-clock*1.8)*.04;
  n=normalize(n+vec3((rip1+rip2)*.22+micro,0.,(rip1-rip2)*.22-micro));
  float fresnel=.06+.94*pow(1.-max(dot(n,eye),0.),4.);
  vec3 sky=mix(vec3(1.85,1.08,.62),vec3(.07,.44,.76),smoothstep(0.,.62,r.y));
  vec4 q=proj*vec4(P,1.);
  vec2 uv=q.xy/q.w*.5+.5+n.xz*.038;
  if(reflectOn&&all(lessThan(abs(uv-.5),vec2(.5))))sky=texture2D(image,uv).rgb;
  // Clear turquoise shallows grading into rich deep sapphire ocean
  float absorb=smoothstep(0.,4.5,depth+.28*n.x);
  vec3 shallowCol=vec3(.11,.78,.72);
  vec3 deepCol=vec3(.012,.16,.29);
  vec3 sea=mix(shallowCol,deepCol,absorb);
  // Animated sunlit underwater caustics in lakes, rivers, and coastal shallows
  float cVal=caustic(P.xz*.65,clock)+caustic(P.xz*1.12+vec2(3.7,-1.9),clock*1.25)*.6;
  sea+=vec3(.24,.58,.52)*cVal*(1.-absorb)*0.42;
  // Breaking shoreline surf foam + rolling wave-crest whitecaps
  float waveBand=sin(depth*7.5-clock*3.2+sin(P.x*.35+P.z*.28)*1.6)*.5+.5;
  float shoreFoam=(1.-smoothstep(.02,.52,depth+n.z*.22))*(0.55+0.45*waveBand);
  float whitecap=smoothstep(.20,.44,crest)*(0.55+0.45*smoothstep(-0.3,0.4,rip1+rip2));
  float foam=clamp(shoreFoam+whitecap*.72,0.,1.);
  // Dual-lobe crisp golden sun glitter path across rolling waves
  float specTight=pow(max(0.,dot(r,sunDir)),240.)*6.5;
  float specWide=pow(max(0.,dot(r,sunDir)),28.)*0.65;
  vec3 color=mix(sea,sky,fresnel)+vec3(1.,.82,.52)*(specTight+specWide)+vec3(.92,.97,1.)*foam*0.85;
  color=mix(color,vec3(1.,.76,.52),smoothstep(95.,310.,distance(P,cameraPosition)));
  float alpha=clamp(smoothstep(0.01,0.34,depth)*0.94+foam*0.5,0.,0.97);
  gl_FragColor=vec4(color,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`,
      })
  if (mat) {
    mat.polygonOffset = true
    mat.polygonOffsetFactor = -1
    mat.polygonOffsetUnits = -1
  }
  const plane = shape(scene, g, mat, 180, -1.65, -120)
  plane.renderOrder = 5
  plane.castShadow = plane.receiveShadow = false
  let rippleTick = 0
  let planarReflectEnabled = false
  const rippleStride = isMobile ? 4 : 3
  const updateWater = (renderer, cam, pos, quality) => {
    wake.copy(pos)
    rippleTick++
    const nearWater = !(pos.y > 0.4 && pos.x < 45)
    if (nearWater && rippleTick % rippleStride === 0) {
      if (pos.y < -0.2 || pos.x > 60) {
        const u = ((pos.x * 0.015 + 0.5) % 1 + 1) % 1
        const v = ((pos.z * 0.015 + 0.5) % 1 + 1) % 1
        ripples.disturb(u, v, 2, 0.75)
      }
      ripples.step()
    }
    if (tslMode || !rt) return
    // Disabled by default to eliminate double-scene rendering bottleneck & screen blinking;
    // analytical sky HDRI + Schlick Fresnel gives crisp, flicker-free water reflections.
    const on =
      planarReflectEnabled &&
      quality === 3 &&
      rippleTick % 3 === 0 &&
      (cam.position.x > 44 || Math.abs(cam.position.z + 280) < 65)
    if (!on) {
      mat.uniforms.reflectOn.value = false
      return
    }
    const prevTarget = renderer.getRenderTarget()
    const prevAutoClear = renderer.autoClear
    mat.uniforms.reflectOn.value = true
    mirror.copy(cam)
    mirror.position.y = -3.3 - cam.position.y
    mirror.up.set(0, -1, 0)
    cam.getWorldDirection(_tmpDir)
    _tmpDir.y *= -1
    mirror.lookAt(mirror.position.x + _tmpDir.x, mirror.position.y + _tmpDir.y, mirror.position.z + _tmpDir.z)
    plane.visible = false
    renderer.autoClear = true
    renderer.setRenderTarget(rt)
    renderer.render(scene, mirror)
    renderer.setRenderTarget(prevTarget)
    renderer.autoClear = prevAutoClear
    plane.visible = true
    proj.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse)
  }
  updateWater.setNormals = (tex) => {
    if (tex && mat.uniforms?.rippleTex) mat.uniforms.rippleTex.value = tex
  }
  updateWater.setPlanarReflection = (enabled) => {
    planarReflectEnabled = !!enabled
  }
  return updateWater
}
