import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent, RefObject } from "react";
import { SEARCH_ENGINES, type SearchEngineId } from "../../hooks/useSearchEngine";
import { AxiomAiIcon } from "../common/AxiomAiIcon";
import { ChromeIcon } from "../common/ChromeIcon";
import { SiteFavicon } from "../common/SiteFavicon";
import { detectSearchIntent, type SearchIntent } from "./detectSearchIntent";

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export interface SearchComposerTabItem {
  id: number;
  title: string;
  url: string;
  favicon?: string;
}

export interface SearchComposerBookmarkItem {
  id: string;
  title: string;
  url: string;
  favicon?: string;
}

export interface SearchComposerHistoryItem {
  title: string;
  url: string;
  visitedAt?: number;
  favicon?: string;
}

export interface SearchComposerCommandItem {
  id: string;
  label: string;
  icon?: string;
}

interface SuggestionRow {
  key: string;
  kind: "tab" | "history" | "bookmark" | "command" | "search" | "ask";
  title: string;
  subtitle?: string;
  badge?: string;
  rightLabel: string;
  icon?: string;
  url?: string;
  favicon?: string;
  onSelect: () => void;
}

export interface HomeSearchComposerProps {
  query: string;
  onQueryChange: (value: string) => void;
  inputRef: RefObject<HTMLInputElement | null>;
  searchEngineId: SearchEngineId;
  onSearchEngineChange?: (id: SearchEngineId) => void;
  isDark: boolean;
  onSearch: (query: string) => void;
  onAskAI: (prompt: string) => void;
  onNavigate?: (url: string) => void;
  openTabs?: SearchComposerTabItem[];
  activeTabId?: number;
  onSelectTab?: (tabId: number) => void;
  bookmarks?: SearchComposerBookmarkItem[];
  recentHistory?: SearchComposerHistoryItem[];
  commands?: SearchComposerCommandItem[];
  onRunCommand?: (commandId: string) => void;
  onFocusChange?: (focused: boolean) => void;
}

