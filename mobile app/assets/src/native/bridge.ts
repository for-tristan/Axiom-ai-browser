/**
 * Axiom native bridge adapter — lets the latest React browser UI run inside
 * the Flutter WebView by routing every Electron `<webview>` / `electronAPI`
 * call to Flutter's native per-tab WebViews through the `AxiomBridge` JS
 * channel, and by receiving state updates back through `window.__axiomNative`.
 *
 * Protocol (mirrors `mobile app/lib/website_page.dart`):
 *   React → Flutter :  AxiomBridge.postMessage(JSON.stringify({type, id?, url?}))
 *                      types: bounds | show | load | close | back | forward | reload | stop
 *   Flutter → React:  window.__axiomNative({type, id?, ...})  (injected once on boot)
 *                      types: state {loading,url,title,favicon,error,canGoBack,canGoForward}
 *                             openUrl {url}
 *
 * The adapter exposes a `NativeWebview` shim that implements the same surface
 * the React components use on a real Electron `<webview>` element
 * (`canGoBack/goBack/loadURL/reload/stop/getTitle/getURL/executeJavaScript/
 *  insertCSS/isLoading`), and dispatches the same DOM events
 * (`did-start-loading`, `did-navigate`, `page-title-updated`,
 *  `page-favicon-updated`, `did-fail-load`, `did-stop-loading`) so the existing
 *  `getWebviewRef` event wiring in App.tsx works unchanged.
 *
 * Activate by calling `installNativeBridge()` once at boot when `isNative()`.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

type BridgeMessage =
  | { type: "bounds"; left: number; top: number; width: number; height: number }
  | { type: "show"; id: number }
  | { type: "load"; id: number; url: string }
  | { type: "close"; id: number }
  | { type: "back"; id: number }
  | { type: "forward"; id: number }
  | { type: "reload"; id: number }
  | { type: "stop"; id: number };

type NativeInbound =
  | { type: "state"; id: number; loading?: boolean; url?: string; title?: string; favicon?: string; error?: string; canGoBack?: boolean; canGoForward?: boolean }
  | { type: "openUrl"; url: string };

/** True when running inside the Flutter WebView. Flutter injects the
 *  `AxiomBridge` JS channel (always present before the page's scripts run)
 *  and a `window.__axiomNative` state-dispatcher. We check the channel as the
 *  primary signal because it is guaranteed to exist on first paint, then
 *  fall back to the dispatcher for robustness. */
export function isNative(): boolean {
  return (
    typeof (window as any).AxiomBridge?.postMessage === "function" ||
    typeof (window as any).__axiomNative === "function"
  );
}

/** The raw Flutter→React channel, typed. */
type NativeChannel = (msg: NativeInbound) => void;

declare global {
  interface Window {
    __axiomNative?: NativeChannel;
    AxiomBridge?: { postMessage: (raw: string) => void };
  }
}

function postToFlutter(msg: BridgeMessage) {
  const bridge = window.AxiomBridge;
  if (bridge?.postMessage) bridge.postMessage(JSON.stringify(msg));
}

/** A registry of NativeWebview shims keyed by tab id. */
const shims = new Map<number, NativeWebview>();

/** Track the currently visible tab so `show` is only sent on change. */
let lastShownId: number | null = null;

/**
 * A minimal EventTarget-shaped shim that implements the ElectronWebviewElement
 * surface by talking to Flutter, and that receives state updates from Flutter
 * to dispatch the same DOM events App.tsx's `getWebviewRef` listens for.
 *
 * We extend EventTarget (not HTMLElement) because the shim never needs to be
 * in the DOM — React attaches its ref callback to a plain placeholder <div>,
 * and this object only has to support addEventListener/dispatchEvent + the
 * webview method surface.
 */
export class NativeWebview extends EventTarget {
  /** Tab id this shim represents (set by getNativeWebview). */
  tabId = 0;
  private _url = "";
  private _title = "";
  private _loading = false;
  private _canGoBack = false;
  private _canGoForward = false;

