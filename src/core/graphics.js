import * as T from 'three'
import {vegetation} from '../world/terrain.js'
import {presets,selectedTier,AdaptiveResolution} from './quality.js'
import {V,group,spriteMap} from './kit.js'
import {materialController} from '../shaders/surfaces.js'
import {configureSunShadows} from '../shaders/LightingShadows.js'
import {disposeObject} from '../stability/dispose.mjs'

// Each tier owns just its current vegetation buffers and the matching tree obstacles.
export function graphics(scene,renderer,game,hardware,sky,land,maxAnisotropy=8){
 const camera=game.cam.camera,blocks=game.blocks,initialBlockCount=blocks.length
 const materials=materialController(renderer,scene,maxAnisotropy)
 const location=V(Infinity,0,0)
 let foliage,vegetationRoot,grass,matrices,colors,staticBatches=[],shadowCasters=[],profile,treeBlocks=[]
 const isMobileUA=typeof navigator!=='undefined'&&/Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
 const isMobileInit=!!hardware?.mobile||isMobileUA||Math.min(innerWidth,innerHeight)<=600
 // Mobile strictly forbids dropping below 1.15x so visuals stay razor-sharp (zero blur)!
 const drs=new AdaptiveResolution(ratio=>renderer.setPixelRatio(ratio),{minRatio:isMobileInit?1.15:0.7})
 if('outputColorSpace' in renderer)renderer.outputColorSpace=T.SRGBColorSpace
 let trimLevel=0
 const status=game.graphics={
  drs,
  hardware,
  isMobile:isMobileInit,
  maxAnisotropy,
  trimBudget:(level=0)=>{
   trimLevel=Math.max(0,Math.min(2,level|0))
   if(!profile)return
   const farScale=trimLevel===2?0.78:trimLevel===1?0.9:1
   camera.far=Math.round(profile.far*farScale)
   camera.updateProjectionMatrix()
   location.x=Infinity
  },
  getStats:()=>({
   tier:status.tier,
   pixelRatio:renderer.getPixelRatio?.()??drs.ratio??1,
   colorSpace:renderer.outputColorSpace,
   shadowMapType:renderer.shadowMap?.type,
   shadowEnabled:!!renderer.shadowMap?.enabled,
   calls:renderer.info?.render?.calls??0,
   triangles:renderer.info?.render?.triangles??0,
   geometries:renderer.info?.memory?.geometries??0,
   textures:renderer.info?.memory?.textures??0,
   programs:renderer.info?.programs?.length??0,
   trimLevel,
   shadowCastersActive:shadowCasters.reduce((a,s)=>a+(s.mesh.castShadow?1:0),0),
   shadowCastersTotal:shadowCasters.length,
  }),
 }
 const shadows=blobShadows(scene,game)
 const _sPos=V()
 function resize(){
  const w=Math.max(1,innerWidth),h=Math.max(1,innerHeight)
  camera.aspect=w/h
  camera.updateProjectionMatrix()
  const isMobile=!!hardware?.mobile||isMobileUA||Math.min(w,h)<=600
  status.isMobile=isMobile
  // Crisp mobile cap 1.35x (floor 1.15x); Desktop capped cleanly at 1.5x (no 4K lag)
  const maxDpr=Math.min(devicePixelRatio||1,isMobile?1.35:1.5)
  status.pixelRatioCap=maxDpr
  drs.minRatio=isMobile?1.15:0.7
  drs.configure(profile,w,h,maxDpr)
  renderer.setSize(w,h,false)
 }
 function rebuildShadowCasters(){
  shadowCasters=[]
  scene.updateMatrixWorld(true)
  scene.traverse(o=>{
   if(!o.isMesh||o.isInstancedMesh||o.isBatchedMesh)return
   if(o.userData?.origCastShadow===undefined)o.userData.origCastShadow=!!o.castShadow
   if(!o.userData.origCastShadow)return
   // Skip tiny sub-22cm trim/hardware parts from shadow map — massive CPU/draw-call savings!
   const geo=o.geometry
   if(geo){
    if(!geo.boundingSphere)geo.computeBoundingSphere?.()
    const sr=geo.boundingSphere?.radius??1
    const sc=Math.max(Math.abs(o.scale.x),Math.abs(o.scale.y),Math.abs(o.scale.z),0.01)
    if(sr*sc<0.48){
     o.castShadow=false
     return
    }
   }
   _sPos.setFromMatrixPosition(o.matrixWorld)
   shadowCasters.push({mesh:o,x:_sPos.x,z:_sPos.z})
  })
 }
 function apply(){
  const tier=selectedTier(game.settings.quality,hardware)
  const explicitUltra=Number(game.settings.quality)===3
  if(status.tier===tier&&status.explicitUltra===explicitUltra)return
  status.tier=tier
  status.explicitUltra=explicitUltra
  profile=presets[tier]
  status.profile=profile
  const full=!!profile.shadow&&(!status.isMobile||(explicitUltra&&hardware?.floatTargets))
  if(vegetationRoot){
    for(const b of treeBlocks){const i=blocks.indexOf(b);if(i>=0)blocks.splice(i,1)}
    disposeObject(vegetationRoot)
  }
  vegetationRoot=group(scene)
  const before=blocks.length
  foliage=vegetation(vegetationRoot,blocks,profile)
  treeBlocks=blocks.slice(before)
  game.refreshVegetation?.()
  grass=foliage.grass;grass.frustumCulled=false
  matrices=grass.instanceMatrix.array.slice();colors=grass.instanceColor.array.slice()
  status.trees=foliage.trees;status.totalTrees=foliage.totalTrees
  staticBatches=[]
  for(const parent of [...scene.children,foliage.trunks,foliage.nature]){
   if(!parent.isGroup||!parent.children.length||!parent.children.every(m=>m.isInstancedMesh||m.isBatchedMesh))continue
   for(const mesh of parent.children){
    if(!mesh.boundingSphere)mesh.computeBoundingSphere?.()
    if(mesh.boundingSphere)staticBatches.push(mesh)
   }
  }
  rebuildShadowCasters()
  status.format=materials(profile)
  location.x=Infinity
  camera.far=status.isMobile&&!explicitUltra?Math.min(profile.far,185):profile.far
  if(!game.inInterior)scene.fog.density=profile.fog
  renderer.shadowMap.enabled=full
  // Throttled manual shadow updates save GPU time on Desktop High/Ultra
  renderer.shadowMap.autoUpdate=false
  if(full){
   if(renderer.shadowMap.type!==T.PCFSoftShadowMap)renderer.shadowMap.type=T.PCFSoftShadowMap
   renderer.shadowMap.needsUpdate=true
  }
  sky.light.castShadow=full;sky.setEnvironment(full)
  scene.traverse(o=>{
   if(o.isPointLight||o.isSpotLight)o.layers.mask=full?1:0
   if(o.isHemisphereLight)o.intensity=full?1.47:1.93
  })
  configureSunShadows(sky.light,tier)
  shadows.visible=!full
  resize()
 }
 function cull(){
  if(game.inInterior)return
  const pos=camera.position,explicitUltra=!!status.explicitUltra
  const full=!!profile.shadow&&(!status.isMobile||(explicitUltra&&hardware?.floatTargets))
  for(const c of land.chunks)c.visible=c.position.distanceTo(pos)<Math.min(camera.far+48,380)
  for(const o of [...game.rides,...game.train.cars])o.root.visible=(o.alive!==false)&&o.root.position.distanceTo(pos)<(full?111:78)
  // Aggressive NPC cap on mobile (8 within 35m), Fast desktop (10 within 45m), & High/Ultra (28 within 65m)
  const npcLimit=status.isMobile&&!explicitUltra?8:full?28:10
  const npcMaxDist=status.isMobile&&!explicitUltra?35:full?65:45
  const npcMaxSq=npcMaxDist*npcMaxDist
  let npcShown=0
  for(const o of game.crowd){
   if(o.alive===false){o.root.visible=false;continue}
   const dx=o.root.position.x-pos.x,dz=o.root.position.z-pos.z
   const dSq=dx*dx+dz*dz
   if(dSq<=npcMaxSq&&npcShown<npcLimit){o.root.visible=true;npcShown++}
   else o.root.visible=false
  }
  for(const it of game.fx.items)it.p.visible=!it.broken&&it.p.position.distanceTo(pos)<(full?74:46)
  for(const c of game.cars)c.p.visible=c.p.position.distanceTo(pos)<(full?116:76)
  if(shadows.visible)shadows.userData.update()
  if(pos.distanceTo(location)<7)return
  location.copy(pos)
  // Only structural/hero meshes inside the sun shadow frustum (~28m radius) cast shadows!
  const shMaxSq=28*28
  for(let i=0;i<shadowCasters.length;i++){
   const m=shadowCasters[i].mesh
   if(!full){m.castShadow=false;continue}
   const e=m.matrixWorld.elements
   const dx=e[12]-pos.x,dz=e[14]-pos.z
   m.castShadow=(dx*dx+dz*dz<=shMaxSq)
  }
  if(full)renderer.shadowMap.needsUpdate=true
  const trimScale=trimLevel===2?0.65:trimLevel===1?0.82:1
  const r=profile.radius*trimScale
  const maxGrass=status.isMobile&&!explicitUltra?Math.min(profile.grass,2500):profile.grass
  let n=0
  for(let i=0;i<maxGrass;i++){
   const dx=matrices[i*16+12]-pos.x,dz=matrices[i*16+14]-pos.z
   if(dx*dx+dz*dz>r*r)continue
   grass.instanceMatrix.array.set(matrices.subarray(i*16,i*16+16),n*16)
   grass.instanceColor.array.set(colors.subarray(i*3,i*3+3),n*3);n++
  }
  grass.count=n;grass.instanceMatrix.needsUpdate=grass.instanceColor.needsUpdate=true
  status.maxGrass=maxGrass
  status.visibleGrass=n
  for(const m of staticBatches){
   const d=m.boundingSphere.distanceToPoint(location)
   m.visible=d<Math.min(camera.far,full?222:135)
   m.castShadow=full&&d<32
  }
 }
 apply()
 return {apply,cull,resize}
}

