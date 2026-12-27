import * as T from 'three'

/**
 * Physically inspired Golden Hour lighting calibration:
 *  - Low-angle warm amber key sun (#ffbe6b, 14–18° default)
 *  - Cool cerulean sky (#6bb6ff) & warm earth bounce (#4a3b2c) hemisphere fill
 *  - Rim backlight tinting for crisp late-afternoon character/vehicle silhouettes
 */
export const GOLDEN_HOUR_PRESET = Object.freeze({
  elevationDeg: 15,
  sunColor: 0xffbe6b,
  sunIntensity: 3.35,
  skyColor: 0x6bb6ff,
  groundColor: 0x4a3b2c,
  hemiIntensity: 1.48,
  fogColor: 0xffd7a3,
  fogDensity: 0.0068,
})

export function applyGoldenHourRig(sunLight, hemiLight, scene, elevationDeg = GOLDEN_HOUR_PRESET.elevationDeg) {
  const rad = (elevationDeg * Math.PI) / 180
  const sunVec = new T.Vector3(0.162, Math.tan(rad), -1).normalize()

  if (sunLight) {
    sunLight.color.setHex(GOLDEN_HOUR_PRESET.sunColor)
    sunLight.intensity = GOLDEN_HOUR_PRESET.sunIntensity
  }
  if (hemiLight) {
    hemiLight.color.setHex(GOLDEN_HOUR_PRESET.skyColor)
    hemiLight.groundColor.setHex(GOLDEN_HOUR_PRESET.groundColor)
    hemiLight.intensity = GOLDEN_HOUR_PRESET.hemiIntensity
  }
  if (scene?.fog) {
    scene.fog.color.setHex(GOLDEN_HOUR_PRESET.fogColor)
    scene.fog.density = GOLDEN_HOUR_PRESET.fogDensity
  }
  return sunVec
}
