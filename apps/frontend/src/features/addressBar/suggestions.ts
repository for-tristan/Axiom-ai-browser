import { buildSearchUrl } from "../../hooks/useSearchEngine";
import type { SearchEngineId } from "../../hooks/useSearchEngine";
import type { HistoryEntry } from "../../hooks/useHistory";
import type { BookmarkEntry } from "../../hooks/useBookmarks";
import type { Shortcut } from "../../types/browser";

/**
 * Address-bar autocomplete.
 *
 * Everything is local: the browser's own history, bookmarks and shortcuts
 * are matched against what the user typed, plus one "search the web" row
 * and, when the input already looks like a URL, a direct "open" row.
 * Google's live autocomplete is added on top when it answers in time (the
 * request goes through the main process), so everything still works offline.
 */

/** One row from the search engine's live autocomplete. */
export interface SearchSuggestion {
  text: string;
  /** Set only when the engine marks the row as a site to open directly. */
  url?: string;
}

export type AddressSuggestionKind =
  | "url"
  | "search"
  | "web"
  | "tab"
  | "history"
  | "bookmark"
  | "shortcut";

export interface OpenTabSuggestion {
  id: string;
  title: string;
  url: string;
}

export interface AddressSuggestion {
  id: string;
  kind: AddressSuggestionKind;
  title: string;
  /** Secondary line (a URL). Search rows omit it, like Chrome's omnibox. */
  subtitle?: string;
  url: string;
  /** Set when kind === "tab" so the omnibox can switch straight to the tab. */
  tabId?: string;
  /** Small favicon shown instead of the fallback icon when available. */
  favicon?: string;
  /** Font Awesome class used when there is no favicon. */
  icon: string;
}

export interface BuildSuggestionsOptions {
  query: string;
  history: HistoryEntry[];
  bookmarks: BookmarkEntry[];
  shortcuts: Shortcut[];
  searchEngineId: SearchEngineId;
  /** Live autocomplete rows from the search engine (optional). */
  webSuggestions?: SearchSuggestion[];
  /** Currently open tabs for "Switch to tab" matches (optional). */
  openTabs?: OpenTabSuggestion[];
}

const AXIOM_INTERNAL_PAGES: Array<{
  id: string;
  title: string;
  url: string;
  description: string;
  icon: string;
}> = [
  {
    id: "workspaces",
    title: "Workspaces",
    url: "axiom://workspaces",
    description: "Manage browser workspaces",
    icon: "fa-solid fa-layer-group",
  },
  {
    id: "history",
    title: "History",
    url: "axiom://history",
    description: "Browse recently visited pages",
    icon: "fa-solid fa-clock-rotate-left",
  },
  {
    id: "bookmarks",
    title: "Bookmarks",
    url: "axiom://bookmarks",
    description: "Manage saved pages and folders",
    icon: "fa-solid fa-star",
  },
  {
    id: "downloads",
    title: "Downloads",
    url: "axiom://downloads",
    description: "View active and completed files",
    icon: "fa-solid fa-download",
  },
  {
    id: "settings",
    title: "Settings",
    url: "axiom://settings",
    description: "Configure browser preferences",
    icon: "fa-solid fa-gear",
  },
];

const MAX_RESULTS = 9;

/** Normalize user input into an absolute URL, or null when it is a query. */
export function urlFromInput(input: string): string | null {
  const value = input.trim();
  if (!value || /\s/.test(value)) return null;
  const withProtocol = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withProtocol);
    if (!url.hostname.includes(".") && url.hostname !== "localhost") {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
}

