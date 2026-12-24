import { useEffect, useRef } from 'react'
import { ArrowLeft, X } from '@phosphor-icons/react'
import { useStore } from '../state/store'
import { Logo } from '../ui/Logo'
import { UnreadNews } from './Stories'
import { SearchInput, SearchResults, useSearch, warmSearch } from './Search'
import styles from './PhoneSearch.module.css'

export function PhoneSearch() {
  const searching = useStore((s) => s.searching)
  const setSearching = useStore((s) => s.setSearching)
  const pill = useRef<HTMLButtonElement>(null)
  const land = () => pill.current?.focus({ preventScroll: true })
  const close = () => {
    setSearching(false, true)
    requestAnimationFrame(land)
  }
  const search = useSearch(close, land)
  const { input } = search

  useEffect(() => {
    if (searching) input.current?.focus()
  }, [searching, input])

  return (
    <>
      <button
        ref={pill}
        type="button"
        className={styles.pill}
        data-hidden={searching}
        onPointerDown={warmSearch}
        onClick={() => {
          setSearching(true, true)
          input.current?.focus()
        }}
        aria-label="Search place, flight, volcano or road camera"
      >
        <Logo size={26} />
        <span>Search place, flight, volcano</span>
      </button>
      <div className={styles.page} data-open={searching} inert={!searching} role="search">
        <div className={styles.bar}>
          <button type="button" onClick={close} aria-label="Close search">
            <ArrowLeft size={22} weight="bold" aria-hidden="true" />
          </button>
          <SearchInput search={search} placeholder="Place, flight, volcano" />
          {search.text && (
            <button
              type="button"
              onClick={() => {
                search.setText('')
                input.current?.focus()
              }}
              aria-label="Clear the text"
            >
              <X size={20} weight="bold" aria-hidden="true" />
            </button>
          )}
        </div>
        <div className={`scroll ${styles.results}`}>
          {searching && (
            <>
              <UnreadNews />
              <SearchResults search={search} />
            </>
          )}
        </div>
      </div>
    </>
  )
}
