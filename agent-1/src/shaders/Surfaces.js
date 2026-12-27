import * as T from 'three'
import { MeshStandardNodeMaterial } from 'three/webgpu'
import { float, texture, triplanarTexture, normalWorldGeometry, positionWorld,
  mix, smoothstep, vec3 } from 'three/tsl'
import { random, TAU } from '../world/geometry.js'

// The three linear channels contain stone strata, fine grain and roughness.
// Integer spatial frequencies keep the borders of the generated tile periodic.
export function makeSurfaces(renderer,resources,tier) {
  const n = 256
  const rgba = new Uint8Array(n*n*4)
  const rng = random(4)
  for (let j=0;j<n;j++) for (let i=0;i<n;i++) {
    const x = i/n*TAU, y = j/n*TAU, k = (j*n+i)*4
    const bend = 0.48*Math.sin(2*x+y)+0.19*Math.cos(3*x-4*y)
    const band = Math.sin(9*y+bend)+0.55*Math.sin(23*y+1.3*bend)+0.24*Math.cos(x*7+y*43)
    const grain = rng(-1,1)
    rgba[k] = 163+31*band+grain*22
    rgba[k+1] = 168+grain*53+15*Math.cos(4*x-3*y)+11*Math.cos(x*19+y*17)
    rgba[k+2] = 214+grain*27-8*band
    rgba[k+3] = 255
  }
  const tile = new T.DataTexture(rgba,n,n)
  tile.wrapS=tile.wrapT=T.RepeatWrapping
  tile.generateMipmaps=true
  tile.magFilter=T.LinearFilter
  tile.minFilter=T.LinearMipmapLinearFilter
  tile.anisotropy=Math.max(1,Math.min(tier==='Mobile'?4:8,renderer?.getMaxAnisotropy() ?? 1))
  tile.needsUpdate=true
  resources?.track(tile)

  const terrain = new MeshStandardNodeMaterial({ vertexColors:true,metalness:0 })
  const projected = triplanarTexture(texture(tile),null,null,float(0.22),
    positionWorld,normalWorldGeometry)
  const steep = smoothstep(0.18,0.58,float(1).sub(normalWorldGeometry.y.abs()))
  const grain = texture(tile,positionWorld.xz.mul(0.52))
  const stone = vec3(0.82,0.8,0.76).mul(projected.r.mul(0.85).add(0.48))
  terrain.colorNode = mix(vec3(grain.g.mul(0.37).add(0.76)),stone,steep)
  terrain.roughnessNode = mix(grain.b,projected.b,steep).clamp(0.63,1)

  const walls = new MeshStandardNodeMaterial({vertexColors:true,metalness:0,roughness:0.85})
  const detail = triplanarTexture(texture(tile),null,null,float(0.31),
    positionWorld,normalWorldGeometry)
  walls.colorNode = vec3(detail.g.mul(0.24).add(0.86))
  walls.roughnessNode = detail.b
  return { terrain, walls, tile }
}

// A geometric billboard at the sun's depth gives foreground silhouettes real
// occlusion. Both the halo and narrow horizontal streak use the same texture.
export function sunFlare(sky,sunDirection) {
  const w = 512, h = 128
  const data = new Uint8Array(w*h*4)
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    const u=(x+0.5)/w*2-1, v=(y+0.5)/h*2-1
    const halo = Math.exp(-5*(u*u*16+v*v))
    const streak = Math.exp(-Math.abs(v)*42-u*u*4)
    const i=(y*w+x)*4
    data[i]=255
    data[i+1]=198
    data[i+2]=112
    data[i+3]=Math.min(255,halo*62+streak*97)
  }
  const map=new T.DataTexture(data,w,h)
  map.minFilter=map.magFilter=T.LinearFilter
  map.needsUpdate=true
  const flare=new T.Sprite(new T.SpriteMaterial({
    map,transparent:true,blending:T.AdditiveBlending,depthWrite:false,fog:false,toneMapped:false,
  }))
  flare.name='Sun streak'
  flare.position.copy(sunDirection).multiplyScalar(243)
  flare.scale.set(182,45.5,1)
  sky.add(flare)
}
