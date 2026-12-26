import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import type { BookmarkEntry } from "../../hooks/useBookmarks";
import type { Shortcut, Workspace } from "../../types/browser";
import { AxiomAiIcon } from "../common/AxiomAiIcon";
import { SiteFavicon } from "../common/SiteFavicon";

export interface NewTabCommandBarProps {
  activeWorkspace: Workspace;
  openTabs: { id: number; title: string; url: string; favicon?: string }[];
  bookmarks: BookmarkEntry[];
  recentHistory?: { title: string; url: string; visitedAt?: number; favicon?: string }[];
  shortcuts: Shortcut[];
  onNavigate: (url: string) => void;
  onSelectTab: (tabId: number) => void;
  onAskAI: (prompt: string) => void;
  hasWallpaper?: boolean;
  bgIsDark?: boolean;
}

type CommandMode = "search" | "ai";

type SuggestionItem =
  | {
      kind: "tab";
      id: string;
      tabId: number;
      title: string;
      subtitle: string;
      url: string;
      favicon?: string;
      badge: string;
    }
  | {
      kind: "shortcut" | "bookmark" | "history";
      id: string;
      title: string;
      subtitle: string;
      url: string;
      favicon?: string;
      badge: string;
    };

const MAX_SUGGESTIONS = 8;

