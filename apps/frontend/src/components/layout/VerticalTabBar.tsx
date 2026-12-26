import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type {
  DragEvent as ReactDragEvent,
  FormEvent,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent,
  RefObject,
} from "react";
import type { Tab, TabFolder, Workspace } from "../../types/browser";
import type { ArchivedTab } from "../../hooks/useArchivedTabs";
import { SiteFavicon } from "../common/SiteFavicon";
import { AxiomAiIcon } from "../common/AxiomAiIcon";
import {
  BookmarkRibbonIcon,
  DownloadsCircleIcon,
  HistoryClockIcon,
  ReloadLoopIcon,
} from "../common/ToolbarIcons";
import { NowPlayingChip } from "../common/NowPlayingChip";
import { WorkspaceSwitcher } from "../workspaces/WorkspaceSwitcher";

interface VerticalTabBarProps {
  tabs: Tab[];
  activeTabId: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSwitchToTopTabs: () => void;
  splitTabIds?: Set<number>;
  workspaces: Workspace[];
  activeWorkspace: Workspace;
  tabCountByWorkspace: Record<string, number>;
  folders: TabFolder[];
  onCreateFolder: (name: string) => void;
  onRenameFolder: (folderId: string, name: string) => void;
  onDeleteFolder: (folderId: string) => void;
  onToggleFolder: (folderId: string) => void;
  onMoveTabToFolder: (tabId: number, folderId: string | undefined) => void;
  onTogglePinTab: (id: number) => void;
  onToggleMuteTab?: (id: number) => void;
  onTabMediaControl?: (id: number, action: "toggle-play" | "next") => void;
  onSleepTab?: (id: number) => void;
  onDuplicateTab: (id: number) => void;
  onCloseOthers: (id: number) => void;
  onSplitTab?: (id: number) => void;
  onSelectWorkspace: (id: string) => void;
  onCreateWorkspace: () => void;
  onEditWorkspace: (workspace: Workspace) => void;
  onDeleteWorkspace: (workspace: Workspace) => void;
  onDropTabToWorkspace?: (tabId: number, workspaceId: string) => void;
  onSelectTab: (id: number) => void;
  onCloseTab: (event: MouseEvent, id: number) => void;
  onAddTab: () => void;
  draggedTabId: number | null;
  dragOverTabId: number | null;
  onTabDragStart: (event: ReactDragEvent<HTMLDivElement>, id: number) => void;
  onTabDrop: (event: ReactDragEvent<HTMLDivElement>, targetId: number) => void;
  setDragOverTabId: (id: number | null) => void;
  setDraggedTabId: (id: number | null) => void;
  onOpenBookmarks?: () => void;
  onOpenHistory?: () => void;
  onOpenDownloads?: () => void;
  onOpenWorkspaces?: () => void;
  isWorkspacesActive?: boolean;
  activeDownloadCount?: number;
  onSleepBackgroundTabs?: () => void;
  sleepableTabCount?: number;
  audibleTabs?: Tab[];
  onMuteAllAudio?: () => void;
  onTidyTabs?: () => void;
  archivedTabs?: ArchivedTab[];
  onRestoreArchivedTab?: (item: ArchivedTab) => void;
  onClearWorkspaceArchive?: () => void;
  /** Floating Frame & Sidebar-Only Chrome mode (Arc/Zen Option B) */
  frameMode?: boolean;
  sidebarOnlyChrome?: boolean;
  activeTab?: Tab;
  canGoBack?: boolean;
  canGoForward?: boolean;
  addressQuery?: string;
  setAddressQuery?: (query: string) => void;
  onAddressSearch?: (text?: string) => void;
  addressInputRef?: RefObject<HTMLInputElement | null>;
  onBack?: () => void;
  onForward?: () => void;
  onReload?: () => void;
  onStop?: () => void;
  isCurrentBookmarked?: boolean;
  onToggleBookmark?: () => void;
  aiOpen?: boolean;
  onToggleAi?: () => void;
  isSplitView?: boolean;
  onToggleSplitView?: () => void;
  onOpenSettings?: () => void;
  onOpenCommandPalette?: () => void;
  isMaximized?: boolean;
}

function getArchiveHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, "") || rawUrl;
  } catch {
    return rawUrl;
  }
}