  // ---- ElectronWebviewElement surface (called by App.tsx) ----
  canGoBack() { return this._canGoBack; }
  canGoForward() { return this._canGoForward; }
  goBack() { postToFlutter({ type: "back", id: this.tabId }); }
  goForward() { postToFlutter({ type: "forward", id: this.tabId }); }
  reload() { postToFlutter({ type: "reload", id: this.tabId }); }
  stop() { postToFlutter({ type: "stop", id: this.tabId }); }
  isLoading() { return this._loading; }
  getTitle() { return this._title; }
  getURL() { return this._url; }

  loadURL(url: string): Promise<void> {
    this._url = url;
    postToFlutter({ type: "load", id: this.tabId, url });
    return Promise.resolve();
  }

  /** Execute JS in the real native WebView. Result is async; we resolve when
   *  Flutter returns it (best-effort — the mobile app doesn't currently echo
   *  results, so we resolve `null` after the call). */
  executeJavaScript(_code: string): Promise<unknown> {
    // Mobile: page-content extraction is delegated to Flutter's webview, but
    // we don't have a return channel for it. Return null so AIChat's
    // getPageContent falls back to the backend fetching the page itself.
    return Promise.resolve(null);
  }

  /** No-op: scrollbar hiding is handled by the native WebView's settings. */
  insertCSS(_css: string): Promise<string> { return Promise.resolve(""); }

  // ---- Flutter → React state ingestion ----
  /** Called by the inbound channel handler with a `state` message. */
  _applyState(s: Extract<NativeInbound, { type: "state" }>) {
    const wasLoading = this._loading;
    if (s.url !== undefined && s.url !== this._url) {
      this._url = s.url;
      // did-navigate covers address-bar + history updates in App.tsx.
      this.dispatchEvent(new CustomEvent("did-navigate", { detail: { url: s.url } }));
    }
    if (s.loading !== undefined) {
      this._loading = s.loading;
      if (s.loading && !wasLoading) this.dispatchEvent(new Event("did-start-loading"));
      if (!s.loading && wasLoading) this.dispatchEvent(new Event("did-stop-loading"));
    }
    if (s.title !== undefined && s.title) {
      this._title = s.title;
      this.dispatchEvent(new CustomEvent("page-title-updated", { detail: { title: s.title } }));
    }
    if (s.favicon !== undefined && s.favicon) {
      this.dispatchEvent(new CustomEvent("page-favicon-updated", { detail: { favicons: [s.favicon] } }));
    }
    if (s.canGoBack !== undefined) this._canGoBack = s.canGoBack;
    if (s.canGoForward !== undefined) this._canGoForward = s.canGoForward;
    if (s.error !== undefined) {
      this.dispatchEvent(new CustomEvent("did-fail-load", {
        detail: { isMainFrame: true, errorCode: -3, errorDescription: s.error },
      }));
    }
  }
}

/** Get-or-create the shim for a tab id. Called by App.tsx's ref callback. */
export function getNativeWebview(id: number): NativeWebview {
  let el = shims.get(id);
  if (!el) {
    el = new NativeWebview();
    el.tabId = id;
    shims.set(id, el);
  }
  return el;
}

/** Remove a shim when its tab closes. */
export function dropNativeWebview(id: number) {
  postToFlutter({ type: "close", id });
  shims.delete(id);
  if (lastShownId === id) lastShownId = null;
}

/** Tell Flutter which tab is currently visible (drives the Offstage flags). */
export function showNativeTab(id: number) {
  if (lastShownId === id) return;
  lastShownId = id;
  postToFlutter({ type: "show", id });
}

/**
 * Observe the content rect and stream `bounds` to Flutter so it can position
 * the native WebView exactly over the React content area. Resends on resize
 * / scroll / layout shifts.
 */
export function startBoundsReporting() {
  const send = () => {
    const host = document.querySelector(".webview-host.visible") as HTMLElement | null
      ?? document.querySelector(".browser-content") as HTMLElement | null
      ?? document.querySelector(".browser-body") as HTMLElement | null;
    if (!host) return;
    const r = host.getBoundingClientRect();
    // Only report a real content area (avoid sending 0×0 during boot).
    if (r.width < 10 || r.height < 10) return;
    postToFlutter({
      type: "bounds",
      left: Math.round(r.left),
      top: Math.round(r.top),
      width: Math.round(r.width),
      height: Math.round(r.height),
    });
  };
  // Send once after layout settles, then observe changes.
  const early = window.setTimeout(send, 60);
  const ro = new ResizeObserver(() => { window.clearTimeout(early); send(); });
  // Observe the whole window for layout shifts / AI sidebar toggling.
  ro.observe(document.body);
  window.addEventListener("resize", send);
  // Also re-send when the AI sidebar opens/closes (it changes the content width).
  const mo = new MutationObserver(() => send());
  mo.observe(document.body, { attributes: true, subtree: true, attributeFilter: ["class", "style"] });
}

