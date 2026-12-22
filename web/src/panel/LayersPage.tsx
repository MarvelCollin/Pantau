import { layerGroups, layers } from '../layers/registry'
import { LayerRow } from '../ui/LayerRow'
import { ViewChips } from '../ui/ViewChips'
import { PanelHead } from './PanelHead'
import styles from './Panel.module.css'

export function LayersPage() {
  return (
    <>
      <PanelHead title="Layers" />
      <ViewChips />
      {layerGroups.map((group) => (
        <section key={group} className={styles.group} aria-label={group}>
          <h3>{group}</h3>
          <ul>
            {layers
              .filter((l) => l.group === group)
              .map((l) => (
                <LayerRow key={l.id} info={l} />
              ))}
          </ul>
        </section>
      ))}
    </>
  )
}
