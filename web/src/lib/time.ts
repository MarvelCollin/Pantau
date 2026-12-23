export type Zone = 'WIB' | 'WITA' | 'WIT'

const zoneNames: Record<Zone, string> = { WIB: 'Asia/Jakarta', WITA: 'Asia/Makassar', WIT: 'Asia/Jayapura' }

export function zoneAt(lon: number, lat: number): Zone {
  if (lat < -7.9) {
    if (lon < 114.42) return 'WIB'
    return lon < 125.15 ? 'WITA' : 'WIT'
  }
  if (lat > 2.7) return lon < 114.3 ? 'WIB' : 'WITA'
  if (lat > 1.9 && lon < 126.9) return lon < 114.3 ? 'WIB' : 'WITA'
  if (lon >= 125.35) return 'WIT'
  if (lon >= 124.2 && lat < 0) return 'WIT'
  if (lat < -4.2) return lon < 115.9 ? 'WIB' : 'WITA'
  if (lat < -2.3) return lon < 114.45 ? 'WIB' : 'WITA'
  if (lat < -1.6) return lon < 115.25 ? 'WIB' : 'WITA'
  if (lat < 0) return lon < 115.4 ? 'WIB' : 'WITA'
  return lon < 114.3 ? 'WIB' : 'WITA'
}

function readHomeZone(): Zone {
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone
  if (/Makassar|Ujung_Pandang/.test(local)) return 'WITA'
  return local === 'Asia/Jayapura' ? 'WIT' : 'WIB'
}

export const homeZone: Zone = readHomeZone()

const cache = new Map<string, Intl.DateTimeFormat>()

function formatter(zone: Zone, withDay: boolean): Intl.DateTimeFormat {
  const key = `${zone}${withDay}`
  let made = cache.get(key)
  if (!made) {
    made = new Intl.DateTimeFormat('en-GB', {
      timeZone: zoneNames[zone],
      hour: '2-digit',
      minute: '2-digit',
      ...(withDay ? { day: 'numeric', month: 'short' } : {}),
    })
    cache.set(key, made)
  }
  return made
}

export function clockAt(time: number, zone: Zone = 'WIB'): string {
  return `${formatter(zone, false).format(time)} ${zone}`
}

export function bareClock(time: number, zone: Zone = 'WIB'): string {
  return formatter(zone, false).format(time)
}

export function dateAt(time: number, zone: Zone = 'WIB'): string {
  return `${formatter(zone, true).format(time)} ${zone}`
}

export function zoneName(zone: Zone): string {
  return zoneNames[zone]
}
