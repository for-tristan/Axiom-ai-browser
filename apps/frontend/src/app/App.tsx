import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import AIChat from "../features/assistant/AIChat";
import { TabBar } from "../components/layout/TabBar";
import { VerticalTabBar } from "../components/layout/VerticalTabBar";
import { NavigationBar } from "../components/layout/NavigationBar";
import { FindInPageBar } from "../components/search/FindInPageBar";
import { CommandPalette, type CommandActionId } from "../components/search/CommandPalette";
import { SplitPaneHeader } from "../components/split/SplitPaneHeader";
import { SplitPanePicker } from "../components/split/SplitPanePicker";
import { HistoryPage } from "../components/history/HistoryPage";
import { BookmarksPage } from "../components/bookmarks/BookmarksPage";
import { SettingsPage } from "../components/settings/SettingsPage";
import { DownloadsPanel } from "../components/downloads/DownloadsPanel";
import { PdfViewer } from "../components/pdf/PdfViewer";
import { Toast, type ToastData } from "../components/common/Toast";
import { WorkspaceModal } from "../components/workspaces/WorkspaceModal";
import { WorkspaceOverview } from "../components/workspaces/WorkspaceOverview";
import { SelectionToolbar, type SelectionToolbarAction } from "../components/webview/SelectionToolbar";
import { WebviewContextMenu, type WebviewMenuState } from "../components/webview/WebviewContextMenu";
import { ReadingModeOverlay, type ReaderArticle } from "../components/reader/ReadingModeOverlay";
import type { WebviewAudioStatePayload, WebviewContextMenuPayload } from "../types/electron";
import { useTabs } from "../hooks/useTabs";
import { useWorkspaces } from "../hooks/useWorkspaces";
import { useShortcuts } from "../hooks/useShortcuts";
import { useTheme } from "../hooks/useTheme";
import { useHistory } from "../hooks/useHistory";
import { useBookmarks } from "../hooks/useBookmarks";
import { useDownloads } from "../hooks/useDownloads";
import { useSearchEngine, buildSearchUrl } from "../hooks/useSearchEngine";
import type { InternalPageId, Tab, Workspace } from "../types/browser";
import {
  parseShortcutMessage,
  parseSelectionMessage,
  WEBVIEW_SHORTCUTS_SCRIPT,
  WEBVIEW_SELECTION_SCRIPT,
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

function safeCanGoBack(wv: ElectronWebviewElement | undefined): boolean {
  if (!wv?.canGoBack) return false;
  try {
    return wv.canGoBack();
  } catch {
    return false;
  }
}

function safeCanGoForward(wv: ElectronWebviewElement | undefined): boolean {
  if (!wv?.canGoForward) return false;
  try {
    return wv.canGoForward();
  } catch {
    return false;
  }
}

function safeStopFindInPage(wv: ElectronWebviewElement | undefined) {
  try {
    wv?.stopFindInPage?.("clearSelection");
  } catch {
    // Ignore if webview is not yet dom-ready
  }
}

function safeReloadWebview(wv: ElectronWebviewElement | undefined) {
  try {
    wv?.reload?.();
  } catch {
    // Ignore if webview is not yet dom-ready
  }
}

function safeStopWebview(wv: ElectronWebviewElement | undefined) {
  try {
    wv?.stop?.();
  } catch {
    // Ignore if webview is not yet dom-ready
  }
}

function safeGetWebContentsId(wv: ElectronWebviewElement | undefined): number | null {
  if (!wv?.getWebContentsId) return null;
  try {
    const id = wv.getWebContentsId();
    return typeof id === "number" ? id : null;
  } catch {
    return null;
  }
}

function safeSetAudioMuted(wv: ElectronWebviewElement | undefined, muted: boolean) {
  try {
    wv?.setAudioMuted?.(muted);
  } catch {
    // Ignore if webview is not yet dom-ready
  }
}

function safeIsCurrentlyAudible(wv: ElectronWebviewElement | undefined): boolean {
  if (!wv?.isCurrentlyAudible) return false;
  try {
    return Boolean(wv.isCurrentlyAudible());
  } catch {
    return false;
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
type FoundInPageEvent = Event & {
  result?: { activeMatchOrdinal: number; matches: number; finalUpdate: boolean };
};

function App() {
  const {
    workspaces,
    activeWorkspaceId,
    activeWorkspace,
    setActiveWorkspaceId,
    createWorkspace,
    updateWorkspace,
    deleteWorkspace,
    folders: tabFolders,
    createFolder: createTabFolder,
    renameFolder: renameTabFolder,
    deleteFolder: deleteTabFolder,
    toggleFolderCollapsed: toggleTabFolderCollapsed,
  } = useWorkspaces();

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
    togglePinTab,
    toggleMuteTab,
    sleepTab,
    setTabThumbnail,
    moveTabToFolder,
    clearFolderFromTabs,
    moveTabToWorkspace,
    switchWorkspace,
    reassignWorkspaceTabs,
  } = useTabs(activeWorkspaceId);

  const [workspaceModal, setWorkspaceModal] = useState<{
    open: boolean;
    mode: "create" | "edit";
    target?: Workspace;
  }>({ open: false, mode: "create" });

  const workspaceTabs = useMemo(() => {
    const inWs = tabs.filter((t) => (t.workspaceId ?? activeWorkspaceId) === activeWorkspaceId);
    const pinned = inWs.filter((t) => t.pinned);
    const regular = inWs.filter((t) => !t.pinned);
    return [...pinned, ...regular];
  }, [tabs, activeWorkspaceId]);

  const tabCountByWorkspace = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const t of tabs) {
      if (t.closing) continue;
      const wsId = t.workspaceId ?? activeWorkspaceId;
      counts[wsId] = (counts[wsId] ?? 0) + 1;
    }
    return counts;
  }, [tabs, activeWorkspaceId]);

  function handleSwitchWorkspace(id: string) {
    if (id === activeWorkspaceId) return;
    const ws = workspaces.find((w) => w.id === id);
    if (!ws) return;
    setActiveWorkspaceId(id);
    const nextTabId = switchWorkspace(id);
    const nextTab = tabs.find((t) => t.id === nextTabId);
    setAddressQuery(nextTab?.url ?? "");
    showToast(`Switched to ${ws.name}`, ws.icon);
  }

  function handleCreateWorkspaceSubmit(data: { name: string; icon: string; color: string }) {
    const created = createWorkspace(data.name, data.icon, data.color);
    setWorkspaceModal({ open: false, mode: "create" });
    setActiveWorkspaceId(created.id);
    switchWorkspace(created.id);
    setAddressQuery("");
    showToast(`Created "${created.name}" workspace`, created.icon);
  }

  function handleEditWorkspaceSubmit(data: { name: string; icon: string; color: string }) {
    if (!workspaceModal.target) return;
    updateWorkspace(workspaceModal.target.id, data);
    setWorkspaceModal({ open: false, mode: "create" });
    showToast(`Updated "${data.name}" workspace`, data.icon);
  }

  function handleDeleteWorkspace(ws: Workspace) {
    const fallbackId = deleteWorkspace(ws.id);
    if (!fallbackId) return;
    reassignWorkspaceTabs(ws.id, fallbackId);
    if (ws.id === activeWorkspaceId) {
      const nextTabId = switchWorkspace(fallbackId);
      const nextTab = tabs.find((t) => t.id === nextTabId);
      setAddressQuery(nextTab?.url ?? "");
    }
    showToast(`Deleted "${ws.name}" workspace`, "delete");
  }

  function handleDeleteFolder(folderId: string) {
    clearFolderFromTabs(folderId);
    deleteTabFolder(folderId);
    showToast("Folder removed", "folder_off");
  }

  function handleSummarizeWorkspace() {
    setAiOpen(true);
    setPendingAiPrompt({
      id: Date.now(),
      text: `Summarize the key topics and main points across all open tabs in the ${activeWorkspace.name} workspace.`,
    });
  }

  function handleSelectTabFromPalette(tabId: number) {
    const target = tabs.find((t) => t.id === tabId);
    if (!target) return;
    const wsId = target.workspaceId ?? activeWorkspaceId;
    if (wsId !== activeWorkspaceId) {
      setActiveWorkspaceId(wsId);
    }
    selectTab(tabId);
    setAddressQuery(target.url ?? "");
  }

  const workspaceWebTabs = useMemo(
    () => workspaceTabs.filter((t) => !t.closing && Boolean(t.initialUrl && !t.internalPage)),
    [workspaceTabs],
  );

  async function extractWorkspaceContent(): Promise<string> {
    const targets = workspaceWebTabs.slice(0, 5);
    if (targets.length === 0) return "";
    const parts = await Promise.all(
      targets.map(async (tab, i) => {
        const raw = await extractSingleTabContent(tab);
        const snippet = (raw || "").trim().slice(0, 3000);
        return `=== TAB ${i + 1}: ${tab.title || "Untitled"} (${tab.url || tab.initialUrl || ""}) ===\n${snippet || "(No text extracted)"}`;
      }),
    );
    return parts.join("\n\n").slice(0, 15000);
  }

  // Silent workspace keyboard shortcuts: Alt+1..9 and Ctrl+Alt+Left/Right.
  // Uses event.code for Digit1..Digit9 so shortcuts work in Arabic & English layouts.
  const workspaceShortcutRef = useRef({
    workspaces,
    activeWorkspaceId,
    handleSwitchWorkspace,
  });
  useEffect(() => {
    workspaceShortcutRef.current = {
      workspaces,
      activeWorkspaceId,
      handleSwitchWorkspace,
    };
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const { workspaces: wsList, activeWorkspaceId: currentId, handleSwitchWorkspace: switchWs } =
        workspaceShortcutRef.current;
      if (wsList.length <= 1) return;

      if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
        const m = event.code.match(/^Digit([1-9])$/);
        if (m) {
          const idx = Number(m[1]) - 1;
          const target = wsList[idx];
          if (target) {
            event.preventDefault();
            switchWs(target.id);
          }
        }
      } else if (event.ctrlKey && event.altKey && !event.metaKey && !event.shiftKey) {
        if (event.code === "ArrowRight" || event.code === "ArrowLeft") {
          event.preventDefault();
          const currentIdx = Math.max(0, wsList.findIndex((w) => w.id === currentId));
          const delta = event.code === "ArrowRight" ? 1 : -1;
          const nextIdx = (currentIdx + delta + wsList.length) % wsList.length;
          switchWs(wsList[nextIdx].id);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  const { shortcuts, addShortcut, removeShortcut } = useShortcuts();
  const {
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
    reorderFolders,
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
  const homeSearchInputRef = useRef<HTMLInputElement>(null);

  const webviewRefs = useRef(new Map<number, ElectronWebviewElement>());

  const [canGoForward, setCanGoForward] = useState(false);
  const [aiOpen, setAiOpen] = useState(() => localStorage.getItem(AI_OPEN_KEY) !== "0");
  const [pendingAiPrompt, setPendingAiPrompt] = useState<{ id: number; text: string } | null>(null);

  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [findMatchCase, setFindMatchCase] = useState(false);
  const [findResult, setFindResult] = useState({ active: 0, total: 0 });
  const findInputRef = useRef<HTMLInputElement>(null);

  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [zenMode, setZenMode] = useState(() => localStorage.getItem("axiom-zen-mode") === "1");
  const [zenTopReveal, setZenTopReveal] = useState(false);
  const [zenSidebarReveal, setZenSidebarReveal] = useState(false);

  function handleToggleZenMode() {
    setZenMode((prev) => {
      const next = !prev;
      try { localStorage.setItem("axiom-zen-mode", next ? "1" : "0"); } catch { /* ignore */ }
      if (!next) {
        setZenTopReveal(false);
        setZenSidebarReveal(false);
      }
      return next;
    });
  }
  const [selectionToolbar, setSelectionToolbar] = useState<{
    text: string;
    x: number;
    y: number;
    tabId: number;
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<WebviewMenuState | null>(null);
  const [readingArticleByTab, setReadingArticleByTab] = useState<Record<number, ReaderArticle | undefined>>({});
  const thumbnailTimerRef = useRef<number | null>(null);
  const [verticalTabs, setVerticalTabs] = useState(() => localStorage.getItem("axiom-vertical-tabs") !== "0");
  const [verticalCollapsed, setVerticalCollapsed] = useState(() => localStorage.getItem("axiom-vertical-collapsed") === "1");

  function handleToggleVerticalTabs() {
    setVerticalTabs((prev) => {
      const next = !prev;
      try { localStorage.setItem("axiom-vertical-tabs", next ? "1" : "0"); } catch { /* ignore */ }
      return next;
    });
  }

  function handleToggleVerticalCollapse() {
    setVerticalCollapsed((prev) => {
      const next = !prev;
      try { localStorage.setItem("axiom-vertical-collapsed", next ? "1" : "0"); } catch { /* ignore */ }
      return next;
    });
  }

  const [toast, setToast] = useState<ToastData | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  function showToast(message: string, icon?: string) {
    if (toastTimerRef.current != null) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), message, icon });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2000);
  }

  useEffect(() => {
    return () => {
      if (toastTimerRef.current != null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Per-tab zoom (display value: 100 = 100%). Kept per tab so switching tabs
  // and returning preserves the exact zoom level in both the webview and menu.
  const [zoomByTab, setZoomByTab] = useState<Record<number, number>>({});
  const zoomByTabRef = useRef(zoomByTab);
  const zoomLevel = zoomByTab[activeTabId] ?? 100;

  const activeTabIdRef = useRef(activeTabId);
  const tabsRef = useRef(tabs);
  useEffect(() => { tabsRef.current = tabs; }, [tabs]);
  const tabsCountRef = useRef(tabs.length);
  useEffect(() => { tabsCountRef.current = tabs.length; }, [tabs.length]);
  const selectTabRef = useRef(selectTab);
  useEffect(() => { selectTabRef.current = selectTab; }, [selectTab]);

  // Split View state: pairs of { leftId, rightId }. When rightId is null, the
  // right pane shows SplitPanePicker. Pairs survive switching to a third tab.
  const [splitPairs, setSplitPairs] = useState<Array<{ leftId: number; rightId: number | null }>>([]);
  const [splitRatio, setSplitRatio] = useState(0.5);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const splitRafRef = useRef<number | null>(null);
  const pendingSplitRatioRef = useRef(0.5);

  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [addError, setAddError] = useState("");
  const [draggedTabId, setDraggedTabId] = useState<number | null>(null);
  const [dragOverTabId, setDragOverTabId] = useState<number | null>(null);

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

  // Privacy → "Clear browsing data on quit" + General → "Confirm before quitting".
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (localStorage.getItem("axiom-confirm-quit") === "1" && tabsCountRef.current > 1) {
        e.preventDefault();
        e.returnValue = "";
      }
      if (localStorage.getItem("axiom-clear-on-quit") !== "1") return;
      try { clearHistory(); clearCompletedDownloads(); } catch { /* ignore */ }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [clearHistory, clearCompletedDownloads]);

  // Apply General → Spellcheck & Startup Behavior once on mount.
  const startupActionsRef = useRef({ reopenClosedTab, navigateTo });
  useEffect(() => { startupActionsRef.current = { reopenClosedTab, navigateTo }; });
  useEffect(() => {
    document.documentElement.spellcheck = localStorage.getItem("axiom-spellcheck") !== "0";
    const mode = localStorage.getItem("axiom-startup-mode");
    if (mode === "continue") {
      startupActionsRef.current.reopenClosedTab();
    } else if (mode === "specific") {
      const target = localStorage.getItem("axiom-startup-url")?.trim();
      if (target) startupActionsRef.current.navigateTo(target);
    }
  }, []);

  // Keep the ref in sync so the once-bound webview listeners always compare
  // against the tab that is actually active.
  useEffect(() => {
    activeTabIdRef.current = activeTabId;
  }, [activeTabId]);

  useEffect(() => {
    zoomByTabRef.current = zoomByTab;
  }, [zoomByTab]);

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

  const activeSplitPair = useMemo(() => {
    const pair = splitPairs.find((p) => p.leftId === activeTabId || p.rightId === activeTabId);
    if (!pair) return undefined;
    const left = tabs.find((t) => t.id === pair.leftId && !t.closing);
    if (!left) return undefined;
    if (pair.rightId !== null) {
      const right = tabs.find((t) => t.id === pair.rightId && !t.closing);
      if (!right) return undefined;
    }
    return pair;
  }, [splitPairs, activeTabId, tabs]);

  const leftTab = activeSplitPair ? tabs.find((t) => t.id === activeSplitPair.leftId && !t.closing) : undefined;
  const rightTab = activeSplitPair?.rightId != null ? tabs.find((t) => t.id === activeSplitPair.rightId && !t.closing) : undefined;

  const splitTabIds = useMemo(() => {
    const ids = new Set<number>();
    for (const p of splitPairs) {
      const leftOk = tabs.some((t) => t.id === p.leftId && !t.closing);
      const rightOk = p.rightId === null || tabs.some((t) => t.id === p.rightId && !t.closing);
      if (leftOk && rightOk) {
        ids.add(p.leftId);
        if (p.rightId !== null) ids.add(p.rightId);
      }
    }
    return ids;
  }, [splitPairs, tabs]);

  // Keep Back/Forward buttons synced when switching active tab or split pane.
  useEffect(() => {
    const wv = webviewRefs.current.get(activeTabId);
    setCanGoForward(safeCanGoForward(wv));
    setSelectionToolbar(null);
    setContextMenu(null);
  }, [activeTabId, activeTab?.initialUrl, activeTab?.internalPage]);

  function captureTabThumbnail(tabId: number) {
    const wv = webviewRefs.current.get(tabId);
    const wcId = safeGetWebContentsId(wv);
    if (wcId == null || !window.electronAPI?.captureWebviewThumbnail) return;
    void window.electronAPI.captureWebviewThumbnail(wcId).then((dataUrl) => {
      if (dataUrl) setTabThumbnail(tabId, dataUrl);
    });
  }

  function handleToggleMuteTab(tabId: number) {
    const nextMuted = toggleMuteTab(tabId);
    safeSetAudioMuted(webviewRefs.current.get(tabId), nextMuted);
    showToast(nextMuted ? "Tab muted" : "Tab unmuted", nextMuted ? "volume_off" : "volume_up");
  }

  function handleSleepTab(tabId: number) {
    captureTabThumbnail(tabId);
    sleepTab(tabId);
    showToast("Tab put to sleep", "bedtime");
  }

  function handleSelectionAction(action: SelectionToolbarAction, text: string) {
    setSelectionToolbar(null);
    if (action === "copy") {
      void navigator.clipboard?.writeText(text).catch(() => {});
      showToast("Copied selection", "content_copy");
      return;
    }
    const prompt =
      action === "explain"
        ? `Explain this clearly:\n\n"${text}"`
        : action === "summarize"
          ? `Summarize this concisely:\n\n"${text}"`
          : action === "translate"
            ? `Translate this to Arabic (or English if it is already Arabic):\n\n"${text}"`
            : `About this excerpt:\n\n"${text}"\n\n`;
    setAiOpen(true);
    setPendingAiPrompt({ id: Date.now(), text: prompt });
  }

  async function handleToggleReadingMode() {
    if (!activeTab || !activeTab.initialUrl || activeTab.internalPage) return;
    if (readingArticleByTab[activeTab.id]) {
      setReadingArticleByTab((prev) => ({ ...prev, [activeTab.id]: undefined }));
      return;
    }
    const wv = webviewRefs.current.get(activeTab.id);
    if (!wv) return;
    const script = `
      (function () {
        var root = document.querySelector('article, main, [role="main"]') || document.body;
        var titleEl = document.querySelector('h1') || document.querySelector('title');
        var title = (titleEl && titleEl.innerText ? titleEl.innerText : document.title || '').trim();
        var siteMeta = document.querySelector('meta[property="og:site_name"]');
        var bylineEl = document.querySelector('[rel="author"], .byline, .author');
        var blocks = [];
        var nodes = root.querySelectorAll('h2, h3, p, blockquote, pre, li');
        for (var i = 0; i < nodes.length && blocks.length < 180; i++) {
          var el = nodes[i];
          var tag = el.tagName.toLowerCase();
          var txt = (el.innerText || el.textContent || '').trim();
          if (!txt || txt.length < 2) continue;
          if ((tag === 'p' || tag === 'li') && txt.length < 12) continue;
          blocks.push({ type: tag, text: txt.slice(0, 4000) });
        }
        return {
          title: title || document.title || location.hostname,
          siteName: siteMeta ? siteMeta.content : location.hostname.replace(/^www\\./, ''),
          byline: bylineEl ? (bylineEl.innerText || '').trim().slice(0, 120) : undefined,
          url: location.href,
          blocks: blocks
        };
      })()
    `;
    try {
      const result = await wv.executeJavaScript(script) as ReaderArticle | null;
      if (result && Array.isArray(result.blocks) && result.blocks.length > 0) {
        setReadingArticleByTab((prev) => ({ ...prev, [activeTab.id]: result }));
      } else {
        showToast("Couldn't extract article for Reading Mode", "menu_book");
      }
    } catch {
      showToast("Couldn't open Reading Mode on this page", "menu_book");
    }
  }

  // Subscribe to Electron webview context-menu & audio-state IPC events.
  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.on) return;
    const offContext = api.on("webview-context-menu", (raw) => {
      const payload = raw as WebviewContextMenuPayload;
      if (!payload || typeof payload.webContentsId !== "number") return;
      let screenX = payload.x;
      let screenY = payload.y;
      for (const [, wv] of webviewRefs.current.entries()) {
        if (safeGetWebContentsId(wv) === payload.webContentsId) {
          const rect = wv.getBoundingClientRect();
          screenX = rect.left + payload.x;
          screenY = rect.top + payload.y;
          break;
        }
      }
      setSelectionToolbar(null);
      setContextMenu({
        x: screenX,
        y: screenY,
        localX: payload.x,
        localY: payload.y,
        webContentsId: payload.webContentsId,
        linkURL: payload.linkURL || "",
        srcURL: payload.srcURL || "",
        mediaType: payload.mediaType || "none",
        selectionText: payload.selectionText || "",
        pageURL: payload.pageURL || "",
      });
    });
    const offAudio = api.on("webview-audio-state", (raw) => {
      const payload = raw as WebviewAudioStatePayload;
      if (!payload || typeof payload.webContentsId !== "number") return;
      let targetTabId: number | null = null;
      for (const [tId, wv] of webviewRefs.current.entries()) {
        if (safeGetWebContentsId(wv) === payload.webContentsId) {
          targetTabId = tId;
          break;
        }
      }
      if (targetTabId != null) {
        updateTab(targetTabId, { audible: Boolean(payload.audible) });
      }
    });
    return () => {
      offContext();
      offAudio();
    };
  }, [updateTab]);

  // Auto-sleep inactive tabs after 30 minutes when enabled in Settings.
  useEffect(() => {
    const SLEEP_AFTER_MS = 30 * 60 * 1000;
    const interval = window.setInterval(() => {
      if (localStorage.getItem("axiom-tab-sleep") === "0") return;
      const now = Date.now();
      for (const t of tabsRef.current) {
        if (
          t.active ||
          t.pinned ||
          t.audible ||
          t.sleeping ||
          !t.initialUrl ||
          t.internalPage ||
          splitTabIds.has(t.id)
        ) {
          continue;
        }
        if (t.lastActiveAt && now - t.lastActiveAt >= SLEEP_AFTER_MS) {
          captureTabThumbnail(t.id);
          sleepTab(t.id);
        }
      }
    }, 60_000);
    return () => window.clearInterval(interval);
  });

  const isActiveTabOnHome = !activeTab || (!activeTab.initialUrl && !activeTab.internalPage);
  const effectiveCanGoBack = !isActiveTabOnHome;
  const effectiveCanGoForward = isActiveTabOnHome
    ? Boolean(activeTab?.homeForwardState)
    : Boolean(!activeTab?.internalPage && canGoForward);
  // closing a tab leaves the old URL in the address bar because the
  // onSelectTab handler (which updates addressQuery) doesn't fire on
  // close — closeTab switches the active tab internally.
  useEffect(() => {
    setAddressQuery(activeTab?.url ?? "");
  }, [activeTabId, activeTab?.url]);

  useEffect(() => {
    if (!aiOpen) return;
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === "Escape") setAiOpen(false); };
    document.addEventListener("keydown", onKeyDown);
  return () => document.removeEventListener("keydown", onKeyDown);
  }, [aiOpen]);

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
    let boundElement: ElectronWebviewElement | null = null;
    const isParkedAtHome = () => {
      const t = tabsRef.current.find((x) => x.id === id);
      return Boolean(t && !t.initialUrl && t.homeForwardState);
    };
    return (element: ElectronWebviewElement | null) => {
      if (!element) {
        if (boundElement && webviewRefs.current.get(id) === boundElement) {
          webviewRefs.current.delete(id);
        }
        return;
      }
      boundElement = element;
      webviewRefs.current.set(id, element);
      if (element.dataset.axiomBound === "1") return;
      element.dataset.axiomBound = "1";

      element.addEventListener("did-start-loading", () => {
        if (isParkedAtHome()) return;
        updateTab(id, { loading: true, error: undefined });
      });
      element.addEventListener("did-stop-loading", () => {
        if (activeTabIdRef.current === id && !isParkedAtHome()) {
          setCanGoForward(safeCanGoForward(element));
          if (thumbnailTimerRef.current != null) window.clearTimeout(thumbnailTimerRef.current);
          thumbnailTimerRef.current = window.setTimeout(() => {
            thumbnailTimerRef.current = null;
            captureTabThumbnail(id);
          }, 700);
        }
        if (isParkedAtHome()) return;
        updateTab(id, { loading: false });
      });
      element.addEventListener("page-favicon-updated", (event) => {
        const { favicons } = event as FaviconEvent;
        if (favicons?.[0]) {
          if (isParkedAtHome()) {
            setTabs((prev) =>
              prev.map((t) =>
                t.id === id && t.homeForwardState
                  ? { ...t, homeForwardState: { ...t.homeForwardState, favicon: favicons[0] } }
                  : t,
              ),
            );
            return;
          }
          updateTab(id, { favicon: favicons[0] });
          addHistoryEntry(element.getTitle() || fallbackTitle, element.getURL() || initialUrl, favicons[0]);
        }
      });

      const updateNavigation = (event: Event) => {
        const { url } = event as NavigationEvent;
        if (isParkedAtHome()) {
          setTabs((prev) =>
            prev.map((t) =>
              t.id === id && t.homeForwardState
                ? { ...t, homeForwardState: { ...t.homeForwardState, url, error: undefined } }
                : t,
            ),
          );
          return;
        }
        if (activeTabIdRef.current === id) {
          setAddressQuery(url);
          setCanGoForward(safeCanGoForward(element));
        }
        updateTab(id, { url, error: undefined });
        addHistoryEntry(element.getTitle() || fallbackTitle, url);
      };

      element.addEventListener("did-navigate", (event) => {
        if (!isParkedAtHome()) updateTab(id, { audible: false });
        updateNavigation(event);
      });
      element.addEventListener("did-navigate-in-page", updateNavigation);
      element.addEventListener("media-started-playing", () => {
        if (isParkedAtHome()) return;
        updateTab(id, { audible: true });
      });
      element.addEventListener("media-paused", () => {
        if (isParkedAtHome()) return;
        window.setTimeout(() => {
          updateTab(id, { audible: safeIsCurrentlyAudible(element) });
        }, 150);
      });
      element.addEventListener("page-title-updated", (event) => {
        const e = event as PageTitleEvent;
        const newTitle = e.title.trim() || fallbackTitle;
        if (isParkedAtHome()) {
          setTabs((prev) =>
            prev.map((t) =>
              t.id === id && t.homeForwardState
                ? { ...t, homeForwardState: { ...t.homeForwardState, title: newTitle } }
                : t,
            ),
          );
          return;
        }
        updateTab(id, { title: newTitle });
        addHistoryEntry(newTitle, element.getURL() || initialUrl);
      });
      element.addEventListener("did-fail-load", (event) => {
        const e = event as LoadFailureEvent;
        if (!e.isMainFrame || e.errorCode === -3) return;
        const message = describeLoadError(e.errorDescription);
        if (isParkedAtHome()) {
          setTabs((prev) =>
            prev.map((t) =>
              t.id === id && t.homeForwardState
                ? { ...t, homeForwardState: { ...t.homeForwardState, error: message } }
                : t,
            ),
          );
          return;
        }
        updateTab(id, { error: message });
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
        element.executeJavaScript(WEBVIEW_SELECTION_SCRIPT).catch(() => {});
        // Hide the page's scrollbars so loaded sites render without the
        // browser scrollbar gutter (matches the app's chrome-less feel).
        element.insertCSS(HIDE_SCROLLBAR_CSS).catch(() => {});
        const savedZoom = zoomByTabRef.current[id] ?? 100;
        if (savedZoom !== 100) {
          element.setZoomFactor?.(savedZoom / 100);
        }
        const currentTab = tabsRef.current.find((t) => t.id === id);
        if (currentTab?.muted) safeSetAudioMuted(element, true);
        if (activeTabIdRef.current === id && !isParkedAtHome()) {
          setCanGoForward(safeCanGoForward(element));
        }
      });

      // The injected shortcut & selection scripts report through console.log.
      element.addEventListener("console-message", ((event: ConsoleMessageEvent) => {
        if (!event.message) return;
        const shortcut = parseShortcutMessage(event.message);
        if (shortcut) {
          window.dispatchEvent(new KeyboardEvent("keydown", { ...shortcut, bubbles: true, cancelable: true }));
          return;
        }
        const sel = parseSelectionMessage(event.message);
        if (sel && activeTabIdRef.current === id) {
          if (sel.clear === true) {
            setSelectionToolbar(null);
          } else {
            const rect = element.getBoundingClientRect();
            setSelectionToolbar({
              text: sel.payload.text,
              x: rect.left + sel.payload.x,
              y: rect.top + sel.payload.y,
              tabId: id,
            });
          }
        }
      }) as EventListener);

      element.addEventListener("found-in-page", ((event: FoundInPageEvent) => {
        if (activeTabIdRef.current !== id || !event.result) return;
        setFindResult({
          active: event.result.activeMatchOrdinal,
          total: event.result.matches,
        });
      }) as EventListener);

      element.addEventListener("focus", () => {
        if (activeTabIdRef.current !== id) {
          selectTabRef.current(id);
        }
      });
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
        mountedWebviewUrl: undefined,
        homeForwardState: undefined,
        pdfPath: undefined,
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
    const hadParkedWebview = !activeTab.initialUrl && Boolean(activeTab.mountedWebviewUrl);
    const nextInstanceId = hadParkedWebview
      ? (activeTab.webviewInstanceId ?? 0) + 1
      : (activeTab.webviewInstanceId ?? 0);
    const nextSeedUrl = activeTab.initialUrl ?? url;

    updateTab(activeId, {
      title: activeTab.initialUrl ? activeTab.title : title,
      url,
      initialUrl: nextSeedUrl,
      mountedWebviewUrl: nextSeedUrl,
      webviewInstanceId: nextInstanceId,
      homeForwardState: undefined,
      internalPage: undefined,
      pdfPath: undefined,
      error: undefined,
    });

    addHistoryEntry(title, url);
    setAddressQuery(url);

    if (!hadParkedWebview && activeTab.initialUrl && currentWebview) {
      currentWebview.loadURL(url).catch(console.error);
    }
    setQuery("");
  }

  function transitionTabToHome(tab: Tab) {
    if (!tab.initialUrl && !tab.internalPage) return;
    if (tab.initialUrl && !tab.internalPage) captureTabThumbnail(tab.id);
    setReadingArticleByTab((prev) => ({ ...prev, [tab.id]: undefined }));
    updateTab(tab.id, {
      homeForwardState: {
        title: tab.title,
        url: tab.url || tab.initialUrl || "",
        initialUrl: tab.initialUrl,
        favicon: tab.favicon,
        internalPage: tab.internalPage,
        pdfPath: tab.pdfPath,
        error: tab.error,
      },
      mountedWebviewUrl: tab.mountedWebviewUrl ?? tab.initialUrl,
      initialUrl: undefined,
      internalPage: undefined,
      pdfPath: undefined,
      url: "",
      title: "New Tab",
      favicon: undefined,
      loading: false,
      error: undefined,
    });
    if (tab.id === activeTabIdRef.current) {
      setAddressQuery("");
      if (findOpen) handleFindClose();
    }
  }

  function handleGoBack() {
    if (!activeTab) return;
    if (!activeTab.initialUrl && !activeTab.internalPage) return;
    const wv = webviewRefs.current.get(activeTab.id);
    if (activeTab.initialUrl && !activeTab.internalPage && safeCanGoBack(wv)) {
      try {
        wv!.goBack();
        return;
      } catch {
        // Fall through to Homepage if webview is not ready
      }
    }
    transitionTabToHome(activeTab);
  }

  function handleGoForward() {
    if (!activeTab) return;
    const onHome = !activeTab.initialUrl && !activeTab.internalPage;
    if (onHome) {
      const fwd = activeTab.homeForwardState;
      if (!fwd) return;
      updateTab(activeTab.id, {
        title: fwd.title,
        url: fwd.url,
        initialUrl: fwd.initialUrl,
        favicon: fwd.favicon,
        internalPage: fwd.internalPage,
        pdfPath: fwd.pdfPath,
        error: fwd.error,
        loading: false,
        homeForwardState: undefined,
      });
      setAddressQuery(fwd.url);
      const wv = webviewRefs.current.get(activeTab.id);
      setCanGoForward(safeCanGoForward(wv));
      return;
    }
    const wv = webviewRefs.current.get(activeTab.id);
    if (activeTab.initialUrl && !activeTab.internalPage && safeCanGoForward(wv)) {
      try {
        wv!.goForward();
      } catch {
        // Ignore if webview is not yet dom-ready
      }
    }
  }

  function handleGoHome() {
    if (!activeTab) return;
    const configured = (localStorage.getItem("axiom-homepage-url") ?? "axiom://home").trim();
    if (!configured || /^(axiom|browser):\/\/home$/i.test(configured)) {
      transitionTabToHome(activeTab);
      return;
    }
    navigateTo(configured);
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
    showToast("Browsing data cleared", "delete_sweep");
  }

  function handleToggleBookmark(title: string, url: string, favicon?: string) {
    if (!url || !/^https?:\/\//i.test(url)) return;
    const existed = isBookmarked(url);
    toggleBookmark(title, url, favicon);
    showToast(existed ? "Removed from bookmarks" : "Bookmarked", existed ? "bookmark_remove" : "bookmark_added");
  }

  // Zoom the active webview. setZoomFactor keeps the page zoom; zoomByTab
  // keeps the per-tab percentage synced with the menu and shortcuts. Clamped to 25–500%.
  function applyZoomDelta(delta: number | "reset") {
    const tabId = activeTabIdRef.current;
    const current = zoomByTabRef.current[tabId] ?? 100;
    const next = delta === "reset" ? 100 : Math.max(25, Math.min(500, current + delta));
    webviewRefs.current.get(tabId)?.setZoomFactor?.(next / 100);
    setZoomByTab((prev) => ({ ...prev, [tabId]: next }));
    if (delta === "reset") {
      showToast("Zoom reset to 100%", "center_focus_strong");
    } else {
      showToast(`Zoom ${next}%`, delta > 0 ? "zoom_in" : "zoom_out");
    }
  }
  function handleZoomIn() { applyZoomDelta(10); }
  function handleZoomOut() { applyZoomDelta(-10); }
  function handleZoomReset() { applyZoomDelta("reset"); }

  const applyZoomDeltaRef = useRef(applyZoomDelta);
  useEffect(() => {
    applyZoomDeltaRef.current = applyZoomDelta;
  });

  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.on) return;
    return api.on("webview-zoom", (action) => {
      if (action === "in") applyZoomDeltaRef.current(10);
      else if (action === "out") applyZoomDeltaRef.current(-10);
      else if (action === "reset") applyZoomDeltaRef.current("reset");
    });
  }, []);

  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.on) return;
    return api.on("toggle-command-palette", () => {
      setCommandPaletteOpen((v) => !v);
    });
  }, []);

  function handleToggleSplitView() {
    if (activeSplitPair) {
      setSplitPairs((prev) => prev.filter((p) => p !== activeSplitPair));
      return;
    }
    setSplitPairs((prev) => [...prev, { leftId: activeTabId, rightId: null }]);
  }

  function handleSplitWithTab(targetId: number) {
    if (targetId === activeTabId) {
      if (!activeSplitPair) {
        setSplitPairs((prev) => [...prev, { leftId: activeTabId, rightId: null }]);
      }
      return;
    }
    setSplitPairs((prev) => [
      ...prev.filter((p) => p.leftId !== activeTabId && p.rightId !== activeTabId && p.leftId !== targetId && p.rightId !== targetId),
      { leftId: activeTabId, rightId: targetId },
    ]);
    selectTab(targetId);
  }

  function handlePickSplitTab(tabId: number) {
    if (!activeSplitPair) return;
    setSplitPairs((prev) =>
      prev
        .filter((p) => p === activeSplitPair || (p.leftId !== tabId && p.rightId !== tabId))
        .map((p) => (p === activeSplitPair ? { ...p, rightId: tabId } : p)),
    );
    selectTab(tabId);
  }

  function handlePickSplitUrl(input: string) {
    if (!activeSplitPair) return;
    const url = getSearchUrl(input);
    if (!url) return;
    const leftId = activeSplitPair.leftId;
    const newId = addTab(url, hostnameOf(url));
    setSplitPairs((prev) =>
      prev.map((p) => (p.leftId === leftId && p.rightId === null ? { ...p, rightId: newId } : p)),
    );
  }

  function handleSwapSplitPanes() {
    if (!activeSplitPair || activeSplitPair.rightId === null) return;
    setSplitPairs((prev) =>
      prev.map((p) => (p === activeSplitPair ? { leftId: p.rightId!, rightId: p.leftId } : p)),
    );
  }

  function handleExitSplitToTab(keepTabId: number) {
    if (!activeSplitPair) return;
    setSplitPairs((prev) => prev.filter((p) => p !== activeSplitPair));
    selectTab(keepTabId);
  }

  function handleCloseSplitPane(side: "left" | "right") {
    if (!activeSplitPair) return;
    if (side === "right" && activeSplitPair.rightId === null) {
      setSplitPairs((prev) => prev.filter((p) => p !== activeSplitPair));
      return;
    }
    const closingId = side === "left" ? activeSplitPair.leftId : activeSplitPair.rightId!;
    const survivingId = side === "left" ? activeSplitPair.rightId : activeSplitPair.leftId;
    setSplitPairs((prev) => prev.filter((p) => p !== activeSplitPair));
    if (survivingId != null) selectTab(survivingId);
    if (tabs.length > 1) closeTab(closingId);
  }

  function handleSplitDividerPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    const divider = e.currentTarget;
    divider.setPointerCapture(e.pointerId);
    setIsDraggingSplit(true);

    const onMove = (ev: PointerEvent) => {
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const raw = (ev.clientX - rect.left) / rect.width;
      pendingSplitRatioRef.current = Math.max(0.25, Math.min(0.75, raw));
      if (splitRafRef.current == null) {
        splitRafRef.current = requestAnimationFrame(() => {
          splitRafRef.current = null;
          setSplitRatio(pendingSplitRatioRef.current);
        });
      }
    };

    const onUp = (ev: PointerEvent) => {
      if (splitRafRef.current != null) {
        cancelAnimationFrame(splitRafRef.current);
        splitRafRef.current = null;
      }
      setSplitRatio(pendingSplitRatioRef.current);
      setIsDraggingSplit(false);
      divider.removeEventListener("pointermove", onMove);
      divider.removeEventListener("pointerup", onUp);
      divider.removeEventListener("pointercancel", onUp);
      try { divider.releasePointerCapture(ev.pointerId); } catch { /* ignore */ }
    };

    divider.addEventListener("pointermove", onMove);
    divider.addEventListener("pointerup", onUp);
    divider.addEventListener("pointercancel", onUp);
  }

  // Print the active page through the page's own window.print().
  function handlePrint() {
    webviewRefs.current.get(activeTabId)?.executeJavaScript?.("window.print()").catch(() => {});
  }

  function handleFindInPage() {
    if (!activeTab?.initialUrl || activeTab.internalPage) return;
    setFindOpen(true);
    requestAnimationFrame(() => {
      findInputRef.current?.focus();
      findInputRef.current?.select();
    });
  }

  function handleFindClose() {
    setFindOpen(false);
    setFindResult({ active: 0, total: 0 });
    safeStopFindInPage(webviewRefs.current.get(activeTabIdRef.current));
  }

  function handleFindNext(forward: boolean) {
    if (!findQuery.trim()) return;
    webviewRefs.current.get(activeTabIdRef.current)?.findInPage?.(findQuery, {
      forward,
      findNext: true,
      matchCase: findMatchCase,
    });
  }

  useEffect(() => {
    if (!findOpen) return;
    const wv = webviewRefs.current.get(activeTabId);
    if (!wv) return;
    if (!findQuery.trim()) {
      safeStopFindInPage(wv);
      queueMicrotask(() => setFindResult({ active: 0, total: 0 }));
      return;
    }
    wv.findInPage?.(findQuery, {
      forward: true,
      findNext: false,
      matchCase: findMatchCase,
    });
  }, [findOpen, findQuery, findMatchCase, activeTabId]);

  const prevFindTabIdRef = useRef(activeTabId);
  useEffect(() => {
    if (prevFindTabIdRef.current !== activeTabId) {
      safeStopFindInPage(webviewRefs.current.get(prevFindTabIdRef.current));
      prevFindTabIdRef.current = activeTabId;
      setFindOpen(false);
      setFindResult({ active: 0, total: 0 });
    }
  }, [activeTabId]);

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
    toggleBookmark: handleToggleBookmark,
    handleNewWindow,
    handleNewIncognitoWindow,
    handlePrint,
    handleClearBrowsingData,
    handleZoomIn,
    handleZoomOut,
    handleZoomReset,
    handleFindInPage,
    handleFindClose,
    findOpen,
    handleToggleSplitView,
    handleGoBack,
    handleGoForward,
    commandPaletteOpen,
    toggleCommandPalette: () => setCommandPaletteOpen((v) => !v),
    closeCommandPalette: () => setCommandPaletteOpen(false),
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
      toggleBookmark: handleToggleBookmark,
      handleNewWindow,
      handleNewIncognitoWindow,
      handlePrint,
      handleClearBrowsingData,
      handleZoomIn,
      handleZoomOut,
      handleZoomReset,
      handleFindInPage,
      handleFindClose,
      findOpen,
      handleToggleSplitView,
      handleGoBack,
      handleGoForward,
      commandPaletteOpen,
      toggleCommandPalette: () => setCommandPaletteOpen((v) => !v),
      closeCommandPalette: () => setCommandPaletteOpen(false),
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
      if (mod && !event.shiftKey && key === "d") {
        event.preventDefault();
        if (s.activeTab?.url && /^https?:\/\//i.test(s.activeTab.url)) {
          s.toggleBookmark(s.activeTab.title || s.activeTab.url, s.activeTab.url, s.activeTab.favicon);
        }
        return;
      }
      if (mod && event.shiftKey && key === "n") { event.preventDefault(); s.handleNewIncognitoWindow(); return; }
      if (mod && !event.shiftKey && key === "n") { event.preventDefault(); s.handleNewWindow(); return; }
      if (mod && event.shiftKey && (key === "p" || event.code === "KeyP")) { event.preventDefault(); s.toggleCommandPalette(); return; }
      if (mod && !event.shiftKey && key === "p") { event.preventDefault(); s.handlePrint(); return; }
      if (mod && key === "f") { event.preventDefault(); s.handleFindInPage(); return; }
      if (mod && event.key === "\\") { event.preventDefault(); s.handleToggleSplitView(); return; }
      if (mod && event.shiftKey && (key === "delete" || key === "backspace")) { event.preventDefault(); void s.handleClearBrowsingData(); return; }
      if (mod && (key === "=" || key === "+")) { event.preventDefault(); s.handleZoomIn(); return; }
      if (mod && (key === "-" || key === "_")) { event.preventDefault(); s.handleZoomOut(); return; }
      if (mod && key === "0") { event.preventDefault(); s.handleZoomReset(); return; }
      if (mod && key === "k") {
        event.preventDefault();
        const isHome = !s.activeTab?.initialUrl && !s.activeTab?.internalPage;
        if (isHome && homeSearchInputRef.current) {
          homeSearchInputRef.current.focus();
          homeSearchInputRef.current.select();
        } else {
          setAiOpen(true);
        }
        return;
      }
      if (mod && key === "l") { event.preventDefault(); addressInputRef.current?.focus(); addressInputRef.current?.select(); return; }
      if (mod && key === "h") { event.preventDefault(); s.openInternalPage("history"); return; }
      if (mod && key === "b") { event.preventDefault(); s.openInternalPage("bookmarks"); return; }
      if (mod && key === "j") { event.preventDefault(); s.openInternalPage("downloads"); return; }
      if (mod && key === ",") { event.preventDefault(); s.openInternalPage("settings"); return; }
      if ((mod && key === "r") || event.key === "F5") {
        event.preventDefault();
        if (s.activeTab?.initialUrl && !s.activeTab.internalPage) {
          safeReloadWebview(webviewRefs.current.get(s.activeTabId));
        }
        return;
      }
      if (mod && event.key === "Tab") { event.preventDefault(); s.stepTab(event.shiftKey ? -1 : 1); return; }
      if (mod && /^[1-9]$/.test(event.key)) {
        event.preventDefault();
        const index = event.key === "9" ? s.tabs.length - 1 : Number(event.key) - 1;
        if (s.tabs[index]) s.selectTab(s.tabs[index].id);
        return;
      }
      if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.key === "ArrowLeft") {
        event.preventDefault();
        s.handleGoBack();
        return;
      }
      if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.key === "ArrowRight") {
        event.preventDefault();
        s.handleGoForward();
        return;
      }
      if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && key === "z") {
        event.preventDefault();
        setZenMode((prev) => {
          const next = !prev;
          try { localStorage.setItem("axiom-zen-mode", next ? "1" : "0"); } catch { /* ignore */ }
          if (!next) {
            setZenTopReveal(false);
            setZenSidebarReveal(false);
          }
          return next;
        });
        return;
      }
      if (event.key === "Escape") {
        if (s.commandPaletteOpen) { event.preventDefault(); s.closeCommandPalette(); return; }
        if (s.findOpen) { event.preventDefault(); s.handleFindClose(); return; }
        if (s.activeTab?.loading) safeStopWebview(webviewRefs.current.get(s.activeTabId));
      }
    };

    window.addEventListener("keydown", onKeyDown);
  return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function handleOpenHomepage(url: string) {
    const trimmed = url.trim();
    if (!trimmed || /^(axiom|browser):\/\/home$/i.test(trimmed)) {
      addTab();
      return;
    }
    navigateTo(trimmed);
  }

  function retryTabLoad(tabId: number, url: string) {
    webviewRefs.current.get(tabId)?.loadURL(url);
  }

  function renderNonWebviewContent(tab: Tab) {
    if (tab.error) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center gap-gutter-md px-gutter-xl text-center bg-surface pointer-events-auto">
          <span className="material-symbols-outlined text-[40px] text-on-surface-variant" aria-hidden="true">error</span>
          <h2 className="font-headline text-headline-md text-on-surface">This page couldn’t be loaded</h2>
          <p className="font-body text-body-md text-on-surface-variant max-w-md">{tab.error}</p>
          <button
            className="inline-flex items-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded-md bg-primary text-on-primary font-label text-label-md hover:bg-primary-70 transition-colors duration-hover-shift"
            onClick={() => retryTabLoad(tab.id, tab.url)}
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">refresh</span>
            Try again
          </button>
        </div>
      );
    }

    if (tab.internalPage === "settings") {
      return (
        <SettingsPage
          isDark={isDark}
          onToggleDarkMode={() => setThemeMode(isDark ? "light" : "dark")}
          bgImage={bgImage}
          previewBackground={bgImage ? `url(${bgImage})` : isDark ? "#1f2024" : "#f3f4f7"}
          onBgChange={handleBackgroundChange}
          onResetBackground={resetBackground}
          searchEngineId={searchEngineId}
          onSearchEngineChange={setSearchEngineId}
          downloadsCount={downloads.length}
          onClearBrowsingData={handleClearBrowsingData}
          onClearCompletedDownloads={clearCompletedDownloads}
          onOpenHomepage={handleOpenHomepage}
          verticalTabs={verticalTabs}
          onToggleVerticalTabs={handleToggleVerticalTabs}
          zenMode={zenMode}
          onToggleZenMode={handleToggleZenMode}
        />
      );
    }

    if (tab.internalPage === "bookmarks") {
      return (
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
          onReorderFolders={reorderFolders}
        />
      );
    }

    if (tab.internalPage === "history") {
      return (
        <HistoryPage
          entries={historyEntries}
          onOpen={(url: string) => navigateTo(url)}
          onRemove={removeHistoryEntries}
          onClearAll={clearHistory}
        />
      );
    }

    if (tab.internalPage === "downloads") {
      return (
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
      );
    }

    if (tab.internalPage === "pdf" && tab.pdfPath) {
      return <PdfViewer pdfPath={tab.pdfPath} title={tab.title} />;
    }

    return (
      <WorkspaceOverview
        key={activeWorkspaceId}
        activeWorkspace={activeWorkspace}
        workspaceTabs={workspaceTabs}
        folders={tabFolders}
        query={query}
        onQueryChange={setQuery}
        homeSearchInputRef={homeSearchInputRef}
        searchEngineId={searchEngineId}
        onSearchEngineChange={setSearchEngineId}
        isDark={isDark}
        onSearch={navigateTo}
        onAskAI={(prompt) => {
          setAiOpen(true);
          setPendingAiPrompt({ id: Date.now(), text: prompt });
          setQuery("");
        }}
        onNavigate={navigateTo}
        onSelectTab={(id) => {
          selectTab(id);
          setAddressQuery(tabs.find((t) => t.id === id)?.url ?? "");
        }}
        onCloseTab={(id) => closeTab(id)}
        onTogglePinTab={togglePinTab}
        onEditWorkspace={(ws) => setWorkspaceModal({ open: true, mode: "edit", target: ws })}
        onSummarizeWorkspace={handleSummarizeWorkspace}
        shortcuts={shortcuts}
        onRemoveShortcut={removeShortcut}
        onOpenAddShortcut={() => {
          setNewName("");
          setNewUrl("");
          setAddError("");
          setAddOpen(true);
        }}
        bookmarks={bookmarks}
      />
    );
  }

  async function extractSingleTabContent(tab: Tab | undefined): Promise<string> {
    if (!tab) return "";
    if (tab.internalPage === "pdf" && tab.pdfPath) {
      try {
        const bytes = await window.electronAPI.readPdfBytes(tab.pdfPath);
        const blob = new Blob([bytes as ArrayBuffer], { type: "application/pdf" });
        const form = new FormData();
        form.append("file", blob, tab.pdfPath.replace(/^.*[\\/]/, "") || "document.pdf");
        const res = await fetch(`${API_URL}/pdf/text`, { method: "POST", body: form });
        if (!res.ok) return "";
        const data = await res.json();
        return typeof data.text === "string" ? data.text : "";
      } catch {
        return "";
      }
    }

    const webview = webviewRefs.current.get(tab.id);
    if (!webview) return "";
    const script = `
      (function() {
        var selectors = [
          '#mw-content-text', '#content', 'article', 'main', '[role="main"]',
          '.post-content', '.entry-content', '.article-content', '#main-content', '.main-content'
        ];
        var el = null;
        for (var i = 0; i < selectors.length; i++) {
          el = document.querySelector(selectors[i]);
          if (el && el.innerText && el.innerText.trim().length > 200) break;
          el = null;
        }
        if (!el) {
          el = document.body.cloneNode(true);
          var remove = el.querySelectorAll('script, style, noscript, nav, footer, header, aside, form, button, svg, iframe, canvas, .sidebar, .menu, .navigation, .ad, .advertisement, .cookie, .popup, .modal, .related, .comments');
          remove.forEach(function(n) { n.remove(); });
        }
        var text = (el.innerText || el.textContent || '').trim();
        return text.replace(/\\n{3,}/g, '\\n\\n');
      })()
    `;
    try {
      if (webview.isLoading && webview.isLoading()) return "";
      const result = await Promise.race([
        webview.executeJavaScript(script),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
      ]);
      return typeof result === "string" ? result : "";
    } catch {
      return "";
    }
  }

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
      {zenMode && (
        <div
          aria-hidden="true"
          className="fixed top-0 left-0 right-0 h-2 z-50"
          onMouseEnter={() => setZenTopReveal(true)}
        />
      )}

      <div
        onMouseLeave={() => { if (zenMode) setZenTopReveal(false); }}
        className={
          zenMode
            ? `fixed top-0 left-0 right-0 z-50 shadow-2xl transition-transform duration-200 ${
                zenTopReveal ? "translate-y-0" : "-translate-y-full pointer-events-none"
              }`
            : ""
        }
      >
      <TabBar
        tabs={workspaceTabs}
        activeTabId={activeTabId}
        draggedTabId={draggedTabId}
        dragOverTabId={dragOverTabId}
        onSelectTab={(id) => {
          if (activeTab?.initialUrl && !activeTab.internalPage && id !== activeTabId) {
            captureTabThumbnail(activeTabId);
          }
          selectTab(id);
          setAddressQuery(tabs.find(t => t.id === id)?.url ?? "");
        }}
        onCloseTab={(e, id) => { e.stopPropagation(); closeTab(id); }}
        onAddTab={() => addTab()}
        onTabDragStart={(e, id) => {
          setDraggedTabId(id);
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("application/x-axiom-tab-id", String(id));
          e.dataTransfer.setData("text/plain", String(id));
        }}
        onTabDrop={(e, targetId) => {
          e.preventDefault();
          const raw = e.dataTransfer.getData("application/x-axiom-tab-id") || e.dataTransfer.getData("text/plain");
          const sourceId = Number(raw);
          if (sourceId && sourceId !== targetId) {
            setTabs(prev => {
              const sourceIndex = prev.findIndex(t => t.id === sourceId);
              const targetIndex = prev.findIndex(t => t.id === targetId);
              if (sourceIndex < 0 || targetIndex < 0) return prev;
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
        onTogglePinTab={togglePinTab}
        onToggleMuteTab={handleToggleMuteTab}
        onSleepTab={handleSleepTab}
        folders={tabFolders}
        onMoveTabToFolder={moveTabToFolder}
        onMoveTabToWorkspace={(tabId, wsId) => {
          moveTabToWorkspace(tabId, wsId);
          const ws = workspaces.find((w) => w.id === wsId);
          if (ws) showToast(`Moved tab to ${ws.name}`, ws.icon);
        }}
        workspaces={workspaces}
        activeWorkspace={activeWorkspace}
        tabCountByWorkspace={tabCountByWorkspace}
        onSelectWorkspace={handleSwitchWorkspace}
        onCreateWorkspace={() => setWorkspaceModal({ open: true, mode: "create" })}
        onEditWorkspace={(ws) => setWorkspaceModal({ open: true, mode: "edit", target: ws })}
        onDeleteWorkspace={handleDeleteWorkspace}
        splitTabIds={splitTabIds}
        onSplitTab={handleSplitWithTab}
        verticalTabs={verticalTabs}
        onToggleVerticalTabs={handleToggleVerticalTabs}
      />

      <NavigationBar
        activeTab={activeTab}
        canGoBack={effectiveCanGoBack}
        canGoForward={effectiveCanGoForward}
        addressQuery={addressQuery}
        aiOpen={aiOpen}
        isCurrentBookmarked={isBookmarked(activeTab?.url)}
        addressInputRef={addressInputRef}
        history={historyEntries}
        bookmarks={bookmarks}
        shortcuts={shortcuts}
        searchEngineId={searchEngineId}
        onBack={handleGoBack}
        onForward={handleGoForward}
        onReload={() => {
          if (activeTab?.initialUrl && !activeTab.internalPage) {
            safeReloadWebview(webviewRefs.current.get(activeTabId));
          }
        }}
        onStop={() => safeStopWebview(webviewRefs.current.get(activeTabId))}
        onHome={handleGoHome}
        isOnHome={isActiveTabOnHome}
        onAddressSearch={(text) => navigateTo(text ?? addressQuery)}
        setAddressQuery={setAddressQuery}
        setAiOpen={setAiOpen}
        onToggleBookmark={() => handleToggleBookmark(activeTab?.title || activeTab?.url || '', activeTab?.url || '', activeTab?.favicon)}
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
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        isSplitView={Boolean(activeSplitPair)}
        onToggleSplitView={handleToggleSplitView}
        canReadingMode={Boolean(activeTab?.initialUrl && !activeTab?.internalPage)}
        isReadingMode={Boolean(readingArticleByTab[activeTabId])}
        onToggleReadingMode={() => void handleToggleReadingMode()}
        unifiedTopBar={verticalTabs}
        sidebarCollapsed={verticalCollapsed}
        onToggleSidebarCollapse={handleToggleVerticalCollapse}
        onSwitchToTopTabs={handleToggleVerticalTabs}
        workspaceColor={activeWorkspace.color}
      />
      </div>

      <div className={`h-[1.5px] w-full bg-transparent overflow-hidden relative transition-opacity duration-focus-glow ${activeTab?.loading ? "opacity-100" : "opacity-0"}`}>
        {activeTab?.loading && <div className="loading-sweep-bar h-full w-2/5" />}
      </div>

      <div className="flex-1 flex min-h-0 relative">
        {verticalTabs && zenMode && (
          <div
            aria-hidden="true"
            className="fixed top-0 bottom-0 left-0 w-2 z-50"
            onMouseEnter={() => setZenSidebarReveal(true)}
          />
        )}
        {verticalTabs && (
          <div
            onMouseLeave={() => { if (zenMode) setZenSidebarReveal(false); }}
            className={
              zenMode
                ? `fixed top-0 bottom-0 left-0 z-50 flex shadow-2xl transition-transform duration-200 ${
                    zenSidebarReveal ? "translate-x-0" : "-translate-x-full pointer-events-none"
                  }`
                : "flex min-h-0"
            }
          >
          <VerticalTabBar
            tabs={workspaceTabs}
            activeTabId={activeTabId}
            collapsed={verticalCollapsed}
            onToggleCollapse={handleToggleVerticalCollapse}
            onSwitchToTopTabs={handleToggleVerticalTabs}
            splitTabIds={splitTabIds}
            workspaces={workspaces}
            activeWorkspace={activeWorkspace}
            tabCountByWorkspace={tabCountByWorkspace}
            folders={tabFolders}
            onCreateFolder={(name) => createTabFolder(activeWorkspaceId, name)}
            onRenameFolder={renameTabFolder}
            onDeleteFolder={handleDeleteFolder}
            onToggleFolder={toggleTabFolderCollapsed}
            onMoveTabToFolder={moveTabToFolder}
            onTogglePinTab={togglePinTab}
            onToggleMuteTab={handleToggleMuteTab}
            onSleepTab={handleSleepTab}
            onDuplicateTab={duplicateTab}
            onCloseOthers={closeOthers}
            onSplitTab={handleSplitWithTab}
            onSelectWorkspace={handleSwitchWorkspace}
            onCreateWorkspace={() => setWorkspaceModal({ open: true, mode: "create" })}
            onEditWorkspace={(ws) => setWorkspaceModal({ open: true, mode: "edit", target: ws })}
            onDeleteWorkspace={handleDeleteWorkspace}
            onDropTabToWorkspace={(tabId, wsId) => {
              moveTabToWorkspace(tabId, wsId);
              const ws = workspaces.find((w) => w.id === wsId);
              if (ws) showToast(`Moved tab to ${ws.name}`, ws.icon);
            }}
            onSelectTab={(id) => {
              if (activeTab?.initialUrl && !activeTab.internalPage && id !== activeTabId) {
                captureTabThumbnail(activeTabId);
              }
              selectTab(id);
              setAddressQuery(tabs.find((t) => t.id === id)?.url ?? "");
            }}
            onCloseTab={(e, id) => { e.stopPropagation(); closeTab(id); }}
            onAddTab={() => addTab()}
            draggedTabId={draggedTabId}
            dragOverTabId={dragOverTabId}
            onTabDragStart={(e, id) => {
              setDraggedTabId(id);
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("application/x-axiom-tab-id", String(id));
              e.dataTransfer.setData("text/plain", String(id));
            }}
            onTabDrop={(e, targetId) => {
              e.preventDefault();
              const raw = e.dataTransfer.getData("application/x-axiom-tab-id") || e.dataTransfer.getData("text/plain");
              const sourceId = Number(raw);
              if (sourceId && sourceId !== targetId) {
                setTabs((prev) => {
                  const sourceIndex = prev.findIndex((t) => t.id === sourceId);
                  const targetIndex = prev.findIndex((t) => t.id === targetId);
                  if (sourceIndex < 0 || targetIndex < 0) return prev;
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
          />
          </div>
        )}
        <div
          ref={splitContainerRef}
          className="flex-1 min-w-0 flex flex-col min-h-0 overflow-hidden relative"
        >
          <FindInPageBar
            isOpen={findOpen}
            query={findQuery}
            matchCase={findMatchCase}
            activeMatch={findResult.active}
            totalMatches={findResult.total}
            inputRef={findInputRef}
            onQueryChange={setFindQuery}
            onToggleMatchCase={() => setFindMatchCase((v) => !v)}
            onNext={() => handleFindNext(true)}
            onPrev={() => handleFindNext(false)}
            onClose={handleFindClose}
          />

          {/* Keep all <webview> nodes mounted in this single flat host so
              toggling, swapping, or resizing Split View never reloads pages. */}
          {(() => {
            const leftHasWebview = Boolean(leftTab?.initialUrl && !leftTab?.internalPage && !leftTab?.error);
            const rightHasWebview = Boolean(rightTab?.initialUrl && !rightTab?.internalPage && !rightTab?.error);
            const showWebviewHost = activeSplitPair
              ? leftHasWebview || rightHasWebview
              : Boolean(activeTab?.initialUrl && !activeTab?.internalPage);

            return (
              <section
                className={`webview-host ${showWebviewHost ? "visible" : ""} ${activeSplitPair ? "!absolute !inset-0" : ""} ${isDraggingSplit ? "pointer-events-none" : ""}`}
              >
                {tabs.filter((t) => !t.sleeping && Boolean(t.mountedWebviewUrl || t.initialUrl) && (!t.internalPage || Boolean(t.homeForwardState?.initialUrl))).map((tab) => {
                  const seedUrl = tab.mountedWebviewUrl || tab.initialUrl!;
                  const tabShowsWebview = Boolean(tab.initialUrl && !tab.internalPage && !tab.error);
                  let isVisible = false;
                  let style: React.CSSProperties | undefined;

                  if (tabShowsWebview) {
                    if (activeSplitPair) {
                      if (tab.id === leftTab?.id) {
                        isVisible = true;
                        style = {
                          left: 0,
                          width: `calc(${splitRatio * 100}% - 3px)`,
                          top: "30px",
                          height: "calc(100% - 30px)",
                        };
                      } else if (tab.id === rightTab?.id) {
                        isVisible = true;
                        style = {
                          left: `calc(${splitRatio * 100}% + 3px)`,
                          width: `calc(${(1 - splitRatio) * 100}% - 3px)`,
                          top: "30px",
                          height: "calc(100% - 30px)",
                        };
                      }
                    } else if (tab.id === activeTabId) {
                      isVisible = true;
                    }
                  }

                  return (
                    <webview
                      key={`${tab.id}-${tab.webviewInstanceId ?? 0}`}
                      ref={getWebviewRef(tab.id, seedUrl)}
                      src={seedUrl}
                      webpreferences="contextIsolation=yes,nodeIntegration=no,sandbox=yes"
                      className={`browser-webview ${isVisible ? "active" : ""}`}
                      style={style}
                    />
                  );
                })}
                {!activeSplitPair && activeTab?.error && renderNonWebviewContent(activeTab)}
              </section>
            );
          })()}

          {activeSplitPair && leftTab ? (
            <div className="relative z-10 flex-1 flex min-h-0 pointer-events-none">
              {/* Left split pane */}
              <div
                className="flex flex-col min-w-0 min-h-0"
                style={{ width: `calc(${splitRatio * 100}% - 3px)` }}
              >
                <div className="pointer-events-auto">
                  <SplitPaneHeader
                    tab={leftTab}
                    isFocused={activeTabId === leftTab.id}
                    canSwap={Boolean(rightTab)}
                    onFocus={() => selectTab(leftTab.id)}
                    onSwap={handleSwapSplitPanes}
                    onDetach={() => handleExitSplitToTab(leftTab.id)}
                    onClose={() => handleCloseSplitPane("left")}
                  />
                </div>
                {(!leftTab.initialUrl || leftTab.internalPage || leftTab.error) && (
                  <div className="flex-1 flex flex-col min-h-0 pointer-events-auto overflow-hidden">
                    {renderNonWebviewContent(leftTab)}
                  </div>
                )}
              </div>

              {/* Resizable divider */}
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize split panes"
                onPointerDown={handleSplitDividerPointerDown}
                onDoubleClick={() => setSplitRatio(0.5)}
                title="Drag to resize · Double-click to reset 50/50"
                className="w-[6px] shrink-0 cursor-col-resize pointer-events-auto flex items-center justify-center bg-surface-container-low/80 hover:bg-primary/25 transition-colors group"
              >
                <span
                  aria-hidden="true"
                  className={`w-[2px] h-10 rounded-full transition-colors ${
                    isDraggingSplit ? "bg-primary" : "bg-outline-subtle group-hover:bg-primary"
                  }`}
                />
              </div>

              {/* Right split pane */}
              <div className="flex-1 flex flex-col min-w-0 min-h-0">
                <div className="pointer-events-auto">
                  <SplitPaneHeader
                    tab={rightTab}
                    isFocused={Boolean(rightTab && activeTabId === rightTab.id)}
                    canSwap={Boolean(rightTab)}
                    onFocus={() => {
                      if (rightTab) selectTab(rightTab.id);
                    }}
                    onSwap={handleSwapSplitPanes}
                    onDetach={rightTab ? () => handleExitSplitToTab(rightTab.id) : undefined}
                    onClose={() => handleCloseSplitPane("right")}
                  />
                </div>
                {!rightTab ? (
                  <SplitPanePicker
                    tabs={workspaceTabs}
                    leftTabId={leftTab.id}
                    shortcuts={shortcuts}
                    onPickTab={handlePickSplitTab}
                    onPickUrl={handlePickSplitUrl}
                  />
                ) : (!rightTab.initialUrl || rightTab.internalPage || rightTab.error) ? (
                  <div className="flex-1 flex flex-col min-h-0 pointer-events-auto overflow-hidden">
                    {renderNonWebviewContent(rightTab)}
                  </div>
                ) : null}
              </div>
            </div>
          ) : (
            <>
              {/* Internal axiom:// pages — normal single-pane mode */}
          {activeTab?.internalPage === "settings" && (
            <SettingsPage
              isDark={isDark}
              onToggleDarkMode={() => setThemeMode(isDark ? "light" : "dark")}
              bgImage={bgImage}
              previewBackground={bgImage ? `url(${bgImage})` : isDark ? "#1f2024" : "#f3f4f7"}
              onBgChange={handleBackgroundChange}
              onResetBackground={resetBackground}
              searchEngineId={searchEngineId}
              onSearchEngineChange={setSearchEngineId}
              downloadsCount={downloads.length}
              onClearBrowsingData={handleClearBrowsingData}
              onClearCompletedDownloads={clearCompletedDownloads}
              onOpenHomepage={handleOpenHomepage}
              verticalTabs={verticalTabs}
              onToggleVerticalTabs={handleToggleVerticalTabs}
              zenMode={zenMode}
              onToggleZenMode={handleToggleZenMode}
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
              onReorderFolders={reorderFolders}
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
            <WorkspaceOverview
              key={activeWorkspaceId}
              activeWorkspace={activeWorkspace}
              workspaceTabs={workspaceTabs}
              folders={tabFolders}
              query={query}
              onQueryChange={setQuery}
              homeSearchInputRef={homeSearchInputRef}
              searchEngineId={searchEngineId}
              onSearchEngineChange={setSearchEngineId}
              isDark={isDark}
              onSearch={navigateTo}
              onAskAI={(prompt) => {
                setAiOpen(true);
                setPendingAiPrompt({ id: Date.now(), text: prompt });
                setQuery("");
              }}
              onNavigate={navigateTo}
              onSelectTab={(id) => {
                selectTab(id);
                setAddressQuery(tabs.find((t) => t.id === id)?.url ?? "");
              }}
              onCloseTab={(id) => closeTab(id)}
              onTogglePinTab={togglePinTab}
              onEditWorkspace={(ws) => setWorkspaceModal({ open: true, mode: "edit", target: ws })}
              onSummarizeWorkspace={handleSummarizeWorkspace}
              shortcuts={shortcuts}
              onRemoveShortcut={removeShortcut}
              onOpenAddShortcut={() => {
                setNewName("");
                setNewUrl("");
                setAddError("");
                setAddOpen(true);
              }}
              bookmarks={bookmarks}
            />
          )}
          {readingArticleByTab[activeTabId] && (
            <ReadingModeOverlay
              article={readingArticleByTab[activeTabId] ?? null}
              onClose={() => setReadingArticleByTab((prev) => ({ ...prev, [activeTabId]: undefined }))}
              onSummarize={() => {
                const art = readingArticleByTab[activeTabId];
                if (!art) return;
                setAiOpen(true);
                setPendingAiPrompt({
                  id: Date.now(),
                  text: `Summarize the article "${art.title}" clearly with key takeaways.`,
                });
              }}
            />
          )}
            </>
          )}
        </div>

        {/* Floating Robot Mascot & AI Chat */}
        <AIChat
          isOpen={aiOpen}
          onClose={() => setAiOpen(false)}
          onOpen={() => setAiOpen(true)}
          activeUrl={activeTab?.url}
          activeTitle={
            activeSplitPair && leftTab && rightTab
              ? `${leftTab.title} | ${rightTab.title}`
              : activeTab?.title
          }
          isSplitView={Boolean(activeSplitPair && leftTab && rightTab)}
          workspaceId={activeWorkspaceId}
          workspaceName={activeWorkspace.name}
          workspaceColor={activeWorkspace.color}
          workspaceIcon={activeWorkspace.icon}
          workspaceWebTabCount={workspaceWebTabs.length}
          getWorkspaceContent={extractWorkspaceContent}
          pendingPrompt={pendingAiPrompt}
          onPendingPromptConsumed={() => setPendingAiPrompt(null)}
          getPageContent={async () => {
            if (activeSplitPair && leftTab && rightTab) {
              const [leftText, rightText] = await Promise.all([
                extractSingleTabContent(leftTab),
                extractSingleTabContent(rightTab),
              ]);
              return [
                `=== LEFT PANE: ${leftTab.title} (${leftTab.url || "New Tab"}) ===\n${leftText || "(No text extracted)"}`,
                `=== RIGHT PANE: ${rightTab.title} (${rightTab.url || "New Tab"}) ===\n${rightText || "(No text extracted)"}`,
              ].join("\n\n");
            }
            return extractSingleTabContent(activeTab);
          }}
        />
      </div>
      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        tabs={tabs}
        activeTabId={activeTabId}
        workspaces={workspaces}
        activeWorkspaceId={activeWorkspaceId}
        onSelectWorkspace={handleSwitchWorkspace}
        bookmarks={bookmarks}
        history={historyEntries}
        isDark={isDark}
        isSplitView={Boolean(activeSplitPair)}
        verticalTabs={verticalTabs}
        onSelectTab={handleSelectTabFromPalette}
        onNavigate={(url) => navigateTo(url)}
        onAction={(actionId: CommandActionId) => {
          switch (actionId) {
            case "new-tab": addTab(); break;
            case "new-workspace": setWorkspaceModal({ open: true, mode: "create" }); break;
            case "split-view": handleToggleSplitView(); break;
            case "vertical-tabs": handleToggleVerticalTabs(); break;
            case "toggle-theme": setThemeMode(isDark ? "light" : "dark"); break;
            case "toggle-ai": setAiOpen((v) => !v); break;
            case "bookmarks": openInternalPage("bookmarks"); break;
            case "history": openInternalPage("history"); break;
            case "downloads": openInternalPage("downloads"); break;
            case "settings": openInternalPage("settings"); break;
            case "find": handleFindInPage(); break;
            case "zoom-reset": handleZoomReset(); break;
            case "clear-data": void handleClearBrowsingData(); break;
            case "zen-mode": handleToggleZenMode(); break;
            case "reading-mode": void handleToggleReadingMode(); break;
            case "mute-tab": handleToggleMuteTab(activeTabId); break;
          }
        }}
      />
      <SelectionToolbar
        selection={selectionToolbar}
        onAction={handleSelectionAction}
        onDismiss={() => setSelectionToolbar(null)}
      />
      <WebviewContextMenu
        menu={contextMenu}
        canGoBack={effectiveCanGoBack}
        canGoForward={effectiveCanGoForward}
        onClose={() => setContextMenu(null)}
        onOpenLinkNewTab={(url) => addTab(url)}
        onOpenLinkSplit={(url) => {
          const newId = addTab(url);
          handleSplitWithTab(newId);
        }}
        onCopyCleanLink={(cleanUrl) => {
          void navigator.clipboard?.writeText(cleanUrl).catch(() => {});
          showToast("Clean link copied", "link");
        }}
        onAskAI={(prompt) => {
          setAiOpen(true);
          setPendingAiPrompt({ id: Date.now(), text: prompt });
        }}
        onSearchText={(text) => navigateTo(text)}
        onCopyText={(text) => {
          void navigator.clipboard?.writeText(text).catch(() => {});
          showToast("Copied text", "content_copy");
        }}
        onCopyImage={(wcId, lx, ly) => window.electronAPI?.copyWebviewImageAt?.(wcId, lx, ly)}
        onSaveImage={(wcId, url) => window.electronAPI?.saveWebviewImage?.(wcId, url)}
        onBack={handleGoBack}
        onForward={handleGoForward}
        onReload={() => safeReloadWebview(webviewRefs.current.get(activeTabId))}
        onReadingMode={() => void handleToggleReadingMode()}
        onInspect={(wcId, lx, ly) => window.electronAPI?.inspectWebviewElement?.(wcId, lx, ly)}
      />
      <WorkspaceModal
        isOpen={workspaceModal.open}
        mode={workspaceModal.mode}
        initialWorkspace={workspaceModal.target}
        onClose={() => setWorkspaceModal({ open: false, mode: "create" })}
        onSubmit={workspaceModal.mode === "edit" ? handleEditWorkspaceSubmit : handleCreateWorkspaceSubmit}
      />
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
      <Toast toast={toast} />
    </div>
  );
}

export default App;
