import * as T from 'three'

export const EROSION_TIER_DROPLETS = Object.freeze([6000, 12000, 45000, 90000])

/**
 * Grid-based droplet Hydraulic Erosion + Thermal Weathering (talus angle)
 * simulation outputting an eroded heightfield and a 4-channel RGBA splatmap:
 *   R = Lush/Golden Grass, G = Cliff Rock (slope), B = Alluvial Silt (flow), A = Wet Sand (altitude)
 */
export function runHydraulicErosion(height, size, { droplets = 12000, seed = 2026 } = {}) {
  const flow = new Float32Array(size * size)
  let s = seed >>> 0
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }

  const inertia = 0.05
  const capacityFactor = 4.0
  const minSlope = 0.01
  const erodeSpeed = 0.3
  const depositSpeed = 0.3
  const evaporate = 0.018
  const gravity = 4.0

  // 1. Droplet hydraulic erosion pass
  for (let d = 0; d < droplets; d++) {
    let x = 1 + rand() * (size - 3)
    let y = 1 + rand() * (size - 3)
    let dirX = 0,
      dirY = 0
    let speed = 1
    let water = 1
    let sediment = 0

    for (let step = 0; step < 32; step++) {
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
      if (len < 1e-5) break
      dirX /= len
      dirY /= len

      x += dirX
      y += dirY
      if (x < 1 || x >= size - 2 || y < 1 || y >= size - 2) break

      flow[idx] += water * 0.25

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
        const amt = dh > 0 ? Math.min(dh, sediment) : (sediment - capacity) * depositSpeed
        sediment -= amt
        height[idx] += amt * (1 - fx) * (1 - fy)
        height[idx + 1] += amt * fx * (1 - fy)
        height[idx + size] += amt * (1 - fx) * fy
        height[idx + size + 1] += amt * fx * fy
      } else {
        const amt = Math.min((capacity - sediment) * erodeSpeed, -dh)
        height[idx] -= amt * (1 - fx) * (1 - fy)
        height[idx + 1] -= amt * fx * (1 - fy)
        height[idx + size] -= amt * (1 - fx) * fy
        height[idx + size + 1] -= amt * fx * fy
        sediment += amt
      }

      speed = Math.sqrt(Math.max(0.01, speed * speed + Math.max(0, -dh) * gravity))
      water *= 1 - evaporate
      if (water < 0.02) break
    }
  }

  // 2. Thermal weathering (talus angle scree shedding)
  const talus = 0.65
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const i = y * size + x
      const h = height[i]
      let maxDiff = 0
      let lowIdx = i
      for (const n of [i - 1, i + 1, i - size, i + size]) {
        const diff = h - height[n]
        if (diff > maxDiff) {
          maxDiff = diff
          lowIdx = n
        }
      }
      if (maxDiff > talus) {
        const shift = (maxDiff - talus) * 0.25
        height[i] -= shift
        height[lowIdx] += shift
      }
    }
  }

  // 3. Build 4-channel RGBA splatmap DataTexture
  const splat = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      const h = height[i]
      const hx = x < size - 1 ? height[i + 1] - h : 0
      const hz = y < size - 1 ? height[i + size] - h : 0
      const slope = Math.min(1, Math.hypot(hx, hz) * 1.4)
      const silt = Math.min(1, flow[i] * 0.45)
      const sand = h < 0 ? 1 : Math.max(0, 1 - h * 0.65)
      const rock = Math.max(0, Math.min(1, (slope - 0.28) * 2.2))
      const grass = Math.max(0, 1 - rock - sand * 0.7 - silt * 0.5)

      const p = i * 4
      splat[p] = Math.round(grass * 255)
      splat[p + 1] = Math.round(rock * 255)
      splat[p + 2] = Math.round(silt * 255)
      splat[p + 3] = Math.round(sand * 255)
    }
  }

  const splatTexture = new T.DataTexture(splat, size, size, T.RGBAFormat, T.UnsignedByteType)
  splatTexture.wrapS = splatTexture.wrapT = T.ClampToEdgeWrapping
  splatTexture.minFilter = T.LinearFilter
  splatTexture.magFilter = T.LinearFilter
  splatTexture.needsUpdate = true

  return { height, flow, splatTexture }
}
