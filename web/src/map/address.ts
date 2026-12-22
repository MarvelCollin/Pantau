export interface Address {
  center: [number, number]
  zoom: number
  bearing: number
  pitch: number
}

export function readAddress(hash: string): Address | null {
  const match = /view=([\d.]+)\/(-?[\d.]+)\/(-?[\d.]+)(?:\/(-?[\d.]+))?(?:\/([\d.]+))?/.exec(hash)
  if (!match) return null
  const [zoom, lat, lon, bearing, pitch] = match.slice(1).map((part) => Number(part ?? 0))
  if (![zoom, lat, lon, bearing, pitch].every(Number.isFinite) || Math.abs(lat) > 85) return null
  return { center: [lon, lat], zoom, bearing, pitch: Math.min(80, pitch) }
}

export function writeAddress({ center: [lon, lat], zoom, bearing, pitch }: Address): string {
  const digits = Math.max(2, Math.min(5, Math.ceil(zoom / 3)))
  const turned = Math.abs(bearing) >= 1 || pitch >= 1
  return `#view=${zoom.toFixed(2)}/${lat.toFixed(digits)}/${lon.toFixed(digits)}${turned ? `/${Math.round(bearing)}/${Math.round(pitch)}` : ''}`
}
