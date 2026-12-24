import { create } from 'zustand'
import { useEffect, type RefObject } from 'react'
import { setTitle } from '../lib/pageTitle'
import { useStore } from '../state/store'
import { URGENT, type Story } from './stories'
import { useNews } from './useNews'

const READ_MS = 1500
const READ_SHARE = 0.9

const useSeen = create<{ keys: string[] }>(() => ({ keys: [] }))
const useOutOfSight = create<{ keys: string[] }>(() => ({ keys: [] }))

function setOutOfSight(key: string, out: boolean) {
  const { keys } = useOutOfSight.getState()
  if (keys.includes(key) !== out) useOutOfSight.setState({ keys: out ? [...keys, key] : keys.filter((k) => k !== key) })
}

export function markSeen(keys: string[]) {
  const known = useSeen.getState().keys
  const fresh = keys.filter((key) => !known.includes(key))
  if (fresh.length > 0) useSeen.setState({ keys: [...known, ...fresh] })
}

function afterReading(done: () => void): () => void {
  let timer = 0
  const look = () => {
    clearTimeout(timer)
    if (document.visibilityState === 'visible') timer = window.setTimeout(done, READ_MS)
  }
  look()
  document.addEventListener('visibilitychange', look)
  return () => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', look)
  }
}

export function useRead(card: RefObject<HTMLElement | null>, key: string) {
  const covered = useStore((s) => s.searching)
  useEffect(() => {
    if (!card.current || covered) return
    let stop: (() => void) | undefined
    const watcher = new IntersectionObserver(
      (entries) => {
        stop?.()
        const inSight = entries[entries.length - 1].intersectionRatio >= READ_SHARE
        setOutOfSight(key, !inSight)
        stop = inSight ? afterReading(() => markSeen([key])) : undefined
      },
      { threshold: READ_SHARE },
    )
    watcher.observe(card.current)
    return () => {
      watcher.disconnect()
      stop?.()
      setOutOfSight(key, false)
    }
  }, [card, covered, key])
}

export function useWarningWords(): string {
  return useNews()
    .stories.filter((s) => s.weight >= URGENT)
    .map((s) => s.spoken ?? s.title)
    .join('. ')
}

export function useAlerts(): Story[] {
  const seen = useSeen((s) => s.keys)
  const outOfSight = useOutOfSight((s) => s.keys)
  const { stories } = useNews()
  const selected = useStore((s) => (s.selection?.kind === 'item' ? s.selection.id : null))
  const listed = useStore((s) => !s.selection && s.picks.length === 0 && !s.searching && (s.route === 'home' || s.route === 'airport'))
  const urgent = stories.filter((s) => s.weight >= URGENT && !seen.includes(s.key))
  const visible = urgent.filter((s) => (!listed || outOfSight.includes(s.key)) && s.id !== selected)
  const read = urgent.find((s) => s.id === selected)?.key
  const headline = urgent[0]?.title

  useEffect(() => {
    if (read) return afterReading(() => markSeen([read]))
  }, [read])

  useEffect(() => {
    if (headline) return setTitle('alert', `${headline}, Pantau`)
  }, [headline])

  return visible
}
