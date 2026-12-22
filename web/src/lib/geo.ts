export type LonLat = [number, number]

const RAD = Math.PI / 180

export function distanceKm(a: LonLat, b: LonLat): number {
  const h = Math.sin(((b[1] - a[1]) * RAD) / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(((b[0] - a[0]) * RAD) / 2) ** 2
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function bearing(from: LonLat, to: LonLat): number {
  const y = Math.sin((to[0] - from[0]) * RAD) * Math.cos(to[1] * RAD)
  const x = Math.cos(from[1] * RAD) * Math.sin(to[1] * RAD) - Math.sin(from[1] * RAD) * Math.cos(to[1] * RAD) * Math.cos((to[0] - from[0]) * RAD)
  if (x === 0 && y === 0) return 0
  return (Math.atan2(y, x) / RAD + 360) % 360
}

const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']

export function compass(degrees: number): string {
  return POINTS[Math.round((((degrees % 360) + 360) % 360) / 45) % 8]
}

export function unwrap(points: LonLat[]): LonLat[] {
  const out: LonLat[] = []
  for (const [lon, lat] of points) {
    const previous = out[out.length - 1]
    let next = lon
    if (previous) {
      while (next - previous[0] > 180) next -= 360
      while (next - previous[0] < -180) next += 360
    }
    out.push([next, lat])
  }
  return out
}

export function greatCircle(from: LonLat, to: LonLat, steps = 64): LonLat[] {
  const [lon1, lat1, lon2, lat2] = [from[0] * RAD, from[1] * RAD, to[0] * RAD, to[1] * RAD]
  const d = 2 * Math.asin(Math.min(1, Math.sqrt(Math.sin((lat2 - lat1) / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2)))
  if (d === 0 || Math.abs(d - Math.PI) < 1e-6) return [from, to]
  const out: LonLat[] = []
  for (let i = 0; i <= steps; i++) {
    const f = i / steps
    const a = Math.sin((1 - f) * d) / Math.sin(d)
    const b = Math.sin(f * d) / Math.sin(d)
    const x = a * Math.cos(lat1) * Math.cos(lon1) + b * Math.cos(lat2) * Math.cos(lon2)
    const y = a * Math.cos(lat1) * Math.sin(lon1) + b * Math.cos(lat2) * Math.sin(lon2)
    const z = a * Math.sin(lat1) + b * Math.sin(lat2)
    out.push([Math.atan2(y, x) / RAD, Math.atan2(z, Math.hypot(x, y)) / RAD])
  }
  return unwrap(out)
}
