import { V, group, Parts, sin, cos } from '../world/geometry.js'
import { wheelSolver } from './GroundContact.js'

const black = 0x1c2531, metal = 0x909ba3, gold = 0xe9a748, red = 0xc82d1e, trim = 0xfff2ca

function horse(parent,bus) {
  const coat = 0x894428, sock = 0xffeacc
  const body = new Parts()
  body.ball(coat,0,1.21,0,0.416,0.466,0.996)
    .rod(coat,[0,1.28,-0.51],[0,2.01,-1.01],0.349,'taper')
    .rod(black,[0,1.48,-0.36],[0,2.15,-0.97],0.189,'taper')
    .ball(coat,0,2.01,-1.12,0.231,0.301,0.344,0.41)
    .ball(0x4d2b23,0,1.812,-1.404,0.198,0.163,0.211,0.44)
    .box(sock,0,2.021,-1.393,0.058,0.352,0.069,0.48)
    .rod(0x37241e,[0,1.42,0.832],[0,0.458,1.304],0.177,'taper')
    .ball(0x185764,0,1.461,0.103,0.474,0.258,0.528)
    .ball(0x4c3025,0,1.624,0.103,0.389,0.127,0.476)
  for (const s of [-1,1]) {
    body.add('cone',coat,s*0.118,2.327,-1,0.079,0.301,0.103,0,0,-s*0.2)
    body.ball(black,s*0.197,2.082,-1.224,0.043,0.052,0.049)
    body.rod(black,[s*0.199,1.84,-1.414],[s*0.391,1.511,-0.252],0.022)
    body.ball(gold,s*0.44,1.421,0.09,0.028,0.103,0.096)
  }
  body.build(parent)
  const legs = []
  for (const x of [-0.231,0.231]) for(const z of [-0.593,0.575]) {
    const leg = group(parent,x,1.12,z)
    new Parts().add('taper',coat,0,-0.273,0,0.149,0.652,0.166,Math.PI)
      .post(coat,0,-0.721,0,0.085,0.452,0.085)
      .post(sock,0,-0.918,0,0.091,0.155,0.091)
      .box(black,0,-1.053,-0.023,0.203,0.138,0.254).build(leg)
    legs.push([leg,Math.sign(x*z)])
    bus.emit('contact:add',{node:group(leg,0,-1.119,0),bottom:0,width:0.56,depth:0.65})
  }
  return phase => legs.forEach(([leg,side]) => { leg.rotation.x = side*0.55*sin(phase) })
}

function motor(parent,bike,ground,bus) {
  const p = new Parts()
  if (bike) {
    p.rod(red,[0,0.394,0.828],[0,0.995,-0.319],0.133)
    p.rod(metal,[0,0.345,-0.8],[0,1.108,-0.529],0.076)
    p.ball(0x246684,0,0.838,-0.242,0.243,0.236,0.39)
    p.box(black,0,0.892,0.295,0.35,0.17,0.816)
    p.box(black,0,1.117,-0.496,0.942,0.068,0.082)
    p.ball(trim,0,0.965,-0.741,0.139,0.139,0.129)
  } else {
    p.box(black,0,0.453,0,2.094,0.29,4.237)
    p.box(red,0,0.799,0,2.148,0.567,4.09)
    p.box(black,0,1.088,0,1.717,0.085,1.852)
    p.box(0x274754,0,1.343,-0.846,1.894,0.525,0.088,0.39)
    p.box(black,0,0.805,-2.062,1.189,0.231,0.079)
    for (const s of [-1,1]) {
      p.box(trim,s*0.26,1.097,-1.572,0.239,0.028,0.924)
      p.box(trim,s*0.825,0.841,-2.044,0.31,0.213,0.092)
      p.box(trim,s*1.08,0.765,0,0.022,0.124,3.536)
      p.box(black,s*0.832,1.289,1.684,0.089,0.437,0.19)
      p.box(black,s*0.895,1.269,0.012,0.088,0.136,1.772)
    }
    p.box(black,0,1.532,1.67,2.181,0.114,0.494)
  }
  p.build(parent)
  const wheels = []
  for (const x of bike ? [0] : [-1.04,1.04]) for (const dir of [-1,1]) {
    const r = bike ? 0.36 : 0.464
    const wheel = group(parent,x,r,dir*(bike ? 0.794 : 1.353))
    new Parts().post(black,0,0,0,r,bike ? 0.173 : 0.327,r,0,0,Math.PI/2)
      .post(metal,0,0,0,r*0.6,bike ? 0.18 : 0.337,r*0.6,0,0,Math.PI/2)
      .box(black,0,0,0,bike ? 0.19 : 0.34,r*0.19,r).build(wheel)
    wheels.push(wheel)
    bus.emit('contact:add',{node:wheel,bottom:r,width:bike ? 0.55 : 0.9,depth:1.07})
  }
  const suspension=wheelSolver(ground,parent,wheels,bike?0.36:0.464)
  suspension(0)
  return (phase,dt,bank)=>{
    for(let i=0;i<wheels.length;i++) wheels[i].rotation.x=-phase
    suspension(dt,bank)
  }
}

