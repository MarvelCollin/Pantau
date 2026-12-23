const WORDS: [RegExp, string][] = [
  [/\bBts\.\s*Prov\.\s*[A-Za-z]+/gi, ''],
  [/\bBts\.\s*(Kota|Kab\.?)?\s*/gi, ''],
  [/\bJl(n)?\.\s*/gi, 'Jalan '],
  [/\bSi?mp?\.\s*|\bSp\.\s*/gi, 'Simpang '],
  [/\bTj\.\s*/gi, 'Tanjung '],
  [/\bKlp\.\s*/gi, 'Kelapa '],
  [/\bGd\.\s*/gi, 'Gedung '],
  [/\bKrawang\b/g, 'Karawang'],
  [/\bPwk\b/g, 'Purwakarta'],
  [/\bDki\b/g, 'DKI Jakarta'],
  [/\(PTZ\)|\bView\b|\bV\.\s*(?=[A-Z])/g, ''],
  [/\/\s+/g, '/'],
  [/\(\s*\)/g, ''],
]

function tidy(text: string): string {
  return text.replace(/\s+/g, ' ').replace(/\s+,/g, ',').trim()
}

export function cameraName(raw: string): string {
  const plain = tidy(WORDS.reduce((text, [pattern, word]) => text.replace(pattern, word), raw))
  const outside = tidy(plain.replace(/\([^)]*\)/g, ' '))
  const isStretch = / - /.test(outside)
  const named = isStretch ? outside : plain.replace(/^(Jalan [^(]+?)\s*\(([^)]+)\)$/, (_, road: string, town: string) => (road.endsWith(` ${town}`) ? road : `${road}, ${town}`))
  return tidy(named).split(' - ').map(tidy).filter((part, i, all) => part && part !== all[i - 1]).join(' to ') || tidy(raw)
}
