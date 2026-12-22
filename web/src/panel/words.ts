import type { LayerId } from '../layers/registry'

export const layerWords: Record<LayerId, string[]> = {
  quakes: ['gempa', 'gempa bumi', 'earthquake', 'quake', 'tsunami', 'bmkg'],
  volcanoes: ['gunung', 'gunung api', 'gunung berapi', 'volcano', 'erupsi', 'letusan', 'eruption', 'magma'],
  flights: ['pesawat', 'penerbangan', 'plane', 'flight', 'aircraft', 'bandara', 'airport', 'helikopter', 'helicopter'],
  ships: ['kapal', 'kapal laut', 'ship', 'boat', 'ferry', 'feri', 'pelni'],
  satellites: ['satelit', 'satellite'],
  karhutla: ['karhutla', 'kebakaran', 'kebakaran hutan', 'api', 'titik api', 'fire', 'wildfire', 'hotspot'],
  fires: ['nasa', 'firms'],
  smoke: ['asap', 'kabut asap', 'smoke', 'haze'],
  firecrews: ['manggala agni', 'pemadam', 'fire crew', 'firefighters'],
  air: ['udara', 'kualitas udara', 'polusi', 'air quality', 'pollution', 'ispu', 'aqi'],
  weather: ['hujan', 'cuaca', 'rain', 'radar', 'weather', 'badai', 'storm'],
  reports: ['banjir', 'flood', 'laporan', 'report', 'angin', 'petabencana', 'longsor', 'tanah longsor', 'puting beliung', 'angin puting beliung', 'tornado'],
  cameras: ['kamera', 'cctv', 'camera', 'macet', 'traffic', 'jalan', 'lalu lintas'],
}

export const placeWords: Record<string, string[]> = {
  Yogyakarta: ['jogja', 'jogjakarta', 'yogya', 'diy'],
  Solo: ['surakarta'],
  Jakarta: ['jkt', 'ibu kota'],
  Nusantara: ['ikn', 'ibu kota nusantara'],
  Makassar: ['ujung pandang'],
  Mataram: ['ntb'],
  Kupang: ['ntt'],
  'Bandar Lampung': ['tanjung karang'],
}

export const airportWords: Record<string, string[]> = {
  CGK: ['soetta', 'cengkareng', 'soekarno hatta'],
  DPS: ['bali'],
  LOP: ['lombok'],
  YIA: ['jogja', 'kulon progo'],
}

export const airports: [iata: string, code: string, city: string, name: string, lon: number, lat: number][] = [
  ['CGK', 'WIII', 'Jakarta', 'Soekarno-Hatta International Airport', 106.656, -6.126],
  ['HLP', 'WIHH', 'Jakarta', 'Halim Perdanakusuma Airport', 106.891, -6.267],
  ['DPS', 'WADD', 'Denpasar', 'I Gusti Ngurah Rai International Airport', 115.167, -8.748],
  ['SUB', 'WARR', 'Surabaya', 'Juanda International Airport', 112.787, -7.38],
  ['UPG', 'WAAA', 'Makassar', 'Sultan Hasanuddin International Airport', 119.554, -5.062],
  ['KNO', 'WIMM', 'Medan', 'Kualanamu International Airport', 98.885, 3.642],
  ['YIA', 'WAHI', 'Yogyakarta', 'Yogyakarta International Airport', 110.057, -7.9],
  ['BPN', 'WALL', 'Balikpapan', 'Sultan Aji Muhammad Sulaiman Airport', 116.894, -1.268],
  ['BTH', 'WIDD', 'Batam', 'Hang Nadim International Airport', 104.119, 1.121],
  ['PLM', 'WIPP', 'Palembang', 'Sultan Mahmud Badaruddin II Airport', 104.7, -2.898],
  ['PDG', 'WIEE', 'Padang', 'Minangkabau International Airport', 100.281, -0.787],
  ['PKU', 'WIBB', 'Pekanbaru', 'Sultan Syarif Kasim II Airport', 101.445, 0.461],
  ['PNK', 'WIOO', 'Pontianak', 'Supadio Airport', 109.404, -0.151],
  ['MDC', 'WAMM', 'Manado', 'Sam Ratulangi Airport', 124.926, 1.549],
  ['LOP', 'WADL', 'Praya', 'Lombok International Airport', 116.277, -8.757],
]

export const regions: [name: string, what: string, lon: number, lat: number, zoom: number][] = [
  ['Bali', 'Island and province', 115.1, -8.4, 8.6],
  ['Kuta', 'Beach town, Bali', 115.17, -8.72, 12.5],
  ['Kuta Mandalika', 'Beach town, Lombok', 116.29, -8.89, 12.5],
  ['Ubud', 'Town, Bali', 115.26, -8.51, 12.5],
  ['Lombok', 'Island, Nusa Tenggara Barat', 116.3, -8.6, 8.8],
  ['Sumbawa', 'Island, Nusa Tenggara Barat', 117.9, -8.65, 7.9],
  ['Flores', 'Island, Nusa Tenggara Timur', 121.4, -8.65, 7.4],
  ['Komodo', 'Island, Nusa Tenggara Timur', 119.5, -8.55, 9.6],
  ['Sumba', 'Island, Nusa Tenggara Timur', 119.95, -9.75, 8],
  ['Java', 'Island, Jawa', 110.2, -7.3, 6.2],
  ['Jawa', 'Island', 110.2, -7.3, 6.2],
  ['Sumatra', 'Island', 101.5, -0.3, 5],
  ['Kalimantan', 'Island', 114, -0.6, 5.3],
  ['Sulawesi', 'Island', 121, -2, 5.6],
  ['Papua', 'Island', 137.5, -4, 5.2],
  ['Maluku', 'Islands', 128.5, -3.4, 6.2],
  ['Madura', 'Island, Jawa Timur', 113.4, -7.05, 9],
  ['Bangka Belitung', 'Islands and province', 106.8, -2.4, 7.6],
  ['Natuna', 'Islands, Kepulauan Riau', 108.2, 3.95, 8.6],
  ['Mentawai', 'Islands, Sumatera Barat', 99.3, -2, 7.6],
  ['Nias', 'Island, Sumatera Utara', 97.6, 1.1, 8.6],
  ['Lake Toba', 'Danau Toba, Sumatera Utara', 98.85, 2.65, 9.4],
  ['Danau Toba', 'Lake, Sumatera Utara', 98.85, 2.65, 9.4],
  ['Raja Ampat', 'Islands, Papua Barat Daya', 130.6, -0.6, 8.4],
  ['Sunda Strait', 'Selat Sunda', 105.5, -6.1, 8.6],
  ['Aceh', 'Province', 96.8, 4.3, 7.4],
  ['Riau', 'Province', 101.8, 0.6, 7.2],
]
