import * as T from 'three'
import { box, group, glow } from '../core/kit.js'
import { bevelBoxGeo } from '../world/ProceduralGeoKit.js'

const FOOD_ITEMS = [
  'Vorpal Berry Stew',
  'Roasted Frontier Meat',
  'Golden Honey Bread',
]

/**
 * Interactive Treasure Chests (hinged lid + loot burst) & Food Healing Pouch (`[E]`).
 */
export class LootFoodSystem {
  chests = []
  foodCount = 2
  eatTimer = 0
  lootedIds = new Set()

  constructor(scene, savedLooted = [], savedFood = 2, onOpen = null) {
    this.scene = scene
    this.onOpen = typeof onOpen === 'function' ? onOpen : null
    this.foodCount = Number.isFinite(savedFood) ? savedFood : 2
    if (Array.isArray(savedLooted)) {
      for (const id of savedLooted) this.lootedIds.add(id)
    }
  }

  addChest({ x, y, z, id }) {
    const root = group(this.scene, x, y, z)
    const wood = new T.MeshStandardMaterial({ color: 0x6c3e24, roughness: 0.72 })
    const iron = new T.MeshStandardMaterial({ color: 0x3b3d44, metalness: 0.85, roughness: 0.35 })

    // Chest base
    const base = new T.Mesh(bevelBoxGeo(0.95, 0.44, 0.62, 0.03, 1), wood)
    base.position.y = 0.22
    base.castShadow = base.receiveShadow = true
    root.add(base)
    box(root, iron, 0, 0.22, 0.31, 0.14, 0.18, 0.06)

    // Hinged lid
    const lidPivot = group(root, 0, 0.44, -0.31)
    const lid = new T.Mesh(bevelBoxGeo(0.96, 0.22, 0.64, 0.03, 1), wood)
    lid.position.set(0, 0.11, 0.31)
    lid.castShadow = lid.receiveShadow = true
    lidPivot.add(lid)
    box(lidPivot, 0xffcf55, 0, 0.06, 0.63, 0.1, 0.12, 0.05)

    // Subtle golden loot indicator glow
    const shimmer = box(root, glow(0xffd45c, 2.2), 0, 0.85, 0, 0.12, 0.12, 0.12)
    shimmer.rotation.y = Math.PI * 0.25

    const opened = this.lootedIds.has(id)
    if (opened) {
      lidPivot.rotation.x = -1.65
      shimmer.visible = false
    }

    const chest = {
      id,
      root,
      lidPivot,
      shimmer,
      pos: new T.Vector3(x, y, z),
      opened,
      lidAngle: opened ? -1.65 : 0,
    }
    this.chests.push(chest)
    return chest
  }

  openChest(chest, sound, vfx, say) {
    if (!chest || chest.opened) return false
    chest.opened = true
    chest.shimmer.visible = false
    this.lootedIds.add(chest.id)
    this.onOpen?.(chest)
    const gain = 1 + (Math.random() > 0.45 ? 1 : 0)
    this.foodCount += gain
    const name = FOOD_ITEMS[Math.floor(Math.random() * FOOD_ITEMS.length)]
    sound?.play?.('latch')
    vfx?.emitSparks?.(chest.pos, 16, 0xffd54f)
    say?.(`Found ${gain}× ${name}! Press [E] to eat (+35 HP).`, 4)
    return true
  }

  eat(game) {
    if (this.foodCount <= 0 || this.eatTimer > 0 || game.hp >= game.maxHp) {
      if (this.foodCount <= 0) game.say?.('No food left! Search house chests.', 2.5)
      return false
    }
    this.foodCount--
    this.eatTimer = 1.2
    game.hp = Math.min(game.maxHp, game.hp + 35)
    game.sound?.play?.('eat')
    game.vfx?.emitSparks?.(game.pos, 12, 0x5eeea0)
    game.say?.('Restored +35 HP!', 2.2)
    game.save?.()
    return true
  }

  update(dt, time) {
    if (this.eatTimer > 0) this.eatTimer = Math.max(0, this.eatTimer - dt)
    for (const c of this.chests) {
      const target = c.opened ? -1.65 : 0
      c.lidAngle += (target - c.lidAngle) * Math.min(1, dt * 7)
      c.lidPivot.rotation.x = c.lidAngle
      if (!c.opened) {
        c.shimmer.position.y = 0.85 + Math.sin(time * 3.2) * 0.1
        c.shimmer.rotation.y += dt * 1.8
      }
    }
  }
}
