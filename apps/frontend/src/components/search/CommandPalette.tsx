import { useEffect, useMemo, useRef, useState } from "react";
import type { Tab, Workspace } from "../../types/browser";
import type { BookmarkEntry } from "../../hooks/useBookmarks";
import type { HistoryEntry } from "../../hooks/useHistory";
import { buildSearchUrl } from "../../hooks/useSearchEngine";
import type { SearchEngineId } from "../../hooks/useSearchEngine";
import { urlFromInput } from "../../features/addressBar/suggestions";
import { SiteFavicon } from "../common/SiteFavicon";
import { AxiomAiIcon } from "../common/AxiomAiIcon";

export type CommandActionId =
  | "new-tab"
  | "workspaces"
  | "new-workspace"
  | "split-view"
  | "vertical-tabs"
  | "toggle-theme"
  | "toggle-ai"
  | "bookmarks"
  | "history"
  | "downloads"
  | "settings"
  | "find"
  | "clear-data"
  | "zoom-reset"
  | "zen-mode"
  | "reading-mode"
  | "mute-tab"
  | "frame-mode"
  | "sidebar-only"
  | "frame-tint";

export interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  tabs: Tab[];
  activeTabId: number;
  workspaces: Workspace[];
  activeWorkspaceId: string;
  onSelectWorkspace: (id: string) => void;
  bookmarks: BookmarkEntry[];
  history: HistoryEntry[];
  isDark: boolean;
  isSplitView: boolean;
  verticalTabs: boolean;
  frameMode?: boolean;
  sidebarOnlyChrome?: boolean;
  workspaceFrameTint?: boolean;
  searchEngineId?: SearchEngineId;
  onSelectTab: (id: number) => void;
  onNavigate: (url: string) => void;
  onNavigateUrl?: (url: string) => void;
  onAskAi?: (query: string) => void;
  onAction: (actionId: CommandActionId) => void;
  onToggleSplitView?: () => void;
  onFocusOtherSplitPane?: () => void;
  onReopenClosedTab?: () => void;
  onMuteAllAudio?: () => void;
  hasAudibleTabs?: boolean;
  onToggleBookmarksBar?: () => void;
  bookmarksBarOpen?: boolean;
  onSleepBackgroundTabs?: () => void;
  sleepableTabCount?: number;
  onAutoGroupTabs?: () => void;
}

type PaletteItem =
  | {
      kind: "tab";
      id: string;
      tabId: number;
      title: string;
      subtitle: string;
      url: string;
      favicon?: string;
      isActive: boolean;
    }
  | {
      kind: "workspace";
      id: string;
      workspaceId: string;
      title: string;
      subtitle: string;
      icon: string;
      color: string;
      isActive: boolean;
    }
  | {
      kind: "action";
      id: string;
      actionId?: CommandActionId;
      onExecute?: () => void;
      title: string;
      subtitle: string;
      icon: string;
    }
  | {
      kind: "bookmark" | "history";
      id: string;
      title: string;
      subtitle: string;
      url: string;
      favicon?: string;
    }
  | {
      kind: "url" | "search";
      id: string;
      title: string;
      subtitle: string;
      url: string;
      icon: string;
    }
  | {
      kind: "ask-ai";
      id: string;
      title: string;
      subtitle: string;
      query: string;
      icon: string;
    };

