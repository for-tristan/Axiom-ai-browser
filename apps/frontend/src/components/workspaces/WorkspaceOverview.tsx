import { useMemo } from "react";
import type { KeyboardEvent, RefObject } from "react";
import { HomeSearchComposer } from "../search/HomeSearchComposer";
import { ShortcutsGrid } from "../search/ShortcutsGrid";
import { SiteFavicon } from "../common/SiteFavicon";
import type { SearchEngineId } from "../../hooks/useSearchEngine";
import type { BookmarkEntry } from "../../hooks/useBookmarks";
import type {
  InternalPageId,
  Shortcut,
  Tab,
  TabFolder,
  Workspace,
} from "../../types/browser";

export interface WorkspaceOverviewProps {
  activeWorkspace: Workspace;
  workspaceTabs: Tab[];
  folders: TabFolder[];
  query: string;
  onQueryChange: (q: string) => void;
  homeSearchInputRef: RefObject<HTMLInputElement | null>;
  searchEngineId: SearchEngineId;
  onSearchEngineChange: (id: SearchEngineId) => void;
  isDark: boolean;
  onSearch: (q: string) => void;
  onAskAI: (prompt: string) => void;
  onNavigate: (url: string) => void;
  onSelectTab: (tabId: number) => void;
  onCloseTab: (tabId: number) => void;
  onTogglePinTab: (tabId: number) => void;
  onEditWorkspace: (ws: Workspace) => void;
  onSummarizeWorkspace: () => void;
  shortcuts: Shortcut[];
  onRemoveShortcut: (id: string) => void;
  onOpenAddShortcut: () => void;
  bookmarks: BookmarkEntry[];
}

const INTERNAL_PAGE_INFO: Record<
  InternalPageId,
  { icon: string; label: string; description: string }
> = {
  settings: {
    icon: "settings",
    label: "Settings",
    description: "Browser preferences & appearance",
  },
  history: {
    icon: "history",
    label: "History",
    description: "Previously visited pages",
  },
  bookmarks: {
    icon: "bookmarks",
    label: "Bookmarks",
    description: "Saved sites & folders",
  },
  downloads: {
    icon: "download",
    label: "Downloads",
    description: "Downloaded files",
  },
  pdf: {
    icon: "picture_as_pdf",
    label: "PDF",
    description: "In-app PDF document",
  },
};

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function getTabUrl(tab: Tab): string {
  return tab.url || tab.initialUrl || "";
}

function getTabTitle(tab: Tab): string {
  const trimmed = tab.title.trim();
  if (trimmed) return trimmed;
  if (tab.internalPage) return INTERNAL_PAGE_INFO[tab.internalPage].label;
  const url = getTabUrl(tab);
  return url ? hostnameOf(url) : "Untitled tab";
}

function getTabSubtitle(tab: Tab): string {
  if (tab.internalPage === "pdf") {
    const fileName = tab.pdfPath?.replace(/^.*[\\/]/, "").trim();
    return fileName || INTERNAL_PAGE_INFO.pdf.description;
  }
  if (tab.internalPage) {
    return INTERNAL_PAGE_INFO[tab.internalPage].description;
  }
  const raw = getTabUrl(tab);
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.replace(/^www\./, "");
    const path = parsed.pathname && parsed.pathname !== "/" ? parsed.pathname.replace(/\/$/, "") : "";
    return `${host}${path}`;
  } catch {
    return raw;
  }
}

