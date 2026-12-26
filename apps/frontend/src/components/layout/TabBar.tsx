import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { DragEvent as ReactDragEvent } from 'react';
import type { Tab, TabFolder, Workspace } from '../../types/browser';
import { SiteFavicon } from '../common/SiteFavicon';
import { AxiomAiIcon } from '../common/AxiomAiIcon';

interface TabBarProps {
  tabs: Tab[];
  activeTabId: number;
  draggedTabId: number | null;
  dragOverTabId: number | null;
  onSelectTab: (id: number) => void;
  onCloseTab: (event: MouseEvent, id: number) => void;
  onAddTab: () => void;
  onTabDragStart: (event: ReactDragEvent<HTMLDivElement>, id: number) => void;
  onTabDrop: (event: ReactDragEvent<HTMLDivElement>, targetId: number) => void;
  setDragOverTabId: (id: number | null) => void;
  setDraggedTabId: (id: number | null) => void;
  setTabs: React.Dispatch<React.SetStateAction<Tab[]>>;
  /** Context-menu actions. */
  onCloseTabById: (id: number) => void;
  onCloseOthers: (id: number) => void;
  onCloseTabsToRight: (id: number) => void;
  onDuplicateTab: (id: number) => void;
  onTogglePinTab?: (id: number) => void;
  onToggleMuteTab?: (id: number) => void;
  onTabMediaControl?: (id: number, action: "toggle-play" | "next") => void;
  onSleepTab?: (id: number) => void;
  onMoveTabToWorkspace?: (tabId: number, workspaceId: string) => void;
  folders?: TabFolder[];
  onMoveTabToFolder?: (tabId: number, folderId: string | undefined) => void;
  workspaces: Workspace[];
  activeWorkspace: Workspace;
  tabCountByWorkspace: Record<string, number>;
  onSelectWorkspace: (id: string) => void;
  onCreateWorkspace: () => void;
  onEditWorkspace: (workspace: Workspace) => void;
  onDeleteWorkspace: (workspace: Workspace) => void;
  splitTabIds?: Set<number>;
  onSplitTab?: (id: number) => void;
  verticalTabs?: boolean;
  onToggleVerticalTabs?: () => void;
  isMaximized?: boolean;
}

interface ContextMenuState {
  id: number;
  x: number;
  y: number;
}

type ContextMenuItem =
  | { kind: 'separator' }
  | { kind: 'item'; label: string; hint?: string; disabled: boolean; action: () => void };

const INTERNAL_PREVIEW_META: Record<
  string,
  { icon: string; label: string; description: string; route: string }
> = {
  settings: {
    icon: 'settings',
    label: 'Settings',
    description: 'Browser preferences & appearance',
    route: 'axiom://settings',
  },
  history: {
    icon: 'history',
    label: 'History',
    description: 'Previously visited pages',
    route: 'axiom://history',
  },
  bookmarks: {
    icon: 'bookmarks',
    label: 'Bookmarks',
    description: 'Saved sites & folders',
    route: 'axiom://bookmarks',
  },
  downloads: {
    icon: 'download',
    label: 'Downloads',
    description: 'Downloaded files & progress',
    route: 'axiom://downloads',
  },
  workspaces: {
    icon: 'grid_view',
    label: 'Workspaces',
    description: 'Workspace hub, reports & files',
    route: 'axiom://workspaces',
  },
  pdf: {
    icon: 'picture_as_pdf',
    label: 'PDF Viewer',
    description: 'In-app PDF document',
    route: 'axiom://pdf',
  },
};

