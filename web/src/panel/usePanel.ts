import { useEffect, useRef, type RefObject } from 'react'
import { selectionKey, useStore } from '../state/store'

export function useContentKey(): string {
  return useStore((s) => (s.selection ? selectionKey(s.selection) : s.picks.length > 0 ? `picks:${s.picks.map((p) => p.id).join()}` : s.route))
}

function rowName(el: HTMLElement): string {
  return el.dataset.row ?? el.textContent ?? ''
}

function sameRow(root: HTMLElement | null, name: string): HTMLElement | undefined {
  return name && root ? [...root.querySelectorAll<HTMLElement>('button')].find((b) => rowName(b) === name) : undefined
}

export function usePanelFocus(root: RefObject<HTMLElement | null>, key: string) {
  const opener = useRef<HTMLElement | null>(null)
  const openerName = useRef('')
  const previous = useRef(key)

  useEffect(() => {
    if (previous.current === key) return
    const wasHome = previous.current === 'home'
    previous.current = key
    if (key === 'home') {
      const back = opener.current?.isConnected ? opener.current : sameRow(root.current, openerName.current) ?? document.querySelector<HTMLElement>('.maplibregl-canvas')
      back?.focus({ preventScroll: true })
      opener.current = null
      return
    }
    if (wasHome) {
      const active = document.activeElement
      opener.current = active instanceof HTMLElement && active !== document.body ? active : null
      openerName.current = opener.current ? rowName(opener.current) : ''
    }
    root.current?.querySelector<HTMLElement>('#detail-title, #panel-title')?.focus({ preventScroll: true })
  }, [key, root])
}

export function useEscape() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      const { selection, picks, route, select, open } = useStore.getState()
      if (selection || picks.length > 0) select(null)
      else if (route !== 'home') open('home')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

export function setOpenArea(sides: { left: number; bottom: number; top: number }) {
  const { style } = document.documentElement
  style.setProperty('--open-left', `${sides.left}px`)
  style.setProperty('--open-bottom', `${sides.bottom}px`)
  style.setProperty('--open-top', `${sides.top}px`)
}