function CardPreviewWireframe({ variant, color }: { variant: number; color: string }) {
  const accentSoft = `${color}1c`;
  const accentLine = `${color}3d`;

  if (variant === 1) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-3 bottom-2.5 flex flex-col gap-1.5"
      >
        <div className="grid grid-cols-3 gap-1.5">
          <div
            className="h-6 rounded-sm border border-outline-subtle/40"
            style={{ backgroundColor: accentSoft }}
          />
          <div className="h-6 rounded-sm bg-on-surface/[0.045] border border-outline-subtle/40" />
          <div className="h-6 rounded-sm bg-on-surface/[0.045] border border-outline-subtle/40" />
        </div>
        <div className="flex items-center gap-1.5">
          <div
            className="h-1.5 w-10 rounded-full"
            style={{ backgroundColor: accentLine }}
          />
          <div className="h-1.5 flex-1 rounded-full bg-on-surface/[0.06]" />
        </div>
      </div>
    );
  }

  if (variant === 2) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-3 bottom-2.5 flex items-end gap-2"
      >
        <div className="w-8 flex flex-col gap-1 pb-0.5">
          <div className="h-1.5 w-full rounded-full bg-on-surface/[0.08]" />
          <div className="h-1.5 w-5/6 rounded-full bg-on-surface/[0.05]" />
          <div className="h-1.5 w-4/6 rounded-full bg-on-surface/[0.05]" />
        </div>
        <div
          className="flex-1 h-8 rounded-sm border border-outline-subtle/40 p-1.5 flex items-end gap-1"
          style={{ backgroundColor: `${color}0f` }}
        >
          <div className="w-2 h-2.5 rounded-sm bg-on-surface/[0.08]" />
          <div
            className="w-2 h-4 rounded-sm"
            style={{ backgroundColor: accentLine }}
          />
          <div className="w-2 h-3 rounded-sm bg-on-surface/[0.08]" />
          <div
            className="w-2 h-5 rounded-sm"
            style={{ backgroundColor: `${color}52` }}
          />
          <div className="w-2 h-3.5 rounded-sm bg-on-surface/[0.08]" />
          <div className="flex-1" />
        </div>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-3 bottom-2.5 flex items-end gap-2.5"
    >
      <div className="flex-1 flex flex-col gap-1.5 pb-0.5">
        <div
          className="h-1.5 w-14 rounded-full"
          style={{ backgroundColor: accentLine }}
        />
        <div className="h-1.5 w-full rounded-full bg-on-surface/[0.07]" />
        <div className="h-1.5 w-4/5 rounded-full bg-on-surface/[0.05]" />
      </div>
      <div
        className="w-12 h-8 rounded-sm border border-outline-subtle/40 shrink-0"
        style={{ backgroundColor: accentSoft }}
      />
    </div>
  );
}

