import { Warning } from '@phosphor-icons/react'
import { URGENT, type Story } from '../now/stories'
import { useNews } from '../now/useNews'
import { useStore } from '../state/store'
import { ListRow } from '../ui/ListRow'
import { LayerMark, Mark } from '../ui/Mark'
import styles from './Home.module.css'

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

export function StoryRow({ story }: { story: Story }) {
  const select = useStore((s) => s.select)
  if (story.weight >= URGENT)
    return (
      <div className={styles.urgent}>
        <ListRow mark={story.figure ? <StoryMark story={{ ...story, tone: 'currentColor' }} /> : <Warning size={26} weight="fill" aria-hidden="true" />} title={story.title} sub={story.sub} onClick={() => select({ kind: 'item', layer: story.layer, id: story.id }, -1)} />
      </div>
    )
  return <ListRow mark={<StoryMark story={story} />} title={story.title} sub={story.sub} onClick={() => select({ kind: 'item', layer: story.layer, id: story.id }, -1)} />
}

export function UrgentNews() {
  const urgent = useNews().stories.filter((s) => s.weight >= URGENT)
  return urgent.map((s) => <StoryRow key={s.key} story={s} />)
}
