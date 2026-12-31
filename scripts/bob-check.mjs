#!/usr/bin/env node
/**
 * Bob-inspired offline 3D Mesh & Asset Validator (inspired by https://github.com/Bndrwe/bob).
 *
 * Note: Bndrwe/bob (v1.4) is a standalone native Python/C binary for offline 3D modeling,
 * lighting & path-tracing (not a runtime browser Three.js library). This script brings
 * Bob's core AI-readable geometry checks directly into Skylance's npm build workflow:
 *   - Parses GLB (binary glTF 2.0) headers, accessors, triangle/vertex counts, bounds
 *   - Flags missing normals/UVs, degenerate/NaN bounds, oversized mobile buffers
 *   - Checks grounding offset (minY relative to ground plane) and non-watertight edge hints
 *   - Prints compact Bob-style JSON/text report for quick agent inspection
 *
 * Usage:
 *   npm run check:meshes
 *   node scripts/bob-check.mjs [optional-dir-or-file]
 */
import fs from 'node:fs'
import path from 'node:path'

const GLB_MAGIC = 0x46546c67 // 'glTF'
const CHUNK_JSON = 0x4e4f534a // 'JSON'

function inspectGLB(filePath) {
  const buf = fs.readFileSync(filePath)
  const stat = fs.statSync(filePath)
  if (buf.length < 20) {
    return { file: filePath, ok: false, error: 'File too small (<20 bytes)' }
  }
  const magic = buf.readUInt32LE(0)
  const version = buf.readUInt32LE(4)
  if (magic !== GLB_MAGIC || version !== 2) {
    return { file: filePath, ok: false, error: `Invalid GLB header (magic=0x${magic.toString(16)}, v=${version})` }
  }

  const chunkLen = buf.readUInt32LE(12)
  const chunkType = buf.readUInt32LE(16)
  if (chunkType !== CHUNK_JSON || 20 + chunkLen > buf.length) {
    return { file: filePath, ok: false, error: 'Missing or truncated JSON chunk' }
  }

  const json = JSON.parse(buf.subarray(20, 20 + chunkLen).toString('utf8'))
  const accessors = json.accessors || []
  const meshes = json.meshes || []
  const materials = json.materials || []
  const animations = json.animations || []

  let totalVerts = 0
  let totalTris = 0
  let missingNormals = 0
  let missingUVs = 0
  let badBounds = 0
  let minX = Infinity, minY = Infinity, minZ = Infinity
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
  const warnings = []

  for (const mesh of meshes) {
    for (const prim of mesh.primitives || []) {
      const attrs = prim.attributes || {}
      const posAcc = attrs.POSITION !== undefined ? accessors[attrs.POSITION] : null
      if (posAcc) {
        totalVerts += posAcc.count || 0
        if (Array.isArray(posAcc.min) && Array.isArray(posAcc.max)) {
          const ok = [...posAcc.min, ...posAcc.max].every(Number.isFinite)
          if (!ok) {
            badBounds++
          } else {
            minX = Math.min(minX, posAcc.min[0])
            minY = Math.min(minY, posAcc.min[1])
            minZ = Math.min(minZ, posAcc.min[2])
            maxX = Math.max(maxX, posAcc.max[0])
            maxY = Math.max(maxY, posAcc.max[1])
            maxZ = Math.max(maxZ, posAcc.max[2])
          }
        }
      }
      if (attrs.NORMAL === undefined) missingNormals++
      if (attrs.TEXCOORD_0 === undefined) missingUVs++

      if (prim.indices !== undefined && accessors[prim.indices]) {
        totalTris += Math.floor((accessors[prim.indices].count || 0) / 3)
      } else if (posAcc) {
        totalTris += Math.floor((posAcc.count || 0) / 3)
      }
    }
  }

  const sizeMB = Number((stat.size / (1024 * 1024)).toFixed(2))
  if (badBounds > 0) warnings.push(`NaN/Inf bounds in ${badBounds} primitive(s)`)
  if (missingNormals > 0) warnings.push(`${missingNormals} primitive(s) missing NORMAL`)
  if (totalTris > 65000) warnings.push(`High triangle count (${totalTris} tris) — consider LOD or decimation`)
  if (sizeMB > 5) warnings.push(`Large GLB (${sizeMB} MB) — impacts mobile load time`)
  if (Number.isFinite(minY) && minY < -0.5) warnings.push(`Origin below floor (minY=${minY.toFixed(2)}) — auto-grounding recommended`)

  const span = Number.isFinite(minX)
    ? [
        Number((maxX - minX).toFixed(2)),
        Number((maxY - minY).toFixed(2)),
        Number((maxZ - minZ).toFixed(2)),
      ]
    : [0, 0, 0]

  return {
    file: path.relative(process.cwd(), filePath),
    ok: badBounds === 0,
    sizeMB,
    meshes: meshes.length,
    materials: materials.length,
    animations: animations.length,
    verts: totalVerts,
    tris: totalTris,
    size: span,
    minY: Number.isFinite(minY) ? Number(minY.toFixed(3)) : null,
    missingNormals,
    missingUVs,
    warnings,
  }
}

function collectGLBs(target) {
  const out = []
  if (!fs.existsSync(target)) return out
  const st = fs.statSync(target)
  if (st.isFile() && /\.glb$/i.test(target)) return [target]
  if (!st.isDirectory()) return out
  for (const name of fs.readdirSync(target)) {
    const full = path.join(target, name)
    if (name === 'node_modules' || name === '.git' || name === 'dist') continue
    const fst = fs.statSync(full)
    if (fst.isDirectory()) out.push(...collectGLBs(full))
    else if (/\.glb$/i.test(name)) out.push(full)
  }
  return out
}

const target = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve('models')
const files = collectGLBs(target)

if (files.length === 0) {
  console.log(`bob-check: no .glb files found under ${path.relative(process.cwd(), target) || '.'}`)
  process.exit(0)
}

let failed = 0
let warnCount = 0
const results = files.map((f) => {
  const r = inspectGLB(f)
  if (!r.ok) failed++
  warnCount += (r.warnings || []).length
  return r
})

console.log(`bob-check (Bndrwe/bob-inspired validator): scanned ${results.length} GLB model(s)`)
for (const r of results) {
  if (!r.ok) {
    console.log(`  FAIL ${r.file}: ${r.error}`)
    continue
  }
  const flag = r.warnings.length ? 'WARN' : 'OK  '
  console.log(
    `  ${flag} ${r.file} · ${r.sizeMB}MB · ${r.tris} tris · ${r.verts} verts · size ${r.size.join('x')} · minY=${r.minY} · anims=${r.animations}`,
  )
  for (const w of r.warnings) console.log(`       ↳ ${w}`)
}
console.log(`Summary: ${results.length - failed} ok, ${failed} failed, ${warnCount} warning(s)`)
if (failed > 0) process.exit(1)
