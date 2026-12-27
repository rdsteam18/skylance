import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { EventBus } from '../src/core/EventBus.js'
import { GameState, Mode } from '../src/core/GameState.js'
import { createFixedLoop, STEP } from '../src/core/Engine.js'
import { ResourceTracker, disposeObject } from '../src/core/ResourceTracker.js'
import { installTravel } from '../src/core/Travel.js'
import { installTerrain } from '../src/world/TerrainBuilder.js'
import { installRides } from '../src/entities/Rides.js'

test('fixed stepping caps a delayed frame at three updates and discards resume backlog', () => {
  let ticks=0
  const loop = createFixedLoop({
    step: dt=>{ assert.equal(dt,1/60); ticks++ },
    render: (a,delta)=>{ assert(a>=0 && a<1); assert(delta>=0 && delta<=0.05) },
  })
  loop.frame(0)
  loop.frame(10000)
  assert.equal(ticks,3)
  loop.reset()
  loop.frame(20000)
  assert.equal(ticks,3)
  for(let i=1;i<=144;i++) loop.frame(20000+1000*i/144)
  assert.equal(ticks,63)
})

test('transitions remain atomic under nested listeners and stale mount callbacks', () => {
  const bus = new EventBus(e=>{throw e})
  const state = new GameState({bus})
  const seen=[]
  const unsubscribe=bus.on('change', event=>{
    if(event.action==='mount') state.dismount()
  })
  bus.on('change', ({current})=>seen.push(current.mode))
  state.mount(Mode.BIKE,'old')
  assert.deepEqual(seen,['BIKE','ON_FOOT'])
  unsubscribe()
  assert(state.mount(Mode.CAR,'new'))
  assert(!state.dismount('old'))
  assert(!state.mount(Mode.HORSE,'horse'))
  state.toggleView(Mode.DRONE)
  state.toggleView(Mode.DRONE)
  assert.equal(state.current.mode,'CAR')
  state.setCheckpoint(2)
  state.relocate({x:0,y:0,z:0})
  assert.equal(state.current.mountId,null)
  assert.equal(state.current.checkpoint,2)
  assert.throws(()=>state.relocate({x:NaN,y:0,z:0}))
})

test('expired meshes release unique GPU resources and retain shared textures', () => {
  const scene = new T.Scene()
  const tracker = new ResourceTracker()
  tracker.track(scene)
  const texture = new T.Texture()
  const material = new T.MeshBasicMaterial({map:texture})
  const g = new T.BoxGeometry()
  const a = new T.Mesh(g,material)
  const b = new T.Mesh(g,[material,material])
  const p = new T.Points(new T.BufferGeometry(),new T.PointsMaterial({map:texture}))
  scene.add(a,b,p)
  const counts=[0,0,0,0,0]
  ;[texture,material,g,p.geometry,p.material].forEach((resource,i)=>{
    resource.addEventListener('dispose',()=>counts[i]++)
  })
  assert.equal(disposeObject(a),0)
  tracker.expire(p)
  tracker.flush()
  assert.deepEqual(counts,[0,0,0,1,1])
  tracker.dispose()
  tracker.dispose()
  assert.deepEqual(counts,[1,1,1,1,1])
})

test('all four rides, bridge grounding, full train circuit and safe dismounts', () => {
  const bus = new EventBus(e=>{ throw e })
  const state = new GameState({bus})
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(), colliders = new Set()
  installTerrain(bus)
  installRides(bus)
  installTravel(state)
  let terrain, mounts, pose
  bus.on('terrain:ready', e=>{terrain=e})
  bus.on('rides:ready', e=>{mounts=e.rides})
  bus.on('actor:pose', e=>{pose=e})
  bus.emit('engine:ready',{scene,camera,colliders,tier:'Mobile'})
  const step = (n=1)=>{ for(let i=0;i<n;i++) bus.emit('simulation:step',STEP) }
  const act = name => bus.emit('input:action',name)
  const warp = name => {
    const req={name}
    bus.emit('teleport:resolve',req)
    state.relocate(req.position)
  }
  const { ground,curve } = terrain
  assert.equal(ground(0,-68),0)
  assert.equal(ground(13,-68),0)
  assert(ground(7,-68)<-1.52)
  assert(terrain.tree.isMeshBVH || terrain.tree.raycastFirst)
  step()
  act('jump')
  step(15)
  assert(pose.air && pose.position.y>0.8)
  step(60)
  assert(!pose.air && Math.abs(pose.position.y)<0.01)
  for(const ride of mounts) {
    const p = ride.root.position
    state.relocate({x:p.x-1,y:ground(p.x-1,p.z),z:p.z})
    act('interact')
    assert.equal(state.current.mode,ride.mode)
    if (ride.mode!=='TRAIN') {
      const z=p.z
      bus.emit('input:relative',{x:0,z:-1,sprint:true})
      step(40)
      assert(p.z<z-1)
    } else {
      const start=p.clone()
      const count=Math.round(curve.getLength()/(10*STEP))
      for(let i=0;i<count;i++) {
        step()
        assert(Math.abs(ground(p.x,p.z))<0.28,'Track height at '+p.toArray())
        for (const box of colliders) {
          assert(box.distanceToPoint(p)>1.3,'Obstruction at '+p.toArray())
        }
      }
      assert(p.distanceTo(start)<0.15)
    }
    act('interact')
    assert.equal(state.current.mode,'ON_FOOT')
    assert.equal(pose.position.y,ground(pose.position.x,pose.position.z))
  }
  for (const name of ['Outpost','Stables','Highway','Train','Boss Arena']) {
    warp(name)
    step()
    assert.equal(pose.position.y,ground(pose.position.x,pose.position.z))
  }
  disposeObject(scene)
})
