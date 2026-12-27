import {
  AdditiveBlending, Color, HalfFloatType, InstancedMesh, MeshBasicNodeMaterial,
  MeshStandardNodeMaterial, NearestFilter, OctahedronGeometry, QuadMesh,
  RenderTarget, UnsignedByteType, Vector2, Vector3,
} from 'three/webgpu'
import {
  cameraViewMatrix, float, fract, instanceIndex, mix, normalize, positionGeometry,
  positionWorld, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4,
} from 'three/tsl'

// Raster GPGPU works on the WebGL2 backend as well as WebGPU. One permanently
// allocated pair per field. Only texture bindings change during a step.
function field(renderer,size,type,shader) {
  const options={type,depthBuffer:false,stencilBuffer:false,generateMipmaps:false,
    magFilter:NearestFilter,minFilter:NearestFilter}
  const a=new RenderTarget(size,size,options), b=new RenderTarget(size,size,options)
  const source=texture(a.texture), current=texture(a.texture)
  const init=uniform(1)
  const material=new MeshBasicNodeMaterial({depthTest:false,depthWrite:false,toneMapped:false})
  material.fragmentNode=shader(source,init)
  const quad=new QuadMesh(material)
  let from=a,to=b
  function advance() {
    source.value=from.texture
    renderer.setRenderTarget(to)
    quad.render(renderer)
    current.value=to.texture
    const swap=from
    from=to
    to=swap
    init.value=0
  }
  return {
    current,advance,
    async warm() {
      const original=renderer.getRenderTarget()
      try {
        // Clear both histories before the first sample and warm both bindings.
        renderer.setRenderTarget(a)
        renderer.clear()
        renderer.setRenderTarget(b)
        renderer.clear()
        await renderer.compileAsync(quad,quad.camera)
        advance()
        advance()
      } finally { renderer.setRenderTarget(original) }
    },
    dispose() { a.dispose(); b.dispose(); material.dispose() },
  }
}

function rippleField(renderer,sea,size,type) {
  const centre=uniform(new Vector2(0.51,0.56)), kick=uniform(0)
  const pixel=1/size
  const ripple=field(renderer,size,type,(source,init)=>{
    const p=uv()
    const state=source.sample(p)
    const left=source.sample(p.add(vec2(-pixel,0))).r
    const right=source.sample(p.add(vec2(pixel,0))).r
    const top=source.sample(p.add(vec2(0,pixel))).r
    const bottom=source.sample(p.add(vec2(0,-pixel))).r
    const laplace=left.add(right).add(top).add(bottom).sub(state.r.mul(4))
    const impulse=float(1).sub(smoothstep(0.002,0.024,p.sub(centre).length())).mul(kick)
    const velocity=state.g.sub(0.5).add(laplace.mul(0.29)).mul(0.971).add(impulse)
    const height=state.r.sub(0.5).add(velocity).mul(0.992)
    return mix(vec4(height.add(0.5),velocity.add(0.5),0,1),vec4(0.5,0.5,0,1),init)
  })
  const water=new MeshStandardNodeMaterial({roughness:0.32,metalness:0.05})
  const st=fract(positionWorld.xz.mul(1/18))
  const h=ripple.current.sample(st).r
  const dx=ripple.current.sample(st.add(vec2(pixel,0))).r.sub(h)
  const dz=ripple.current.sample(st.add(vec2(0,pixel))).r.sub(h)
  const slope=vec3(dx.mul(-4),1,dz.mul(-4))
  water.normalNode=normalize(cameraViewMatrix.mul(vec4(slope,0)).xyz)
  water.colorNode=mix(vec3(0.021,0.209,0.24),vec3(0.14,0.55,0.54),
    h.sub(0.5).mul(2.7).add(0.46).clamp())
  sea.material.dispose()
  sea.material=water
  let phase=0, elapsed=0
  return {
    warm:ripple.warm,dispose:ripple.dispose,
    update(dt) {
      elapsed+=dt
      if (elapsed<1/30) return
      elapsed-=1/30
      phase++
      kick.value=phase%13===1 ? 0.28 : 0
      if (kick.value) centre.value.set(0.16+0.68*((phase*0.382)%1),0.16+0.68*((phase*0.237)%1))
      ripple.advance()
    },
  }
}

