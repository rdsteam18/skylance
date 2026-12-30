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
 let foliage,vegetationRoot,grass,matrices,colors,staticBatches=[],profile,treeBlocks=[]
 const drs=new AdaptiveResolution(ratio=>renderer.setPixelRatio(ratio))
 const isMobileUA=typeof navigator!=='undefined'&&/Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
 if('outputColorSpace' in renderer)renderer.outputColorSpace=T.SRGBColorSpace
 const status=game.graphics={
  drs,
  hardware,
  maxAnisotropy,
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
  }),
 }
 const shadows=blobShadows(scene,game)
 function resize(){
  const w=Math.max(1,innerWidth),h=Math.max(1,innerHeight)
  camera.aspect=w/h
  camera.updateProjectionMatrix()
  const isMobile=!!hardware?.mobile||isMobileUA||Math.min(w,h)<=600
  const maxDpr=Math.min(devicePixelRatio||1,isMobile?1.5:2)
  status.pixelRatioCap=maxDpr
  drs.configure(profile,w,h,maxDpr)
  renderer.setSize(w,h,false)
 }
 function apply(){
  const tier=selectedTier(game.settings.quality,hardware)
  if(status.tier===tier)return
  status.tier=tier
  profile=presets[tier]
  status.profile=profile
  const full=!!profile.shadow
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
  status.format=materials(profile)
  location.x=Infinity
  camera.far=profile.far;if(!game.inInterior)scene.fog.density=profile.fog
  renderer.shadowMap.enabled=full;renderer.shadowMap.autoUpdate=full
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
  const pos=camera.position,full=!!profile.shadow
  for(const c of land.chunks)c.visible=c.position.distanceTo(pos)<Math.min(camera.far+48,380)
  for(const o of [...game.rides,...game.crowd,...game.train.cars])o.root.visible=(o.alive!==false)&&o.root.position.distanceTo(pos)<(full?111:o.id?78:62)
  for(const it of game.fx.items)it.p.visible=!it.broken&&it.p.position.distanceTo(pos)<(full?74:46)
  for(const c of game.cars)c.p.visible=c.p.position.distanceTo(pos)<(full?116:76)
  if(shadows.visible)shadows.userData.update()
  if(pos.distanceTo(location)<5)return
  location.copy(pos)
  const r=profile.radius
  let n=0
  for(let i=0;i<profile.grass;i++){
   const dx=matrices[i*16+12]-pos.x,dz=matrices[i*16+14]-pos.z
   if(dx*dx+dz*dz>r*r)continue
   grass.instanceMatrix.array.set(matrices.subarray(i*16,i*16+16),n*16)
   grass.instanceColor.array.set(colors.subarray(i*3,i*3+3),n*3);n++
  }
  grass.count=n;grass.instanceMatrix.needsUpdate=grass.instanceColor.needsUpdate=true
  status.visibleGrass=n
  for(const m of staticBatches){
   const d=m.boundingSphere.distanceToPoint(location)
   m.visible=d<Math.min(camera.far,full?222:135)
   m.castShadow=full&&d<38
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
