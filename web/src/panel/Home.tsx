import { CaretRight, Info, Stack, Warning } from '@phosphor-icons/react'
import { useState } from 'react'
import { refreshLayer } from '../layers/refresh'
import { layerInfo, layers } from '../layers/registry'
import { matchingView } from '../layers/views'
import { formatAgo, plural } from '../lib/format'
import { INDONESIA, camera } from '../map/camera'
import { leadFor, viewTitles } from '../now/leads'
import { storiesFor, URGENT, type Story } from '../now/stories'
import { useNews, type News } from '../now/useNews'
import { useStore } from '../state/store'
import { LayerRow } from '../ui/LayerRow'
import { ListRow } from '../ui/ListRow'
import { LayerMark, Mark } from '../ui/Mark'
import { ViewChips } from '../ui/ViewChips'
import { AirportFlights } from './AirportFlights'
import { InView } from './InView'
import styles from './Home.module.css'

const SHOWN = 4

function StoryMark({ story }: { story: Story }) {
  if (story.figure)
    return (
      <span className={`num ${styles.figure}`} data-long={story.figure.length > 3} style={{ color: story.tone }}>
        {story.figure}
      </span>
    )
  if (story.layer === 'volcanoes') return <Mark shape="volcano" color={story.tone ?? 'var(--c-volcanoes)'} size={30} />
  return <LayerMark id={story.layer} size={30} color={story.tone} />
}

function StoryRow({ story }: { story: Story }) {
  const select = useStore((s) => s.select)
  if (story.weight >= URGENT)
    return (
      <div className={styles.urgent}>
        <ListRow mark={story.figure ? <StoryMark story={{ ...story, tone: 'currentColor' }} /> : <Warning size={26} weight="fill" aria-hidden="true" />} title={story.title} sub={story.sub} onClick={() => select({ kind: 'item', layer: story.layer, id: story.id }, -1)} />
      </div>
    )
  return <ListRow mark={<StoryMark story={story} />} title={story.title} sub={story.sub} onClick={() => select({ kind: 'item', layer: story.layer, id: story.id }, -1)} />
}

function listing(names: string[]): string {
  if (names.length < 2) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

function Failed({ news }: { news: News }) {
  return (
    <div className={styles.failed} role="status">
      <p>Cannot reach {listing(news.failed.map((f) => f.name))}. That does not mean nothing happened.</p>
      <button type="button" onClick={() => news.failed.forEach((f) => refreshLayer(f.layer))}>
        Try again
      </button>
    </div>
  )
}

function FirstStory({ news, first }: { news: News; first: Story | undefined }) {
  if (first) return <StoryRow story={first} />
  if (news.waiting)
    return (
      <div className={styles.waiting} role="status" aria-label="Loading the news">
        <span className="skeleton" />
        <span className="skeleton" />
      </div>
    )
  if (news.failed.length > 0) return <Failed news={news} />
  const { latest } = news
  if (!latest) return <p className={styles.calm}>No warnings right now.</p>
  return (
    <StoryRow
      story={{ key: 'calm', layer: 'quakes', id: latest.id, weight: 0, title: 'No warnings right now', sub: `Last quake ${formatAgo(latest.time)}, ${latest.place}`, figure: latest.mag.toFixed(1), tone: 'var(--muted)' }}
    />
  )
}

export function Home() {
  const news = useNews()
  const enabled = useStore((s) => s.enabled)
  const open = useStore((s) => s.open)
  const [all, setAll] = useState(false)
  const status = useStore((s) => s.status)
  const airport = useStore((s) => s.airportFilter !== null && s.enabled.includes('flights'))
  const view = matchingView(enabled)
  const ordered = view && view !== 'overview' ? storiesFor(news.stories, enabled) : news.stories
  const lead = view && ordered.length === 0 ? leadFor(view, status) : undefined
  const other = news.stories.filter((s) => !ordered.includes(s))
  const rest = [...ordered.slice(1), ...other]
  const shown = all ? rest : rest.slice(0, Math.min(SHOWN, ordered.length || 1) - 1)
  const plain = !lead && view !== null && view !== 'overview' && view !== 'earth' && ordered.length === 0 && !news.waiting

  return (
    <div className={styles.home}>
      <div data-peek className={styles.top}>
        <ViewChips />
        {airport && <AirportFlights />}
        <section aria-labelledby="now-title" hidden={airport}>
          <h2 id="now-title" className={styles.heading} data-first>
            {viewTitles[view ?? 'overview']}
          </h2>
          {lead ? (
            <ListRow mark={<LayerMark id={lead.layer} size={30} />} title={lead.title} sub={lead.sub} onClick={() => camera.fit(INDONESIA)} />
          ) : plain ? (
            <div className={styles.waiting} role="status" aria-label="Loading">
              <span className="skeleton" />
              <span className="skeleton" />
            </div>
          ) : (
            <FirstStory news={news} first={ordered[0]} />
          )}
        </section>
      </div>
      {!airport && shown.length > 0 && (
        <ul className={styles.stories} aria-label="More news">
          {shown.map((s) => (
            <li key={s.key}>
              <StoryRow story={s} />
            </li>
          ))}
        </ul>
      )}
      {!airport && !all && rest.length > shown.length && (
        <button type="button" className={styles.more} onClick={() => setAll(true)}>
          {other.length === rest.length ? `Show ${plural(rest.length, 'story', 'stories')} from elsewhere` : `Show ${rest.length - shown.length} more`}
        </button>
      )}
      {!airport && news.failed.length > 0 && (ordered.length > 0 || lead) && <Failed news={news} />}
      <section aria-labelledby="map-title" className={styles.block}>
        <h2 id="map-title" className={styles.heading}>
          On the map
        </h2>
        {enabled.length === 0 && <p className={styles.calm}>Nothing yet. Pick a view above, or turn on a layer.</p>}
        <ul>
          {layers
            .filter((l) => enabled.includes(l.id))
            .map((l) => (
              <LayerRow key={l.id} info={layerInfo(l.id)} quiet={news.failed.some((f) => f.layer === l.id)} />
            ))}
        </ul>
        <button type="button" className={styles.link} onClick={() => open('layers')}>
          <Stack size={20} weight="bold" aria-hidden="true" />
          All {layers.length} layers
          <CaretRight size={16} weight="bold" aria-hidden="true" />
        </button>
      </section>
      <InView />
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
