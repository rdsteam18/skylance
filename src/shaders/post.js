import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { sunDir, rain } from './surfaces.js'
import { V, canvas } from '../core/kit.js'

/**
 * Lightweight Anamorphic Sun Lens Flare overlay sprite (works cleanly on both
 * WebGPURenderer and WebGLRenderer with zero extra fullscreen passes).
 */
function createSunFlareSprite(scene) {
  const tex = canvas(256, 64, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2)
    g.addColorStop(0, 'rgba(255, 240, 200, 0.95)')
    g.addColorStop(0.25, 'rgba(255, 196, 120, 0.35)')
    g.addColorStop(0.6, 'rgba(130, 195, 255, 0.08)')
    g.addColorStop(1, 'rgba(0, 0, 0, 0)')
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
  })
  tex.colorSpace = T.SRGBColorSpace
  const mat = new T.SpriteMaterial({
    map: tex,
    color: 0xffd28a,
    transparent: true,
    opacity: 0,
    blending: T.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  })
  const sprite = new T.Sprite(mat)
  sprite.scale.set(220, 18, 1)
  sprite.renderOrder = 999
  sprite.frustumCulled = false
  sprite.visible = false
  scene.add(sprite)
  return sprite
}

export function post(renderer, scene) {
  const isNode = !!renderer?.isWebGPURenderer
  const flareSprite = scene ? createSunFlareSprite(scene) : null
  const _sunWorld = V()
  const _sunNDC = V()

  function disposeFlare() {
    if (!flareSprite) return
    flareSprite.parent?.remove(flareSprite)
    flareSprite.material?.map?.dispose?.()
    flareSprite.material?.dispose?.()
  }

  function updateSunFlare(cam, settings) {
    if (!flareSprite) return
    _sunWorld.copy(cam.position).addScaledVector(sunDir.value, 420)
    _sunNDC.copy(_sunWorld).project(cam)
    const inFront = _sunNDC.z < 1 && _sunNDC.z > -1
    const onScreen = Math.abs(_sunNDC.x) < 1.08 && Math.abs(_sunNDC.y) < 1.08
    if (inFront && onScreen && settings.post && settings.bloom) {
      const falloff = Math.max(0, 1 - Math.hypot(_sunNDC.x * 0.6, _sunNDC.y * 0.8))
      flareSprite.position.copy(_sunWorld)
      const targetOp = falloff * (1 - rain.value * 0.85) * 0.34
      flareSprite.material.opacity += (targetOp - flareSprite.material.opacity) * 0.15
      flareSprite.visible = flareSprite.material.opacity > 0.01
    } else {
      flareSprite.material.opacity *= 0.85
      flareSprite.visible = flareSprite.material.opacity > 0.01
    }
  }

  if (isNode) {
    const renderNodePost = function (s, cam, quality, settings) {
      updateSunFlare(cam, settings)
      return renderer.render(s, cam)
    }
    renderNodePost.dispose = disposeFlare
    return renderNodePost
  }

  const depthTexture = new T.DepthTexture(1, 1)
  depthTexture.format = T.DepthFormat
  depthTexture.type = T.UnsignedIntType
  depthTexture.wrapS = depthTexture.wrapT = T.ClampToEdgeWrapping
  const rt = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
    wrapS: T.ClampToEdgeWrapping,
    wrapT: T.ClampToEdgeWrapping,
    generateMipmaps: false,
    depthBuffer: true,
    stencilBuffer: false,
    depthTexture,
  })
  const u = {
    frame: rt.texture,
    depthTex: rt.depthTexture,
    texel: new T.Vector2(),
    sun: new T.Vector2(),
    inv: new T.Matrix4(),
    previous: new T.Matrix4(),
    rays: 6,
    reflectWet: 0,
    blur: 0,
    ao: true,
    bloom: true,
    edgeAA: true,
  }
  const uniforms = Object.fromEntries(Object.entries(u).map(([k, value]) => [k, { value }]))
  const quad = new FullScreenQuad(
    new T.ShaderMaterial({
      uniforms,
      depthWrite: false,
      depthTest: false,
      vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `varying vec2 v;
 uniform sampler2D frame,depthTex;uniform vec2 texel,sun;uniform mat4 inv,previous;
 uniform int rays;uniform float reflectWet,blur;uniform bool ao,bloom,edgeAA;
 float dep(vec2 p){return texture2D(depthTex,clamp(p,0.,1.)).x;}
 vec3 tap(vec2 p){return texture2D(frame,clamp(p,0.,1.)).rgb;}
 void main(){
  float z=dep(v);vec3 col=tap(v);
  if(edgeAA){
   vec2 dx=vec2(texel.x,0.),dy=vec2(0.,texel.y);
   vec3 a=tap(v-dx),b=tap(v+dx),c=tap(v-dy),d=tap(v+dy);
   vec2 grad=vec2(dot(a-b,vec3(.3,.59,.11)),dot(c-d,vec3(.3,.59,.11)));
   float gl=length(grad);
   if(gl>.18){
    vec2 dir=normalize(vec2(-grad.y,grad.x)+.0001)*texel*.7;
    col=mix(col,(tap(v-dir)+tap(v+dir))*.5,smoothstep(.18,.6,gl)*.65);
   }
  }
  if(z<1.){
   if(ao){
    float occ=0.;
    for(int i=0;i<4;i++){float j=float(i)*1.5707963+.785398;vec2 p=vec2(cos(j),sin(j))*texel*(3.5+float(i)*1.6);
     float delta=(z-dep(v+p))/max(.0001,1.-z);
     occ+=smoothstep(.008,.055,delta)*(1.-smoothstep(.08,.3,delta));}
    col*=1.-.17*occ;
   }
   if(blur>0.){
    vec4 old=previous*inv*vec4(v*2.-1.,z*2.-1.,1.);
    if(abs(old.w)>.0001){
     vec2 vel=clamp((old.xy/old.w*.5+.5-v)*blur,vec2(-.022),vec2(.022));
     col=(2.*col+tap(v+vel*.25)+tap(v+vel*.55)+tap(v+vel))*.2;
    }
   }
   if(reflectWet>0. && v.y<.49){
    vec2 p=v;float ray=z;
    for(int i=0;i<8;i++){p.y+=.036;ray+=.00054;
     if(p.y>=1.)break;
     float d2=dep(p);
     if(d2<ray && d2>z+.0001){col=mix(col,tap(p),reflectWet*.23);break;}}
   }
  }
  if(bloom){
   vec3 glow=vec3(0.);
   for(int i=0;i<6;i++){float j=float(i);vec2 p=v+vec2(cos(j*1.0471976),sin(j*1.0471976))*texel*(2.8+j*2.8);glow+=max(tap(p)-1.24,0.);}
   col+=min(glow*.048,vec3(.78));
  }
  if(sun.x>-.1&&sun.x<1.1&&sun.y<1.2&&sun.y>0.){
   float s=0.;vec2 delta=sun-v;
   float invRays=1./float(rays);
   for(int i=0;i<8;i++){if(i>=rays)break;vec2 p=v+delta*(float(i)*invRays)*.85;s+=step(.99999,dep(p));}
   col+=vec3(1.,.62,.23)*s*invRays*.16*max(0.,1.-length(delta));
   // Subtle anamorphic sun lens flare streak + ghost halo
   float anam=exp(-abs(v.y-sun.y)*48.)*exp(-abs(v.x-sun.x)*2.4);
   vec2 ghost=1.-sun;
   float gdist=length(v-ghost);
   float halo=exp(-gdist*gdist*95.);
   col+=(vec3(1.,.78,.45)*anam*.15+vec3(.45,.75,1.)*halo*.07)*step(.9999,dep(clamp(sun,0.,1.)));
  }
  // Cinematic Golden Hour split-tone + subtle vibrance & crisp contrast
  float luma=dot(col,vec3(.2126,.7152,.0722));
  vec3 grade=mix(vec3(.94,.99,1.06),vec3(1.05,1.0,.93),smoothstep(.15,.75,luma));
  col*=grade;
  col=mix(vec3(luma),col,1.14);
  col=max(col,0.);
  col*=1.-.26*dot(v-.5,v-.5);gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }`,
    }),
  )
  const vp = new T.Matrix4()
  let hasPrev = false
  const renderPost = function (s, cam, quality, settings, speed) {
    updateSunFlare(cam, settings)
    if (quality < 2 || (settings?.isMobile && !settings?.forceUltra)) {
      if (rt.width > 1) rt.setSize(1, 1)
      hasPrev = false
      return renderer.render(s, cam)
    }
    if (!settings.post) {
      // Keep the allocated RT intact across quick toggle-offs to avoid VRAM reallocation hitches.
      hasPrev = false
      return renderer.render(s, cam)
    }
    const { width, height } = renderer.domElement
    if (width <= 0 || height <= 0) return renderer.render(s, cam)
    const rtScale = quality === 3 ? 0.85 : 0.75
    const rtW = Math.max(1, Math.round(width * rtScale))
    const rtH = Math.max(1, Math.round(height * rtScale))
    if (rt.width !== rtW || rt.height !== rtH) {
      rt.setSize(rtW, rtH)
      hasPrev = false
    }
    const prevTarget = renderer.getRenderTarget()
    const prevAutoClear = renderer.autoClear
    u.texel.set(1 / rtW, 1 / rtH)
    try {
      renderer.autoClear = true
      renderer.setRenderTarget(rt)
      renderer.render(s, cam)
      renderer.setRenderTarget(prevTarget)
      _sunNDC.copy(cam.position).addScaledVector(sunDir.value, 100).project(cam)
      u.sun.set(_sunNDC.z > 1 ? -5 : _sunNDC.x * 0.5 + 0.5, _sunNDC.y * 0.5 + 0.5)
      vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
      const safeSpeed = Number.isFinite(speed) ? speed : 0
      const blurAmt = settings.blur && hasPrev ? Math.min(0.38, safeSpeed * 0.014) : 0
      if (blurAmt > 0) u.inv.copy(vp).invert()
      uniforms.blur.value = blurAmt
      uniforms.bloom.value = !!settings.bloom
      uniforms.ao.value = !!settings.ao && quality >= 2
      uniforms.edgeAA.value = quality === 3
      uniforms.rays.value = quality === 3 ? 8 : 6
      uniforms.reflectWet.value = settings.ssr && quality === 3 && rain.value > 0.08 ? rain.value : 0
      quad.render(renderer)
    } finally {
      renderer.setRenderTarget(prevTarget)
      renderer.autoClear = prevAutoClear
    }
    u.previous.copy(vp)
    hasPrev = true
  }
  renderPost.dispose = function () {
    disposeFlare()
    depthTexture.dispose()
    rt.dispose()
    quad.material.dispose()
    quad.dispose()
  }
  return renderPost
}
