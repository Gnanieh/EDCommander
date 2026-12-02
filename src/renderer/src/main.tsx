import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/rajdhani/600.css'
import '@fontsource/rajdhani/700.css'
import '@fontsource/saira/400.css'
import '@fontsource/saira/500.css'
import '@fontsource/saira/600.css'
import './styles.css'
import App from './App'
import OverlayRoot from './views/Overlay'

// The overlay window loads the same page at #overlay; it never navigates elsewhere.
const Root = location.hash === '#overlay' ? OverlayRoot : App

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>
)
