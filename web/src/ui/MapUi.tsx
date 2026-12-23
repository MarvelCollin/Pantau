import { useEffect, useState } from 'react'
import { AirplaneTilt, Compass, CornersOut, GpsFix, Minus, Plus, Warning, WifiSlash, X } from '@phosphor-icons/react'
import { aircraft } from '../layers/aircraft'
import { flightNumber } from '../layers/airlines'
import { useAircraftVersion } from '../layers/flights'
import { refreshLayer } from '../layers/refresh'
import { layerInfo } from '../layers/registry'
import { REDUCED_MOTION, SIDE_PANEL, useMedia } from '../lib/useMedia'
import { useOnline } from '../lib/useOnline'
import { INDONESIA, camera } from '../map/camera'
import { AWAY_ZOOM, ENOUGH_SHARE, isStrayed } from '../map/region'
import { useCovered } from '../panel/useCovered'
import { markSeen, useAlerts } from '../now/alerts'
import { useStore } from '../state/store'
import { LayerMark } from './Mark'
import { ScaleBar } from './ScaleBar'
import { Timeline } from './Timeline'
import styles from './MapUi.module.css'

const MESSAGE_MS = 6000

function useLocate(say: (text: string) => void) {
  const [busy, setBusy] = useState(false)
  const locate = () => {
    if (!('geolocation' in navigator)) return say('This browser cannot share your location.')
    setBusy(true)
    navigator.geolocation.getCurrentPosition(
      (found) => {
        setBusy(false)
        useStore.getState().select({ kind: 'point', lat: found.coords.latitude, lon: found.coords.longitude }, 10)
      },
      (error) => {
        setBusy(false)
        say(error.code === error.PERMISSION_DENIED ? 'Location is blocked. Allow it in the browser settings to use this.' : 'Your location could not be found. Try again in a moment.')
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 5 * 60_000 },
    )
  }
  return { locate, busy }
}

function showCountry() {
  const { follow, setFollow } = useStore.getState()
  if (follow === 'on') setFollow('paused')
  camera.fit(INDONESIA)
}

function FollowChip() {
  useAircraftVersion()
  const follow = useStore((s) => s.follow)
  const setFollow = useStore((s) => s.setFollow)
  const id = useStore((s) => (s.selection?.kind === 'item' && s.selection.layer === 'flights' ? s.selection.id : null))
  if (follow === 'off' || !id) return null
  const flight = aircraft.get(id)?.flight
  const name = flightNumber(flight?.callsign) ?? flight?.callsign ?? flight?.reg ?? 'this plane'
  return (
    <div className={styles.chip}>
      {follow === 'paused' ? (
        <button type="button" className={styles.chipMain} onClick={() => setFollow('on')}>
          <AirplaneTilt size={18} weight="fill" aria-hidden="true" />
          Back to {name}
        </button>
      ) : (
        <span className={styles.chipMain}>
          <AirplaneTilt size={18} weight="fill" aria-hidden="true" />
          Following {name}
        </span>
      )}
      <button type="button" className={styles.chipEnd} onClick={() => setFollow('off')} aria-label={`Stop following ${name}`}>
        <X size={18} weight="bold" aria-hidden="true" />
      </button>
    </div>
  )
}

function OrbitChip() {
  const name = useStore((s) => s.orbiting)
  const ready = useStore((s) => s.mountainReady)
  const still = useMedia(REDUCED_MOTION)
  if (!name) return null
  return (
    <div className={styles.chip}>
      <span className={styles.chipMain} role="status">
        <LayerMark id="volcanoes" size={18} />
        {!ready ? 'Loading the mountain' : still ? `Mountain view of ${name}` : `Circling ${name}`}
      </span>
      <button type="button" className={styles.chipEnd} onClick={() => camera.stopOrbit()} aria-label={`Stop circling ${name}`}>
        <X size={18} weight="bold" aria-hidden="true" />
      </button>
    </div>
  )
}

function FilterChip() {
  const filter = useStore((s) => s.airportFilter)
  const on = useStore((s) => s.enabled.includes('flights'))
  const open = useStore((s) => s.open)
  if (!filter || !on) return null
  return (
    <div className={styles.chip}>
      <span className={styles.chipMain}>
        <AirplaneTilt size={18} weight="fill" aria-hidden="true" />
        Only flights of {filter.label}
      </span>
      <button type="button" className={styles.chipEnd} onClick={() => open('home')} aria-label="Show all flights again">
        <X size={18} weight="bold" aria-hidden="true" />
      </button>
    </div>
  )
}

