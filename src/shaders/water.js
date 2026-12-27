import * as T from 'three'
import { V, shape, tslMode } from '../core/kit.js'
import { ground } from '../world/terrain.js'
import { clock, sunDir } from './surfaces.js'
import { PingPongRippleBuffer } from '../core/pool.js'
import { createTSLWaterMaterial } from './tsl.js'

export function ocean(scene) {
  const ripples = new PingPongRippleBuffer(64)
  const rt = tslMode ? null : new T.WebGLRenderTarget(512, 320, { type: T.HalfFloatType })
  const mirror = new T.PerspectiveCamera(),
    proj = new T.Matrix4(),
    wake = V(),
    _tmpDir = V()
  const g = new T.PlaneGeometry(560, 860, 166, 224).rotateX(-Math.PI / 2)
  const p = g.attributes.position,
    depth = []
  for (let i = 0; i < p.count; i++)
    depth.push(Math.max(0, -ground(p.getX(i) + 180, p.getZ(i) - 120) - 1.65))
  g.setAttribute('waterDepth', new T.Float32BufferAttribute(depth, 1))
  const mat = tslMode
    ? createTSLWaterMaterial(ripples.texture)
    : new T.ShaderMaterial({
        uniforms: {
          clock,
          sunDir,
          wake: { value: wake },
          rippleTex: { value: ripples.texture },
          image: { value: rt.texture },
          proj: { value: proj },
          reflectOn: { value: false },
        },
        vertexShader: `uniform float clock;uniform vec3 wake;attribute float waterDepth;varying vec3 P,N;varying float depth;
 void wave(vec2 d,float k,float amp,float speed){
  float a=k*dot(P.xz,d)+clock*speed;P.xz+=d*cos(a)*amp*.5;P.y+=amp*sin(a);N.xz-=d*k*amp*cos(a);
 }
 void main(){P=(modelMatrix*vec4(position,1.)).xyz;N=vec3(0.,1.,0.);depth=waterDepth;
 wave(vec2(.83,.55),1.,.14,1.65);wave(vec2(.2,-.98),2.12,.065,2.);wave(vec2(.9,.44),4.6,.03,3.);
 float r=distance(P.xz,wake.xz);P.y+=.1*exp(-r*.3)*sin(r*5.-clock*6.);
 gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}`,
        fragmentShader: `uniform sampler2D image,rippleTex;uniform bool reflectOn;uniform mat4 proj;uniform vec3 sunDir; uniform float clock;varying float depth;varying vec3 P,N;
 void main(){vec3 n=normalize(N);vec3 eye=normalize(cameraPosition-P);vec3 r=reflect(-eye,n);
 float rip=texture2D(rippleTex,fract(P.xz*.015+.5)).r-.5;
 n=normalize(n+vec3(rip*.18,0.,rip*.18));
 float fresnel=.08+.92*pow(1.-max(dot(n,eye),0.),4.);
 vec3 sky=mix(vec3(1.8,.98,.55),vec3(.09,.42,.69),smoothstep(0.,.65,r.y));
 vec4 q=proj*vec4(P,1.);vec2 uv=q.xy/q.w*.5+.5+n.xz*.033;
 if(reflectOn&&all(lessThan(abs(uv-.5),vec2(.5))))sky=texture2D(image,uv).rgb;
 vec3 sea=mix(vec3(.12,.72,.67),vec3(.014,.137,.227),smoothstep(0.,4.,depth+.3*n.x));
 float foam=1.-smoothstep(.04,.55,depth+n.z+.14*sin(clock+P.x));
 vec3 color=mix(sea,sky,fresnel)+vec3(1.,.72,.36)*pow(max(0.,dot(r,sunDir)),110.)*4.+foam;
 gl_FragColor=vec4(mix(color,vec3(1.,.7,.44),smoothstep(80.,270.,distance(P,cameraPosition))),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
      })
  const plane = shape(scene, g, mat, 180, -1.65, -120)
  plane.castShadow = plane.receiveShadow = false
  let rippleTick = 0
  return (renderer, cam, pos, quality) => {
    wake.copy(pos)
    // Disturb ping-pong ripple buffer near shoreline/wake
    rippleTick++
    if (rippleTick % 2 === 0) {
      if (pos.y < 1.2 || pos.x > 60) {
        const u = ((pos.x * 0.015 + 0.5) % 1 + 1) % 1
        const v = ((pos.z * 0.015 + 0.5) % 1 + 1) % 1
        ripples.disturb(u, v, 2, 0.7)
      }
      ripples.step()
    }
    if (tslMode || !rt) return
    const on = quality === 3 && (cam.position.x > 44 || Math.abs(cam.position.z + 280) < 65)
    mat.uniforms.reflectOn.value = on
    if (!on) return
    mirror.copy(cam)
    mirror.position.y = -3.3 - cam.position.y
    mirror.up.set(0, -1, 0)
    cam.getWorldDirection(_tmpDir)
    _tmpDir.y *= -1
    mirror.lookAt(mirror.position.x + _tmpDir.x, mirror.position.y + _tmpDir.y, mirror.position.z + _tmpDir.z)
    plane.visible = false
    renderer.setRenderTarget(rt)
    renderer.render(scene, mirror)
    renderer.setRenderTarget(null)
    plane.visible = true
    proj.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse)
  }
}
