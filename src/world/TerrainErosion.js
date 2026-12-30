import * as T from 'three'

export const EROSION_TIER_DROPLETS = Object.freeze([6000, 12000, 45000, 90000])

/**
 * Targeted ridge & spike despiking pass.
 * Relaxes isolated single-texel spikes/pits strongly while applying gentle
 * curvature smoothing to ridges so broad rolling hill silhouettes stay intact.
 */
export function smoothRidges(
  height,
  size,
  { passes = 1, strength = 0.28, spikeThreshold = 0.85 } = {},
) {
  if (!height || size < 3 || passes <= 0) return height
  const tmp = new Float32Array(height.length)

  for (let p = 0; p < passes; p++) {
    tmp.set(height)
    for (let y = 1; y < size - 1; y++) {
      const row = y * size
      for (let x = 1; x < size - 1; x++) {
        const i = row + x
        const h = tmp[i]
        // Weighted 3x3 neighborhood (cardinal weight 2, diagonal weight 1, total 12)
        const avg =
          ((tmp[i - 1] + tmp[i + 1] + tmp[i - size] + tmp[i + size]) * 2 +
            tmp[i - size - 1] +
            tmp[i - size + 1] +
            tmp[i + size - 1] +
            tmp[i + size + 1]) /
          12
        const diff = h - avg
        const absDiff = Math.abs(diff)
        // Strongly suppress sharp isolated spikes/pits, gently round crests
        const t =
          absDiff > spikeThreshold
            ? Math.min(0.85, strength + (absDiff - spikeThreshold) * 0.45)
            : strength * (0.35 + 0.65 * Math.min(1, absDiff / Math.max(1e-4, spikeThreshold)))
        height[i] = h - diff * t
      }
    }
  }
  return height
}

/**
 * Isotropic 8-neighbor thermal weathering (talus angle scree shedding).
 * Distributes excess material proportionally across all lower neighbors exceeding
 * the distance-weighted talus angle using a double-buffered delta pass so slopes
 * remain completely free of directional grid artifacts.
 */
export function applyThermalWeathering(
  height,
  size,
  { passes = 4, talus = 0.42, rate = 0.5 } = {},
) {
  if (!height || size < 3 || passes <= 0) return height
  const delta = new Float32Array(height.length)
  const diagTalus = talus * Math.SQRT2
  const nOffsets = [-1, 1, -size, size, -size - 1, -size + 1, size - 1, size + 1]
  const nTalus = [talus, talus, talus, talus, diagTalus, diagTalus, diagTalus, diagTalus]
  const diffs = new Float32Array(8)

  for (let p = 0; p < passes; p++) {
    delta.fill(0)
    for (let y = 1; y < size - 1; y++) {
      const row = y * size
      for (let x = 1; x < size - 1; x++) {
        const i = row + x
        const h = height[i]
        let maxExcess = 0
        let totalExcess = 0
        for (let k = 0; k < 8; k++) {
          const d = h - height[i + nOffsets[k]]
          const excess = d - nTalus[k]
          if (excess > 0) {
            diffs[k] = excess
            totalExcess += excess
            if (excess > maxExcess) maxExcess = excess
          } else {
            diffs[k] = 0
          }
        }
        if (totalExcess > 0) {
          // Move at most half of the largest excess so neighbors never overshoot
          const move = Math.min(maxExcess * 0.5, totalExcess * 0.5) * rate
          delta[i] -= move
          const inv = move / totalExcess
          for (let k = 0; k < 8; k++) {
            if (diffs[k] > 0) delta[i + nOffsets[k]] += diffs[k] * inv
          }
        }
      }
    }
    for (let i = 0; i < height.length; i++) height[i] += delta[i]
  }
  return height
}

/**
 * Gentle slope limiter that softens extreme cliffs while keeping broad hill
 * structure intact for natural, walkable terrain silhouettes.
 */
export function relaxSlopes(height, size, { maxSlope = 1.15, passes = 2 } = {}) {
  return applyThermalWeathering(height, size, { passes, talus: maxSlope * 0.85, rate: 0.6 })
}

/**
 * Grid-based droplet Hydraulic Erosion + Isotropic Thermal Weathering (talus angle)
 * + Ridge/Spike Smoothing simulation outputting a natural eroded heightfield and a
 * normalized 4-channel RGBA splatmap:
 *   R = Lush/Golden Grass, G = Cliff Rock (slope), B = Alluvial Silt (flow), A = Wet Sand (altitude)
 */
