export const presets = [
 {name:'Potato',texture:128,grass:2600,trees:.05,radius:36,far:100,fog:.021,shadow:0,ratio:.85,budget:650000},
 {name:'Low',texture:256,grass:5200,trees:.10,radius:55,far:160,fog:.013,shadow:0,ratio:1,budget:1200000},
 {name:'Medium',texture:512,grass:30000,trees:.6,radius:88,far:345,fog:.008,shadow:2048,ratio:1.25,budget:2050000},
 {name:'Ultra',texture:1024,grass:52000,trees:1,radius:145,far:768,fog:.0068,shadow:4096,ratio:1.75,budget:4200000}
]
export function detectHardware({gpu='',cores,memory,mobile,shortSide,floatTargets=true}){
 const lowMemory=Number.isFinite(memory)&&memory>0&&memory<=4
 const weak=/swiftshader|llvmpipe|microsoft basic|software renderer|intel.*(?:U?HD|Iris)|Mali|Adreno|PowerVR|Vivante|Tegra|Radeon.*(?:Vega|integrated|R[345] )/i.test(gpu)
 const small=mobile||shortSide<=600
 return {lowMemory,auto:!floatTargets||lowMemory||weak||small||cores<=4?1:2,floatTargets}
}
export function selectedTier(choice,hardware){
 const tier=presets[choice]?Number(choice):hardware.auto
 return hardware.floatTargets?tier:Math.min(tier,1)
}
export class AdaptiveResolution {
 fps=0
 constructor(onChange){this.onChange=onChange;this.reset()}
 reset(){this.start=null;this.frames=0;this.recovery=0;this.dips=0}
 configure(preset,w,h,dpr){
  this.max=Math.max(.65,Math.min(preset.ratio,dpr,Math.sqrt(preset.budget/(w*h))))
  const rounded=Math.round(this.max*20)/20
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
  // Require sustained low FPS (3 consecutive 2s windows) before resizing buffer
  // so minor frame jitter never causes repeated canvas-clear blinks.
  if(fps<38){
   this.dips++;this.recovery=0
   if(this.dips>=3){
    next=Math.max(.65,Math.round(this.ratio*(fps<25?.8:.9)*10)/10)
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
