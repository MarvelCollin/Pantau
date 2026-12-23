import { CaretRight, Info, Stack } from '@phosphor-icons/react'
import { useRef } from 'react'
import { refreshLayer } from '../layers/refresh'
import { layerInfo, layers } from '../layers/registry'
import { matchingView } from '../layers/views'
import { formatAgo, plural } from '../lib/format'
import { lowerSeaLand, plainPlace } from '../lib/place'
import { useNow } from '../lib/useNow'
import { useOnline } from '../lib/useOnline'
import { leadFor, viewTitles } from '../now/leads'
import { storiesFor, type Story } from '../now/stories'
import { useNews, type News } from '../now/useNews'
import { useStore } from '../state/store'
import { LayerRow } from '../ui/LayerRow'
import { ListRow } from '../ui/ListRow'
import { ViewChips } from '../ui/ViewChips'
import { InView } from './InView'
import { useOpen } from './memory'
import { StoryRow, TopStory } from './Stories'
import styles from './Home.module.css'

const SHOWN = 4

function listing(names: string[]): string {
  if (names.length < 2) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

function Failed({ failed }: { failed: News['failed'] }) {
  const enabled = useStore((s) => s.enabled)
  const covered = failed.every((f) => enabled.includes(f.layer))
  return (
    <div className={styles.failed} role="status">
      <p>Cannot reach {listing(failed.map((f) => f.name))}. That does not mean nothing happened.</p>
      {!covered && (
        <button type="button" onClick={() => failed.forEach((f) => refreshLayer(f.layer))}>
          Try again
        </button>
      )}
    </div>
  )
}

function FirstStory({ news, failed, first }: { news: News; failed: News['failed']; first: Story | undefined }) {
  if (first) return <TopStory story={first} />
  if (news.waiting)
    return (
      <div className={styles.waiting} role="status" aria-label="Loading the news">
        <span className="skeleton" />
        <span className="skeleton" />
      </div>
    )
  if (failed.length > 0) return <Failed failed={failed} />
  const { latest } = news
  if (!latest) return <p className={styles.calm}>No warnings right now.</p>
  return (
    <TopStory story={{ key: 'calm', layer: 'quakes', id: latest.id, weight: 0, title: 'No warnings right now', sub: `Last quake M ${latest.mag.toFixed(1)}, ${formatAgo(latest.time)}, ${lowerSeaLand(plainPlace(latest.place))}` }} />
  )
}

export function Home() {
  const news = useNews()
  const enabled = useStore((s) => s.enabled)
  const open = useStore((s) => s.open)
  const status = useStore((s) => s.status)
  const view = matchingView(enabled)
  const online = useOnline()
  const now = useNow(10_000)
  const list = useRef<HTMLUListElement>(null)
  const [all, setAll] = useOpen(`stories:${view}`)
  const [, setListed] = useOpen('view')
  const ordered = view && view !== 'overview' ? storiesFor(news.stories, enabled) : news.stories
  const lead = view && (view === 'fire' || ordered.length === 0) ? leadFor(view, status, online, now) : undefined
  const failed = view === 'overview' ? news.failed : news.failed.filter((f) => enabled.includes(f.layer))
  const other = news.stories.filter((s) => !ordered.includes(s))
  const own = lead ? ordered : ordered.slice(1)
  const rest = [...own, ...other]
  const short = Math.min(SHOWN - 1, own.length)
  const shown = all ? rest : rest.slice(0, short)
  const plain = !lead && view !== null && view !== 'overview' && view !== 'earth' && ordered.length === 0 && !news.waiting

  const listInView = () => {
    setListed(true)
    useStore.getState().setDetent('full')
  }

  const toggleAll = () => {
    setAll(!all)
    if (!all) requestAnimationFrame(() => list.current?.children[short]?.querySelector('button')?.focus({ preventScroll: true }))
  }

  return (
    <div className={styles.home}>
      <div data-peek className={styles.top}>
        <ViewChips />
        <section aria-labelledby="now-title">
          <h2 id="now-title" className={styles.heading} data-first>
            {viewTitles[view ?? 'overview']}
          </h2>
          {lead ? (
            <ListRow big title={lead.title} sub={lead.sub} onClick={lead.lists ? listInView : undefined} end={lead.lists && <CaretRight size={16} weight="bold" aria-hidden="true" />} />
          ) : plain ? (
            <div className={styles.waiting} role="status" aria-label="Loading">
              <span className="skeleton" />
              <span className="skeleton" />
            </div>
          ) : (
            <FirstStory news={news} failed={failed} first={ordered[0]} />
          )}
        </section>
      </div>
      {lead?.lists && <InView />}
      {shown.length > 0 && (
        <ul ref={list} className={styles.stories} aria-label="More news">
          {shown.map((s) => (
            <li key={s.key}>
              <StoryRow story={s} />
            </li>
          ))}
        </ul>
      )}
      {rest.length > short && (
        <button type="button" className={styles.more} aria-expanded={all} onClick={toggleAll}>
          {all ? 'Show less' : other.length === rest.length ? `Show ${plural(rest.length, 'story', 'stories')} from elsewhere` : `Show ${rest.length - short} more`}
        </button>
      )}
      {failed.length > 0 && (ordered.length > 0 || lead) && <Failed failed={failed} />}
      <section aria-labelledby="map-title" className={styles.block}>
        <h2 id="map-title" className={styles.heading}>
          On the map
        </h2>
        {enabled.length === 0 && <p className={styles.calm}>Nothing yet. Pick a view above, or turn on a layer.</p>}
        <ul>
          {layers
            .filter((l) => enabled.includes(l.id))
            .map((l) => (
              <LayerRow key={l.id} info={layerInfo(l.id)} quiet={failed.some((f) => f.layer === l.id)} />
            ))}
        </ul>
        <button type="button" className={styles.link} onClick={() => open('layers')}>
          <Stack size={20} weight="bold" aria-hidden="true" />
          All {layers.length} layers
          <CaretRight size={16} weight="bold" aria-hidden="true" />
        </button>
      </section>
      {!lead?.lists && <InView />}
      <div className={styles.block}>
        <p className={styles.calm}>Pick any empty spot on the map to see the weather there.</p>
        <button type="button" className={styles.link} onClick={() => open('about')}>
          <Info size={20} weight="bold" aria-hidden="true" />
          Theme, sources and about
          <CaretRight size={16} weight="bold" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
