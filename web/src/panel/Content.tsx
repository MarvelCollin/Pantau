import { selectionKey, useStore } from '../state/store'
import { AboutPage } from './AboutPage'
import { AirportPage } from './AirportPage'
import { DetailPage } from './DetailPage'
import { Home } from './Home'
import { LayersPage } from './LayersPage'
import { Picks } from './Picks'

export function Content() {
  const selection = useStore((s) => s.selection)
  const picks = useStore((s) => s.picks.length)
  const route = useStore((s) => s.route)
  if (selection) return <DetailPage key={selectionKey(selection)} selection={selection} />
  if (picks > 0) return <Picks />
  if (route === 'layers') return <LayersPage />
  if (route === 'about') return <AboutPage />
  if (route === 'airport') return <AirportPage />
  return <Home />
}
