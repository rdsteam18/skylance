import * as T from 'three'

/**
 * Exhaustive Behind-Loading-Screen Shader Precompiler (Item #8):
 *  - Walks the entire scene AND any extra pooled/lazy objects (NightMonster pool,
 *    CrowdVAT batch, LOD proxies, VFX meshes) to collect every unique Material.
 *  - Temporarily places one tiny hidden swatch per unique shader right in front of
 *    the camera and draws ONE real warmup frame behind the loading screen so the
 *    GPU compiles & links every shader program BEFORE gameplay begins.
 *  - Cleans up the temporary warmup group immediately afterwards.
 */
export async function precompileAllShaders(renderer, scene, camera, { extraObjects = [] } = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()
  if (!renderer || !scene || !camera) {
    return { uniqueMaterials: 0, compiledCount: 0, ms: 0 }
  }

  const seenProgramKeys = new Set()
  const seenMats = new Set()
  const shaderKey = (mat) => {
    if (mat.isShaderMaterial || mat.isRawShaderMaterial) {
      return `custom:${mat.customProgramCacheKey?.() || ''}:${mat.vertexShader?.length || 0}:${mat.fragmentShader?.length || 0}:${mat.transparent ? 1 : 0}:${mat.side || 0}`
    }
    return [
      mat.type || 'Mat',
      mat.customProgramCacheKey?.() || '',
      mat.vertexColors ? 1 : 0,
      mat.transparent ? 1 : 0,
      mat.alphaTest > 0 ? 1 : 0,
      mat.side || 0,
      mat.flatShading ? 1 : 0,
      mat.fog === false ? 0 : 1,
      mat.map ? 1 : 0,
      mat.normalMap ? 1 : 0,
      mat.roughnessMap ? 1 : 0,
      mat.metalnessMap ? 1 : 0,
      mat.aoMap ? 1 : 0,
      mat.emissiveMap ? 1 : 0,
      mat.bumpMap ? 1 : 0,
      mat.envMap ? 1 : 0,
      mat.skinning ? 1 : 0,
      mat.wireframe ? 1 : 0,
      mat.toneMapped === false ? 0 : 1,
      mat.blending || 1,
    ].join('|')
  }
  const collect = (obj) => {
    if (!obj?.traverse) return
    obj.traverse((n) => {
      if (!n.isMesh && !n.isLine && !n.isPoints) return
      const mat = n.material
      if (!mat) return
      if (Array.isArray(mat)) {
        for (let i = 0; i < mat.length; i++) {
          const m = mat[i]
          if (!m) continue
          const k = shaderKey(m)
          if (!seenProgramKeys.has(k)) {
            seenProgramKeys.add(k)
            seenMats.add(m)
          }
        }
      } else {
        const k = shaderKey(mat)
        if (!seenProgramKeys.has(k)) {
          seenProgramKeys.add(k)
          seenMats.add(mat)
        }
      }
    })
  }

  collect(scene)
  for (let i = 0; i < extraObjects.length; i++) {
    collect(extraObjects[i])
  }

  // Temporarily force frustumCulled=false on scene objects so hidden/off-screen shaders compile
  const prevCull = []
  const prevVis = []
  const savedExtraParents = []

  const warmupGroup = new T.Group()
  warmupGroup.name = '__shaderWarmup'
  const swatchGeo = new T.PlaneGeometry(0.02, 0.02)
  let compiledCount = 0

  const dir = new T.Vector3(0, 0, -1).applyQuaternion(camera.quaternion)
  const basePos = camera.position.clone().addScaledVector(dir, Math.max(1.2, camera.near + 0.8))
  warmupGroup.position.copy(basePos)

  for (const mat of seenMats) {
    // Skip custom instanced/VAT ShaderMaterials that require instanceMatrix/aPhase (compiled via their own mesh)
    if (mat.vertexShader && (mat.vertexShader.includes('instanceMatrix') || mat.vertexShader.includes('aPhase'))) {
      continue
    }
    try {
      const m = new T.Mesh(swatchGeo, mat)
      m.frustumCulled = false
      m.position.set(((compiledCount % 8) - 4) * 0.005, (Math.floor(compiledCount / 8) - 4) * 0.005, 0)
      warmupGroup.add(m)
      compiledCount++
    } catch {}
  }

  // Temporarily ensure extra pooled/VAT meshes are visible & non-culled for 1 compile draw
  for (let i = 0; i < extraObjects.length; i++) {
    const o = extraObjects[i]
    if (!o) continue
    prevVis.push([o, o.visible])
    prevCull.push([o, o.frustumCulled])
    o.visible = true
    o.frustumCulled = false
    if (!o.parent) {
      savedExtraParents.push(o)
      scene.add(o)
    }
    if (o.isInstancedMesh && o.count === 0) {
      const prevCount = o.count
      o.count = 1
      o.userData.__prevCount = prevCount
    }
  }

  scene.add(warmupGroup)

  const prevTarget = renderer.getRenderTarget ? renderer.getRenderTarget() : null
  const prevAutoClear = renderer.autoClear
  try {
    if (typeof renderer.compileAsync === 'function') {
      await renderer.compileAsync(scene, camera)
    } else if (typeof renderer.compile === 'function') {
      renderer.compile(scene, camera)
    }
    // Draw ONCE behind the loading screen so WebGL2/ANGLE links all fragment+vertex binaries
    if (typeof renderer.render === 'function') {
      renderer.setRenderTarget?.(null)
      renderer.render(scene, camera)
    }
  } catch (err) {
    console.warn('ShaderPrecompiler fallback:', err?.message || err)
  } finally {
    if (renderer.setRenderTarget && prevTarget !== undefined) {
      renderer.setRenderTarget(prevTarget)
    }
    if (prevAutoClear !== undefined) renderer.autoClear = prevAutoClear
    warmupGroup.removeFromParent()
    swatchGeo.dispose()
    for (let i = 0; i < prevVis.length; i++) {
      prevVis[i][0].visible = prevVis[i][1]
    }
    for (let i = 0; i < prevCull.length; i++) {
      prevCull[i][0].frustumCulled = prevCull[i][1]
    }
    for (let i = 0; i < extraObjects.length; i++) {
      const o = extraObjects[i]
      if (o?.isInstancedMesh && o.userData?.__prevCount !== undefined) {
        o.count = o.userData.__prevCount
        delete o.userData.__prevCount
      }
    }
    for (let i = 0; i < savedExtraParents.length; i++) {
      savedExtraParents[i].removeFromParent()
    }
  }

  const ms = Number(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0).toFixed(1))
  return {
    uniqueMaterials: seenMats.size,
    compiledCount,
    ms,
  }
}
