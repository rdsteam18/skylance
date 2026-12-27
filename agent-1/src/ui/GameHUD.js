import './controls.css'

const id = name => document.getElementById(name)
const names = {ON_FOOT:'On foot',HORSE:'Horse',CAR:'Rally car',BIKE:'Bike',TRAIN:'Train',DRONE:'Free camera'}
const messages = {
  'Firstia Outpost':'Approach the horse beneath the flags.',
  'Golden Plains':'Follow the road north to the bridge.',
  'Coastal Highway':'Try the rally car or the bike.',
  'Railway Bridge':'Continue north to the ruins.',
  'Ancient Ruins':'Use the developer tools to return to town.',
}
export function installHUD(state) {
  const bus = state.bus
  const compass = id('heading').getContext('2d')
  let priorMode, priorHeading
  bus.on('camera:heading', rad => {
    const angle = Math.round(rad * 180 / Math.PI)
    if (priorHeading === angle) return
    priorHeading = angle
    compass.clearRect(0,0,640,98)
    compass.textAlign='center'
    compass.font='bold 25px system-ui'
    for(let i=Math.floor(angle/5)-16;i<=Math.ceil(angle/5)+16;i++) {
      const x = 320 + (i*5-angle)*4
      compass.fillStyle = i%72===0 ? '#ffda83' : '#fff'
      if (i%9===0) compass.fillText(['N','NE','E','SE','S','SW','W','NW'][(i/9%8+8)%8],x,33)
      compass.fillRect(x-1,50,2,i%3===0 ? 19 : 9)
    }
    compass.fillStyle='#ffda83'
    compass.beginPath();compass.moveTo(320,65);compass.lineTo(311,83);compass.lineTo(329,83);compass.fill()
  })
  function display({mode,hud,mountId}) {
    id('mode').textContent = names[mode].toUpperCase()
    id('speed').textContent = hud.speed+' km/h'
    id('location').textContent = hud.location
    id('prompt').hidden = !hud.prompt || !!mountId || mode==='DRONE'
    id('prompt').querySelector('span').textContent = hud.prompt || ''
    id('interact').textContent = hud.prompt || 'Interact'
    const flight = mode==='DRONE', train = mode==='TRAIN'
    id('hint').textContent = flight ? 'Drag to look around. Use up and down to fly.' :
      train ? 'Riding the loop to the ruins.' :
      mountId ? 'Follow the highway north to the ruins.' : hud.prompt ? 'Ready to ride.' : messages[hud.location]
    if (priorMode===mode) return
    priorMode = mode
    const keys = flight ? [['WASD','Fly'],['Q E','Altitude'],['C','Return']] :
      train ? [['Drag','Orbit'],['F','Dismount']] :
      mountId ? [['WASD','Steer'],['Shift','Boost'],['F','Dismount']] :
      [['WASD','Move'],['Shift','Sprint'],['Space','Jump'],['Click','Attack'],['Drag','Orbit']]
    id('keys').innerHTML=keys.map(([key,verb])=>'<span><kbd>'+key+'</kbd>'+verb+'</span>').join('')
    id('action').hidden=train
    id('jump').hidden=train
    id('action').textContent=flight?'Down':mountId?'Boost':'Attack'
    id('action').dataset.hold=flight?'KeyQ':mountId?'ShiftLeft':''
    id('jump').textContent=flight?'Up':mountId?'Go':'Jump'
    id('jump').dataset.hold=flight?'KeyE':mountId?'KeyW':'Space'
  }
  bus.on('change', ({current})=>{ if (current.hud.location) display(current) })
  bus.on('loading', ([amount,label])=>{
    id('loading').textContent=label
    document.querySelector('progress').value=amount
    if (amount===1) {
      id('loader').style.opacity=0
      id('loader').style.pointerEvents='none'
      document.body.dataset.ready='true'
      document.body.dataset.backend=state.current.hud.backend
    }
  })
  bus.on('engine:lost',()=>showFailure('Graphics connection lost. Waiting to reconnect.'))
  bus.on('engine:restored',()=>bus.emit('loading',[1,'Ready']))
}
export function showFailure(message) {
  id('loader').style.opacity=1
  id('loader').style.pointerEvents='auto'
  id('loading').textContent=message
  id('retry').hidden=false
  id('retry').onclick=()=>location.assign('?backend=webgl')
}
