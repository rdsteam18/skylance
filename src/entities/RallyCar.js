// Clean drop-in module exporting the upgraded clearcoat Off-Road Rally Car & Sport Bike.
import { vehicle } from './rides.js'
export const createRallyCar = (scene) => vehicle(scene, false)
export const createSportBike = (scene) => vehicle(scene, true)
export { vehicle }
