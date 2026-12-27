import { MathUtils } from 'three'
import { Mode } from './GameState.js'
import { V, sin, cos, hypot, abs } from '../world/geometry.js'

const speeds = { ON_FOOT:4.6, HORSE:8.2, CAR:14, BIKE:12 }
const reach = { HORSE:3.1, CAR:3.4, BIKE:2.6, TRAIN:4.5 }
const names = {HORSE:'Mount horse',CAR:'Drive rally car',BIKE:'Ride bike',TRAIN:'Board train'}
const idle = {x:0,z:0,sprint:false}
const { damp, clamp } = MathUtils

export function installTravel(state) {
  const bus = state.bus
  let colliders
  bus.on('engine:ready', e => { colliders = e.colliders })
  bus.on('rides:ready', ({rides,ground}) => {
    const train = rides.find(r => r.mode === Mode.TRAIN)
    const pos = V(0,ground(0,32),32)
    const velocity = V()
    const view = V()
    let active = null, yaw = 0, airborne = false, speed = 0
    let controls = idle
    const pose = {position:view,yaw:0,speed:0,air:false,mounted:false,ride:null,dt:0}
    let trainMoving = false, pauseTrain = 0
    const landmarks = {
      Outpost: [0,32], Stables: [0,25], Highway: [-1,8],
      Train: [13,24], 'Boss Arena': [0,-111],
    }
    function location() {
      if (pos.z < -97) return 'Ancient Ruins'
      if (abs(pos.z+68) < 16) return 'Railway Bridge'
      if (pos.z < 11 && pos.z >= -2 || (pos.z < -22 && abs(pos.x)<7)) return 'Coastal Highway'
      return pos.z < 15 ? 'Golden Plains' : 'Firstia Outpost'
    }
    function nearest() {
      let nearestRide = null, distance = Infinity
      for (const ride of rides) {
        const p = ride.root.position
        const d = hypot(pos.x-p.x,pos.z-p.z)
        if (d<=reach[ride.mode] && d<distance) { distance=d; nearestRide=ride }
      }
      return nearestRide
    }
    function safe(x,z,r=0.32) {
      if (abs(x)>80 || z>59 || z< -148 || ground(x,z)<-1.18) return false
      for (const b of colliders) {
        if (x>b.min.x-r && x<b.max.x+r && z>b.min.z-r && z<b.max.z+r) return false
      }
      return true
    }
    function exitPoint(ride) {
      const p = ride.root.position
      const radius = ride.mode===Mode.TRAIN ? 1.42 : ride.mode===Mode.CAR ? 1.84 : 1.16
      for (const turn of [0,Math.PI,0.59,-0.59,1.57,-1.57]) {
        const angle = ride.root.rotation.y+turn
        const x = p.x - cos(angle)*radius, z = p.z + sin(angle)*radius
        if (safe(x,z)) return V(x,ground(x,z),z)
      }
      return V(p.x,ground(p.x,p.z),p.z)
    }
    function publish(dt) {
      const flying = state.isFlying
      const nearby = active ? null : nearest()
      view.copy(pos)
      if (active) view.y += active.seat
      pose.yaw=yaw
      pose.speed=speed
      pose.air=airborne
      pose.mounted=!!active
      pose.ride=active?.mode
      pose.dt=dt
      bus.emit('actor:pose',pose)
      const prompt = flying ? 'Return' : active ? 'Dismount' :
        nearby ? names[nearby.mode] : ''
      const area=location(), kph=Math.round(speed*3.6)
      const x=Math.round(pos.x),z=Math.round(pos.z),hud=state.current.hud
      if (area!==hud.location || prompt!==hud.prompt || kph!==hud.speed || x!==hud.x || z!==hud.z) {
        state.updateHUD({location:area,prompt,speed:kph,x,z})
      }
    }
    bus.on('input:relative', motion => { controls = motion })
    bus.on('teleport:resolve', request => {
      if (request.name==='Train') {
        pauseTrain = 6
        request.position = exitPoint(train)
        return
      }
      const [x,z] = landmarks[request.name]
      request.position = V(x,ground(x,z),z)
    })
    bus.on('change', ({action,current,destination}) => {
      if (!['mount','dismount','teleport','view'].includes(action)) return
      controls = idle
      velocity.set(0,0,0)
      speed = 0
      airborne = false
      if (action==='teleport') {
        if (active?.mode==='BIKE') active.root.rotation.z = 0
        active = null
        pos.copy(destination)
        yaw = 0
      } else if (action==='mount') {
        active = rides.find(r => r.mode===current.mode)
        if (!active) { state.dismount(); return }
        pos.copy(active.root.position)
        yaw = active.root.rotation.y
        if (active===train) { trainMoving = true; pauseTrain = 0 }
      } else if (action==='dismount' && active) {
        if (active.mode==='BIKE') active.root.rotation.z = 0
        pos.copy(exitPoint(active))
        active = null
      }
      publish(0)
    })

    bus.on('input:action', action => {
      if (action==='debug') bus.emit('debug:open')
      if (action==='reset') state.relocate(V(0,ground(0,32),32))
      if (action==='drone' || (state.isFlying && ['back','interact'].includes(action))) {
        state.toggleView(Mode.DRONE)
        return
      }
      if (state.isFlying) return
      if (action==='interact') {
        if (active) state.dismount()
        else {
          const candidate = nearest()
          if (candidate) state.mount(candidate.mode,candidate.name)
        }
      }
      if (action==='jump' && !active && !airborne) { velocity.y=7.6; airborne=true }
      if (action==='attack' && !active) bus.emit('hunter:attack')
    })

    bus.on('simulation:step', dt => {
      pauseTrain = Math.max(0,pauseTrain-dt)
      if (trainMoving && !pauseTrain) train.advance(dt)
      if (active===train) {
        pos.copy(train.root.position)
        yaw = train.root.rotation.y
        speed = pauseTrain ? 0 : 10
      } else {
        const motion = state.isFlying ? idle : controls
        const rate = speeds[state.current.travelMode] * (motion.sprint ? 1.76 : 1)
        const k = active ? 5.4 : 15
        velocity.x = damp(velocity.x,motion.x*rate,k,dt)
        velocity.z = damp(velocity.z,motion.z*rate,k,dt)
        const oldX=pos.x, oldZ=pos.z
        const r = active?.mode===Mode.CAR ? 1.06 : 0.37
        if (safe(pos.x+velocity.x*dt,pos.z,r)) pos.x+=velocity.x*dt
        else velocity.x=0
        if (safe(pos.x,pos.z+velocity.z*dt,r)) pos.z+=velocity.z*dt
        else velocity.z=0
        const floor = ground(pos.x,pos.z)
        if (airborne) {
          velocity.y-=20*dt
          pos.y+=velocity.y*dt
          if (pos.y<=floor) { velocity.y=0; airborne=false }
        }
        if (!airborne) pos.y=floor
        speed = hypot(pos.x-oldX,pos.z-oldZ)/dt
        let angle = 0
        if (speed>0.08) {
          const target = Math.atan2(-velocity.x,-velocity.z)-yaw
          angle = Math.atan2(sin(target),cos(target))
          yaw += angle*(1-Math.exp(-(active ? 7 : 14)*dt))
        }
        if (active) {
          active.root.position.copy(pos)
          active.root.rotation.y=yaw
          active.phase+=speed*dt*(active.mode===Mode.HORSE ? 1.1 : 2.4)
          active.animate(active.phase,dt,clamp(angle*speed*0.023,-0.48,0.48))
          pos.y=active.root.position.y
        }
      }
      publish(dt)
    })
    publish(0)
  })
}
