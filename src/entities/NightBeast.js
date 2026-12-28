import * as T from 'three'
import {ball,gem,cyl,group} from '../core/kit.js'

// Each monster owns its colour map. The detail maps are shared across spawns.
function surface(color,stone,detail){
  const size=128, pixels=new Uint8Array(size*size*4)
  let seed=341
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=(y*size+x)*4
    const vein=Math.sin(.17*x+.9*Math.sin(.21*y))+Math.cos(.14*y+.6*Math.sin(.26*x))
    const strand=Math.sin(x*2.95+Math.sin(y*.19)+.28*y)
    const tone=stone?(Math.abs(vein)<.085?76:183+vein*21+random()*32):185+strand*35+random()*34
    pixels[i]=pixels[i+1]=pixels[i+2]=tone
    pixels[i+3]=255
  }
  const map=new T.DataTexture(pixels,size,size)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  const material=new T.MeshStandardMaterial({color,map,roughness:.87,flatShading:stone})
  detail?.(material,stone)
  return material
}

export function buildNightBeast(root,wolf,detail){
  const skin=surface(wolf?0x7584a1:0x847c78,!wolf,detail)
  const dark=skin.clone()
  dark.color.setHex(wolf?0x384263:0x514459)
  const accentMat=new T.MeshStandardMaterial({color:wolf?0xff6634:0xffb331,emissive:wolf?0xff2c38:0xffa624,emissiveIntensity:3})
  const ivory=new T.MeshStandardMaterial({color:0xffe5b7})
  const legs=[],arms=[]
  const head=group(root,0,wolf?1:2.33,wolf?-.76:-.19)
  if(wolf){
    ball(root,skin,0,.77,0,.31,.36,.8)
    ball(root,dark,0,.9,-.39,.39,.47,.42)
    for(let k=0;k<4;k++)cyl(root,skin,0,1.31-k*.066,-.46+k*.16,0,.17,.39,6).rotation.x=.94
    ball(head,skin,0,0,0,.285,.266,.32)
    ball(head,dark,0,-.09,-.29,.176,.126,.246)
    gem(head,0x191c2a,0,-.05,-.5,.12,.078,.07)
    ball(head,skin,0,-.206,-.28,.148,.048,.186)
    const tail=group(root,0,.84,.55)
    ball(tail,dark,0,0,.32,.132,.155,.42)
    gem(tail,skin,0,-.06,.67,.11,.115,.24)
    for(const s of [-1,1]){
      cyl(head,dark,s*.18,.25,.04,0,.136,.36,5).rotation.z=-s*.23
      gem(head,accentMat,s*.136,.035,-.272,.072,.032,.04).rotation.z=s*.34
      cyl(head,ivory,s*.113,-.191,-.392,.033,0,.137,6)
      gem(head,skin,s*.23,-.043,.104,.128,.16,.24).rotation.x=.5
    }
    for(const z of [-.44,.46])for(const s of [-1,1]){
      const leg=group(root,s*.216,.78,z)
      ball(leg,skin,0,-.168,0,.144,.256,.164)
      cyl(leg,dark,0,-.49,.038,.089,.058,.43,7).rotation.x=-.15
      ball(leg,dark,0,-.692,-.017,.099,.084,.145)
      legs.push(leg)
    }
    return {legs,accentMat,pose(t,wind,hit){
      head.rotation.x=wind*.52-hit*.33
      tail.rotation.y=.33*Math.sin(t*4)
    }}
  }

  gem(root,dark,0,1.33,0,.65,.77,.54)
  gem(root,skin,0,1.82,0,.92,.6,.62)
  gem(root,dark,0,1.75,-.51,.45,.48,.22)
  gem(root,accentMat,0,1.75,-.67,.207,.324,.106)
  gem(head,dark,0,.04,0,.39,.401,.4)
  gem(head,skin,0,-.156,-.226,.275,.175,.203)
  for(const s of [-1,1]){
    gem(head,accentMat,s*.133,.065,-.361,.108,.04,.05).rotation.z=s*.18
    gem(head,skin,s*.15,.174,-.31,.222,.09,.108).rotation.z=s*.22
    const arm=group(root,s*.862,1.91,0)
    gem(arm,skin,0,0,0,.48,.49,.52)
    for(let j=0;j<3;j++){
      const spike=cyl(arm,j===1?accentMat:dark,s*(.06+j*.12),.48-j*.08,.06,.01,.152,.62-j*.08,5)
      spike.rotation.z=-s*(.2+j*.34)
    }
    gem(arm,dark,s*.136,-.48,0,.257,.45,.29)
    gem(arm,accentMat,s*.176,-.65,-.044,.256,.138,.245)
    gem(arm,skin,s*.2,-.98,-.12,.374,.425,.42)
    for(let k=-1;k<=1;k++)gem(arm,dark,s*.2+k*.163,-1.17,-.38,.11,.194,.153)
    arms.push(arm)
    const leg=group(root,s*.372,.98,0)
    gem(leg,dark,0,-.31,0,.265,.405,.292)
    gem(leg,skin,0,-.51,-.15,.285,.31,.286)
    gem(leg,dark,0,-.807,-.063,.307,.2,.395)
    legs.push(leg)
  }
  return {legs,accentMat,pose(t,wind,hit){
    arms[0].rotation.x=.14+wind*2.57+hit*1.3+.07*Math.sin(t*3)
    arms[1].rotation.x=.14+wind*.6+hit*1.35-.07*Math.sin(t*3)
    head.rotation.x=-.09-wind*.25
  }}
}
