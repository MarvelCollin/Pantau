import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { MagnifyingGlass, X } from '@phosphor-icons/react'
import { camera } from '../map/camera'
import { useStore } from '../state/store'
import { useTimeline } from '../time/timeline'
import { Logo } from '../ui/Logo'
import { SearchInput, SearchResults, useSearch } from './Search'
import { setOpenArea } from './usePanel'
import styles from './SidePanel.module.css'

export function SidePanel({ contentKey, children }: { contentKey: string; children: ReactNode }) {
  const searching = useStore((s) => s.searching)
  const setSearching = useStore((s) => s.setSearching)
  const player = useTimeline((s) => s.height)
  const root = useRef<HTMLDivElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const close = () => setSearching(false)
  const search = useSearch(close)

  useLayoutEffect(() => {
    const report = () => {
      const box = root.current?.getBoundingClientRect()
      if (!box) return
      setOpenArea({ left: box.right, bottom: 0, top: 0 })
      camera.setInsets({ left: box.right, right: 0, bottom: player ? player + 24 : 0, top: 0 })
    }
    report()
    window.addEventListener('resize', report)
    return () => window.removeEventListener('resize', report)
  }, [player])

  useEffect(() => {
    body.current?.scrollTo({ top: 0 })
  }, [contentKey, searching])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || (e.target as HTMLElement).matches('input, textarea')) return
      e.preventDefault()
      setSearching(true)
      search.input.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [search.input, setSearching])

  return (
    <div
      ref={root}
      className={styles.panel}
      onBlur={(e) => {
        if (searching && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) close()
      }}
    >
      <div className={styles.top}>
        <a className={styles.brand} href={import.meta.env.BASE_URL} aria-label="Pantau, start again">
          <Logo size={30} />
          <span>Pantau</span>
        </a>
        <div className={styles.field} role="search">
          <MagnifyingGlass size={18} weight="bold" aria-hidden="true" />
          <SearchInput search={search} placeholder="Search places, flights" onUse={() => setSearching(true)} />
          {searching ? (
            <button type="button" onClick={close} aria-label="Close search">
              <X size={18} weight="bold" aria-hidden="true" />
            </button>
          ) : (
            <kbd aria-hidden="true">/</kbd>
          )}
        </div>
      </div>
      <div ref={body} id="panel" tabIndex={-1} className={`scroll ${styles.body}`}>
        {searching ? <SearchResults search={search} /> : children}
      </div>
    </div>
  )
}
