const HELD = /\/fonts\/(Noto Sans (?:Regular|Bold|Italic))\/(0-255|8192-8447)\.pbf$/

export function heldFont(url: string, home: string): string | undefined {
  const found = HELD.exec(decodeURIComponent(url))
  return found ? `${home}fonts/${found[1].toLowerCase().replaceAll(' ', '-')}/${found[2]}.pbf` : undefined
}
