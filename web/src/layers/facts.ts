export function isTsunamiRisk(quake: { tsunami?: string }): boolean {
  if (!quake.tsunami) return false
  return /tsunami possible/i.test(quake.tsunami) || (/berpotensi tsunami/i.test(quake.tsunami) && !/tidak/i.test(quake.tsunami))
}

export function hotspotKey(h: readonly [number, number, unknown, unknown, number, ...unknown[]]): string {
  return `${h[0]},${h[1]},${h[4]}`
}
