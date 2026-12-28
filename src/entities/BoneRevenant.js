import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// Bake the sculpt once per joint. All bones within a joint share a draw call.
export function buildRevenant(root) {
  const bone=0xc5ae8a, edge=0xdac29d, worn=0x927858, voidColor=0x231925
  const ivory=new T.MeshStandardMaterial({vertexColors:true,roughness:.87,flatShading:true})
  const eyes=new T.MeshStandardMaterial({color:0xbafffb,emissive:0x20ffed,emissiveIntensity:3})
  const v=(...a)=>new T.Vector3(...a)
  function joint(parent,x,y,z,sculpt){
    const parts=[]
    function add(g,c){
      const geo=g.index?g.toNonIndexed():g
      geo.deleteAttribute('uv')
      const count=geo.attributes.position.count, color=new T.Color(c)
      const data=new Float32Array(count*3)
      for(let i=0;i<count;i++)color.toArray(data,i*3)
      geo.setAttribute('color',new T.BufferAttribute(data,3));parts.push(geo)
    }
    const lump=(c,x,y,z,w,h,d,angle=0)=>add(new T.DodecahedronGeometry(1).scale(w,h,d).rotateZ(angle).translate(x,y,z),c)
    function shaft(c,a,b,r,t=r){
      const start=v(...a),delta=v(...b).sub(start),center=start.clone().addScaledVector(delta,.5)
      add(new T.CylinderGeometry(t,r,delta.length(),7).applyQuaternion(new T.Quaternion().setFromUnitVectors(v(0,1,0),delta.normalize())).translate(...center.toArray()),c)
    }
    sculpt(lump,shaft,add)
    const m=new T.Mesh(mergeGeometries(parts),ivory)
    m.position.set(x,y,z);parent.add(m);m.castShadow=m.receiveShadow=true
    return m
  }
  const signs=[-1,1]
  const torso=joint(root,0,.91,0,(l,b,add)=>{
    for(let i=0;i<10;i++)l(i%2?worn:bone,0,i*.078,.082,.072,.057,.066)
    for(const s of signs){
      l(worn,s*.103,.02,0,.153,.113,.12,s*.52)
      b(edge,[0,.13,-.047],[s*.214,.19,.01],.052,.025)
      b(bone,[0,.65,-.12],[s*.303,.68,0],.04,.05)
      for(let j=0;j<5;j++){
        const h=.62-j*.083,w=.25-j*.014
        const curve=new T.CatmullRomCurve3([v(0,h,.084),v(s*w,h+.012,.025),v(s*w*.81,h-.018,-.103),v(s*(j===4?.084:.02),h-.073,-.156)])
        add(new T.TubeGeometry(curve,8,.025,5,false).scale(1,1,1),j%2?bone:edge)
      }
    }
    b(edge,[0,.65,-.15],[0,.294,-.166],.05,.026)
  })
  const skull=joint(torso,0,.875,-.095,(l,b)=>{
    l(bone,0,.065,.014,.24,.239,.226)
    l(worn,0,-.066,-.116,.19,.12,.136)
    l(voidColor,0,-.093,-.243,.037,.052,.028)
    for(const s of signs){
      l(voidColor,s*.109,-.011,-.197,.095,.078,.068,s*.23)
      l(edge,s*.107,.061,-.198,.129,.043,.084,s*.35)
      l(bone,s*.153,-.093,-.175,.092,.047,.084,s*.14)
    }
    for(let j=-3;j<=3;j++)b(edge,[j*.032,-.103,-.209],[j*.032,-.172,-.218+j*j*.003],.021,.015)
  })
  const jaw=joint(skull,0,-.116,-.03,(l,b)=>{
    for(const s of signs)b(worn,[s*.151,0,0],[s*.087,-.118,-.143],.034,.042)
    l(bone,0,-.115,-.151,.126,.047,.066)
    for(let j=-2;j<=2;j++)b(edge,[j*.037,-.11,-.17],[j*.037,-.068,-.175],.02,.014)
  })
  const limbs=[]
  for(const s of signs){
    const eye=new T.Mesh(new T.OctahedronGeometry(.033),eyes)
    eye.position.set(s*.103,-.017,-.26);eye.scale.set(1.2,.62,.6);skull.add(eye)
    const arm=joint(torso,s*.303,.654,0,(l,b)=>{
      l(edge,0,0,0,.09,.083,.085)
      b(bone,[0,0,0],[s*.089,-.33,.055],.052,.037)
      l(worn,s*.089,-.33,.055,.064,.056,.061)
    })
    const hand=joint(arm,s*.089,-.33,.055,(l,b)=>{
      for(const k of signs)b(bone,[k*.033,0,0],[k*.017,-.316,0],.028,.022)
      l(bone,0,-.363,0,.088,.107,.058)
      for(let j=-1;j<=2;j++){
        const x=(j-.5)*.041
        b(edge,[x,-.413,0],[x,-.51,-.026],.022,.017)
        b(worn,[x,-.51,-.026],[x,-.546,-.099],.017,.008)
      }
      b(bone,[-s*.07,-.34,0],[-s*.11,-.425,-.08],.03,.015)
    })
    const leg=joint(root,s*.13,.91,0,(l,b)=>{
      b(bone,[0,0,0],[s*.067,-.412,-.075],.059,.043)
      l(edge,s*.067,-.412,-.085,.08,.084,.085)
    })
    const shin=joint(leg,s*.067,-.412,-.075,(l,b)=>{
      b(bone,[0,0,0],[0,-.419,.075],.059,.036)
      b(worn,[s*.059,-.05,0],[s*.034,-.384,.069],.018)
      l(bone,0,-.424,.063,.073,.075,.073)
    })
    const foot=joint(shin,0,-.424,.063,(l,b)=>{
      l(bone,0,-.006,-.054,.084,.055,.122)
      for(let j=-2;j<=2;j++)b(edge,[j*.024,0,-.069],[j*.037,-.027,-.222+.009*Math.abs(j)],.033,.023)
    })
    limbs.push({s,arm,hand,leg,shin,foot})
  }
  return {eyes,pose(time,state,timer,moving){
    const ease=T.MathUtils.smoothstep
    const wind=state==='wind'?ease(.78-timer,0,.38)*ease(timer,0,.18):0
    const strike=state==='wind'?1-ease(timer,0,.18):state==='recover'&&timer<=.72?ease(timer,.24,.64):0
    const stride=moving?Math.sin(time*7):0
    torso.rotation.x=-.14+wind*.32-strike*.37
    torso.rotation.y=-wind*.58+stride*.14+strike*.28
    skull.rotation.y=-torso.rotation.y*.78
    skull.rotation.x=-torso.rotation.x*.68+.07*Math.sin(time*3)
    jaw.rotation.x=-.16-.39*(wind+strike)+.045*Math.sin(time*5)
    const hip=.964-.087*stride*stride-.054*wind
    torso.position.y=hip
    for(const {s,arm,hand,leg,shin,foot} of limbs){
      leg.position.y=hip
      const bend=moving?Math.max(0,s*Math.cos(time*7))*.69:wind*.49
      leg.rotation.x=s*stride*.46+bend*.51;shin.rotation.x=-bend
      foot.rotation.x=-leg.rotation.x-shin.rotation.x
      arm.rotation.x=.32-s*stride*.45+wind*1.86+strike*1.46
      arm.rotation.z=s*(.17+wind*.48+strike*.18);hand.rotation.x=.53-strike*.29
    }
  }}
}
