import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cameraName } from './cameraName.js'

test('road camera names read as places instead of registry codes', () => {
  const names: [string, string][] = [
    ['Bts. Kab. Kediri - Bts. Kota Jombang', 'Kediri to Jombang'],
    ['Bts. Kota Situbondo - Bajulmati (Bts. Kab. Banyuwangi)', 'Situbondo to Bajulmati'],
    ['Bts. Kota Cirebon - Losari (Bts. Prov. Jateng)', 'Cirebon to Losari'],
    ['Bts.Kab.Cirebon/Indramayu (Singakerta) - Bts.Kota Cirebon', 'Cirebon/Indramayu to Cirebon'],
    ['Bts. Kota Cikampek - Bts. Kab. Subang/ Karawang', 'Cikampek to Subang/Karawang'],
    ['Bts. Kota Cileunyi - Nagreg (Rancaekek - Cileunyi - Cicalengka/Parakan Muncang)', 'Cileunyi to Nagreg'],
    ['Tegineneng - Sp. Tj. Karang', 'Tegineneng to Simpang Tanjung Karang'],
    ['Simp. Kota Kotabumi (Klp. Tujuh) - Terbanggi Besar', 'Simpang Kota Kotabumi to Terbanggi Besar'],
    ['Jln. Walisongo (Semarang)', 'Jalan Walisongo, Semarang'],
    ['Jln. Raya Padalarang (Padalarang)', 'Jalan Raya Padalarang'],
    ['Jln. Daan Mogot (Tangerang - Bts. Dki)', 'Jalan Daan Mogot, Tangerang to DKI Jakarta'],
    ['Lingkar Karawang', 'Lingkar Karawang'],
    ['Simpang APMD (PTZ)', 'Simpang APMD'],
    ['Simpang Wirosaban View Timur', 'Simpang Wirosaban Timur'],
    ['Nol Km. - Gd. Agung', 'Nol Km. to Gedung Agung'],
    ['Traffic camera 2702', 'Traffic camera 2702'],
  ]
  for (const [raw, wanted] of names) assert.equal(cameraName(raw), wanted)
})
