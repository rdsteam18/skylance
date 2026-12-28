import {chromium} from 'playwright'
import {createServer} from 'vite'
import {writeFileSync,readFileSync,mkdirSync} from 'node:fs'
mkdirSync('.artifacts',{recursive:true})
const html=readFileSync('index.html','utf8').replace(/<script[\s\S]*?<\/script>/g,'')+'<script type="module" src="/src/main.js"></script>'
writeFileSync('.artifacts/check.html',html)
const server=await createServer({server:{port:5189}})
await server.listen()
const browser=await chromium.launch({channel:'chrome'})
try{
 const page=await browser.newPage({viewport:{width:1000,height:650}})
 page.on('pageerror',e=>console.log('ERROR',e.message))
 await page.goto('http://localhost:5189/.artifacts/check.html?test&fallback')
 await page.waitForFunction(()=>window.testGame,{timeout:60000})
 for(const [name,x,z,yaw] of [['village',-70,119,0],['castle',-270,66,-Math.PI/2],['orchard',-105,43,0]]){
  await page.evaluate(({x,z,yaw})=>{const g=testGame.game;g.pos.set(x,0,z);g.input.yaw=yaw;g.cam.snap=true},{x,z,yaw})
  await page.waitForTimeout(4000)
  await page.screenshot({path:'.artifacts/'+name+'.png'})
  console.log(name,await page.evaluate(()=>({fps:testGame.game.graphics.drs.fps,ratio:testGame.renderer.getPixelRatio(),calls:testGame.renderer.info.render.calls})))
 }
}finally{await browser.close();await server.close()}
