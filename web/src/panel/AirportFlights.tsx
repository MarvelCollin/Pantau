import { AirplaneLanding, AirplaneTakeoff } from '@phosphor-icons/react'
import { aircraft, planeShape, servesAirport, type Flight } from '../layers/aircraft'
import { airlineName, flightNumber } from '../layers/airlines'
import { durationText, minutesLeft } from '../layers/arrival'
import { useAircraftVersion } from '../layers/flights'
import { plural } from '../lib/format'
import { useNow } from '../lib/useNow'
import { useStore } from '../state/store'
import { ListRow } from '../ui/ListRow'
import styles from './Home.module.css'

function minutesTo(f: Flight): number | undefined {
  if (!f.route) return undefined
  const { from, to } = f.route
  return minutesLeft({ at: [f.lon, f.lat], altFt: f.altFt, ground: f.ground, speedKt: f.speedKt, vertFpm: f.vertFpm }, { from: [from.lon, from.lat], to: [to.lon, to.lat] }, planeShape(f))
}

export function AirportFlights() {
  useAircraftVersion()
  const now = useNow(10_000)
  const filter = useStore((s) => s.airportFilter)
  const on = useStore((s) => s.enabled.includes('flights'))
  const select = useStore((s) => s.select)
  if (!filter || !on) return null
  const rows = aircraft
    .live(now)
    .filter(({ flight }) => servesAirport(flight, filter.code))
    .map(({ flight }) => ({ flight, landing: flight.route?.to.code === filter.code, minutes: minutesTo(flight) }))
    .sort((a, b) => Number(b.landing) - Number(a.landing) || (a.minutes ?? 1e6) - (b.minutes ?? 1e6))

  return (
    <section aria-labelledby="airport-title">
      <h2 id="airport-title" className={styles.heading} data-first>
        {filter.label}
      </h2>
      <p className={styles.calm}>{rows.length === 0 ? 'No plane to or from here is in the air near Indonesia right now.' : `${plural(rows.length, 'plane')} in the air to or from here.`}</p>
      <ul>
        {rows.map(({ flight: f, landing, minutes }) => (
          <li key={f.hex}>
            <ListRow
              mark={landing ? <AirplaneLanding size={26} weight="fill" aria-hidden="true" /> : <AirplaneTakeoff size={26} weight="fill" aria-hidden="true" />}
              title={[flightNumber(f.callsign) ?? f.callsign ?? f.hex.toUpperCase(), landing ? `from ${f.route?.from.city}` : `to ${f.route?.to.city}`].join(' ')}
              sub={[f.callsign ? airlineName(f.callsign) : undefined, landing && minutes !== undefined ? `lands in about ${durationText(Math.max(1, minutes))}` : undefined].filter(Boolean).join(', ') || undefined}
              onClick={() => select({ kind: 'item', layer: 'flights', id: f.hex })}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}
