import { useSyncExternalStore } from 'react'

const lists = new Map<string, MediaQueryList>()

function list(query: string): MediaQueryList {
  let found = lists.get(query)
  if (!found) {
    found = matchMedia(query)
    lists.set(query, found)
  }
  return found
}

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      list(query).addEventListener('change', notify)
      return () => list(query).removeEventListener('change', notify)
    },
    () => list(query).matches,
  )
}

export const SIDE_PANEL = '(min-width: 900px), (min-width: 600px) and (max-height: 520px)'
export const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'
