import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { TabBar } from "../components/layout/TabBar";
import { VerticalTabBar } from "../components/layout/VerticalTabBar";
import { NavigationBar } from "../components/layout/NavigationBar";
import { BookmarksBar } from "../components/bookmarks/BookmarksBar";
import { FindInPageBar } from "../components/search/FindInPageBar";
import type { CommandActionId } from "../components/search/CommandPalette";
import { SplitPaneHeader } from "../components/split/SplitPaneHeader";
import { SplitPanePicker } from "../components/split/SplitPanePicker";
import { Toast, type ToastData } from "../components/common/Toast";
import { NowPlayingChip } from "../components/common/NowPlayingChip";
import { ZenExitPill } from "../components/common/ZenExitPill";
import { ConfirmDialog } from "../components/ui/ConfirmDialog";
import { LazyFallback } from "../components/common/LazyFallback";
import { WorkspaceModal } from "../components/workspaces/WorkspaceModal";
import { HomePage } from "../components/home/HomePage";
import { NewTabCommandBar } from "../components/home/NewTabCommandBar";
import { OnboardingModal } from "../components/onboarding/OnboardingModal";
import { SelectionToolbar, type SelectionToolbarAction } from "../components/webview/SelectionToolbar";
import { WebviewContextMenu, type WebviewMenuState } from "../components/webview/WebviewContextMenu";
import { LinkPeekModal } from "../components/webview/LinkPeekModal";
import { StatusUrlPill } from "../components/common/StatusUrlPill";
import {
  LazyAIChat,
  LazyBookmarksPage,
  LazyCommandPalette,
  LazyDownloadsPanel,
  LazyHistoryPage,
  LazyPdfViewer,
  LazyReadingModeOverlay,
  LazySettingsPage,
  LazyWorkspaceOverview,
} from "./lazyPages";
import type {
  WebviewAudioStatePayload,
  WebviewContextMenuPayload,
  WebviewOpenUrlPayload,
} from "../types/electron";
import { useTabs } from "../hooks/useTabs";
import { useWorkspaces } from "../hooks/useWorkspaces";
import { useWorkspaceResearch } from "../hooks/useWorkspaceResearch";
import { deleteAllWorkspaceFiles } from "../utils/workspaceFilesStorage";
import { useShortcuts } from "../hooks/useShortcuts";
import { useTheme } from "../hooks/useTheme";
import { useHistory } from "../hooks/useHistory";
import { useBookmarks } from "../hooks/useBookmarks";
import { useDownloads } from "../hooks/useDownloads";
import { useSearchEngine, buildSearchUrl } from "../hooks/useSearchEngine";
import { useSplitView } from "../hooks/useSplitView";
import { useReadingMode } from "../hooks/useReadingMode";
import { useFindInPage } from "../hooks/useFindInPage";
import { useKeyboardShortcuts } from "../hooks/useKeyboardShortcuts";
import { useArchivedTabs, type ArchivedTab } from "../hooks/useArchivedTabs";
import type { InternalPageId, Tab, Workspace } from "../types/browser";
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
  workspaces: { title: "Workspaces", url: "axiom://workspaces" },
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
  const wcId = safeGetWebContentsId(wv);
  if (wcId != null) {
    window.electronAPI?.setWebviewAudioMuted?.(wcId, muted);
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

function safeSendToWebview(
  wv: ElectronWebviewElement | undefined,
  channel: string,
  ...args: unknown[]
) {
  try {
    (wv as (ElectronWebviewElement & { send?: (ch: string, ...a: unknown[]) => void }) | undefined)?.send?.(
      channel,
      ...args,
    );
  } catch {
    // Ignore if webview is not yet dom-ready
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
type IpcMessageEvent = Event & { channel?: string; args?: unknown[] };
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
      if (t.closing || t.internalPage === "workspaces") continue;
      if (!t.initialUrl && !t.internalPage) continue;
      const wsId = t.workspaceId ?? activeWorkspaceId;
      counts[wsId] = (counts[wsId] ?? 0) + 1;
    }
    return counts;
  }, [tabs, activeWorkspaceId]);

  function handleSwitchWorkspace(id: string) {
    if (id === activeWorkspaceId) return;
    const ws = workspaces.find((w) => w.id === id);
    if (!ws) return;
    const wasOnWorkspacesHub = activeTab?.internalPage === "workspaces";
    setActiveWorkspaceId(id);
    if (wasOnWorkspacesHub) {
      const existingWsHub = tabs.find(
        (t) =>
          (t.workspaceId ?? activeWorkspaceId) === id &&
          !t.closing &&
          t.internalPage === "workspaces",
      );
      if (existingWsHub) {
        switchWorkspace(id);
        selectTab(existingWsHub.id);
        setAddressQuery("axiom://workspaces");
      } else {
        const nextTabId = switchWorkspace(id);
        const nextTab = tabs.find((t) => t.id === nextTabId);
        if (nextTab && !nextTab.initialUrl && !nextTab.internalPage) {
          updateTab(nextTab.id, {
            title: "Workspaces",
            url: "axiom://workspaces",
            internalPage: "workspaces",
            initialUrl: undefined,
            error: undefined,
            loading: false,
          });
        } else {
          const createdId = addTab("axiom://workspaces", "Workspaces", id);
          selectTab(createdId);
        }
        setAddressQuery("axiom://workspaces");
      }
      showToast(`Switched to ${ws.name}`, ws.icon);
      return;
    }
    const nextTabId = switchWorkspace(id);
    const nextTab = tabs.find((t) => t.id === nextTabId);
    setAddressQuery(nextTab?.url ?? "");
    showToast(`Switched to ${ws.name}`, ws.icon);
  }

  function handleCreateWorkspaceSubmit(data: { name: string; icon: string; color: string; isolatedSession: boolean }) {
    const created = createWorkspace(data.name, data.icon, data.color, data.isolatedSession);
    setWorkspaceModal({ open: false, mode: "create" });
    setActiveWorkspaceId(created.id);
    switchWorkspace(created.id);
    setAddressQuery("");
    showToast(`Created "${created.name}" workspace`, created.icon);
  }

  function handleEditWorkspaceSubmit(data: { name: string; icon: string; color: string; isolatedSession: boolean }) {
    if (!workspaceModal.target) return;
    updateWorkspace(workspaceModal.target.id, data);
    setWorkspaceModal({ open: false, mode: "create" });
    showToast(`Updated "${data.name}" workspace`, data.icon);
  }

  async function handleOpenWorkspacePdf(name: string, blob: Blob, askAi = false) {
    try {
      if (window.electronAPI?.saveDroppedPdf) {
        const bytes = await blob.arrayBuffer();
        const savedPath = await window.electronAPI.saveDroppedPdf(name, new Uint8Array(bytes));
        openPdfInTab(savedPath, name);
        if (askAi) {
          setRequestedPdfPath(savedPath);
          setAiOpen(true);
        }
        return;
      }
    } catch {
      showToast("Could not open PDF from workspace", "error");
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function handleDeleteWorkspace(ws: Workspace) {
    const fallbackId = deleteWorkspace(ws.id);
    if (!fallbackId) return;
    deleteWorkspaceResearch(ws.id);
    void deleteAllWorkspaceFiles(ws.id);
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

  const eventIdRef = useRef(0);
  const nextEventId = () => ++eventIdRef.current;

  const {
    getWorkspaceReports,
    getWorkspaceClips,
    addReport,
    renameReport,
    deleteReport,
    exportReportMarkdown,
    addClip,
    deleteClip,
    deleteWorkspaceResearch,
  } = useWorkspaceResearch();

  function handleSummarizeWorkspace() {
    setAiOpen(true);
    setPendingAiRequest({
      id: nextEventId(),
      prompt: `Summarize the key topics and main points across all open tabs in the ${activeWorkspace.name} workspace.`,
      useWorkspaceContext: true,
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
    const perTabBudget = Math.min(3000, Math.floor(14000 / targets.length));
    const parts = await Promise.all(
      targets.map(async (tab, i) => {
        const raw = await extractSingleTabContent(tab);
        const snippet = (raw || "").trim().slice(0, perTabBudget);
        return `=== TAB ${i + 1}: ${tab.title || "Untitled"} (${tab.url || tab.initialUrl || ""}) ===\n${snippet || "(No text extracted)"}`;
      }),
    );
    return parts.join("\n\n").slice(0, 15000);
  }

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
    brandAccentId,
    setBrandAccentId,
    uiFontId,
    setUiFontId,
    uiDensity,
    setUiDensity,
  } = useTheme();

  const {
    entries: historyEntries,
    recentHistory,
    addEntry: addHistoryEntry,
    removeEntries: removeHistoryEntries,
    clearHistory,
    setHistoryThumbnail,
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
    importBookmarksHtml,
  } = useBookmarks();

  const {
    archivedTabs,
    autoArchiveHours,
    setAutoArchiveHours,
    archiveTabs,
    restoreArchivedTab,
    clearWorkspaceArchive,
  } = useArchivedTabs();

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
  const [pendingAiRequest, setPendingAiRequest] = useState<{
    id: number;
    prompt: string;
    useWorkspaceContext?: boolean;
    isDeepResearch?: boolean;
    usePageContext?: boolean;
  } | null>(null);
  const [requestedPdfPath, setRequestedPdfPath] = useState<string | null>(null);
  const [clearDataDialogOpen, setClearDataDialogOpen] = useState(false);

  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isIncognito] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get("incognito") === "1";
    } catch {
      return false;
    }
  });
  const [onboardingOpen, setOnboardingOpen] = useState(
    () => localStorage.getItem("axiom-onboarding-completed") !== "1",
  );
  function handleCompleteOnboarding() {
    try {
      localStorage.setItem("axiom-onboarding-completed", "1");
    } catch {
      // ignore storage errors
    }
    setOnboardingOpen(false);
  }
  const [hoverTargetUrl, setHoverTargetUrl] = useState("");
  const [htmlFullscreen, setHtmlFullscreen] = useState(false);
  const [zenMode, setZenMode] = useState(() => localStorage.getItem("axiom-zen-mode") === "1");
  const [zenTopReveal, setZenTopReveal] = useState(false);
  const [zenSidebarReveal, setZenSidebarReveal] = useState(false);
  const zenTopHideTimerRef = useRef<number | null>(null);
  const zenSidebarHideTimerRef = useRef<number | null>(null);
  const [dragSplitSide, setDragSplitSide] = useState<"left" | "right" | null>(null);

  function showZenTop() {
    if (zenTopHideTimerRef.current != null) {
      window.clearTimeout(zenTopHideTimerRef.current);
      zenTopHideTimerRef.current = null;
    }
    setZenTopReveal(true);
  }
  function scheduleHideZenTop() {
    if (!zenMode) return;
    if (zenTopHideTimerRef.current != null) window.clearTimeout(zenTopHideTimerRef.current);
    zenTopHideTimerRef.current = window.setTimeout(() => setZenTopReveal(false), 220);
  }
  function showZenSidebar() {
    if (zenSidebarHideTimerRef.current != null) {
      window.clearTimeout(zenSidebarHideTimerRef.current);
      zenSidebarHideTimerRef.current = null;
    }
    setZenSidebarReveal(true);
  }
  function scheduleHideZenSidebar() {
    if (!zenMode) return;
    if (zenSidebarHideTimerRef.current != null) window.clearTimeout(zenSidebarHideTimerRef.current);
    zenSidebarHideTimerRef.current = window.setTimeout(() => setZenSidebarReveal(false), 220);
  }
  useEffect(() => {
    return () => {
      if (zenTopHideTimerRef.current != null) window.clearTimeout(zenTopHideTimerRef.current);
      if (zenSidebarHideTimerRef.current != null) window.clearTimeout(zenSidebarHideTimerRef.current);
    };
  }, []);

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
  const [peekLink, setPeekLink] = useState<{
    id: number;
    url: string;
    title?: string;
    partition?: string;
  } | null>(null);
  const thumbnailTimerRef = useRef<number | null>(null);
  const [verticalTabs, setVerticalTabs] = useState(() => localStorage.getItem("axiom-vertical-tabs") !== "0");
  const [verticalCollapsed, setVerticalCollapsed] = useState(() => localStorage.getItem("axiom-vertical-collapsed") === "1");
  const [bookmarksBarOpen, setBookmarksBarOpen] = useState(() => localStorage.getItem("axiom-bookmarks-bar") === "1");
  const [frameMode, setFrameMode] = useState(() => localStorage.getItem("axiom-frame-mode") === "1");
  const [sidebarOnlyChrome, setSidebarOnlyChrome] = useState(() => localStorage.getItem("axiom-sidebar-only") !== "0");
  const [workspaceFrameTint, setWorkspaceFrameTint] = useState(() => localStorage.getItem("axiom-frame-tint") !== "0");

  function handleToggleFrameMode() {
    setFrameMode((prev) => {
      const next = !prev;
      try { localStorage.setItem("axiom-frame-mode", next ? "1" : "0"); } catch { /* ignore */ }
      return next;
    });
  }

  function handleToggleSidebarOnlyChrome() {
    setSidebarOnlyChrome((prev) => {
      const next = !prev;
      try { localStorage.setItem("axiom-sidebar-only", next ? "1" : "0"); } catch { /* ignore */ }
      return next;
    });
  }

  function handleToggleWorkspaceFrameTint() {
    setWorkspaceFrameTint((prev) => {
      const next = !prev;
      try { localStorage.setItem("axiom-frame-tint", next ? "1" : "0"); } catch { /* ignore */ }
      return next;
    });
  }

  function handleToggleBookmarksBar() {
    setBookmarksBarOpen((prev) => {
      const next = !prev;
      try { localStorage.setItem("axiom-bookmarks-bar", next ? "1" : "0"); } catch { /* ignore */ }
      return next;
    });
  }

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

  function showToast(message: string, icon?: string, action?: ToastData["action"]) {
    if (toastTimerRef.current != null) window.clearTimeout(toastTimerRef.current);
    setToast({ id: nextEventId(), message, icon, action });
    if (!action) {
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, 2000);
    } else {
      toastTimerRef.current = null;
    }
  }

  function handleReopenClosedTab() {
    const validWorkspaceIds = new Set(workspaces.map((w) => w.id));
    const reopened = reopenClosedTab(validWorkspaceIds);
    if (reopened?.workspaceId && reopened.workspaceId !== activeWorkspaceId) {
      setActiveWorkspaceId(reopened.workspaceId);
    }
    if (reopened) {
      setAddressQuery(reopened.url ?? "");
    }
  }

  function handleCloseTab(tabId: number) {
    const target = tabs.find((t) => t.id === tabId);
    if (!target || target.closing) return;
    const wsId = target.workspaceId ?? activeWorkspaceId;
    const wsOpenCount = tabs.filter(
      (t) => (t.workspaceId ?? activeWorkspaceId) === wsId && !t.closing,
    ).length;
    if (wsOpenCount <= 1) return;
    const canUndo = Boolean(target.initialUrl || target.internalPage || target.pdfPath);
    closeTab(tabId);
    if (canUndo) {
      showToast("Tab closed", "close", {
        label: "Undo",
        onClick: handleReopenClosedTab,
      });
    }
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
  const startupActionsRef = useRef<{ reopenClosedTab: () => void; navigateTo: (text: string) => void }>({
    reopenClosedTab: () => {},
    navigateTo: () => {},
  });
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

  // Keep custom window maximize/restore icon synced with OS window state.
  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.on) return;
    return api.on("window-maximized-changed", (maximized) => {
      setIsMaximized(Boolean(maximized));
    });
  }, []);

  // Broadcast keyboard shortcut toggle changes from Settings to all mounted webviews.
  useEffect(() => {
    const onShortcutsChanged = (e: Event) => {
      const enabled = Boolean((e as CustomEvent<{ enabled?: boolean }>).detail?.enabled);
      for (const wv of webviewRefs.current.values()) {
        safeSendToWebview(wv, "axiom-set-shortcuts-enabled", enabled);
      }
    };
    window.addEventListener("axiom-shortcuts-changed", onShortcutsChanged);
    return () => window.removeEventListener("axiom-shortcuts-changed", onShortcutsChanged);
  }, []);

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
      if (!dataUrl) return;
      setTabThumbnail(tabId, dataUrl);
      const tab = tabsRef.current.find((t) => t.id === tabId);
      const tabUrl = (tab?.url || tab?.initialUrl || "").trim();
      if (/^https?:\/\//i.test(tabUrl)) {
        setHistoryThumbnail(tabUrl, dataUrl);
      }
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
    if (action === "copy-md") {
      const md = `> "${text}"\n— [${activeTab?.title || "Source"}](${activeTab?.url || ""})`;
      void navigator.clipboard?.writeText(md).catch(() => {});
      showToast("Copied quote as Markdown", "format_quote");
      return;
    }
    if ((action as string) === "save-clip") {
      addClip({
        workspaceId: activeWorkspace.id,
        quote: text,
        sourceTitle: activeTab?.title || "Untitled",
        sourceUrl: activeTab?.url || activeTab?.initialUrl || "",
      });
      showToast("Saved clip to workspace", "bookmark_add");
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
    setPendingAiRequest({ id: nextEventId(), prompt });
  }

  // Subscribe to Electron webview context-menu & audio-state IPC events.
  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.on) return;
    const offContext = api.on("webview-context-menu", (raw) => {
      const payload = raw as WebviewContextMenuPayload;
      if (!payload || typeof payload.webContentsId !== "number") return;
      // Electron's context-menu params.x / params.y are BrowserWindow viewport coordinates
      // (used directly for popup placement), while inspectElement/copyImageAt need
      // webview-local coordinates (subtract rect.left / rect.top).
      let localX = payload.x;
      let localY = payload.y;
      for (const [, wv] of webviewRefs.current.entries()) {
        if (safeGetWebContentsId(wv) === payload.webContentsId) {
          const rect = wv.getBoundingClientRect();
          localX = Math.round(payload.x - rect.left);
          localY = Math.round(payload.y - rect.top);
          break;
        }
      }
      setSelectionToolbar(null);
      setContextMenu({
        x: payload.x,
        y: payload.y,
        localX,
        localY,
        webContentsId: payload.webContentsId,
        linkURL: payload.linkURL || "",
        srcURL: payload.srcURL || "",
        mediaType: payload.mediaType || "none",
        selectionText: payload.selectionText || "",
        pageURL: payload.pageURL || "",
      });
    });
    const offOpenUrl = api.on("webview-open-url", (raw) => {
      const payload = raw as WebviewOpenUrlPayload;
      if (!payload || typeof payload.url !== "string") return;
      const openInBg = Boolean(
        payload.background || localStorage.getItem("axiom-open-external-bg") === "1",
      );
      addTab(payload.url, undefined, undefined, { background: openInBg });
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
    const offCrashed = api.on("webview-crashed", (raw) => {
      const payload = raw as { webContentsId?: number; tabId?: number } | undefined;
      if (!payload) return;
      let targetTabId: number | null = typeof payload.tabId === "number" ? payload.tabId : null;
      if (targetTabId == null && typeof payload.webContentsId === "number") {
        for (const [tId, wv] of webviewRefs.current.entries()) {
          if (safeGetWebContentsId(wv) === payload.webContentsId) {
            targetTabId = tId;
            break;
          }
        }
      }
      if (targetTabId != null) {
        updateTab(targetTabId, {
          error: "This tab crashed or stopped responding.",
          loading: false,
        });
      }
    });
    return () => {
      offContext();
      offOpenUrl();
      offAudio();
      offCrashed();
    };
  }, [updateTab, addTab]);

  // Auto-sleep inactive tabs after 30 minutes when enabled in Settings.
  const splitTabIdsRef = useRef<Set<number>>(new Set());
  const autoSleepActionsRef = useRef({ captureTabThumbnail, sleepTab });
  useEffect(() => {
    autoSleepActionsRef.current = { captureTabThumbnail, sleepTab };
  });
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
          splitTabIdsRef.current.has(t.id)
        ) {
          continue;
        }
        if (t.lastActiveAt && now - t.lastActiveAt >= SLEEP_AFTER_MS) {
          autoSleepActionsRef.current.captureTabThumbnail(t.id);
          autoSleepActionsRef.current.sleepTab(t.id);
        }
      }
    }, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const aiRequestIdRef = useRef(1);
  const handleAskCurrentPage = useCallback((prompt: string) => {
    setAiOpen(true);
    aiRequestIdRef.current += 1;
    setPendingAiRequest({
      id: aiRequestIdRef.current,
      prompt,
      usePageContext: true,
    });
  }, []);

  // Auto-archive inactive tabs when configured in Settings.
  const archiveActionsRef = useRef({ archiveTabs, closeTab, activeWorkspaceId, showToast });
  useEffect(() => {
    archiveActionsRef.current = { archiveTabs, closeTab, activeWorkspaceId, showToast };
  });
  useEffect(() => {
    if (autoArchiveHours <= 0) return;
    const thresholdMs = autoArchiveHours * 3600_000;
    const interval = window.setInterval(() => {
      const now = Date.now();
      const {
        archiveTabs: runArchive,
        closeTab: runCloseTab,
        activeWorkspaceId: currentWsId,
        showToast: runShowToast,
      } = archiveActionsRef.current;
      const currentTabs = tabsRef.current;
      const remainingByWs = new Map<string, number>();
      for (const tab of currentTabs) {
        if (tab.closing) continue;
        const wsId = tab.workspaceId ?? currentWsId;
        remainingByWs.set(wsId, (remainingByWs.get(wsId) ?? 0) + 1);
      }

      const itemsToArchive: Array<{
        title: string;
        url: string;
        favicon?: string;
        workspaceId: string;
      }> = [];
      const tabIdsToClose: number[] = [];

      for (const tab of currentTabs) {
        if (
          tab.active ||
          tab.pinned ||
          tab.internalPage ||
          tab.audible ||
          tab.closing ||
          splitTabIdsRef.current.has(tab.id)
        ) {
          continue;
        }
        const tabUrl = (tab.url || tab.initialUrl || "").trim();
        if (!/^https?:\/\//i.test(tabUrl)) continue;
        if (now - (tab.lastActiveAt ?? now) <= thresholdMs) continue;

        const wsId = tab.workspaceId ?? currentWsId;
        const remaining = remainingByWs.get(wsId) ?? 0;
        if (remaining <= 1) continue;

        remainingByWs.set(wsId, remaining - 1);
        itemsToArchive.push({
          title: tab.title || hostnameOf(tabUrl),
          url: tabUrl,
          favicon: tab.favicon,
          workspaceId: wsId,
        });
        tabIdsToClose.push(tab.id);
      }

      if (itemsToArchive.length > 0) {
        runArchive(itemsToArchive);
        for (const id of tabIdsToClose) {
          runCloseTab(id);
        }
        runShowToast(
          `Archived ${itemsToArchive.length} inactive ${itemsToArchive.length === 1 ? "tab" : "tabs"}`,
          "inventory_2",
        );
      }
    }, 5 * 60_000);
    return () => window.clearInterval(interval);
  }, [autoArchiveHours]);

  // Auto Picture-in-Picture when switching away from a playing video tab.
  const prevActiveTabIdForPipRef = useRef<number | null>(null);
  useEffect(() => {
    const prevId = prevActiveTabIdForPipRef.current;
    prevActiveTabIdForPipRef.current = activeTabId;
    if (prevId == null || prevId === activeTabId) return;
    if (localStorage.getItem("axiom-auto-pip") === "0") return;
    const prevTab = tabsRef.current.find((t) => t.id === prevId);
    if (!prevTab || !prevTab.audible || prevTab.internalPage || prevTab.sleeping) return;
    const wv = webviewRefs.current[prevId];
    if (!wv) return;
    wv.executeJavaScript(
      `(() => {
        const v = Array.from(document.querySelectorAll('video')).find(el => !el.paused && !el.ended && el.readyState >= 2);
        if (v && !document.pictureInPictureElement && document.pictureInPictureEnabled && !v.disablePictureInPicture) {
          v.requestPictureInPicture().catch(() => {});
        }
      })()`,
    ).catch(() => {});
  }, [activeTabId]);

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

  // Global Escape handler to close AI sidebar is mounted below after
  // useReadingMode and useFindInPage so all overlay guards are in scope.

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
    if (/^:\d{2,5}(\/.*)?$/.test(value)) {
      return `http://localhost${value}`;
    }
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
        // Delay slightly and verify real unmuted audio — prevents false positives
        // on muted autoplay previews (e.g. YouTube homepage hover/feed videos).
        window.setTimeout(() => {
          if (!isParkedAtHome() && safeIsCurrentlyAudible(element)) {
            updateTab(id, { audible: true });
          }
        }, 150);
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
        const navUrl = (event as NavigationEvent).url;
        if (/^(mailto|tel):/i.test(navUrl)) {
          event.preventDefault();
          void window.electronAPI?.openExternalUrl?.(navUrl);
          return;
        }
        if (!/^https?:\/\//i.test(navUrl)) event.preventDefault();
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
        // Hide the page's scrollbars so loaded sites render without the
        // browser scrollbar gutter (matches the app's chrome-less feel).
        element.insertCSS(HIDE_SCROLLBAR_CSS).catch(() => {});
        try {
          const shortcutsEnabled = localStorage.getItem("axiom-shortcuts-enabled") !== "0";
          safeSendToWebview(element, "axiom-set-shortcuts-enabled", shortcutsEnabled);
        } catch {
          // Ignore if webview or localStorage is unavailable
        }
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

      // Native IPC messages emitted by desktop/webview-preload.js via sendToHost().
      element.addEventListener("ipc-message", ((event: IpcMessageEvent) => {
        const channel = event.channel;
        const payload = event.args?.[0];
        if (channel === "axiom-devtools") {
          window.electronAPI?.toggleDevTools?.();
          return;
        }
        if (channel === "axiom-key" && payload && typeof payload === "object") {
          const k = payload as { key: string; ctrlKey: boolean; shiftKey: boolean; altKey: boolean };
          window.dispatchEvent(new KeyboardEvent("keydown", { ...k, bubbles: true, cancelable: true }));
          return;
        }
        if (channel === "axiom-link-peek" && payload && typeof payload === "object") {
          const isVisible = activeTabIdRef.current === id || splitTabIdsRef.current.has(id);
          if (!isVisible) return;
          const p = payload as { url?: unknown; title?: unknown };
          if (typeof p.url === "string") {
            try {
              const parsed = new URL(p.url);
              if (parsed.protocol === "http:" || parsed.protocol === "https:") {
                setContextMenu(null);
                setSelectionToolbar(null);
                setPeekLink({
                  id: nextEventId(),
                  url: parsed.toString(),
                  title: typeof p.title === "string" && p.title.trim() ? p.title.trim() : undefined,
                  partition: element.getAttribute("partition") || undefined,
                });
              }
            } catch {
              // ignore invalid URLs
            }
          }
          return;
        }
        if (activeTabIdRef.current !== id) return;
        if (channel === "axiom-selection-clear") {
          setSelectionToolbar(null);
          return;
        }
        if (channel === "axiom-selection" && payload && typeof payload === "object") {
          const s = payload as { text: string; x: number; y: number };
          const rect = element.getBoundingClientRect();
          setSelectionToolbar({
            text: s.text,
            x: rect.left + s.x,
            y: rect.top + s.y,
            tabId: id,
          });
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

      element.addEventListener("update-target-url", ((event: Event & { url?: string }) => {
        if (activeTabIdRef.current === id) {
          setHoverTargetUrl(event.url || "");
        }
      }) as EventListener);

      element.addEventListener("enter-html-full-screen", () => {
        setHtmlFullscreen(true);
      });
      element.addEventListener("leave-html-full-screen", () => {
        setHtmlFullscreen(false);
      });
    };
  }

  // Remember if an internal page was opened from Workspaces Hub so Back returns there.
  const returnToWorkspacesTabIdRef = useRef<number | null>(null);

  // Open an internal axiom:// page (Settings / History / Bookmarks / Downloads)
  // as the active tab's content. If the current tab is blank or already shows
  // an internal page (other than the Workspaces Hub singleton), reuse it;
  // otherwise open a new tab.
  function openInternalPage(page: InternalPageId) {
    const meta = INTERNAL_PAGE_META[page];
    // Keep Workspaces Hub as a singleton special tab per workspace
    if (page === "workspaces") {
      returnToWorkspacesTabIdRef.current = null;
      const existing = tabs.find(
        (t) =>
          (t.workspaceId ?? activeWorkspaceId) === activeWorkspaceId &&
          !t.closing &&
          t.internalPage === "workspaces",
      );
      if (existing) {
        selectTab(existing.id);
        setAddressQuery(meta.url);
        return;
      }
      addTab(meta.url, meta.title, activeWorkspaceId);
      setAddressQuery(meta.url);
      return;
    }
    if (!activeTab) {
      addTab(meta.url, meta.title);
      setAddressQuery(meta.url);
      return;
    }
    if (activeTab.internalPage === "workspaces") {
      const newId = addTab(meta.url, meta.title);
      returnToWorkspacesTabIdRef.current = newId;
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
        thumbnail: undefined,
        favicon: undefined,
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
        showToast("Could not open PDF (file may exceed 150 MB limit)", "error");
      }
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    // During dragover Chromium/Electron leaves dataTransfer.files empty, so detect
    // dragged files via types/items instead. handleDrop still filters strictly for PDFs.
    const hasFiles =
      Array.from(e.dataTransfer?.types ?? []).includes("Files") ||
      Array.from(e.dataTransfer?.items ?? []).some((i) => i.kind === "file");
    if (hasFiles) {
      // We must preventDefault during dragover so the drop event fires and
      // the browser doesn't navigate to the dropped file itself.
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    }
  };

  function navigateTo(text: string) {
    if (!activeTab) return;

    // Typing an axiom:// address (e.g. "axiom://history") opens the matching
    // internal page instead of being rewritten into a Google search URL.
    const internalMatch = text.trim().match(/^axiom:\/\/(settings|history|bookmarks|downloads|workspaces)$/i);
    if (internalMatch) {
      openInternalPage(internalMatch[1].toLowerCase() as InternalPageId);
      setQuery("");
      return;
    }

    const url = getSearchUrl(text);
    if (!url) return;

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
  useEffect(() => { startupActionsRef.current = { reopenClosedTab: handleReopenClosedTab, navigateTo }; });

  function transitionTabToHome(tab: Tab) {
    if (!tab.initialUrl && !tab.internalPage) return;
    if (tab.initialUrl && !tab.internalPage) captureTabThumbnail(tab.id);
    if (tab.audible) {
      safeSetAudioMuted(webviewRefs.current.get(tab.id), true);
    }
    clearReadingMode(tab.id);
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
      thumbnail: undefined,
      loading: false,
      error: undefined,
      ...(tab.audible ? { audible: false } : {}),
    });
    if (tab.id === activeTabIdRef.current) {
      setAddressQuery("");
      if (findOpen) handleFindClose();
    }
  }

  function handleGoBack() {
    if (!activeTab) return;
    if (
      activeTab.id === returnToWorkspacesTabIdRef.current &&
      activeTab.internalPage &&
      activeTab.internalPage !== "workspaces"
    ) {
      returnToWorkspacesTabIdRef.current = null;
      openInternalPage("workspaces");
      return;
    }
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
      safeSetAudioMuted(wv, Boolean(activeTab.muted));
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
    const cleanUrl = url.replace(/\/$/, "").toLowerCase();
    const existing = bookmarks.find((b) => b.url.replace(/\/$/, "").toLowerCase() === cleanUrl);
    toggleBookmark(title, url, favicon);
    if (existing) {
      showToast("Removed from bookmarks", "bookmark_remove", {
        label: "Undo",
        onClick: () => addBookmark(existing.title, existing.url, existing.favicon, existing.folder),
      });
    } else {
      showToast("Bookmarked", "bookmark_added");
    }
  }

  function handleRemoveBookmark(id: string) {
    const existing = bookmarks.find((b) => b.id === id);
    removeBookmark(id);
    if (existing) {
      showToast("Removed from bookmarks", "bookmark_remove", {
        label: "Undo",
        onClick: () => addBookmark(existing.title, existing.url, existing.favicon, existing.folder),
      });
    }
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

  // Print the active page through the page's own window.print().
  function handlePrint() {
    webviewRefs.current.get(activeTabId)?.executeJavaScript?.("window.print()").catch(() => {});
  }

  function stepTab(delta: number) {
    const wsTabs = workspaceTabs.filter((tab) => !tab.closing);
    if (wsTabs.length <= 1) return;
    const currentIndex = wsTabs.findIndex((tab) => tab.active);
    if (currentIndex < 0) return;
    const nextIndex = (currentIndex + delta + wsTabs.length) % wsTabs.length;
    selectTab(wsTabs[nextIndex].id);
  }

  // Use native preload IPC for shortcuts and selection.
  const {
    readingArticleByTab,
    clearReadingMode,
    handleToggleReadingMode,
  } = useReadingMode({
    activeTab,
    activeTabId,
    webviewRefs,
    showToast,
  });

  const {
    findOpen,
    findQuery,
    setFindQuery,
    findMatchCase,
    setFindMatchCase,
    findResult,
    setFindResult,
    findInputRef,
    handleFindInPage,
    handleFindClose,
    handleFindNext,
  } = useFindInPage({
    activeTab,
    activeTabId,
    activeTabIdRef,
    webviewRefs,
  });

  // Only close the AI sidebar on Escape when no modal dialog, reading mode,
  // find bar, command palette, peek modal, or HTML fullscreen overlay is currently active.
  useEffect(() => {
    if (!aiOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (peekLink || commandPaletteOpen || findOpen || htmlFullscreen) return;
      if (readingArticleByTab[activeTabId]) return;
      if (document.querySelector('[role="dialog"]')) return;
      setAiOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [aiOpen, peekLink, commandPaletteOpen, findOpen, htmlFullscreen, readingArticleByTab, activeTabId]);

  const {
    splitRatio,
    setSplitRatio,
    isDraggingSplit,
    splitContainerRef,
    activeSplitPair,
    leftTab,
    rightTab,
    splitTabIds,
    handleToggleSplitView,
    handleSplitWithTab,
    handleSplitWithTabOnSide,
    handleOpenUrlInSplit,
    handleSetSplitPreset,
    handlePickSplitTab,
    handlePickSplitUrl,
    handleSwapSplitPanes,
    handleExitSplitToTab,
    handleCloseSplitPane,
    handleSplitDividerPointerDown,
  } = useSplitView({
    tabs,
    activeTabId,
    activeWorkspaceId,
    selectTab,
    closeTab,
    addTab,
    getSearchUrl,
    hostnameOf,
  });

  useEffect(() => {
    splitTabIdsRef.current = splitTabIds;
  }, [splitTabIds]);

  const sleepableTabs = useMemo(
    () =>
      tabs.filter(
        (t) =>
          !t.closing &&
          !t.sleeping &&
          !t.active &&
          !t.pinned &&
          !t.audible &&
          !t.internalPage &&
          Boolean(t.initialUrl) &&
          !splitTabIds.has(t.id),
      ),
    [tabs, splitTabIds],
  );
  const sleepableTabCount = sleepableTabs.length;

  function handleSleepBackgroundTabs() {
    if (sleepableTabs.length === 0) {
      showToast("No background tabs to sleep", "bedtime");
      return;
    }
    for (const t of sleepableTabs) {
      captureTabThumbnail(t.id);
      sleepTab(t.id);
    }
    showToast(
      `Put ${sleepableTabs.length} background ${sleepableTabs.length === 1 ? "tab" : "tabs"} to sleep`,
      "bedtime",
    );
  }

  const audibleTabs = useMemo(
    () => tabs.filter((t) => !t.closing && Boolean(t.audible)),
    [tabs],
  );

  function handleTabMediaControl(tabId: number, action: "toggle-play" | "next") {
    const wv = webviewRefs.current.get(tabId);
    if (!wv?.executeJavaScript) return;
    const script =
      action === "toggle-play"
        ? `(() => {
            const media = document.querySelector('video, audio');
            if (media) {
              if (media.paused) { media.play().catch(() => {}); } else { media.pause(); }
              return true;
            }
            const btn = document.querySelector('.ytp-play-button, [data-testid="control-button-playpause"]');
            if (btn) { btn.click(); return true; }
            return false;
          })()`
        : `(() => {
            const nextBtn = document.querySelector('.ytp-next-button, [data-testid="control-button-skip-forward"], [aria-label*="Next" i]');
            if (nextBtn) { nextBtn.click(); return true; }
            const media = document.querySelector('video, audio');
            if (media && Number.isFinite(media.duration)) {
              media.currentTime = Math.min(media.duration, media.currentTime + 10);
              return true;
            }
            return false;
          })()`;
    void wv.executeJavaScript(script).catch(() => {});
  }

  function handleMuteAllAudio() {
    const targets = tabsRef.current.filter((t) => !t.closing && Boolean(t.audible) && !t.muted);
    if (targets.length === 0) {
      showToast("All audible tabs are already muted", "volume_off");
      return;
    }
    for (const t of targets) {
      safeSetAudioMuted(webviewRefs.current.get(t.id), true);
      updateTab(t.id, { muted: true });
    }
    showToast("Muted all audible tabs", "volume_off");
  }

  function handleFocusOtherPane() {
    if (!activeSplitPair || !leftTab || !rightTab) return;
    const target = activeTabId === leftTab.id ? rightTab : leftTab;
    selectTab(target.id);
  }

  useKeyboardShortcuts({
    workspaces,
    activeWorkspaceId,
    handleSwitchWorkspace,
    reopenClosedTab: handleReopenClosedTab,
    addTab,
    closeTab: handleCloseTab,
    selectTab,
    stepTab,
    duplicateTab,
    tabs,
    workspaceTabs: workspaceTabs.filter((t) => !t.closing),
    activeTab,
    activeTabId,
    openInternalPage,
    toggleBookmark: handleToggleBookmark,
    handleNewWindow,
    handleNewIncognitoWindow,
    handlePrint,
    handleClearBrowsingData: () => setClearDataDialogOpen(true),
    handleZoomIn,
    handleZoomOut,
    handleZoomReset,
    handleFindInPage,
    handleFindClose,
    findOpen,
    handleToggleSplitView,
    handleToggleBookmarksBar,
    handleFocusOtherPane,
    handleGoBack,
    handleGoForward,
    handleToggleZenMode,
    zenMode,
    commandPaletteOpen,
    toggleCommandPalette: () => setCommandPaletteOpen((v) => !v),
    closeCommandPalette: () => setCommandPaletteOpen(false),
    homeSearchInputRef,
    addressInputRef,
    webviewRefs,
    setAiOpen,
  });

  function handleOpenHomepage(url: string) {
    const trimmed = url.trim();
    if (!trimmed || /^(axiom|browser):\/\/home$/i.test(trimmed)) {
      addTab();
      return;
    }
    navigateTo(trimmed);
  }

  function retryTabLoad(tabId: number, url: string) {
    updateTab(tabId, { error: undefined, loading: true });
    const wv = webviewRefs.current.get(tabId);
    if (wv) {
      wv.loadURL(url).catch((err) => {
        console.error(err);
      });
    }
  }

  function handleExportWorkspaceSnapshot() {
    const wsFolders = tabFolders.filter((f) => f.workspaceId === activeWorkspace.id);
    const folderNameById = new Map(wsFolders.map((f) => [f.id, f.name]));
    const openTabs = workspaceTabs
      .filter((t) => !t.closing && Boolean(t.initialUrl && !t.internalPage))
      .map((t) => ({
        title: t.title,
        url: t.url || t.initialUrl || "",
        pinned: Boolean(t.pinned),
        folderName: t.folderId ? folderNameById.get(t.folderId) : undefined,
      }));
    const snapshot = {
      version: 1,
      exportedAt: new Date().toISOString(),
      workspace: {
        name: activeWorkspace.name,
        icon: activeWorkspace.icon,
        color: activeWorkspace.color,
        isolatedSession: Boolean(activeWorkspace.isolatedSession),
      },
      folders: wsFolders.map((f) => f.name),
      tabs: openTabs,
    };
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const slug = activeWorkspace.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "workspace";
    const a = document.createElement("a");
    a.href = url;
    a.download = `axiom-workspace-${slug}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`Exported "${activeWorkspace.name}" snapshot`, "download");
  }

  function handleImportWorkspaceSnapshot(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || "")) as {
          workspace?: { name?: string; icon?: string; color?: string; isolatedSession?: boolean };
          folders?: string[];
          tabs?: Array<{ title?: string; url?: string; pinned?: boolean; folderName?: string }>;
        };
        const wsName = parsed.workspace?.name?.trim() || "Imported Workspace";
        const created = createWorkspace(
          wsName,
          parsed.workspace?.icon || "work",
          parsed.workspace?.color || "#C2562F",
          Boolean(parsed.workspace?.isolatedSession),
        );
        const folderIdByName = new Map<string, string>();
        for (const fName of parsed.folders ?? []) {
          if (typeof fName === "string" && fName.trim()) {
            const fld = createTabFolder(created.id, fName.trim());
            folderIdByName.set(fName.trim(), fld.id);
          }
        }
        setActiveWorkspaceId(created.id);
        switchWorkspace(created.id);
        const validTabs = (parsed.tabs ?? []).filter(
          (t) => typeof t.url === "string" && /^https?:\/\//i.test(t.url),
        );
        for (const t of validTabs) {
          const newId = addTab(t.url!, t.title, created.id, { background: true });
          if (t.pinned) togglePinTab(newId);
          else if (t.folderName && folderIdByName.has(t.folderName)) {
            moveTabToFolder(newId, folderIdByName.get(t.folderName));
          }
        }
        showToast(`Imported "${created.name}" (${validTabs.length} tabs)`, "upload_file");
      } catch {
        showToast("Invalid workspace snapshot file", "error");
      }
    };
    reader.readAsText(file);
  }

  function handleTidyWorkspaceTabs() {
    const looseTabs = workspaceTabs.filter(
      (t) =>
        !t.closing &&
        !t.pinned &&
        !t.folderId &&
        !t.internalPage &&
        Boolean(t.url || t.initialUrl),
    );
    if (looseTabs.length < 2) {
      showToast("Tabs are already tidy", "check_circle");
      return;
    }

    const categorize = (urlStr: string): string => {
      const host = hostnameOf(urlStr).toLowerCase();
      if (/(^|\.)(github|gitlab|stackoverflow|vercel|netlify|npmjs|codepen|replit|linear)\./.test(host) || host === "localhost" || host.startsWith("localhost:")) return "Development";
      if (/(^|\.)(youtube|youtu|spotify|twitch|netflix|vimeo|soundcloud)\./.test(host)) return "Media";
      if (/(^|\.)(wikipedia|medium|arxiv|notion|substack)\./.test(host) || host === "developer.mozilla.org" || host === "dev.to" || host.startsWith("docs.")) return "Docs & Reading";
      if (/(^|\.)(twitter|x|reddit|linkedin|discord|facebook|instagram|threads)\./.test(host)) return "Social";
      if (/(^|\.)(amazon|ebay|aliexpress|noon|jumia)\./.test(host)) return "Shopping";
      if (/(^|\.)(figma|dribbble|behance|canva|pinterest)\./.test(host)) return "Design";
      const parts = host.split(".");
      const base = parts.length >= 2 ? parts[parts.length - 2] : host;
      return base ? base.charAt(0).toUpperCase() + base.slice(1) : "Other";
    };

    const buckets = new Map<string, Tab[]>();
    for (const t of looseTabs) {
      const cat = categorize(t.url || t.initialUrl || "");
      const arr = buckets.get(cat) ?? [];
      arr.push(t);
      buckets.set(cat, arr);
    }

    let movedCount = 0;
    let folderCount = 0;
    const existingFolders = tabFolders.filter((f) => f.workspaceId === activeWorkspaceId);

    for (const [label, groupTabs] of buckets.entries()) {
      if (groupTabs.length < 2) continue;
      let folder = existingFolders.find((f) => f.name.toLowerCase() === label.toLowerCase());
      if (!folder) {
        folder = createTabFolder(activeWorkspaceId, label);
      }
      for (const t of groupTabs) {
        moveTabToFolder(t.id, folder.id);
        movedCount += 1;
      }
      folderCount += 1;
    }

    if (movedCount === 0) {
      showToast("No matching tab groups to tidy yet", "folder_open");
    } else {
      showToast(`Tidied ${movedCount} tabs into ${folderCount} ${folderCount === 1 ? "folder" : "folders"}`, "cleaning_services");
    }
  }

  function handleAddWorkspaceClip(quote: string, sourceTitle: string, sourceUrl: string) {
    addClip({
      workspaceId: activeWorkspaceId,
      quote,
      sourceTitle,
      sourceUrl,
    });
    showToast("Saved clip to workspace", "bookmark_added");
  }

  function handleRestoreArchivedTab(item: ArchivedTab) {
    restoreArchivedTab(item.id);
    addTab(item.url, item.title, item.workspaceId);
    setAddressQuery(item.url);
  }

  function renderWorkspaceHub() {
    const embeddedSidebar = !verticalTabs ? (
      <VerticalTabBar
        tabs={workspaceTabs}
        activeTabId={activeTabId}
        collapsed={false}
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
        onTabMediaControl={handleTabMediaControl}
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
        }}
        onSelectTab={(id) => {
          selectTab(id);
          setAddressQuery(tabs.find((t) => t.id === id)?.url ?? "");
        }}
        onCloseTab={(e, id) => { e.stopPropagation(); handleCloseTab(id); }}
        onAddTab={() => addTab()}
        draggedTabId={draggedTabId}
        dragOverTabId={dragOverTabId}
        onTabDragStart={(e, id) => {
          setDragSplitSide(null);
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
          setDragSplitSide(null);
          setDraggedTabId(null);
          setDragOverTabId(null);
        }}
        setDragOverTabId={setDragOverTabId}
        setDraggedTabId={setDraggedTabId}
        onOpenBookmarks={() => openInternalPage("bookmarks")}
        onOpenHistory={() => openInternalPage("history")}
        onOpenDownloads={() => openInternalPage("downloads")}
        onOpenWorkspaces={() => openInternalPage("workspaces")}
        isWorkspacesActive={activeTab?.internalPage === "workspaces"}
        activeDownloadCount={downloadsActiveCount}
        onSleepBackgroundTabs={handleSleepBackgroundTabs}
        sleepableTabCount={sleepableTabCount}
        audibleTabs={audibleTabs}
        onMuteAllAudio={handleMuteAllAudio}
        onTidyTabs={handleTidyWorkspaceTabs}
        archivedTabs={archivedTabs}
        onRestoreArchivedTab={handleRestoreArchivedTab}
        onClearWorkspaceArchive={() => clearWorkspaceArchive(activeWorkspaceId)}
      />
    ) : undefined;

    return (
      <div className="flex-1 min-h-0 h-full w-full flex flex-col bg-surface overflow-clip">
      <Suspense fallback={<LazyFallback />}>
        <LazyWorkspaceOverview
          key={activeWorkspaceId}
          activeWorkspace={activeWorkspace}
          workspaces={workspaces}
          tabCountByWorkspace={tabCountByWorkspace}
          onSelectWorkspace={handleSwitchWorkspace}
          onCreateWorkspace={() => setWorkspaceModal({ open: true, mode: "create" })}
          embeddedSidebar={embeddedSidebar}
          workspaceTabs={workspaceTabs}
          folders={tabFolders}
          query={query}
          onQueryChange={setQuery}
          homeSearchInputRef={homeSearchInputRef}
          searchEngineId={searchEngineId}
          isDark={isDark}
          onAskAI={(prompt) => {
            setAiOpen(true);
            setPendingAiRequest({ id: Date.now(), prompt });
            setQuery("");
          }}
          onOpenUrl={(url) => addTab(getSearchUrl(url))}
          onAddTab={() => addTab()}
          onSplitTab={handleSplitWithTab}
          onMoveTabToFolder={moveTabToFolder}
          onMoveTabToWorkspace={(tabId, wsId) => {
            moveTabToWorkspace(tabId, wsId);
          }}
          onSelectTab={(id) => {
            selectTab(id);
            setAddressQuery(tabs.find((t) => t.id === id)?.url ?? "");
          }}
          onCloseTab={(id) => handleCloseTab(id)}
          onTogglePinTab={togglePinTab}
          onEditWorkspace={(ws) => setWorkspaceModal({ open: true, mode: "edit", target: ws })}
          onSummarizeWorkspace={handleSummarizeWorkspace}
          onAutoGroupTabs={handleTidyWorkspaceTabs}
          onExportSnapshot={handleExportWorkspaceSnapshot}
          onImportSnapshot={handleImportWorkspaceSnapshot}
          reports={getWorkspaceReports(activeWorkspace.id)}
          clips={getWorkspaceClips(activeWorkspace.id)}
          onRunDeepResearch={(researchQuery) => {
            setAiOpen(true);
            setPendingAiRequest({
              id: Date.now(),
              prompt: researchQuery,
              isDeepResearch: true,
            });
          }}
          onRenameReport={renameReport}
          onDeleteReport={deleteReport}
          onExportReport={exportReportMarkdown}
          onAddClip={handleAddWorkspaceClip}
          onDeleteClip={deleteClip}
          onOpenWorkspacePdf={handleOpenWorkspacePdf}
        />
      </Suspense>
      </div>
    );
  }

  function handleHomeCommand(id: string) {
    switch (id) {
      case "split-view":
        handleToggleSplitView();
        break;
      case "settings":
        openInternalPage("settings");
        break;
      case "bookmarks":
        openInternalPage("bookmarks");
        break;
      case "history":
        openInternalPage("history");
        break;
      case "downloads":
        openInternalPage("downloads");
        break;
      case "workspaces":
        openInternalPage("workspaces");
        break;
      case "theme":
        setThemeMode(isDark ? "light" : "dark");
        break;
      case "palette":
        setCommandPaletteOpen(true);
        break;
      default:
        break;
    }
  }

  function renderNewTabContent() {
    const dest = newTabDest;
    if (dest === "workspace-hub") return renderWorkspaceHub();
    if (dest === "blank") return <div className="flex-1 min-h-0 h-full bg-surface" />;
    if (dest === "command-bar") {
      return (
        <NewTabCommandBar
          activeWorkspace={activeWorkspace}
          openTabs={workspaceTabs
            .filter((t) => !t.closing && (t.url || t.initialUrl))
            .map((t) => ({
              id: t.id,
              title: t.title,
              url: t.url || t.initialUrl || "",
              favicon: t.favicon,
            }))}
          bookmarks={bookmarks}
          recentHistory={recentHistory}
          shortcuts={shortcuts}
          onNavigate={navigateTo}
          onSelectTab={(id) => {
            selectTab(id);
            setAddressQuery(tabs.find((t) => t.id === id)?.url ?? "");
          }}
          onAskAI={(prompt) => {
            setAiOpen(true);
            setPendingAiRequest({ id: Date.now(), prompt });
            setQuery("");
          }}
          hasWallpaper={Boolean(
            bgImage && !activeTab?.initialUrl && !activeTab?.internalPage,
          )}
          bgIsDark={bgIsDark}
        />
      );
    }
    return (
      <HomePage
        activeWorkspace={activeWorkspace}
        tabCount={workspaceTabs.length}
        query={query}
        onQueryChange={setQuery}
        homeSearchInputRef={homeSearchInputRef}
        searchEngineId={searchEngineId}
        onSearchEngineChange={setSearchEngineId}
        isDark={isDark}
        onSearch={navigateTo}
        onAskAI={(prompt) => {
          setAiOpen(true);
          setPendingAiRequest({ id: Date.now(), prompt });
          setQuery("");
        }}
        onNavigate={navigateTo}
        shortcuts={shortcuts}
        onRemoveShortcut={removeShortcut}
        onOpenAddShortcut={() => {
          setNewName("");
          setNewUrl("");
          setAddError("");
          setAddOpen(true);
        }}
        bookmarks={bookmarks}
        recentHistory={recentHistory}
        openTabs={workspaceTabs.map((t) => ({
          id: t.id,
          title: t.title,
          url: t.url || t.initialUrl,
          favicon: t.favicon,
        }))}
        activeTabId={activeTabId}
        onSelectTab={handleSelectTabFromPalette}
        commands={[
          { id: "split-view", label: "Toggle Split View", icon: "dock_to_right" },
          { id: "settings", label: "Open Settings", icon: "settings" },
          { id: "bookmarks", label: "Open Bookmarks", icon: "bookmarks" },
          { id: "history", label: "Open History", icon: "history" },
          { id: "downloads", label: "Open Downloads", icon: "download" },
          { id: "workspaces", label: "Open Workspaces", icon: "grid_view" },
          { id: "theme", label: isDark ? "Switch to Light Mode" : "Switch to Dark Mode", icon: "bedtime" },
          { id: "palette", label: "Open Command Palette", icon: "terminal" },
        ]}
        onRunCommand={handleHomeCommand}
        hasWallpaper={Boolean(
          bgImage && !activeTab?.initialUrl && !activeTab?.internalPage,
        )}
        bgIsDark={bgIsDark}
      />
    );
  }

  function renderNonWebviewContent(tab: Tab) {
    if (tab.error) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center gap-gutter-md px-gutter-xl text-center bg-surface pointer-events-auto">
          <span className="material-symbols-outlined text-[40px] text-on-surface-variant" aria-hidden="true">error</span>
          <h2 className="font-headline text-headline-md text-on-surface">This page couldn’t be loaded</h2>
          <p className="font-body text-body-md text-on-surface-variant max-w-md">{tab.error}</p>
          {tab.url && (
            <p className="font-mono text-label-sm text-on-surface-variant/80 max-w-md truncate px-3 py-1 rounded-md bg-surface-container border border-outline-subtle" title={tab.url}>
              {tab.url}
            </p>
          )}
          <button
            className="inline-flex items-center gap-gutter-xs px-gutter-lg py-gutter-sm rounded-md bg-primary text-on-primary font-label text-label-md hover:bg-primary/90 transition-colors duration-hover-shift"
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
        <div className="flex-1 min-h-0 h-full w-full flex flex-col bg-surface overflow-clip">
        <Suspense fallback={<LazyFallback />}>
        <LazySettingsPage
          isDark={isDark}
          onToggleDarkMode={() => setThemeMode(isDark ? "light" : "dark")}
          themeMode={themeMode}
          onSetThemeMode={setThemeMode}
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
          frameMode={frameMode}
          onToggleFrameMode={handleToggleFrameMode}
          sidebarOnlyChrome={sidebarOnlyChrome}
          onToggleSidebarOnlyChrome={handleToggleSidebarOnlyChrome}
          workspaceFrameTint={workspaceFrameTint}
          onToggleWorkspaceFrameTint={handleToggleWorkspaceFrameTint}
          zenMode={zenMode}
          onToggleZenMode={handleToggleZenMode}
          brandAccentId={brandAccentId}
          onBrandAccentChange={setBrandAccentId}
          uiFontId={uiFontId}
          onUiFontChange={setUiFontId}
          uiDensity={uiDensity}
          onUiDensityChange={setUiDensity}
          autoArchiveHours={autoArchiveHours}
          onAutoArchiveHoursChange={setAutoArchiveHours}
          onLaunchOnboarding={() => setOnboardingOpen(true)}
        />
        </Suspense>
        </div>
      );
    }

    if (tab.internalPage === "bookmarks") {
      return (
        <div className="flex-1 min-h-0 h-full w-full flex flex-col bg-surface overflow-clip">
        <Suspense fallback={<LazyFallback />}>
        <LazyBookmarksPage
          bookmarks={bookmarks}
          folders={bookmarkFolders}
          onNavigate={(url: string) => navigateTo(url)}
          onRemoveBookmark={handleRemoveBookmark}
          onAddBookmark={addBookmark}
          onAddFolder={addFolder}
          onRenameFolder={renameFolder}
          onRemoveFolder={removeFolder}
          onMoveBookmark={moveBookmark}
          onReorderFolders={reorderFolders}
        />
        </Suspense>
        </div>
      );
    }

    if (tab.internalPage === "history") {
      return (
        <div className="flex-1 min-h-0 h-full w-full flex flex-col bg-surface overflow-clip">
        <Suspense fallback={<LazyFallback />}>
        <LazyHistoryPage
          entries={historyEntries}
          onOpen={(url: string) => navigateTo(url)}
          onRemove={removeHistoryEntries}
          onClearAll={clearHistory}
        />
        </Suspense>
        </div>
      );
    }

    if (tab.internalPage === "downloads") {
      return (
        <div className="flex-1 min-h-0 h-full w-full flex flex-col bg-surface overflow-clip">
        <Suspense fallback={<LazyFallback />}>
        <LazyDownloadsPanel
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
        </Suspense>
        </div>
      );
    }

    if (tab.internalPage === "workspaces") {
      return renderWorkspaceHub();
    }

    if (tab.internalPage === "pdf" && tab.pdfPath) {
      return (
        <Suspense fallback={<LazyFallback />}>
          <LazyPdfViewer
            pdfPath={tab.pdfPath}
            title={tab.title}
            onAskAi={(pdfPath) => {
              setRequestedPdfPath(pdfPath);
              setAiOpen(true);
            }}
          />
        </Suspense>
      );
    }

    return renderNewTabContent();
  }

  async function extractSingleTabContent(tab: Tab | undefined): Promise<string> {
    if (!tab) return "";
    if (tab.internalPage === "settings") {
      return [
        "Axiom Internal Page: Settings",
        `Theme: ${themeMode} (${isDark ? "dark" : "light"})`,
        `Vertical tabs: ${verticalTabs ? "on" : "off"}`,
        `Sidebar-only chrome: ${sidebarOnlyChrome ? "on" : "off"}`,
        `Floating frame mode: ${frameMode ? "on" : "off"}`,
        `Workspace frame tint: ${workspaceFrameTint ? "on" : "off"}`,
        `New tab destination: ${newTabDest}`,
        `Search engine: ${searchEngineId}`,
        `Auto-archive hours: ${autoArchiveHours}`,
      ].join("\n");
    }
    if (tab.internalPage === "bookmarks") {
      const sample = bookmarks.slice(0, 40).map((b) => `- ${b.title || b.url}: ${b.url}`);
      return [
        `Axiom Internal Page: Bookmarks (${bookmarks.length} total, ${bookmarkFolders.length} folders)`,
        sample.length > 0 ? sample.join("\n") : "(No bookmarks saved yet.)",
      ].join("\n");
    }
    if (tab.internalPage === "history") {
      const sample = historyEntries.slice(0, 30).map((h) => `- ${h.title || h.url}: ${h.url}`);
      return [
        `Axiom Internal Page: History (${historyEntries.length} entries)`,
        sample.length > 0 ? sample.join("\n") : "(History is empty.)",
      ].join("\n");
    }
    if (tab.internalPage === "downloads") {
      const sample = downloads.slice(0, 25).map((d) => `- ${d.fileName} (${d.state})`);
      return [
        `Axiom Internal Page: Downloads (${downloads.length} items, ${downloadsActiveCount} active)`,
        sample.length > 0 ? sample.join("\n") : "(No downloads yet.)",
      ].join("\n");
    }
    if (tab.internalPage === "workspaces") {
      const wsList = workspaces.map((w) => `- ${w.name}${w.id === activeWorkspaceId ? " (active)" : ""}`);
      return [
        `Axiom Internal Page: Workspaces (${workspaces.length} total)`,
        wsList.join("\n"),
      ].join("\n");
    }
    if (tab.internalPage === "pdf" && tab.pdfPath) {
      try {
        const bytes = await window.electronAPI.readPdfBytes(tab.pdfPath);
        const blob = new Blob([bytes as ArrayBuffer], { type: "application/pdf" });
        const form = new FormData();
        form.append("file", blob, tab.pdfPath.replace(/^.*[\\/]/, "") || "document.pdf");
        let backendBase = API_URL;
        try {
          const raw = window.localStorage.getItem("axiom-ai-backend-url")?.trim();
          if (raw && /^https?:\/\//i.test(raw)) {
            backendBase = raw.replace(/\/+$/, "");
          }
        } catch {
          // ignore storage errors
        }
        const res = await fetch(`${backendBase}/pdf/text`, { method: "POST", body: form });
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

  const [newTabDest, setNewTabDest] = useState<string>(() => {
    try {
      return localStorage.getItem("axiom-new-tab-dest") ?? "dashboard";
    } catch {
      return "dashboard";
    }
  });

  useEffect(() => {
    const syncNewTabDest = () => {
      try {
        setNewTabDest(localStorage.getItem("axiom-new-tab-dest") ?? "dashboard");
      } catch {
        setNewTabDest("dashboard");
      }
    };
    window.addEventListener("axiom-new-tab-dest-changed", syncNewTabDest);
    window.addEventListener("storage", syncNewTabDest);
    return () => {
      window.removeEventListener("axiom-new-tab-dest-changed", syncNewTabDest);
      window.removeEventListener("storage", syncNewTabDest);
    };
  }, []);

  const showHomeWallpaper = Boolean(
    bgImage &&
      !activeTab?.initialUrl &&
      !activeTab?.internalPage &&
      newTabDest !== "blank" &&
      newTabDest !== "workspace-hub",
  );
  const isSidebarOnly = verticalTabs && sidebarOnlyChrome && !htmlFullscreen;
  const isFrameActive = frameMode && !htmlFullscreen && !zenMode;
  const activeDragSplitSide = draggedTabId !== null ? dragSplitSide : null;
  const shellStyle: React.CSSProperties = {
    ...(workspaceFrameTint
      ? ({ "--ws-frame-color": activeWorkspace.color } as React.CSSProperties)
      : {}),
    ...(!isFrameActive && showHomeWallpaper
      ? { backgroundImage: `url(${bgImage})`, backgroundSize: "cover", backgroundPosition: "center" }
      : {}),
  };

  return (
    <div
      className={`w-full h-full flex flex-col text-on-surface overflow-hidden ${
        isFrameActive
          ? `axiom-frame-shell ${workspaceFrameTint ? "axiom-frame-tinted" : ""}`
          : "bg-surface"
      }`}
      style={shellStyle}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
    >
      {isFrameActive && isSidebarOnly && (
        <div className="h-2 shrink-0 chrome-drag" aria-hidden="true" />
      )}

      {zenMode && !isSidebarOnly && (
        <div
          aria-hidden="true"
          className="fixed top-0 left-0 right-0 h-2.5 z-50"
          onMouseEnter={showZenTop}
        />
      )}

      {!isSidebarOnly && (
      <div
        onMouseEnter={() => { if (zenMode) showZenTop(); }}
        onMouseLeave={scheduleHideZenTop}
        className={
          htmlFullscreen
            ? "hidden"
            : zenMode
              ? `fixed top-0 left-0 right-0 z-50 shadow-2xl backdrop-blur-xl transition-transform duration-200 ease-out ${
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
        onCloseTab={(e, id) => { e.stopPropagation(); handleCloseTab(id); }}
        onAddTab={() => addTab()}
        onTabDragStart={(e, id) => {
          setDragSplitSide(null);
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
            const srcTab = tabs.find((t) => t.id === sourceId);
            const dstTab = tabs.find((t) => t.id === targetId);
            const pinChanged = srcTab && dstTab && Boolean(srcTab.pinned) !== Boolean(dstTab.pinned);
            const nextPinned = Boolean(dstTab?.pinned);
            setTabs(prev => {
              const sourceIndex = prev.findIndex(t => t.id === sourceId);
              const targetIndex = prev.findIndex(t => t.id === targetId);
              if (sourceIndex < 0 || targetIndex < 0) return prev;
              const newTabs = [...prev];
              const [moved] = newTabs.splice(sourceIndex, 1);
              const updated = pinChanged ? { ...moved, pinned: nextPinned } : moved;
              newTabs.splice(targetIndex, 0, updated);
              return newTabs;
            });
            if (pinChanged) {
              showToast(nextPinned ? "Pinned tab" : "Unpinned tab", "push_pin");
            }
          }
          setDragSplitSide(null);
          setDraggedTabId(null); setDragOverTabId(null);
        }}
        setDragOverTabId={setDragOverTabId}
        setDraggedTabId={setDraggedTabId}
        setTabs={setTabs}
        onCloseTabById={(id) => handleCloseTab(id)}
        onCloseOthers={closeOthers}
        onCloseTabsToRight={closeTabsToRight}
        onDuplicateTab={duplicateTab}
        onTogglePinTab={togglePinTab}
        onToggleMuteTab={handleToggleMuteTab}
        onTabMediaControl={handleTabMediaControl}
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
        isMaximized={isMaximized}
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
        openTabs={workspaceWebTabs.map((t) => ({
          id: String(t.id),
          title: t.title || hostnameOf(t.url || t.initialUrl || ""),
          url: t.url || t.initialUrl || "",
        }))}
        onSelectTab={(tabId) => handleSelectTabFromPalette(Number(tabId))}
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
        downloads={downloads}
        onOpenFile={(filePath) => {
          if (/\.pdf$/i.test(filePath)) {
            openPdfInTab(filePath);
          } else {
            openDownloadedFile(filePath);
          }
        }}
        onShowInFolder={showDownloadedInFolder}
        onPauseDownload={pauseDownload}
        onCancelDownload={cancelDownload}
        bookmarksBarOpen={bookmarksBarOpen}
        onToggleBookmarksBar={handleToggleBookmarksBar}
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
        isWorkspacesPage={activeTab?.internalPage === "workspaces"}
        onOpenWorkspaces={() => openInternalPage("workspaces")}
        canReadingMode={Boolean(activeTab?.initialUrl && !activeTab?.internalPage)}
        isReadingMode={Boolean(readingArticleByTab[activeTabId])}
        onToggleReadingMode={() => void handleToggleReadingMode()}
        unifiedTopBar={verticalTabs}
        sidebarCollapsed={verticalCollapsed}
        onToggleSidebarCollapse={handleToggleVerticalCollapse}
        onSwitchToTopTabs={handleToggleVerticalTabs}
        workspaceColor={activeWorkspace.color}
        workspaceName={activeWorkspace.name}
        isIncognito={isIncognito}
        isIsolatedWorkspace={Boolean(activeWorkspace.isolatedSession)}
        isMaximized={isMaximized}
        onClearWorkspaceSession={() => {
          void window.electronAPI?.clearWorkspaceSession?.(activeWorkspace.id).then((ok) => {
            showToast(ok ? "Workspace session cleared" : "Couldn't clear workspace session", ok ? "delete_sweep" : "error");
          });
        }}
        onAskCurrentPage={handleAskCurrentPage}
      />
      {bookmarksBarOpen && !zenMode && (
        <BookmarksBar
          bookmarks={bookmarks}
          onOpenUrl={(url, background) => {
            if (!/^https?:\/\//i.test(url)) return;
            if (background) {
              addTab(url, undefined, undefined, { background: true });
            } else {
              navigateTo(url);
            }
          }}
          onOpenBookmarksPage={() => openInternalPage("bookmarks")}
          onRemoveBookmark={handleRemoveBookmark}
          onCloseBar={() => {
            setBookmarksBarOpen(false);
            try { localStorage.setItem("axiom-bookmarks-bar", "0"); } catch { /* ignore */ }
          }}
        />
      )}
      </div>
      )}

      {isSidebarOnly && bookmarksBarOpen && !zenMode && (
        <div className={isFrameActive ? "px-2 pb-1.5" : ""}>
          <BookmarksBar
            bookmarks={bookmarks}
            onOpenUrl={(url, background) => {
              if (!/^https?:\/\//i.test(url)) return;
              if (background) {
                addTab(url, undefined, undefined, { background: true });
              } else {
                navigateTo(url);
              }
            }}
            onOpenBookmarksPage={() => openInternalPage("bookmarks")}
            onRemoveBookmark={handleRemoveBookmark}
            onCloseBar={() => {
              setBookmarksBarOpen(false);
              try { localStorage.setItem("axiom-bookmarks-bar", "0"); } catch { /* ignore */ }
            }}
          />
        </div>
      )}

      <div
        className={`flex-1 flex min-h-0 relative ${
          isFrameActive
            ? isSidebarOnly
              ? "px-2 pb-2 gap-2"
              : "p-2 gap-2"
            : ""
        }`}
      >
        <div
          className={`pointer-events-none absolute top-0 left-0 right-0 z-40 h-[1.5px] bg-transparent overflow-hidden transition-opacity duration-focus-glow ${activeTab?.loading ? "opacity-100" : "opacity-0"}`}
        >
          {activeTab?.loading && <div className="loading-sweep-bar h-full w-2/5" />}
        </div>
        {verticalTabs && zenMode && (
          <div
            aria-hidden="true"
            className="fixed top-0 bottom-0 left-0 w-2.5 z-50"
            onMouseEnter={showZenSidebar}
          />
        )}
        {verticalTabs && !htmlFullscreen && (
          <div
            onMouseEnter={() => { if (zenMode) showZenSidebar(); }}
            onMouseLeave={scheduleHideZenSidebar}
            className={
              zenMode
                ? `fixed top-0 bottom-0 left-0 z-50 flex shadow-2xl backdrop-blur-xl bg-surface-container-low/95 border-r border-outline-subtle/40 transition-transform duration-200 ease-out ${
                    zenSidebarReveal ? "translate-x-0" : "-translate-x-full pointer-events-none"
                  }`
                : `flex min-h-0 ${!isFrameActive && workspaceFrameTint ? "axiom-frame-shell axiom-frame-tinted border-r border-outline-subtle/40" : ""}`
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
            onTabMediaControl={handleTabMediaControl}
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
              const target = tabs.find((t) => t.id === id);
              if (target && target.workspaceId && target.workspaceId !== activeWorkspaceId) {
                handleSelectTabFromPalette(id);
                return;
              }
              if (activeTab?.initialUrl && !activeTab.internalPage && id !== activeTabId) {
                captureTabThumbnail(activeTabId);
              }
              selectTab(id);
              setAddressQuery(target?.url ?? "");
            }}
            onCloseTab={(e, id) => { e.stopPropagation(); handleCloseTab(id); }}
            onAddTab={() => addTab()}
            draggedTabId={draggedTabId}
            dragOverTabId={dragOverTabId}
            onTabDragStart={(e, id) => {
              setDragSplitSide(null);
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
                const srcTab = tabs.find((t) => t.id === sourceId);
                const dstTab = tabs.find((t) => t.id === targetId);
                const pinChanged = srcTab && dstTab && Boolean(srcTab.pinned) !== Boolean(dstTab.pinned);
                const nextPinned = Boolean(dstTab?.pinned);
                setTabs((prev) => {
                  const sourceIndex = prev.findIndex((t) => t.id === sourceId);
                  const targetIndex = prev.findIndex((t) => t.id === targetId);
                  if (sourceIndex < 0 || targetIndex < 0) return prev;
                  const newTabs = [...prev];
                  const [moved] = newTabs.splice(sourceIndex, 1);
                  const updated = pinChanged ? { ...moved, pinned: nextPinned } : moved;
                  newTabs.splice(targetIndex, 0, updated);
                  return newTabs;
                });
                if (pinChanged) {
                  showToast(nextPinned ? "Pinned tab" : "Unpinned tab", "push_pin");
                }
              }
              setDragSplitSide(null);
              setDraggedTabId(null);
              setDragOverTabId(null);
            }}
            setDragOverTabId={setDragOverTabId}
            setDraggedTabId={setDraggedTabId}
            onOpenBookmarks={() => openInternalPage("bookmarks")}
            onOpenHistory={() => openInternalPage("history")}
            onOpenDownloads={() => openInternalPage("downloads")}
            onOpenWorkspaces={() => openInternalPage("workspaces")}
            isWorkspacesActive={activeTab?.internalPage === "workspaces"}
            activeDownloadCount={downloadsActiveCount}
            onSleepBackgroundTabs={handleSleepBackgroundTabs}
            sleepableTabCount={sleepableTabCount}
            audibleTabs={audibleTabs}
            onMuteAllAudio={handleMuteAllAudio}
            onTidyTabs={handleTidyWorkspaceTabs}
            archivedTabs={archivedTabs}
            onRestoreArchivedTab={handleRestoreArchivedTab}
            onClearWorkspaceArchive={() => clearWorkspaceArchive(activeWorkspaceId)}
            frameMode={isFrameActive || (!zenMode && workspaceFrameTint)}
            sidebarOnlyChrome={isSidebarOnly}
            activeTab={activeTab}
            canGoBack={effectiveCanGoBack}
            canGoForward={effectiveCanGoForward}
            addressQuery={addressQuery}
            setAddressQuery={setAddressQuery}
            onAddressSearch={(text) => navigateTo(text ?? addressQuery)}
            addressInputRef={addressInputRef}
            onBack={handleGoBack}
            onForward={handleGoForward}
            onReload={() => {
              if (activeTab?.initialUrl && !activeTab.internalPage) {
                safeReloadWebview(webviewRefs.current.get(activeTabId));
              }
            }}
            onStop={() => safeStopWebview(webviewRefs.current.get(activeTabId))}
            isCurrentBookmarked={isBookmarked(activeTab?.url)}
            onToggleBookmark={() =>
              handleToggleBookmark(
                activeTab?.title || activeTab?.url || "",
                activeTab?.url || "",
                activeTab?.favicon,
              )
            }
            aiOpen={aiOpen}
            onToggleAi={() => setAiOpen((open) => !open)}
            isSplitView={Boolean(activeSplitPair)}
            onToggleSplitView={handleToggleSplitView}
            onOpenSettings={() => openInternalPage("settings")}
            onOpenCommandPalette={() => setCommandPaletteOpen(true)}
            isMaximized={isMaximized}
          />
          </div>
        )}
        <div
          ref={splitContainerRef}
          className={`flex-1 min-w-0 flex flex-col min-h-0 relative ${
            isFrameActive
              ? "axiom-viewport-card bg-surface overflow-clip"
              : "overflow-hidden"
          }`}
          style={
            isFrameActive && showHomeWallpaper
              ? {
                  backgroundImage: `url(${bgImage})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }
              : undefined
          }
        >
          {draggedTabId !== null &&
            draggedTabId !== activeTabId &&
            activeTab?.internalPage !== "workspaces" &&
            tabs.find((t) => t.id === draggedTabId)?.internalPage !== "workspaces" && (
            <div className="absolute inset-0 z-40 pointer-events-none">
              {(["left", "right"] as const).map((side) => {
                const active = activeDragSplitSide === side;
                return (
                  <div
                    key={side}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      if (dragSplitSide !== side) setDragSplitSide(side);
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                        setDragSplitSide((prev) => (prev === side ? null : prev));
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const raw =
                        Number(e.dataTransfer.getData("application/x-axiom-tab-id")) ||
                        Number(e.dataTransfer.getData("text/plain")) ||
                        draggedTabId;
                      if (raw && raw !== activeTabId) {
                        handleSplitWithTabOnSide(raw, side);
                        showToast("Opened in Split View", "vertical_split");
                      }
                      setDragSplitSide(null);
                      setDraggedTabId(null);
                      setDragOverTabId(null);
                    }}
                    className={`absolute pointer-events-auto flex items-center justify-center transition-all duration-150 ${
                      active
                        ? side === "left"
                          ? "inset-y-3 left-3 w-[calc(50%-18px)] rounded-2xl border-2 border-primary/70 bg-primary/14 backdrop-blur-[2px]"
                          : "inset-y-3 right-3 w-[calc(50%-18px)] rounded-2xl border-2 border-primary/70 bg-primary/14 backdrop-blur-[2px]"
                        : side === "left"
                          ? verticalTabs
                            ? "top-0 bottom-0 left-5 w-[26%] bg-transparent"
                            : "top-0 bottom-0 left-0 w-[30%] bg-transparent"
                          : "top-0 bottom-0 right-0 w-[30%] bg-transparent"
                    }`}
                  >
                    {active && (
                      <div className="px-5 py-3 rounded-2xl border border-primary/55 bg-surface-container/95 text-on-surface shadow-lg flex items-center gap-2.5">
                        <span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">
                          vertical_split
                        </span>
                        <span className="font-label text-label-md">
                          {side === "left" ? "Drop to Split Left" : "Drop to Split Right"}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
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
                className={`webview-host ${showWebviewHost ? "visible" : ""} ${activeSplitPair ? "!absolute !inset-0" : ""} ${isDraggingSplit || draggedTabId !== null ? "pointer-events-none" : ""}`}
              >
                {tabs.filter((t) => !t.sleeping && Boolean(t.mountedWebviewUrl || t.initialUrl) && (!t.internalPage || Boolean(t.homeForwardState?.initialUrl))).map((tab) => {
                  const seedUrl = tab.mountedWebviewUrl || tab.initialUrl!;
                  const tabShowsWebview = Boolean(
                    tab.initialUrl && !tab.internalPage && !tab.error && !readingArticleByTab[tab.id],
                  );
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

                  const tabWs = workspaces.find((w) => w.id === (tab.workspaceId ?? activeWorkspaceId));
                  const partition = isIncognito
                    ? "temp:incognito"
                    : tabWs?.isolatedSession
                      ? `persist:ws-${tabWs.id}`
                      : undefined;
                  return (
                    <webview
                      key={`${tab.id}-${tab.webviewInstanceId ?? 0}-${partition ?? "default"}`}
                      ref={getWebviewRef(tab.id, seedUrl)}
                      src={seedUrl}
                      partition={partition}
                      webpreferences="contextIsolation=yes,nodeIntegration=no,sandbox=yes"
                      className={`browser-webview ${isVisible ? "active" : ""}`}
                      style={style}
                    />
                  );
                })}
                {!activeSplitPair && activeTab?.error && (
                  <div className="webview-error-overlay">
                    {renderNonWebviewContent(activeTab)}
                  </div>
                )}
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
                    side="left"
                    isFocused={activeTabId === leftTab.id}
                    canSwap={Boolean(rightTab)}
                    splitRatio={splitRatio}
                    onSetSplitRatio={handleSetSplitPreset}
                    onFocus={() => selectTab(leftTab.id)}
                    onReload={() => safeReloadWebview(webviewRefs.current.get(leftTab.id))}
                    onCopyUrl={() => {
                      if (leftTab.url) {
                        void navigator.clipboard?.writeText(leftTab.url).catch(() => {});
                        showToast("URL copied", "link");
                      }
                    }}
                    onSwap={handleSwapSplitPanes}
                    onDetach={() => handleExitSplitToTab(leftTab.id)}
                    onClose={() => handleCloseSplitPane("left")}
                  />
                </div>
                {(!leftTab.initialUrl || leftTab.internalPage || leftTab.error) && !readingArticleByTab[leftTab.id] && (
                  <div className="flex-1 flex flex-col min-h-0 pointer-events-auto overflow-hidden">
                    {renderNonWebviewContent(leftTab)}
                  </div>
                )}
                {readingArticleByTab[leftTab.id] && (
                  <div className="relative flex-1 flex flex-col min-h-0 pointer-events-auto overflow-hidden bg-surface">
                    <Suspense fallback={<LazyFallback />}>
                    <LazyReadingModeOverlay
                      article={readingArticleByTab[leftTab.id] ?? null}
                      onClose={() => clearReadingMode(leftTab.id)}
                      onSummarize={() => {
                        const art = readingArticleByTab[leftTab.id];
                        if (!art) return;
                        setAiOpen(true);
                        setPendingAiRequest({
                          id: nextEventId(),
                          prompt: `Summarize the article "${art.title}" clearly with key takeaways.`,
                        });
                      }}
                      onSaveClip={(quote, title, url) => {
                        addClip({
                          workspaceId: activeWorkspaceId,
                          quote,
                          sourceTitle: title,
                          sourceUrl: url,
                        });
                        showToast("Saved clip to workspace", "bookmark_added");
                      }}
                      onAskSelection={(text) => {
                        setAiOpen(true);
                        setPendingAiRequest({
                          id: nextEventId(),
                          prompt: `Explain this excerpt clearly:\n\n"${text}"`,
                        });
                      }}
                    />
                    </Suspense>
                  </div>
                )}
              </div>

              {/* Resizable divider */}
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize split panes"
                aria-valuenow={Math.round(splitRatio * 100)}
                aria-valuemin={25}
                aria-valuemax={75}
                onPointerDown={handleSplitDividerPointerDown}
                onDoubleClick={() => setSplitRatio(0.5)}
                title="Drag to resize · Double-click to reset 50/50"
                className="relative w-[6px] shrink-0 cursor-col-resize pointer-events-auto flex items-center justify-center bg-surface-container-low/80 hover:bg-primary/25 transition-colors group"
              >
                <span
                  aria-hidden="true"
                  className={`w-[2px] h-10 rounded-full transition-colors ${
                    isDraggingSplit ? "bg-primary" : "bg-outline-subtle group-hover:bg-primary"
                  }`}
                />
                {isDraggingSplit && (
                  <span
                    aria-live="polite"
                    className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-30 whitespace-nowrap rounded-full bg-surface-container border border-outline-subtle px-2.5 py-0.5 text-[11px] font-mono tabular-nums text-on-surface shadow-lg"
                  >
                    {Math.round(splitRatio * 100)}% · {Math.round((1 - splitRatio) * 100)}%
                  </span>
                )}
              </div>

              {/* Right split pane */}
              <div className="flex-1 flex flex-col min-w-0 min-h-0">
                <div className="pointer-events-auto">
                  <SplitPaneHeader
                    tab={rightTab}
                    side="right"
                    isFocused={Boolean(rightTab && activeTabId === rightTab.id)}
                    canSwap={Boolean(rightTab)}
                    splitRatio={splitRatio}
                    onSetSplitRatio={handleSetSplitPreset}
                    onFocus={() => {
                      if (rightTab) selectTab(rightTab.id);
                    }}
                    onReload={rightTab ? () => safeReloadWebview(webviewRefs.current.get(rightTab.id)) : undefined}
                    onCopyUrl={rightTab?.url ? () => {
                      void navigator.clipboard?.writeText(rightTab.url).catch(() => {});
                      showToast("URL copied", "link");
                    } : undefined}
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
                ) : readingArticleByTab[rightTab.id] ? (
                  <div className="relative flex-1 flex flex-col min-h-0 pointer-events-auto overflow-hidden bg-surface">
                    <Suspense fallback={<LazyFallback />}>
                    <LazyReadingModeOverlay
                      article={readingArticleByTab[rightTab.id] ?? null}
                      onClose={() => clearReadingMode(rightTab.id)}
                      onSummarize={() => {
                        const art = readingArticleByTab[rightTab.id];
                        if (!art) return;
                        setAiOpen(true);
                        setPendingAiRequest({
                          id: nextEventId(),
                          prompt: `Summarize the article "${art.title}" clearly with key takeaways.`,
                        });
                      }}
                      onSaveClip={(quote, title, url) => {
                        addClip({
                          workspaceId: activeWorkspaceId,
                          quote,
                          sourceTitle: title,
                          sourceUrl: url,
                        });
                        showToast("Saved clip to workspace", "bookmark_added");
                      }}
                      onAskSelection={(text) => {
                        setAiOpen(true);
                        setPendingAiRequest({
                          id: nextEventId(),
                          prompt: `Explain this excerpt clearly:\n\n"${text}"`,
                        });
                      }}
                    />
                    </Suspense>
                  </div>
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
          {activeTab?.internalPage && (
            <div className="flex-1 min-h-0 h-full w-full flex flex-col bg-surface overflow-clip">
          {activeTab.internalPage === "settings" && (
            <Suspense fallback={<LazyFallback />}>
            <LazySettingsPage
              isDark={isDark}
              onToggleDarkMode={() => setThemeMode(isDark ? "light" : "dark")}
              themeMode={themeMode}
              onSetThemeMode={setThemeMode}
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
              frameMode={frameMode}
              onToggleFrameMode={handleToggleFrameMode}
              sidebarOnlyChrome={sidebarOnlyChrome}
              onToggleSidebarOnlyChrome={handleToggleSidebarOnlyChrome}
              workspaceFrameTint={workspaceFrameTint}
              onToggleWorkspaceFrameTint={handleToggleWorkspaceFrameTint}
              zenMode={zenMode}
              onToggleZenMode={handleToggleZenMode}
              brandAccentId={brandAccentId}
              onBrandAccentChange={setBrandAccentId}
              uiFontId={uiFontId}
              onUiFontChange={setUiFontId}
              uiDensity={uiDensity}
              onUiDensityChange={setUiDensity}
              autoArchiveHours={autoArchiveHours}
              onAutoArchiveHoursChange={setAutoArchiveHours}
              onLaunchOnboarding={() => setOnboardingOpen(true)}
            />
            </Suspense>
          )}

          {activeTab.internalPage === "bookmarks" && (
            <Suspense fallback={<LazyFallback />}>
            <LazyBookmarksPage
              bookmarks={bookmarks}
              folders={bookmarkFolders}
              onNavigate={(url: string) => navigateTo(url)}
              onRemoveBookmark={handleRemoveBookmark}
              onAddBookmark={addBookmark}
              onAddFolder={addFolder}
              onRenameFolder={renameFolder}
              onRemoveFolder={removeFolder}
              onMoveBookmark={moveBookmark}
              onReorderFolders={reorderFolders}
            />
            </Suspense>
          )}

          {activeTab.internalPage === "history" && (
            <Suspense fallback={<LazyFallback />}>
            <LazyHistoryPage
              entries={historyEntries}
              onOpen={(url: string) => navigateTo(url)}
              onRemove={removeHistoryEntries}
              onClearAll={clearHistory}
            />
            </Suspense>
          )}

          {activeTab.internalPage === "downloads" && (
            <Suspense fallback={<LazyFallback />}>
            <LazyDownloadsPanel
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
            </Suspense>
          )}

          {activeTab.internalPage === "workspaces" && renderWorkspaceHub()}

          {activeTab.internalPage === "pdf" && activeTab.pdfPath && (
            <Suspense fallback={<LazyFallback />}>
              <LazyPdfViewer
                pdfPath={activeTab.pdfPath}
                title={activeTab.title}
                onAskAi={(pdfPath) => {
                  setRequestedPdfPath(pdfPath);
                  setAiOpen(true);
                }}
              />
            </Suspense>
          )}
            </div>
          )}

          {!activeTab?.initialUrl && !activeTab?.internalPage && renderNewTabContent()}
          {readingArticleByTab[activeTabId] && (
            <Suspense fallback={<LazyFallback />}>
            <LazyReadingModeOverlay
              article={readingArticleByTab[activeTabId] ?? null}
              onClose={() => clearReadingMode(activeTabId)}
              onSummarize={() => {
                const art = readingArticleByTab[activeTabId];
                if (!art) return;
                setAiOpen(true);
                setPendingAiRequest({
                  id: nextEventId(),
                  prompt: `Summarize the article "${art.title}" clearly with key takeaways.`,
                });
              }}
              onSaveClip={(quote, title, url) => {
                addClip({
                  workspaceId: activeWorkspaceId,
                  quote,
                  sourceTitle: title,
                  sourceUrl: url,
                });
                showToast("Saved clip to workspace", "bookmark_added");
              }}
              onAskSelection={(text) => {
                setAiOpen(true);
                setPendingAiRequest({
                  id: nextEventId(),
                  prompt: `Explain this excerpt clearly:\n\n"${text}"`,
                });
              }}
            />
            </Suspense>
          )}
            </>
          )}
        </div>

        {/* AI Assistant Panel */}
        <div className={htmlFullscreen ? "hidden" : "contents"}>
        <Suspense fallback={null}>
        <LazyAIChat
          isOpen={aiOpen && !htmlFullscreen}
          onClose={() => setAiOpen(false)}
          onOpen={() => setAiOpen(true)}
          activeUrl={activeTab?.url}
          activeTitle={
            activeSplitPair && leftTab && rightTab
              ? `${leftTab.title} | ${rightTab.title}`
              : activeTab?.title
          }
          isSplitView={Boolean(activeSplitPair && leftTab && rightTab)}
          isWorkspacesPage={activeTab?.internalPage === "workspaces"}
          workspaceId={activeWorkspaceId}
          workspaceName={activeWorkspace.name}
          workspaceColor={activeWorkspace.color}
          workspaceIcon={activeWorkspace.icon}
          workspaceWebTabCount={workspaceWebTabs.length}
          getWorkspaceContent={extractWorkspaceContent}
          pendingAiRequest={pendingAiRequest}
          onPendingPromptConsumed={() => setPendingAiRequest(null)}
          initialPdfPath={requestedPdfPath}
          onInitialPdfConsumed={() => setRequestedPdfPath(null)}
          workspaceTabs={workspaceWebTabs.map((t) => ({
            id: String(t.id),
            title: t.title || "Untitled",
            url: t.url || t.initialUrl || "",
          }))}
          onExtractTabContent={async (tabId) => {
            const target = workspaceWebTabs.find((t) => String(t.id) === tabId);
            return extractSingleTabContent(target);
          }}
          onOpenUrl={(url, background) => {
            if (!/^https?:\/\//i.test(url)) return;
            if (background) {
              addTab(url, undefined, undefined, { background: true });
            } else {
              addTab(url);
            }
          }}
          onSaveWorkspaceNote={handleAddWorkspaceClip}
          onSaveResearchReport={(report) => {
            if (
              !report.markdown?.trim() ||
              /^(?:AI Assistant couldn['’]?t reach the backend server\.|Unable to reach the AI backend\.)/i.test(
                report.markdown.trim(),
              )
            ) {
              return;
            }
            addReport({
              workspaceId: activeWorkspaceId,
              title: report.title,
              summary: report.summary,
              markdown: report.markdown,
              sources: report.sources.map((s, idx) => ({
                id: `${Date.now()}-${idx}`,
                title: s.title,
                url: s.url,
              })),
            });
            showToast("Saved research report to workspace");
          }}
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
        </Suspense>
        </div>
      </div>
      {commandPaletteOpen && (
        <Suspense fallback={null}>
        <LazyCommandPalette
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
        frameMode={frameMode}
        sidebarOnlyChrome={sidebarOnlyChrome}
        workspaceFrameTint={workspaceFrameTint}
        searchEngineId={searchEngineId}
        onSelectTab={handleSelectTabFromPalette}
        onNavigate={(url) => navigateTo(url)}
        onNavigateUrl={(url) => navigateTo(url)}
        onAskAi={(prompt) => {
          setAiOpen(true);
          setPendingAiRequest({ id: nextEventId(), prompt });
        }}
        onAutoGroupTabs={handleTidyWorkspaceTabs}
        onAction={(actionId: CommandActionId) => {
          switch (actionId) {
            case "workspaces": openInternalPage("workspaces"); break;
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
            case "clear-data": setClearDataDialogOpen(true); break;
            case "zen-mode": handleToggleZenMode(); break;
            case "reading-mode": void handleToggleReadingMode(); break;
            case "mute-tab": handleToggleMuteTab(activeTabId); break;
            case "frame-mode": handleToggleFrameMode(); break;
            case "sidebar-only": handleToggleSidebarOnlyChrome(); break;
            case "frame-tint": handleToggleWorkspaceFrameTint(); break;
          }
        }}
        onToggleSplitView={handleToggleSplitView}
        onFocusOtherSplitPane={handleFocusOtherPane}
        onReopenClosedTab={handleReopenClosedTab}
        onMuteAllAudio={handleMuteAllAudio}
        hasAudibleTabs={audibleTabs.length > 0}
        onToggleBookmarksBar={handleToggleBookmarksBar}
        bookmarksBarOpen={bookmarksBarOpen}
        onSleepBackgroundTabs={handleSleepBackgroundTabs}
        sleepableTabCount={sleepableTabCount}
      />
        </Suspense>
      )}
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
        onPeekLink={(url) => {
          try {
            const parsed = new URL(url);
            if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return;
            const partition = isIncognito
              ? "temp:incognito"
              : activeWorkspace?.isolatedSession
                ? `persist:ws-${activeWorkspace.id}`
                : undefined;
            setPeekLink({ id: nextEventId(), url: parsed.toString(), partition });
          } catch {
            // ignore invalid URLs
          }
        }}
        onOpenLinkSplit={(url) => {
          handleOpenUrlInSplit(url);
        }}
        onCopyCleanLink={(cleanUrl) => {
          void navigator.clipboard?.writeText(cleanUrl).catch(() => {});
          showToast("Clean link copied", "link");
        }}
        onCopyMarkdown={(md) => {
          void navigator.clipboard?.writeText(md).catch(() => {});
          showToast("Copied as Markdown", "format_quote");
        }}
        onAskAI={(prompt) => {
          setAiOpen(true);
          setPendingAiRequest({ id: nextEventId(), prompt });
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
      {peekLink && (
        <LinkPeekModal
          key={peekLink.id}
          url={peekLink.url}
          initialTitle={peekLink.title}
          partition={peekLink.partition}
          onClose={() => setPeekLink(null)}
          onExpandToTab={(url, title) => {
            addTab(url, title);
            setPeekLink(null);
          }}
          onOpenInSplit={(url) => {
            handleOpenUrlInSplit(url);
            setPeekLink(null);
          }}
          onAskAi={(url, title) => {
            setPeekLink(null);
            setAiOpen(true);
            setPendingAiRequest({
              id: nextEventId(),
              prompt: `Summarize and explain this link${title ? ` ("${title}")` : ""}: ${url}`,
            });
          }}
          onCopyUrl={(url) => {
            void navigator.clipboard?.writeText(url).catch(() => {});
            showToast("Link copied", "link");
          }}
        />
      )}
      <WorkspaceModal
        isOpen={workspaceModal.open}
        mode={workspaceModal.mode}
        initialWorkspace={workspaceModal.target}
        onClose={() => setWorkspaceModal({ open: false, mode: "create" })}
        onSubmit={workspaceModal.mode === "edit" ? handleEditWorkspaceSubmit : handleCreateWorkspaceSubmit}
        onClearWorkspaceSession={async (wsId) => {
          const ok = await window.electronAPI?.clearWorkspaceSession?.(wsId);
          showToast(ok ? "Workspace session cleared" : "Couldn't clear workspace session", ok ? "delete_sweep" : "error");
        }}
      />
      <StatusUrlPill url={hoverTargetUrl} />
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
            {addError && <p className="font-body text-body-sm text-red-600 dark:text-red-400">{addError}</p>}
            <div className="flex items-center justify-end gap-gutter-sm pt-gutter-xs">
              <button type="button" className="px-gutter-md py-gutter-sm rounded-md font-label text-label-md text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-colors duration-hover-shift" onClick={() => setAddOpen(false)}>Cancel</button>
              <button type="submit" className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded-md bg-primary text-on-primary font-label text-label-md hover:bg-primary/90 transition-colors duration-hover-shift">
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">add</span>
                Add shortcut
              </button>
            </div>
          </form>
        </div>
      )}
      <ConfirmDialog
        isOpen={clearDataDialogOpen}
        title="Clear browsing data?"
        description="This permanently deletes your browsing history, cached files, cookies, and completed downloads list."
        confirmLabel="Clear data"
        cancelLabel="Cancel"
        destructive
        onCancel={() => setClearDataDialogOpen(false)}
        onConfirm={() => {
          setClearDataDialogOpen(false);
          void handleClearBrowsingData();
        }}
      />
      <OnboardingModal
        isOpen={onboardingOpen}
        onComplete={handleCompleteOnboarding}
        onClose={handleCompleteOnboarding}
        themeMode={themeMode}
        onSetThemeMode={setThemeMode}
        brandAccentId={brandAccentId}
        onBrandAccentChange={setBrandAccentId}
        uiFontId={uiFontId}
        onUiFontChange={setUiFontId}
        uiDensity={uiDensity}
        onUiDensityChange={setUiDensity}
        onImportBookmarksHtml={importBookmarksHtml}
      />
      {!verticalTabs && audibleTabs.length > 0 && (
        <NowPlayingChip
          floating
          audibleTabs={audibleTabs}
          activeTabId={activeTabId}
          onSelectTab={handleSelectTabFromPalette}
          onToggleMute={handleToggleMuteTab}
          onMuteAll={handleMuteAllAudio}
        />
      )}
      <ZenExitPill zenMode={zenMode && !htmlFullscreen && !zenTopReveal && !zenSidebarReveal} onExitZen={handleToggleZenMode} />
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default App;
