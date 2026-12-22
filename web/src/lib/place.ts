const POINTS: Record<string, string> = {
  N: 'north',
  NNE: 'north-north-east',
  NE: 'north-east',
  ENE: 'east-north-east',
  E: 'east',
  ESE: 'east-south-east',
  SE: 'south-east',
  SSE: 'south-south-east',
  S: 'south',
  SSW: 'south-south-west',
  SW: 'south-west',
  WSW: 'west-south-west',
  W: 'west',
  WNW: 'west-north-west',
  NW: 'north-west',
  NNW: 'north-north-west',
}

export function plainPlace(name: string | undefined): string {
  if (!name) return ''
  return name
    .replace(/\b(provinsi|propinsi|kotamadya|kota madya)\s+/gi, '')
    .replace(/\bdaerah tingkat i{1,2}\s+/gi, '')
    .replace(/\bKab\.\s+/g, '')
    .replace(/(\d km) ([NSEW]{1,3}) of/, (whole, km: string, point: string) => (POINTS[point] ? `${km} ${POINTS[point]} of` : whole))
    .trim()
}

let regions: Intl.DisplayNames | undefined

export function countryName(country: string): string {
  if (!/^[A-Z]{2}$/.test(country)) return country
  try {
    regions ??= new Intl.DisplayNames('en', { type: 'region' })
    return regions.of(country) ?? country
  } catch {
    return country
  }
}

export function isIndonesia(country: string): boolean {
  return country === 'ID' || country === 'Indonesia'
}

const STRENGTH: [level: number, words: string][] = [
  [8, 'Very strong, buildings damaged'],
  [7, 'Strong, walls can crack'],
  [6, 'Everyone felt it, light damage'],
  [5, 'Nearly everyone felt it, people woke up'],
  [4, 'Felt by many indoors, windows rattled'],
  [3, 'Felt indoors, like a passing truck'],
  [2, 'Felt by a few people'],
  [1, 'Barely felt'],
]

const ROMAN: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 8, X: 8, XI: 8, XII: 8 }

export interface FeltGroup {
  words: string
  scale: string
  places: string[]
}

export function feltGroups(text: string | undefined): FeltGroup[] {
  if (!text) return []
  const groups = new Map<number, { scale: string; places: string[] }>()
  for (const part of text.split(/[,;]\s*/)) {
    const match = /^([IVX]+)(?:\s*-\s*([IVX]+))?(?:\s*MMI)?\s+(.+)$/.exec(part.trim())
    const level = match && ROMAN[match[2] ?? match[1]]
    if (!match || !level) return []
    const group = groups.get(level) ?? { scale: match[2] ?? match[1], places: [] }
    group.places.push(plainPlace(match[3]))
    groups.set(level, group)
  }
  return [...groups.entries()].sort(([a], [b]) => b - a).map(([level, g]) => ({ ...g, words: STRENGTH.find(([at]) => at === level)![1] }))
}

export function distancesIn(advice: string | undefined): number[] {
  if (!advice) return []
  const found = [...advice.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:km|kilometer)\b/gi)].map((m) => Number(m[1].replace(',', '.')))
  return [...new Set(found)].filter((km) => km > 0 && km < 100).sort((a, b) => a - b)
}
