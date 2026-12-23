import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import '@fontsource-variable/archivo/wdth.css'
import './styles/tokens.css'
import './styles/base.css'
import { queryClient, persistOptions } from './lib/query'
import App from './App'
import { Guard, PageMissing } from './map/MapGuard'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
      <Guard instead={<PageMissing />}>
        <App />
      </Guard>
    </PersistQueryClientProvider>
  </StrictMode>,
)