export function WorkspaceOverview({
  activeWorkspace,
  workspaceTabs,
  folders,
  query,
  onQueryChange,
  homeSearchInputRef,
  searchEngineId,
  onSearchEngineChange,
  isDark,
  onSearch,
  onAskAI,
  onNavigate,
  onSelectTab,
  onCloseTab,
  onTogglePinTab,
  onEditWorkspace,
  onSummarizeWorkspace,
  shortcuts,
  onRemoveShortcut,
  onOpenAddShortcut,
  bookmarks,
}: WorkspaceOverviewProps) {
  const activeTabs = useMemo(
    () => workspaceTabs.filter((t) => !t.closing),
    [workspaceTabs],
  );

  const openContentTabs = useMemo(
    () => activeTabs.filter((t) => Boolean(t.initialUrl || t.internalPage)),
    [activeTabs],
  );

  const webTabCount = useMemo(
    () => activeTabs.filter((t) => Boolean(t.initialUrl && !t.internalPage)).length,
    [activeTabs],
  );

  const folderById = useMemo(() => {
    const map = new Map<string, TabFolder>();
    for (const folder of folders) {
      map.set(folder.id, folder);
    }
    return map;
  }, [folders]);

  function handleCardKeyDown(e: KeyboardEvent<HTMLDivElement>, tabId: number) {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelectTab(tabId);
    }
  }

  return (
    <main className="flex-1 min-w-0 flex flex-col min-h-0 bg-surface overflow-hidden">
      {/* Top Workspace Header Bar */}
      <header className="w-full px-6 py-3 border-b border-outline-subtle/60 flex items-center justify-between gap-4 shrink-0 bg-surface">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{
              backgroundColor: activeWorkspace.color,
              boxShadow: `0 0 10px ${activeWorkspace.color}66`,
            }}
            aria-hidden="true"
          />
          <span className="font-title text-[14px] leading-5 font-medium tracking-[-0.01em] text-on-surface truncate">
            {activeWorkspace.name} Workspace
          </span>
          <span className="font-body text-body-sm text-on-surface-variant tabular-nums shrink-0">
            · {activeTabs.length} {activeTabs.length === 1 ? "tab" : "tabs"}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 bg-surface-container-low border border-outline-subtle/70 rounded-full px-2.5 py-0.5 text-[11px] font-label text-on-surface-variant">
            <span
              className={`w-1.5 h-1.5 rounded-full ${isDark ? "bg-emerald-400" : "bg-emerald-500"}`}
              aria-hidden="true"
            />
            Active
          </span>

          {activeWorkspace.isolatedSession && (
            <span
              title="Separate cookies and logins for this workspace"
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-surface-container-low border border-outline-subtle/70 text-[11px] font-label text-on-surface-variant"
            >
              <span className="material-symbols-outlined text-[13px] text-primary" aria-hidden="true">shield_person</span>
              Isolated
            </span>
          )}

          {webTabCount >= 2 && (
            <button
              type="button"
              onClick={onSummarizeWorkspace}
              className="tactile-press inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container border border-outline-subtle/70 hover:border-outline-focus/40 font-label text-[12px] text-on-surface-variant hover:text-on-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
            >
              <span
                className="material-symbols-outlined text-[14px] text-primary"
                aria-hidden="true"
              >
                auto_awesome
              </span>
              <span>Summarize</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onEditWorkspace(activeWorkspace)}
            title="Edit workspace"
            aria-label="Edit workspace"
            className="tactile-press w-7 h-7 rounded-lg inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high border border-transparent hover:border-outline-subtle/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              tune
            </span>
          </button>
        </div>
      </header>

      {/* Scrollable Workspace Overview Canvas */}
      <div className="ws-view-fade flex-1 overflow-y-auto px-6 py-8 flex flex-col items-center relative">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[340px]"
          style={{
            background: `radial-gradient(640px 260px at 50% 0%, ${activeWorkspace.color}14, transparent 72%)`,
          }}
        />

        <div className="relative z-10 w-full max-w-4xl flex flex-col gap-8 my-auto">
          {/* Centered Search / Ask AI Bar */}
          <div className="w-full max-w-2xl mx-auto">
            <HomeSearchComposer
              query={query}
              onQueryChange={onQueryChange}
              inputRef={homeSearchInputRef}
              searchEngineId={searchEngineId}
              onSearchEngineChange={onSearchEngineChange}
              isDark={isDark}
              onSearch={onSearch}
              onAskAI={onAskAI}
            />
          </div>

          {/* Open Tabs Visual Cards Grid */}
          {openContentTabs.length === 0 ? (
            <section aria-label="Workspace ready" className="w-full">
              <div className="rounded-xl bg-surface-container-low/70 border border-outline-subtle/70 px-6 py-8 flex flex-col items-center justify-center text-center gap-3">
                <div
                  className="w-11 h-11 rounded-full flex items-center justify-center border border-outline-subtle/60"
                  style={{
                    backgroundColor: `${activeWorkspace.color}18`,
                    color: activeWorkspace.color,
                  }}
                >
                  <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                    {activeWorkspace.icon}
                  </span>
                </div>
                <div className="flex flex-col gap-1 max-w-md">
                  <h2 className="font-title text-[14px] leading-5 font-medium tracking-[-0.01em] text-on-surface">
                    Your {activeWorkspace.name} workspace is ready
                  </h2>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    Search above or open a site to see live tab previews here
                  </p>
                </div>
              </div>
            </section>
          ) : (
            <section aria-labelledby="open-tabs-heading" className="flex flex-col gap-3">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <h2
                    id="open-tabs-heading"
                    className="font-label text-label-md text-neutral-90"
                  >
                    Open Tabs
                  </h2>
                  <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-surface-container-low border border-outline-subtle/70 font-label text-[11px] text-on-surface-variant tabular-nums">
                    {openContentTabs.length}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {openContentTabs.map((tab, idx) => {
                  const tabTitle = getTabTitle(tab);
                  const tabUrl = getTabUrl(tab);
                  const tabSubtitle = getTabSubtitle(tab);
                  const folder = tab.folderId ? folderById.get(tab.folderId) : undefined;
                  const internalInfo = tab.internalPage
                    ? INTERNAL_PAGE_INFO[tab.internalPage]
                    : undefined;
                  const pillLabel = folder
                    ? folder.name
                    : tab.pinned
                      ? "Pinned"
                      : internalInfo
                        ? internalInfo.label
                        : hostnameOf(tabUrl);

                  return (
                    <div
                      key={tab.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectTab(tab.id)}
                      onKeyDown={(e) => handleCardKeyDown(e, tab.id)}
                      style={{ animationDelay: `${Math.min(idx * 40, 240)}ms` }}
                      className="ws-card-enter tactile-press group relative rounded-xl bg-surface-container-low/85 hover:bg-surface-container border border-outline-subtle/80 hover:border-outline-focus/45 p-3.5 flex flex-col gap-3 text-left cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                    >
                      {/* Visual Preview Box */}
                      <div className="h-28 w-full rounded-lg bg-surface border border-outline-subtle/60 relative overflow-hidden p-3 flex flex-col justify-between">
                        {tab.thumbnail ? (
                          <>
                            <img
                              src={tab.thumbnail}
                              alt=""
                              className="absolute inset-0 w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
                            />
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/20"
                            />
                          </>
                        ) : (
                          <>
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-x-0 top-0 h-10"
                              style={{
                                background: `linear-gradient(180deg, ${activeWorkspace.color}14 0%, transparent 100%)`,
                              }}
                            />

                            <CardPreviewWireframe
                              variant={tab.id % 3}
                              color={activeWorkspace.color}
                            />
                          </>
                        )}

                        <div className="relative z-10 flex items-start justify-between gap-2">
                          <span className="w-7 h-7 rounded-md bg-surface-container border border-outline-subtle flex items-center justify-center shrink-0">
                            {tab.loading ? (
                              <span
                                className="material-symbols-outlined text-[15px] text-primary is-spinning"
                                aria-hidden="true"
                              >
                                progress_activity
                              </span>
                            ) : internalInfo ? (
                              <span
                                className="material-symbols-outlined text-[15px]"
                                style={{ color: activeWorkspace.color }}
                                aria-hidden="true"
                              >
                                {internalInfo.icon}
                              </span>
                            ) : (
                              <SiteFavicon
                                url={tabUrl}
                                favicon={tab.favicon}
                                className="w-4 h-4 rounded-sm object-contain"
                                iconClassName="text-[15px] text-on-surface-variant"
                              />
                            )}
                          </span>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onTogglePinTab(tab.id);
                              }}
                              aria-label={tab.pinned ? `Unpin ${tabTitle}` : `Pin ${tabTitle}`}
                              aria-pressed={Boolean(tab.pinned)}
                              title={tab.pinned ? "Unpin tab" : "Pin tab"}
                              className={`w-6 h-6 rounded-md inline-flex items-center justify-center border border-outline-subtle/70 bg-surface-container/90 backdrop-blur-sm text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                                tab.pinned
                                  ? "opacity-90"
                                  : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
                              }`}
                              style={
                                tab.pinned
                                  ? {
                                      color: activeWorkspace.color,
                                      borderColor: `${activeWorkspace.color}55`,
                                    }
                                  : undefined
                              }
                            >
                              <span
                                className="material-symbols-outlined text-[13px]"
                                aria-hidden="true"
                              >
                                keep
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onCloseTab(tab.id);
                              }}
                              aria-label={`Close ${tabTitle}`}
                              title="Close tab"
                              className="w-6 h-6 rounded-md inline-flex items-center justify-center border border-outline-subtle/70 bg-surface-container/90 backdrop-blur-sm text-on-surface-variant hover:text-red-400 hover:bg-surface-container-high opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                            >
                              <span
                                className="material-symbols-outlined text-[13px]"
                                aria-hidden="true"
                              >
                                close
                              </span>
                            </button>
                          </div>
                        </div>

                        {tab.loading && (
                          <div
                            aria-hidden="true"
                            className="absolute inset-x-0 bottom-0 h-[2px] bg-transparent overflow-hidden"
                          >
                            <div className="loading-sweep-bar h-full w-2/5" />
                          </div>
                        )}
                      </div>

                      {/* Card Meta */}
                      <div className="flex flex-col gap-1.5 min-w-0">
                        <h3 className="font-title text-[13.5px] leading-5 font-medium tracking-[-0.01em] text-on-surface truncate">
                          {tabTitle}
                        </h3>

                        <div className="flex items-center flex-wrap gap-1.5 min-w-0">
                          <span className="inline-flex max-w-full items-center gap-1 px-2 py-0.5 rounded-md bg-surface-container-high border border-outline-subtle/60 font-label text-[11px] text-on-surface-variant">
                            {folder ? (
                              <span
                                className="material-symbols-outlined text-[12px] shrink-0"
                                style={{ color: activeWorkspace.color }}
                                aria-hidden="true"
                              >
                                folder
                              </span>
                            ) : tab.pinned ? (
                              <span
                                className="material-symbols-outlined text-[12px] shrink-0"
                                style={{ color: activeWorkspace.color }}
                                aria-hidden="true"
                              >
                                keep
                              </span>
                            ) : null}
                            <span className="truncate">{pillLabel}</span>
                          </span>

                          {(tab.audible || tab.muted) && (
                            <span
                              title={tab.muted ? "Muted" : "Playing audio"}
                              className="inline-flex items-center justify-center px-1.5 py-0.5 rounded-md bg-surface-container-high border border-outline-subtle/60 text-on-surface-variant shrink-0"
                            >
                              <span
                                className="material-symbols-outlined text-[12px]"
                                aria-hidden="true"
                              >
                                {tab.muted ? "volume_off" : "volume_up"}
                              </span>
                            </span>
                          )}

                          {tab.sleeping && (
                            <span
                              title="Tab is sleeping to save memory"
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-surface-container-high border border-outline-subtle/60 font-label text-[11px] text-on-surface-variant shrink-0"
                            >
                              <span
                                className="material-symbols-outlined text-[12px]"
                                aria-hidden="true"
                              >
                                bedtime
                              </span>
                              <span>Sleeping</span>
                            </span>
                          )}
                        </div>

                        {tabSubtitle && (
                          <p className="font-body text-body-sm text-on-surface-variant truncate">
                            {tabSubtitle}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Quick Access Shortcuts */}
          <section aria-labelledby="quick-access-heading" className="flex flex-col gap-3">
            <div className="flex items-center justify-between px-1">
              <h2
                id="quick-access-heading"
                className="font-label text-label-md text-neutral-90"
              >
                Quick Access
              </h2>
            </div>
            <ShortcutsGrid
              shortcuts={shortcuts}
              onNavigate={onNavigate}
              onRemove={onRemoveShortcut}
              onOpenAdd={onOpenAddShortcut}
            />
          </section>

          {/* Continue Browsing */}
          {bookmarks.length > 0 && (
            <section aria-labelledby="continue-browsing-heading" className="flex flex-col gap-3">
              <div className="flex items-center justify-between px-1">
                <h2
                  id="continue-browsing-heading"
                  className="font-label text-label-md text-neutral-90"
                >
                  Continue Browsing
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-stretch">
                {bookmarks.slice(0, 3).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onNavigate(b.url)}
                    title={b.url}
                    className="tactile-press group glass-tile h-full rounded-lg p-gutter-md flex items-center gap-gutter-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus text-left"
                  >
                    <span className="w-9 h-9 rounded-md bg-surface-container border border-outline-subtle flex items-center justify-center shrink-0 text-on-surface">
                      <SiteFavicon
                        url={b.url}
                        favicon={b.favicon}
                        className="w-4 h-4 rounded-sm object-contain"
                        iconClassName="text-[16px]"
                      />
                    </span>
                    <span className="min-w-0 flex-1 flex flex-col gap-gutter-xs">
                      <span className="font-title text-[13.5px] leading-5 font-medium tracking-[-0.01em] text-on-surface truncate">
                        {b.title}
                      </span>
                      <span className="font-body text-body-sm text-on-surface-variant truncate">
                        {hostnameOf(b.url)}
                      </span>
                    </span>
                    <span
                      className="material-symbols-outlined text-[16px] text-on-surface-variant opacity-0 group-hover:opacity-100 transition-opacity duration-hover-shift shrink-0"
                      aria-hidden="true"
                    >
                      arrow_outward
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