// The main actors have their own contact discs. Batch small objects into one draw.
const MAX_BLOB_SHADOWS=96
function blobShadows(scene,game){
 const material=new T.MeshBasicMaterial({map:spriteMap(),transparent:true,depthWrite:false,color:0x211419,opacity:.76})
 const geometry=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2)
 const batch=new T.InstancedMesh(geometry,material,MAX_BLOB_SHADOWS)
 batch.name='blob_shadows'
 batch.castShadow=false
 batch.receiveShadow=false
 batch.frustumCulled=false
 const matrix=new T.Matrix4()
 batch.userData.update=()=>{
  let count=0
  function add(obj,width,depth,y){
   if(!obj.visible||count>=MAX_BLOB_SHADOWS)return
   const p=obj.position
   matrix.makeScale(width,1,depth).setPosition(p.x,y,p.z)
   batch.setMatrixAt(count++,matrix)
  }
  for(const it of game.fx.items)add(it.p,2.85,2.85,it.p.position.y+.036)
  for(const {root} of game.crowd)add(root,1.56,1.42,root.position.y+.01)
  for(const {p} of game.cars)add(p,3.6,6.1,p.position.y+.02)
  for(const {root} of game.train.cars)add(root,5,14,root.position.y-.21)
  if(batch.count===0&&count===0)return
  batch.count=count;batch.instanceMatrix.needsUpdate=true
 }
 scene.add(batch);return batch
}
