import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, RefObject } from 'react';
import type { Shortcut, Tab } from '../../types/browser';
import type { HistoryEntry } from '../../hooks/useHistory';
import type { BookmarkEntry } from '../../hooks/useBookmarks';
import type { SearchEngineId } from '../../hooks/useSearchEngine';
import { buildAddressSuggestions } from '../../features/addressBar/suggestions';
import type { AddressSuggestion, SearchSuggestion } from '../../features/addressBar/suggestions';

interface NavigationBarProps {
  activeTab?: Tab;
  canGoBack: boolean;
  canGoForward: boolean;
  addressQuery: string;
  aiOpen: boolean;
  isCurrentBookmarked?: boolean;
  addressInputRef: RefObject<HTMLInputElement>;
  history: HistoryEntry[];
  bookmarks: BookmarkEntry[];
  shortcuts: Shortcut[];
  searchEngineId: SearchEngineId;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onStop: () => void;
  onAddressSearch: (text?: string) => void;
  setAddressQuery: (query: string) => void;
  setAiOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  onToggleBookmark: () => void;
  onOpenBookmarks: () => void;
  onOpenHistory: () => void;
  onOpenSettings: () => void;
  onOpenDownloads: () => void;
  downloadsActiveCount?: number;
}

export const NavigationBar: React.FC<NavigationBarProps> = ({
  activeTab,
  canGoBack,
  canGoForward,
  addressQuery,
  aiOpen,
  isCurrentBookmarked = false,
  addressInputRef,
  history,
  bookmarks,
  shortcuts,
  searchEngineId,
  onBack,
  onForward,
  onReload,
  onStop,
  onAddressSearch,
  setAddressQuery,
  setAiOpen,
  onToggleBookmark,
  onOpenBookmarks,
  onOpenHistory,
  onOpenSettings,
  onOpenDownloads,
  downloadsActiveCount = 0,
}) => {
  const formRef = useRef<HTMLFormElement>(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [webSuggestions, setWebSuggestions] = useState<SearchSuggestion[]>([]);

  // 3-dot "more" dropdown menu state.
  const [menuOpen, setMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  // Close the more-menu on outside click / Escape (mirrors the
  // suggestions-dropdown handler below, kept separate for clarity).
  useEffect(() => {
    if (!menuOpen) return;
    const handleOutsideClick = (e: globalThis.MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [menuOpen]);

  const selectMenuItem = (action: () => void) => {
    setMenuOpen(false);
    action();
  };

  // Live autocomplete, debounced. It is fetched by the Electron main process
  // (see main.js) because a renderer fetch to Google's suggestion endpoint
  // is blocked by CORS. When offline the request fails silently and the
  // purely local suggestions still work.
  useEffect(() => {
    const trimmed = addressQuery.trim();
    if (trimmed.length < 2) return;

    const api = window.electronAPI;
    if (!api?.getSearchSuggestions) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      api
        .getSearchSuggestions(trimmed)
        .then((items) => {
          if (!cancelled) setWebSuggestions(Array.isArray(items) ? items : []);
        })
        .catch(() => {
          if (!cancelled) setWebSuggestions([]);
        });
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [addressQuery]);

  const suggestions = useMemo(
    () =>
      buildAddressSuggestions({
        query: addressQuery,
        history,
        bookmarks,
        shortcuts,
        searchEngineId,
        webSuggestions,
      }),
    [addressQuery, history, bookmarks, shortcuts, searchEngineId, webSuggestions],
  );

  const showSuggestions = suggestionsOpen && suggestions.length > 0;

  // Close the list when the user clicks anywhere outside the address bar.
  useEffect(() => {
    if (!showSuggestions) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!formRef.current?.contains(event.target as Node)) {
        setSuggestionsOpen(false);
        setHighlightedIndex(-1);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [showSuggestions]);

  function closeSuggestions() {
    setSuggestionsOpen(false);
    setHighlightedIndex(-1);
  }

  function chooseSuggestion(suggestion: AddressSuggestion) {
    closeSuggestions();
    onAddressSearch(suggestion.url);
    addressInputRef.current?.blur();
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      if (!suggestions.length) return;
      event.preventDefault();
      setSuggestionsOpen(true);
      setHighlightedIndex((index) =>
        showSuggestions ? (index + 1) % suggestions.length : 0,
      );
      return;
    }

    if (event.key === 'ArrowUp') {
      if (!suggestions.length) return;
      event.preventDefault();
      setSuggestionsOpen(true);
      setHighlightedIndex((index) =>
        index <= 0 ? suggestions.length - 1 : index - 1,
      );
      return;
    }

    if (event.key === 'Enter') {
      if (showSuggestions && highlightedIndex >= 0) {
        event.preventDefault();
        chooseSuggestion(suggestions[highlightedIndex]);
      }
      return;
    }

    if (event.key === 'Escape') {
      event.stopPropagation();
      if (showSuggestions) {
        closeSuggestions();
        return;
      }
      setAddressQuery(activeTab?.url ?? '');
      event.currentTarget.blur();
      return;
    }

    if (event.key === 'Tab') closeSuggestions();
  }

  const navBtn =
    "nav-btn w-8 h-8 rounded-md inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-40 disabled:pointer-events-none";
  const toolBtn =
    "nav-btn w-8 h-8 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus relative";

  return (
    <nav
      aria-label="Browser navigation"
      className="w-full bg-surface-container-low border-b border-outline-subtle px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-md"
    >
      {/* Back / Forward / Reload(Stop) */}
      <div className="flex items-center gap-gutter-xs shrink-0">
        <button
          type="button"
          className={`nav-btn-back ${navBtn} ${canGoBack ? "text-on-surface-variant hover:text-on-surface" : "text-on-surface-variant/40"}`}
          title="Back (Alt+Left)"
          aria-label="Back"
          onClick={onBack}
          disabled={!canGoBack}
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
        </button>
        <button
          type="button"
          className={`nav-btn-forward ${navBtn} ${canGoForward ? "text-on-surface-variant hover:text-on-surface" : "text-on-surface-variant/40"}`}
          title="Forward (Alt+Right)"
          aria-label="Forward"
          onClick={onForward}
          disabled={!canGoForward}
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_forward</span>
        </button>
        <button
          type="button"
          className={`nav-btn-reload ${navBtn} ${activeTab?.loading ? "is-spinning" : ""} text-on-surface-variant hover:text-on-surface`}
          title={activeTab?.loading ? "Stop loading (Esc)" : "Reload (Ctrl+R)"}
          aria-label={activeTab?.loading ? "Stop loading" : "Reload page"}
          onClick={activeTab?.loading ? onStop : onReload}
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            {activeTab?.loading ? "close" : "refresh"}
          </span>
        </button>
      </div>

      {/* Address + search form */}
      <form
        ref={formRef}
        role="search"
        className="flex-1 max-w-2xl mx-auto flex items-center gap-gutter-sm px-gutter-md py-gutter-xs rounded-full bg-surface border border-outline-subtle hover:border-neutral-30 focus-within:border-outline-focus focus-within:ring-2 focus-within:ring-outline-focus/25 transition-colors duration-focus-glow"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (showSuggestions && highlightedIndex >= 0) {
            chooseSuggestion(suggestions[highlightedIndex]);
            return;
          }
          closeSuggestions();
          onAddressSearch();
        }}
      >
        <button
          type="button"
          title="Site security & permissions"
          aria-label="Site information"
          className="w-6 h-6 rounded-full inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors duration-hover-shift shrink-0"
          tabIndex={-1}
        >
          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
            {activeTab?.url?.startsWith("https://") ? "lock" : "public"}
          </span>
        </button>
        <input
          ref={addressInputRef}
          type="text"
          aria-label="Address and search bar"
          value={addressQuery}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showSuggestions}
          aria-controls={showSuggestions ? "address-suggestions" : undefined}
          onChange={(e) => {
            setAddressQuery(e.target.value);
            setWebSuggestions([]);
            setSuggestionsOpen(true);
            setHighlightedIndex(-1);
          }}
          onFocus={(e) => {
            setSuggestionsOpen(true);
            e.currentTarget.select();
          }}
          onKeyDown={handleInputKeyDown}
          placeholder="Search or enter website name"
          className="w-full bg-transparent border-0 p-0 font-body text-body-sm text-on-surface placeholder:text-on-surface-variant focus:ring-0 focus:outline-none"
        />
        {/* Bookmark this page — star lives in the address bar (design). */}
        <button
          type="button"
          title={isCurrentBookmarked ? "Bookmarked (Click to remove)" : "Bookmark this page (Ctrl+D)"}
          aria-label="Bookmark this page"
          aria-pressed={isCurrentBookmarked}
          onClick={() => { closeSuggestions(); onToggleBookmark(); }}
          className={`nav-btn w-6 h-6 rounded-full inline-flex items-center justify-center shrink-0 transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${isCurrentBookmarked ? "text-primary" : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"}`}
        >
          <span
            className={`material-symbols-outlined text-[16px] ${isCurrentBookmarked ? "is-popped" : ""}`}
            aria-hidden="true"
            style={isCurrentBookmarked ? { fontVariationSettings: "'FILL' 1" } : undefined}
          >
            star
          </span>
        </button>
        <kbd className="hidden md:inline-flex items-center px-gutter-xs rounded bg-surface-container-low border border-outline-subtle/70 font-mono text-mono-sm text-on-surface-variant shrink-0">⌘L</kbd>

        {showSuggestions && (
          <div
            id="address-suggestions"
            role="listbox"
            aria-label="Address suggestions"
            className="absolute left-0 right-0 top-full mt-gutter-xs rounded-lg bg-surface-container border border-outline-subtle shadow-[0_18px_46px_-12px_rgba(0,0,0,0.72)] py-gutter-xs overflow-hidden z-50"
          >
            {suggestions.map((suggestion, index) => (
              <button
                key={suggestion.id}
                type="button"
                role="option"
                aria-selected={index === highlightedIndex}
                className={`w-full flex items-center gap-gutter-md px-gutter-md py-gutter-sm text-left transition-colors duration-hover-shift ${index === highlightedIndex ? "bg-surface-container-high" : "hover:bg-surface-container-high/60"}`}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setHighlightedIndex(index)}
                onClick={() => chooseSuggestion(suggestion)}
              >
                <span className="w-5 h-5 shrink-0 inline-flex items-center justify-center text-on-surface-variant" aria-hidden="true">
                  <span className="material-symbols-outlined text-[18px]">{suggestion.icon?.startsWith("fa-") ? "link" : "link"}</span>
                </span>
                <span className="min-w-0 flex-1 flex flex-col">
                  <span className="font-body text-body-sm text-on-surface truncate">{suggestion.title}</span>
                  <span className="font-body text-body-sm text-on-surface-variant truncate">{suggestion.subtitle}</span>
                </span>
                {suggestion.kind === "url" && <span className="font-label text-label-sm text-on-surface-variant shrink-0">Open</span>}
                {suggestion.kind === "search" && <span className="font-label text-label-sm text-on-surface-variant shrink-0">Search</span>}
                {suggestion.kind === "bookmark" && <span className="font-label text-label-sm text-primary shrink-0">Bookmark</span>}
              </button>
            ))}
          </div>
        )}
      </form>

      {/* Right cluster: History / Downloads / Menu / AI Assistant */}
      <div className="flex items-center gap-gutter-xs shrink-0">
        <button type="button" title="History (Ctrl+H)" aria-label="History" className={toolBtn} onClick={onOpenHistory}>
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">history</span>
        </button>
        <button type="button" title="Downloads (Ctrl+J)" aria-label="Downloads" className={toolBtn} onClick={onOpenDownloads}>
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">download</span>
          {downloadsActiveCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-primary text-on-primary font-label text-label-sm flex items-center justify-center">
              {downloadsActiveCount}
            </span>
          )}
        </button>

        {/* 3-dot "more" menu: History / Bookmarks / Downloads / Settings */}
        <div className="relative" ref={menuContainerRef}>
          <button
            type="button"
            className={`${toolBtn} ${menuOpen ? "bg-surface-container text-on-surface" : ""}`}
            title="Main menu"
            aria-label="Main menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">more_horiz</span>
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full mt-gutter-xs w-[220px] rounded-lg bg-surface-container border border-outline-subtle shadow-[0_18px_46px_-12px_rgba(0,0,0,0.72)] py-gutter-xs z-50"
            >
              <button type="button" role="menuitem" className="w-full flex items-center gap-gutter-md px-gutter-md py-gutter-sm text-left font-label text-label-md text-on-surface hover:bg-surface-container-high transition-colors duration-hover-shift" onClick={() => selectMenuItem(onOpenHistory)}>
                <span className="material-symbols-outlined text-[18px] text-on-surface-variant" aria-hidden="true">history</span>
                <span>History</span>
              </button>
              <button type="button" role="menuitem" className="w-full flex items-center gap-gutter-md px-gutter-md py-gutter-sm text-left font-label text-label-md text-on-surface hover:bg-surface-container-high transition-colors duration-hover-shift" onClick={() => selectMenuItem(onOpenBookmarks)}>
                <span className="material-symbols-outlined text-[18px] text-on-surface-variant" aria-hidden="true">bookmark</span>
                <span>Bookmarks</span>
              </button>
              <button type="button" role="menuitem" className="w-full flex items-center gap-gutter-md px-gutter-md py-gutter-sm text-left font-label text-label-md text-on-surface hover:bg-surface-container-high transition-colors duration-hover-shift" onClick={() => selectMenuItem(onOpenDownloads)}>
                <span className="material-symbols-outlined text-[18px] text-on-surface-variant" aria-hidden="true">download</span>
                <span>Downloads</span>
              </button>
              <div className="my-gutter-xs h-px bg-outline-subtle" role="separator" />
              <button type="button" role="menuitem" className="w-full flex items-center gap-gutter-md px-gutter-md py-gutter-sm text-left font-label text-label-md text-on-surface hover:bg-surface-container-high transition-colors duration-hover-shift" onClick={() => selectMenuItem(onOpenSettings)}>
                <span className="material-symbols-outlined text-[18px] text-on-surface-variant" aria-hidden="true">settings</span>
                <span>Settings</span>
              </button>
            </div>
          )}
        </div>

        <div className="w-px h-4 bg-outline-subtle mx-gutter-xs" aria-hidden="true" />

        {/* AI Assistant — opens the chat sidebar (works on any tab). */}
        <button
          type="button"
          title={aiOpen ? "Hide AI Assistant" : "Open AI Assistant"}
          aria-label="Open AI Assistant"
          aria-pressed={aiOpen}
          onClick={() => setAiOpen((open) => !open)}
          className={`nav-ai-btn inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full border font-label text-label-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus transition-colors duration-hover-shift ${aiOpen ? "bg-accent-purple-soft/60 border-outline-focus text-on-surface" : "bg-surface-container border-outline-subtle text-on-surface hover:bg-accent-purple-soft/60"}`}
        >
          <span className="material-symbols-outlined text-primary text-[15px]" aria-hidden="true">auto_awesome</span>
          <span>AI Assistant</span>
        </button>
      </div>
    </nav>
  );
};
