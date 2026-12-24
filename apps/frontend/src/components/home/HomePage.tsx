import type { RefObject } from "react";
import type { SearchEngineId } from "../../hooks/useSearchEngine";
import type { BookmarkEntry } from "../../hooks/useBookmarks";
import type { Shortcut, Workspace } from "../../types/browser";
import { HomeSearchComposer } from "../search/HomeSearchComposer";
import { ShortcutsGrid } from "../search/ShortcutsGrid";
import { SiteFavicon } from "../common/SiteFavicon";

export interface HomePageProps {
  activeWorkspace: Workspace;
  tabCount: number;
  query: string;
  onQueryChange: (q: string) => void;
  homeSearchInputRef: RefObject<HTMLInputElement | null>;
  searchEngineId: SearchEngineId;
  onSearchEngineChange: (id: SearchEngineId) => void;
  isDark: boolean;
  onSearch: (q: string) => void;
  onAskAI: (prompt: string) => void;
  onNavigate: (url: string) => void;
  shortcuts: Shortcut[];
  onRemoveShortcut: (id: string) => void;
  onOpenAddShortcut: () => void;
  bookmarks: BookmarkEntry[];
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning.";
  if (hour < 18) return "Good afternoon.";
  return "Good evening.";
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function HomePage({
  activeWorkspace,
  tabCount,
  query,
  onQueryChange,
  homeSearchInputRef,
  searchEngineId,
  onSearchEngineChange,
  isDark,
  onSearch,
  onAskAI,
  onNavigate,
  shortcuts,
  onRemoveShortcut,
  onOpenAddShortcut,
  bookmarks,
}: HomePageProps) {
  const continueItems = bookmarks.slice(0, 3);

  return (
    <main
      className="canvas-ambient ws-view-fade flex-1 min-w-0 flex flex-col items-center px-gutter-xl py-section-sm overflow-y-auto transition-all duration-300"
      style={{
        backgroundImage: `radial-gradient(640px 260px at 50% 0%, ${activeWorkspace.color}14, transparent 70%)`,
      }}
    >
      <div className="w-full max-w-3xl flex flex-col items-center gap-section-sm my-auto">
        {/* Workspace badge & greeting */}
        <header className="flex flex-col items-center text-center gap-gutter-md">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface-container/80 border border-outline-subtle/70 font-label text-label-sm text-on-surface-variant">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: activeWorkspace.color }}
              aria-hidden="true"
            />
            <span>
              {activeWorkspace.name} · {tabCount} {tabCount === 1 ? "tab" : "tabs"}
            </span>
          </div>
          <div className="flex flex-col gap-gutter-xs">
            <h1 className="font-display text-display-lg-mobile md:text-display-lg text-on-surface tracking-tight">
              {getGreeting()}
            </h1>
            <p className="font-body text-body-md text-on-surface-variant">
              What would you like to explore today?
            </p>
          </div>
        </header>

        {/* Search / Ask AI composer */}
        <div className="w-full">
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

        {/* Quick Access */}
        <section aria-labelledby="quick-access-heading" className="w-full flex flex-col gap-gutter-md">
          <h2 id="quick-access-heading" className="font-label text-label-md text-on-surface-variant">
            Quick Access
          </h2>
          <ShortcutsGrid
            shortcuts={shortcuts}
            onNavigate={onNavigate}
            onRemove={onRemoveShortcut}
            onOpenAdd={onOpenAddShortcut}
          />
        </section>

        {/* Continue Browsing */}
        {continueItems.length > 0 && (
          <section aria-labelledby="continue-browsing-heading" className="w-full flex flex-col gap-gutter-md">
            <h2 id="continue-browsing-heading" className="font-label text-label-md text-on-surface-variant">
              Continue Browsing
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
              {continueItems.map((bm) => (
                <button
                  key={bm.id}
                  type="button"
                  onClick={() => onNavigate(bm.url)}
                  className="glass-tile rounded-lg p-gutter-md flex items-center gap-gutter-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                >
                  <span className="w-9 h-9 rounded-md bg-surface-container border border-outline-subtle flex items-center justify-center shrink-0">
                    <SiteFavicon
                      url={bm.url}
                      favicon={bm.favicon}
                      className="w-4 h-4 rounded-sm object-contain"
                      iconClassName="text-[16px]"
                    />
                  </span>
                  <span className="min-w-0 flex-1 flex flex-col">
                    <span className="font-label text-label-md text-on-surface truncate">
                      {bm.title || hostOf(bm.url)}
                    </span>
                    <span className="font-body text-body-sm text-on-surface-variant truncate">
                      {hostOf(bm.url)}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
