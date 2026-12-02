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

  return (
    <div className="navigation-bar">
      <div className="nav-arrows">
        <button
          className="nav-arrow-btn"
          title="Back (Alt+Left)"
          aria-label="Back"
          onClick={onBack}
          disabled={!canGoBack}
        >
          <i className="fa-solid fa-arrow-left"></i>
        </button>
        <button
          className="nav-arrow-btn"
          title="Forward (Alt+Right)"
          aria-label="Forward"
          onClick={onForward}
          disabled={!canGoForward}
        >
          <i className="fa-solid fa-arrow-right"></i>
        </button>
        <button
          className={`nav-arrow-btn ${activeTab?.loading ? "is-loading" : ""}`}
          title={activeTab?.loading ? "Stop loading (Esc)" : "Reload (Ctrl+R)"}
          aria-label={activeTab?.loading ? "Stop loading" : "Reload"}
          onClick={activeTab?.loading ? onStop : onReload}
        >
          {activeTab?.loading ? (
            <span className="reload-ring-spinner" aria-hidden="true"></span>
          ) : (
            <i className="fa-solid fa-rotate-right"></i>
          )}
        </button>
      </div>

      <form
        ref={formRef}
        className="address-bar-form"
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
        <i className={`fa-solid ${activeTab?.url?.startsWith("https://") ? "fa-lock" : "fa-globe"} address-lock`}></i>
        <input
          ref={addressInputRef}
          type="text"
          className="address-input"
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
          placeholder="Search or enter address"
        />
        {/* Page-aware "Ask AI" is only offered when a real page is open. On a
            new tab the "Ask AI" sparkle button in the search bar opens the
            AI chat sidebar instead. */}
        {activeTab?.url && (
          <button
            type="button"
            className={`address-ai-btn ${aiOpen ? "active" : ""}`}
            title={aiOpen ? "Hide AI Assistant" : "Show AI Assistant"}
            aria-pressed={aiOpen}
            onClick={() => {
              closeSuggestions();
              setAiOpen((open) => !open);
            }}
          >
            <i className="fa-solid fa-wand-magic-sparkles"></i> Ask AI
          </button>
        )}

        {showSuggestions && (
          <div
            className="address-suggestions"
            id="address-suggestions"
            role="listbox"
            aria-label="Address suggestions"
          >
            {suggestions.map((suggestion, index) => (
              <button
                key={suggestion.id}
                type="button"
                role="option"
                aria-selected={index === highlightedIndex}
                className={`address-suggestion ${index === highlightedIndex ? "is-highlighted" : ""}`}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setHighlightedIndex(index)}
                onClick={() => chooseSuggestion(suggestion)}
              >
                <span className="address-suggestion-icon" aria-hidden="true">
                  <i className={suggestion.icon}></i>
                  {suggestion.favicon && (
                    <img
                      className="address-suggestion-favicon"
                      src={suggestion.favicon}
                      alt=""
                      onError={(event) => {
                        event.currentTarget.style.display = "none";
                      }}
                    />
                  )}
                </span>
                <span className="address-suggestion-text">
                  <span className="address-suggestion-title">{suggestion.title}</span>
                  <span className="address-suggestion-subtitle">{suggestion.subtitle}</span>
                </span>
                {suggestion.kind === "url" && (
                  <span className="address-suggestion-kind">Open</span>
                )}
                {suggestion.kind === "search" && (
                  <span className="address-suggestion-kind">Search</span>
                )}
                {suggestion.kind === "bookmark" && (
                  <span className="address-suggestion-kind">Bookmark</span>
                )}
              </button>
            ))}
          </div>
        )}
      </form>

      <div className="browser-tools">
        {/* Bookmark this page — toggles a bookmark on the current page.
            It does NOT open the Bookmarks page (that's in the 3-dot menu
            below); the star's only job is save/un-save the current URL. */}
        <button
          type="button"
          className={`tool-btn ${isCurrentBookmarked ? "bookmarked-active" : ""}`}
          title={isCurrentBookmarked ? "Bookmarked (Click to remove)" : "Bookmark this page"}
          aria-label="Bookmark this page"
          aria-pressed={isCurrentBookmarked}
          onClick={onToggleBookmark}
        >
          <i className={isCurrentBookmarked ? "fa-solid fa-star text-gold" : "fa-regular fa-star"} aria-hidden="true"></i>
        </button>

        {/* History Button */}
        <button
          className="tool-btn"
          title="History (Visited pages & customize)"
          aria-label="History"
          onClick={onOpenHistory}
        >
          <i className="fa-solid fa-clock-rotate-left"></i>
        </button>

        {/* Downloads Button */}
        <button
          className="tool-btn downloads-btn"
          title="Downloads"
          aria-label="Downloads"
          onClick={onOpenDownloads}
        >
          <i className="fa-solid fa-download"></i>
          {downloadsActiveCount > 0 && (
            <span className="downloads-badge">{downloadsActiveCount}</span>
          )}
        </button>

        {/* 3-dot "more" menu: History / Bookmarks / Downloads / Settings */}
        <div className="more-menu-wrapper" ref={menuContainerRef}>
          <button
            type="button"
            className={`tool-btn ${menuOpen ? "active" : ""}`}
            title="More options"
            aria-label="More options"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            <i className="fa-solid fa-ellipsis-vertical" aria-hidden="true"></i>
          </button>

          {menuOpen && (
            <div className="more-dropdown-menu" role="menu">
              <button
                type="button"
                className="more-menu-item"
                role="menuitem"
                onClick={() => selectMenuItem(onOpenHistory)}
              >
                <i className="fa-solid fa-clock-rotate-left" aria-hidden="true"></i>
                <span>History</span>
              </button>

              <button
                type="button"
                className="more-menu-item"
                role="menuitem"
                onClick={() => selectMenuItem(onOpenBookmarks)}
              >
                <i className="fa-regular fa-bookmark" aria-hidden="true"></i>
                <span>Bookmarks</span>
              </button>

              <button
                type="button"
                className="more-menu-item"
                role="menuitem"
                onClick={() => selectMenuItem(onOpenDownloads)}
              >
                <i className="fa-solid fa-download" aria-hidden="true"></i>
                <span>Downloads</span>
              </button>

              <div className="more-menu-divider" />

              <button
                type="button"
                className="more-menu-item"
                role="menuitem"
                onClick={() => selectMenuItem(onOpenSettings)}
              >
                <i className="fa-solid fa-gear" aria-hidden="true"></i>
                <span>Settings</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
