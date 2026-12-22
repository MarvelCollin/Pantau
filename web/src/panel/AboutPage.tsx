import { references, type Reference } from '../layers/references'
import { layers } from '../layers/registry'
import { useStore } from '../state/store'
import type { ThemeChoice } from '../theme'
import { ExternalLink } from '../ui/Detail'
import { LayerMark } from '../ui/Mark'
import { PanelHead } from './PanelHead'
import styles from './Panel.module.css'

const choices: { id: ThemeChoice; label: string }[] = [
  { id: 'system', label: 'Automatic' },
  { id: 'light', label: 'Day' },
  { id: 'dark', label: 'Night' },
]

function Refs({ refs }: { refs: Reference[] }) {
  return (
    <ul className={styles.refs}>
      {refs.map((r) => (
        <li key={r.name}>
          <a href={r.url} target="_blank" rel="noreferrer noopener">
            {r.name}
            <span className="sr-only">, opens in a new tab</span>
          </a>
          <span>{r.what}</span>
        </li>
      ))}
    </ul>
  )
}

export function AboutPage() {
  const choice = useStore((s) => s.themeChoice)
  const setTheme = useStore((s) => s.setTheme)

  return (
    <>
      <PanelHead title="About Pantau" />
      <p>Pantau is a live map of Indonesia, made only from free public data. It is not an official warning service. Data can be late, incomplete or wrong.</p>
      <p>
        In an emergency follow <a href="https://www.bmkg.go.id">BMKG</a>, <a href="https://www.bnpb.go.id">BNPB</a> and your local authorities, or call 112.
      </p>
      <fieldset className={styles.theme}>
        <legend>Colours</legend>
        <div>
          {choices.map((c) => (
            <label key={c.id}>
              <input type="radio" name="theme" value={c.id} checked={choice === c.id} onChange={() => setTheme(c.id)} />
              <span>{c.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <section className={styles.group} aria-label="Where the data comes from">
        <h3>Where the data comes from</h3>
        <dl className={styles.sources}>
          {layers.map((l) => (
            <div key={l.id}>
              <dt>
                <LayerMark id={l.id} size={20} />
                {l.label}
              </dt>
              <dd>
                <Refs refs={references[l.id]} />
              </dd>
            </div>
          ))}
          <div>
            <dt>Weather anywhere</dt>
            <dd>
              <Refs refs={references.point} />
            </dd>
          </div>
          <div>
            <dt>The map itself</dt>
            <dd>
              <Refs refs={references.basemap} />
            </dd>
          </div>
        </dl>
      </section>
      <ExternalLink href="https://github.com/MarvelCollin/Pantau">Source code on GitHub</ExternalLink>
    </>
  )
}
