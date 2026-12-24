import { lazy, Suspense, useEffect, useLayoutEffect, useRef, type MouseEvent } from 'react'
import { DataLayers } from './layers/DataLayers'
import { keepServerTime } from './lib/clockSync'
import { SIDE_PANEL, useMedia } from './lib/useMedia'
import { Content } from './panel/Content'
import { PhoneSearch } from './panel/PhoneSearch'
import { Sheet } from './panel/Sheet'
import { SidePanel } from './panel/SidePanel'
import { useStore } from './state/store'
import { useContentKey, useEscape, usePanelFocus } from './panel/usePanel'
import { MapGuard } from './map/MapGuard'
import { MapUi } from './ui/MapUi'
import { Telemetry } from './ui/Telemetry'
import { WarningVoice } from './ui/Warnings'
import styles from './App.module.css'

const MapView = lazy(() => import('./map/MapView').then((m) => ({ default: m.MapView })))

function skipToMap(event: MouseEvent) {
  event.preventDefault()
  const { cover, setDetent } = useStore.getState()
  if (cover === 'whole') setDetent('peek')
  document.getElementById('map')?.focus()
}

export default function App() {
  const side = useMedia(SIDE_PANEL)
  const key = useContentKey()
  const panel = useRef<HTMLElement>(null)
  usePanelFocus(panel, key)
  useEscape()
  useEffect(keepServerTime, [])

  useLayoutEffect(() => {
    document.documentElement.dataset.shell = side ? 'side' : 'sheet'
  }, [side])

  return (
    <div className={styles.app}>
      <a className="skip-link" href="#map" onClick={skipToMap}>
        Skip to the map
      </a>
      <header className="sr-only">
        <h1>Pantau, live map of Indonesia</h1>
      </header>
      {!side && <PhoneSearch />}
      <aside ref={panel} aria-label="What is on the map">
        {side ? (
          <SidePanel>
            <Content />
          </SidePanel>
        ) : (
          <Sheet contentKey={key}>
            <Content />
          </Sheet>
        )}
      </aside>
      <main id="map" tabIndex={-1} className={styles.map}>
        <MapGuard data={<DataLayers />}>
          <Suspense fallback={null}>
            <MapView>
              <DataLayers />
            </MapView>
          </Suspense>
        </MapGuard>
        <MapUi />
      </main>
      <WarningVoice />
      <Telemetry />
    </div>
  )
}
