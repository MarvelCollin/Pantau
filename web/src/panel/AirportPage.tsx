import { AirplaneLanding, AirplaneTakeoff, X } from '@phosphor-icons/react'
import { aircraft, planeShape, servesAirport, type Flight } from '../layers/aircraft'
import { airportNote, groundText } from '../layers/airportList'
import { airlineName, flightNumber } from '../layers/airlines'
import { durationText, minutesLeft } from '../layers/arrival'
import { useAircraftVersion } from '../layers/flights'
import { isLate } from '../layers/late'
import { useNow } from '../lib/useNow'
import { useStore } from '../state/store'
import { ListRow } from '../ui/ListRow'
import { UrgentNews } from './Stories'
import styles from './Panel.module.css'

function minutesTo(f: Flight): number | undefined {
  if (!f.route) return undefined
  const { from, to } = f.route
  return minutesLeft({ at: [f.lon, f.lat], altFt: f.altFt, ground: f.ground, speedKt: f.speedKt, vertFpm: f.vertFpm }, { from: [from.lon, from.lat], to: [to.lon, to.lat] }, planeShape(f))
}

function landingText(minutes: number | undefined): string | undefined {
  if (minutes === undefined) return undefined
  return minutes === 0 ? 'landing now' : `lands in about ${durationText(minutes)}`
}

export function AirportPage() {
  useAircraftVersion()
  const now = useNow(10_000)
  const filter = useStore((s) => s.airportFilter)
  const select = useStore((s) => s.select)
  const open = useStore((s) => s.open)
  const status = useStore((s) => s.status.flights)
  const feed = status?.state !== 'error' && isLate('flights', status, now) ? 'loading' : status?.state
  if (!filter) return null
  const rows = aircraft
    .live(now)
    .filter(({ flight }) => servesAirport(flight, filter.code))
    .map(({ flight }) => ({ flight, landing: flight.route?.to.code === filter.code, minutes: minutesTo(flight) }))
    .sort((a, b) => Number(a.flight.ground) - Number(b.flight.ground) || Number(b.landing) - Number(a.landing) || (a.minutes ?? 1e6) - (b.minutes ?? 1e6))

  const parked = rows.filter(({ flight }) => flight.ground).length

  return (
    <>
      <div data-peek>
        <header className={styles.head}>
          <h2 id="panel-title" tabIndex={-1}>
            {filter.label}
          </h2>
          <button type="button" className={styles.round} data-end onClick={() => open('home')} aria-label="Close this list and show all flights">
            <X size={20} weight="bold" aria-hidden="true" />
          </button>
        </header>
        <UrgentNews />
        <p className={styles.note}>{airportNote(rows.length - parked, parked, feed)}</p>
      </div>
      <ul>
        {rows.map(({ flight: f, landing, minutes }) => (
          <li key={f.hex}>
            <ListRow
              mark={landing ? <AirplaneLanding size={26} weight="fill" aria-hidden="true" /> : <AirplaneTakeoff size={26} weight="fill" aria-hidden="true" />}
              title={[flightNumber(f.callsign) ?? f.callsign ?? f.hex.toUpperCase(), landing ? `from ${f.route?.from.city}` : `to ${f.route?.to.city}`].join(' ')}
              sub={[f.callsign ? airlineName(f.callsign) : undefined, f.ground ? groundText(f, filter.code) : landing ? landingText(minutes) : undefined].filter(Boolean).join(', ') || undefined}
              onClick={() => select({ kind: 'item', layer: 'flights', id: f.hex }, -1)}
            />
          </li>
        ))}
      </ul>
    </>
  )
}