export function HomeSearchComposer({
  query,
  onQueryChange,
  inputRef,
  searchEngineId,
  onSearch,
  onAskAI,
  onNavigate,
  openTabs = [],
  activeTabId,
  onSelectTab,
  bookmarks = [],
  recentHistory = [],
  commands = [],
  onRunCommand,
  onFocusChange,
}: HomeSearchComposerProps) {
  const [isFocused, setIsFocused] = useState(false);
  const [intentOverride, setIntentOverride] = useState<"search" | "ask" | null>(null);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [webSuggestions, setWebSuggestions] = useState<Array<{ text: string; url?: string }>>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  const trimmed = query.trim();
  const hasQuery = trimmed.length > 0;
  const activeEngine = SEARCH_ENGINES[searchEngineId] ?? SEARCH_ENGINES.google;

  const detectedIntent = useMemo(() => detectSearchIntent(query), [query]);
  const resolvedIntent: SearchIntent =
    detectedIntent === "url" && !intentOverride
      ? "url"
      : (intentOverride ?? detectedIntent);

  const navigateTarget = onNavigate ?? onSearch;
  const shouldFetchWeb = isFocused && hasQuery && resolvedIntent !== "url";

  useEffect(() => {
    if (!shouldFetchWeb) return;
    const api = window.electronAPI?.getSearchSuggestions;
    if (!api) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void api(trimmed)
        .then((items) => {
          if (cancelled || !Array.isArray(items)) return;
          const seen = new Set<string>();
          const next: Array<{ text: string; url?: string }> = [];
          for (const item of items) {
            const text = typeof item?.text === "string" ? item.text.trim() : "";
            if (!text) continue;
            const norm = text.toLowerCase();
            if (seen.has(norm)) continue;
            seen.add(norm);
            next.push({ text, url: item.url });
            if (next.length >= 4) break;
          }
          setWebSuggestions(next);
        })
        .catch(() => {
          if (!cancelled) setWebSuggestions([]);
        });
    }, 130);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [shouldFetchWeb, trimmed]);

  const effectiveWebSuggestions = useMemo(
    () => (shouldFetchWeb ? webSuggestions : []),
    [shouldFetchWeb, webSuggestions],
  );

  const suggestions = useMemo<SuggestionRow[]>(() => {
    if (!hasQuery) return [];
    const needle = trimmed.toLowerCase();
    const rows: SuggestionRow[] = [];
    const seenUrls = new Set<string>();

    // Open tabs (up to 2, excluding active tab)
    let tabMatches = 0;
    for (const tab of openTabs) {
      if (tabMatches >= 2) break;
      if (activeTabId && tab.id === activeTabId) continue;
      const hay = `${tab.title} ${tab.url}`.toLowerCase();
      if (!hay.includes(needle)) continue;
      seenUrls.add(tab.url);
      tabMatches++;
      rows.push({
        key: `tab-${tab.id}`,
        kind: "tab",
        title: tab.title || hostOf(tab.url),
        badge: "Open Tab",
        rightLabel: "Switch ↵",
        url: tab.url,
        favicon: tab.favicon,
        onSelect: () => {
          onQueryChange("");
          onSelectTab?.(tab.id);
        },
      });
    }

    // History items (up to 2, deduped by URL)
    let historyMatches = 0;
    for (const item of recentHistory) {
      if (historyMatches >= 2) break;
      if (!item.url || seenUrls.has(item.url)) continue;
      const hay = `${item.title} ${item.url}`.toLowerCase();
      if (!hay.includes(needle)) continue;
      seenUrls.add(item.url);
      historyMatches++;
      rows.push({
        key: `history-${item.url}`,
        kind: "history",
        title: item.title || hostOf(item.url),
        rightLabel: "History",
        icon: "history",
        url: item.url,
        onSelect: () => {
          onQueryChange("");
          navigateTarget(item.url);
        },
      });
    }

    // Bookmarks (up to 2, deduped by URL)
    let bookmarkMatches = 0;
    for (const bm of bookmarks) {
      if (bookmarkMatches >= 2) break;
      if (!bm.url || seenUrls.has(bm.url)) continue;
      const hay = `${bm.title} ${bm.url}`.toLowerCase();
      if (!hay.includes(needle)) continue;
      seenUrls.add(bm.url);
      bookmarkMatches++;
      rows.push({
        key: `bookmark-${bm.id}`,
        kind: "bookmark",
        title: bm.title || hostOf(bm.url),
        rightLabel: "Bookmark",
        icon: "bookmarks",
        url: bm.url,
        onSelect: () => {
          onQueryChange("");
          navigateTarget(bm.url);
        },
      });
    }

    // Browser commands (up to 2)
    let commandMatches = 0;
    for (const cmd of commands) {
      if (commandMatches >= 2) break;
      if (!cmd.label.toLowerCase().includes(needle)) continue;
      commandMatches++;
      rows.push({
        key: `cmd-${cmd.id}`,
        kind: "command",
        title: cmd.label,
        rightLabel: "Command",
        icon: cmd.icon ?? "terminal",
        onSelect: () => {
          onQueryChange("");
          onRunCommand?.(cmd.id);
        },
      });
    }

    // Live web search suggestions (up to 4)
    const existingTitles = new Set(rows.map((r) => r.title.toLowerCase()));
    for (const item of effectiveWebSuggestions) {
      const norm = item.text.toLowerCase();
      if (existingTitles.has(norm)) continue;
      existingTitles.add(norm);
      rows.push({
        key: `web-${norm}`,
        kind: "search",
        title: item.text,
        rightLabel: activeEngine.name,
        icon: "search",
        url: item.url,
        onSelect: () => {
          onQueryChange("");
          if (item.url) {
            navigateTarget(item.url);
          } else {
            onSearch(item.text);
          }
        },
      });
    }

    // Always pin Ask Axiom as the last row
    rows.push({
      key: "ask-axiom",
      kind: "ask",
      title: "Ask Axiom",
      subtitle: `about "${trimmed}"`,
      rightLabel: "⇥",
      onSelect: () => {
        onAskAI(trimmed);
      },
    });

    return rows;
  }, [
    activeEngine.name,
    activeTabId,
    bookmarks,
    commands,
    effectiveWebSuggestions,
    hasQuery,
    navigateTarget,
    onAskAI,
    onQueryChange,
    onRunCommand,
    onSearch,
    onSelectTab,
    openTabs,
    recentHistory,
    trimmed,
  ]);

  const showSuggestions = isFocused && hasQuery && suggestions.length > 0;
  const askRowIndex = suggestions.length - 1;
  const highlightedIndex =
    activeIndex !== null && activeIndex >= 0 && activeIndex < suggestions.length
      ? activeIndex
      : resolvedIntent === "ask" && askRowIndex >= 0
        ? askRowIndex
        : null;

  function setFocusedState(next: boolean) {
    setIsFocused(next);
    onFocusChange?.(next);
  }

  function handleQueryInputChange(value: string) {
    onQueryChange(value);
    setActiveIndex(null);
    if (!value.trim()) {
      setIntentOverride(null);
    }
  }

  function executeResolvedIntent() {
    if (!hasQuery) return;
    if (resolvedIntent === "ask") {
      onAskAI(trimmed);
    } else if (resolvedIntent === "url") {
      navigateTarget(trimmed);
    } else {
      onSearch(trimmed);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!hasQuery) return;
    if (showSuggestions && highlightedIndex !== null && suggestions[highlightedIndex]) {
      suggestions[highlightedIndex].onSelect();
      return;
    }
    executeResolvedIntent();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Tab") {
      e.preventDefault();
      const next: "search" | "ask" = resolvedIntent === "ask" ? "search" : "ask";
      setIntentOverride(next);
      setActiveIndex(null);
      return;
    }

    if (e.key === "Escape") {
      setActiveIndex(null);
      setFocusedState(false);
      inputRef.current?.blur();
      return;
    }

    if (!showSuggestions) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => {
        const base = prev ?? highlightedIndex ?? -1;
        return (base + 1) % suggestions.length;
      });
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => {
        const base = prev ?? highlightedIndex ?? 0;
        return (base - 1 + suggestions.length) % suggestions.length;
      });
    }
  }

  const intentChipLabel =
    resolvedIntent === "url"
      ? "↵ Open"
      : resolvedIntent === "ask"
        ? "⇥ Ask Axiom"
        : "↵ Search";

  return (
    <section
      aria-label="Search or ask Axiom"
      className="search-group relative w-full flex flex-col items-center"
    >
      <div
        ref={containerRef}
        className="composer-frame relative z-10 w-full overflow-hidden"
      >
        <form
          role="search"
          onSubmit={handleSubmit}
          className="composer-shell w-full flex flex-col"
        >
          {/* Editorial input row */}
          <div className="flex items-center gap-3 px-5 py-4">
            {resolvedIntent === "ask" ? (
              <AxiomAiIcon size={20} className="text-primary shrink-0" />
            ) : (
              <ChromeIcon
                name="search"
                size={20}
                className="text-on-surface-variant shrink-0 transition-colors duration-150"
              />
            )}
            <input
              ref={inputRef}
              type="search"
              aria-label={
                resolvedIntent === "ask"
                  ? "Ask Axiom"
                  : resolvedIntent === "url"
                    ? "Open URL"
                    : `Search ${activeEngine.name} or ask Axiom`
              }
              placeholder="Search or ask…"
              autoComplete="off"
              value={query}
              onFocus={() => setFocusedState(true)}
              onBlur={() => {
                // Delay slightly so pointer clicks inside the suggestion list fire first.
                window.setTimeout(() => {
                  const active = document.activeElement;
                  if (containerRef.current && active && containerRef.current.contains(active)) {
                    return;
                  }
                  setFocusedState(false);
                }, 0);
              }}
              onChange={(e) => handleQueryInputChange(e.target.value)}
              onKeyDown={handleKeyDown}
              className="w-full min-w-0 bg-transparent border-0 p-0 font-editorial text-[22px] sm:text-[24px] leading-[1.3] tracking-[-0.015em] text-on-surface placeholder:text-on-surface-variant/75 caret-primary focus:ring-0 focus:outline-none"
            />

            <div className="flex items-center gap-2 shrink-0">
              {hasQuery && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    handleQueryInputChange("");
                    inputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="w-6 h-6 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors duration-150 shrink-0"
                >
                  <ChromeIcon name="close" size={14} />
                </button>
              )}

              <button
                type="submit"
                aria-label={
                  resolvedIntent === "ask"
                    ? "Ask Axiom"
                    : resolvedIntent === "url"
                      ? "Open URL"
                      : `Search ${activeEngine.name}`
                }
                disabled={!hasQuery}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-label text-label-sm whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                  hasQuery
                    ? resolvedIntent === "ask"
                      ? "bg-primary/15 text-primary hover:bg-primary/20 cursor-pointer"
                      : "bg-surface-container-high/80 text-on-surface hover:bg-surface-container-high cursor-pointer"
                    : "text-on-surface-variant/75 cursor-default"
                }`}
              >
                <span>{intentChipLabel}</span>
              </button>
            </div>
          </div>

          {/* Attached dynamic suggestion list (Variation B) */}
          {showSuggestions && (
            <div
              role="listbox"
              aria-label="Search suggestions"
              className="flex flex-col border-t border-outline-subtle/70"
            >
              {suggestions.map((row, idx) => {
                const isActive = highlightedIndex === idx;
                const isAskRow = row.kind === "ask";
                return (
                  <button
                    key={row.key}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      row.onSelect();
                    }}
                    className={`relative w-full flex items-center gap-3 px-5 py-2.5 text-left transition-colors duration-150 ${
                      isAskRow ? "border-t border-outline-subtle/70" : ""
                    } ${
                      isActive
                        ? "bg-surface-container-high/70"
                        : "hover:bg-surface-container-high/45"
                    }`}
                  >
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-0 bottom-0 w-[2px] bg-primary"
                      />
                    )}

                    <span className="w-4 h-4 flex items-center justify-center shrink-0">
                      {row.kind === "ask" ? (
                        <AxiomAiIcon size={16} className="text-primary shrink-0" />
                      ) : row.kind === "tab" && row.url ? (
                        <SiteFavicon
                          url={row.url}
                          favicon={row.favicon}
                          className="w-4 h-4 rounded-sm object-contain"
                          iconClassName="text-[15px] text-on-surface-variant"
                        />
                      ) : (
                        <ChromeIcon
                          name={row.icon ?? "grid_view"}
                          size={15}
                          className="text-on-surface-variant shrink-0"
                        />
                      )}
                    </span>

                    <span className="min-w-0 flex-1 flex items-center gap-2">
                      <span
                        className={`font-body text-body-sm truncate ${
                          isAskRow ? "text-on-surface font-medium" : "text-on-surface"
                        }`}
                      >
                        {row.title}
                      </span>
                      {row.subtitle && (
                        <span className="font-body text-body-sm text-on-surface-variant truncate">
                          {row.subtitle}
                        </span>
                      )}
                      {row.badge && (
                        <span className="px-1.5 py-0.5 rounded text-[11px] leading-none font-label text-on-surface-variant bg-surface-container-high border border-outline-subtle/70 shrink-0">
                          {row.badge}
                        </span>
                      )}
                    </span>

                    <span className="font-label text-[11px] text-on-surface-variant/80 shrink-0 tabular-nums">
                      {row.rightLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </form>
      </div>
    </section>
  );
}
