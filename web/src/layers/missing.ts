import type { LayerId } from './registry'

const LISTED = 3
const AIR_VALUES = 'Open-Meteo Air Quality'

const sentences: Partial<Record<LayerId, Record<string, string>>> = {
  smoke: { [AIR_VALUES]: 'Smoke in the air is not available now', SiPongi: 'The fires are from an older answer' },
  karhutla: { MAGMA: 'The volcano list is not loaded, so heat on a volcano can look like a fire' },
}

function listing(names: string[]): string {
  const shown = names.length > LISTED + 1 ? [...names.slice(0, LISTED), `${names.length - LISTED} more`] : names
  return shown.length < 2 ? shown.join('') : `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`
}

export function smokeAirMissing(missing: string[] | undefined): boolean {
  return !!missing?.includes(AIR_VALUES)
}

export function missingText(layer: LayerId, missing: string[] | undefined): string | undefined {
  if (!missing?.length) return undefined
  const known = sentences[layer] ?? {}
  const rest = missing.filter((name) => !known[name])
  return [...missing.flatMap((name) => known[name] ?? []), ...(rest.length > 0 ? [`Part is missing: ${listing(rest)}`] : [])].join('. ')
}
