import * as T from 'three'
import { group, V, Parts, sin, cos, max, min } from '../world/geometry.js'
import { footSolver } from './GroundContact.js'

const midnight = 0x172132, teal = 0x185761, mail = 0x39495b
const copper = 0xeb9934, scarf = 0xe02e18, ivory = 0xffecc1, steel = 0xaeedee

// Original masked kestrel ranger with a split crest and a segmented silk sash.
function hunter(scene) {
  const root = group(scene)
  const hips = group(root,0,0.92)
  const chest = group(hips)
  const trunk = new Parts()
  trunk.add('taper',teal,0,0.33,0,0.345,0.64,0.224,Math.PI)
  trunk.ball(midnight,0,0,0,0.27,0.17,0.19)
  trunk.add('taper',midnight,0,0.12,0,0.294,0.153,0.224)
  trunk.box(copper,0,0.115,0.214,0.154,0.118,0.042)
  trunk.box(0x602f21,0,0.391,0.19,0.084,0.702,0.064,0,0,0.86)
  trunk.box(0x602f21,0,0.391,0.19,0.084,0.702,0.064,0,0,-0.86)
  trunk.add('diamond',copper,0,0.411,0.236,0.17,0.19,0.048)
  trunk.add('diamond',midnight,0,0.411,0.259,0.114,0.132,0.048)
  trunk.add('diamond',steel,0,0.411,0.289,0.062,0.092,0.022)
  trunk.ball(scarf,0,0.656,0,0.349,0.118,0.289)
  trunk.ball(0xa91a11,0,0.601,0,0.302,0.08,0.257)
  trunk.build(chest)

  const head = group(chest,0,0.907,0)
  const mask = new Parts()
  mask.add('pebble',midnight,0,0,0,0.277,0.298,0.271)
  mask.add('pebble',ivory,0,0.025,-0.147,0.283,0.269,0.194)
  mask.add('cone',copper,0,-0.078,-0.394,0.122,0.38,0.146,-1.98)
  for (const side of [-1,1]) {
    mask.add('diamond',midnight,side*0.15,0.049,-0.298,0.121,0.074,0.067,0,-side*0.39,side*0.31)
    mask.add('diamond',0x53fff3,side*0.162,0.041,-0.345,0.075,0.026,0.04,0,-side*0.39,side*0.31)
    mask.add('diamond',teal,side*0.215,0.209,0.01,0.084,0.332,0.123,0.52,0,-side*0.34)
    mask.add('diamond',ivory,side*0.225,0.207,0.066,0.049,0.279,0.126,0.65,0,-side*0.28)
    mask.add('diamond',copper,side*0.255,0.02,0,0.048,0.136,0.081)
    for (let i=0;i<3;i++) mask.add('diamond',i===0 ? ivory : i===1 ? teal : mail,side*(0.185-i*0.057),
      0.082-i*0.07,0.194,0.101,0.095,0.19,-0.27,side*0.37)
  }
  mask.add('diamond',copper,0,0.22,-0.156,0.066,0.259,0.095,0.43)
  mask.build(head)

  const limbs = []
  for (const side of [-1,1]) {
    const thigh = group(hips,side*0.147,-0.02)
    new Parts().add('taper',midnight,0,-0.207,0,0.151,0.42,0.144,Math.PI)
      .box(0x80452b,side*0.114,-0.196,0,0.094,0.149,0.199)
      .post(copper,0,-0.305,0,0.125,0.039,0.128).build(thigh)
    const shin = group(thigh,0,-0.409)
    new Parts().add('taper',mail,0,-0.192,0,0.119,0.382,0.126,Math.PI)
      .add('diamond',copper,0,-0.059,-0.081,0.095,0.161,0.07).build(shin)
    const boot = group(shin,0,-0.38)
    new Parts().box(midnight,0,0.003,-0.048,0.219,0.169,0.337)
      .box(0x603825,0,-0.065,-0.048,0.222,0.055,0.352).build(boot)
    const arm = group(chest,side*0.333,0.524)
    new Parts().post(midnight,0,-0.16,0,0.096,0.325,0.102)
      .add('pebble',mail,0,0,0,0.18,0.172,0.185)
      .add('taper',copper,0,-0.053,0,0.184,0.052,0.193)
      .add('diamond',ivory,side*0.081,0.028,0.117,0.101,0.13,0.061).build(arm)
    const fore = group(arm,0,-0.31)
    new Parts().add('taper',teal,0,-0.135,0,0.106,0.294,0.114,Math.PI)
      .post(copper,0,-0.218,0,0.108,0.074,0.116)
      .ball(midnight,0,-0.33,0,0.1,0.12,0.101).build(fore)
    const blade = group(fore,0,-0.315,0)
    new Parts().rod(0x6e3726,[0,0,-0.14],[0,0,0.18],0.034)
      .post(copper,0,0,0.144,0.042,0.279,0.053)
      .rod(steel,[0,0,0.159],[0.12*side,0.012,0.56],0.057)
      .rod(0x38e5f0,[side*0.121,0.012,0.56],[side*0.147,0.124,0.896],0.058,'cone')
      .build(blade)
    limbs.push({ side, thigh, shin, boot, arm, fore, blade })
  }

  const tails = []
  for(const side of [-1,1]) {
    let joint = chest
    const links = []
    for(let i=0; i<(side===1?4:6); i++) {
      joint = i===0 ? group(joint,side*0.12,0.664,0.21) : group(joint,0,0,0.216)
      const cloth = new Parts()
      cloth.box(scarf,0,0,0.109,0.185-i*0.012,0.036,0.233)
      if (i===2) cloth.box(copper,0,0,0.132,0.164,0.041,0.038)
      cloth.build(joint)
      links.push(joint)
    }
    tails.push({side,links})
  }
  return {root,hips,chest,head,limbs,tails}
}