function sparkPool(renderer,scene,size,type,bus) {
  const launch=uniform(0), dt=uniform(0)
  const centre=uniform(new Vector3())
  const actor=new Vector3()
  let yaw=0, pending=false, remaining=0
  const sparks=field(renderer,size,type,(source,init)=>{
    const st=uv()
    const state=source.sample(st)
    const seed=fract(sin(st.x.mul(72.53).add(st.y.mul(123.77))).mul(4251.93))
    const angle=st.x.mul(Math.PI*2).add(seed)
    const life=state.w.sub(dt.mul(seed.mul(0.9).add(1.52))).max(0)
    const direction=vec3(angle.cos().mul(0.6),st.y.mul(0.76).sub(0.3).add(life).sub(0.59),
      angle.sin().mul(0.46)).mul(dt)
    const next=vec4(state.xyz.add(direction).clamp(),life)
    const born=vec4(0.5,0.52,0.5,1)
    return mix(mix(next,born,launch),vec4(0.5,0.5,0.5,0),init)
  })
  const mat=new MeshBasicNodeMaterial({
    transparent:true,blending:AdditiveBlending,depthWrite:false,toneMapped:false,
    color:new Color(0xffc067),
  })
  const id=float(instanceIndex)
  const coord=vec2(id.mod(size),id.div(size).floor()).add(0.5).div(size)
  const sample=sparks.current.sample(coord).level(0)
  mat.positionNode=positionGeometry.mul(vec3(0.015,0.046,0.015)).mul(sample.w)
    .add(sample.xyz.sub(0.5).mul(3.9)).add(centre)
  const particles=new InstancedMesh(new OctahedronGeometry(1),mat,size*size)
  particles.name='Blade spark pool'
  particles.frustumCulled=false
  scene.add(particles)
  const offPose=bus.on('actor:pose',pose=>{ actor.copy(pose.position);yaw=pose.yaw })
  const offHit=bus.on('hunter:attack',()=>{pending=true})
  return {
    warm:sparks.warm,
    update(delta) {
      if (!pending && remaining<=0) { particles.visible=false;return }
      particles.visible=true
      launch.value=pending ? 1 : 0
      if (pending) {
        centre.value.set(actor.x-Math.sin(yaw)*1.12,actor.y+1.11,actor.z-Math.cos(yaw)*1.12)
        pending=false
        remaining=0.79
      }
      dt.value=delta
      remaining-=delta
      sparks.advance()
    },
    dispose() { offHit(); offPose(); sparks.dispose() },
  }
}

export function installSimulation(bus) {
  bus.on('terrain:ready',({scene,renderer,sea,tier})=>{
    if (!renderer) return
    const hasFloat=renderer.backend.isWebGPUBackend || renderer.hasFeature('EXT_color_buffer_float')
    const type=hasFloat ? HalfFloatType : UnsignedByteType
    const water=rippleField(renderer,sea,tier==='Mobile'?64:128,type)
    const particles=sparkPool(renderer,scene,tier==='Mobile'?8:12,type,bus)
    bus.on('engine:warmup',tasks=>{
      tasks.push(async()=>{ await water.warm(); await particles.warm() })
    })
    const stop=bus.on('render:pass',frame=>{
      const original=renderer.getRenderTarget()
      try {
        water.update(frame.delta)
        particles.update(frame.delta)
      } finally {
        if (renderer.getRenderTarget()!==original) renderer.setRenderTarget(original)
      }
    })
    bus.on('engine:dispose',()=>{ stop(); water.dispose(); particles.dispose() })
  })
}