function railway(scene,curve) {
  const length = curve.getLength()
  const tracks = new Parts()
  const at = (m,target) => curve.getPointAt(((m/length)%1+1)%1,target)
  for(let i=0; i<length; i+=1.15) {
    const a = at(i), b = at(i+1.16)
    const yaw = Math.atan2(b.x-a.x,b.z-a.z)
    tracks.box(0x755546,a.x,0.066,a.z,2.85,0.143,0.311,0,yaw)
    for (const side of [-0.889,0.889]) {
      const offset = V(cos(yaw)*side,0,-sin(yaw)*side)
      tracks.rod(metal,a.clone().add(offset).toArray(),b.clone().add(offset).toArray(),0.079)
    }
  }
  tracks.build(scene,false)
  const cars = []
  for(let i=0; i<3; i++) {
    const root = group(scene)
    const p = new Parts()
    p.box(black,0,0.716,0,2.71,0.481,6.82)
    for(const s of [-1,1]) for(const z of [-2.14,0,2.14]) {
      p.post(black,s*1.104,0.571,z,0.574,0.25,0.574,0,0,Math.PI/2)
      p.post(gold,s*1.104,0.571,z,0.31,0.284,0.31,0,0,Math.PI/2)
    }
    if (i===0) {
      p.post(0x253847,0,1.76,-1.168,0.984,4.153,0.984,Math.PI/2)
      p.box(0x135056,0,2.102,1.847,2.611,2.456,2.619)
      p.box(black,0,3.43,1.851,2.929,0.245,2.863)
      p.post(black,0,3.12,-2.392,0.368,1.738,0.368)
      p.post(gold,0,3.947,-2.392,0.49,0.226,0.49)
      p.ball(trim,0,1.9,-3.224,0.322,0.332,0.142)
      for (const x of [-1.309,1.309]) p.box(0xffca71,x,2.57,1.86,0.048,0.998,1.505)
    } else {
      p.box(0x8d4825,0,0.982,0,2.591,0.156,6.68)
      for(const x of [-1.261,1.261]) p.box(0x824531,x,1.237,0,0.122,0.513,6.603)
    }
    p.build(root)
    cars.push(root)
  }
  let distance = 4
  const ahead=V(),behind=V()
  function advance(dt) {
    distance = (distance + dt*10) % length
    for(let i=0;i<cars.length;i++) {
      const car=cars[i]
      const m = distance - i*7.42
      at(m,car.position)
      const d = at(m+0.52,ahead).sub(at(m-0.52,behind))
      car.rotation.y = Math.atan2(-d.x,-d.z)
    }
  }
  advance(0)
  return { root:cars[1], advance }
}

export function installRides(bus) {
  bus.on('terrain:ready', ({scene,ground,curve}) => {
    const rides = []
    for(const [mode,name,x,z,yaw,seat] of [
      ['HORSE','Horse',2.33,24.5,1.15,1.72],
      ['CAR','Rally car',-2.421,6.5,0.09,1.09],
      ['BIKE','Bike',2.01,6.5,-0.41,0.971],
    ]) {
      const root = group(scene,x,ground(x,z),z)
      root.rotation.y = yaw
      const animate = mode==='HORSE' ? horse(root,bus) : motor(root,mode==='BIKE',ground,bus)
      rides.push({ mode, name, root, seat, animate, phase:0 })
    }
    const train = railway(scene,curve)
    rides.push({mode:'TRAIN',name:'Train',seat:1.096,...train})
    bus.emit('rides:ready',{rides,ground,scene})
  })
}