function formatArchiveRelativeTime(timestamp: number): string {
  const diffMs = Math.max(0, Date.now() - timestamp);
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

interface ContextMenuState {
  id: number;
  x: number;
  y: number;
}

const INTERNAL_PREVIEW_META: Record<
  string,
  { icon: string; label: string; description: string; route: string }
> = {
  settings: {
    icon: "settings",
    label: "Settings",
    description: "Browser preferences & appearance",
    route: "axiom://settings",
  },
  history: {
    icon: "history",
    label: "History",
    description: "Previously visited pages",
    route: "axiom://history",
  },
  bookmarks: {
    icon: "bookmarks",
    label: "Bookmarks",
    description: "Saved sites & folders",
    route: "axiom://bookmarks",
  },
  downloads: {
    icon: "download",
    label: "Downloads",
    description: "Downloaded files & progress",
    route: "axiom://downloads",
  },
  workspaces: {
    icon: "grid_view",
    label: "Workspaces",
    description: "Workspace hub, reports & files",
    route: "axiom://workspaces",
  },
  pdf: {
    icon: "picture_as_pdf",
    label: "PDF Viewer",
    description: "In-app PDF document",
    route: "axiom://pdf",
  },
};

type ContextMenuItem =
  | { kind: "separator" }
  | {
      kind: "item";
      label: string;
      icon?: string;
      disabled: boolean;
      destructive?: boolean;
      action: (event: MouseEvent<HTMLButtonElement>) => void;
    };

export function VerticalTabBar({
  tabs,
  activeTabId,
  collapsed,
  onToggleCollapse,
  splitTabIds,
  workspaces,
  activeWorkspace,
  tabCountByWorkspace,
  folders,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onToggleFolder,
  onMoveTabToFolder,
  onTogglePinTab,
  onToggleMuteTab,
  onTabMediaControl,
  onSleepTab,
  onDuplicateTab,
  onCloseOthers,
  onSplitTab,
  onSelectWorkspace,
  onCreateWorkspace,
  onEditWorkspace,
  onDeleteWorkspace,
  onDropTabToWorkspace,
  onSelectTab,
  onCloseTab,
  onAddTab,
  draggedTabId,
  dragOverTabId,
  onTabDragStart,
  onTabDrop,
  setDragOverTabId,
  setDraggedTabId,
  onOpenBookmarks,
  onOpenHistory,
  onOpenDownloads,
  onOpenWorkspaces,
  isWorkspacesActive = false,
  activeDownloadCount = 0,
  onSleepBackgroundTabs,
  sleepableTabCount = 0,
  audibleTabs,
  onMuteAllAudio,
  onTidyTabs,
  archivedTabs,
  onRestoreArchivedTab,
  onClearWorkspaceArchive,
  frameMode = false,
  sidebarOnlyChrome = false,
  activeTab,
  canGoBack = false,
  canGoForward = false,
  addressQuery = "",
  setAddressQuery,
  onAddressSearch,
  addressInputRef,
  onBack,
  onForward,
  onReload,
  onStop,
  isCurrentBookmarked = false,
  onToggleBookmark,
  aiOpen = false,
  onToggleAi,
  isSplitView = false,
  onToggleSplitView,
  onOpenSettings,
  onOpenCommandPalette,
  isMaximized = false,
}: VerticalTabBarProps) {
  const [urlFocused, setUrlFocused] = useState(false);
  const [urlCopied, setUrlCopied] = useState(false);
  const urlCopyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (urlCopyTimerRef.current != null) {
        window.clearTimeout(urlCopyTimerRef.current);
      }
    };
  }, []);

  const isHttpPage = Boolean(activeTab?.url && /^https?:\/\//i.test(activeTab.url));
  const isHttpsPage = Boolean(activeTab?.url && /^https:\/\//i.test(activeTab.url));

  const compactUrlLabel = (() => {
    if (activeTab?.internalPage) {
      return INTERNAL_PREVIEW_META[activeTab.internalPage]?.label ?? activeTab.title ?? "Axiom";
    }
    const raw = activeTab?.url || activeTab?.initialUrl || "";
    if (!raw) return "Search or enter URL…";
    try {
      return new URL(raw).hostname.replace(/^www\./, "") || raw;
    } catch {
      return raw;
    }
  })();

  function handleSidebarUrlSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onAddressSearch?.(addressQuery);
    addressInputRef?.current?.blur();
  }

  function handleCopyCurrentUrl() {
    const raw = activeTab?.url || activeTab?.initialUrl;
    if (!raw) return;
    void navigator.clipboard?.writeText(raw).catch(() => {});
    setUrlCopied(true);
    if (urlCopyTimerRef.current != null) window.clearTimeout(urlCopyTimerRef.current);
    urlCopyTimerRef.current = window.setTimeout(() => setUrlCopied(false), 1400);
  }
  const [dragOverWsId, setDragOverWsId] = useState<string | null>(null);
  const [dragOverPinned, setDragOverPinned] = useState(false);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);
  const [dragOverToday, setDragOverToday] = useState(false);

  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const newFolderInputRef = useRef<HTMLInputElement>(null);

  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const renameInputRef = useRef<HTMLInputElement>(null);

  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const [highlighted, setHighlighted] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const [hoveredTab, setHoveredTab] = useState<{ tab: Tab; y: number } | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const hoverHideTimerRef = useRef<number | null>(null);
  const [tabFilterQuery, setTabFilterQuery] = useState("");
  const filterInputRef = useRef<HTMLInputElement>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const archiveDrawerRef = useRef<HTMLDivElement>(null);
  const archiveButtonRef = useRef<HTMLButtonElement>(null);

  function cancelHoverPreview() {
    if (hoverTimerRef.current != null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (hoverHideTimerRef.current != null) {
      window.clearTimeout(hoverHideTimerRef.current);
      hoverHideTimerRef.current = null;
    }
    setHoveredTab(null);
  }

  function scheduleHideHoverPreview() {
    if (hoverTimerRef.current != null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (hoverHideTimerRef.current != null) window.clearTimeout(hoverHideTimerRef.current);
    hoverHideTimerRef.current = window.setTimeout(() => {
      setHoveredTab(null);
    }, 180);
  }

  function scheduleHoverPreview(tab: Tab, rect: DOMRect) {
    if (tab.id === activeTabId || tab.closing || menu) return;
    if (hoverHideTimerRef.current != null) {
      window.clearTimeout(hoverHideTimerRef.current);
      hoverHideTimerRef.current = null;
    }
    if (hoverTimerRef.current != null) window.clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = window.setTimeout(() => {
      setHoveredTab({ tab, y: rect.top });
    }, 320);
  }

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current != null) window.clearTimeout(hoverTimerRef.current);
      if (hoverHideTimerRef.current != null) window.clearTimeout(hoverHideTimerRef.current);
    };
  }, []);

  const singleTab = tabs.length === 1;
  const workspaceFolders = folders.filter((f) => f.workspaceId === activeWorkspace.id);
  const workspaceFolderIds = new Set(workspaceFolders.map((f) => f.id));
  const displayTabs = tabs.filter((t) => t.internalPage !== "workspaces");
  const workspacesTab = tabs.find((t) => t.internalPage === "workspaces");
  const normalizedFilter = tabFilterQuery.trim().toLowerCase();
  const visibleDisplayTabs = normalizedFilter
    ? displayTabs.filter(
        (t) =>
          (t.title || "").toLowerCase().includes(normalizedFilter) ||
          (t.url || t.initialUrl || "").toLowerCase().includes(normalizedFilter),
      )
    : displayTabs;
  const pinnedTabs = visibleDisplayTabs.filter((t) => t.pinned);
  const regularTabs = visibleDisplayTabs.filter(
    (t) => !t.pinned && (!t.folderId || !workspaceFolderIds.has(t.folderId)),
  );
  const openContentCount = displayTabs.filter(
    (t) => !t.closing && Boolean(t.initialUrl || t.internalPage),
  ).length;
  const otherWorkspaces = workspaces.filter((ws) => ws.id !== activeWorkspace.id);
  const workspaceArchivedTabs = (archivedTabs ?? []).filter(
    (item) => item.workspaceId === activeWorkspace.id,
  );

  useEffect(() => {
    if (!archiveOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        archiveDrawerRef.current?.contains(target) ||
        archiveButtonRef.current?.contains(target)
      ) {
        return;
      }
      setArchiveOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setArchiveOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [archiveOpen]);

  useEffect(() => {
    if (creatingFolder) {
      newFolderInputRef.current?.focus();
    }
  }, [creatingFolder]);

  useEffect(() => {
    if (renamingFolderId) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [renamingFolderId]);

  const menuTab = menu ? tabs.find((tab) => tab.id === menu.id) : undefined;

  function closeMenu() {
    setMenu(null);
    setHighlighted(0);
  }

  useLayoutEffect(() => {
    const element = menuRef.current;
    if (!menu || !menuTab || !element) return;
    const { width, height } = element.getBoundingClientRect();
    const left =
      menu.x + width > window.innerWidth - 8
        ? Math.max(8, menu.x - width)
        : Math.max(8, menu.x);
    const top =
      menu.y + height > window.innerHeight - 8
        ? Math.max(8, menu.y - height)
        : Math.max(8, menu.y);
    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
  }, [menu, menuTab]);

  useEffect(() => {
    if (!menu || !menuTab) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) closeMenu();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        closeMenu();
      }
    };
    const onFocusIn = (event: FocusEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) closeMenu();
    };
    const onDismiss = () => closeMenu();
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("blur", onDismiss);
    window.addEventListener("resize", onDismiss);
    window.addEventListener("scroll", onDismiss, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("blur", onDismiss);
      window.removeEventListener("resize", onDismiss);
      window.removeEventListener("scroll", onDismiss, true);
    };
  }, [menu, menuTab]);

  function getDroppedTabId(event: ReactDragEvent): number {
    const raw =
      Number(event.dataTransfer.getData("application/x-axiom-tab-id")) ||
      Number(event.dataTransfer.getData("text/plain")) ||
      draggedTabId ||
      0;
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  }

  function clearDragHighlights() {
    setDragOverWsId(null);
    setDragOverPinned(false);
    setDragOverFolderId(null);
    setDragOverToday(false);
    setDraggedTabId(null);
    setDragOverTabId(null);
  }

  function submitNewFolder() {
    const trimmed = newFolderName.trim();
    if (trimmed) onCreateFolder(trimmed);
    setNewFolderName("");
    setCreatingFolder(false);
  }

  function startRenameFolder(folder: TabFolder) {
    setRenamingFolderId(folder.id);
    setRenameValue(folder.name);
  }

  function submitRenameFolder(folder: TabFolder) {
    const trimmed = renameValue.trim();
    if (trimmed && trimmed !== folder.name) {
      onRenameFolder(folder.id, trimmed);
    }
    setRenamingFolderId(null);
    setRenameValue("");
  }

  function handleOpenContextMenu(event: MouseEvent, tab: Tab) {
    event.preventDefault();
    event.stopPropagation();
    cancelHoverPreview();
    if (tab.closing) return;
    setHighlighted(0);
    setMenu({ id: tab.id, x: event.clientX, y: event.clientY });
  }

  function renderTabIcon(tab: Tab) {
    if (tab.loading) {
      return (
        <span
          className="tab-loading-ring shrink-0 text-primary"
          aria-hidden="true"
        />
      );
    }
    if (tab.internalPage) {
      const iconMap: Record<string, string> = {
        settings: "settings",
        history: "history",
        bookmarks: "bookmarks",
        downloads: "download",
        workspaces: "grid_view",
        pdf: "picture_as_pdf",
      };
      const iconName = iconMap[tab.internalPage];
      if (iconName) {
        return (
          <span
            className="material-symbols-outlined text-[15px] text-primary shrink-0"
            aria-hidden="true"
          >
            {iconName}
          </span>
        );
      }
    }
    if (tab.initialUrl || tab.url) {
      return (
        <SiteFavicon
          url={tab.url || tab.initialUrl || ""}
          favicon={tab.favicon}
          className="w-4 h-4 rounded-sm shrink-0 object-contain"
          iconClassName="text-[15px]"
        />
      );
    }
    return (
      <AxiomAiIcon size={15} className="text-primary shrink-0" />
    );
  }

  function renderTabRow(tab: Tab) {
    const isActive = tab.id === activeTabId;
    return (
      <div
        key={tab.id}
        role="tab"
        aria-selected={isActive}
        aria-haspopup="menu"
        tabIndex={0}
        title={collapsed ? tab.title : undefined}
        onClick={() => {
          cancelHoverPreview();
          onSelectTab(tab.id);
        }}
        onMouseEnter={(e) => scheduleHoverPreview(tab, e.currentTarget.getBoundingClientRect())}
        onMouseLeave={scheduleHideHoverPreview}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            cancelHoverPreview();
            onSelectTab(tab.id);
          }
        }}
        onContextMenu={(e) => handleOpenContextMenu(e, tab)}
        draggable
        onDragStart={(e) => {
          cancelHoverPreview();
          onTabDragStart(e, tab.id);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          setDragOverTabId(tab.id);
        }}
        onDrop={(e) => {
          onTabDrop(e, tab.id);
          clearDragHighlights();
        }}
        onDragEnd={clearDragHighlights}
        onMouseDown={(e) => {
          if (e.button === 1) e.preventDefault();
        }}
        onAuxClick={(e) => {
          if (e.button === 1 && !singleTab) {
            e.preventDefault();
            onCloseTab(e as unknown as MouseEvent, tab.id);
          }
        }}
        className={`${tab.closing ? "tab-exit" : "tab-enter"} tactile-press group relative flex items-center ${
          collapsed ? "justify-center px-0" : "gap-2 px-2.5"
        } py-1.5 rounded-lg cursor-pointer transition-all duration-150 ${
          isActive
            ? "bg-surface-container text-on-surface shadow-sm"
            : "text-on-surface-variant hover:bg-surface-container/55 hover:text-on-surface"
        } ${tab.sleeping ? "opacity-65" : ""} ${draggedTabId === tab.id ? "opacity-50" : ""} ${
          dragOverTabId === tab.id && draggedTabId !== tab.id
            ? "ring-2 ring-outline-focus/60"
            : ""
        }`}
      >
        {isActive && !collapsed && (
          <span
            aria-hidden="true"
            className="absolute left-0.5 top-2 bottom-2 w-[2.5px] rounded-full bg-primary"
          />
        )}
        {renderTabIcon(tab)}

        {!collapsed && (
          <>
            <span className="font-label text-label-sm truncate flex-1">{tab.title}</span>
            {tab.sleeping && (
              <span
                className="material-symbols-outlined text-[12px] text-on-surface-variant/80 shrink-0"
                title="Sleeping"
                aria-hidden="true"
              >
                bedtime
              </span>
            )}
            {(tab.audible || tab.muted) && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleMuteTab?.(tab.id);
                }}
                title={tab.muted ? "Unmute tab" : "Mute tab"}
                aria-label={tab.muted ? `Unmute ${tab.title}` : `Mute ${tab.title}`}
                className="w-4 h-4 rounded inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-colors shrink-0"
              >
                {tab.muted ? (
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                    volume_off
                  </span>
                ) : (
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                    volume_up
                  </span>
                )}
              </button>
            )}
            {splitTabIds?.has(tab.id) && (
              <span
                className="material-symbols-outlined text-[12px] text-primary shrink-0"
                title="In Split View"
                aria-hidden="true"
              >
                vertical_split
              </span>
            )}
            <button
              type="button"
              disabled={singleTab}
              onClick={(e) => {
                e.stopPropagation();
                onCloseTab(e, tab.id);
              }}
              aria-label={`Close ${tab.title}`}
              className={`w-4 h-4 rounded-full inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-opacity shrink-0 ${
                singleTab
                  ? "opacity-0 pointer-events-none"
                  : "opacity-0 group-hover:opacity-100"
              }`}
            >
              <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                close
              </span>
            </button>
          </>
        )}
      </div>
    );
  }

  const moveFolderTargets = menuTab
    ? workspaceFolders.filter((folder) => folder.id !== menuTab.folderId)
    : [];

  const menuItems: ContextMenuItem[] = menuTab
    ? [
        {
          kind: "item",
          label: menuTab.pinned ? "Unpin tab" : "Pin tab",
          icon: "keep",
          disabled: false,
          action: () => onTogglePinTab(menuTab.id),
        },
        ...(onToggleMuteTab && (menuTab.audible || menuTab.muted)
          ? [
              {
                kind: "item" as const,
                label: menuTab.muted ? "Unmute tab" : "Mute tab",
                icon: menuTab.muted ? "volume_up" : "volume_off",
                disabled: false,
                action: () => onToggleMuteTab(menuTab.id),
              },
            ]
          : []),
        ...(onSleepTab && !menuTab.active && !menuTab.pinned && !menuTab.sleeping && menuTab.initialUrl && !menuTab.internalPage
          ? [
              {
                kind: "item" as const,
                label: "Sleep tab",
                icon: "bedtime",
                disabled: false,
                action: () => onSleepTab(menuTab.id),
              },
            ]
          : []),
        ...(onSplitTab
          ? [
              {
                kind: "item" as const,
                label: "Open in Split View",
                icon: "vertical_split",
                disabled: false,
                action: () => onSplitTab(menuTab.id),
              },
            ]
          : []),
        {
          kind: "item",
          label: "Duplicate tab",
          icon: "content_copy",
          disabled: false,
          action: () => onDuplicateTab(menuTab.id),
        },
        ...(moveFolderTargets.length > 0 || menuTab.folderId
          ? [
              { kind: "separator" as const },
              ...moveFolderTargets.map((folder) => ({
                kind: "item" as const,
                label: `Move to "${folder.name}"`,
                icon: "folder",
                disabled: false,
                action: () => {
                  if (menuTab.pinned) onTogglePinTab(menuTab.id);
                  onMoveTabToFolder(menuTab.id, folder.id);
                },
              })),
              ...(menuTab.folderId
                ? [
                    {
                      kind: "item" as const,
                      label: "Remove from folder",
                      icon: "folder_off",
                      disabled: false,
                      action: () => onMoveTabToFolder(menuTab.id, undefined),
                    },
                  ]
                : []),
            ]
          : []),
        ...(onDropTabToWorkspace && otherWorkspaces.length > 0
          ? [
              { kind: "separator" as const },
              ...otherWorkspaces.map((ws) => ({
                kind: "item" as const,
                label: `Move to ${ws.name}`,
                icon: ws.icon,
                disabled: false,
                action: () => onDropTabToWorkspace(menuTab.id, ws.id),
              })),
            ]
          : []),
        { kind: "separator" },
        {
          kind: "item",
          label: "Close other tabs",
          icon: "tab_close_right",
          disabled: singleTab,
          action: () => onCloseOthers(menuTab.id),
        },
        {
          kind: "item",
          label: "Close tab",
          icon: "close",
          disabled: singleTab,
          destructive: true,
          action: (event) => onCloseTab(event, menuTab.id),
        },
      ]
    : [];

  function handleMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const enabled = menuItems
      .map((item, index) => (item.kind === "item" && !item.disabled ? index : -1))
      .filter((index) => index >= 0);
    if (enabled.length === 0) return;
    const position = enabled.indexOf(highlighted);

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next = position < 0 ? 0 : (position + step + enabled.length) % enabled.length;
      setHighlighted(enabled[next]);
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      const item = menuItems[highlighted];
      if (item?.kind === "item" && !item.disabled) {
        event.preventDefault();
        const syntheticEvent = event as unknown as MouseEvent<HTMLButtonElement>;
        closeMenu();
        item.action(syntheticEvent);
      }
    }
  }

  const showPinnedSection = pinnedTabs.length > 0 || draggedTabId !== null;

  return (
    <aside
      aria-label="Workspace sidebar"
      className={`relative z-20 shrink-0 flex flex-col select-none transition-[width] duration-150 ${
        frameMode
          ? "bg-transparent"
          : "bg-surface-container-low border-r border-outline-subtle/40"
      } ${collapsed ? "w-[56px]" : "w-[244px]"}`}
    >
      {/* Option B: Sidebar-Only Top Window Controls + Navigation + URL Pill */}
      {sidebarOnlyChrome && (
        collapsed ? (
          <div className="chrome-drag px-0.5 pt-1 pb-1 flex flex-col items-center gap-1">
            <div
              className="chrome-drag h-4 w-full flex items-center justify-center cursor-grab active:cursor-grabbing"
              aria-hidden="true"
              title="Drag window"
            >
              <span className="w-5 h-1 rounded-full bg-outline-subtle/70" />
            </div>
            <div className="chrome-no-drag flex items-center justify-center gap-1 w-full" aria-label="Window controls">
              <button
                type="button"
                aria-label="Close window"
                title="Close"
                onClick={() => window.electronAPI?.close?.()}
                className="w-4 h-4 rounded-md inline-flex items-center justify-center text-on-surface-variant/85 hover:bg-red-500/85 hover:text-white transition-colors"
              >
                <span className="material-symbols-outlined text-[11px]" aria-hidden="true">close</span>
              </button>
              <button
                type="button"
                aria-label="Minimize window"
                title="Minimize"
                onClick={() => window.electronAPI?.minimize?.()}
                className="w-4 h-4 rounded-md inline-flex items-center justify-center text-on-surface-variant/85 hover:bg-surface-container hover:text-on-surface transition-colors"
              >
                <span className="material-symbols-outlined text-[11px]" aria-hidden="true">remove</span>
              </button>
              <button
                type="button"
                aria-label={isMaximized ? "Restore window" : "Maximize window"}
                title={isMaximized ? "Restore" : "Maximize"}
                onClick={() => window.electronAPI?.maximize?.()}
                className="w-4 h-4 rounded-md inline-flex items-center justify-center text-on-surface-variant/85 hover:bg-surface-container hover:text-on-surface transition-colors"
              >
                <span className="material-symbols-outlined text-[10px]" aria-hidden="true">
                  {isMaximized ? "filter_none" : "crop_square"}
                </span>
              </button>
            </div>
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Expand sidebar"
              aria-label="Expand sidebar"
              className="chrome-no-drag tactile-press w-full h-8 rounded-lg inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
            >
              <span className="material-symbols-outlined text-[17px]" aria-hidden="true">dock_to_right</span>
            </button>
            <button
              type="button"
              onClick={onOpenCommandPalette}
              title="Search or enter URL"
              aria-label="Search or enter URL"
              className="chrome-no-drag tactile-press w-full h-8 rounded-lg inline-flex items-center justify-center bg-surface-container/75 border border-outline-subtle/60 text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">search</span>
            </button>
            {onToggleAi && (
              <button
                type="button"
                onClick={onToggleAi}
                title={aiOpen ? "Hide AI Assistant" : "Open AI Assistant"}
                aria-label="Toggle AI Assistant"
                aria-pressed={aiOpen}
                className={`chrome-no-drag tactile-press w-full h-8 rounded-lg inline-flex items-center justify-center transition-colors ${
                  aiOpen
                    ? "bg-primary/15 text-primary"
                    : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
                }`}
              >
                <AxiomAiIcon size={15} />
              </button>
            )}
          </div>
        ) : (
          <div className="chrome-drag flex flex-col gap-1.5 px-2.5 pt-2.5 pb-1">
            {/* Top row: quiet window controls (left) + nav buttons (right), draggable middle */}
            <div className="chrome-drag flex items-center justify-between gap-1 h-7">
              <div className="chrome-no-drag flex items-center gap-0.5 shrink-0" aria-label="Window controls">
                <button
                  type="button"
                  aria-label="Close window"
                  title="Close"
                  onClick={() => window.electronAPI?.close?.()}
                  className="w-6 h-6 rounded-md inline-flex items-center justify-center text-on-surface-variant/80 hover:bg-red-500/85 hover:text-white transition-colors"
                >
                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">close</span>
                </button>
                <button
                  type="button"
                  aria-label="Minimize window"
                  title="Minimize"
                  onClick={() => window.electronAPI?.minimize?.()}
                  className="w-6 h-6 rounded-md inline-flex items-center justify-center text-on-surface-variant/80 hover:bg-surface-container hover:text-on-surface transition-colors"
                >
                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">remove</span>
                </button>
                <button
                  type="button"
                  aria-label={isMaximized ? "Restore window" : "Maximize window"}
                  title={isMaximized ? "Restore" : "Maximize"}
                  onClick={() => window.electronAPI?.maximize?.()}
                  className="w-6 h-6 rounded-md inline-flex items-center justify-center text-on-surface-variant/80 hover:bg-surface-container hover:text-on-surface transition-colors"
                >
                  <span className="material-symbols-outlined text-[12px]" aria-hidden="true">
                    {isMaximized ? "filter_none" : "crop_square"}
                  </span>
                </button>
              </div>

              <div className="chrome-no-drag flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={onBack}
                  disabled={!canGoBack}
                  title="Back"
                  aria-label="Back"
                  className="tactile-press w-6 h-6 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container disabled:opacity-35 disabled:pointer-events-none transition-colors"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_back</span>
                </button>
                <button
                  type="button"
                  onClick={onForward}
                  disabled={!canGoForward}
                  title="Forward"
                  aria-label="Forward"
                  className="tactile-press w-6 h-6 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container disabled:opacity-35 disabled:pointer-events-none transition-colors"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_forward</span>
                </button>
                <button
                  type="button"
                  onClick={() => (activeTab?.loading ? onStop?.() : onReload?.())}
                  title={activeTab?.loading ? "Stop loading" : "Reload"}
                  aria-label={activeTab?.loading ? "Stop loading" : "Reload"}
                  className="tactile-press w-6 h-6 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
                >
                  {activeTab?.loading ? (
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">close</span>
                  ) : (
                    <ReloadLoopIcon size={14} />
                  )}
                </button>
                {onToggleSplitView && (
                  <button
                    type="button"
                    onClick={onToggleSplitView}
                    title={isSplitView ? "Exit Split View" : "Split View"}
                    aria-label="Split View"
                    aria-pressed={isSplitView}
                    className={`tactile-press w-6 h-6 rounded-md inline-flex items-center justify-center transition-colors ${
                      isSplitView
                        ? "bg-primary/15 text-primary"
                        : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
                    }`}
                  >
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">vertical_split</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onToggleCollapse}
                  title="Collapse sidebar"
                  aria-label="Collapse sidebar"
                  className="tactile-press w-6 h-6 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
                >
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">dock_to_left</span>
                </button>
              </div>
            </div>

            {/* Compact Sidebar URL Pill + AI button */}
            <div className="chrome-no-drag flex items-center gap-1.5">
              <form
                onSubmit={handleSidebarUrlSubmit}
                className={`group flex-1 min-w-0 h-8 px-2 rounded-xl border flex items-center gap-1.5 transition-colors ${
                  urlFocused
                    ? "bg-surface-container border-primary/60 shadow-sm"
                    : "bg-surface-container/65 border-outline-subtle/70 hover:bg-surface-container hover:border-outline-subtle"
                }`}
              >
                <span
                  className={`material-symbols-outlined text-[13px] shrink-0 ${
                    isHttpsPage ? "text-emerald-500/90" : "text-on-surface-variant/80"
                  }`}
                  aria-hidden="true"
                >
                  {isHttpsPage ? "lock" : isHttpPage ? "public" : "search"}
                </span>
                <input
                  ref={addressInputRef}
                  type="text"
                  value={urlFocused ? addressQuery : compactUrlLabel}
                  onFocus={(e) => {
                    setUrlFocused(true);
                    setAddressQuery?.(activeTab?.url ?? activeTab?.initialUrl ?? "");
                    const target = e.currentTarget;
                    window.requestAnimationFrame(() => target.select());
                  }}
                  onBlur={() => {
                    setUrlFocused(false);
                    setAddressQuery?.(activeTab?.url ?? "");
                  }}
                  onChange={(e) => setAddressQuery?.(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.stopPropagation();
                      setAddressQuery?.(activeTab?.url ?? "");
                      e.currentTarget.blur();
                    }
                  }}
                  placeholder="Search or enter URL…"
                  aria-label="Address bar"
                  spellCheck={false}
                  autoComplete="off"
                  className={`flex-1 min-w-0 bg-transparent border-0 p-0 text-[12px] font-label truncate focus:outline-none focus:ring-0 ${
                    urlFocused
                      ? "text-on-surface"
                      : isHttpPage || activeTab?.internalPage
                        ? "text-on-surface/90"
                        : "text-on-surface-variant/80"
                  }`}
                />
                {!urlFocused && isHttpPage && (
                  <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleCopyCurrentUrl();
                      }}
                      title={urlCopied ? "Copied!" : "Copy URL"}
                      aria-label="Copy URL"
                      className="w-5 h-5 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                    >
                      <span className="material-symbols-outlined text-[12px]" aria-hidden="true">
                        {urlCopied ? "check" : "link"}
                      </span>
                    </button>
                    {onToggleBookmark && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onToggleBookmark();
                        }}
                        title={isCurrentBookmarked ? "Remove bookmark" : "Bookmark page"}
                        aria-label={isCurrentBookmarked ? "Remove bookmark" : "Bookmark page"}
                        className={`w-5 h-5 rounded-md inline-flex items-center justify-center hover:bg-surface-container-high transition-colors ${
                          isCurrentBookmarked ? "text-[color:var(--c-bookmark-gold)]" : "text-on-surface-variant hover:text-on-surface"
                        }`}
                      >
                        <BookmarkRibbonIcon bookmarked={isCurrentBookmarked} size={12} />
                      </button>
                    )}
                  </div>
                )}
              </form>

              {onToggleAi && (
                <button
                  type="button"
                  onClick={onToggleAi}
                  title={aiOpen ? "Hide AI Assistant" : "Open AI Assistant"}
                  aria-label="AI Assistant"
                  aria-pressed={aiOpen}
                  className={`tactile-press w-8 h-8 rounded-xl border inline-flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                    aiOpen
                      ? "bg-primary/15 border-primary/50 text-primary"
                      : "bg-surface-container/65 border-outline-subtle/70 text-on-surface-variant hover:text-primary hover:bg-surface-container"
                  }`}
                >
                  <AxiomAiIcon size={15} />
                </button>
              )}
            </div>
          </div>
        )
      )}

      {/* Top Workspace Switcher */}
      <div className={collapsed ? "px-2 pt-2 pb-1.5 flex justify-center" : "px-2.5 pt-2 pb-1.5"}>
        <WorkspaceSwitcher
          workspaces={workspaces}
          activeWorkspace={activeWorkspace}
          tabCountByWorkspace={tabCountByWorkspace}
          fullWidth={!collapsed}
          compact={collapsed}
          align="left"
          onSelectWorkspace={onSelectWorkspace}
          onCreateWorkspace={onCreateWorkspace}
          onEditWorkspace={onEditWorkspace}
          onDeleteWorkspace={onDeleteWorkspace}
          onDropTabToWorkspace={onDropTabToWorkspace}
        />
      </div>

      {/* Special Pinned Workspaces Hub Tab (always on top, distinct from regular tabs) */}
      {onOpenWorkspaces && (
        <div className={collapsed ? "px-2 pb-1.5" : "px-2.5 pb-1.5"}>
          <div className="group relative flex items-center">
            <button
              type="button"
              onClick={onOpenWorkspaces}
              aria-current={isWorkspacesActive ? "page" : undefined}
              title={collapsed ? "Workspaces Hub" : "Open Workspaces Hub"}
              className={`tactile-press w-full flex items-center ${
                collapsed ? "justify-center h-9 px-0" : "gap-2 px-2.5 py-2"
              } rounded-xl border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                isWorkspacesActive
                  ? "bg-primary/15 border-primary/45 text-on-surface shadow-[0_0_0_1px_rgb(var(--c-primary)/0.2)]"
                  : "bg-surface-container/60 border-outline-subtle/80 text-on-surface-variant hover:text-on-surface hover:bg-surface-container hover:border-primary/35"
              }`}
            >
              <span
                className="material-symbols-outlined text-[16px] text-primary shrink-0"
                aria-hidden="true"
              >
                grid_view
              </span>
              {!collapsed && (
                <>
                  <span className="font-label text-[12.5px] font-medium truncate flex-1 text-left">
                    Workspaces
                  </span>
                  <span
                    className={`min-w-[20px] h-[18px] px-1.5 rounded-full bg-surface-container-high border border-outline-subtle/70 font-label text-[10.5px] tabular-nums text-on-surface-variant inline-flex items-center justify-center shrink-0 transition-opacity ${
                      workspacesTab && !singleTab
                        ? isWorkspacesActive
                          ? "opacity-0"
                          : "group-hover:opacity-0"
                        : ""
                    }`}
                  >
                    {openContentCount}
                  </span>
                </>
              )}
            </button>
            {!collapsed && workspacesTab && !singleTab && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseTab(e, workspacesTab.id);
                }}
                aria-label="Close Workspaces"
                title="Close Workspaces"
                className={`absolute right-2.5 w-5 h-5 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-opacity duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                  isWorkspacesActive
                    ? "opacity-100"
                    : "opacity-0 group-hover:opacity-100"
                }`}
              >
                <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                  close
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Live Tab Search Filter */}
      {!collapsed ? (
        <div className="px-2.5 pb-1.5">
          <div className="flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-surface-container/60 border border-outline-subtle/70 focus-within:border-primary/50 focus-within:bg-surface-container transition-colors">
            <span className="material-symbols-outlined text-[14px] text-on-surface-variant shrink-0" aria-hidden="true">
              search
            </span>
            <input
              ref={filterInputRef}
              type="text"
              value={tabFilterQuery}
              onChange={(e) => setTabFilterQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && tabFilterQuery) {
                  e.stopPropagation();
                  setTabFilterQuery("");
                }
              }}
              placeholder="Filter tabs…"
              aria-label="Filter open tabs"
              className="flex-1 min-w-0 bg-transparent border-0 p-0 text-[12px] font-label text-on-surface placeholder:text-on-surface-variant/75 focus:outline-none focus:ring-0"
            />
            {tabFilterQuery && (
              <button
                type="button"
                onClick={() => setTabFilterQuery("")}
                aria-label="Clear tab filter"
                className="w-4 h-4 rounded-full inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors shrink-0"
              >
                <span className="material-symbols-outlined text-[12px]" aria-hidden="true">
                  close
                </span>
              </button>
            )}
          </div>
        </div>
      ) : null}

      {/* Main Scrollable Tab Area */}
      <div
        key={activeWorkspace.id}
        className="ws-view-fade flex-1 overflow-y-auto overflow-x-hidden flex flex-col pb-2"
        role="tablist"
        aria-label="Open browser tabs"
      >
        {/* 2x2 Pinned Essentials Grid */}
        {showPinnedSection && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              if (!dragOverPinned) setDragOverPinned(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setDragOverPinned(false);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              const sourceId = getDroppedTabId(e);
              const sourceTab = tabs.find((t) => t.id === sourceId);
              if (sourceTab && !sourceTab.pinned) {
                onTogglePinTab(sourceId);
              }
              clearDragHighlights();
            }}
            className={`${
              collapsed
                ? "flex flex-col gap-1 px-2 pt-2 pb-1"
                : "grid grid-cols-3 gap-1.5 px-2.5 pt-1.5 pb-1"
            } rounded-lg transition-colors ${
              dragOverPinned ? "bg-surface-container/60" : ""
            }`}
            style={
              dragOverPinned
                ? { boxShadow: "inset 0 0 0 1.5px rgb(var(--c-primary) / 0.55)" }
                : undefined
            }
          >
            {pinnedTabs.map((tab) => {
              const isActive = tab.id === activeTabId;
              return (
                <div
                  key={tab.id}
                  role="tab"
                  aria-selected={isActive}
                  aria-haspopup="menu"
                  tabIndex={0}
                  title={tab.title}
                  onClick={() => onSelectTab(tab.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelectTab(tab.id);
                    }
                  }}
                  onContextMenu={(e) => handleOpenContextMenu(e, tab)}
                  draggable
                  onDragStart={(e) => onTabDragStart(e, tab.id)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    setDragOverTabId(tab.id);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const sourceId = getDroppedTabId(e);
                    const sourceTab = tabs.find((t) => t.id === sourceId);
                    if (sourceTab && !sourceTab.pinned) {
                      onTogglePinTab(sourceId);
                    } else if (sourceTab && sourceId !== tab.id) {
                      onTabDrop(e, tab.id);
                    }
                    clearDragHighlights();
                  }}
                  onDragEnd={clearDragHighlights}
                  onMouseDown={(e) => {
                    if (e.button === 1) e.preventDefault();
                  }}
                  onAuxClick={(e) => {
                    if (e.button === 1 && !singleTab) {
                      e.preventDefault();
                      onCloseTab(e as unknown as MouseEvent, tab.id);
                    }
                  }}
                  className={`tactile-press ${
                    collapsed ? "h-9 w-full" : "h-9"
                  } rounded-xl flex items-center justify-center relative group transition-all duration-150 cursor-pointer ${
                    isActive
                      ? "bg-surface-container text-on-surface shadow-sm ring-1 ring-primary/35"
                      : "bg-surface-container/55 hover:bg-surface-container text-on-surface-variant hover:text-on-surface"
                  } ${draggedTabId === tab.id ? "opacity-50" : ""} ${
                    dragOverTabId === tab.id && draggedTabId !== tab.id
                      ? "ring-2 ring-outline-focus/60"
                      : ""
                  }`}
                >
                  {renderTabIcon(tab)}
                  {isActive && (
                    <span
                      className="absolute bottom-1 w-1 h-1 rounded-full bg-primary"
                      aria-hidden="true"
                    />
                  )}
                  {splitTabIds?.has(tab.id) && (
                    <span
                      className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-primary"
                      title="In Split View"
                      aria-hidden="true"
                    />
                  )}
                  {(tab.audible || tab.muted) && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleMuteTab?.(tab.id);
                      }}
                      title={tab.muted ? "Unmute tab" : "Mute tab"}
                      aria-label={tab.muted ? `Unmute ${tab.title}` : `Mute ${tab.title}`}
                      className="absolute bottom-0.5 right-0.5 w-4 h-4 rounded-full bg-surface-container/95 border border-outline-subtle/70 inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                    >
                      <span className="material-symbols-outlined text-[12px]" aria-hidden="true">
                        {tab.muted ? "volume_off" : "volume_up"}
                      </span>
                    </button>
                  )}
                </div>
              );
            })}

            {pinnedTabs.length === 0 && draggedTabId !== null && (
              <div
                className={`${
                  collapsed ? "h-9 px-0" : "col-span-2 h-10 px-2"
                } rounded-lg border border-dashed border-outline-subtle flex items-center justify-center gap-1.5 text-on-surface-variant/80`}
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  keep
                </span>
                {!collapsed && (
                  <span className="font-label text-[11px]">Drop to pin</span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Subtle Divider */}
        {showPinnedSection && (
          <div className={collapsed ? "h-px bg-outline-subtle/50 mx-2 my-1.5" : "h-px bg-outline-subtle/50 mx-2.5 my-1.5"} />
        )}

        {/* Discoverable Pinned Essentials Drop Zone (Empty State) */}
        {!collapsed && pinnedTabs.length === 0 && draggedTabId === null && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              if (!dragOverPinned) setDragOverPinned(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setDragOverPinned(false);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              const sourceId = getDroppedTabId(e);
              const sourceTab = tabs.find((t) => t.id === sourceId);
              if (sourceTab && !sourceTab.pinned) {
                onTogglePinTab(sourceId);
              }
              clearDragHighlights();
            }}
            className="mx-2.5 mt-2 mb-0.5 px-2.5 py-1.5 rounded-lg border border-dashed border-outline-subtle/50 hover:border-outline-subtle text-[11px] font-label text-on-surface-variant/70 flex items-center justify-center gap-1.5 transition-colors"
            style={
              dragOverPinned
                ? { boxShadow: "inset 0 0 0 1.5px rgb(var(--c-primary) / 0.55)" }
                : undefined
            }
          >
            <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
              keep
            </span>
            <span>Drag tabs here to pin</span>
          </div>
        )}

        {/* Inline Folder Creator (Expanded Mode) */}
        {!collapsed && creatingFolder && (
          <div className="px-2.5 pb-1.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitNewFolder();
              }}
              className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-surface-container border border-outline-subtle"
            >
              <span
                className="material-symbols-outlined text-[15px] text-on-surface-variant shrink-0"
                aria-hidden="true"
              >
                folder
              </span>
              <input
                ref={newFolderInputRef}
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    setNewFolderName("");
                    setCreatingFolder(false);
                  }
                }}
                onBlur={() => {
                  if (!newFolderName.trim()) {
                    setCreatingFolder(false);
                  }
                }}
                placeholder="Folder name"
                aria-label="New folder name"
                className="flex-1 min-w-0 bg-transparent text-[12px] font-label text-on-surface placeholder:text-on-surface-variant/60 focus:outline-none"
              />
              <button
                type="submit"
                onMouseDown={(e) => e.preventDefault()}
                title="Create folder"
                aria-label="Create folder"
                className="w-5 h-5 rounded inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors shrink-0"
              >
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                  check
                </span>
              </button>
            </form>
          </div>
        )}

        {/* Collapsible Tab Folders */}
        {workspaceFolders.length > 0 && (
          <div className={collapsed ? "flex flex-col gap-1 px-2 pb-1" : "flex flex-col gap-1 px-2 pb-1"}>
            {workspaceFolders.map((folder) => {
              const folderTabs = visibleDisplayTabs.filter(
                (t) => !t.pinned && t.folderId === folder.id,
              );
              const isDropTarget = dragOverFolderId === folder.id;
              const isRenaming = renamingFolderId === folder.id;

              if (collapsed) {
                return (
                  <div key={folder.id} className="flex flex-col gap-0.5">
                    <button
                      type="button"
                      onClick={() => onToggleFolder(folder.id)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (dragOverFolderId !== folder.id) setDragOverFolderId(folder.id);
                      }}
                      onDragLeave={() => {
                        if (dragOverFolderId === folder.id) setDragOverFolderId(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const sourceId = getDroppedTabId(e);
                        const sourceTab = tabs.find((t) => t.id === sourceId);
                        if (sourceTab) {
                          if (sourceTab.pinned) onTogglePinTab(sourceId);
                          onMoveTabToFolder(sourceId, folder.id);
                        }
                        clearDragHighlights();
                      }}
                      title={`${folder.name} (${folderTabs.length})`}
                      aria-label={`${folder.collapsed ? "Expand" : "Collapse"} folder ${folder.name}`}
                      aria-expanded={!folder.collapsed}
                      className={`tactile-press w-full h-8 rounded-lg inline-flex items-center justify-center transition-all duration-150 ${
                        isDropTarget
                          ? "bg-surface-container text-on-surface"
                          : "text-on-surface-variant hover:bg-surface-container/65 hover:text-on-surface"
                      }`}
                      style={
                        isDropTarget
                          ? { boxShadow: "0 0 0 1.5px rgb(var(--c-primary))" }
                          : undefined
                      }
                    >
                      <span
                        className={`material-symbols-outlined text-[16px] ${!folder.collapsed ? "text-primary" : ""}`}
                        aria-hidden="true"
                      >
                        folder
                      </span>
                    </button>
                    <div
                      className={`ws-folder-accordion ${!folder.collapsed ? "is-open" : ""}`}
                    >
                      <div className="overflow-hidden flex flex-col gap-0.5 pt-0.5">
                        {folderTabs.map((tab) => renderTabRow(tab))}
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={folder.id}
                  className={`flex flex-col rounded-xl transition-colors ${
                    !folder.collapsed ? "bg-surface-container/45 p-1" : ""
                  }`}
                >
                  <div
                    role="button"
                    tabIndex={0}
                    aria-expanded={!folder.collapsed}
                    onClick={() => {
                      if (!isRenaming) onToggleFolder(folder.id);
                    }}
                    onKeyDown={(e) => {
                      if (isRenaming) return;
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onToggleFolder(folder.id);
                      }
                    }}
                    onDoubleClick={() => startRenameFolder(folder)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      if (dragOverFolderId !== folder.id) setDragOverFolderId(folder.id);
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                        if (dragOverFolderId === folder.id) setDragOverFolderId(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const sourceId = getDroppedTabId(e);
                      const sourceTab = tabs.find((t) => t.id === sourceId);
                      if (sourceTab) {
                        if (sourceTab.pinned) onTogglePinTab(sourceId);
                        onMoveTabToFolder(sourceId, folder.id);
                      }
                      clearDragHighlights();
                    }}
                    className={`group flex items-center gap-1.5 px-2 py-1.5 rounded-lg cursor-pointer transition-all duration-150 ${
                      isDropTarget
                        ? "bg-surface-container text-on-surface"
                        : "text-on-surface-variant hover:bg-surface-container/60 hover:text-on-surface"
                    }`}
                    style={
                      isDropTarget
                        ? { boxShadow: "0 0 0 1.5px rgb(var(--c-primary))" }
                        : undefined
                    }
                  >
                    <span
                      className={`material-symbols-outlined text-[14px] text-on-surface-variant shrink-0 transition-transform duration-200 ${
                        !folder.collapsed ? "rotate-90" : ""
                      }`}
                      aria-hidden="true"
                    >
                      chevron_right
                    </span>
                    <span
                      className={`material-symbols-outlined text-[15px] shrink-0 ${!folder.collapsed ? "text-primary" : ""}`}
                      aria-hidden="true"
                    >
                      folder
                    </span>

                    {isRenaming ? (
                      <input
                        ref={renameInputRef}
                        type="text"
                        value={renameValue}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === "Enter") submitRenameFolder(folder);
                          if (e.key === "Escape") {
                            setRenamingFolderId(null);
                            setRenameValue("");
                          }
                        }}
                        onBlur={() => submitRenameFolder(folder)}
                        aria-label="Rename folder"
                        className="flex-1 min-w-0 bg-surface-container border border-outline-subtle rounded px-1.5 py-0.5 text-[12px] font-label text-on-surface focus:outline-none focus:border-outline-focus"
                      />
                    ) : (
                      <>
                        <span className="font-label text-[12px] truncate flex-1">
                          {folder.name}
                        </span>
                        <span className="text-[10px] font-label tabular-nums text-on-surface-variant/80 px-1.5 py-0.5 rounded bg-surface-container/60 shrink-0 group-hover:hidden">
                          {folderTabs.length}
                        </span>
                        <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            title="Rename folder"
                            aria-label={`Rename ${folder.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              startRenameFolder(folder);
                            }}
                            className="w-5 h-5 rounded inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                          >
                            <span
                              className="material-symbols-outlined text-[13px]"
                              aria-hidden="true"
                            >
                              edit
                            </span>
                          </button>
                          <button
                            type="button"
                            title="Delete folder"
                            aria-label={`Delete ${folder.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteFolder(folder.id);
                            }}
                            className="w-5 h-5 rounded inline-flex items-center justify-center text-on-surface-variant hover:text-red-600 dark:hover:text-red-400 hover:bg-surface-container-high transition-colors"
                          >
                            <span
                              className="material-symbols-outlined text-[13px]"
                              aria-hidden="true"
                            >
                              delete
                            </span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>

                  <div
                    className={`ws-folder-accordion ${!folder.collapsed ? "is-open" : ""}`}
                  >
                    <div className="overflow-hidden flex flex-col gap-0.5 pl-3 pt-0.5">
                      {folderTabs.length > 0 ? (
                        folderTabs.map((tab) => renderTabRow(tab))
                      ) : (
                        <div className="px-2.5 py-1 text-[11px] font-label text-on-surface-variant/60 italic">
                          Empty folder
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Today's Tabs Header (Drop Zone to Unpin / Unfolder) */}
        {!collapsed ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              if (!dragOverToday) setDragOverToday(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setDragOverToday(false);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              const sourceId = getDroppedTabId(e);
              const sourceTab = tabs.find((t) => t.id === sourceId);
              if (sourceTab) {
                if (sourceTab.folderId) onMoveTabToFolder(sourceId, undefined);
                if (sourceTab.pinned) onTogglePinTab(sourceId);
              }
              clearDragHighlights();
            }}
            className={`font-label text-[11px] text-on-surface-variant/85 px-2.5 pt-2 pb-1 flex items-center justify-between mx-1 rounded-md transition-colors ${
              dragOverToday ? "bg-surface-container/80 text-on-surface" : ""
            }`}
            style={
              dragOverToday
                ? { boxShadow: "inset 0 0 0 1.5px rgb(var(--c-primary) / 0.5)" }
                : undefined
            }
          >
            <span>Today&apos;s Tabs</span>
            <div className="flex items-center gap-0.5">
              {onTidyTabs && regularTabs.length >= 2 && (
                <button
                  type="button"
                  onClick={onTidyTabs}
                  title="Tidy tabs into folders"
                  aria-label="Tidy tabs into folders"
                  className="tactile-press w-5 h-5 rounded inline-flex items-center justify-center text-on-surface-variant hover:text-primary hover:bg-surface-container transition-colors"
                >
                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                    cleaning_services
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setCreatingFolder(true);
                  setNewFolderName("");
                }}
                title="New folder"
                aria-label="New folder"
                className="tactile-press w-5 h-5 rounded inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
              >
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                  create_new_folder
                </span>
              </button>
              <button
                type="button"
                onClick={onAddTab}
                title="New tab"
                aria-label="New tab"
                className="tactile-press w-5 h-5 rounded inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  add
                </span>
              </button>
            </div>
          </div>
        ) : (
          <div className="px-2 pt-1 pb-1">
            <button
              type="button"
              onClick={onAddTab}
              title="New tab"
              aria-label="New tab"
              className="tactile-press w-full h-8 rounded-lg inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                add
              </span>
            </button>
          </div>
        )}

        {/* Regular Tab Rows */}
        <div className="flex flex-col gap-0.5 px-2">
          {regularTabs.map((tab) => renderTabRow(tab))}
          {!collapsed && normalizedFilter && visibleDisplayTabs.length === 0 && (
            <div className="px-2.5 py-4 text-center text-[11.5px] font-label text-on-surface-variant/80">
              No tabs match &ldquo;{tabFilterQuery.trim()}&rdquo;
            </div>
          )}
        </div>
      </div>

      {/* Now Playing Audio Center */}
      {audibleTabs && audibleTabs.length > 0 && (
        <div className="px-2 pb-1.5">
          <NowPlayingChip
            audibleTabs={audibleTabs}
            activeTabId={activeTabId}
            onSelectTab={onSelectTab}
            onToggleMute={(id) => onToggleMuteTab?.(id)}
            onMuteAll={() => onMuteAllAudio?.()}
            compact={collapsed}
          />
        </div>
      )}

      {/* Utility Rail */}
      <div className="relative">
        {archiveOpen && (
          <div
            ref={archiveDrawerRef}
            role="dialog"
            aria-label={`Archived tabs for ${activeWorkspace.name}`}
            className={`aether-menu-panel absolute z-40 rounded-xl flex flex-col overflow-hidden ${
              collapsed
                ? "!w-[264px] left-full bottom-1 ml-2"
                : "!w-auto bottom-full left-2 right-2 mb-1.5"
            }`}
          >
            <div className="px-3 py-2 border-b border-outline-subtle/70 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="material-symbols-outlined text-[14px] text-on-surface-variant shrink-0"
                  aria-hidden="true"
                >
                  inventory_2
                </span>
                <span className="font-label text-[11.5px] font-semibold text-on-surface truncate">
                  Archive
                </span>
                {workspaceArchivedTabs.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-surface-container-high border border-outline-subtle/60 font-label text-[10px] tabular-nums text-on-surface-variant leading-none shrink-0">
                    {workspaceArchivedTabs.length}
                  </span>
                )}
              </div>
              {workspaceArchivedTabs.length > 0 && onClearWorkspaceArchive && (
                <button
                  type="button"
                  onClick={() => onClearWorkspaceArchive()}
                  className="px-1.5 py-0.5 rounded-md font-label text-[11px] text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors shrink-0"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="max-h-[260px] overflow-y-auto p-1.5 flex flex-col gap-0.5">
              {workspaceArchivedTabs.length === 0 ? (
                <div className="px-3 py-6 text-center flex flex-col items-center gap-1.5">
                  <span
                    className="material-symbols-outlined text-[20px] text-on-surface-variant/60"
                    aria-hidden="true"
                  >
                    inventory_2
                  </span>
                  <span className="font-label text-[11.5px] text-on-surface-variant">
                    No archived tabs yet.
                  </span>
                </div>
              ) : (
                workspaceArchivedTabs.map((item) => {
                  const hostname = getArchiveHostname(item.url);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onRestoreArchivedTab?.(item)}
                      title={`Restore ${item.title || item.url}`}
                      className="group w-full px-2 py-1.5 rounded-lg flex items-center gap-2 text-left hover:bg-surface-container-high/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                    >
                      <span className="w-5 h-5 rounded-md bg-surface-container-low border border-outline-subtle/70 flex items-center justify-center shrink-0">
                        <SiteFavicon
                          url={item.url}
                          favicon={item.favicon}
                          className="w-3.5 h-3.5 rounded-sm object-contain"
                          iconClassName="text-[13px] text-on-surface-variant"
                        />
                      </span>
                      <span className="min-w-0 flex-1 flex flex-col">
                        <span className="font-label text-[12px] text-on-surface truncate leading-tight">
                          {item.title || hostname || item.url}
                        </span>
                        <span className="font-body text-[10.5px] text-on-surface-variant truncate leading-tight mt-0.5">
                          {hostname} · {formatArchiveRelativeTime(item.archivedAt)}
                        </span>
                      </span>
                      <span
                        className="material-symbols-outlined text-[14px] text-on-surface-variant opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 group-hover:text-primary transition-opacity shrink-0"
                        aria-hidden="true"
                      >
                        restore
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        <div
          role="toolbar"
          aria-label="Browser utilities"
          className={
            collapsed
              ? "border-t border-outline-subtle/70 px-2 py-1.5 flex flex-col items-center gap-1"
              : "border-t border-outline-subtle/70 px-2 py-1.5 flex items-center justify-between gap-1"
          }
        >
          <button
            type="button"
            onClick={onOpenBookmarks}
            disabled={!onOpenBookmarks}
            title="Bookmarks"
            aria-label="Bookmarks"
            className={`nav-btn-bookmark tactile-press ${
              collapsed ? "w-full h-8" : "flex-1 h-8"
            } rounded-lg inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container disabled:opacity-40 disabled:pointer-events-none transition-colors`}
          >
            <BookmarkRibbonIcon bookmarked={false} size={15} />
          </button>

          <button
            type="button"
            onClick={onOpenHistory}
            disabled={!onOpenHistory}
            title="History"
            aria-label="History"
            className={`nav-btn-history tactile-press ${
              collapsed ? "w-full h-8" : "flex-1 h-8"
            } rounded-lg inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container disabled:opacity-40 disabled:pointer-events-none transition-colors`}
          >
            <HistoryClockIcon size={16} />
          </button>

          <button
            type="button"
            onClick={onOpenDownloads}
            disabled={!onOpenDownloads}
            title={
              activeDownloadCount > 0
                ? `Downloads (${activeDownloadCount} active)`
                : "Downloads"
            }
            aria-label={
              activeDownloadCount > 0
                ? `Downloads (${activeDownloadCount} active)`
                : "Downloads"
            }
            className={`nav-btn-downloads tactile-press relative ${
              collapsed ? "w-full h-8" : "flex-1 h-8"
            } rounded-lg inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container disabled:opacity-40 disabled:pointer-events-none transition-colors`}
          >
            <DownloadsCircleIcon active={activeDownloadCount > 0} size={16} />
            {activeDownloadCount > 0 && (
              <span
                className="absolute top-1 right-1.5 w-1.5 h-1.5 rounded-full bg-primary ring-2 ring-surface-container-low"
                aria-hidden="true"
              />
            )}
          </button>

          <button
            type="button"
            onClick={onSleepBackgroundTabs}
            disabled={sleepableTabCount <= 0 || !onSleepBackgroundTabs}
            title={
              sleepableTabCount > 0
                ? `Sleep ${sleepableTabCount} background ${sleepableTabCount === 1 ? "tab" : "tabs"}`
                : "No background tabs to sleep"
            }
            aria-label={
              sleepableTabCount > 0
                ? `Sleep ${sleepableTabCount} background ${sleepableTabCount === 1 ? "tab" : "tabs"}`
                : "Sleep background tabs"
            }
            className={`tactile-press relative ${
              collapsed ? "w-full h-8" : "flex-1 h-8"
            } rounded-lg inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container disabled:opacity-40 disabled:pointer-events-none transition-colors`}
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              bedtime
            </span>
            {sleepableTabCount > 0 && (
              <span
                className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-1 rounded-full bg-surface-container-high border border-outline-subtle/70 text-[9px] font-label font-medium text-on-surface leading-none inline-flex items-center justify-center tabular-nums"
                aria-hidden="true"
              >
                {sleepableTabCount}
              </span>
            )}
          </button>

          <button
            ref={archiveButtonRef}
            type="button"
            onClick={() => {
              cancelHoverPreview();
              closeMenu();
              setArchiveOpen((prev) => !prev);
            }}
            aria-expanded={archiveOpen}
            aria-haspopup="dialog"
            title={
              workspaceArchivedTabs.length > 0
                ? `Archived tabs (${workspaceArchivedTabs.length})`
                : "Archived tabs"
            }
            aria-label={
              workspaceArchivedTabs.length > 0
                ? `Archived tabs (${workspaceArchivedTabs.length})`
                : "Archived tabs"
            }
            className={`tactile-press relative ${
              collapsed ? "w-full h-8" : "flex-1 h-8"
            } rounded-lg inline-flex items-center justify-center transition-colors ${
              archiveOpen
                ? "bg-surface-container text-primary"
                : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
            }`}
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              inventory_2
            </span>
            {workspaceArchivedTabs.length > 0 && (
              <span
                className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-1 rounded-full bg-surface-container-high border border-outline-subtle/70 text-[9px] font-label font-medium text-on-surface leading-none inline-flex items-center justify-center tabular-nums"
                aria-hidden="true"
              >
                {workspaceArchivedTabs.length}
              </span>
            )}
          </button>

          {sidebarOnlyChrome && onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              title="Settings"
              aria-label="Settings"
              className={`tactile-press ${
                collapsed ? "w-full h-8" : "flex-1 h-8"
              } rounded-lg inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors`}
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                settings
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Bottom Workspace Dock */}
      {collapsed ? (
        <div className="border-t border-outline-subtle/70 px-2 py-2 flex flex-col items-center gap-1 overflow-y-auto scrollbar-none">
          {workspaces.map((ws) => {
            const isActive = ws.id === activeWorkspace.id;
            const isDragOver = !isActive && dragOverWsId === ws.id;
            return (
              <button
                key={ws.id}
                type="button"
                onClick={() => onSelectWorkspace(ws.id)}
                onDragOver={(e) => {
                  if (isActive || !onDropTabToWorkspace) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (dragOverWsId !== ws.id) setDragOverWsId(ws.id);
                }}
                onDragLeave={() => {
                  if (dragOverWsId === ws.id) setDragOverWsId(null);
                }}
                onDrop={(e) => {
                  if (isActive || !onDropTabToWorkspace) return;
                  e.preventDefault();
                  const sourceId = getDroppedTabId(e);
                  if (sourceId) onDropTabToWorkspace(sourceId, ws.id);
                  clearDragHighlights();
                }}
                title={ws.name}
                aria-label={`Switch to ${ws.name} workspace`}
                aria-pressed={isActive}
                className={`tactile-press w-full h-9 rounded-lg inline-flex items-center justify-center transition-all ${
                  isActive
                    ? "text-on-surface"
                    : isDragOver
                      ? "scale-105 bg-surface-container text-on-surface"
                      : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                }`}
                style={
                  isActive
                    ? { color: ws.color, backgroundColor: `${ws.color}18` }
                    : isDragOver
                      ? { boxShadow: `0 0 0 2px ${ws.color}`, color: ws.color }
                      : undefined
                }
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  {ws.icon}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={onCreateWorkspace}
            title="New workspace"
            aria-label="New workspace"
            className="tactile-press w-full h-9 rounded-lg border border-outline-subtle/70 inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              add
            </span>
          </button>
        </div>
      ) : (
        <div className="border-t border-outline-subtle/70 px-2 py-2 flex items-center gap-1">
          <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto scrollbar-none">
            {workspaces.map((ws) => {
              const isActive = ws.id === activeWorkspace.id;
              const isDragOver = !isActive && dragOverWsId === ws.id;
              return (
                <button
                  key={ws.id}
                  type="button"
                  onClick={() => onSelectWorkspace(ws.id)}
                  onDragOver={(e) => {
                    if (isActive || !onDropTabToWorkspace) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (dragOverWsId !== ws.id) setDragOverWsId(ws.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverWsId === ws.id) setDragOverWsId(null);
                  }}
                  onDrop={(e) => {
                    if (isActive || !onDropTabToWorkspace) return;
                    e.preventDefault();
                    const sourceId = getDroppedTabId(e);
                    if (sourceId) onDropTabToWorkspace(sourceId, ws.id);
                    clearDragHighlights();
                  }}
                  title={ws.name}
                  aria-label={`Switch to ${ws.name} workspace`}
                  aria-pressed={isActive}
                  className={`tactile-press flex-1 shrink-0 min-w-[54px] py-1.5 px-1.5 rounded-lg flex flex-col items-center justify-center gap-0.5 transition-all ${
                    isActive
                      ? "text-on-surface"
                      : isDragOver
                        ? "scale-105 bg-surface-container text-on-surface"
                        : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                  }`}
                  style={
                    isActive
                      ? { color: ws.color, backgroundColor: `${ws.color}18` }
                      : isDragOver
                        ? { boxShadow: `0 0 0 2px ${ws.color}`, color: ws.color }
                        : undefined
                  }
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    {ws.icon}
                  </span>
                  <span className="text-[10px] font-label truncate max-w-full leading-tight">
                    {ws.name}
                  </span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={onCreateWorkspace}
            title="New workspace"
            aria-label="New workspace"
            className="tactile-press w-8 h-10 rounded-lg border border-outline-subtle/70 inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container shrink-0 transition-colors"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              add
            </span>
          </button>
        </div>
      )}

      {/* Floating Hover Preview Card */}
      {hoveredTab && !menu && (
        <div
          role="tooltip"
          onMouseEnter={() => {
            if (hoverHideTimerRef.current != null) {
              window.clearTimeout(hoverHideTimerRef.current);
              hoverHideTimerRef.current = null;
            }
          }}
          onMouseLeave={scheduleHideHoverPreview}
          className="fixed z-50 w-[236px] aether-menu-panel rounded-xl p-2 pointer-events-auto flex flex-col"
          style={{
            left: collapsed ? 64 : 252,
            top: Math.max(8, Math.min(hoveredTab.y, window.innerHeight - 220)),
          }}
        >
          {(() => {
            const internalMeta = hoveredTab.tab.internalPage
              ? INTERNAL_PREVIEW_META[hoveredTab.tab.internalPage]
              : undefined;
            return (
              <>
                {internalMeta ? (
                  <div className="w-full aspect-[16/10] rounded-md border border-outline-subtle/70 mb-2 bg-surface-container-low flex flex-col items-center justify-center gap-1.5 px-3 text-center">
                    <span className="w-9 h-9 rounded-xl bg-primary/12 border border-primary/25 flex items-center justify-center text-primary">
                      <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                        {internalMeta.icon}
                      </span>
                    </span>
                    <span className="font-body text-[11px] text-on-surface-variant line-clamp-2">
                      {internalMeta.description}
                    </span>
                  </div>
                ) : hoveredTab.tab.thumbnail ? (
                  <img
                    src={hoveredTab.tab.thumbnail}
                    alt=""
                    className="w-full aspect-[16/10] object-cover object-top rounded-md border border-outline-subtle/70 mb-2"
                  />
                ) : null}
                <div className="flex items-start gap-2 min-w-0">
                  <span className="w-6 h-6 rounded-md bg-surface-container-low border border-outline-subtle flex items-center justify-center shrink-0 mt-0.5">
                    {internalMeta ? (
                      <span className="material-symbols-outlined text-[14px] text-primary" aria-hidden="true">
                        {internalMeta.icon}
                      </span>
                    ) : hoveredTab.tab.initialUrl || hoveredTab.tab.url ? (
                      <SiteFavicon
                        url={hoveredTab.tab.url || hoveredTab.tab.initialUrl || ""}
                        favicon={hoveredTab.tab.favicon}
                        className="w-3.5 h-3.5 rounded-sm object-contain"
                        iconClassName="text-[14px]"
                      />
                    ) : (
                      <AxiomAiIcon size={14} className="text-primary shrink-0" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1 flex flex-col gap-0.5">
                    <span className="font-label text-label-sm text-on-surface line-clamp-2">
                      {hoveredTab.tab.title || internalMeta?.label || "New Tab"}
                    </span>
                    <span className="font-body text-[11px] text-on-surface-variant truncate">
                      {internalMeta
                        ? internalMeta.route
                        : (() => {
                            const raw = hoveredTab.tab.url || hoveredTab.tab.initialUrl;
                            if (!raw) return "axiom://home";
                            try {
                              return new URL(raw).hostname.replace(/^www\./, "");
                            } catch {
                              return raw;
                            }
                          })()}
                    </span>
                  </span>
                </div>
              </>
            );
          })()}
          {(hoveredTab.tab.sleeping || hoveredTab.tab.muted || hoveredTab.tab.audible) && (
            <div className="mt-2 pt-1.5 border-t border-outline-subtle/50 flex items-center justify-between gap-1.5">
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-surface-container text-[10px] font-label text-on-surface-variant border border-outline-subtle/60">
                <span className="material-symbols-outlined text-[11px]" aria-hidden="true">
                  {hoveredTab.tab.sleeping
                    ? "bedtime"
                    : hoveredTab.tab.muted
                      ? "volume_off"
                      : "volume_up"}
                </span>
                <span>
                  {hoveredTab.tab.sleeping
                    ? "Sleeping"
                    : hoveredTab.tab.muted
                      ? "Muted"
                      : "Playing"}
                </span>
              </span>
              {(hoveredTab.tab.audible || hoveredTab.tab.muted) && (
                <div className="flex items-center gap-0.5">
                  {onTabMediaControl && (
                    <button
                      type="button"
                      title="Play / Pause"
                      aria-label="Play or pause media"
                      onClick={(e) => {
                        e.stopPropagation();
                        onTabMediaControl(hoveredTab.tab.id, "toggle-play");
                      }}
                      className="w-6 h-6 rounded-md inline-flex items-center justify-center text-on-surface hover:bg-surface-container-high transition-colors"
                    >
                      <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                        play_pause
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    title={hoveredTab.tab.muted ? "Unmute tab" : "Mute tab"}
                    aria-label={hoveredTab.tab.muted ? "Unmute tab" : "Mute tab"}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleMuteTab?.(hoveredTab.tab.id);
                    }}
                    className="w-6 h-6 rounded-md inline-flex items-center justify-center text-on-surface hover:bg-surface-container-high transition-colors"
                  >
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                      {hoveredTab.tab.muted ? "volume_off" : "volume_up"}
                    </span>
                  </button>
                  {onTabMediaControl && (
                    <button
                      type="button"
                      title="Next / +10s"
                      aria-label="Skip forward or next track"
                      onClick={(e) => {
                        e.stopPropagation();
                        onTabMediaControl(hoveredTab.tab.id, "next");
                      }}
                      className="w-6 h-6 rounded-md inline-flex items-center justify-center text-on-surface hover:bg-surface-container-high transition-colors"
                    >
                      <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                        skip_next
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Right-Click Context Menu */}
      {menu && menuTab && menuItems.length > 0 && (
        <div
          ref={menuRef}
          className="aether-menu-panel !w-auto min-w-[210px] max-w-[260px] fixed z-50 rounded-xl py-1.5 flex flex-col"
          role="menu"
          aria-label="Tab options"
          style={{ left: menu.x, top: menu.y }}
          onKeyDown={handleMenuKeyDown}
        >
          {menuItems.map((item, index) =>
            item.kind === "separator" ? (
              <div
                key={`sep-${index}`}
                role="separator"
                className="my-1 mx-2.5 h-px bg-outline-subtle/70"
              />
            ) : (
              <button
                key={`${item.label}-${index}`}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                aria-disabled={item.disabled}
                autoFocus={index === highlighted}
                onMouseEnter={() => setHighlighted(index)}
                onClick={(event) => {
                  closeMenu();
                  item.action(event);
                }}
                className={`aether-menu-item mx-1 px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-left font-label text-label-sm outline-none focus:outline-none focus-visible:outline-none transition-colors disabled:opacity-40 disabled:pointer-events-none ${
                  item.destructive
                    ? "!text-red-600 dark:!text-red-400 hover:!text-red-600 dark:hover:!text-red-400"
                    : "text-on-surface"
                } ${index === highlighted ? "aether-menu-item-highlighted" : ""}`}
              >
                {item.icon && (
                  <span
                    className={`menu-item-icon material-symbols-outlined text-[15px] shrink-0 ${
                      item.destructive ? "text-red-600 dark:text-red-400" : "text-on-surface-variant"
                    }`}
                    aria-hidden="true"
                  >
                    {item.icon}
                  </span>
                )}
                <span className="truncate">{item.label}</span>
              </button>
            ),
          )}
        </div>
      )}
    </aside>
  );
}
