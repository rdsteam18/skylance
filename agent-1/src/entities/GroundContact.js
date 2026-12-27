import { MathUtils } from 'three'
const { sin,cos,atan2,sqrt,acos,max,min }=Math
const {clamp,damp}=MathUtils

// Solve the two links in each leg's sagittal plane. The ankle targets are
// independent BVH samples and the pelvis follows the lower planted foot.
export function footSolver(ground,rig) {
  const femur=0.409, shin=0.38, sole=0.094
  const targets=new Float32Array(4)
  let pelvis=0.892
  return function plant(position,yaw,gait,phase,dt) {
    const c=cos(yaw),s=sin(yaw)
    let hip=0.91
    for(let i=0;i<2;i++) {
      const side=rig.limbs[i].side
      const x=side*0.147
      const stride=side*sin(phase)*gait*0.305
      const z=-stride
      const surface=ground(position.x+x*c+z*s,position.z-x*s+z*c)
      const lift=gait*max(0,side*cos(phase))*0.172
      const offset=surface-position.y+sole+lift
      targets[2*i]=stride
      targets[2*i+1]=offset
      hip=min(hip,0.02+offset+sqrt(max(0.01,(femur+shin)**2-stride**2))-0.008)
    }
    hip=clamp(hip,0.645,0.99)
    pelvis=dt ? min(hip,damp(pelvis,hip,23,dt)) : hip
    rig.hips.position.y=pelvis
    for(let i=0;i<2;i++) {
      const leg=rig.limbs[i]
      const forward=targets[2*i]
      const down=max(0.14,pelvis-0.02-targets[2*i+1])
      const cosine=clamp((forward*forward+down*down-femur*femur-shin*shin)/(2*femur*shin),-1,1)
      const bend=-acos(cosine)
      leg.thigh.rotation.x=atan2(forward,down)-atan2(shin*sin(bend),femur+shin*cosine)
      leg.shin.rotation.x=bend
      leg.boot.rotation.x=-leg.thigh.rotation.x-bend
    }
  }
}

// The chassis follows the mean contact height through a damped spring.
// Independent wheels consume remaining suspension travel so their contact
// patches follow the BVH hits even while the body is still settling.
export function wheelSolver(ground,root,wheels,radius) {
  const hits=new Float32Array(wheels.length)
  const car=wheels.length===4
  root.rotation.order='YXZ'
  let height=root.position.y, vertical=0
  return function suspension(dt,bank=0) {
    const x=root.position.x,z=root.position.z
    const c=cos(root.rotation.y),s=sin(root.rotation.y)
    let sum=0,front=0,rear=0,left=0,right=0
    for(let i=0;i<wheels.length;i++) {
      const local=wheels[i].position
      const y=ground(x+local.x*c+local.z*s,z-local.x*s+local.z*c)
      hits[i]=y
      sum+=y
      if (local.z<0) front+=y
      else rear+=y
      if (local.x<0) left+=y
      else right+=y
    }
    const target=sum/wheels.length
    if (!dt || Math.abs(height-target)>1.25) { height=target; vertical=0 }
    else {
      vertical+=((target-height)*185-vertical*23)*dt
      height+=vertical*dt
    }
    root.position.y=height
    const pitch=clamp(atan2(front-rear,car ? 5.412 : 1.588),-0.5,0.5)
    const roll=car ? clamp(atan2(right-left,4.16),-0.5,0.5) : bank
    root.rotation.x=dt ? damp(root.rotation.x,pitch,15,dt) : pitch
    root.rotation.z=dt ? damp(root.rotation.z,roll,16,dt) : roll
    for(let i=0;i<wheels.length;i++) {
      const local=wheels[i].position
      const chassis=height+local.x*sin(root.rotation.z)*cos(root.rotation.x)-local.z*sin(root.rotation.x)
      const up=cos(root.rotation.x)*cos(root.rotation.z)
      local.y=radius+clamp((hits[i]+radius-chassis)/up-radius,-0.27,0.34)
    }
  }
}