export const TabBar: React.FC<TabBarProps> = ({
  tabs,
  activeTabId,
  draggedTabId,
  dragOverTabId,
  onSelectTab,
  onCloseTab,
  onAddTab,
  onTabDragStart,
  onTabDrop,
  setDragOverTabId,
  setDraggedTabId,
  setTabs,
  onCloseTabById,
  onCloseOthers,
  onCloseTabsToRight,
  onDuplicateTab,
  onTogglePinTab,
  onToggleMuteTab,
  onTabMediaControl,
  onSleepTab,
  onMoveTabToWorkspace,
  folders,
  onMoveTabToFolder,
  workspaces,
  activeWorkspace,
  splitTabIds,
  onSplitTab,
  verticalTabs = false,
  onToggleVerticalTabs,
  isMaximized = false,
}) => {
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const [highlighted, setHighlighted] = useState(0);
  const [hoveredTab, setHoveredTab] = useState<{ tab: Tab; x: number; y: number } | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const hoverHideTimerRef = useRef<number | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current != null) window.clearTimeout(hoverTimerRef.current);
      if (hoverHideTimerRef.current != null) window.clearTimeout(hoverHideTimerRef.current);
    };
  }, []);

  const menuIndex = menu ? tabs.findIndex((tab) => tab.id === menu.id) : -1;
  const singleTab = tabs.length === 1;

  function closeMenu() {
    setMenu(null);
    setHighlighted(0);
  }

  // Keep the menu inside the window when it opens near the right/bottom edge.
  useLayoutEffect(() => {
    const element = menuRef.current;
    if (!menu || !element) return;
    const { width, height } = element.getBoundingClientRect();
    const left = Math.max(8, Math.min(menu.x, window.innerWidth - width - 8));
    const top = menu.y + height > window.innerHeight - 8
      ? Math.max(8, menu.y - height)
      : menu.y;
    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
  }, [menu]);

  // Dismiss on outside click, Escape, window blur and resize.
  useEffect(() => {
    if (!menu) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) closeMenu();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.stopPropagation(); closeMenu(); }
    };
    const onFocusIn = (event: FocusEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) closeMenu();
    };
    const onBlur = () => closeMenu();
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', onBlur);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', onBlur);
    };
  }, [menu]);

  const menuTab = menu ? tabs.find((tab) => tab.id === menu.id) : undefined;
  const workspaceFolders = (folders ?? []).filter((f) => f.workspaceId === activeWorkspace.id);
  const moveFolderTargets = menuTab
    ? workspaceFolders.filter((folder) => folder.id !== menuTab.folderId)
    : [];
  const otherWorkspaces = workspaces.filter((ws) => ws.id !== activeWorkspace.id);
  const items: ContextMenuItem[] = menu
    ? [
        {
          kind: 'item',
          label: 'Duplicate tab',
          disabled: false,
          action: () => onDuplicateTab(menu.id),
        },
        ...(onTogglePinTab
          ? [{
              kind: 'item' as const,
              label: menuTab?.pinned ? 'Unpin tab' : 'Pin tab',
              disabled: false,
              action: () => onTogglePinTab(menu.id),
            }]
          : []),
        ...(onToggleMuteTab && (menuTab?.audible || menuTab?.muted)
          ? [{
              kind: 'item' as const,
              label: menuTab.muted ? 'Unmute tab' : 'Mute tab',
              disabled: false,
              action: () => onToggleMuteTab(menu.id),
            }]
          : []),
        ...(onSleepTab && menuTab && !menuTab.active && !menuTab.pinned && !menuTab.sleeping && menuTab.initialUrl && !menuTab.internalPage
          ? [{
              kind: 'item' as const,
              label: 'Sleep tab',
              disabled: false,
              action: () => onSleepTab(menu.id),
            }]
          : []),
        ...(onSplitTab
          ? [{
              kind: 'item' as const,
              label: 'Open in Split View',
              disabled: false,
              action: () => { closeMenu(); onSplitTab(menu.id); },
            }]
          : []),
        ...(onMoveTabToFolder && (moveFolderTargets.length > 0 || menuTab?.folderId)
          ? [
              { kind: 'separator' as const },
              ...moveFolderTargets.map((folder) => ({
                kind: 'item' as const,
                label: `Move to "${folder.name}"`,
                disabled: false,
                action: () => {
                  if (menuTab?.pinned && onTogglePinTab) onTogglePinTab(menu.id);
                  onMoveTabToFolder(menu.id, folder.id);
                },
              })),
              ...(menuTab?.folderId
                ? [{
                    kind: 'item' as const,
                    label: 'Remove from folder',
                    disabled: false,
                    action: () => onMoveTabToFolder(menu.id, undefined),
                  }]
                : []),
            ]
          : []),
        ...(onMoveTabToWorkspace && otherWorkspaces.length > 0
          ? [
              { kind: 'separator' as const },
              ...otherWorkspaces.map((ws) => ({
                kind: 'item' as const,
                label: `Move to ${ws.name}`,
                disabled: false,
                action: () => onMoveTabToWorkspace(menu.id, ws.id),
              })),
            ]
          : []),
        { kind: 'separator' },
        {
          kind: 'item',
          label: 'Close tab',
          disabled: singleTab,
          action: () => onCloseTabById(menu.id),
        },
        {
          kind: 'item',
          label: 'Close other tabs',
          disabled: singleTab,
          action: () => onCloseOthers(menu.id),
        },
        {
          kind: 'item',
          label: 'Close tabs to the right',
          disabled: menuIndex < 0 || menuIndex >= tabs.length - 1,
          action: () => onCloseTabsToRight(menu.id),
        },
      ]
    : [];

  function handleMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const enabled = items
      .map((item, index) => (item.kind === 'item' && !item.disabled ? index : -1))
      .filter((index) => index >= 0);
    if (enabled.length === 0) return;
    const position = enabled.indexOf(highlighted);

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next = position < 0 ? 0 : (position + step + enabled.length) % enabled.length;
      setHighlighted(enabled[next]);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      const item = items[highlighted];
      if (item?.kind === 'item' && !item.disabled) {
        event.preventDefault();
        item.action();
      }
    }
  }

  // Frameless window (titleBarStyle: 'hidden') — the tab strip owns the
  // minimize / maximize / close controls, wired to the preload IPC.
  const winBtn =
    "w-7 h-7 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors duration-hover-shift";

  if (verticalTabs) return null;

  const workspacesTab = tabs.find((t) => t.internalPage === "workspaces");
  const pinnedTabs = tabs.filter((t) => t.pinned && t.internalPage !== "workspaces");
  const regularTabs = tabs.filter((t) => !t.pinned && t.internalPage !== "workspaces");

  const renderTabIcon = (tab: Tab) =>
    tab.loading ? (
      <span className="tab-loading-ring shrink-0 text-primary" aria-hidden="true" />
    ) : tab.internalPage ? (
      <span className="material-symbols-outlined text-[15px] text-primary shrink-0" aria-hidden="true">
        {tab.internalPage === "workspaces"
          ? "grid_view"
          : tab.internalPage === "settings"
            ? "settings"
            : tab.internalPage === "history"
              ? "history"
              : tab.internalPage === "bookmarks"
                ? "bookmarks"
                : tab.internalPage === "downloads"
                  ? "download"
                  : "picture_as_pdf"}
      </span>
    ) : tab.favicon ? (
      <img
        className="w-3.5 h-3.5 rounded-sm shrink-0 object-contain"
        src={tab.favicon}
        alt=""
        onError={() =>
          setTabs((currentTabs) =>
            currentTabs.map((currentTab) =>
              currentTab.id === tab.id ? { ...currentTab, favicon: undefined } : currentTab,
            ),
          )
        }
      />
    ) : tab.initialUrl || tab.url ? (
      <span className="material-symbols-outlined text-[15px] text-on-surface-variant shrink-0" aria-hidden="true">
        public
      </span>
    ) : (
      <AxiomAiIcon size={15} className="text-primary shrink-0" />
    );

  const renderTabItem = (tab: Tab, isCapsuleItem = false) => {
    const isActive = tab.id === activeTabId;
    const isSpecialWorkspaces = tab.internalPage === "workspaces";
    if (isCapsuleItem) {
      return (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={isActive}
          aria-haspopup="menu"
          aria-label={tab.title}
          title={tab.title}
          onClick={() => { cancelHoverPreview(); onSelectTab(tab.id); }}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
              event.preventDefault();
              const tablist = event.currentTarget.closest('[role="tablist"]');
              if (!tablist) return;
              const items = Array.from(tablist.querySelectorAll<HTMLElement>('[role="tab"]'));
              const currentIndex = items.indexOf(event.currentTarget);
              if (currentIndex === -1) return;
              const step = event.key === "ArrowRight" ? 1 : -1;
              items[(currentIndex + step + items.length) % items.length]?.focus();
            }
          }}
          onMouseEnter={(event) => {
            if (tab.id === activeTabId || tab.closing || menu) return;
            const rect = event.currentTarget.getBoundingClientRect();
            if (hoverTimerRef.current != null) window.clearTimeout(hoverTimerRef.current);
            hoverTimerRef.current = window.setTimeout(() => {
              setHoveredTab({ tab, x: rect.left, y: rect.bottom });
            }, 320);
          }}
          onMouseLeave={scheduleHideHoverPreview}
          onContextMenu={(event) => {
            event.preventDefault();
            cancelHoverPreview();
            if (tab.closing) return;
            setHighlighted(0);
            setMenu({ id: tab.id, x: event.clientX, y: event.clientY });
          }}
          draggable
          onDragStart={(event) => { cancelHoverPreview(); onTabDragStart(event as unknown as ReactDragEvent<HTMLDivElement>, tab.id); }}
          onDragOver={(event) => {
            event.preventDefault();
            setDragOverTabId(tab.id);
          }}
          onDrop={(event) => onTabDrop(event as unknown as ReactDragEvent<HTMLDivElement>, tab.id)}
          onDragEnd={() => {
            setDraggedTabId(null);
            setDragOverTabId(null);
          }}
          className={`relative w-7 h-6 rounded-full inline-flex items-center justify-center transition-colors shrink-0 ${
            isActive
              ? "bg-surface-container shadow-sm text-on-surface"
              : "text-on-surface-variant hover:bg-surface-container/60 hover:text-on-surface"
          } ${dragOverTabId === tab.id && draggedTabId !== tab.id ? "ring-1 ring-primary" : ""}`}
        >
          {renderTabIcon(tab)}
          {(tab.audible || tab.muted) && (
            <span
              className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-primary border border-surface"
              aria-hidden="true"
            />
          )}
        </button>
      );
    }

    return (
      <div
        key={tab.id}
        className={`${tab.closing ? "tab-exit" : "tab-enter"} group relative flex items-center gap-gutter-sm px-2.5 py-1 h-[28px] rounded-md min-w-0 ${isSpecialWorkspaces ? "shrink-0 font-medium" : "flex-1 min-w-[96px] max-w-[196px]"} cursor-pointer transition-colors duration-hover-shift
          ${isActive
            ? "active-tab-perimeter text-on-surface"
            : isSpecialWorkspaces
              ? "bg-surface-container-low/70 text-on-surface hover:bg-surface-container"
              : "text-on-surface-variant hover:bg-surface-container-low/65 hover:text-on-surface border border-transparent"}
          ${tab.sleeping ? "opacity-65" : ""}
          ${draggedTabId === tab.id ? "opacity-50" : ""}
          ${dragOverTabId === tab.id && draggedTabId !== tab.id ? "ring-2 ring-outline-focus/60" : ""}`}
        onClick={() => { cancelHoverPreview(); onSelectTab(tab.id); }}
        onMouseEnter={(event) => {
          if (tab.id === activeTabId || tab.closing || menu) return;
          const rect = event.currentTarget.getBoundingClientRect();
          if (hoverTimerRef.current != null) window.clearTimeout(hoverTimerRef.current);
          hoverTimerRef.current = window.setTimeout(() => {
            setHoveredTab({ tab, x: rect.left, y: rect.bottom });
          }, 320);
        }}
        onMouseLeave={scheduleHideHoverPreview}
        onContextMenu={(event) => {
          event.preventDefault();
          cancelHoverPreview();
          if (tab.closing) return;
          setHighlighted(0);
          setMenu({ id: tab.id, x: event.clientX, y: event.clientY });
        }}
        draggable={tab.internalPage !== "workspaces"}
        onDragStart={(event) => {
          if (tab.internalPage === "workspaces") {
            event.preventDefault();
            return;
          }
          cancelHoverPreview();
          onTabDragStart(event, tab.id);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          setDragOverTabId(tab.id);
        }}
        onDrop={(event) => onTabDrop(event, tab.id)}
        onDragEnd={() => {
          setDraggedTabId(null);
          setDragOverTabId(null);
        }}
        onMouseDown={(event) => {
          if (event.button === 1) event.preventDefault();
        }}
        onAuxClick={(event) => {
          if (event.button === 1 && !singleTab) {
            event.preventDefault();
            onCloseTab(event as unknown as MouseEvent, tab.id);
          }
        }}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            cancelHoverPreview();
            onSelectTab(tab.id);
            return;
          }
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            const tablist = event.currentTarget.parentElement;
            if (!tablist) return;
            const items = Array.from(
              tablist.querySelectorAll<HTMLElement>('[role="tab"]'),
            );
            const currentIndex = items.indexOf(event.currentTarget);
            if (currentIndex === -1) return;
            const step = event.key === "ArrowRight" ? 1 : -1;
            const nextIndex = (currentIndex + step + items.length) % items.length;
            items[nextIndex]?.focus();
          }
        }}
        role="tab"
        aria-selected={isActive}
        aria-haspopup="menu"
        tabIndex={0}
      >
        {renderTabIcon(tab)}
        <span className="font-label text-label-sm flex-1 min-w-0 truncate">{tab.title}</span>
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
            className="w-4 h-4 rounded inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors shrink-0"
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
          className={`ml-gutter-sm w-4 h-4 rounded-full inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-opacity transition-colors duration-hover-shift shrink-0
            ${singleTab ? "opacity-0 pointer-events-none" : isActive ? "opacity-100" : "opacity-60 group-hover:opacity-100"}`}
          onClick={(e) => onCloseTab(e, tab.id)}
          title="Close tab"
          aria-label={`Close ${tab.title}`}
          disabled={singleTab}
        >
          <span className="material-symbols-outlined text-[13px]" aria-hidden="true">close</span>
        </button>
      </div>
    );
  };

  return (
    <header
      className="chrome-drag relative w-full bg-surface-container-low border-b border-outline-subtle/50 px-gutter-md py-1 flex items-center justify-between gap-gutter-md select-none"
    >
      <div className="flex items-center gap-gutter-xs min-w-0 flex-1" role="tablist" aria-label="Open browser tabs">
        {workspacesTab && renderTabItem(workspacesTab)}
        {pinnedTabs.length > 0 && (
          <div
            role="none"
            className="inline-flex items-center gap-0.5 p-0.5 rounded-full bg-surface-container-high/55 shrink-0"
            aria-label="Pinned tabs"
          >
            {pinnedTabs.map((tab) => renderTabItem(tab, true))}
          </div>
        )}
        {regularTabs.map((tab) => renderTabItem(tab))}
        <button
          type="button"
          className="w-7 h-7 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface transition-colors duration-hover-shift shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
          onClick={onAddTab}
          title="New tab (Ctrl+T)"
          aria-label="New tab"
        >
          <span className="material-symbols-outlined text-[17px]" aria-hidden="true">add</span>
        </button>
      </div>

      <div className="flex items-center gap-gutter-xs shrink-0" aria-label="Window controls">
        {onToggleVerticalTabs && (
          <button
            type="button"
            onClick={onToggleVerticalTabs}
            title="Switch to vertical tabs"
            aria-label="Switch to vertical tabs"
            className={winBtn}
          >
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">view_sidebar</span>
          </button>
        )}
        <button type="button" aria-label="Minimize window" className={winBtn} onClick={() => window.electronAPI?.minimize?.()}>
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">remove</span>
        </button>
        <button
          type="button"
          title={isMaximized ? "Restore window" : "Maximize window"}
          aria-label={isMaximized ? "Restore window" : "Maximize window"}
          className={winBtn}
          onClick={() => window.electronAPI?.maximize?.()}
        >
          <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
            {isMaximized ? "filter_none" : "crop_square"}
          </span>
        </button>
        <button
          type="button"
          aria-label="Close window"
          className="w-7 h-7 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:bg-red-500/85 hover:text-white transition-colors duration-hover-shift"
          onClick={() => window.electronAPI?.close?.()}
        >
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">close</span>
        </button>
      </div>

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
          className="aether-menu-panel !w-[248px] fixed z-50 pointer-events-auto rounded-xl p-2 flex flex-col"
          style={{
            left: Math.max(8, Math.min(hoveredTab.x, window.innerWidth - 256)),
            top: hoveredTab.y + 6,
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

      {menu && items.length > 0 && (
        <div
          ref={menuRef}
          className="fixed z-50 min-w-[220px] rounded-lg bg-surface-container border border-outline-subtle shadow-[0_18px_46px_-12px_rgba(0,0,0,0.72)] py-gutter-xs"
          role="menu"
          aria-label="Tab options"
          style={{ left: menu.x, top: menu.y }}
          onKeyDown={handleMenuKeyDown}
        >
          {items.map((item, index) =>
            item.kind === 'separator' ? (
              <div key={`sep-${index}`} role="separator" className="my-gutter-xs h-px bg-outline-subtle" />
            ) : (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                className={`w-full flex items-center justify-between gap-gutter-md px-gutter-md py-gutter-sm text-left font-label text-label-md text-on-surface outline-none focus:outline-none focus-visible:outline-none hover:bg-surface-container-high transition-colors duration-hover-shift ${index === highlighted ? "bg-surface-container-high" : ""}`}
                aria-disabled={item.disabled}
                disabled={item.disabled}
                autoFocus={index === highlighted}
                onMouseEnter={() => setHighlighted(index)}
                onClick={() => {
                  closeMenu();
                  item.action();
                }}
              >
                <span>{item.label}</span>
                {item.hint && <span className="font-mono text-mono-sm text-on-surface-variant">{item.hint}</span>}
              </button>
            ),
          )}
        </div>
      )}
    </header>
  );
};