function rabbit(scene) {
  const root = group(scene)
  const p = new Parts()
  const caramel = 0xb76832
  p.ball(0xffddae,0,0.292,0,0.179,0.239,0.148)
  p.ball(caramel,0,0.592,0,0.209,0.194,0.198)
  p.ball(ivory,0,0.55,-0.148,0.151,0.108,0.095)
  p.ball(teal,0,0.44,0,0.178,0.059,0.176)
  p.ball(ivory,0,0.211,0.158,0.106,0.106,0.11)
  p.box(0x733f2b,0,0.341,0.164,0.235,0.181,0.111)
  p.box(copper,0,0.362,0.225,0.078,0.068,0.039)
  p.ball(midnight,0,0.565,-0.237,0.034,0.026,0.026)
  for (const side of [-1,1]) {
    p.ball(midnight,side*0.113,0.624,-0.162,0.026,0.042,0.031)
    p.ball(caramel,side*0.118,0.86,0,0.066,0.221,0.074,0.25,0,-side*0.24)
    p.ball(0xffbc91,side*0.118,0.86,-0.034,0.04,0.177,0.056,0.25,0,-side*0.24)
    p.ball(ivory,side*0.092,0.058,-0.022,0.081,0.065,0.122)
    p.ball(caramel,side*0.171,0.302,0,0.045,0.111,0.062)
  }
  p.build(root)
  return root
}

export function installHunter(bus) {
  bus.on('terrain:ready', ({scene,ground}) => {
    const rig = hunter(scene), friend = rabbit(scene)
    const plant=footSolver(ground,rig)
    const offset=V(),up=V(0,1,0)
    for(const limb of rig.limbs) bus.emit('contact:add',
      {node:limb.boot,bottom:0.094,width:0.58,depth:0.79})
    bus.emit('contact:add',{node:friend,bottom:0,width:0.91,depth:0.76})
    friend.position.set(-1.15,0,32.4)
    let phase = 0, time = 0, attack = 0, flip = 1
    bus.on('hunter:attack', () => {
      if (attack <= 0.105) { attack = 0.38; flip *= -1 }
    })
    bus.on('actor:pose', ({position,yaw,speed,air,mounted,ride,dt}) => {
      time += dt
      attack = max(0,attack-dt)
      phase += dt * (speed*1.53+1.8)
      const walk = mounted || air ? 0 : min(speed*0.31,1)
      const strike = sin(attack/0.38*Math.PI)
      rig.root.position.copy(position)
      rig.root.rotation.y = yaw
      rig.hips.position.y = (mounted && ride!=='TRAIN' ? 0.12 : 0.912) + absSin(phase)*0.047*walk
      rig.chest.rotation.set(-walk*0.18 + 0.022*sin(time*2.9),walk*0.128*sin(phase)+flip*strike*1.25,0)
      rig.head.rotation.y = -rig.chest.rotation.y*0.56 + cos(time*1.45)*0.062
      for (const {side,thigh,shin,boot,arm,fore,blade} of rig.limbs) {
        boot.rotation.x=0
        const swing = walk*side*sin(phase)
        const seated = mounted && ride!=='TRAIN'
        thigh.rotation.set(seated ? 1.22 : swing*0.72+(air ? side*0.46+0.48 : 0),0,seated ? side*0.52 : 0)
        shin.rotation.x = seated ? -1.16 : -0.85*walk*max(0,cos(phase)*side) - (air ? 0.53 : 0)
        arm.rotation.set(seated ? 1.07 : -0.21-swing*0.68+strike*1.95,0,side*(0.29+strike*0.58))
        fore.rotation.x = mounted ? 0.38 : 0.52+walk*0.31
        blade.visible = !mounted
        blade.rotation.set(-0.06+strike*1.4,side*0.27,0)
      }
      if (!air && !mounted) plant(position,yaw,walk,phase,dt)
      for (const {side,links} of rig.tails) {
        for (let i=0;i<links.length;i++) {
          const link=links[i]
          link.rotation.x = (i===0 ? 0.64-min(speed*0.095,0.61) : 0.028) + 0.125*sin(time*5.3-i+side)
          link.rotation.y = (i===0 ? side*0.52 : -side*0.043) + 0.096*cos(time*4.1-i)
        }
      }
      if (mounted) {
        if(ride==='TRAIN') offset.set(-0.78,0,0.47)
        else if(ride==='CAR') offset.set(0.59,0,0.15)
        else offset.set(0,ride==='HORSE'?-0.125:0.015,0.54)
        friend.position.copy(position).add(offset.applyAxisAngle(up,yaw))
        friend.rotation.y = yaw
      } else {
        offset.set(-1.1,0,0.51).applyAxisAngle(up,yaw).add(position)
        if (friend.position.distanceToSquared(offset)>81 || !dt) friend.position.copy(offset)
        friend.position.lerp(offset,1-Math.exp(-6*dt))
        if (ground(friend.position.x,friend.position.z)<-1.1) friend.position.copy(position)
        friend.position.y = ground(friend.position.x,friend.position.z)+
          absSin(time*7.4)*min(0.19,speed*0.065)
        friend.rotation.y = yaw + 0.18*cos(time*1.7)
      }
    })
  })
}
const absSin = n => Math.abs(sin(n))
