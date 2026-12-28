// src/world/WheelerHouseLoader.js
// Replaces the procedural "Your House" inside the 31-house West Village with the
// uploaded 3D Stranger Things Wheeler House (scene.gltf) when served over HTTP/HTTPS.
// Keeps the procedural house intact as instant fallback on file:// or offline load failure.
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

export function loadWheelerHouse(scene, westVillage, game = null) {
  if (!westVillage || typeof location === 'undefined' || location.protocol === 'file:') {
    return Promise.resolve(null)
  }

  const mine = westVillage.houses?.find((h) => h.data?.mine)
  if (!mine) return Promise.resolve(null)

  const loader = new GLTFLoader()
  return new Promise((resolve) => {
    loader.load(
      './models/wheeler_house/scene.gltf',
      (gltf) => {
        const model = gltf.scene
        model.name = 'WheelerHouse3D'

        // Compute bounds and scale cleanly to match the 16m x 12m "Your House" plot
        model.updateMatrixWorld(true)
        const box = new T.Box3().setFromObject(model)
        const size = box.getSize(new T.Vector3())
        const maxFootprint = Math.max(size.x, size.z, 0.001)
        const targetSpan = 19.5
        const scale = targetSpan / maxFootprint
        model.scale.setScalar(scale)

        // Recenter XZ onto the plot (local 0, -70 inside West Village) and ground bottom to y = 0
        model.updateMatrixWorld(true)
        const scaledBox = new T.Box3().setFromObject(model)
        const center = scaledBox.getCenter(new T.Vector3())
        model.position.set(-center.x, -scaledBox.min.y, -70 - center.z)

        model.traverse((node) => {
          if (node.isMesh) {
            node.castShadow = true
            node.receiveShadow = true
            if (node.material) {
              node.material.envMapIntensity = 0.85
              if (scene.environment && 'envMap' in node.material) {
                node.material.envMap = scene.environment
              }
            }
          }
        })

        // Hide the old procedural "Your House" meshes cleanly while preserving courtyard context
        if (mine.base) mine.base.visible = false
        if (mine.upper) mine.upper.visible = false
        if (mine.roof) mine.roof.visible = false
        if (mine.pivot) mine.pivot.visible = false

        westVillage.group.add(model)
        if (game) game.wheelerHouse = model
        resolve(model)
      },
      undefined,
      (err) => {
        console.warn('Wheeler House GLTF skipped, using procedural house:', err?.message || err)
        resolve(null)
      },
    )
  })
}
