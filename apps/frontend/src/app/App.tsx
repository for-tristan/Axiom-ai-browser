import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import AIChat from "../features/assistant/AIChat";
import { TabBar } from "../components/layout/TabBar";
import { NavigationBar } from "../components/layout/NavigationBar";
import { ShortcutsGrid } from "../components/search/ShortcutsGrid";
import { HistoryPage } from "../components/history/HistoryPage";
import { BookmarksModal } from "../components/bookmarks/BookmarksModal";
import { BookmarksPage } from "../components/bookmarks/BookmarksPage";
import { SettingsModal } from "../components/settings/SettingsModal";
import { SettingsPage } from "../components/settings/SettingsPage";
import { DownloadsPanel } from "../components/downloads/DownloadsPanel";
import { PdfViewer } from "../components/pdf/PdfViewer";
import { useTabs } from "../hooks/useTabs";
import { useShortcuts } from "../hooks/useShortcuts";
import { useTheme } from "../hooks/useTheme";
import { useHistory } from "../hooks/useHistory";
import { useBookmarks } from "../hooks/useBookmarks";
import { useDownloads } from "../hooks/useDownloads";
import { useSearchEngine, buildSearchUrl } from "../hooks/useSearchEngine";
import type { InternalPageId } from "../types/browser";
import {
  parseShortcutMessage, WEBVIEW_SHORTCUTS_SCRIPT,
} from "../features/webviewShortcuts";
import "./App.css";

const AI_OPEN_KEY = "axiom-ai-open";

// The AI chat backend. Same origin AIChat.tsx talks to for /chat, /pdf/*.
const API_URL = "http://localhost:8000";

// Internal browser pages are addressed as axiom:// pages (axiom://settings,
// axiom://history, …). They render inside the tab content area instead of a
// webview. A tab in this state has `internalPage` set and no `initialUrl`.
const INTERNAL_PAGE_META: Record<InternalPageId, { title: string; url: string }> = {
  settings: { title: "Settings", url: "axiom://settings" },
  history: { title: "History", url: "axiom://history" },
  bookmarks: { title: "Bookmarks", url: "axiom://bookmarks" },
  downloads: { title: "Downloads", url: "axiom://downloads" },
  // "pdf" is a special internal page: it isn't addressed as axiom://pdf in
  // the address bar (it needs a local file path). The url here is a stable
  // identifier shown in the address bar; the actual PDF is rendered by
  // PdfViewer from the tab's pdfPath field.
  pdf: { title: "PDF", url: "axiom://pdf" },
};

// Injected into every webview on dom-ready: hide the page's scrollbars so
// loaded sites don't show the browser scrollbar gutter. Scrolling still
// works (wheel/touch/keyboard); only the visible scrollbar track is hidden.
// `!important` overrides site styles that set a visible scrollbar.
const HIDE_SCROLLBAR_CSS = `
  *::-webkit-scrollbar { width: 0 !important; height: 0 !important; }
  *::-webkit-scrollbar-track,
  *::-webkit-scrollbar-thumb,
  *::-webkit-scrollbar-corner { background: transparent !important; display: none !important; }
  * { scrollbar-width: none !important; -ms-overflow-style: none !important; }
  html { overflow-y: auto !important; }
`;

function normalizeUrl(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  const withProtocol = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const u = new URL(withProtocol);
    if (!u.hostname.includes(".") && u.hostname !== "localhost") return null;
    return u.href;
  } catch {
    return null;
  }
}