function normalizeUrlKey(url: string): string {
  return url.trim().replace(/\/+$/, "").toLowerCase();
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function NewTabCommandBar({
  activeWorkspace,
  openTabs,
  bookmarks,
  recentHistory = [],
  shortcuts,
  onNavigate,
  onSelectTab,
  onAskAI,
  hasWallpaper = false,
  bgIsDark = true,
}: NewTabCommandBarProps) {
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<CommandMode>("search");
  const [activeIndex, setActiveIndex] = useState(-1);

  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const suggestions = useMemo<SuggestionItem[]>(() => {
    if (mode === "ai") return [];

    const needle = query.trim().toLowerCase();
    const results: SuggestionItem[] = [];
    const seenUrls = new Set<string>();

    const matches = (title: string, url: string) => {
      if (!needle) return true;
      return `${title} ${url}`.toLowerCase().includes(needle);
    };

    // 1. Open Tabs
    for (const tab of openTabs) {
      if (results.length >= MAX_SUGGESTIONS) break;
      const title = tab.title || "New Tab";
      const url = tab.url || "";
      if (!url && title === "New Tab") continue;
      if (!matches(title, url)) continue;
      if (url) seenUrls.add(normalizeUrlKey(url));
      results.push({
        kind: "tab",
        id: `tab-${tab.id}`,
        tabId: tab.id,
        title,
        subtitle: url ? hostOf(url) : "Open tab",
        url,
        favicon: tab.favicon,
        badge: "Switch to tab",
      });
    }

    // 2. Shortcuts
    for (const sc of shortcuts) {
      if (results.length >= MAX_SUGGESTIONS) break;
      if (!matches(sc.name, sc.url)) continue;
      const key = normalizeUrlKey(sc.url);
      if (seenUrls.has(key)) continue;
      seenUrls.add(key);
      results.push({
        kind: "shortcut",
        id: `shortcut-${sc.id}`,
        title: sc.name,
        subtitle: hostOf(sc.url),
        url: sc.url,
        badge: "Shortcut",
      });
    }

    // 3. Bookmarks
    for (const bm of bookmarks) {
      if (results.length >= MAX_SUGGESTIONS) break;
      const title = bm.title || hostOf(bm.url);
      if (!matches(title, bm.url)) continue;
      const key = normalizeUrlKey(bm.url);
      if (seenUrls.has(key)) continue;
      seenUrls.add(key);
      results.push({
        kind: "bookmark",
        id: `bookmark-${bm.id}`,
        title,
        subtitle: hostOf(bm.url),
        url: bm.url,
        favicon: bm.favicon,
        badge: "Bookmark",
      });
    }

    // 4. Recent History
    const sortedHistory = [...recentHistory].sort(
      (a, b) => (b.visitedAt ?? 0) - (a.visitedAt ?? 0),
    );
    for (let i = 0; i < sortedHistory.length; i += 1) {
      if (results.length >= MAX_SUGGESTIONS) break;
      const item = sortedHistory[i];
      const title = item.title || hostOf(item.url);
      if (!matches(title, item.url)) continue;
      const key = normalizeUrlKey(item.url);
      if (seenUrls.has(key)) continue;
      seenUrls.add(key);
      results.push({
        kind: "history",
        id: `history-${i}-${key}`,
        title,
        subtitle: hostOf(item.url),
        url: item.url,
        favicon: item.favicon,
        badge: "History",
      });
    }

    return results.slice(0, MAX_SUGGESTIONS);
  }, [mode, query, openTabs, shortcuts, bookmarks, recentHistory]);

  const effectiveIndex =
    activeIndex >= 0 && activeIndex < suggestions.length ? activeIndex : -1;

  useEffect(() => {
    if (effectiveIndex >= 0) {
      itemRefs.current[effectiveIndex]?.scrollIntoView({ block: "nearest" });
    }
  }, [effectiveIndex]);

  function executeItem(item: SuggestionItem) {
    if (item.kind === "tab") {
      onSelectTab(item.tabId);
    } else {
      onNavigate(item.url);
    }
  }

  function handleSubmit() {
    const trimmed = query.trim();
    if (mode === "ai") {
      if (!trimmed) return;
      onAskAI(trimmed);
      setQuery("");
      return;
    }

    if (effectiveIndex >= 0 && suggestions[effectiveIndex]) {
      executeItem(suggestions[effectiveIndex]);
      return;
    }

    if (trimmed) {
      onNavigate(trimmed);
    }
  }

  function handleInputKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Tab") {
      e.preventDefault();
      setMode((prev) => (prev === "search" ? "ai" : "search"));
      setActiveIndex(-1);
      return;
    }

    if (e.key === "ArrowDown" && suggestions.length > 0) {
      e.preventDefault();
      setActiveIndex((prev) =>
        prev < suggestions.length - 1 ? prev + 1 : 0,
      );
      return;
    }

    if (e.key === "ArrowUp" && suggestions.length > 0) {
      e.preventDefault();
      setActiveIndex((prev) =>
        prev > 0 ? prev - 1 : suggestions.length - 1,
      );
      return;
    }

    if (e.key === "Escape") {
      if (effectiveIndex >= 0) {
        e.preventDefault();
        setActiveIndex(-1);
      } else if (query) {
        e.preventDefault();
        setQuery("");
      }
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      handleSubmit();
    }
  }

  const useLightBadge = hasWallpaper && bgIsDark;
  const useDarkBadgeOnWallpaper = hasWallpaper && !bgIsDark;

  return (
    <main
      className={`${hasWallpaper ? "" : "canvas-ambient "}ws-view-fade flex-1 min-w-0 flex flex-col items-center justify-center px-gutter-xl py-section-sm overflow-y-auto overflow-x-hidden transition-all duration-150`}
      style={{
        backgroundImage: hasWallpaper
          ? bgIsDark
            ? "linear-gradient(180deg, rgba(8, 10, 16, 0.54) 0%, rgba(8, 10, 16, 0.34) 48%, rgba(8, 10, 16, 0.62) 100%)"
            : "linear-gradient(180deg, rgba(255, 255, 255, 0.58) 0%, rgba(255, 255, 255, 0.36) 48%, rgba(255, 255, 255, 0.64) 100%)"
          : `radial-gradient(720px 320px at 50% 18%, ${activeWorkspace.color}1c, transparent 72%)`,
      }}
    >
      <div className="w-full max-w-2xl flex flex-col items-center gap-4 my-auto">
        {/* Workspace context pill */}
        <div
          className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border font-label text-label-sm transition-colors duration-150 ${
            useLightBadge
              ? "bg-black/45 backdrop-blur-md border-white/15 text-white/95 shadow-sm"
              : useDarkBadgeOnWallpaper
                ? "bg-white/70 backdrop-blur-md border-black/10 text-slate-900 shadow-sm"
                : "bg-surface-container/80 border-outline-subtle/70 text-on-surface-variant"
          }`}
        >
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: activeWorkspace.color }}
            aria-hidden="true"
          />
          <span>
            {activeWorkspace.name} · {openTabs.length}{" "}
            {openTabs.length === 1 ? "tab" : "tabs"}
          </span>
        </div>

        {/* Centered Command Surface */}
        <div className="w-full rounded-2xl bg-surface-container/95 backdrop-blur-xl border border-outline-subtle shadow-[0_22px_56px_-14px_rgba(0,0,0,0.32)] overflow-hidden transition-all duration-150">
          {/* Input Row */}
          <div className="flex items-center gap-3 px-4 py-3.5">
            {mode === "ai" ? (
              <AxiomAiIcon size={20} className="text-primary shrink-0" />
            ) : (
              <span
                className="material-symbols-outlined text-[20px] text-on-surface-variant shrink-0 transition-colors duration-150"
                aria-hidden="true"
              >
                search
              </span>
            )}

            <input
              ref={inputRef}
              type="text"
              autoFocus
              aria-label={mode === "ai" ? "Ask Axiom AI" : "Command bar search or URL"}
              placeholder="Search, enter a URL, or ask AI..."
              autoComplete="off"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(-1);
              }}
              onKeyDown={handleInputKeyDown}
              className="flex-1 min-w-0 bg-transparent border-0 p-0 font-body text-body-lg text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-0"
            />

            {query.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setActiveIndex(-1);
                  inputRef.current?.focus();
                }}
                aria-label="Clear input"
                className="w-6 h-6 rounded-full inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors duration-150 shrink-0"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  close
                </span>
              </button>
            )}

            {/* Mode Switcher: Search / Ask AI */}
            <div
              role="tablist"
              aria-label="Command mode"
              className="inline-flex items-center p-0.5 rounded-lg bg-surface-container-low border border-outline-subtle/80 shrink-0"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === "search"}
                onClick={() => {
                  setMode("search");
                  setActiveIndex(-1);
                  inputRef.current?.focus();
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-label text-label-sm transition-colors duration-150 ${
                  mode === "search"
                    ? "bg-surface-container-high text-on-surface shadow-sm"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                  travel_explore
                </span>
                <span>Search</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={mode === "ai"}
                onClick={() => {
                  setMode("ai");
                  setActiveIndex(-1);
                  inputRef.current?.focus();
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-label text-label-sm transition-colors duration-150 ${
                  mode === "ai"
                    ? "bg-primary text-on-primary shadow-sm"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                <AxiomAiIcon size={14} className="shrink-0" />
                <span>Ask AI</span>
              </button>
            </div>
          </div>

          {/* Suggestions / AI Prompt Panel */}
          {mode === "ai" ? (
            <div className="border-t border-outline-subtle/70 px-4 py-3 flex items-center justify-between gap-3 bg-surface-container-low/50">
              <div className="flex items-center gap-2.5 min-w-0">
                <AxiomAiIcon size={16} className="text-primary shrink-0" />
                <span className="font-body text-body-sm text-on-surface-variant truncate">
                  {query.trim()
                    ? `Ask Axiom AI: "${query.trim()}"`
                    : "Type a question or task for Axiom AI"}
                </span>
              </div>
              <button
                type="button"
                disabled={!query.trim()}
                onClick={handleSubmit}
                className="shrink-0 px-3 py-1.5 rounded-lg bg-primary text-on-primary font-label text-label-sm disabled:opacity-40 hover:opacity-90 transition-opacity duration-150"
              >
                Ask AI
              </button>
            </div>
          ) : (
            suggestions.length > 0 && (
              <div
                role="listbox"
                aria-label="Suggestions"
                className="border-t border-outline-subtle/70 py-1.5 max-h-[360px] overflow-y-auto"
              >
                {suggestions.map((item, idx) => {
                  const selected = idx === effectiveIndex;
                  return (
                    <button
                      key={item.id}
                      ref={(el) => {
                        itemRefs.current[idx] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => executeItem(item)}
                      className={`w-full px-4 py-2.5 flex items-center gap-3 text-left transition-colors duration-150 ${
                        selected
                          ? "bg-surface-container-high text-on-surface"
                          : "text-on-surface hover:bg-surface-container-low/80"
                      }`}
                    >
                      <span className="w-7 h-7 rounded-lg bg-surface-container-low border border-outline-subtle/60 flex items-center justify-center shrink-0">
                        {item.url ? (
                          <SiteFavicon
                            url={item.url}
                            favicon={item.favicon}
                            className="w-4 h-4 rounded-sm object-contain"
                          />
                        ) : (
                          <span
                            className="material-symbols-outlined text-[16px] text-on-surface-variant"
                            aria-hidden="true"
                          >
                            tab
                          </span>
                        )}
                      </span>

                      <div className="flex-1 min-w-0 flex flex-col">
                        <span className="font-body text-body-md text-on-surface truncate">
                          {item.title}
                        </span>
                        <span className="font-body text-body-sm text-on-surface-variant truncate">
                          {item.subtitle}
                        </span>
                      </div>

                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-md font-label text-label-sm transition-colors duration-150 ${
                          item.kind === "tab"
                            ? "bg-primary/15 text-primary"
                            : "bg-surface-container-low text-on-surface-variant"
                        }`}
                      >
                        {item.badge}
                      </span>
                    </button>
                  );
                })}
              </div>
            )
          )}
        </div>
      </div>
    </main>
  );
}

export default NewTabCommandBar;
