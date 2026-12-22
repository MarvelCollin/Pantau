export type LayerId =
  | 'flights'
  | 'ships'
  | 'satellites'
  | 'quakes'
  | 'volcanoes'
  | 'fires'
  | 'karhutla'
  | 'smoke'
  | 'firecrews'
  | 'reports'
  | 'weather'
  | 'air'
  | 'cameras'

export type LayerGroup = 'Sky and sea' | 'Earth' | 'Fire and air' | 'Rain and cameras'

export const layerGroups: LayerGroup[] = ['Earth', 'Sky and sea', 'Fire and air', 'Rain and cameras']

export interface LayerInfo {
  id: LayerId
  label: string
  one: string
  group: LayerGroup
  hint: string
  focusZoom: number
}

export const layers: LayerInfo[] = [
  { id: 'quakes', label: 'Earthquakes', one: 'Earthquake', group: 'Earth', hint: 'Recent quakes from BMKG and USGS', focusZoom: 6.5 },
  { id: 'volcanoes', label: 'Volcanoes', one: 'Volcano', group: 'Earth', hint: 'Official alert level of 69 volcanoes', focusZoom: 8.5 },
  { id: 'flights', label: 'Flights', one: 'Flight', group: 'Sky and sea', hint: 'Aircraft in the air right now', focusZoom: 8 },
  { id: 'ships', label: 'Ships', one: 'Ship', group: 'Sky and sea', hint: 'Ships near coastal receivers', focusZoom: 9 },
  { id: 'satellites', label: 'Satellites', one: 'Satellite', group: 'Sky and sea', hint: 'Space stations and bright satellites', focusZoom: 3.6 },
  { id: 'karhutla', label: 'Forest and land fires', one: 'Forest or land fire', group: 'Fire and air', hint: 'Ministry hotspots with village names, 24 hours', focusZoom: 9 },
  { id: 'fires', label: 'NASA fire hotspots', one: 'Fire hotspot', group: 'Fire and air', hint: 'Every heat spot seen from space, 24 hours', focusZoom: 9 },
  { id: 'smoke', label: 'Smoke forecast', one: 'Smoke', group: 'Fire and air', hint: 'Where fire smoke drifts in the next 24 hours', focusZoom: 7 },
  { id: 'firecrews', label: 'Fire crews', one: 'Fire crew', group: 'Fire and air', hint: 'Manggala Agni posts and field reports, 30 days', focusZoom: 9 },
  { id: 'air', label: 'Air quality', one: 'Air quality', group: 'Fire and air', hint: 'Official ISPU index from ground stations', focusZoom: 9 },
  { id: 'weather', label: 'Rain', one: 'Weather', group: 'Rain and cameras', hint: 'Radar, with a satellite estimate where there is none', focusZoom: 9 },
  { id: 'reports', label: 'Citizen reports', one: 'Citizen report', group: 'Rain and cameras', hint: 'Floods, haze and wind sent by people, 3 days', focusZoom: 11 },
  { id: 'cameras', label: 'Road cameras', one: 'Road camera', group: 'Rain and cameras', hint: 'Yogyakarta, national roads and Singapore', focusZoom: 14 },
]

export const layerIds = layers.map((l) => l.id)

export const defaultLayers: LayerId[] = ['flights', 'quakes', 'volcanoes']

export function layerInfo(id: LayerId): LayerInfo {
  return layers.find((l) => l.id === id)!
}