function describeLoadError(description: string): string {
  switch (description) {
    case "ERR_NAME_NOT_RESOLVED":
      return "We couldn’t find that site. Check the address or your internet connection.";
    case "ERR_INTERNET_DISCONNECTED":
      return "You’re offline. Check your internet connection and try again.";
    case "ERR_CONNECTION_REFUSED":
      return "The site refused the connection. It may be down right now.";
    case "ERR_CONNECTION_TIMED_OUT":
    case "ERR_CONNECTION_CLOSED":
      return "The site took too long to respond. Try again in a moment.";
    case "ERR_ADDRESS_UNREACHABLE":
      return "That address can’t be reached right now.";
    case "ERR_CERT_AUTHORITY_INVALID":
    case "ERR_CERT_COMMON_NAME_INVALID":
      return "The site’s security certificate isn’t valid, so we stopped the connection.";
    case "ERR_SSL_PROTOCOL_ERROR":
      return "Secure connection to this site failed.";
    case "ERR_BLOCKED_BY_CLIENT":
      return "The request was blocked.";
    default:
      return description || "Something went wrong while loading this page.";
  }
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

// Relative time label for the home page "Recent Activity" list
// (e.g. 14m ago, 1h ago, 3d ago). Falls back to a date for older items.
function formatRelativeTime(timestamp: number): string {
  const seconds = Math.max(1, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

type FaviconEvent = Event & { favicons?: string[] };
type PageTitleEvent = Event & { title: string };
type LoadFailureEvent = Event & {
  isMainFrame: boolean;
  errorCode: number;
  errorDescription: string;
};
type NavigationEvent = Event & { url: string };
type ConsoleMessageEvent = Event & { message?: string };

function App() {
  const { tabs, setTabs, activeTab, addTab, openPdfTab, closeTab, selectTab, reopenClosedTab, updateTab, activeTabId, closeOthers, closeTabsToRight, duplicateTab } = useTabs();
  const { shortcuts, addShortcut, removeShortcut } = useShortcuts();
  const {
    themeMode,
    setThemeMode,
    isDark,
    tabBarColor,
    bgImage,
    setCustomBg,
    resetBackground,
  } = useTheme();

  const {
    entries: historyEntries,
    addEntry: addHistoryEntry,
    removeEntries: removeHistoryEntries,
    clearHistory,
  } = useHistory();

  const {
    bookmarks,
    folders: bookmarkFolders,
    isBookmarked,
    addBookmark,
    removeBookmark,
    toggleBookmark,
    moveBookmark,
    addFolder,
    renameFolder,
    removeFolder,
  } = useBookmarks();

  const { engineId: searchEngineId, setEngineId: setSearchEngineId } = useSearchEngine();
  const {
    downloads,
    activeCount: downloadsActiveCount,
    removeDownload,
    clearCompleted: clearCompletedDownloads,
    pauseDownload,
    cancelDownload,
    openFile: openDownloadedFile,
    showInFolder: showDownloadedInFolder,
  } = useDownloads();

  const [query, setQuery] = useState("");
  const [addressQuery, setAddressQuery] = useState("");
  const addressInputRef = useRef<HTMLInputElement>(null);
  
  const webviewRefs = useRef(new Map<number, ElectronWebviewElement>());
  
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);
  const [aiOpen, setAiOpen] = useState(() => localStorage.getItem(AI_OPEN_KEY) !== "0");

  // Per-window zoom of the active webview (display value: 100 = 100%). The
  // webview keeps its own zoom factor; this state drives the control-center
  // readout and is reset to 100 when the active tab changes.
  const [zoomLevel, setZoomLevel] = useState(100);

  // Per-tab site colors are no longer tracked: the tab bar / AI chat follow
  // only the light/dark mode, so site-adaptive chrome (the old
  // SITE_THEME_SCRIPT sampler) was removed entirely.
  const activeTabIdRef = useRef(activeTabId);

  // New Modals state
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isBookmarksOpen, setIsBookmarksOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isDownloadsOpen, setIsDownloadsOpen] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [addError, setAddError] = useState("");
  const [draggedTabId, setDraggedTabId] = useState<number | null>(null);
  const [dragOverTabId, setDragOverTabId] = useState<number | null>(null);

  // Time-based greeting — recomputed when the component re-renders.
  // 5–11: Good morning, 12–16: Good afternoon, 17–4: Good evening.
  // Cheap to compute so no need for a timer/state.
  const greeting = useMemo(() => {
    const h = new Date().getHours();
    if (h >= 5 && h < 12) return "Good morning";
    if (h >= 12 && h < 17) return "Good afternoon";
    return "Good evening";
  }, []);

  useEffect(() => {
    localStorage.setItem(AI_OPEN_KEY, aiOpen ? "1" : "0");
  }, [aiOpen]);

  // Push persisted Privacy/Downloads preferences to the main process on startup
  // so the DNT header and save-dialog behavior apply before Settings is opened.
  useEffect(() => {
    const api = window.electronAPI;
    if (!api) return;
    api.setDnt?.(localStorage.getItem("axiom-dnt") === "1");
    api.setAlwaysAskDownloads?.(localStorage.getItem("axiom-always-ask-downloads") !== "0");
  }, []);

  // Privacy → "Clear browsing data on quit": wipe local history + completed
  // downloads before the window unloads when the user opted in.
  useEffect(() => {
    const onBeforeUnload = () => {
      if (localStorage.getItem("axiom-clear-on-quit") !== "1") return;
      try { clearHistory(); clearCompletedDownloads(); } catch { /* ignore */ }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [clearHistory, clearCompletedDownloads]);

  // Keep the ref in sync so the once-bound webview listeners always compare
  // against the tab that is actually active.
  useEffect(() => {
    activeTabIdRef.current = activeTabId;
  }, [activeTabId]);

  // Reset the zoom readout when switching tabs (each webview keeps its own
  // zoom factor; the control-center display returns to the default 100%).
  useEffect(() => {
    setZoomLevel(100);
  }, [activeTabId]);

  // Tell Electron the effective chrome color so the native window controls
  // (minimize/maximize/close) match the tab strip. The tab bar color now
  // depends ONLY on the light/dark mode (system theme) — it no longer
  // follows the active web page's color.
  useEffect(() => {
    window.electronAPI?.send?.("theme-changed", {
      isDark,
      tabBarColor,
    });
  }, [isDark, tabBarColor]);

  // Keep the address bar in sync with the active tab. Without this,
  // closing a tab leaves the old URL in the address bar because the
  // onSelectTab handler (which updates addressQuery) doesn't fire on
  // close — closeTab switches the active tab internally.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAddressQuery(activeTab?.url ?? "");
  }, [activeTabId, activeTab?.url]);

  useEffect(() => {
    if (!aiOpen || isHistoryOpen || isBookmarksOpen || isSettingsOpen || isDownloadsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === "Escape") setAiOpen(false); };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [aiOpen, isHistoryOpen, isBookmarksOpen, isSettingsOpen, isDownloadsOpen]);

  // Global escape key to close open modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (isHistoryOpen) setIsHistoryOpen(false);
        else if (isBookmarksOpen) setIsBookmarksOpen(false);
        else if (isSettingsOpen) setIsSettingsOpen(false);
        else if (isDownloadsOpen) setIsDownloadsOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isHistoryOpen, isBookmarksOpen, isSettingsOpen, isDownloadsOpen]);

  function handleAddShortcut(e: FormEvent) {
    e.preventDefault();
    const url = normalizeUrl(newUrl);
    if (!url) { setAddError("Enter a valid website address, like example.com"); return; }
    const name = newName.trim() || hostnameOf(url);
    addShortcut(name, url);
    setAddOpen(false);
  }

  function handleBackgroundChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCustomBg(reader.result as string);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  function getSearchUrl(text: string): string {
    const value = text.trim();
    if (!value) return "";
    const isUrl = /^(https?:\/\/)?(localhost|[\w-]+(\.[\w-]+)+)(:\d+)?([/?#]\S*)?$/i.test(value);
    if (isUrl) {
      if (/^https?:\/\//i.test(value)) return value;
      return `https://${value}`;
    }
    return buildSearchUrl(searchEngineId, value);
  }

  function getWebviewRef(id: number, initialUrl: string) {
    const fallbackTitle = hostnameOf(initialUrl);
    return (element: ElectronWebviewElement | null) => {
      if (!element) {
        webviewRefs.current.delete(id);
        return;
      }
      webviewRefs.current.set(id, element);
      if (element.dataset.axiomBound === "1") return;
      element.dataset.axiomBound = "1";

      element.addEventListener("did-start-loading", () => updateTab(id, { loading: true, error: undefined }));
      element.addEventListener("did-stop-loading", () => updateTab(id, { loading: false }));
      element.addEventListener("page-favicon-updated", (event) => {
        const { favicons } = event as FaviconEvent;
        if (favicons?.[0]) {
          updateTab(id, { favicon: favicons[0] });
          addHistoryEntry(element.getTitle() || fallbackTitle, element.getURL() || initialUrl, favicons[0]);
        }
      });

      const updateNavigation = (event: Event) => {
        const { url } = event as NavigationEvent;
        if (activeTabIdRef.current === id) {
          setAddressQuery(url);
          setCanGoBack(element.canGoBack());
          setCanGoForward(element.canGoForward());
        }
        updateTab(id, { url, error: undefined });
        addHistoryEntry(element.getTitle() || fallbackTitle, url);
      };

      element.addEventListener("did-navigate", updateNavigation);
      element.addEventListener("did-navigate-in-page", updateNavigation);
      element.addEventListener("page-title-updated", (event) => {
        const e = event as PageTitleEvent;
        const newTitle = e.title.trim() || fallbackTitle;
        updateTab(id, { title: newTitle });
        addHistoryEntry(newTitle, element.getURL() || initialUrl);
      });
      element.addEventListener("did-fail-load", (event) => {
        const e = event as LoadFailureEvent;
        if (!e.isMainFrame || e.errorCode === -3) return;
        updateTab(id, { error: describeLoadError(e.errorDescription) });
      });
      
      const allowWebNavigation = (event: Event) => {
        if (!/^https?:\/\//i.test((event as NavigationEvent).url)) event.preventDefault();
      };
      element.addEventListener("will-navigate", allowWebNavigation);
      element.addEventListener("will-redirect", allowWebNavigation);

      // ── Site-adaptive chrome (removed) ──────────────────────────────────
      // The tab bar / window controls / AI chat follow ONLY the user's
      // light/dark mode, never the active page's color, so the site-color
      // sampler is no longer injected.

      // The document is ready: inject the shortcut forwarder and hide the
      // page's scrollbars. The site-color sampler (SITE_THEME_SCRIPT) is
      // intentionally NOT injected anymore — color shifts are removed.
      element.addEventListener("dom-ready", () => {
        element.executeJavaScript(WEBVIEW_SHORTCUTS_SCRIPT).catch(() => {});
        // Hide the page's scrollbars so loaded sites render without the
        // browser scrollbar gutter (matches the app's chrome-less feel).
        element.insertCSS(HIDE_SCROLLBAR_CSS).catch(() => {});
      });

      // The injected shortcut script reports through console.log. We filter
      // by prefix so normal page logs are ignored. (Site-theme messages are
      // no longer produced since the sampler isn't injected.)
      element.addEventListener("console-message", ((event: ConsoleMessageEvent) => {
        if (!event.message) return;
        // A tab shortcut pressed inside the page: replay it on the window
        // so the global handler below acts on it.
        const shortcut = parseShortcutMessage(event.message);
        if (shortcut) {
          window.dispatchEvent(new KeyboardEvent("keydown", { ...shortcut, ctrlKey: true, bubbles: true, cancelable: true }));
          return;
        }
      }) as EventListener);
    };
  }

  // Open an internal axiom:// page (Settings / History / Bookmarks / Downloads)
  // as the active tab's content. If the current tab is blank or already shows
  // an internal page, reuse it; otherwise open a new tab. This keeps the tab
  // strip tidy instead of stacking a new tab every time the user opens Settings.
  function openInternalPage(page: InternalPageId) {
    const meta = INTERNAL_PAGE_META[page];
    if (!activeTab) {
      addTab(meta.url, meta.title);
      setAddressQuery(meta.url);
      return;
    }
    const isBlankOrInternal = !activeTab.initialUrl || Boolean(activeTab.internalPage);
    if (isBlankOrInternal) {
      updateTab(activeTab.id, {
        title: meta.title,
        url: meta.url,
        internalPage: page,
        initialUrl: undefined,
        error: undefined,
        loading: false,
      });
      setAddressQuery(meta.url);
    } else {
      addTab(meta.url, meta.title);
      setAddressQuery(meta.url);
    }
  }

  // Open a local PDF file in its own in-app tab (rendered by PdfViewer),
  // never in a separate OS window. Used by drag-and-drop and by the
  // Downloads "Open" action for PDFs.
  function openPdfInTab(pdfPath: string, title?: string) {
    openPdfTab(pdfPath, title);
    setAddressQuery("axiom://pdf");
  }

  // Built-in drag-and-drop: dropping a PDF file anywhere on the window opens
  // it in a new in-app tab (not a separate OS window). The dropped File's
  // bytes are saved to a temp file via IPC (the sandboxed renderer can't get
  // the original file path), then opened like any other local PDF.
  const isPdfDrop = (e: React.DragEvent) =>
    Array.from(e.dataTransfer?.files ?? []).some((f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf");

  const handleDrop = async (e: React.DragEvent) => {
    const pdfFiles = Array.from(e.dataTransfer?.files ?? []).filter(
      (f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf",
    );
    if (pdfFiles.length === 0) return; // not a PDF drop — let the default happen
    e.preventDefault();
    for (const file of pdfFiles) {
      try {
        const bytes = await file.arrayBuffer();
        const filePath = await window.electronAPI.saveDroppedPdf(file.name, bytes);
        openPdfInTab(filePath, file.name);
      } catch {
        /* ignore a single failed drop, keep going for the rest */
      }
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (isPdfDrop(e)) {
      // We must preventDefault during dragover so the drop event fires and
      // the browser doesn't navigate to the dropped file itself.
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    }
  };

  function navigateTo(text: string) {
    const url = getSearchUrl(text);
    if (!url || !activeTab) return;

    // Typing an axiom:// address (e.g. "axiom://history") opens the matching
    // internal page instead of a webview.
    const internalMatch = url.match(/^axiom:\/\/(settings|history|bookmarks|downloads)$/i);
    if (internalMatch) {
      openInternalPage(internalMatch[1].toLowerCase() as InternalPageId);
      setQuery("");
      return;
    }

    const activeId = activeTab.id;
    const currentWebview = webviewRefs.current.get(activeId);
    const title = hostnameOf(url);

    updateTab(activeId, {
      title: activeTab.initialUrl ? activeTab.title : title,
      url,
      initialUrl: activeTab.initialUrl ?? url,
      internalPage: undefined,
      error: undefined,
    });

    addHistoryEntry(title, url);

    if (currentWebview) currentWebview.loadURL(url).catch(console.error);
    setQuery("");
  }

  // ── Control center (main menu) actions ──────────────────────────────────
  // Window actions delegate to the Electron main process via the preload IPC.
  function handleNewWindow() { window.electronAPI?.newWindow?.(); }
  function handleNewIncognitoWindow() { window.electronAPI?.newIncognitoWindow?.(); }

  // Clear Browsing Data: wipe the renderer's history + completed downloads
  // (localStorage-backed) and ask main to clear cache/cookies/service workers.
  async function handleClearBrowsingData() {
    clearHistory();
    clearCompletedDownloads();
    try { await window.electronAPI?.clearBrowsingData?.(); } catch { /* soft-fail */ }
  }

  // Zoom the active webview. setZoomFactor keeps the page zoom; the readout
  // state drives the control-center percentage. Clamped to 25–500%.
  function applyZoom(next: number) {
    const clamped = Math.max(25, Math.min(500, next));
    setZoomLevel(clamped);
    const wv = webviewRefs.current.get(activeTabId);
    wv?.setZoomFactor?.(clamped / 100);
  }
  function handleZoomIn() { applyZoom(zoomLevel + 10); }
  function handleZoomOut() { applyZoom(zoomLevel - 10); }
  function handleZoomReset() { applyZoom(100); }

  // Print the active page through the page's own window.print().
  function handlePrint() {
    webviewRefs.current.get(activeTabId)?.executeJavaScript?.("window.print()").catch(() => {});
  }

  // Lightweight find-in-page: prompt for a term and use the page's window.find
  // (works in Chromium/Electron). Not a full find bar, but a working Find.
  function handleFindInPage() {
    const term = window.prompt("Find on page:");
    if (!term) return;
    webviewRefs.current.get(activeTabId)?.executeJavaScript?.(`window.find(${JSON.stringify(term)}, false, false, true)`).catch(() => {});
  }

  function stepTab(delta: number) {
    const currentIndex = tabs.findIndex((tab) => tab.active);
    if (currentIndex < 0) return;
    const nextIndex = (currentIndex + delta + tabs.length) % tabs.length;
    selectTab(tabs[nextIndex].id);
  }

  // Keep a ref to the latest keyboard-action handlers so the global
  // keydown listener can be registered once (on mount) yet always act on
  // up-to-date state. Re-registering on every tab/activeTab change is
  // wasteful and was triggering a react-hooks/exhaustive-deps warning.
  const shortcutsRef = useRef({
    reopenClosedTab,
    addTab,
    closeTab,
    selectTab,
    stepTab,
    duplicateTab,
    tabs,
    activeTab,
    activeTabId,
    openInternalPage,
  });
  useEffect(() => {
    shortcutsRef.current = {
      reopenClosedTab,
      addTab,
      closeTab,
      selectTab,
      stepTab,
      duplicateTab,
      tabs,
      activeTab,
      activeTabId,
      openInternalPage,
    };
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      const s = shortcutsRef.current;

      // Settings → Shortcuts: if the user disabled keyboard shortcuts, let
      // everything fall through to the page/webview (no browser intercepts).
      if (localStorage.getItem("axiom-shortcuts-enabled") === "0") return;

      if (mod && event.shiftKey && key === "t") { event.preventDefault(); s.reopenClosedTab(); return; }
      if (mod && !event.shiftKey && key === "t") { event.preventDefault(); s.addTab(); return; }
      if (mod && key === "w") { event.preventDefault(); if (s.activeTab && s.tabs.length > 1) s.closeTab(s.activeTab.id); return; }
      if (mod && event.shiftKey && key === "d") { event.preventDefault(); if (s.activeTab) s.duplicateTab(s.activeTab.id); return; }
      if (mod && key === "l") { event.preventDefault(); addressInputRef.current?.focus(); addressInputRef.current?.select(); return; }
      if (mod && key === "h") { event.preventDefault(); s.openInternalPage("history"); return; }
      if (mod && key === "b") { event.preventDefault(); s.openInternalPage("bookmarks"); return; }
      if (mod && key === "j") { event.preventDefault(); s.openInternalPage("downloads"); return; }
      if (mod && key === ",") { event.preventDefault(); s.openInternalPage("settings"); return; }
      if ((mod && key === "r") || event.key === "F5") { event.preventDefault(); webviewRefs.current.get(s.activeTabId)?.reload(); return; }
      if (mod && event.key === "Tab") { event.preventDefault(); s.stepTab(event.shiftKey ? -1 : 1); return; }
      if (mod && /^[1-9]$/.test(event.key)) {
        event.preventDefault();
        const index = event.key === "9" ? s.tabs.length - 1 : Number(event.key) - 1;
        if (s.tabs[index]) s.selectTab(s.tabs[index].id);
        return;
      }
      if (event.altKey && event.key === "ArrowLeft") { event.preventDefault(); webviewRefs.current.get(s.activeTabId)?.goBack(); return; }
      if (event.altKey && event.key === "ArrowRight") { event.preventDefault(); webviewRefs.current.get(s.activeTabId)?.goForward(); return; }
      if (event.key === "Escape" && s.activeTab?.loading) webviewRefs.current.get(s.activeTabId)?.stop();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div
      className="w-full h-full flex flex-col bg-surface text-on-surface overflow-hidden"
      style={{
        ...(bgImage
          ? { backgroundImage: `url(${bgImage})`, backgroundSize: "cover", backgroundPosition: "center" }
          : {}),
      }}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
    >
      <TabBar
        tabs={tabs}
        activeTabId={activeTabId}
        draggedTabId={draggedTabId}
        dragOverTabId={dragOverTabId}
        onSelectTab={(id) => { selectTab(id); setAddressQuery(tabs.find(t => t.id === id)?.url ?? ""); }}
        onCloseTab={(e, id) => { e.stopPropagation(); closeTab(id); }}
        onAddTab={() => addTab()}
        onTabDragStart={(e, id) => { setDraggedTabId(id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(id)); }}
        onTabDrop={(e, targetId) => {
          e.preventDefault();
          const sourceId = Number(e.dataTransfer.getData("text/plain"));
          if (sourceId && sourceId !== targetId) {
            setTabs(prev => {
              const sourceIndex = prev.findIndex(t => t.id === sourceId);
              const targetIndex = prev.findIndex(t => t.id === targetId);
              const newTabs = [...prev];
              const [moved] = newTabs.splice(sourceIndex, 1);
              newTabs.splice(targetIndex, 0, moved);
              return newTabs;
            });
          }
          setDraggedTabId(null); setDragOverTabId(null);
        }}
        setDragOverTabId={setDragOverTabId}
        setDraggedTabId={setDraggedTabId}
        setTabs={setTabs}
        onCloseTabById={(id) => closeTab(id)}
        onCloseOthers={closeOthers}
        onCloseTabsToRight={closeTabsToRight}
        onDuplicateTab={duplicateTab}
      />

      <NavigationBar
        activeTab={activeTab}
        canGoBack={canGoBack}
        canGoForward={canGoForward}
        addressQuery={addressQuery}
        aiOpen={aiOpen}
        isCurrentBookmarked={isBookmarked(activeTab?.url)}
        addressInputRef={addressInputRef}
        history={historyEntries}
        bookmarks={bookmarks}
        shortcuts={shortcuts}
        searchEngineId={searchEngineId}
        onBack={() => webviewRefs.current.get(activeTabId)?.goBack()}
        onForward={() => webviewRefs.current.get(activeTabId)?.goForward()}
        onReload={() => webviewRefs.current.get(activeTabId)?.reload()}
        onStop={() => webviewRefs.current.get(activeTabId)?.stop()}
        onAddressSearch={(text) => navigateTo(text ?? addressQuery)}
        setAddressQuery={setAddressQuery}
        setAiOpen={setAiOpen}
        onToggleBookmark={() => toggleBookmark(activeTab?.title || activeTab?.url || '', activeTab?.url || '', activeTab?.favicon)}
        onOpenBookmarks={() => openInternalPage("bookmarks")}
        onOpenHistory={() => openInternalPage("history")}
        onOpenSettings={() => openInternalPage("settings")}
        onOpenDownloads={() => openInternalPage("downloads")}
        downloadsActiveCount={downloadsActiveCount}
        onNewTab={() => addTab()}
        onNewWindow={handleNewWindow}
        onNewIncognitoWindow={handleNewIncognitoWindow}
        onClearBrowsingData={handleClearBrowsingData}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onZoomReset={handleZoomReset}
        zoomLevel={zoomLevel}
        onPrint={handlePrint}
        onFindInPage={handleFindInPage}
      />

      <div className={`h-0.5 w-full bg-surface-container-low overflow-hidden transition-opacity duration-focus-glow ${activeTab?.loading ? "opacity-100" : "opacity-0"}`}>
        <div className="h-full bg-primary transition-[width] duration-300 ease-focus-glow" style={{ width: activeTab?.loading ? "35%" : "0%" }}></div>
      </div>

      <div className="flex-1 flex min-h-0 relative">
        <div className="flex-1 min-w-0 flex flex-col min-h-0 overflow-hidden">
          {/* A tab shows its webview only when it has a real initialUrl AND is
              not an internal axiom:// page. Internal pages render the React
              page component below instead, so the webview must be hidden to
              avoid loading axiom:// into a <webview> (no OS handler → blank). */}
          {(() => { const showWebview = Boolean(activeTab?.initialUrl && !activeTab?.internalPage); return (
          <section className={`webview-host ${showWebview ? "visible" : ""}`}>
            {tabs.filter(t => t.initialUrl && !t.internalPage).map(tab => (
              <webview
                key={tab.id}
                ref={getWebviewRef(tab.id, tab.initialUrl!)}
                src={tab.initialUrl}
                webpreferences="contextIsolation=yes,nodeIntegration=no,sandbox=yes"
                className={`browser-webview ${tab.id === activeTabId && !tab.error ? "active" : ""}`}
              />
            ))}
            {activeTab?.error && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-gutter-md px-gutter-xl text-center bg-surface">
                <span className="material-symbols-outlined text-[40px] text-on-surface-variant" aria-hidden="true">error</span>
                <h2 className="font-headline text-headline-md text-on-surface">This page couldn’t be loaded</h2>
                <p className="font-body text-body-md text-on-surface-variant max-w-md">{activeTab.error}</p>
                <button
                  className="inline-flex items-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded-md bg-primary text-on-primary font-label text-label-md hover:bg-primary-70 transition-colors duration-hover-shift"
                  onClick={() => webviewRefs.current.get(activeTabId)?.loadURL(activeTab.url)}
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">refresh</span>
                  Try again
                </button>
              </div>
            )}
          </section>
          ); })()}

          {/* Internal axiom:// pages — rendered in the tab content area
              instead of a webview. Each is gated by the active tab's
              internalPage field, set by openInternalPage(). */}
          {activeTab?.internalPage === "settings" && (
            <SettingsPage
              isDark={isDark}
              onToggleDarkMode={() => setThemeMode(isDark ? "light" : "dark")}
              bgImage={bgImage}
              previewBackground={bgImage ? `url(${bgImage})` : isDark ? "#1f2024" : "#f3f4f7"}
              onBgChange={handleBackgroundChange}
              onResetBackground={resetBackground}
              historyCount={historyEntries.length}
              bookmarksCount={bookmarks.length}
              onClearHistory={clearHistory}
              onOpenHistory={() => openInternalPage("history")}
              onOpenBookmarks={() => openInternalPage("bookmarks")}
              searchEngineId={searchEngineId}
              onSearchEngineChange={setSearchEngineId}
              downloadsCount={downloads.length}
              onClearBrowsingData={handleClearBrowsingData}
              onClearCompletedDownloads={clearCompletedDownloads}
            />
          )}

          {activeTab?.internalPage === "bookmarks" && (
            <BookmarksPage
              bookmarks={bookmarks}
              folders={bookmarkFolders}
              onNavigate={(url: string) => navigateTo(url)}
              onRemoveBookmark={removeBookmark}
              onAddBookmark={addBookmark}
              onAddFolder={addFolder}
              onRenameFolder={renameFolder}
              onRemoveFolder={removeFolder}
              onMoveBookmark={moveBookmark}
            />
          )}

          {activeTab?.internalPage === "history" && (
            <HistoryPage
              entries={historyEntries}
              onOpen={(url: string) => navigateTo(url)}
              onRemove={removeHistoryEntries}
              onClearAll={clearHistory}
            />
          )}

          {activeTab?.internalPage === "downloads" && (
            <DownloadsPanel
              downloads={downloads}
              onRemove={removeDownload}
              onClearCompleted={clearCompletedDownloads}
              onPause={pauseDownload}
              onCancel={cancelDownload}
              onOpenFile={(filePath) => {
                // PDFs open in their own in-app tab (PdfViewer) instead of a
                // separate OS window; everything else still goes to the OS
                // default app via the downloads hook.
                if (/\.pdf$/i.test(filePath)) {
                  openPdfInTab(filePath);
                } else {
                  openDownloadedFile(filePath);
                }
              }}
              onShowInFolder={showDownloadedInFolder}
            />
          )}

          {activeTab?.internalPage === "pdf" && activeTab?.pdfPath && (
            <PdfViewer pdfPath={activeTab.pdfPath} title={activeTab.title} />
          )}

          {!activeTab?.initialUrl && !activeTab?.internalPage && (
            <main className="canvas-ambient flex-1 min-w-0 flex flex-col items-center px-gutter-xl py-section-sm overflow-y-auto">
              <div className="w-full max-w-3xl flex flex-col gap-section-md my-auto">
                {/* Greeting + signature AI search bar */}
                <div className="w-full flex flex-col items-center gap-gutter-xl">
                  <header className="flex flex-col items-center text-center gap-gutter-sm">
                    <div className="inline-flex items-center justify-center gap-gutter-md">
                      <h1 className="font-display text-display-lg-mobile md:text-display-lg text-on-surface text-balance">{greeting}.</h1>
                      <svg className="w-5 h-5 text-primary sparkle-animate shrink-0" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                        <path d="M12 2.5C12.45 7.45 16.55 11.55 21.5 12C16.55 12.45 12.45 16.55 12 21.5C11.55 16.55 7.45 12.45 2.5 12C7.45 11.55 11.55 7.45 12 2.5Z" fill="currentColor" style={{ transformBox: "fill-box", transformOrigin: "center" }} />
                      </svg>
                    </div>
                    <p className="font-body text-body-lg text-on-surface-variant text-pretty">What would you like to explore today?</p>
                  </header>

                  <section aria-label="AI Search" className="search-group relative w-full flex flex-col items-center">
                    <div aria-hidden="true" className="ambient-spotlight pointer-events-none absolute -inset-x-24 -inset-y-16 rounded-full" />
                    <div className="search-border-wrap relative z-10 w-full rounded-xl">
                      <form
                        role="search"
                        className="search-shell w-full flex items-center gap-gutter-md px-gutter-xl py-gutter-lg rounded-xl"
                        onSubmit={(e) => { e.preventDefault(); navigateTo(query); }}
                      >
                        <button
                          type="button"
                          className="shrink-0 hover:scale-105 active:scale-95 transition-transform duration-hover-shift"
                          onClick={() => setAiOpen(true)}
                          title="Ask Axiom AI"
                          aria-label="Ask Axiom AI"
                          aria-pressed={aiOpen}
                        >
                          <span className="material-symbols-outlined text-primary text-[22px]" aria-hidden="true">auto_awesome</span>
                        </button>
                        <input
                          type="search"
                          aria-label="Ask AI or search anything"
                          placeholder="Ask AI or search anything..."
                          autoComplete="off"
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                          className="w-full bg-transparent border-0 p-0 font-body text-body-lg text-on-surface placeholder:text-on-surface-variant focus:ring-0 focus:outline-none"
                        />
                        <kbd className="hidden sm:inline-flex items-center px-gutter-sm py-gutter-xs rounded-md bg-surface-container/80 border border-outline-subtle font-mono text-mono-sm text-on-surface-variant shrink-0">⌘K</kbd>
                        <button
                          type="submit"
                          aria-label="Submit search"
                          className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-primary text-on-primary shrink-0 hover:bg-primary-70 hover:scale-105 active:scale-95 transition-colors transition-transform duration-hover-shift ease-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                        >
                          <span className="material-symbols-outlined text-[19px]" aria-hidden="true">arrow_upward</span>
                        </button>
                      </form>
                    </div>
                  </section>
                </div>

                {/* Quick Access — live shortcuts */}
                <section aria-labelledby="quick-access-heading" className="flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between px-gutter-xs">
                    <h2 id="quick-access-heading" className="font-label text-label-md text-neutral-90">Quick Access</h2>
                  </div>
                  <ShortcutsGrid shortcuts={shortcuts} onNavigate={navigateTo} onRemove={removeShortcut} onOpenAdd={() => { setNewName(""); setNewUrl(""); setAddError(""); setAddOpen(true); }} />
                </section>

                {/* Continue Browsing — recent bookmarks */}
                {bookmarks.length > 0 && (
                  <section aria-labelledby="continue-browsing-heading" className="flex flex-col gap-gutter-md">
                    <div className="flex items-center justify-between px-gutter-xs">
                      <h2 id="continue-browsing-heading" className="font-label text-label-md text-neutral-90">Continue Browsing</h2>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md items-stretch">
                      {bookmarks.slice(0, 3).map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          className="group glass-tile h-full rounded-lg p-gutter-md flex items-center gap-gutter-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus text-left"
                          onClick={() => navigateTo(b.url)}
                          title={b.url}
                        >
                          <span className="w-9 h-9 rounded-md bg-surface-container border border-outline-subtle flex items-center justify-center shrink-0 text-on-surface">
                            {b.favicon ? (
                              <img src={b.favicon} alt="" className="w-4 h-4 rounded-sm object-contain" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                            ) : (
                              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">public</span>
                            )}
                          </span>
                          <span className="min-w-0 flex-1 flex flex-col gap-gutter-xs">
                            <span className="font-title text-title-md text-on-surface truncate">{b.title}</span>
                            <span className="font-body text-body-sm text-on-surface-variant truncate">{hostnameOf(b.url)}</span>
                          </span>
                          <span className="material-symbols-outlined text-[16px] text-on-surface-variant opacity-0 group-hover:opacity-100 transition-opacity duration-hover-shift shrink-0" aria-hidden="true">arrow_outward</span>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {/* Recent Activity — recent history */}
                {historyEntries.length > 0 && (
                  <section aria-labelledby="recent-activity-heading" className="flex flex-col gap-gutter-sm">
                    <div className="flex items-center justify-between px-gutter-xs">
                      <h2 id="recent-activity-heading" className="font-label text-label-md text-neutral-90">Recent Activity</h2>
                    </div>
                    <ul className="flex flex-col divide-y divide-outline-subtle/70 rounded-lg bg-surface-container-low/50 border border-outline-subtle/60 px-gutter-lg">
                      {historyEntries.slice(0, 3).map((h) => (
                        <li key={h.id} className="py-gutter-md flex items-center justify-between gap-gutter-lg">
                          <button type="button" className="flex items-center gap-gutter-md min-w-0 flex-1 text-left hover:opacity-80 transition-opacity" onClick={() => navigateTo(h.url)} title={h.url}>
                            <span className="material-symbols-outlined text-on-surface-variant text-[16px] shrink-0" aria-hidden="true">history</span>
                            <span className="font-body text-body-sm text-on-surface truncate">{h.title}</span>
                          </button>
                          <span className="font-label text-label-sm text-on-surface-variant tabular-nums shrink-0">{formatRelativeTime(h.visitedAt)}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {addOpen && (
                  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onMouseDown={() => setAddOpen(false)}>
                    <form
                      className="w-full max-w-sm mx-gutter-lg rounded-lg bg-surface-container border border-outline-subtle shadow-[0_22px_56px_-12px_rgba(0,0,0,0.8)] p-gutter-lg flex flex-col gap-gutter-md"
                      onMouseDown={(e) => e.stopPropagation()}
                      onSubmit={handleAddShortcut}
                    >
                      <h3 className="font-headline text-headline-md text-on-surface">Add shortcut</h3>
                      <label className="font-label text-label-sm text-on-surface-variant">Name</label>
                      <input
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        autoFocus
                        className="w-full rounded-md bg-surface border border-outline-subtle px-gutter-md py-gutter-sm font-body text-body-md text-on-surface focus:border-outline-focus focus:ring-2 focus:ring-outline-focus/25 focus:outline-none"
                      />
                      <label className="font-label text-label-sm text-on-surface-variant">Website address</label>
                      <input
                        value={newUrl}
                        onChange={(e) => { setNewUrl(e.target.value); setAddError(""); }}
                        placeholder="example.com"
                        className="w-full rounded-md bg-surface border border-outline-subtle px-gutter-md py-gutter-sm font-body text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-outline-focus focus:ring-2 focus:ring-outline-focus/25 focus:outline-none"
                      />
                      {addError && <p className="font-body text-body-sm text-red-400">{addError}</p>}
                      <div className="flex items-center justify-end gap-gutter-sm pt-gutter-xs">
                        <button type="button" className="px-gutter-md py-gutter-sm rounded-md font-label text-label-md text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-colors duration-hover-shift" onClick={() => setAddOpen(false)}>Cancel</button>
                        <button type="submit" className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded-md bg-primary text-on-primary font-label text-label-md hover:bg-primary-70 transition-colors duration-hover-shift">
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">add</span>
                          Add shortcut
                        </button>
                      </div>
                    </form>
                  </div>
                )}
              </div>
            </main>
          )}
        </div>

        {/* Floating Robot Mascot & AI Chat */}
        <AIChat
          isOpen={aiOpen}
          onClose={() => setAiOpen(false)}
          onOpen={() => setAiOpen(true)}
          activeUrl={activeTab?.url}
          activeTitle={activeTab?.title}
          getPageContent={async () => {
            // PDF tabs have no extractable webview; instead read the PDF's
            // text from the backend /pdf/text endpoint so the AI can answer
            // about a dropped/opened PDF "like a normal page" (page chat).
            if (activeTab?.internalPage === "pdf" && activeTab?.pdfPath) {
              try {
                const bytes = await window.electronAPI.readPdfBytes(activeTab.pdfPath);
                const blob = new Blob([bytes as ArrayBuffer], { type: "application/pdf" });
                const form = new FormData();
                form.append("file", blob, activeTab.pdfPath.replace(/^.*[\\/]/, "") || "document.pdf");
                const res = await fetch(`${API_URL}/pdf/text`, { method: "POST", body: form });
                if (!res.ok) return "";
                const data = await res.json();
                return typeof data.text === "string" ? data.text : "";
              } catch {
                return "";
              }
            }

            const webview = webviewRefs.current.get(activeTabId);
            if (!webview) return "";
            // Extract visible text from the page via executeJavaScript.
            // This runs in the webview's context and returns the page's
            // text content (what the user actually sees), not the raw HTML.
            // We try several content selectors (Wikipedia uses #mw-content-text,
            // other sites use main/article) to get the actual article text
            // instead of nav/sidebar/search boxes.
            const script = `
              (function() {
                // Try specific content selectors first (most accurate)
                var selectors = [
                  '#mw-content-text',           // Wikipedia
                  '#content',                    // Wikipedia alt
                  'article',                     // Semantic HTML
                  'main',                        // Semantic HTML
                  '[role="main"]',               // ARIA
                  '.post-content', '.entry-content', '.article-content',
                  '#main-content', '.main-content'
                ];
                var el = null;
                for (var i = 0; i < selectors.length; i++) {
                  el = document.querySelector(selectors[i]);
                  if (el && el.innerText && el.innerText.trim().length > 200) break;
                  el = null;
                }
                // Fallback: clone body and strip non-content elements
                if (!el) {
                  el = document.body.cloneNode(true);
                  var remove = el.querySelectorAll('script, style, noscript, nav, footer, header, aside, form, button, svg, iframe, canvas, .sidebar, .menu, .navigation, .ad, .advertisement, .cookie, .popup, .modal, .related, .comments');
                  remove.forEach(function(n) { n.remove(); });
                }
                var text = (el.innerText || el.textContent || '').trim();
                // Remove excessive blank lines
                text = text.replace(/\\n{3,}/g, '\\n\\n');
                return text;
              })()
            `;
            try {
              // Skip if the page is still loading — executeJavaScript on a
              // mid-navigation webview can hang indefinitely, which would block
              // the /chat request and leave the spinner spinning forever.
              if (webview.isLoading && webview.isLoading()) return "";

              // Race the extraction against a 5s timeout. If the webview's
              // page has crashed, is unresponsive, or executeJavaScript never
              // settles, we give up and let the /chat request proceed with
              // pageContent=null (the backend can fetch the page itself).
              // This is what fixed the "infinite loading, no API call" bug.
              const result = await Promise.race([
                webview.executeJavaScript(script),
                new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
              ]);
              return typeof result === "string" ? result : "";
            } catch {
              return "";
            }
          }}
        />

        {/* Bookmarks Modal */}
        <BookmarksModal
          isOpen={isBookmarksOpen}
          bookmarks={bookmarks}
          currentUrl={activeTab?.url}
          currentTitle={activeTab?.title}
          currentFavicon={activeTab?.favicon}
          isCurrentBookmarked={isBookmarked(activeTab?.url)}
          onClose={() => setIsBookmarksOpen(false)}
          onNavigate={(url) => { navigateTo(url); setIsBookmarksOpen(false); }}
          onToggleCurrent={() => toggleBookmark(activeTab?.title || activeTab?.url || '', activeTab?.url || '', activeTab?.favicon)}
          onRemoveBookmark={removeBookmark}
          onAddBookmark={addBookmark}
        />

        {/* History & Personalization Overlay — now an in-tab page
            (axiom://history) opened via the 3-dot menu / Ctrl+H, so the
            old modal overlay render is gone. */}

        {/* Settings Modal */}
        <SettingsModal
          isOpen={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
          themeMode={themeMode}
          onThemeModeChange={setThemeMode}
          isDark={isDark}
          bgImage={bgImage}
          onBgChange={handleBackgroundChange}
          onResetTheme={resetBackground}
          historyCount={historyEntries.length}
          bookmarksCount={bookmarks.length}
          onClearHistory={clearHistory}
          onOpenHistory={() => { setIsSettingsOpen(false); openInternalPage("history"); }}
          onOpenBookmarks={() => { setIsSettingsOpen(false); openInternalPage("bookmarks"); }}
          searchEngineId={searchEngineId}
          onSearchEngineChange={setSearchEngineId}
        />

        {/* Downloads Panel — now an in-tab page (axiom://downloads)
            opened via the 3-dot menu / Ctrl+J, so the old modal overlay
            render is gone. */}
      </div>
    </div>
  );
}

export default App;
