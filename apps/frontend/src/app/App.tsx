import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import AIChat from "../features/assistant/AIChat";
import { TabBar } from "../components/layout/TabBar";
import { NavigationBar } from "../components/layout/NavigationBar";
import { ShortcutsGrid } from "../components/search/ShortcutsGrid";
import { HistoryPage } from "../components/history/HistoryPage";
import { BookmarksModal } from "../components/bookmarks/BookmarksModal";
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
  parseShortcutMessage,
  WEBVIEW_SHORTCUTS_SCRIPT,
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
  const {
    tabs,
    setTabs,
    activeTab,
    addTab,
    openPdfTab,
    closeTab,
    selectTab,
    reopenClosedTab,
    updateTab,
    activeTabId,
    closeOthers,
    closeTabsToRight,
    duplicateTab,
  } = useTabs();
  const { shortcuts, addShortcut, removeShortcut } = useShortcuts();
  const {
    themeMode,
    setThemeMode,
    isDark,
    tabBarColor,
    bgImage,
    bgIsDark,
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
    updateBookmark,
    moveBookmarks,
    removeBookmarks,
    restoreBookmarks,
    addFolder,
    renameFolder,
    removeFolder,
    importBookmarks,
    toggleBookmark,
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

  // Per-tab site colors are no longer tracked: the tab bar / AI chat follow
  // only the light/dark mode, so site-adaptive chrome (the old
  // SITE_THEME_SCRIPT sampler) was removed entirely.
  const activeTabIdRef = useRef(activeTabId);

  // Modals state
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

  // Keep the ref in sync so the once-bound webview listeners always compare
  // against the tab that is actually active.
  useEffect(() => {
    activeTabIdRef.current = activeTabId;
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
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAiOpen(false);
    };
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
    if (!url) {
      setAddError("Enter a valid website address, like example.com");
      return;
    }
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

      // The document is ready: inject the shortcut forwarder and hide the
      // page's scrollbars.
      element.addEventListener("dom-ready", () => {
        element.executeJavaScript(WEBVIEW_SHORTCUTS_SCRIPT).catch(() => {});
        element.insertCSS(HIDE_SCROLLBAR_CSS).catch(() => {});
      });

      // The injected shortcut script reports through console.log. We filter
      // by prefix so normal page logs are ignored.
      element.addEventListener("console-message", ((event: ConsoleMessageEvent) => {
        if (!event.message) return;
        const shortcut = parseShortcutMessage(event.message);
        if (shortcut) {
          window.dispatchEvent(
            new KeyboardEvent("keydown", { ...shortcut, ctrlKey: true, bubbles: true, cancelable: true }),
          );
        }
      }) as EventListener);
    };
  }

  // Open an internal axiom:// page (Settings / History / Bookmarks / Downloads)
  // as the active tab's content. If the current tab is blank or already shows
  // an internal page, reuse it; otherwise open a new tab.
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

  function openPdfInTab(pdfPath: string, title?: string) {
    openPdfTab(pdfPath, title);
    setAddressQuery("axiom://pdf");
  }

  const isPdfDrop = (e: React.DragEvent) =>
    Array.from(e.dataTransfer?.files ?? []).some(
      (f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf",
    );

  const handleDrop = async (e: React.DragEvent) => {
    const pdfFiles = Array.from(e.dataTransfer?.files ?? []).filter(
      (f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf",
    );
    if (pdfFiles.length === 0) return;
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
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    }
  };

  function navigateTo(text: string) {
    const url = getSearchUrl(text);
    if (!url || !activeTab) return;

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

  function stepTab(delta: number) {
    const currentIndex = tabs.findIndex((tab) => tab.active);
    if (currentIndex < 0) return;
    const nextIndex = (currentIndex + delta + tabs.length) % tabs.length;
    selectTab(tabs[nextIndex].id);
  }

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

      if (mod && event.shiftKey && key === "t") {
        event.preventDefault();
        s.reopenClosedTab();
        return;
      }
      if (mod && !event.shiftKey && key === "t") {
        event.preventDefault();
        s.addTab();
        return;
      }
      if (mod && key === "w") {
        event.preventDefault();
        if (s.activeTab && s.tabs.length > 1) s.closeTab(s.activeTab.id);
        return;
      }
      if (mod && event.shiftKey && key === "d") {
        event.preventDefault();
        if (s.activeTab) s.duplicateTab(s.activeTab.id);
        return;
      }
      if (mod && key === "l") {
        event.preventDefault();
        addressInputRef.current?.focus();
        addressInputRef.current?.select();
        return;
      }
      if (mod && key === "h") {
        event.preventDefault();
        s.openInternalPage("history");
        return;
      }
      if (mod && key === "b") {
        event.preventDefault();
        setIsBookmarksOpen(true);
        return;
      }
      if (mod && key === "j") {
        event.preventDefault();
        s.openInternalPage("downloads");
        return;
      }
      if (mod && key === ",") {
        event.preventDefault();
        s.openInternalPage("settings");
        return;
      }
      if ((mod && key === "r") || event.key === "F5") {
        event.preventDefault();
        webviewRefs.current.get(s.activeTabId)?.reload();
        return;
      }
      if (mod && event.key === "Tab") {
        event.preventDefault();
        s.stepTab(event.shiftKey ? -1 : 1);
        return;
      }
      if (mod && /^[1-9]$/.test(event.key)) {
        event.preventDefault();
        const index = event.key === "9" ? s.tabs.length - 1 : Number(event.key) - 1;
        if (s.tabs[index]) s.selectTab(s.tabs[index].id);
        return;
      }
      if (event.altKey && event.key === "ArrowLeft") {
        event.preventDefault();
        webviewRefs.current.get(s.activeTabId)?.goBack();
        return;
      }
      if (event.altKey && event.key === "ArrowRight") {
        event.preventDefault();
        webviewRefs.current.get(s.activeTabId)?.goForward();
        return;
      }
      if (event.key === "Escape" && s.activeTab?.loading) webviewRefs.current.get(s.activeTabId)?.stop();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div
      className={`browser-window ${bgImage ? "has-bg" : ""} ${bgImage && bgIsDark ? "bg-dark" : ""} ${isDark ? "theme-dark" : ""}`}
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
        onSelectTab={(id) => {
          selectTab(id);
          setAddressQuery(tabs.find((t) => t.id === id)?.url ?? "");
        }}
        onCloseTab={(e, id) => {
          e.stopPropagation();
          closeTab(id);
        }}
        onAddTab={() => addTab()}
        onTabDragStart={(e, id) => {
          setDraggedTabId(id);
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", String(id));
        }}
        onTabDrop={(e, targetId) => {
          e.preventDefault();
          const sourceId = Number(e.dataTransfer.getData("text/plain"));
          if (sourceId && sourceId !== targetId) {
            setTabs((prev) => {
              const sourceIndex = prev.findIndex((t) => t.id === sourceId);
              const targetIndex = prev.findIndex((t) => t.id === targetId);
              const newTabs = [...prev];
              const [moved] = newTabs.splice(sourceIndex, 1);
              newTabs.splice(targetIndex, 0, moved);
              return newTabs;
            });
          }
          setDraggedTabId(null);
          setDragOverTabId(null);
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
        onToggleBookmark={() =>
          toggleBookmark(
            activeTab?.title || activeTab?.url || "",
            activeTab?.url || "",
            activeTab?.favicon,
          )
        }
        onOpenBookmarks={() => setIsBookmarksOpen(true)}
        onOpenHistory={() => openInternalPage("history")}
        onOpenSettings={() => openInternalPage("settings")}
        onOpenDownloads={() => openInternalPage("downloads")}
        downloadsActiveCount={downloadsActiveCount}
      />

      <div className={`load-progress ${activeTab?.loading ? "active" : ""}`}></div>

      <div className="browser-body">
        <div className="browser-content">
          {(() => {
            const showWebview = Boolean(activeTab?.initialUrl && !activeTab?.internalPage);
            return (
              <section className={`webview-host ${showWebview ? "visible" : ""}`}>
                {tabs
                  .filter((t) => t.initialUrl && !t.internalPage)
                  .map((tab) => (
                    <webview
                      key={tab.id}
                      ref={getWebviewRef(tab.id, tab.initialUrl!)}
                      src={tab.initialUrl}
                      webpreferences="contextIsolation=yes,nodeIntegration=no,sandbox=yes"
                      className={`browser-webview ${tab.id === activeTabId && !tab.error ? "active" : ""}`}
                    />
                  ))}
                {activeTab?.error && (
                  <div className="browser-error-page">
                    <i className="fa-solid fa-triangle-exclamation error-icon"></i>
                    <h2>This page couldn’t be loaded</h2>
                    <p>{activeTab.error}</p>
                    <button
                      className="error-retry-btn"
                      onClick={() => webviewRefs.current.get(activeTabId)?.loadURL(activeTab.url)}
                    >
                      Try again
                    </button>
                  </div>
                )}
              </section>
            );
          })()}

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
              onOpenBookmarks={() => setIsBookmarksOpen(true)}
              searchEngineId={searchEngineId}
              onSearchEngineChange={setSearchEngineId}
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
            <main className="main-content">
              <div className="landscape-bg"></div>
              <div className="greeting-section">
                <h1>
                  {greeting} <span className="sparkle-symbol">✦</span>
                </h1>
              </div>
              <form
                className="search-bar"
                onSubmit={(e) => {
                  e.preventDefault();
                  navigateTo(query);
                }}
              >
                <button
                  type="button"
                  className={`sparkle-ai-btn ${aiOpen ? "active" : ""}`}
                  onClick={() => setAiOpen(true)}
                  title="Ask Axiom AI"
                  aria-label="Ask Axiom AI"
                  aria-pressed={aiOpen}
                >
                  <h3 className="">✦</h3>
                </button>
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Ask anything or search the web..."
                />
                <button type="submit" className="icon-button submit-btn">
                  <i className="fa-solid fa-arrow-right"></i>
                </button>
              </form>
              <ShortcutsGrid
                shortcuts={shortcuts}
                onNavigate={navigateTo}
                onRemove={removeShortcut}
                onOpenAdd={() => {
                  setNewName("");
                  setNewUrl("");
                  setAddError("");
                  setAddOpen(true);
                }}
              />

              {addOpen && (
                <div className="shortcut-modal-backdrop" onMouseDown={() => setAddOpen(false)}>
                  <form
                    className="shortcut-modal"
                    onMouseDown={(e) => e.stopPropagation()}
                    onSubmit={handleAddShortcut}
                  >
                    <h3>Add shortcut</h3>
                    <label>Name</label>
                    <input value={newName} onChange={(e) => setNewName(e.target.value)} autoFocus />
                    <label>Website address</label>
                    <input
                      value={newUrl}
                      onChange={(e) => {
                        setNewUrl(e.target.value);
                        setAddError("");
                      }}
                    />
                    {addError && <p className="shortcut-error">{addError}</p>}
                    <div className="shortcut-modal-actions">
                      <button type="button" className="modal-cancel" onClick={() => setAddOpen(false)}>
                        Cancel
                      </button>
                      <button type="submit" className="modal-save">
                        <i className="fa-solid fa-plus"></i>Add shortcut
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </main>
          )}
        </div>

        {/* Bookmarks Modal */}
        <BookmarksModal
          isOpen={isBookmarksOpen}
          bookmarks={bookmarks}
          currentUrl={activeTab?.url}
          currentTitle={activeTab?.title}
          currentFavicon={activeTab?.favicon}
          isCurrentBookmarked={isBookmarked(activeTab?.url)}
          onClose={() => setIsBookmarksOpen(false)}
          onNavigate={(url) => {
            navigateTo(url);
            setIsBookmarksOpen(false);
          }}
          onToggleCurrent={() =>
            toggleBookmark(
              activeTab?.title || activeTab?.url || "",
              activeTab?.url || "",
              activeTab?.favicon,
            )
          }
          onOpenInNewTab={(url) => {
            addTab(url);
            setIsBookmarksOpen(false);
          }}
          folders={bookmarkFolders}
          onAddBookmark={addBookmark}
          onUpdateBookmark={updateBookmark}
          onMoveBookmarks={moveBookmarks}
          onRemoveBookmarks={removeBookmarks}
          onRestoreBookmarks={restoreBookmarks}
          onAddFolder={addFolder}
          onRenameFolder={renameFolder}
          onRemoveFolder={removeFolder}
          onImportBookmarks={importBookmarks}
        />

        {/* Floating Robot Mascot & AI Chat */}
        <AIChat
          isOpen={aiOpen}
          onClose={() => setAiOpen(false)}
          onOpen={() => setAiOpen(true)}
          activeUrl={activeTab?.url}
          activeTitle={activeTab?.title}
          getPageContent={async () => {
            const activeId = activeTab?.id;
            if (!activeId) return "";
            const wv = webviewRefs.current.get(activeId);
            if (!wv) return "";
            try {
              return await wv.executeJavaScript("document.body?.innerText || ''");
            } catch {
              return "";
            }
          }}
        />
      </div>
    </div>
  );
}

export default App;