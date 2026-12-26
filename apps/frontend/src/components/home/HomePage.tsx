import { useEffect, useState, type RefObject } from "react";
import type { SearchEngineId } from "../../hooks/useSearchEngine";
import type { BookmarkEntry } from "../../hooks/useBookmarks";
import type { Shortcut, Workspace } from "../../types/browser";
import { HomeSearchComposer, type SearchComposerCommandItem, type SearchComposerTabItem } from "../search/HomeSearchComposer";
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
  recentHistory?: {
    title: string;
    url: string;
    visitedAt?: number;
    favicon?: string;
    thumbnail?: string;
  }[];
  hasWallpaper?: boolean;
  bgIsDark?: boolean;
  openTabs?: SearchComposerTabItem[];
  activeTabId?: number;
  onSelectTab?: (tabId: number) => void;
  commands?: SearchComposerCommandItem[];
  onRunCommand?: (commandId: string) => void;
}

interface ContinueItem {
  key: string;
  title: string;
  url: string;
  favicon?: string;
  thumbnail?: string;
}

const DOMAIN_TINT_PALETTE = [
  "#C2562F", // Terracotta
  "#8C8275", // Warm Stone
  "#6E7B58", // Olive
  "#B8863B", // Ochre
  "#5C7080", // Slate
  "#5A5550", // Ink
];

const DAILY_QUOTES = [
  "Quiet speed for deep work.",
  "Fewer surfaces, sharper focus.",
  "Clarity is the default state.",
  "Tools should stay out of the way.",
  "Calm interfaces invite longer thought.",
];

