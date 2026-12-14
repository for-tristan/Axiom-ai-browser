# Axiom Browser — Mobile App

The mobile app is a thin **Flutter native shell** that hosts the latest
**Axiom browser React UI** in a WebView, with real native WebViews overlaid
per site tab. The React bundle, the browser chrome (tabs, address bar, home
page, AI assistant, settings, history, bookmarks), and the mobile-first CSS
all live in `assets/src/` and build to a single `assets/web/index.html` that
Flutter loads.

## Build workflow

### 1. Build the web bundle (required after any `assets/src` change)

```bash
cd "mobile app/assets"
npm install          # first time only
npm run build        # → writes assets/web/index.html (single file, ~4.4 MB)
```

`vite-plugin-singlefile` inlines all JS, CSS, and the Font Awesome webfonts
(as base64) into one `assets/web/index.html`, so the WebView works fully
offline — no CDN dependency.

### 2. Build / run the Flutter app

Open `mobile app/` in **Android Studio** (Flamingo / Ladybug or newer) with
the **latest stable Flutter** (3.35+), then:

```bash
flutter pub get      # regenerates pubspec.lock (only webview_flutter needed)
flutter run          # or press Run in Android Studio
```

`flutter pub get` will recreate `pubspec.lock` — the committed one was removed
because it pinned the old app's dead dependencies.

## Architecture

```
Flutter (lib/)                       React bundle (assets/web/index.html)
┌─────────────────────┐              ┌─────────────────────────────────┐
│ WebsitePage         │  AxiomBridge │ TabBar / NavigationBar / Home   │
│  ┌───────────────┐  │ ◀────────── │  (renders the browser chrome)   │
│  │ home WebView   │──┼────────────▶│  webviewRefs → NativeWebview    │
│  │ (React UI)     │  │  state/url  │   shim (routes to Flutter)      │
│  └───────────────┘  │              └─────────────────────────────────┘
│  ┌───────────────┐  │
│  │ site WebViews  │  │  bounds → Flutter positions native WebView
│  │ (per tab,      │  │  show  → Flutter Offstages other tabs
│  │  native)       │  │  load/back/forward/reload/stop → native nav
│  └───────────────┘  │
└─────────────────────┘
```

### The native bridge (`assets/src/native/bridge.ts`)

- `isNative()` — true when `window.AxiomBridge` exists (Flutter injects the
  JS channel before the page's scripts run).
- `NativeWebview` — a shim implementing the Electron `<webview>` surface
  (`goBack/loadURL/reload/executeJavaScript/...`) by posting to Flutter, and
  dispatching the same DOM events (`did-navigate`, `page-title-updated`, …)
  the desktop branch listens for, so `App.tsx` works unchanged.
- `installNativeBridge()` — installs the `electronAPI` shim (search
  suggestions, PDF, downloads) and the `window.__axiomNative` inbound channel.
- `startBoundsReporting()` — ResizeObserver + MutationObserver stream the
  content rect to Flutter so native WebViews overlay exactly.

### Mobile-first CSS (`assets/src/app/mobile.css`)

Fixes the cramped-icon / bad-spacing issues the old bundle had on phones:
- 140px tab-strip right padding → dropped (no desktop window controls).
- 32px tool/nav icons → 44px touch targets.
- 34px address bar → 44px, `font-size:16px` (no focus zoom).
- Home greeting 40px → `clamp(28px,7vw,40px)`; shortcuts grid responsive.
- AI sidebar → full-width bottom sheet (not a 360px side drawer).
- Settings side-nav → top tab row; notes two-pane → stacked.
- Safe-area insets (`env(safe-area-inset-*)`) clear notches/home bars.
- Only applies at `max-width:900px` (phones/tablets); desktop layout untouched.

## Android config

- `applicationId` / `namespace`: `com.axiom.browser` (was the template
  `com.example.axiom_browser`).
- `compileSdk = 35`, `minSdk = 24`, `targetSdk = 35`.
- Gradle 8.11.1, AGP 8.9.1, Kotlin 2.2.0, JVM 17.
- Manifest: removed the typo'd `andriod.permission.INTERNET` duplicate and
  the unused `RECORD_AUDIO` permission + speech-recognition `<queries>`
  (speech_to_text dependency was removed).
- `MainActivity` moved to `kotlin/com/axiom/browser/`.

## Dependencies

Only `webview_flutter: ^4.14.1`. The old app's dead deps (`http`,
`url_launcher`, `speech_to_text`, `font_awesome_flutter`,
`shared_preferences`) were removed — none were imported by `lib/`.