function Alerts() {
  const alerts = useAlerts()
  const select = useStore((s) => s.select)
  const [first] = alerts
  return (
    <div role="alert" className={first ? `${styles.chip} ${styles.alert}` : 'sr-only'}>
      {first && (
        <>
          <button type="button" className={styles.chipMain} onClick={() => select({ kind: 'item', layer: first.layer, id: first.id }, -1)}>
            <Warning size={20} weight="fill" aria-hidden="true" />
            <span>
              {first.title}
              <small>{first.sub}</small>
            </span>
          </button>
          <button type="button" className={styles.chipEnd} onClick={() => markSeen([first.key])} aria-label="Hide this warning">
            <X size={18} weight="bold" aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  )
}

function Troubles() {
  const online = useOnline()
  const enabled = useStore((s) => s.enabled)
  const status = useStore((s) => s.status)
  if (!online)
    return (
      <p className={styles.chip} role="status">
        <span className={styles.chipMain}>
          <WifiSlash size={18} weight="bold" aria-hidden="true" />
          Offline, showing saved data
        </span>
      </p>
    )
  const dead = enabled.filter((id) => status[id]?.state === 'error' && !status[id]?.fetchedAt)
  if (dead.length === 0) return null
  const what = dead.length === 1 ? `${layerInfo(dead[0]).label} cannot be loaded` : `${dead.length} layers cannot be loaded`
  return (
    <div className={styles.chip} role="status">
      <span className={styles.chipMain}>{what}</span>
      <button type="button" className={styles.chipText} onClick={() => dead.forEach(refreshLayer)}>
        Try again
      </button>
    </div>
  )
}

export function MapUi() {
  const [message, setMessage] = useState('')
  const { locate, busy } = useLocate(setMessage)
  const side = useMedia(SIDE_PANEL)
  const tilted = useStore((s) => s.tilted)
  const setTilted = useStore((s) => s.setTilted)
  const bearing = useStore((s) => s.bearing)
  const open = useStore((s) => s.open)
  const away = useStore((s) => !!s.view && (s.view.zoom > AWAY_ZOOM || s.view.share < ENOUGH_SHARE || isStrayed(s.view.center)))
  const covered = useCovered()

  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(''), MESSAGE_MS)
    return () => clearTimeout(timer)
  }, [message])

  return (
    <div className={styles.area}>
      <div className={styles.north}>
        <Alerts />
        <Troubles />
        <div className={styles.group} inert={covered.map}>
          <FollowChip />
          <OrbitChip />
          <FilterChip />
        </div>
        <p role="status" className={message ? `${styles.chip} ${styles.message}` : 'sr-only'}>
          {message}
        </p>
      </div>
      <div className={styles.south} inert={covered.controls}>
        <div className={styles.corner}>
          {side && <ScaleBar />}
          <button type="button" className={styles.credit} onClick={() => open('about')}>
            © OpenStreetMap
            <span className="sr-only"> contributors, all sources and credits</span>
          </button>
        </div>
        <div className={styles.time}>
          <Timeline />
        </div>
        <div className={styles.buttons} role="group" aria-label="Map controls">
          {Math.abs(bearing) > 1 && (
            <button type="button" data-slot="north" onClick={() => camera.straighten()} aria-label="Turn north up" title="Turn north up">
              <Compass size={22} weight="bold" aria-hidden="true" style={{ transform: `rotate(${-bearing - 45}deg)` }} />
            </button>
          )}
          <button type="button" data-slot="tilt" onClick={() => setTilted(!tilted)} aria-pressed={tilted} aria-label="3D view" title="3D view">
            <span className={styles.tilt} aria-hidden="true">
              3D
            </span>
          </button>
          <button type="button" data-slot="locate" onClick={locate} aria-label="Weather where I am" title="Weather where I am" aria-busy={busy} data-busy={busy}>
            <GpsFix size={22} weight="bold" aria-hidden="true" />
          </button>
          {(side || away) && (
            <button type="button" data-slot="country" onClick={showCountry} aria-label="Show all of Indonesia" title="Show all of Indonesia">
              <CornersOut size={22} weight="bold" aria-hidden="true" />
            </button>
          )}
          {side && (
            <>
              <button type="button" data-slot="in" onClick={() => camera.zoomBy(1)} aria-label="Zoom in" title="Zoom in">
                <Plus size={22} weight="bold" aria-hidden="true" />
              </button>
              <button type="button" data-slot="out" onClick={() => camera.zoomBy(-1)} aria-label="Zoom out" title="Zoom out">
                <Minus size={22} weight="bold" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
