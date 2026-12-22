export interface Point {
  lat: number
  lon: number
}

const RAD = Math.PI / 180

export function distanceKm(a: Point, b: Point): number {
  const h =
    Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lon - a.lon) * RAD) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}

export function bearing(from: Point, to: Point): number {
  const dLon = (to.lon - from.lon) * RAD
  const y = Math.sin(dLon) * Math.cos(to.lat * RAD)
  const x = Math.cos(from.lat * RAD) * Math.sin(to.lat * RAD) - Math.sin(from.lat * RAD) * Math.cos(to.lat * RAD) * Math.cos(dLon)
  return (Math.atan2(y, x) / RAD + 360) % 360
}

export function angleBetween(a: number, b: number): number {
  return Math.abs(((((a - b) % 360) + 540) % 360) - 180)
}