interface PaletteSection {
  id: string;
  label: string;
  items: PaletteItem[];
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function CommandPaletteContent({
  onClose,
  tabs,
  activeTabId,
  workspaces,
  activeWorkspaceId,
  onSelectWorkspace,
  bookmarks,
  history,
  isDark,
  isSplitView,
  verticalTabs,
  frameMode = true,
  sidebarOnlyChrome = true,
  workspaceFrameTint = true,
  searchEngineId = "google",
  onSelectTab,
  onNavigate,
  onNavigateUrl,
  onAskAi,
  onAction,
  onToggleSplitView,
  onFocusOtherSplitPane,
  onReopenClosedTab,
  onMuteAllAudio,
  hasAudibleTabs,
  onToggleBookmarksBar,
  bookmarksBarOpen,
  onSleepBackgroundTabs,
  sleepableTabCount,
  onAutoGroupTabs,
}: Omit<CommandPaletteProps, "isOpen">) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const sections = useMemo<PaletteSection[]>(() => {
    const trimmed = query.trim();
    const q = trimmed.toLowerCase();
    const wsNameById = new Map(workspaces.map((ws) => [ws.id, ws.name]));

    const tabItems: PaletteItem[] = [];
    const openTabs = tabs.filter((t) => !t.closing);
    for (const t of openTabs) {
      const hay = `${t.title} ${t.url}`.toLowerCase();
      if (!q || hay.includes(q)) {
        const wsName = t.workspaceId ? wsNameById.get(t.workspaceId) : undefined;
        const baseSub = t.url ? hostOf(t.url) : "Axiom Home";
        tabItems.push({
          kind: "tab",
          id: `tab-${t.id}`,
          tabId: t.id,
          title: t.title || "New Tab",
          subtitle: workspaces.length > 1 && wsName ? `${baseSub} · ${wsName}` : baseSub,
          url: t.url || "",
          favicon: t.favicon,
          isActive: t.id === activeTabId,
        });
      }
    }

    const workspaceItems: PaletteItem[] = [];
    for (const ws of workspaces) {
      const hay = `${ws.name} workspace`.toLowerCase();
      if (!q || hay.includes(q)) {
        workspaceItems.push({
          kind: "workspace",
          id: `ws-${ws.id}`,
          workspaceId: ws.id,
          title: ws.name,
          subtitle: ws.id === activeWorkspaceId ? "Current workspace" : "Switch workspace",
          icon: ws.icon,
          color: ws.color,
          isActive: ws.id === activeWorkspaceId,
        });
      }
    }

    const allActions: Array<Extract<PaletteItem, { kind: "action" }>> = [
      {
        kind: "action",
        id: "act-workspaces",
        actionId: "workspaces",
        title: "Open Workspace Hub",
        subtitle: "View and manage all workspaces",
        icon: "grid_view",
      },
      {
        kind: "action",
        id: "act-new-ws",
        actionId: "new-workspace",
        title: "New Workspace",
        subtitle: "Organize tabs in a new workspace",
        icon: "create_new_folder",
      },
      {
        kind: "action",
        id: "act-split",
        actionId: "split-view",
        onExecute: onToggleSplitView,
        title: isSplitView ? "Exit Split View" : "Open Split View",
        subtitle: "View two tabs side by side",
        icon: "vertical_split",
      },
      ...(onFocusOtherSplitPane && isSplitView
        ? [
            {
              kind: "action" as const,
              id: "act-focus-other-pane",
              onExecute: onFocusOtherSplitPane,
              title: "Focus Other Split Pane",
              subtitle: "Switch focus between side-by-side panes",
              icon: "swap_horiz",
            },
          ]
        : []),
      ...(onReopenClosedTab
        ? [
            {
              kind: "action" as const,
              id: "act-reopen-closed-tab",
              onExecute: onReopenClosedTab,
              title: "Reopen Closed Tab",
              subtitle: "Restore the most recently closed tab",
              icon: "restore_page",
            },
          ]
        : []),
      ...(onMuteAllAudio
        ? [
            {
              kind: "action" as const,
              id: "act-mute-all-audio",
              onExecute: onMuteAllAudio,
              title: "Mute All Audio",
              subtitle: hasAudibleTabs
                ? "Silence all tabs currently playing audio"
                : "Mute audio across open tabs",
              icon: "volume_off",
            },
          ]
        : []),
      ...(onToggleBookmarksBar
        ? [
            {
              kind: "action" as const,
              id: "act-bookmarks-bar",
              onExecute: onToggleBookmarksBar,
              title: bookmarksBarOpen ? "Hide Bookmarks Bar" : "Show Bookmarks Bar",
              subtitle: bookmarksBarOpen ? "Hide bookmarks bar" : "Show bookmarks bar",
              icon: "bookmark",
            },
          ]
        : []),
      ...(onSleepBackgroundTabs
        ? [
            {
              kind: "action" as const,
              id: "act-sleep-bg-tabs",
              onExecute: onSleepBackgroundTabs,
              title: "Sleep Background Tabs",
              subtitle:
                typeof sleepableTabCount === "number"
                  ? sleepableTabCount === 1
                    ? "Free memory from 1 background tab"
                    : `Free memory from ${sleepableTabCount} background tabs`
                  : "Free memory from inactive background tabs",
              icon: "bedtime",
            },
          ]
        : []),
      ...(onAutoGroupTabs
        ? [
            {
              kind: "action" as const,
              id: "act-auto-group-tabs",
              onExecute: onAutoGroupTabs,
              title: "Auto-Group Tabs by Topic",
              subtitle: "Organize loose workspace tabs into topic folders",
              icon: "folder",
            },
          ]
        : []),
      {
        kind: "action",
        id: "act-vtabs",
        actionId: "vertical-tabs",
        title: verticalTabs ? "Switch to Top Tabs" : "Switch to Vertical Tabs",
        subtitle: "Toggle sidebar tab layout",
        icon: "view_sidebar",
      },
      {
        kind: "action",
        id: "act-frame-mode",
        actionId: "frame-mode",
        title: frameMode ? "Disable Floating Viewport Frame" : "Enable Floating Viewport Frame",
        subtitle: "Toggle rounded floating viewport card",
        icon: "rounded_corner",
      },
      ...(verticalTabs
        ? [
            {
              kind: "action" as const,
              id: "act-sidebar-only",
              actionId: "sidebar-only" as const,
              title: sidebarOnlyChrome ? "Show Top Toolbar" : "Enable Sidebar-Only Toolbar",
              subtitle: "Hide or show the top address toolbar",
              icon: "dock_to_left",
            },
          ]
        : []),
      {
        kind: "action",
        id: "act-frame-tint",
        actionId: "frame-tint",
        title: workspaceFrameTint ? "Disable Workspace Frame Tint" : "Enable Workspace Frame Tint",
        subtitle: "Toggle subtle workspace color on outer frame",
        icon: "gradient",
      },
      {
        kind: "action",
        id: "act-theme",
        actionId: "toggle-theme",
        title: isDark ? "Switch to Light Mode" : "Switch to Dark Mode",
        subtitle: "Change browser appearance",
        icon: isDark ? "light_mode" : "dark_mode",
      },
      {
        kind: "action",
        id: "act-ai",
        actionId: "toggle-ai",
        title: "Toggle AI Assistant",
        subtitle: "Open or close Axiom AI sidebar",
        icon: "axiom-ai",
      },
      {
        kind: "action",
        id: "act-newtab",
        actionId: "new-tab",
        title: "New Tab",
        subtitle: "Open a fresh browser tab",
        icon: "add",
      },
      {
        kind: "action",
        id: "act-bookmarks",
        actionId: "bookmarks",
        title: "Open Bookmarks",
        subtitle: "Manage saved pages and folders",
        icon: "bookmarks",
      },
      {
        kind: "action",
        id: "act-history",
        actionId: "history",
        title: "Open History",
        subtitle: "Browse recently visited pages",
        icon: "history",
      },
      {
        kind: "action",
        id: "act-downloads",
        actionId: "downloads",
        title: "Open Downloads",
        subtitle: "View active and completed files",
        icon: "download",
      },
      {
        kind: "action",
        id: "act-settings",
        actionId: "settings",
        title: "Open Settings",
        subtitle: "Configure preferences and shortcuts",
        icon: "settings",
      },
      {
        kind: "action",
        id: "act-find",
        actionId: "find",
        title: "Find in Page",
        subtitle: "Search text in current page",
        icon: "find_in_page",
      },
      {
        kind: "action",
        id: "act-zoom",
        actionId: "zoom-reset",
        title: "Reset Zoom to 100%",
        subtitle: "Restore default page scale",
        icon: "center_focus_strong",
      },
      {
        kind: "action",
        id: "act-zen",
        actionId: "zen-mode",
        title: "Toggle Focus / Zen Mode",
        subtitle: "Hide browser chrome for distraction-free browsing",
        icon: "center_focus_weak",
      },
      {
        kind: "action",
        id: "act-reading",
        actionId: "reading-mode",
        title: "Toggle Reading Mode",
        subtitle: "View the current page in a clean reader layout",
        icon: "menu_book",
      },
      {
        kind: "action",
        id: "act-mute-tab",
        actionId: "mute-tab",
        title: "Mute / Unmute Current Tab",
        subtitle: "Toggle audio playback for the active tab",
        icon: "volume_off",
      },
      {
        kind: "action",
        id: "act-clear",
        actionId: "clear-data",
        title: "Clear Browsing Data",
        subtitle: "Wipe history, cache, and cookies",
        icon: "delete_sweep",
      },
    ];

    const actionItems: PaletteItem[] = allActions.filter(
      (act) => !q || `${act.title} ${act.subtitle}`.toLowerCase().includes(q),
    );

    const bookmarkItems: PaletteItem[] = [];
    const bookmarkLimit = q ? 6 : 3;
    let bCount = 0;
    for (const b of bookmarks) {
      if (bCount >= bookmarkLimit) break;
      if (!q || `${b.title} ${b.url}`.toLowerCase().includes(q)) {
        bookmarkItems.push({
          kind: "bookmark",
          id: `bm-${b.id}`,
          title: b.title,
          subtitle: hostOf(b.url),
          url: b.url,
          favicon: b.favicon,
        });
        bCount++;
      }
    }

    const historyItems: PaletteItem[] = [];
    if (q) {
      let hCount = 0;
      for (const h of history) {
        if (hCount >= 6) break;
        if (`${h.title} ${h.url}`.toLowerCase().includes(q)) {
          historyItems.push({
            kind: "history",
            id: `hist-${h.id}`,
            title: h.title,
            subtitle: hostOf(h.url),
            url: h.url,
            favicon: h.favicon,
          });
          hCount++;
        }
      }
    }

    const webAiItems: PaletteItem[] = [];
    if (trimmed) {
      const directUrl = urlFromInput(trimmed);
      if (directUrl) {
        webAiItems.push({
          kind: "url",
          id: "fallback-open-url",
          title: `Open URL`,
          subtitle: directUrl,
          url: directUrl,
          icon: "open_in_new",
        });
      }
      webAiItems.push({
        kind: "search",
        id: "fallback-web-search",
        title: `Search Web for "${trimmed}"`,
        subtitle: "Open search results in the browser",
        url: buildSearchUrl(searchEngineId, trimmed),
        icon: "search",
      });
      webAiItems.push({
        kind: "ask-ai",
        id: "fallback-ask-ai",
        title: `Ask Axiom AI: "${trimmed}"`,
        subtitle: "Send prompt to the AI Assistant",
        query: trimmed,
        icon: "axiom-ai",
      });
    }

    return [
      { id: "tabs", label: "Open Tabs", items: tabItems },
      { id: "workspaces", label: "Workspaces", items: workspaceItems },
      { id: "actions", label: "Actions", items: actionItems },
      { id: "bookmarks", label: "Bookmarks", items: bookmarkItems },
      { id: "history", label: "History", items: historyItems },
      { id: "web-ai", label: "Web & AI", items: webAiItems },
    ].filter((section) => section.items.length > 0);
  }, [
    query,
    tabs,
    activeTabId,
    workspaces,
    activeWorkspaceId,
    bookmarks,
    history,
    isDark,
    isSplitView,
    verticalTabs,
    frameMode,
    sidebarOnlyChrome,
    workspaceFrameTint,
    searchEngineId,
    onToggleSplitView,
    onFocusOtherSplitPane,
    onReopenClosedTab,
    onMuteAllAudio,
    hasAudibleTabs,
    onToggleBookmarksBar,
    bookmarksBarOpen,
    onSleepBackgroundTabs,
    sleepableTabCount,
    onAutoGroupTabs,
  ]);

