import { useEffect, useMemo, useState } from 'react'
import { aircraft } from '../layers/aircraft'
import { useAir } from '../layers/air'
import { distressOf } from '../layers/facts'
import { useAircraftVersion } from '../layers/flights'
import { provinceFires } from '../layers/hotspots'
import { useKarhutla } from '../layers/karhutla'
import { useQuakes } from '../layers/quakes'
import type { LayerId } from '../layers/registry'
import { useReports } from '../layers/reports'
import { useVolcanoes } from '../layers/volcanoes'
import { useNow } from '../lib/useNow'
import { latestQuake, pickStories, type Story } from './stories'

const SECOND_WAVE_MS = 2500
const QUAKES_OLD_MS = 10 * 60_000

export interface News {
  stories: Story[]
  latest: ReturnType<typeof latestQuake>
  waiting: boolean
  failed: { layer: LayerId; name: string }[]
}

interface Source {
  data?: unknown
  isError: boolean
}

function failure(layer: LayerId, name: string, source: Source) {
  return source.isError && !source.data ? [{ layer, name }] : []
}

export function useNews(): News {
  const [later, setLater] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setLater(true), SECOND_WAVE_MS)
    return () => clearTimeout(timer)
  }, [])
  const now = useNow(60_000)
  const quakes = useQuakes()
  const volcanoes = useVolcanoes()
  const fires = useKarhutla(later)
  const air = useAir(later)
  const reports = useReports(later)
  const planes = useAircraftVersion()
  const officialDown = !!quakes.data?.missing?.includes('BMKG')
  const quakesOld = quakes.isError && !!quakes.data && now - quakes.data.fetchedAt > QUAKES_OLD_MS

  const provinces = useMemo(() => fires.data && provinceFires(fires.data.items), [fires.data])
  const stories = useMemo(
    () =>
      pickStories({
        now,
        quakes: quakes.data?.items,
        officialDown,
        volcanoes: volcanoes.data?.items,
        fires: provinces,
        air: air.data?.items,
        reports: reports.data?.items,
        emergencies: aircraft
          .live(now)
          .map((a) => a.flight)
          .filter((f) => distressOf(f)),
      }),
    [now, officialDown, quakes.data, volcanoes.data, provinces, air.data, reports.data, planes],
  )

  const settled = (s: Source) => !!s.data || s.isError
  return {
    stories,
    latest: latestQuake(quakes.data?.items),
    waiting: !settled(quakes) || !settled(volcanoes),
    failed: [
      ...(officialDown || quakesOld ? [{ layer: 'quakes' as const, name: 'earthquakes from BMKG' }] : failure('quakes', 'earthquakes from BMKG', quakes)),
      ...failure('volcanoes', 'volcano levels from MAGMA', volcanoes),
      ...failure('karhutla', 'forest fires', fires),
      ...failure('air', 'air quality', air),
      ...failure('reports', 'flood reports', reports),
    ],
  }
}
