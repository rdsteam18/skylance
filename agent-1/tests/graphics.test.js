import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { makeProbe } from '../src/world/SurfaceProbe.js'
import { footSolver, wheelSolver } from '../src/entities/GroundContact.js'
import { makeSurfaces } from '../src/shaders/Surfaces.js'
import { Parts, RepeatedParts, batchBuildings } from '../src/world/geometry.js'
import { disposeObject } from '../src/core/ResourceTracker.js'

test('reusable vertical and camera probes match reference BVH intersections',()=>{
  const geo = new T.PlaneGeometry(48,48,48,48)
  geo.rotateX(-Math.PI/2)
  const p=geo.attributes.position
  for(let i=0;i<p.count;i++) p.setY(i,3*Math.sin(p.getX(i)*0.65)+2*Math.cos(p.getZ(i)*0.4))
  const bvh = new MeshBVH(geo)
  const probe = makeProbe(bvh)
  const down = new T.Ray(new T.Vector3(),new T.Vector3(0,-1,0))
  const ray = new T.Ray()
  for(let i=0;i<256;i++) {
    const x=18*Math.sin(i*0.373),z=18*Math.cos(i*0.23)
    down.origin.set(x,80,z)
    const h=bvh.raycastFirst(down,T.DoubleSide).point.y
    assert(Math.abs(probe.height(x,z)-h)<1e-5)
    ray.origin.set(x,h+2,z)
    ray.direction.set(Math.sin(i),-0.62,Math.cos(i)).normalize()
    const expected=bvh.raycastFirst(ray,T.DoubleSide,0,8)?.distance ?? Infinity
    const actual=probe.distance(ray,8)
    assert(actual===expected || Math.abs(actual-expected)<1e-5)
  }
  geo.dispose()
})

test('two planted feet independently reach an inclined surface',()=>{
  const rig={hips:new T.Object3D(),limbs:[]}
  for(const side of [-1,1]) {
    const thigh=new T.Object3D(),shin=new T.Object3D(),boot=new T.Object3D()
    thigh.position.set(side*0.147,-0.02,0)
    shin.position.y=-0.409
    boot.position.y=-0.38
    rig.hips.add(thigh)
    thigh.add(shin)
    shin.add(boot)
    rig.limbs.push({side,thigh,shin,boot})
  }
  const ground=x=>x*0.35
  footSolver(ground,rig)(new T.Vector3(),0,0,0,1/60)
  for(const leg of rig.limbs) {
    const p=leg.boot.getWorldPosition(new T.Vector3())
    assert(Math.abs(p.y-0.094-ground(p.x))<1e-5)
  }
})

test('four tire contacts settle after crossing a slope change',()=>{
  const car=new T.Object3D(),wheels=[]
  for(const x of [-1.04,1.04]) for(const z of [-1.353,1.353]) {
    const w=new T.Object3D()
    w.position.set(x,0.464,z)
    wheels.push(w)
    car.add(w)
  }
  const ground=(x,z)=>0.09*x-0.05*z
  const solve=wheelSolver(ground,car,wheels,0.464)
  solve(0)
  car.position.x=2
  for(let i=0;i<90;i++) solve(1/60)
  assert(Math.abs(car.position.y-0.18)<0.002)
  for(const wheel of wheels) {
    const p=wheel.getWorldPosition(new T.Vector3())
    assert(Math.abs(p.y-0.464-ground(p.x,p.z))<0.012)
  }
})

test('TSL surfaces, instanced foliage and batched or merged architecture',()=>{
  const scene=new T.Scene()
  const {walls,terrain,tile}=makeSurfaces({getMaxAnisotropy:()=>8},null,'Ultra')
  assert(terrain.isMeshStandardNodeMaterial)
  assert.equal(tile.anisotropy,8)
  const parts=()=>[new Parts().box(0xffaa99,0,1,0,1,1,1),
    new Parts().post(0xff0000,3,1,0,1,2,1)]
  batchBuildings(scene,parts(),walls,{backend:{isWebGPUBackend:true}})
  assert.equal(scene.children[0].isBatchedMesh,true)
  batchBuildings(scene,parts(),walls,{backend:{isWebGLBackend:true},hasFeature:()=>false})
  assert.equal(scene.children[1].children.length,2)
  const leaves=new RepeatedParts()
  for(let i=0;i<200;i++) leaves.add('cone',0x77aa33,i,1,0,1,1,1)
  leaves.build(scene)
  assert(scene.children[2].isInstancedMesh)
  assert.equal(scene.children[2].count,200)
  disposeObject([scene,tile,terrain])
})