  const items = useMemo<PaletteItem[]>(
    () => sections.flatMap((section) => section.items),
    [sections],
  );

  const safeIndex = items.length === 0 ? -1 : Math.min(activeIndex, items.length - 1);
  const activeOptionId = safeIndex >= 0 && items[safeIndex] ? `cp-opt-${items[safeIndex].id}` : undefined;

  useEffect(() => {
    if (safeIndex < 0) return;
    listRef.current
      ?.querySelector<HTMLElement>(`[data-palette-index="${safeIndex}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [safeIndex]);

  function executeItem(item: PaletteItem) {
    onClose();
    if (item.kind === "tab") {
      onSelectTab(item.tabId);
    } else if (item.kind === "workspace") {
      onSelectWorkspace(item.workspaceId);
    } else if (item.kind === "action") {
      if (item.onExecute) {
        item.onExecute();
      } else if (item.actionId) {
        onAction(item.actionId);
      }
    } else if (item.kind === "ask-ai") {
      if (onAskAi) {
        onAskAi(item.query);
      } else {
        onAction("toggle-ai");
      }
    } else if (item.kind === "url" || item.kind === "search") {
      if (onNavigateUrl) {
        onNavigateUrl(item.url);
      } else {
        onNavigate(item.url);
      }
    } else {
      onNavigate(item.url);
    }
  }

  let runningIndex = 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-start justify-center pt-[13vh] px-4"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onMouseDown={(e) => e.stopPropagation()}
        className="aether-menu-panel !w-full max-w-xl rounded-2xl overflow-hidden flex flex-col max-h-[68vh]"
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-outline-subtle/70">
          <span className="material-symbols-outlined text-[19px] text-primary shrink-0" aria-hidden="true">
            search
          </span>
          <input
            type="text"
            autoFocus
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={true}
            aria-controls="command-palette-listbox"
            aria-activedescendant={activeOptionId}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                if (items.length > 0) setActiveIndex((i) => (i + 1) % items.length);
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                if (items.length > 0) setActiveIndex((i) => (i - 1 + items.length) % items.length);
              } else if (e.key === "Enter" && safeIndex >= 0 && items[safeIndex]) {
                e.preventDefault();
                executeItem(items[safeIndex]);
              }
            }}
            placeholder="Search tabs, workspaces, commands, or ask Axiom AI..."
            className="w-full bg-transparent border-0 p-0 font-body text-body-md text-on-surface placeholder:text-on-surface-variant focus:ring-0 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="w-7 h-7 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors shrink-0"
          >
            <span className="material-symbols-outlined text-[17px]" aria-hidden="true">close</span>
          </button>
        </div>

        <div
          id="command-palette-listbox"
          ref={listRef}
          role="listbox"
          aria-label="Command palette results"
          className="flex-1 overflow-y-auto p-2 flex flex-col gap-1"
        >
          {sections.length === 0 ? (
            <div className="py-10 text-center font-body text-body-sm text-on-surface-variant">
              No matching tabs, bookmarks, or commands.
            </div>
          ) : (
            sections.map((section) => (
              <div key={section.id} role="group" aria-labelledby={`cp-sec-${section.id}`} className="flex flex-col gap-0.5">
                <div
                  id={`cp-sec-${section.id}`}
                  role="presentation"
                  className="px-3 pt-2 pb-1 font-label text-[11px] font-medium uppercase tracking-wider text-on-surface-variant/75 select-none"
                >
                  {section.label}
                </div>
                {section.items.map((item) => {
                  const idx = runningIndex++;
                  const selected = idx === safeIndex;
                  const badge =
                    item.kind === "workspace"
                      ? item.isActive
                        ? "Active"
                        : "Workspace"
                      : item.kind === "tab"
                        ? item.isActive
                          ? "Active tab"
                          : "Switch tab"
                        : item.kind === "action"
                          ? "Command"
                          : item.kind === "bookmark"
                            ? "Bookmark"
                            : item.kind === "history"
                              ? "History"
                              : item.kind === "url"
                                ? "Open"
                                : item.kind === "search"
                                  ? "Search"
                                  : "Ask AI";

                  return (
                    <button
                      key={item.id}
                      id={`cp-opt-${item.id}`}
                      data-palette-index={idx}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => executeItem(item)}
                      className={`aether-menu-item w-full px-3 py-2 rounded-lg flex items-center gap-3 text-left ${
                        selected ? "aether-menu-item-highlighted" : "text-on-surface-variant"
                      }`}
                    >
                      <span
                        className="w-6 h-6 rounded-md bg-surface-container-low border border-outline-subtle/70 flex items-center justify-center shrink-0"
                        style={
                          item.kind === "workspace"
                            ? { backgroundColor: `${item.color}22`, color: item.color }
                            : undefined
                        }
                      >
                        {item.kind === "workspace" ? (
                          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                            {item.icon}
                          </span>
                        ) : item.kind === "action" || item.kind === "url" || item.kind === "search" ? (
                          item.icon === "axiom-ai" ? (
                            <AxiomAiIcon size={16} className="text-primary shrink-0" />
                          ) : (
                            <span className="menu-item-icon material-symbols-outlined text-[16px]" aria-hidden="true">
                              {item.icon}
                            </span>
                          )
                        ) : item.kind === "ask-ai" ? (
                          item.icon === "axiom-ai" ? (
                            <AxiomAiIcon size={15} className="text-primary shrink-0" />
                          ) : (
                            <span className="material-symbols-outlined text-[15px] text-primary" aria-hidden="true">
                              {item.icon}
                            </span>
                          )
                        ) : item.url ? (
                          <SiteFavicon
                            url={item.url}
                            favicon={"favicon" in item ? item.favicon : undefined}
                            className="w-4 h-4 rounded-sm object-contain"
                            iconClassName="text-[15px]"
                          />
                        ) : (
                          <AxiomAiIcon size={15} className="text-primary shrink-0" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1 flex flex-col">
                        <span className="font-label text-label-sm text-on-surface truncate">{item.title}</span>
                        <span className="font-body text-[11px] text-on-surface-variant truncate">{item.subtitle}</span>
                      </span>
                      <span className="font-label text-[11px] text-on-surface-variant/80 shrink-0">{badge}</span>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function CommandPalette(props: CommandPaletteProps) {
  if (!props.isOpen) return null;
  return <CommandPaletteContent key="open" {...props} />;
}