function formatClock(now: Date): string {
  return now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function getDailyQuote(now: Date): string {
  const start = new Date(now.getFullYear(), 0, 0);
  const day = Math.floor((now.getTime() - start.getTime()) / 86_400_000);
  return DAILY_QUOTES[Math.abs(day) % DAILY_QUOTES.length];
}

function getDomainTint(host: string): string {
  let hash = 0;
  for (let i = 0; i < host.length; i++) {
    hash = (hash * 31 + host.charCodeAt(i)) | 0;
  }
  return DOMAIN_TINT_PALETTE[Math.abs(hash) % DOMAIN_TINT_PALETTE.length];
}

function ContinueBrowsingCard({
  item,
  workspaceColor,
  onNavigate,
}: {
  item: ContinueItem;
  workspaceColor: string;
  onNavigate: (url: string) => void;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const host = hostOf(item.url);
  const domainTint = getDomainTint(host);
  const showThumbnail = Boolean(item.thumbnail && failedSrc !== item.thumbnail);

  return (
    <button
      type="button"
      onClick={() => onNavigate(item.url)}
      className="group glass-tile rounded-lg overflow-hidden flex flex-col text-left transition-all duration-hover-shift ease-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
    >
      {/* Top 16:9-ish preview area */}
      <div className="relative w-full h-24 overflow-hidden bg-surface-container-low border-b border-outline-subtle/70">
        {showThumbnail ? (
          <>
            <img
              src={item.thumbnail}
              alt=""
              loading="lazy"
              className="w-full h-full object-cover object-top transition-transform duration-hover-shift ease-hover-shift group-hover:scale-[1.03]"
              onError={() => setFailedSrc(item.thumbnail ?? null)}
            />
            <span
              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-black/15"
              aria-hidden="true"
            />
          </>
        ) : (
          <div
            className="relative w-full h-full flex flex-col"
            style={{
              backgroundImage: `radial-gradient(110% 85% at 15% 15%, ${domainTint}24, transparent 62%), radial-gradient(95% 80% at 88% 88%, ${workspaceColor}20, transparent 62%)`,
            }}
          >
            {/* Subtle mini browser chrome & content wireframe */}
            <div
              className="h-4 px-2.5 flex items-center gap-1.5 border-b border-outline-subtle/40 bg-surface-container/40"
              aria-hidden="true"
            >
              <span className="w-1 h-1 rounded-full bg-on-surface-variant/30" />
              <span className="w-1 h-1 rounded-full bg-on-surface-variant/25" />
              <span className="w-1 h-1 rounded-full bg-on-surface-variant/20" />
              <span className="ml-1 h-1.5 w-16 rounded-full bg-on-surface/10" />
            </div>
            <div className="px-3 pt-2.5 flex flex-col gap-1.5 opacity-70" aria-hidden="true">
              <span className="h-1.5 w-2/5 rounded-full bg-on-surface/10" />
              <span className="h-1 w-4/5 rounded-full bg-on-surface/[0.07]" />
              <span className="h-1 w-3/5 rounded-full bg-on-surface/[0.05]" />
            </div>
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="w-9 h-9 rounded-md bg-surface-container/90 backdrop-blur-sm border border-outline-subtle/80 shadow-sm flex items-center justify-center transition-transform duration-hover-shift ease-hover-shift group-hover:scale-105">
                <SiteFavicon
                  url={item.url}
                  favicon={item.favicon}
                  className="w-4 h-4 rounded-sm object-contain"
                  iconClassName="text-[18px] text-on-surface-variant"
                />
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom metadata row */}
      <div className="w-full px-gutter-md py-gutter-sm flex items-center gap-gutter-sm min-w-0">
        <span className="w-6 h-6 rounded-sm bg-surface-container border border-outline-subtle/80 flex items-center justify-center shrink-0">
          <SiteFavicon
            url={item.url}
            favicon={item.favicon}
            className="w-3.5 h-3.5 rounded-sm object-contain"
            iconClassName="text-[14px] text-on-surface-variant"
          />
        </span>
        <span className="min-w-0 flex-1 flex flex-col">
          <span className="font-label text-label-md text-on-surface truncate">
            {item.title || host}
          </span>
          <span className="font-body text-body-sm text-on-surface-variant truncate">
            {host}
          </span>
        </span>
      </div>
    </button>
  );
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
  recentHistory,
  hasWallpaper = false,
  bgIsDark = true,
  openTabs,
  activeTabId,
  onSelectTab,
  commands,
  onRunCommand,
}: HomePageProps) {
  const continueItems: ContinueItem[] =
    recentHistory && recentHistory.length > 0
      ? recentHistory.slice(0, 3).map((item, idx) => ({
          key: `${item.url}-${item.visitedAt ?? idx}`,
          title: item.title,
          url: item.url,
          favicon: item.favicon,
          thumbnail: item.thumbnail,
        }))
      : bookmarks.slice(0, 3).map((bm) => ({
          key: bm.id,
          title: bm.title,
          url: bm.url,
          favicon: bm.favicon,
        }));

  const [now, setNow] = useState<Date>(() => new Date());
  const [searchFocused, setSearchFocused] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const useLightText = hasWallpaper && bgIsDark;
  const useDarkTextOnWallpaper = hasWallpaper && !bgIsDark;

  const headingClass = useLightText
    ? "text-white"
    : useDarkTextOnWallpaper
      ? "text-slate-900"
      : "text-on-surface";

  const subtextClass = useLightText
    ? "text-white/90"
    : useDarkTextOnWallpaper
      ? "text-slate-800/90"
      : "text-on-surface-variant";

  const sectionHeadingClass = useLightText
    ? "text-white/90"
    : useDarkTextOnWallpaper
      ? "text-slate-900/90"
      : "text-on-surface-variant";

  const wallpaperHeadingShadow = useLightText
    ? { textShadow: "0 2px 18px rgba(0, 0, 0, 0.62), 0 1px 3px rgba(0, 0, 0, 0.78)" }
    : useDarkTextOnWallpaper
      ? { textShadow: "0 1px 14px rgba(255, 255, 255, 0.75)" }
      : undefined;

  const wallpaperSubtextShadow = useLightText
    ? { textShadow: "0 1px 12px rgba(0, 0, 0, 0.68), 0 1px 2px rgba(0, 0, 0, 0.82)" }
    : useDarkTextOnWallpaper
      ? { textShadow: "0 1px 10px rgba(255, 255, 255, 0.72)" }
      : undefined;

  const wallpaperSectionShadow = useLightText
    ? { textShadow: "0 1px 10px rgba(0, 0, 0, 0.72)" }
    : useDarkTextOnWallpaper
      ? { textShadow: "0 1px 8px rgba(255, 255, 255, 0.75)" }
      : undefined;

  return (
    <main
      className={`${hasWallpaper ? "" : "canvas-ambient "}ws-view-fade flex-1 min-w-0 flex flex-col items-center px-gutter-xl py-section-sm overflow-y-auto overflow-x-hidden transition-all duration-300`}
      style={{
        backgroundImage: hasWallpaper
          ? bgIsDark
            ? "linear-gradient(180deg, rgba(8, 10, 16, 0.52) 0%, rgba(8, 10, 16, 0.28) 44%, rgba(8, 10, 16, 0.58) 100%)"
            : "linear-gradient(180deg, rgba(255, 255, 255, 0.56) 0%, rgba(255, 255, 255, 0.34) 44%, rgba(255, 255, 255, 0.62) 100%)"
          : undefined,
      }}
    >
      <div className="w-full max-w-3xl flex flex-col items-center gap-section-sm my-auto">
        {/* Workspace badge & greeting */}
        <header
          className={`flex flex-col items-center text-center gap-gutter-md transition-opacity duration-150 ${
            searchFocused ? "opacity-55" : "opacity-100"
          }`}
        >
          <div
            className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border font-label text-label-sm ${
              useLightText
                ? "bg-black/45 backdrop-blur-md border-white/15 text-white/95 shadow-sm"
                : useDarkTextOnWallpaper
                  ? "bg-white/65 backdrop-blur-md border-black/10 text-slate-900 shadow-sm"
                  : "bg-surface-container/80 border-outline-subtle/70 text-on-surface-variant"
            }`}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: activeWorkspace.color }}
              aria-hidden="true"
            />
            <span>
              {activeWorkspace.name} · {tabCount} {tabCount === 1 ? "tab" : "tabs"}
            </span>
          </div>
          <div className="flex flex-col gap-gutter-xs items-center">
            <div
              className={`font-editorial font-medium tabular-nums text-[48px] md:text-[64px] leading-none tracking-[-0.03em] ${headingClass}`}
              style={wallpaperHeadingShadow}
              aria-live="off"
            >
              {formatClock(now)}
            </div>
            <h1
              className={`font-editorial font-normal text-[24px] leading-[1.2] md:text-[28px] tracking-[-0.02em] ${headingClass}`}
              style={wallpaperHeadingShadow}
            >
              {getGreeting()}
            </h1>
            <p
              className={`font-body text-body-sm ${subtextClass}`}
              style={wallpaperSubtextShadow}
            >
              {getDailyQuote(now)}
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
            onNavigate={onNavigate}
            openTabs={openTabs}
            activeTabId={activeTabId}
            onSelectTab={onSelectTab}
            bookmarks={bookmarks}
            recentHistory={recentHistory}
            commands={commands}
            onRunCommand={onRunCommand}
            onFocusChange={setSearchFocused}
          />
        </div>

        {/* Quick Access */}
        <section aria-labelledby="quick-access-heading" className="w-full flex flex-col gap-gutter-md">
          <h2
            id="quick-access-heading"
            className={`font-label text-label-md ${sectionHeadingClass}`}
            style={wallpaperSectionShadow}
          >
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
            <h2
              id="continue-browsing-heading"
              className={`font-label text-label-md ${sectionHeadingClass}`}
              style={wallpaperSectionShadow}
            >
              Continue Browsing
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
              {continueItems.map((item) => (
                <ContinueBrowsingCard
                  key={item.key}
                  item={item}
                  workspaceColor={activeWorkspace.color}
                  onNavigate={onNavigate}
                />
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
