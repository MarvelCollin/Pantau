export type ThemeName = 'light' | 'dark'
export type ThemeChoice = ThemeName | 'system'

export interface BasemapPalette {
  space: string
  water: string
  shelf: string
  shore: string
  land: string
  built: string
  building: string
  road: string
  roadCase: string
  boundary: string
  label: string
  labelMuted: string
  halo: string
  waterLabel: string
  waterHalo: string
  deepLabel: string
  deepHalo: string
  shadeDark: string
  shadeLight: string
  shadeStrength: number
  sky: string
  horizon: string
}

export const basemapPalettes: Record<ThemeName, BasemapPalette> = {
  light: {
    space: '#dfe9ea',
    water: '#8fb6c0',
    shelf: '#bfdad8',
    shore: '#5f8a90',
    land: '#ced6bc',
    built: '#dcdccb',
    building: '#e9e6d9',
    road: '#fbfaf3',
    roadCase: '#a9ab92',
    boundary: '#5f6c55',
    label: '#1c302f',
    labelMuted: '#46574f',
    halo: 'rgba(240,243,229,0.88)',
    waterLabel: '#1d4a58',
    waterHalo: 'rgba(205,227,222,0.65)',
    deepLabel: '#eef8f8',
    deepHalo: 'rgba(22,62,78,0.6)',
    shadeDark: '#2c443f',
    shadeLight: '#fffdf2',
    shadeStrength: 0.45,
    sky: '#8fc0d6',
    horizon: '#e8f3f2',
  },
  dark: {
    space: '#060f13',
    water: '#0f2a32',
    shelf: '#183a44',
    shore: '#6f97a0',
    land: '#29372f',
    built: '#34423a',
    building: '#3d4b42',
    road: '#5d6a5d',
    roadCase: '#1f2b26',
    boundary: '#8fa08b',
    label: '#e3ece4',
    labelMuted: '#b3c2b6',
    halo: 'rgba(16,28,26,0.85)',
    waterLabel: '#9cc4cd',
    waterHalo: 'rgba(8,24,30,0.7)',
    deepLabel: '#9cc4cd',
    deepHalo: 'rgba(8,24,30,0.7)',
    shadeDark: '#02070a',
    shadeLight: '#b9cfc6',
    shadeStrength: 0.5,
    sky: '#0a1a22',
    horizon: '#17313a',
  },
}

export function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}
