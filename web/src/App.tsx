import { lazy, Suspense, useLayoutEffect, useRef } from 'react'
import { DataLayers } from './layers/DataLayers'
import { SIDE_PANEL, useMedia } from './lib/useMedia'
import { Content } from './panel/Content'
import { PhoneSearch } from './panel/PhoneSearch'
import { Sheet } from './panel/Sheet'
import { SidePanel } from './panel/SidePanel'
import { useContentKey, useEscape, usePanelFocus } from './panel/usePanel'
import { MapUi } from './ui/MapUi'
import { Telemetry } from './ui/Telemetry'
import styles from './App.module.css'

const MapView = lazy(() => import('./map/MapView').then((m) => ({ default: m.MapView })))

export default function App() {
  const side = useMedia(SIDE_PANEL)
  const key = useContentKey()
  const panel = useRef<HTMLElement>(null)
  usePanelFocus(panel, key)
  useEscape()

  useLayoutEffect(() => {
    document.documentElement.dataset.shell = side ? 'side' : 'sheet'
  }, [side])

  return (
    <div className={styles.app}>
      <a className="skip-link" href="#panel">
        Skip the map
      </a>
      <h1 className="sr-only">Pantau, live map of Indonesia</h1>
      <main className={styles.map}>
        <Suspense fallback={null}>
          <MapView>
            <DataLayers />
          </MapView>
        </Suspense>
        <MapUi />
      </main>
      {!side && <PhoneSearch />}
      <aside ref={panel} aria-label="What is on the map">
        {side ? (
          <SidePanel contentKey={key}>
            <Content />
          </SidePanel>
        ) : (
          <Sheet contentKey={key}>
            <Content />
          </Sheet>
        )}
      </aside>
      <Telemetry />
    </div>
  )
}