/** Native shim for `window.electronAPI`. The React UI calls these for search
 *  suggestions, PDF bytes, downloads, and theme syncing — on mobile we route
 *  them to native no-ops or to public endpoints. */
function installElectronApiShim() {
  const api = (window as any).electronAPI ?? {};
  // Search suggestions: Flutter's main process could provide these, but for
  // the mobile build we hit Google Suggest directly (the native WebView's
  // origin is the app, not CORS-restricted like the renderer). On failure we
  // return [] so the address bar still shows local matches.
  api.getSearchSuggestions = async (query: string): Promise<Array<{ text: string; url?: string }>> => {
    const q = (query ?? "").trim();
    if (!q) return [];
    try {
      const res = await fetch(
        `https://suggestqueries.google.com/complete/search?client=chrome&hl=en&oe=utf-8&q=${encodeURIComponent(q)}`,
      );
      if (!res.ok) return [];
      const data = await res.json();
      // Chrome suggest returns [query, [suggestions...], [metadata...]] OR
      // an array of {suggestion} objects depending on the client. Handle both.
      const arr = Array.isArray(data) ? data[1] : data;
      if (!Array.isArray(arr)) return [];
      return arr.slice(0, 6).map((row: any) => {
        const text = typeof row === "string" ? row : row?.suggestion ?? "";
        return { text };
      }).filter((r: any) => r.text);
    } catch {
      return [];
    }
  };
  // PDF bytes: on mobile there's no Electron file path; the PDF flow is
  // handled by the AI panel's upload-to-/pdf/upload path instead. No-op.
  api.readPdfBytes = async (_path: string): Promise<ArrayBuffer> => new ArrayBuffer(0);
  api.saveDroppedPdf = async (_name: string, _bytes: ArrayBuffer | Uint8Array): Promise<string> => "";
  // Downloads: not managed by the app shell on mobile (the native WebView
  // hands downloads to Android's download manager). Provide inert stubs.
  api.onDownloadUpdate = (_cb: (u: unknown) => void) => () => {};
  api.pauseDownload = (_id: number) => {};
  api.cancelDownload = (_id: number) => {};
  api.openFile = async (_path: string) => {};
  api.showInFolder = async (_path: string) => {};
  // Window/theme IPC: no native window on mobile.
  api.send = (_channel: string, _data?: unknown) => {};
  api.on = (_channel: string, _cb: (...a: unknown[]) => void) => () => {};
  api.invoke = async (_channel: string, _data?: unknown) => undefined;
  api.minimize = () => {};
  api.maximize = () => {};
  api.close = () => {};
  api.toggleDevTools = () => {};
  (window as any).electronAPI = api;
}

/** Install the inbound channel (Flutter → React) and wire state to shims. */
function installInboundChannel() {
  const channel: NativeChannel = (msg) => {
    if (msg.type === "state") {
      const shim = shims.get(msg.id);
      if (shim) shim._applyState(msg);
    } else if (msg.type === "openUrl") {
      // Flutter asked the UI to open a URL (e.g. a navigation request that
      // the home WebView tried to follow). Dispatch a custom event the app
      // can listen for; for now we also patch location as a fallback.
      window.dispatchEvent(new CustomEvent("axiom-open-url", { detail: { url: msg.url } }));
    }
  };
  // Preserve any channel Flutter already set, chain ours after it.
  const prev = window.__axiomNative;
  window.__axiomNative = (msg: NativeInbound) => {
    channel(msg);
    if (prev && prev !== channel) prev(msg);
  };
}

/** One-shot boot. Call from main.tsx when `isNative()`. */
export function installNativeBridge() {
  if (!isNative()) return false;
  installElectronApiShim();
  installInboundChannel();
  // Wait for the DOM, then start bounds reporting.
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => startBoundsReporting());
  } else {
    startBoundsReporting();
  }
  return true;
}