function normalizeKey(url: string): string {
  return url.trim().replace(/\/+$/, "").toLowerCase();
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Relevance score for a single field: 0 means no match. */
function scoreField(field: string, query: string): number {
  const value = field.toLowerCase();
  if (!value.includes(query)) return 0;
  if (value === query) return 120;
  if (value.startsWith(query)) return 100;
  if (value.includes(` ${query}`) || value.includes(`/${query}`) || value.includes(`.${query}`)) {
    return 70;
  }
  return 40;
}

function dedupeAndTrim(
  items: AddressSuggestion[],
  limit = MAX_RESULTS - 1,
): AddressSuggestion[] {
  const seen = new Set<string>();
  const result: AddressSuggestion[] = [];
  for (const item of items) {
    const key = normalizeKey(item.url);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
    if (result.length >= limit) break;
  }
  return result;
}

function emptyQuerySuggestions(
  options: BuildSuggestionsOptions,
): AddressSuggestion[] {
  const { history, bookmarks, shortcuts } = options;
  const items: AddressSuggestion[] = [];

  const recent = [...history].sort((a, b) => b.visitedAt - a.visitedAt);
  for (const entry of recent.slice(0, 5)) {
    items.push({
      id: `history-${entry.id}`,
      kind: "history",
      title: entry.title || hostnameOf(entry.url),
      subtitle: entry.url,
      url: entry.url,
      favicon: entry.favicon,
      icon: "fa-solid fa-clock-rotate-left",
    });
  }

  for (const bookmark of [...bookmarks].sort((a, b) => b.createdAt - a.createdAt)) {
    items.push({
      id: `bookmark-${bookmark.id}`,
      kind: "bookmark",
      title: bookmark.title || hostnameOf(bookmark.url),
      subtitle: bookmark.url,
      url: bookmark.url,
      favicon: bookmark.favicon,
      icon: "fa-solid fa-star",
    });
  }

  for (const shortcut of shortcuts) {
    items.push({
      id: `shortcut-${shortcut.id}`,
      kind: "shortcut",
      title: shortcut.name,
      subtitle: shortcut.url,
      url: shortcut.url,
      icon: shortcut.icon || "fa-solid fa-globe",
    });
  }

  return dedupeAndTrim(items);
}

export function buildAddressSuggestions(
  options: BuildSuggestionsOptions,
): AddressSuggestion[] {
  const {
    query,
    history,
    bookmarks,
    shortcuts,
    searchEngineId,
    webSuggestions,
    openTabs = [],
  } = options;
  const trimmed = query.trim();

  if (!trimmed) return emptyQuerySuggestions(options);

  const needle = trimmed.toLowerCase();
  const items: AddressSuggestion[] = [];

  const directUrl = urlFromInput(trimmed);
  if (directUrl) {
    items.push({
      id: "direct-url",
      kind: "url",
      title: trimmed,
      subtitle: directUrl,
      url: directUrl,
      icon: "fa-solid fa-arrow-right",
    });
  }

  // Match open tabs so users can jump straight to an existing tab.
  const tabMatches = openTabs
    .filter((tab) => Boolean(tab.url || tab.title))
    .map((tab) => ({
      tab,
      score: Math.max(
        scoreField(tab.title || "", needle),
        scoreField(tab.url || "", needle),
      ),
    }))
    .filter((match) => match.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  for (const { tab } of tabMatches) {
    items.push({
      id: `tab-${tab.id}`,
      kind: "tab",
      tabId: tab.id,
      title: tab.title || hostnameOf(tab.url) || "Untitled tab",
      subtitle: tab.url ? `Switch to tab · ${hostnameOf(tab.url)}` : "Switch to tab",
      url: tab.url,
      icon: "fa-solid fa-arrow-up-right-from-square",
    });
  }

  // Match built-in axiom:// internal pages.
  const internalMatches = AXIOM_INTERNAL_PAGES.map((page) => ({
    page,
    score: Math.max(
      scoreField(page.title, needle),
      scoreField(page.url, needle),
      scoreField(page.description, needle),
    ),
  }))
    .filter((match) => match.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  for (const { page } of internalMatches) {
    items.push({
      id: `internal-${page.id}`,
      kind: "url",
      title: page.title,
      subtitle: page.url,
      url: page.url,
      icon: page.icon,
    });
  }

  const bookmarkMatches = bookmarks
    .map((bookmark) => ({
      bookmark,
      score: Math.max(
        scoreField(bookmark.title, needle),
        scoreField(bookmark.url, needle),
      ),
    }))
    .filter((match) => match.score > 0)
    .sort((a, b) => b.score - a.score || b.bookmark.createdAt - a.bookmark.createdAt)
    .slice(0, 3);

  for (const { bookmark } of bookmarkMatches) {
    items.push({
      id: `bookmark-${bookmark.id}`,
      kind: "bookmark",
      title: bookmark.title || hostnameOf(bookmark.url),
      subtitle: bookmark.url,
      url: bookmark.url,
      favicon: bookmark.favicon,
      icon: "fa-solid fa-star",
    });
  }

  const historyMatches = history
    .map((entry) => ({
      entry,
      score: Math.max(scoreField(entry.title, needle), scoreField(entry.url, needle)),
    }))
    .filter((match) => match.score > 0)
    .sort((a, b) => b.score - a.score || b.entry.visitedAt - a.entry.visitedAt)
    .slice(0, 4);

  for (const { entry } of historyMatches) {
    items.push({
      id: `history-${entry.id}`,
      kind: "history",
      title: entry.title || hostnameOf(entry.url),
      subtitle: entry.url,
      url: entry.url,
      favicon: entry.favicon,
      icon: "fa-solid fa-clock-rotate-left",
    });
  }

  const shortcutMatches = shortcuts
    .map((shortcut) => ({
      shortcut,
      score: Math.max(scoreField(shortcut.name, needle), scoreField(shortcut.url, needle)),
    }))
    .filter((match) => match.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  for (const { shortcut } of shortcutMatches) {
    items.push({
      id: `shortcut-${shortcut.id}`,
      kind: "shortcut",
      title: shortcut.name,
      subtitle: shortcut.url,
      url: shortcut.url,
      icon: shortcut.icon || "fa-solid fa-globe",
    });
  }

  // Live autocomplete rows from the search engine. They come after the
  // user's own history/bookmarks so their data always wins, and they are
  // searched with the browser's current engine.
  const localResults = dedupeAndTrim(items, 5);
  // The engine's order is kept: it puts spelling corrections ("facebok" ->
  // "facebook") first, and those do not contain the typed text, so they
  // must not be filtered out by matching against the query.
  const webRows: AddressSuggestion[] = (webSuggestions ?? [])
    .filter((suggestion) => suggestion.text.trim().toLowerCase() !== needle)
    .slice(0, 5)
    .map((suggestion, index) => {
      const direct = suggestion.url ? urlFromInput(suggestion.url) : null;
      return direct
        ? {
            id: `web-${index}`,
            kind: "url" as const,
            title: hostnameOf(direct),
            subtitle: direct,
            url: direct,
            icon: "fa-solid fa-arrow-right",
          }
        : {
            id: `web-${index}`,
            kind: "web" as const,
            title: suggestion.text,
            url: buildSearchUrl(searchEngineId, suggestion.text),
            icon: "fa-solid fa-magnifying-glass",
          };
    });

  const results = dedupeAndTrim([...localResults, ...webRows]);
  results.push({
    id: "web-search",
    kind: "search",
    title: trimmed,
    url: buildSearchUrl(searchEngineId, trimmed),
    icon: "fa-solid fa-magnifying-glass",
  });
  return results;
}
