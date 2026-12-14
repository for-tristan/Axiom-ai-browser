import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Mobile build config for the Axiom Flutter app.
// `viteSingleFile` inlines all JS/CSS into one index.html that the Flutter
// WebView loads from assets/web/index.html (via loadFlutterAsset). The
// `base: './'` makes every asset URL relative so the bundle resolves inside
// the WebView's asset:// origin.
export default defineConfig({
  plugins: [react(), viteSingleFile({ inlinePattern: ['**/*'] })],
  base: './',
  build: {
    outDir: 'web',
    emptyOutDir: true,
    assetsInlineLimit: 100 * 1024 * 1024, // inline everything (single file)
  },
})
