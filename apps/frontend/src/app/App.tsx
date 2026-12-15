import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import AIChat from "../features/assistant/AIChat";
import { TabBar } from "../components/layout/TabBar";
import { NavigationBar } from "../components/layout/NavigationBar";
import { ShortcutsGrid } from "../components/search/ShortcutsGrid";
import { HistoryPage } from "../components/history/HistoryPage";
import { BookmarksPage } from "../components/bookmarks/BookmarksPage";
import { SettingsPage } from "../components/settings/SettingsPage";
import {
  GENERAL_STORAGE_KEYS,
  type DisplayLanguage,
  type NewTabDestination,
} from "../components/settings/generalSettings";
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
const AUTO_CLEAR_HISTORY_KEY = "axiom-auto-clear-history";
const BLOCK_NON_HTTP_KEY = "axiom-block-non-http";
const SHOW_GREETING_KEY = "axiom-show-greeting";
const SHOW_SHORTCUTS_KEY = "axiom-show-shortcuts";
const CONFIRM_QUIT_KEY = "axiom-confirm-before-quitting";
const API_URL = "http://localhost:8000";

const INTERNAL_PAGE_META: Record<InternalPageId, { title: string; url: string }> = {
  settings: { title: "Settings", url: "axiom://settings" },
  history: { title: "History", url: "axiom://history" },
  bookmarks: { title: "Bookmarks", url: "axiom://bookmarks" },
  downloads: { title: "Downloads", url: "axiom://downloads" },
  pdf: { title: "PDF", url: "axiom://pdf" },
};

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

  const { bookmarks, isBookmarked, addBookmark, removeBookmark, toggleBookmark } =
    useBookmarks();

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
  const [addressQuery, setAddressQuery] = useState(activeTab?.url ?? "");
  const addressInputRef = useRef<HTMLInputElement>(null!);

  const webviewRefs = useRef(new Map<number, ElectronWebviewElement>());

  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);
  const [aiOpen, setAiOpen] = useState(() => localStorage.getItem(AI_OPEN_KEY) !== "0");

  const [displayLanguage, setDisplayLanguage] = useState<DisplayLanguage>(() => {
    try {
      return (
        (localStorage.getItem(GENERAL_STORAGE_KEYS.displayLanguage) as DisplayLanguage) ||
        "en-US"
      );
    } catch {
      return "en-US";
    }
  });

  const [newTabDest, setNewTabDest] = useState<NewTabDestination>(() => {
    try {
      return (
        (localStorage.getItem(GENERAL_STORAGE_KEYS.newTabDest) as NewTabDestination) ||
        "browser-home"
      );
    } catch {
      return "browser-home";
    }
  });

  const [homepageUrl, setHomepageUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(GENERAL_STORAGE_KEYS.homepageUrl) || "axiom://home";
    } catch {
      return "axiom://home";
    }
  });

  const isAr = displayLanguage === "ar";
  const activeTabIdRef = useRef(activeTabId);

  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [addError, setAddError] = useState("");
  const [draggedTabId, setDraggedTabId] = useState<number | null>(null);
  const [dragOverTabId, setDragOverTabId] = useState<number | null>(null);

  const greeting = useMemo(() => {
    const h = new Date().getHours();
    if (isAr) {
      if (h >= 5 && h < 12) return "صباح الخير";
      if (h >= 12 && h < 17) return "مساء الخير";
      return "مساء النور";
    }
    if (h >= 5 && h < 12) return "Good morning";
    if (h >= 12 && h < 17) return "Good afternoon";
    return "Good evening";
  }, [isAr]);

  useEffect(() => {
    document.documentElement.dir = "ltr";
    document.documentElement.lang = isAr ? "ar" : "en";
  }, [isAr]);

  useEffect(() => {
    try {
      if (localStorage.getItem(AUTO_CLEAR_HISTORY_KEY) === "1") {
        clearHistory();
      }
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    localStorage.setItem(AI_OPEN_KEY, aiOpen ? "1" : "0");
  }, [aiOpen]);

  useEffect(() => {
    activeTabIdRef.current = activeTabId;
  }, [activeTabId]);

  useEffect(() => {
    window.electronAPI?.send?.("theme-changed", {
      isDark,
      tabBarColor,
    });
  }, [isDark, tabBarColor]);

  useEffect(() => {
    if (!aiOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAiOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [aiOpen]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const shouldConfirm = localStorage.getItem(CONFIRM_QUIT_KEY) !== "0";
      if (shouldConfirm && tabs.length > 1) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [tabs.length]);

  function openNewTabWithDestination() {
    if (newTabDest === "blank-page") {
      addTab("about:blank", isAr ? "تبويب فارغ" : "Blank Tab");
      setAddressQuery("about:blank");
      return;
    }
    if (newTabDest === "search-engine") {
      const searchHome = buildSearchUrl(searchEngineId, "").replace(/[?&]q=$/, "");
      addTab(searchHome, isAr ? "بحث" : "Search");
      setAddressQuery(searchHome);
      return;
    }
    addTab("", isAr ? "تبويب جديد" : "New Tab");
    setAddressQuery("");
  }

  function handleSelectTab(id: number) {
    selectTab(id);
    setAddressQuery(tabs.find((t) => t.id === id)?.url ?? "");
  }

  function handleCloseTab(id: number) {
    const idx = tabs.findIndex((t) => t.id === id);
    const closingActive = tabs[idx]?.active;
    closeTab(id);
    if (closingActive && tabs.length > 1) {
      const remaining = tabs.filter((t) => t.id !== id);
      const nextTab = remaining[Math.min(idx, remaining.length - 1)];
      setAddressQuery(nextTab?.url ?? "");
    }
  }

  function handleAddShortcut(e: React.FormEvent) {
    e.preventDefault();
    const url = normalizeUrl(newUrl);
    if (!url) {
      setAddError(
        isAr
          ? "أدخل عنوان موقع صحيح مثل example.com"
          : "Enter a valid website address, like example.com"
      );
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
    const isUrl = /^(https?:\/\/)?(localhost|[\w-]+(\.[\w-]+)+)(:\d+)?([/?#]\S*)?$/i.test(
      value
    );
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

      element.addEventListener("did-start-loading", () =>
        updateTab(id, { loading: true, error: undefined })
      );
      element.addEventListener("did-stop-loading", () =>
        updateTab(id, { loading: false })
      );
      element.addEventListener("page-favicon-updated", (event) => {
        const { favicons } = event as FaviconEvent;
        if (favicons?.[0]) {
          updateTab(id, { favicon: favicons[0] });
          addHistoryEntry(
            element.getTitle() || fallbackTitle,
            element.getURL() || initialUrl,
            favicons[0]
          );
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
        const blockNonHttp = localStorage.getItem(BLOCK_NON_HTTP_KEY) !== "0";
        if (blockNonHttp && !/^https?:\/\//i.test((event as NavigationEvent).url)) {
          event.preventDefault();
        }
      };
      element.addEventListener("will-navigate", allowWebNavigation);
      element.addEventListener("will-redirect", allowWebNavigation);

      element.addEventListener("dom-ready", () => {
        element.executeJavaScript(WEBVIEW_SHORTCUTS_SCRIPT).catch(() => {});
        element.insertCSS(HIDE_SCROLLBAR_CSS).catch(() => {});
      });

      element.addEventListener("console-message", ((event: ConsoleMessageEvent) => {
        if (!event.message) return;
        const shortcut = parseShortcutMessage(event.message);
        if (shortcut) {
          window.dispatchEvent(
            new KeyboardEvent("keydown", {
              ...shortcut,
              ctrlKey: true,
              bubbles: true,
              cancelable: true,
            })
          );
        }
      }) as EventListener);
    };
  }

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

  function openHomeTab() {
    if (!activeTab) {
      addTab("", isAr ? "تبويب جديد" : "New Tab");
      setAddressQuery("");
      return;
    }
    updateTab(activeTab.id, {
      title: isAr ? "تبويب جديد" : "New Tab",
      url: "",
      initialUrl: undefined,
      internalPage: undefined,
      error: undefined,
      loading: false,
    });
    setAddressQuery("");
  }

  function openPdfInTab(pdfPath: string, title?: string) {
    openPdfTab(pdfPath, title);
    setAddressQuery("axiom://pdf");
  }

  const isPdfDrop = (e: React.DragEvent) =>
    Array.from(e.dataTransfer?.files ?? []).some(
      (f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf"
    );

  const handleDrop = async (e: React.DragEvent) => {
    const pdfFiles = Array.from(e.dataTransfer?.files ?? []).filter(
      (f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf"
    );
    if (pdfFiles.length === 0) return;
    e.preventDefault();
    for (const file of pdfFiles) {
      try {
        const bytes = await file.arrayBuffer();
        const filePath = await window.electronAPI.saveDroppedPdf(file.name, bytes);
        openPdfInTab(filePath, file.name);
      } catch {
        /* ignore */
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

    const internalMatch = url.match(
      /^axiom:\/\/(settings|history|bookmarks|downloads)$/i
    );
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

    setAddressQuery(url);
    addHistoryEntry(title, url);

    if (currentWebview) currentWebview.loadURL(url).catch(console.error);
    setQuery("");
  }

  function stepTab(delta: number) {
    const currentIndex = tabs.findIndex((tab) => tab.active);
    if (currentIndex < 0) return;
    const nextIndex = (currentIndex + delta + tabs.length) % tabs.length;
    const nextTab = tabs[nextIndex];
    selectTab(nextTab.id);
    setAddressQuery(nextTab.url ?? "");
  }

  const shortcutsRef = useRef({
    reopenClosedTab,
    openNewTabWithDestination,
    handleCloseTab,
    handleSelectTab,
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
      openNewTabWithDestination,
      handleCloseTab,
      handleSelectTab,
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
        s.openNewTabWithDestination();
        return;
      }
      if (mod && key === "w") {
        event.preventDefault();
        if (s.activeTab && s.tabs.length > 1) s.handleCloseTab(s.activeTab.id);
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
        s.openInternalPage("bookmarks");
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
        const target = s.tabs[index];
        if (target) {
          s.handleSelectTab(target.id);
        }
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
      if (event.key === "Escape" && s.activeTab?.loading) {
        webviewRefs.current.get(s.activeTabId)?.stop();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const showGreeting = localStorage.getItem(SHOW_GREETING_KEY) !== "0";
  const showShortcuts = localStorage.getItem(SHOW_SHORTCUTS_KEY) !== "0";

  return (
    <div
      dir="ltr"
      className={`browser-window ${bgImage ? "has-bg" : ""} ${
        bgImage && bgIsDark ? "bg-dark" : ""
      } ${isDark ? "theme-dark" : ""}`}
      style={{
        ...(bgImage
          ? {
              backgroundImage: `url(${bgImage})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
            }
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
        onSelectTab={handleSelectTab}
        onCloseTab={(e, id) => {
          e.stopPropagation();
          handleCloseTab(id);
        }}
        onAddTab={openNewTabWithDestination}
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
        onCloseTabById={handleCloseTab}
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
            activeTab?.favicon
          )
        }
        onOpenBookmarks={() => openInternalPage("bookmarks")}
        onOpenHistory={() => openInternalPage("history")}
        onOpenSettings={() => openInternalPage("settings")}
        onOpenDownloads={() => openInternalPage("downloads")}
        downloadsActiveCount={downloadsActiveCount}
      />

      <div className={`load-progress ${activeTab?.loading ? "active" : ""}`}></div>

      <div className="browser-body" dir={isAr ? "rtl" : "ltr"}>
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
                      className={`browser-webview ${
                        tab.id === activeTabId && !tab.error ? "active" : ""
                      }`}
                    />
                  ))}
                {activeTab?.error && (
                  <div className="browser-error-page">
                    <i className="fa-solid fa-triangle-exclamation error-icon"></i>
                    <h2>This page couldn’t be loaded</h2>
                    <p>{activeTab.error}</p>
                    <button
                      className="error-retry-btn"
                      onClick={() =>
                        webviewRefs.current.get(activeTabId)?.loadURL(activeTab.url)
                      }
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
              themeMode={themeMode}
              onThemeModeChange={setThemeMode}
              isDark={isDark}
              onToggleDarkMode={() => setThemeMode(isDark ? "light" : "dark")}
              bgImage={bgImage}
              previewBackground={
                bgImage ? `url(${bgImage})` : isDark ? "#1f2024" : "#f3f4f7"
              }
              onBgChange={handleBackgroundChange}
              onResetBackground={resetBackground}
              historyCount={historyEntries.length}
              bookmarksCount={bookmarks.length}
              downloadsCount={downloads.length}
              onClearHistory={clearHistory}
              onOpenHistory={() => openInternalPage("history")}
              onOpenBookmarks={() => openInternalPage("bookmarks")}
              onOpenDownloads={() => openInternalPage("downloads")}
              onOpenHome={(targetUrl?: string) => {
                const chosen = (targetUrl ?? homepageUrl).trim();
                if (!chosen || chosen === "axiom://home") {
                  openHomeTab();
                } else {
                  navigateTo(chosen);
                }
              }}
              searchEngineId={searchEngineId}
              onSearchEngineChange={setSearchEngineId}
              aiOpen={aiOpen}
              onToggleAiOpen={setAiOpen}
              shortcuts={shortcuts}
              onNavigateShortcut={(url: string) => navigateTo(url)}
              onAddShortcut={addShortcut}
              onRemoveShortcut={removeShortcut}
              displayLanguage={displayLanguage}
              onDisplayLanguageChange={setDisplayLanguage}
              newTabDest={newTabDest}
              onNewTabDestChange={setNewTabDest}
              homepageUrl={homepageUrl}
              onHomepageUrlChange={setHomepageUrl}
            />
          )}

          {activeTab?.internalPage === "bookmarks" && (
            <BookmarksPage
              bookmarks={bookmarks}
              onNavigate={(url: string) => navigateTo(url)}
              onRemoveBookmark={removeBookmark}
              onAddBookmark={addBookmark}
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
              {showGreeting && (
                <div className="greeting-section">
                  <h1>
                    {greeting} <span className="sparkle-symbol">✦</span>
                  </h1>
                </div>
              )}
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
                  title={isAr ? "اسأل مساعد Axiom" : "Ask Axiom AI"}
                  aria-label="Ask Axiom AI"
                  aria-pressed={aiOpen}
                >
                  <h3 className="">✦</h3>
                </button>
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    isAr
                      ? "اسأل عن أي شيء أو ابحث في الويب..."
                      : "Ask anything or search the web..."
                  }
                />
                <button type="submit" className="icon-button submit-btn">
                  <i className={`fa-solid ${isAr ? "fa-arrow-left" : "fa-arrow-right"}`}></i>
                </button>
              </form>
              {showShortcuts && (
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
              )}

              {addOpen && (
                <div className="shortcut-modal-backdrop" onMouseDown={() => setAddOpen(false)}>
                  <form
                    className="shortcut-modal"
                    onMouseDown={(e) => e.stopPropagation()}
                    onSubmit={handleAddShortcut}
                  >
                    <h3>{isAr ? "إضافة اختصار" : "Add shortcut"}</h3>
                    <label>{isAr ? "الاسم" : "Name"}</label>
                    <input
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      autoFocus
                    />
                    <label>{isAr ? "عنوان الموقع" : "Website address"}</label>
                    <input
                      value={newUrl}
                      onChange={(e) => {
                        setNewUrl(e.target.value);
                        setAddError("");
                      }}
                    />
                    {addError && <p className="shortcut-error">{addError}</p>}
                    <div className="shortcut-modal-actions">
                      <button
                        type="button"
                        className="modal-cancel"
                        onClick={() => setAddOpen(false)}
                      >
                        {isAr ? "إلغاء" : "Cancel"}
                      </button>
                      <button type="submit" className="modal-save">
                        <i className="fa-solid fa-plus"></i>
                        {isAr ? "إضافة اختصار" : "Add shortcut"}
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </main>
          )}
        </div>

        <AIChat
          isOpen={aiOpen}
          onClose={() => setAiOpen(false)}
          onOpen={() => setAiOpen(true)}
          activeUrl={activeTab?.url}
          activeTitle={activeTab?.title}
          getPageContent={async () => {
            if (activeTab?.internalPage === "pdf" && activeTab?.pdfPath) {
              try {
                const res = await fetch(`${API_URL}/pdf/text`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ path: activeTab.pdfPath }),
                });
                if (res.ok) {
                  const data = await res.json();
                  return typeof data?.text === "string" ? data.text : "";
                }
              } catch {
                /* ignore */
              }
              return "";
            }
            const wv = webviewRefs.current.get(activeTabId);
            if (!wv) return "";
            try {
              const text = await wv.executeJavaScript("document.body?.innerText ?? ''");
              return typeof text === "string" ? text : "";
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