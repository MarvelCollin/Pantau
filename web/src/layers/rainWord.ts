export interface RainHour {
  t: string
  rain: number
}

const LIKELY = 50

export function isRaining(current: { precipitation: number; weather_code: number }): boolean {
  return current.precipitation > 0 || current.weather_code >= 51
}

export function rainWord(hours: RainHour[], raining: boolean): string {
  const clock = (h: RainHour) => h.t.slice(11, 16)
  const later = hours.slice(1)
  if (raining) {
    const dry = later.findIndex((h) => h.rain < LIKELY)
    if (dry > 0) return `It is raining now, and more is likely until about ${clock(later[dry])}.`
    if (dry < 0 && later.length > 0) return 'It is raining now, and more is likely for the next 12 hours.'
    const again = later.find((h) => h.rain >= LIKELY)
    if (again) return `It is raining now, and more is likely from about ${clock(again)}.`
    return 'It is raining now, but more is not likely in the next 12 hours.'
  }
  const wet = hours.find((h) => h.rain >= LIKELY)
  if (wet && wet === hours[0]) return 'Rain is likely within the hour.'
  if (wet) return `Rain is likely from about ${clock(wet)}.`
  return hours.some((h) => h.rain >= 25) ? 'A small chance of rain in the next 12 hours.' : 'Rain is unlikely in the next 12 hours.'
}
