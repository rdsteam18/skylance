import * as T from 'three'
import { V, random, TAU, sin, cos } from '../world/geometry.js'
import { sunFlare } from './Surfaces.js'

// A vertex-colored dome needs no network assets or custom shader dialect.
export function daylight(scene, tier) {
  scene.background = new T.Color(0xffdca7)
  scene.fog = new T.FogExp2(0xffdbb3, 0.009)
  const dome = new T.SphereGeometry(315,64,48)
  const pos = dome.attributes.position
  const colors = []
  const low = new T.Color(0xffb579), mid = new T.Color(0xffe5ad), high = new T.Color(0x68aecb)
  const sunDir = V(-0.145,0.226,-1).normalize()
  for (let i=0; i<pos.count; i++) {
    const p = V().fromBufferAttribute(pos,i).normalize()
    const c = low.clone().lerp(mid,T.MathUtils.smoothstep(p.y,-0.08,0.14))
      .lerp(high,T.MathUtils.smoothstep(p.y,0.05,0.39))
    c.lerp(new T.Color(0xffdf9c),Math.pow(Math.max(0,p.dot(sunDir)),46)*0.86)
    colors.push(c.r,c.g,c.b)
  }
  dome.setAttribute('color', new T.Float32BufferAttribute(colors,3))
  const sky = new T.Mesh(dome,new T.MeshBasicMaterial({
    vertexColors:true, side:T.BackSide, fog:false, depthWrite:false,
  }))
  sky.renderOrder = -10
  scene.add(sky)
  const disk = new T.Mesh(new T.SphereGeometry(10,36,20), new T.MeshBasicMaterial({color:0xfffce7,fog:false}))
  disk.position.copy(sunDir).multiplyScalar(260)
  sky.add(disk)
  sunFlare(sky,sunDir)

  const randomRange = random(39)
  // Two distant irregular ridges keep the playable valley unobstructed.
  for (let layer=0;layer<2;layer++) {
    const ridge = new T.PlaneGeometry(1,1,144,4)
    const p = ridge.attributes.position
    for (let i=0;i<144;i++) {
      const a = i*TAU/144
      const h = 28 + 7*sin(5*a) + 7*cos(11*a) + randomRange(-4,5) + layer*11
      for(let j=0;j<=4;j++) {
        const r = 192+layer*24-j*6+randomRange(-3,3)
        const y = h*(1-j*0.25)-7 + (j ? randomRange(-2,2) : 0)
        p.setXYZ(j*145+i,sin(a)*r,y,cos(a)*r-39)
        if (i===0) p.copyAt(j*145+144,p,j*145+i)
      }
    }
    ridge.computeVertexNormals()
    const rock = new T.Mesh(ridge,new T.MeshLambertMaterial({
      color:layer ? 0x807890 : 0x75667a,side:T.DoubleSide,flatShading:true,
    }))
    scene.add(rock)
  }
  const sun = new T.DirectionalLight(0xffdc9e,2.22)
  sun.castShadow = true
  const res = tier === 'Mobile' ? 1024 : 2048
  sun.shadow.mapSize.set(res,res)
  sun.shadow.normalBias = 0.035
  sun.shadow.bias = -0.00024
  sun.shadow.radius = 2.3
  Object.assign(sun.shadow.camera,{left:-26,right:26,top:26,bottom:-26,near:1,far:112})
  sun.shadow.camera.updateProjectionMatrix()
  scene.add(sun,sun.target,new T.HemisphereLight(0xfff8eb,0xb0aec5,1.87))
  const offset = V(-28,34,-25)
  return (camera,player) => {
    sky.position.copy(camera.position)
    sun.target.position.copy(player)
    sun.position.copy(player).add(offset)
  }
}
