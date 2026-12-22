import { create } from 'zustand'
import { useEffect } from 'react'
import { setTitle } from '../lib/pageTitle'
import { useStore } from '../state/store'
import { URGENT, type Story } from './stories'
import { useNews } from './useNews'

const READ_MS = 1500

const useSeen = create<{ keys: string[] }>(() => ({ keys: [] }))

export function markSeen(keys: string[]) {
  const known = useSeen.getState().keys
  const fresh = keys.filter((key) => !known.includes(key))
  if (fresh.length > 0) useSeen.setState({ keys: [...known, ...fresh] })
}

export function useAlerts(): Story[] {
  const seen = useSeen((s) => s.keys)
  const { stories } = useNews()
  const selected = useStore((s) => (s.selection?.kind === 'item' ? s.selection.id : null))
  const listed = useStore((s) => !s.selection && s.picks.length === 0 && !s.searching && (s.route === 'home' || s.route === 'airport'))
  const urgent = stories.filter((s) => s.weight >= URGENT && !seen.includes(s.key))
  const visible = urgent.filter((s) => !listed && s.id !== selected)
  const read = urgent.filter((s) => listed || s.id === selected).map((s) => s.key).join('|')
  const headline = urgent[0]?.title

  useEffect(() => {
    if (!read) return
    let timer = 0
    const look = () => {
      clearTimeout(timer)
      if (document.visibilityState === 'visible') timer = window.setTimeout(() => markSeen(read.split('|')), READ_MS)
    }
    look()
    document.addEventListener('visibilitychange', look)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [read])

  useEffect(() => {
    if (headline) return setTitle('alert', `${headline}, Pantau`)
  }, [headline])

  return visible
}
