import * as T from 'three'
import {random,clamp} from '../core/kit.js'
// BC1 on desktops, ETC individual mode on mobile, then portable RGBA8 (WebGPU + WebGL2 safe).
function albedo(values,N,format){
 if(!format){
  const rgba=new Uint8Array(N*N*4)
  for(let i=0;i<values.length;i++){
   const v=values[i],p=i*4
   rgba[p]=rgba[p+1]=rgba[p+2]=v;rgba[p+3]=255
  }
  return new T.DataTexture(rgba,N,N,T.RGBAFormat,T.UnsignedByteType)
 }
 const levels=[]
 for(let n=N;n>=1;n>>=1){
  const blocks=Math.max(1,n>>2),data=new Uint8Array(blocks*blocks*8),s=new Uint8Array(16)
  for(let j=0;j<blocks;j++)for(let i=0;i<blocks;i++){
   const off=(j*blocks+i)*8
   let lo=255,hi=0,sum=0
   for(let k=0;k<16;k++){
    const a=values[((j*4+(k>>2))%n)*n+((i*4+(k&3))%n)]
    s[k]=a;lo=Math.min(lo,a);hi=Math.max(hi,a);sum+=a
   }
   if(format===T.RGB_S3TC_DXT1_Format){
    const brightest=(hi>>3)*2049+(hi>>2)*32,darkest=(lo>>3)*2049+(lo>>2)*32
    data[off]=brightest;data[off+1]=brightest>>8;data[off+2]=darkest;data[off+3]=darkest>>8
    const inv=3/Math.max(1,hi-lo)
    for(let k=0;k<16;k++){
     const q=Math.round((hi-s[k])*inv),idx=q===0?0:q===3?1:q+1
     data[off+4+(k>>2)]|=idx<<((k&3)*2)
    }
   }else{
    const base=Math.round(sum/272),range=hi-lo
    const table=range>100?4:range>67?3:range>37?2:range>16?1:0
    const cut=[5,11,19,27,39][table]
    data[off]=data[off+1]=data[off+2]=base*17;data[off+3]=table*36
    let signs=0,codes=0
    for(let k=0;k<16;k++){
     const bit=1<<((k&3)*4+(k>>2)),delta=s[k]-base*17
     if(delta<0)signs|=bit
     if(Math.abs(delta)>cut)codes|=bit
    }
    data[off+4]=signs>>8;data[off+5]=signs;data[off+6]=codes>>8;data[off+7]=codes
   }
  }
  levels.push({data,width:n,height:n})
  if(n===1)break
  const next=new Uint8Array(n*n/4)
  for(let y=0;y<n/2;y++)for(let x=0;x<n/2;x++){
   const p=y*2*n+x*2
   next[y*(n/2)+x]=(values[p]+values[p+1]+values[p+n]+values[p+n+1])>>2
  }
  values=next
 }
 return new T.CompressedTexture(levels,N,N,format,T.UnsignedByteType)
}
export function packedTextures(kind,N,format,repeat,maxAnisotropy=8){
 const rand=random(723),field=new Float32Array(N*N),lightweight=N<=256
 const stone=kind==='earth'||kind==='road',mask=N-1
 // Periodic multiscale surface imperfections. All indexing wraps at tile edges.
 for(let s=N/4;s>=1;s/=2){
  const k=N/s,a=Float32Array.from({length:k*k},()=>rand(-1,1))
  for(let y=0;y<N;y++){
   const j=(y/s)|0,v=(y%s)/s,t=j*k,b=((j+1)%k)*k
   for(let x=0;x<N;x++){
    const i=(x/s)|0,r=(i+1)%k,u=(x%s)/s
    field[y*N+x]+=((a[t+i]*(1-u)+a[t+r]*u)*(1-v)+(a[b+i]*(1-u)+a[b+r]*u)*v)*.165
   }
  }
 }
 for(let i=0;i<N*N;i++){
  const x=i&mask,y=(i/N)|0
  field[i]+=rand(-.12,.12)+(kind==='wood'?.25*Math.sin(x*151/N+field[i]*3):kind==='cloth'?.08*Math.sin((x+y)*Math.PI/2):0)
 }
 for(let i=0;i<(stone?600:65)*N/256;i++){
  const x=rand(0,N)|0,y=rand(0,N)|0,dx=rand(-1,1)
  for(let j=0;j<(stone?4:17);j++)field[((y+j)&mask)*N+((x+Math.round(j*dx))&mask)]-=.35
 }
 const lum=new Uint8Array(N*N)
 const normals=lightweight?null:new Uint8ClampedArray(N*N*4),params=lightweight?null:new Uint8Array(N*N*4)
 for(let i=0;i<field.length;i++){
  const h=field[i],x=i&mask,row=i-x
  const value=clamp((207+h*(stone?66:34))/255,0,1)
  lum[i]=255*value*value
  if(lightweight)continue
  normals[i*4]=128+(field[row+((x-1)&mask)]-field[row+((x+1)&mask)])*86
  normals[i*4+1]=128+(field[(i+N)&(N*N-1)]-field[(i-N)&(N*N-1)])*86
  normals[i*4+2]=246;normals[i*4+3]=255
  const p=i*4
  params[p]=clamp(248+h*32,0,255)
  params[p+1]=clamp(212-h*66,0,255)
  params[p+2]=clamp(225+h*50,0,255)
  params[p+3]=clamp(150-h*110,0,255)
 }
 const map=albedo(lum,N,format),pack={map}
 if(!lightweight){
  pack.normalMap=new T.DataTexture(new Uint8Array(normals.buffer),N,N,T.RGBAFormat,T.UnsignedByteType)
  pack.orm=new T.DataTexture(params,N,N,T.RGBAFormat,T.UnsignedByteType)
 }
 for(const tex of Object.values(pack)){
  tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(repeat,repeat)
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter
  tex.generateMipmaps=!tex.isCompressedTexture
  tex.anisotropy=lightweight?Math.min(2,maxAnisotropy):Math.min(16,maxAnisotropy);tex.needsUpdate=true
 }
 return pack
}
