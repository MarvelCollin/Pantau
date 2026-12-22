import { useMemo } from 'react'
import { useStore } from '../state/store'
import { cssVar } from '../theme'

export interface MarkerPalette {
  v: (name: string) => string
  line: string
  edge: string
  text: string
  halo: string
}

export function usePalette(): MarkerPalette {
  const theme = useStore((s) => s.theme)
  return useMemo(() => {
    const dark = theme === 'dark'
    return {
      v: cssVar,
      line: dark ? '#0d1b20' : '#ffffff',
      edge: dark ? 'rgba(232,241,239,0.55)' : 'rgba(16,38,43,0.75)',
      text: cssVar('--ink'),
      halo: dark ? 'rgba(13,27,32,0.9)' : 'rgba(255,255,255,0.92)',
    }
  }, [theme])
}
