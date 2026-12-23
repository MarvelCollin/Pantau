import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { selectionKey, useStore } from '../state/store'
import { forgetPlace, recallPlace, rememberPlace } from './memory'

const LIST_PAGES = /^(home|airport)/
const ROW_WAIT_FRAMES = 20

export function useContentKey(): string {
  return useStore((s) => (s.selection ? selectionKey(s.selection) : s.picks.length > 0 ? `picks:${s.picks.map((p) => p.id).join()}` : s.route === 'airport' ? `airport:${s.airportFilter?.code}` : s.route))
}

function rowName(el: HTMLElement): string {
  return el.dataset.row ?? el.textContent ?? ''
}

function sameRow(root: HTMLElement | null, name: string): HTMLElement | undefined {
  return name && root ? [...root.querySelectorAll<HTMLElement>('button')].find((b) => rowName(b) === name) : undefined
}

export function usePanelFocus(root: RefObject<HTMLElement | null>, key: string) {
  const shown = useRef(key)

  useEffect(() => {
    const panel = root.current
    if (!panel) return
    const onClick = (event: MouseEvent) => {
      const row = (event.target as HTMLElement).closest?.<HTMLElement>('button')
      const body = panel.querySelector('#panel')
      const page = shown.current
      if (!row || !body?.contains(row) || !LIST_PAGES.test(page)) return
      rememberPlace(page, { scroll: body.scrollTop, row: rowName(row) })
      setTimeout(() => {
        if (shown.current === page) forgetPlace(page)
      })
    }
    panel.addEventListener('click', onClick, true)
    return () => panel.removeEventListener('click', onClick, true)
  }, [root])

  useLayoutEffect(() => {
    if (shown.current === key) return
    shown.current = key
    const place = recallPlace(key)
    const title = root.current?.querySelector<HTMLElement>('#detail-title, #panel-title')
    if (!place) {
      root.current?.querySelector('#panel')?.scrollTo({ top: 0 })
      ;(title ?? document.querySelector<HTMLElement>('.maplibregl-canvas'))?.focus({ preventScroll: true })
      return
    }
    let frames = 0
    let timer = 0
    const settle = () => {
      const row = sameRow(root.current, place.row)
      if (!row && ++frames < ROW_WAIT_FRAMES) {
        timer = requestAnimationFrame(settle)
        return
      }
      forgetPlace(key)
      root.current?.querySelector('#panel')?.scrollTo({ top: place.scroll })
      ;(row ?? title ?? document.querySelector<HTMLElement>('.maplibregl-canvas'))?.focus({ preventScroll: true })
    }
    settle()
    return () => cancelAnimationFrame(timer)
  }, [key, root])
}

export function useEscape() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      const { selection, picks, route, searching, select, open, setSearching } = useStore.getState()
      if (searching) setSearching(false, document.documentElement.dataset.shell === 'sheet')
      else if (selection || picks.length > 0) select(null)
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
