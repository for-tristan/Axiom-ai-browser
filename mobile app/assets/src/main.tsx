import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
// Font Awesome imported through Vite's pipeline so vite-plugin-singlefile
// inlines the CSS + the referenced webfonts (woff2/ttf) as base64 data URIs
// into the single index.html bundle. This makes the icon font work offline
// inside the Flutter WebView (no CDN dependency).
import '../public/fontawesome/css/all.min.css'
import { installNativeBridge } from './native/bridge'
import App from './app/App.tsx'

// Inside the Flutter WebView, install the native bridge BEFORE mounting the
// React UI so `isNative()` is stable on first render. No-op on desktop/web.
installNativeBridge();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)