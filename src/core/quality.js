export const presets = [
 {name:'Potato',texture:128,grass:2000,trees:.05,radius:34,far:160,fog:.015,shadow:0,ratio:.9,budget:650000},
 {name:'Fast',texture:256,grass:2500,trees:.10,radius:38,far:185,fog:.012,shadow:0,ratio:1.35,budget:1400000},
 {name:'Medium',texture:512,grass:9000,trees:.45,radius:64,far:290,fog:.0088,shadow:1024,ratio:1.15,budget:1850000},
 {name:'Ultra',texture:512,grass:12000,trees:.62,radius:78,far:380,fog:.0074,shadow:2048,ratio:1.35,budget:2400000}
]
export function detectHardware({gpu='',cores,memory,mobile,shortSide,floatTargets=true}){
 const lowMemory=Number.isFinite(memory)&&memory>0&&memory<=4
 const weak=/swiftshader|llvmpipe|microsoft basic|software renderer|intel.*(?:U?HD|Iris)|Mali|Adreno|PowerVR|Vivante|Tegra|Radeon.*(?:Vega|integrated|R[345] )/i.test(gpu)
 const small=mobile||shortSide<=600
 return {lowMemory,mobile:!!small,auto:!floatTargets||lowMemory||weak||small||cores<=4?1:2,floatTargets}
}
export function selectedTier(choice,hardware){
 const explicit=presets[choice]?Number(choice):null
 const tier=explicit!==null?explicit:hardware.auto
 return hardware.floatTargets?tier:Math.min(tier,1)
}
export class AdaptiveResolution {
 fps=0
 minRatio=0.7
 constructor(onChange,{minRatio=0.7}={}){this.onChange=onChange;this.minRatio=minRatio;this.reset()}
 reset(){this.start=null;this.frames=0;this.recovery=0;this.dips=0}
 configure(preset,w,h,dpr){
  const safeDpr=Math.max(1,dpr||1)
  this.max=Math.max(this.minRatio,Math.min(preset.ratio,safeDpr,Math.max(this.minRatio,Math.sqrt(preset.budget/Math.max(1,w*h)))))
  const rounded=Math.round(Math.max(this.minRatio,this.max)*20)/20
  if(this.ratio!==rounded){this.ratio=rounded;this.onChange(this.ratio)}
  this.reset()
 }
 sample(now,paused=false){
  if(paused){this.reset();return}
  if(this.start===null){this.start=now;return}
  this.frames++
  const span=now-this.start
  if(span<2000)return
  const fps=this.frames*1000/span
  this.fps=Math.round(fps);this.frames=0;this.start=now
  let next=this.ratio
  if(fps<38){
   this.dips++;this.recovery=0
   if(this.dips>=3){
    next=Math.max(this.minRatio,Math.round(this.ratio*(fps<25?.8:.9)*10)/10)
    this.dips=0
   }
  }else if(fps>=58){
   this.dips=0;this.recovery++
   if(this.recovery>=6){
    next=Math.min(this.max,Math.round((this.ratio+.1)*10)/10)
    this.recovery=0
   }
  }else{
   this.dips=0;this.recovery=0
  }
  if(Math.abs(next-this.ratio)>=0.08){this.ratio=next;this.onChange(next)}
 }
}
