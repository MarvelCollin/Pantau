import { useRef } from 'react'
import { Warning } from '@phosphor-icons/react'
import { lookOf } from '../layers/looks'
import { useAlerts, useRead } from '../now/alerts'
import { headlineOf, URGENT, type Story } from '../now/stories'
import { useNews } from '../now/useNews'
import { useStore } from '../state/store'
import { ListRow } from '../ui/ListRow'
import { Mark } from '../ui/Mark'
import styles from './Home.module.css'

function StoryMark({ story }: { story: Story }) {
  if (story.figure)
    return (
      <span className={`num ${styles.figure}`} data-long={story.figure.length > 3} style={{ color: story.tone }}>
        <span className="sr-only">{story.layer === 'air' ? 'ISPU ' : 'Magnitude '}</span>
        {story.figure}
      </span>
    )
  return <Mark {...lookOf(story.layer)} color={story.tone ?? `var(--c-${story.layer})`} size={30} />
}

function openStory({ layer, id }: Story) {
  useStore.getState().select({ kind: 'item', layer, id }, -1)
}

function UrgentRow({ story }: { story: Story }) {
  const card = useRef<HTMLDivElement>(null)
  useRead(card, story.key)
  return (
    <div ref={card} className={styles.urgent}>
      <ListRow mark={story.figure ? <StoryMark story={{ ...story, tone: 'currentColor' }} /> : <Warning size={26} weight="fill" aria-hidden="true" />} title={story.title} sub={story.sub} onClick={() => openStory(story)} />
    </div>
  )
}

export function StoryRow({ story }: { story: Story }) {
  if (story.weight >= URGENT) return <UrgentRow story={story} />
  return <ListRow mark={<StoryMark story={story} />} title={story.title} sub={story.sub} onClick={() => openStory(story)} />
}

export function TopStory({ story }: { story: Story }) {
  if (story.weight >= URGENT) return <UrgentRow story={story} />
  return <ListRow big {...headlineOf(story)} onClick={() => openStory(story)} />
}

export function UrgentNews() {
  const urgent = useNews().stories.filter((s) => s.weight >= URGENT)
  return urgent.map((s) => <StoryRow key={s.key} story={s} />)
}

export function UnreadNews() {
  const [first] = useAlerts()
  return first && <StoryRow story={first} />
}
