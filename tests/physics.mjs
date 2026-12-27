import { physics, navigation } from '../src/core/bridges.js'
import { V } from '../src/core/kit.js'
import assert from 'node:assert/strict'
const p = await physics()
const h = p.cast(0, 0, 88)
console.log('road elevation', h)
assert.ok(Math.abs(h) < 0.1)
const o = { scale: V(0.3, 0.3, 0.3), position: V(0, 1, 88), quaternion: { set() {} } }
let b = p.spawn(o, V(2, 3, 0))
for (let i = 0; i < 80; i++) p.step(1 / 60)
p.read(o, b)
console.log('debris', o.position)
p.release(b)
assert.ok(o.position.y > 0.01 && o.position.y < 0.4)
const path = await navigation([{ min: V(-1, 0, 64), max: V(1, 0, 68) }])
let next = path(V(0, 0, 80), V(0, 0, 60))
console.log('path', next)
assert.ok(Math.abs(next.x) > 1)
