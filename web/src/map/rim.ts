type LonLat = [number, number]

const REACH_M = [300, 600, 900, 1300, 2000, 3000]
const DIRECTIONS = 16
const METRES_PER_DEGREE = 111_320
const SIGHT_SLOPE = Math.tan((11 * Math.PI) / 180)
const CLEARANCE_M = 60

export function liftOverRim([lon, lat]: LonLat, heightAt: (at: LonLat) => number): number {
  const floor = heightAt([lon, lat])
  let lift = 0
  for (const reach of REACH_M)
    for (let i = 0; i < DIRECTIONS; i++) {
      const turn = (i / DIRECTIONS) * 2 * Math.PI
      const north = (reach * Math.cos(turn)) / METRES_PER_DEGREE
      const east = (reach * Math.sin(turn)) / (METRES_PER_DEGREE * Math.cos((lat * Math.PI) / 180))
      const above = heightAt([lon + east, lat + north]) - floor - reach * SIGHT_SLOPE
      if (above > 0) lift = Math.max(lift, above + CLEARANCE_M)
    }
  return Math.round(lift)
}