export function runHydraulicErosion(
  height,
  size,
  { droplets = 12000, seed = 2026, thermalPasses = 4, talus = 0.48, smoothPasses = 1 } = {},
) {
  const count = size * size
  const flow = new Float32Array(count)
  if (!height || size < 4) {
    const emptySplat = new Uint8Array(Math.max(4, count * 4))
    const tex = new T.DataTexture(emptySplat, Math.max(1, size), Math.max(1, size), T.RGBAFormat, T.UnsignedByteType)
    tex.needsUpdate = true
    return { height, flow, splatTexture: tex }
  }

  let s = seed >>> 0
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }

  // Precompute normalized 3x3 Gaussian-weighted radial erosion brush (eliminates 1px pits/spikes)
  const brushOffsets = [-size - 1, -size, -size + 1, -1, 0, 1, size - 1, size, size + 1]
  const brushWeights = [0.075, 0.125, 0.075, 0.125, 0.2, 0.125, 0.075, 0.125, 0.075]

  const inertia = 0.12
  const capacityFactor = 4.2
  const minSlope = 0.012
  const erodeSpeed = 0.26
  const depositSpeed = 0.32
  const evaporate = 0.022
  const gravity = 4.0
  const maxStepDelta = 0.65

  // 1. Droplet hydraulic erosion pass with radial brush
  for (let d = 0; d < droplets; d++) {
    let x = 2 + rand() * (size - 5)
    let y = 2 + rand() * (size - 5)
    let dirX = 0,
      dirY = 0
    let speed = 1
    let water = 1
    let sediment = 0

    for (let step = 0; step < 38; step++) {
      const ix = x | 0
      const iy = y | 0
      const fx = x - ix
      const fy = y - iy
      const idx = iy * size + ix

      const h00 = height[idx]
      const h10 = height[idx + 1]
      const h01 = height[idx + size]
      const h11 = height[idx + size + 1]

      const gx = (h10 - h00) * (1 - fy) + (h11 - h01) * fy
      const gy = (h01 - h00) * (1 - fx) + (h11 - h10) * fx
      const oldH = h00 * (1 - fx) * (1 - fy) + h10 * fx * (1 - fy) + h01 * (1 - fx) * fy + h11 * fx * fy

      dirX = dirX * inertia - gx * (1 - inertia)
      dirY = dirY * inertia - gy * (1 - inertia)
      const len = Math.hypot(dirX, dirY)
      if (len < 1e-5 || !Number.isFinite(len)) break
      dirX /= len
      dirY /= len

      x += dirX
      y += dirY
      if (x < 1.5 || x >= size - 2.5 || y < 1.5 || y >= size - 2.5) break

      // Deposit smooth flow footprint for continuous valley ribbons
      const fw = water * 0.18
      flow[idx] += fw * (1 - fx) * (1 - fy)
      flow[idx + 1] += fw * fx * (1 - fy)
      flow[idx + size] += fw * (1 - fx) * fy
      flow[idx + size + 1] += fw * fx * fy

      const nx = x | 0
      const ny = y | 0
      const nfx = x - nx
      const nfy = y - ny
      const nidx = ny * size + nx
      const newH =
        height[nidx] * (1 - nfx) * (1 - nfy) +
        height[nidx + 1] * nfx * (1 - nfy) +
        height[nidx + size] * (1 - nfx) * nfy +
        height[nidx + size + 1] * nfx * nfy

      const dh = newH - oldH
      const capacity = Math.max(-dh, minSlope) * speed * water * capacityFactor

      if (sediment > capacity || dh > 0) {
        const raw = dh > 0 ? Math.min(dh, sediment) : (sediment - capacity) * depositSpeed
        const amt = Math.min(maxStepDelta, Math.max(0, raw))
        sediment -= amt
        height[idx] += amt * (1 - fx) * (1 - fy)
        height[idx + 1] += amt * fx * (1 - fy)
        height[idx + size] += amt * (1 - fx) * fy
        height[idx + size + 1] += amt * fx * fy
      } else {
        const amt = Math.min(maxStepDelta, Math.max(0, Math.min((capacity - sediment) * erodeSpeed, -dh)))
        // Apply weighted 3x3 brush to carve rounded gullies instead of needle pits
        const cx = Math.min(size - 2, Math.max(1, ix + (fx > 0.5 ? 1 : 0)))
        const cy = Math.min(size - 2, Math.max(1, iy + (fy > 0.5 ? 1 : 0)))
        const ci = cy * size + cx
        for (let b = 0; b < 9; b++) {
          height[ci + brushOffsets[b]] -= amt * brushWeights[b]
        }
        sediment += amt
      }

      speed = Math.sqrt(Math.max(0.01, Math.min(25, speed * speed + Math.max(0, -dh) * gravity)))
      water *= 1 - evaporate
      if (water < 0.02) break
    }
  }

  // 2. Gentle despiking & ridge crest smoothing before talus settling
  if (smoothPasses > 0) {
    smoothRidges(height, size, { passes: smoothPasses, strength: 0.26, spikeThreshold: 0.85 })
  }

  // 3. Multi-pass isotropic 8-neighbor thermal weathering (smooth talus slopes)
  if (thermalPasses > 0) {
    applyThermalWeathering(height, size, { passes: thermalPasses, talus, rate: 0.48 })
  }

  // Final light flow blur for continuous alluvial silt channels
  const smoothFlow = new Float32Array(count)
  for (let y = 1; y < size - 1; y++) {
    const row = y * size
    for (let x = 1; x < size - 1; x++) {
      const i = row + x
      smoothFlow[i] =
        flow[i] * 0.4 +
        (flow[i - 1] + flow[i + 1] + flow[i - size] + flow[i + size]) * 0.15
    }
  }

  // 4. Build normalized 4-channel RGBA splatmap DataTexture using central differences
  const splat = new Uint8Array(count * 4)
  for (let y = 0; y < size; y++) {
    const ym = y > 0 ? y - 1 : 0
    const yp = y < size - 1 ? y + 1 : size - 1
    for (let x = 0; x < size; x++) {
      const xm = x > 0 ? x - 1 : 0
      const xp = x < size - 1 ? x + 1 : size - 1
      const i = y * size + x
      const h = height[i]
      const hx = (height[y * size + xp] - height[y * size + xm]) * 0.5
      const hz = (height[yp * size + x] - height[ym * size + x]) * 0.5
      const slope = Math.min(1, Math.hypot(hx, hz) * 1.35)

      const rawSilt = 1 - Math.exp(-smoothFlow[i] * 0.42)
      const silt = Math.min(1, rawSilt * (1 - slope * 0.55))
      const sand = h < 0 ? 1 : Math.max(0, Math.min(1, 1 - h * 0.62)) * (1 - slope * 0.4)
      const rock = Math.max(0, Math.min(1, (slope - 0.24) * 2.15))
      // Smooth lush/golden grass fills gentle hill slopes and crests
      const grass = Math.max(0, 1 - rock * 0.95 - sand * 0.72 - silt * 0.55)

      const sum = grass + rock + silt + sand || 1
      const inv = 255 / sum
      const p = i * 4
      splat[p] = Math.round(grass * inv)
      splat[p + 1] = Math.round(rock * inv)
      splat[p + 2] = Math.round(silt * inv)
      splat[p + 3] = Math.round(sand * inv)
    }
  }

  const splatTexture = new T.DataTexture(splat, size, size, T.RGBAFormat, T.UnsignedByteType)
  splatTexture.wrapS = splatTexture.wrapT = T.ClampToEdgeWrapping
  splatTexture.minFilter = T.LinearFilter
  splatTexture.magFilter = T.LinearFilter
  splatTexture.needsUpdate = true

  return { height, flow: smoothFlow, splatTexture }
}

/**
 * Samples a deterministic (segments+1) x (segments+1) height + slope grid
 * for a single world-space chunk `(cx, cz)` of width `chunkSize`.
 */
export function sampleChunkHeightGrid(cx, cz, chunkSize = 96, segments = 16, heightFn) {
  const n = segments + 1
  const count = n * n
  const heights = new Float32Array(count)
  const slopes = new Float32Array(count)
  const x0 = cx * chunkSize
  const z0 = cz * chunkSize
  const step = chunkSize / segments

  for (let j = 0; j < n; j++) {
    const z = z0 + j * step
    for (let i = 0; i < n; i++) {
      const x = x0 + i * step
      const idx = j * n + i
      const y = heightFn(x, z)
      heights[idx] = y
      const yx = heightFn(x + 1, z)
      const yz = heightFn(x, z + 1)
      slopes[idx] = Math.abs(y - yx) + Math.abs(y - yz)
    }
  }
  return { size: n, heights, slopes }
}
