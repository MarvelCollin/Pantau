export function oceanAt(lon: number, lat: number): string {
  if (lat < -60) return 'the Southern Ocean'
  if (lat > 66) return 'the Arctic Ocean'
  const half = lat >= 0 ? 'North' : 'South'
  if (lon >= 146 || lon < -100 || (lon < -78 && lat < 8) || (lon >= 122 && lat > 0) || (lon < -83 && lat < 15)) return `the ${half} Pacific`
  if (lon >= 20 && lat < 25) return 'the Indian Ocean'
  return `the ${half} Atlantic`
}
