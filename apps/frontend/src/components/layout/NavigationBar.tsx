import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, RefObject } from 'react';
import type { Shortcut, Tab } from '../../types/browser';
import type { HistoryEntry } from '../../hooks/useHistory';
import type { BookmarkEntry } from '../../hooks/useBookmarks';
import type { SearchEngineId } from '../../hooks/useSearchEngine';
import type { DownloadItem } from '../../hooks/useDownloads';
import { buildAddressSuggestions } from '../../features/addressBar/suggestions';
import type { AddressSuggestion, SearchSuggestion } from '../../features/addressBar/suggestions';
import { SiteFavicon } from '../common/SiteFavicon';
import { SiteInfoPopover } from '../common/SiteInfoPopover';
import { DownloadsPopover } from '../downloads/DownloadsPopover';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { AxiomAiIcon } from '../common/AxiomAiIcon';
import {
  BookmarkRibbonIcon,
  ClearSweepIcon,
  DownloadsCircleIcon,
  HistoryClockIcon,
  HomeHouseIcon,
  ReloadLoopIcon,
  ShieldPrivacyIcon,
  SplitViewIcon,
} from '../common/ToolbarIcons';

function splitUrlForDisplay(raw: string): { host: string; rest: string } | null {
  if (!/^https?:\/\//i.test(raw)) return null;
  try {
    const u = new URL(raw);
    const host = u.host.replace(/^www\./, "");
    const rest = `${u.pathname === "/" ? "" : u.pathname}${u.search}${u.hash}`;
    return { host, rest };
  } catch {
    return null;
  }
}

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
  openTabs?: { id: string; title: string; url: string }[];
  onSelectTab?: (tabId: string) => void;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onStop: () => void;
  onHome?: () => void;
  isOnHome?: boolean;
  onAddressSearch: (text?: string) => void;
  setAddressQuery: (query: string) => void;
  setAiOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  onToggleBookmark: () => void;
  onOpenBookmarks: () => void;
  onOpenHistory: () => void;
  onOpenSettings: () => void;
  onOpenDownloads: () => void;
  downloadsActiveCount?: number;
  downloads?: DownloadItem[];
  onOpenFile?: (path: string) => void;
  onShowInFolder?: (path: string) => void;
  onPauseDownload?: (id: string | number) => void;
  onCancelDownload?: (id: string | number) => void;
  bookmarksBarOpen?: boolean;
  onToggleBookmarksBar?: () => void;
  // Control center (main menu) actions — wired in App.tsx.
  onNewTab?: () => void;
  onNewWindow?: () => void;
  onNewIncognitoWindow?: () => void;
  onClearBrowsingData?: () => void;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  onZoomReset?: () => void;
  zoomLevel?: number;
  onPrint?: () => void;
  onFindInPage?: () => void;
  onOpenCommandPalette?: () => void;
  isSplitView?: boolean;
  onToggleSplitView?: () => void;
  isWorkspacesPage?: boolean;
  onOpenWorkspaces?: () => void;
  isReadingMode?: boolean;
  canReadingMode?: boolean;
  onToggleReadingMode?: () => void;
  unifiedTopBar?: boolean;
  sidebarCollapsed?: boolean;
  onToggleSidebarCollapse?: () => void;
  onSwitchToTopTabs?: () => void;
  workspaceColor?: string;
  workspaceName?: string;
  isIncognito?: boolean;
  isIsolatedWorkspace?: boolean;
  onClearWorkspaceSession?: () => void;
  isMaximized?: boolean;
  onAskCurrentPage?: (prompt: string) => void;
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
  openTabs = [],
  onSelectTab,
  onBack,
  onForward,
  onReload,
  onStop,
  onHome,
  isOnHome = false,
  onAddressSearch,
  setAddressQuery,
  setAiOpen,
  onToggleBookmark,
  onOpenBookmarks,
  onOpenHistory,
  onOpenSettings,
  onOpenDownloads,
  downloadsActiveCount = 0,
  downloads = [],
  onOpenFile,
  onShowInFolder,
  onPauseDownload,
  onCancelDownload,
  bookmarksBarOpen = false,
  onToggleBookmarksBar,
  onNewTab,
  onNewWindow,
  onNewIncognitoWindow,
  onClearBrowsingData,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  zoomLevel = 100,
  onPrint,
  onFindInPage,
  onOpenCommandPalette,
  isSplitView = false,
  onToggleSplitView,
  isWorkspacesPage = false,
  onOpenWorkspaces,
  isReadingMode = false,
  canReadingMode = false,
  onToggleReadingMode,
  unifiedTopBar = false,
  sidebarCollapsed = false,
  onToggleSidebarCollapse,
  onSwitchToTopTabs,
  workspaceName,
  isIncognito = false,
  isIsolatedWorkspace = false,
  onClearWorkspaceSession,
  isMaximized = false,
  onAskCurrentPage,
}) => {
  const formRef = useRef<HTMLFormElement>(null);
  const [addressFocused, setAddressFocused] = useState(false);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [siteInfoOpen, setSiteInfoOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [webSuggestions, setWebSuggestions] = useState<SearchSuggestion[]>([]);
  const [askPageMode, setAskPageMode] = useState(false);
  const [askPageQuery, setAskPageQuery] = useState("");
  const [prevAskTabContext, setPrevAskTabContext] = useState(() => ({
    id: activeTab?.id,
    url: activeTab?.url,
  }));

  if (
    prevAskTabContext.id !== activeTab?.id ||
    prevAskTabContext.url !== activeTab?.url
  ) {
    setPrevAskTabContext({ id: activeTab?.id, url: activeTab?.url });
    if (askPageMode) setAskPageMode(false);
    if (askPageQuery) setAskPageQuery("");
  }

  const canAskCurrentPage = Boolean(
    onAskCurrentPage &&
      !isOnHome &&
      (!activeTab?.internalPage || activeTab.internalPage === 'pdf') &&
      (activeTab?.url || activeTab?.internalPage === 'pdf'),
  );
  const isAskPageActive = askPageMode && canAskCurrentPage;

  const urlParts = !addressFocused && !isAskPageActive ? splitUrlForDisplay(addressQuery) : null;

  // 3-dot "more" dropdown menu state.
  const [menuOpen, setMenuOpen] = useState(false);
  const [downloadsOpen, setDownloadsOpen] = useState(false);
  const [clearDataConfirmOpen, setClearDataConfirmOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const downloadsBtnRef = useRef<HTMLButtonElement>(null);

  // Morphing Bento Grid ripple trigger state.
  const [wsRippleKey, setWsRippleKey] = useState(0);
  const wsRippleTimerRef = useRef<number | null>(null);
  const [wsRippleActive, setWsRippleActive] = useState(false);

  useEffect(() => {
    return () => {
      if (wsRippleTimerRef.current !== null) {
        window.clearTimeout(wsRippleTimerRef.current);
      }
    };
  }, []);

  const handleWorkspacesClick = () => {
    setWsRippleKey((k) => k + 1);
    setWsRippleActive(true);
    if (wsRippleTimerRef.current !== null) {
      window.clearTimeout(wsRippleTimerRef.current);
    }
    wsRippleTimerRef.current = window.setTimeout(() => {
      setWsRippleActive(false);
      wsRippleTimerRef.current = null;
    }, 420);
    onOpenWorkspaces?.();
  };

  // Close the more-menu on outside click / Escape / webview focus (window blur).
  useEffect(() => {
    if (!menuOpen) return;
    const handleOutsideClick = (e: globalThis.MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleFocusIn = (e: FocusEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleWindowBlur = () => setMenuOpen(false);
    const handleEsc = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("focusin", handleFocusIn);
    window.addEventListener("blur", handleWindowBlur);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("focusin", handleFocusIn);
      window.removeEventListener("blur", handleWindowBlur);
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
    if (isIncognito || trimmed.length < 2) {
      return;
    }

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
  }, [addressQuery, isIncognito]);

  const suggestions = useMemo(
    () =>
      buildAddressSuggestions({
        query: addressQuery,
        history,
        bookmarks,
        shortcuts,
        searchEngineId,
        webSuggestions: isIncognito ? [] : webSuggestions,
        openTabs,
      }),
    [addressQuery, history, bookmarks, shortcuts, searchEngineId, webSuggestions, isIncognito, openTabs],
  );

  const showSuggestions = !isAskPageActive && suggestionsOpen && suggestions.length > 0;

  // Close the list when the user clicks anywhere outside the address bar
  // or focuses a webview (which triggers window blur / focusin).
  useEffect(() => {
    if (!showSuggestions) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!formRef.current?.contains(event.target as Node)) {
        closeSuggestions();
      }
    };
    const handleFocusIn = (event: FocusEvent) => {
      if (!formRef.current?.contains(event.target as Node)) {
        closeSuggestions();
      }
    };
    const handleWindowBlur = () => closeSuggestions();
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('focusin', handleFocusIn);
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('focusin', handleFocusIn);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [showSuggestions]);

  function closeSuggestions() {
    setSuggestionsOpen(false);
    setHighlightedIndex(-1);
  }

  function chooseSuggestion(suggestion: AddressSuggestion) {
    closeSuggestions();
    if (suggestion.kind === "tab" && suggestion.tabId && onSelectTab) {
      onSelectTab(suggestion.tabId);
      addressInputRef.current?.blur();
      return;
    }
    onAddressSearch(suggestion.url);
    addressInputRef.current?.blur();
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Backspace' && isAskPageActive && askPageQuery.length === 0) {
      event.preventDefault();
      setAskPageMode(false);
      return;
    }

    if (event.key === 'ArrowDown') {
      if (isAskPageActive || !suggestions.length) return;
      event.preventDefault();
      setSuggestionsOpen(true);
      setHighlightedIndex((index) =>
        showSuggestions ? (index + 1) % suggestions.length : 0,
      );
      return;
    }

    if (event.key === 'ArrowUp') {
      if (isAskPageActive || !suggestions.length) return;
      event.preventDefault();
      setSuggestionsOpen(true);
      setHighlightedIndex((index) =>
        index <= 0 ? suggestions.length - 1 : index - 1,
      );
      return;
    }

    if (event.key === 'Enter') {
      if (!isAskPageActive && showSuggestions && highlightedIndex >= 0) {
        event.preventDefault();
        chooseSuggestion(suggestions[highlightedIndex]);
      }
      return;
    }

    if (event.key === 'Escape') {
      event.stopPropagation();
      if (isAskPageActive) {
        setAskPageMode(false);
        setAskPageQuery('');
        event.currentTarget.blur();
        return;
      }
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
  const winBtn =
    "w-7 h-7 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors duration-hover-shift";

  const canReload = Boolean(activeTab?.loading || (activeTab?.initialUrl && !activeTab?.internalPage));
  const canBookmark = /^https?:\/\//i.test(activeTab?.url ?? "");

  return (
    <>
    <nav
      aria-label="Browser navigation"
      className={`${unifiedTopBar ? "chrome-drag " : ""}relative z-30 w-full bg-surface-container-low border-b border-outline-subtle/70 px-gutter-md py-gutter-sm flex items-center gap-gutter-md`}
    >
      {/* Left cluster: (optional sidebar toggle in unified mode) + Back / Forward / Reload(Stop) */}
      <div
        className={`flex items-center justify-start gap-gutter-xs ${
          unifiedTopBar ? "flex-1 basis-0 min-w-fit" : "flex-1 min-w-0"
        }`}
      >
        {unifiedTopBar && onToggleSidebarCollapse && (
          <button
            type="button"
            className={`${toolBtn} chrome-no-drag`}
            title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={onToggleSidebarCollapse}
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              {sidebarCollapsed ? "left_panel_open" : "left_panel_close"}
            </span>
          </button>
        )}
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
          className={`nav-btn-reload ${navBtn} ${activeTab?.loading ? "is-spinning" : ""} ${canReload ? "text-on-surface-variant hover:text-on-surface" : "text-on-surface-variant/40"}`}
          title={activeTab?.loading ? "Stop loading (Esc)" : "Reload (Ctrl+R)"}
          aria-label={activeTab?.loading ? "Stop loading" : "Reload page"}
          onClick={activeTab?.loading ? onStop : onReload}
          disabled={!canReload}
        >
          {activeTab?.loading ? (
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
          ) : (
            <ReloadLoopIcon size={18} />
          )}
        </button>
        {onHome && (
          <button
            type="button"
            className={`nav-btn-home ${navBtn} ${!isOnHome ? "text-on-surface-variant hover:text-on-surface" : "text-on-surface-variant/40"}`}
            title="Home"
            aria-label="Home"
            onClick={onHome}
            disabled={isOnHome}
          >
            <HomeHouseIcon size={18} />
          </button>
        )}
      </div>

      {/* Address + search form */}
      <form
        ref={formRef}
        role="search"
        className={`relative flex-1 ${
          unifiedTopBar ? "max-w-xl min-w-[240px]" : "max-w-2xl"
        } mx-auto flex items-center gap-gutter-sm px-gutter-md py-gutter-xs rounded-full bg-surface border ${
          isAskPageActive
            ? "border-primary/60 ring-2 ring-primary/15 focus-within:border-primary/60 focus-within:ring-outline-focus/25"
            : "border-outline-subtle hover:border-neutral-30 focus-within:border-outline-focus focus-within:ring-2 focus-within:ring-outline-focus/25"
        } transition-colors duration-focus-glow`}
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (isAskPageActive) {
            const trimmed = askPageQuery.trim();
            if (!trimmed || !onAskCurrentPage) return;
            onAskCurrentPage(trimmed);
            setAskPageQuery("");
            setAskPageMode(false);
            addressInputRef.current?.blur();
            return;
          }
          if (showSuggestions && highlightedIndex >= 0) {
            chooseSuggestion(suggestions[highlightedIndex]);
            return;
          }
          if (canAskCurrentPage && onAskCurrentPage && addressQuery.startsWith("? ")) {
            const question = addressQuery.slice(2).trim();
            closeSuggestions();
            if (question) {
              onAskCurrentPage(question);
            }
            setAddressQuery(activeTab?.url ?? "");
            addressInputRef.current?.blur();
            return;
          }
          closeSuggestions();
          onAddressSearch();
        }}
      >
        {isAskPageActive ? (
          <button
            type="button"
            onClick={() => {
              setAskPageMode(false);
              setAskPageQuery("");
            }}
            title="Exit Ask Page mode"
            aria-label="Exit Ask Page mode"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/15 border border-primary/30 text-primary hover:bg-primary/25 font-label text-label-sm shrink-0 transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
          >
            <AxiomAiIcon size={13} className="shrink-0" />
            <span>Ask Page</span>
          </button>
        ) : (
          <div className="relative shrink-0">
            <button
              type="button"
              title={isIsolatedWorkspace ? `Site security & permissions (Isolated: ${workspaceName || 'Workspace'})` : "Site security & permissions"}
              aria-label="Site information"
              aria-expanded={siteInfoOpen}
              onClick={() => {
                closeSuggestions();
                setMenuOpen(false);
                setDownloadsOpen(false);
                setSiteInfoOpen((v) => !v);
              }}
              className={`w-6 h-6 rounded-full inline-flex items-center justify-center hover:bg-surface-container hover:text-on-surface transition-colors duration-hover-shift shrink-0 ${
                isIsolatedWorkspace ? "text-primary" : "text-on-surface-variant"
              }`}
            >
              {!isIsolatedWorkspace &&
              !activeTab?.url?.startsWith("https://") &&
              activeTab?.url?.startsWith("axiom://") ? (
                <AxiomAiIcon size={15} className="shrink-0" />
              ) : isIsolatedWorkspace ? (
                <ShieldPrivacyIcon size={15} className="text-primary shrink-0" />
              ) : (
                <span
                  className={`material-symbols-outlined text-[15px] ${
                    activeTab?.url?.startsWith("https://") ? "text-emerald-600 dark:text-emerald-400" : ""
                  }`}
                  aria-hidden="true"
                >
                  {activeTab?.url?.startsWith("https://")
                    ? "lock"
                    : !activeTab?.url
                      ? "search"
                      : "public"}
                </span>
              )}
            </button>
            <SiteInfoPopover
              isOpen={siteInfoOpen}
              url={activeTab?.url ?? ""}
              isIncognito={isIncognito}
              isIsolatedWorkspace={isIsolatedWorkspace}
              workspaceName={workspaceName}
              zoomLevel={zoomLevel}
              onResetZoom={onZoomReset}
              onClearWorkspaceSession={onClearWorkspaceSession}
              onOpenSettings={onOpenSettings}
              onClose={() => setSiteInfoOpen(false)}
            />
          </div>
        )}
        <div className="relative flex-1 min-w-0 flex items-center">
          {urlParts && (
            <div
              aria-hidden="true"
              className="absolute inset-0 flex items-center font-body text-body-sm truncate pointer-events-none select-none"
            >
              <span className="text-on-surface font-medium shrink-0">{urlParts.host}</span>
              {urlParts.rest && (
                <span className="text-on-surface-variant/75 truncate">{urlParts.rest}</span>
              )}
            </div>
          )}
          <input
            ref={addressInputRef}
            type="text"
            aria-label={isAskPageActive ? "Ask AI about this page" : "Address and search bar"}
            value={isAskPageActive ? askPageQuery : addressQuery}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showSuggestions}
            aria-controls={showSuggestions ? "address-suggestions" : undefined}
            onChange={(e) => {
              if (isAskPageActive) {
                setAskPageQuery(e.target.value);
                return;
              }
              setAddressQuery(e.target.value);
              setWebSuggestions([]);
              setSuggestionsOpen(true);
              setHighlightedIndex(-1);
            }}
            onFocus={(e) => {
              setAddressFocused(true);
              if (!isAskPageActive) {
                setSuggestionsOpen(true);
                e.currentTarget.select();
              }
            }}
            onBlur={() => setAddressFocused(false)}
            onKeyDown={handleInputKeyDown}
            placeholder={isAskPageActive ? "Ask AI about this page..." : "Search or enter website name"}
            className={`w-full bg-transparent border-0 p-0 font-body text-body-sm placeholder:text-on-surface-variant focus:ring-0 focus:outline-none ${
              urlParts ? "text-transparent caret-transparent selection:bg-transparent" : "text-on-surface"
            }`}
          />
        </div>
        {canAskCurrentPage && !isAskPageActive && (
          <button
            type="button"
            title="Ask AI about this page"
            aria-label="Ask AI about this page"
            onClick={() => {
              closeSuggestions();
              setSiteInfoOpen(false);
              setMenuOpen(false);
              setDownloadsOpen(false);
              setAskPageQuery("");
              setAskPageMode(true);
              window.setTimeout(() => {
                addressInputRef.current?.focus();
              }, 0);
            }}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-container hover:bg-accent-purple-soft/60 border border-outline-subtle hover:border-primary/40 text-on-surface font-label text-label-sm shrink-0 transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
          >
            <AxiomAiIcon size={13} className="text-primary shrink-0" />
            <span>Ask</span>
          </button>
        )}
        {zoomLevel !== 100 && onZoomReset && (
          <button
            type="button"
            onClick={onZoomReset}
            title="Reset zoom to 100% (Ctrl+0)"
            aria-label={`Zoom ${zoomLevel}%, click to reset`}
            className="px-1.5 py-0.5 rounded bg-primary/15 border border-primary/30 text-primary font-mono text-[11px] leading-none hover:bg-primary/25 transition-colors shrink-0"
          >
            {zoomLevel}%
          </button>
        )}
        {canReadingMode && onToggleReadingMode && (
          <button
            type="button"
            title="Reading Mode"
            aria-label="Toggle Reading Mode"
            aria-pressed={isReadingMode}
            onClick={() => { closeSuggestions(); onToggleReadingMode(); }}
            className={`nav-btn nav-btn-reader w-6 h-6 rounded-full inline-flex items-center justify-center shrink-0 transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${isReadingMode ? "text-primary bg-primary/15" : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"}`}
          >
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
              menu_book
            </span>
          </button>
        )}
        {/* Bookmark this page — star lives in the address bar (design). */}
        <button
          type="button"
          disabled={!canBookmark}
          aria-disabled={!canBookmark}
          title={
            !canBookmark
              ? "Cannot bookmark this page"
              : isCurrentBookmarked
                ? "Bookmarked (Click to remove)"
                : "Bookmark this page (Ctrl+D)"
          }
          aria-label="Bookmark this page"
          aria-pressed={canBookmark ? isCurrentBookmarked : undefined}
          onClick={() => {
            if (!canBookmark) return;
            closeSuggestions();
            onToggleBookmark();
          }}
          className={`nav-btn nav-btn-bookmark w-6 h-6 rounded-full inline-flex items-center justify-center shrink-0 transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-35 disabled:pointer-events-none ${isCurrentBookmarked && canBookmark ? "is-bookmarked" : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"}`}
        >
          <BookmarkRibbonIcon bookmarked={isCurrentBookmarked && canBookmark} size={16} />
        </button>
        {showSuggestions && (
          <div
            id="address-suggestions"
            role="listbox"
            aria-label="Address suggestions"
            className="aether-menu-panel !w-full absolute left-0 right-0 top-full mt-gutter-xs rounded-xl py-gutter-xs overflow-hidden z-50"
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
                  {suggestion.kind === "search" || suggestion.kind === "web" ? (
                    <span className="material-symbols-outlined text-[17px]">search</span>
                  ) : suggestion.kind === "tab" ? (
                    <span className="material-symbols-outlined text-[17px] text-primary">tab</span>
                  ) : (
                    <SiteFavicon
                      url={suggestion.url}
                      className="w-4 h-4 rounded-sm object-contain"
                      iconClassName="text-[16px]"
                    />
                  )}
                </span>
                <span className="min-w-0 flex-1 flex flex-col">
                  <span className="font-body text-body-sm text-on-surface truncate">{suggestion.title}</span>
                  {suggestion.subtitle && (
                    <span className="font-body text-body-sm text-on-surface-variant truncate">{suggestion.subtitle}</span>
                  )}
                </span>
                {suggestion.kind === "url" && <span className="font-label text-label-sm text-on-surface-variant shrink-0">Open</span>}
                {(suggestion.kind === "search" || suggestion.kind === "web") && <span className="font-label text-label-sm text-on-surface-variant shrink-0">Search</span>}
                {suggestion.kind === "tab" && <span className="font-label text-label-sm text-primary shrink-0">Switch tab</span>}
                {suggestion.kind === "bookmark" && <span className="font-label text-label-sm text-primary shrink-0">Bookmark</span>}
              </button>
            ))}
          </div>
        )}
      </form>

      {/* Right cluster */}
      <div
        className={`flex items-center justify-end gap-gutter-xs ${
          unifiedTopBar ? "flex-1 basis-0 min-w-fit" : "flex-1 min-w-0"
        }`}
      >
        {isIncognito && (
          <div
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-container border border-outline-subtle text-on-surface-variant font-label text-label-sm shrink-0 mr-1"
            title="Private Window"
          >
            <span className="material-symbols-outlined text-[14px] text-primary" aria-hidden="true">
              visibility_off
            </span>
            <span>Private</span>
          </div>
        )}
        {onToggleSplitView && (
          <button
            type="button"
            title="Split View (Ctrl+\)"
            aria-label="Toggle Split View"
            aria-pressed={isSplitView}
            className={`nav-btn-split ${toolBtn} ${isSplitView ? "nav-btn-active" : ""}`}
            onClick={onToggleSplitView}
          >
            <SplitViewIcon active={isSplitView} size={18} />
          </button>
        )}
        {onOpenWorkspaces && !unifiedTopBar && (
          <button
            type="button"
            title={workspaceName ? `Workspaces — ${workspaceName}` : "Workspaces"}
            aria-label="Open Workspaces"
            aria-pressed={isWorkspacesPage}
            style={{ "--ws-accent": "rgb(var(--c-primary))" } as React.CSSProperties}
            className={`${!unifiedTopBar && workspaceName ? "nav-btn h-8 px-2.5 rounded-lg inline-flex items-center gap-1.5 text-on-surface-variant hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus relative" : toolBtn} ws-bento-btn ${isWorkspacesPage ? "is-active" : ""}`}
            onClick={handleWorkspacesClick}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
              className="pointer-events-none shrink-0"
            >
              <rect
                x="1.75"
                y="1.75"
                width="5.25"
                height="5.25"
                rx="1.5"
                className="ws-bento-sq sq-tl"
                fill="var(--ws-accent)"
              />
              <rect
                x="9"
                y="1.75"
                width="5.25"
                height="5.25"
                rx="1.5"
                className="ws-bento-sq sq-tr"
                fill="currentColor"
              />
              <rect
                x="1.75"
                y="9"
                width="5.25"
                height="5.25"
                rx="1.5"
                className="ws-bento-sq sq-bl"
                fill="currentColor"
              />
              <rect
                x="9"
                y="9"
                width="5.25"
                height="5.25"
                rx="1.5"
                className="ws-bento-sq sq-br"
                fill="currentColor"
              />
            </svg>
            {!unifiedTopBar && workspaceName && (
              <span className="font-label text-label-sm max-w-[96px] truncate">
                {workspaceName}
              </span>
            )}
            {wsRippleActive && (
              <span key={wsRippleKey} className="ws-bento-ripple" aria-hidden="true" />
            )}
          </button>
        )}
        {!unifiedTopBar && (
          <button type="button" title="History (Ctrl+H)" aria-label="History" className={`nav-btn-history ${toolBtn}`} onClick={onOpenHistory}>
            <HistoryClockIcon size={18} />
          </button>
        )}
        <div className="relative">
          <button
            ref={downloadsBtnRef}
            type="button"
            title="Downloads"
            aria-label="Downloads"
            aria-expanded={downloadsOpen}
            aria-haspopup="dialog"
            className={`nav-btn-downloads ${toolBtn} ${downloadsActiveCount > 0 ? "is-active-dl" : ""} ${downloadsOpen ? "bg-surface-container text-on-surface" : ""}`}
            onClick={() => {
              closeSuggestions();
              setMenuOpen(false);
              setSiteInfoOpen(false);
              setDownloadsOpen((prev) => !prev);
            }}
          >
            <DownloadsCircleIcon active={downloadsActiveCount > 0} size={18} />
            {downloadsActiveCount > 0 && (
              <span className="dl-badge-pulse absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-primary text-on-primary font-label text-label-sm flex items-center justify-center">
                {downloadsActiveCount}
              </span>
            )}
          </button>
          <DownloadsPopover
            open={downloadsOpen}
            onClose={() => setDownloadsOpen(false)}
            downloads={downloads}
            onOpenFile={(path) => onOpenFile?.(path)}
            onShowInFolder={(path) => onShowInFolder?.(path)}
            onPause={(id) => onPauseDownload?.(id)}
            onCancel={(id) => onCancelDownload?.(id)}
            onOpenDownloadsPage={onOpenDownloads}
            anchorRef={downloadsBtnRef}
          />
        </div>

        {unifiedTopBar && onSwitchToTopTabs && (
          <button
            type="button"
            title="Switch to top tabs"
            aria-label="Switch to top tabs"
            className={`${toolBtn} chrome-no-drag`}
            onClick={onSwitchToTopTabs}
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">tab</span>
          </button>
        )}

        {unifiedTopBar && (
          <button
            type="button"
            title={aiOpen ? "Hide AI Assistant" : "Open AI Assistant"}
            aria-label="Open AI Assistant"
            aria-pressed={aiOpen}
            onClick={() => setAiOpen((open) => !open)}
            className={`nav-ai-btn chrome-no-drag whitespace-nowrap inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full border font-label text-label-sm shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus transition-colors duration-hover-shift ${aiOpen ? "bg-accent-purple-soft/60 border-outline-focus text-on-surface" : "bg-surface-container border-outline-subtle text-on-surface hover:bg-accent-purple-soft/60"}`}
          >
            <AxiomAiIcon size={15} className="text-primary shrink-0" />
            <span>AI Assistant</span>
          </button>
        )}

        {/* Control center — 3-dot main menu (aether-menu-panel design) */}
        <div className="relative" ref={menuContainerRef}>
          <button
            type="button"
            className={`nav-btn-more ${toolBtn} ${menuOpen ? "bg-surface-container text-on-surface" : ""}`}
            title="Customize and control Axiom"
            aria-label="Main menu"
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            onClick={() => {
              closeSuggestions();
              setDownloadsOpen(false);
              setSiteInfoOpen(false);
              setMenuOpen((prev) => !prev);
            }}
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">more_vert</span>
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Browser main menu"
              className="aether-menu-panel absolute right-0 top-full mt-gutter-xs rounded-xl py-gutter-sm z-50"
            >
              {/* Group 1: Tabs & Windows */}
              <div className="px-gutter-xs flex flex-col gap-gutter-xs">
                <button type="button" role="menuitem" className="aether-menu-item w-full px-gutter-md py-gutter-xs rounded-md flex items-center gap-gutter-md text-left text-on-surface-variant" onClick={() => selectMenuItem(() => onNewTab?.())}>
                  <span className="menu-item-icon material-symbols-outlined text-[17px] shrink-0" aria-hidden="true">tab</span>
                  <span className="font-body text-body-sm">New Tab</span>
                </button>
                <button type="button" role="menuitem" className="aether-menu-item w-full px-gutter-md py-gutter-xs rounded-md flex items-center gap-gutter-md text-left text-on-surface-variant" onClick={() => selectMenuItem(() => onNewWindow?.())}>
                  <span className="menu-item-icon material-symbols-outlined text-[17px] shrink-0" aria-hidden="true">open_in_new</span>
                  <span className="font-body text-body-sm">New Window</span>
                </button>
                <button type="button" role="menuitem" className="aether-menu-item w-full px-gutter-md py-gutter-xs rounded-md flex items-center gap-gutter-md text-left text-on-surface-variant" onClick={() => selectMenuItem(() => onNewIncognitoWindow?.())}>
                  <span className="menu-item-icon material-symbols-outlined text-[17px] shrink-0" aria-hidden="true">visibility_off</span>
                  <span className="font-body text-body-sm">Private Window</span>
                </button>
              </div>

              <div className="aether-menu-divider my-gutter-sm mx-gutter-md" role="separator" />

              {/* Group 2: Library & Data */}
              <div className="px-gutter-xs flex flex-col gap-gutter-xs">
                <button type="button" role="menuitem" className="aether-menu-item w-full px-gutter-md py-gutter-xs rounded-md flex items-center gap-gutter-md text-left text-on-surface-variant" onClick={() => selectMenuItem(onOpenBookmarks)}>
                  <BookmarkRibbonIcon bookmarked={false} size={16} className="menu-item-icon shrink-0" />
                  <span className="font-body text-body-sm">Bookmarks</span>
                </button>
                {onToggleBookmarksBar && (
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={bookmarksBarOpen}
                    className="aether-menu-item w-full px-gutter-md py-gutter-xs rounded-md flex items-center gap-gutter-md text-left text-on-surface-variant"
                    onClick={() => selectMenuItem(onToggleBookmarksBar)}
                  >
                    <span className="menu-item-icon material-symbols-outlined text-[17px] shrink-0" aria-hidden="true">bookmarks</span>
                    <span className="font-body text-body-sm flex-1">Bookmarks Bar</span>
                    {bookmarksBarOpen && (
                      <span className="material-symbols-outlined text-[16px] text-primary shrink-0" aria-hidden="true">check</span>
                    )}
                  </button>
                )}
                <button type="button" role="menuitem" className="aether-menu-item w-full px-gutter-md py-gutter-xs rounded-md flex items-center gap-gutter-md text-left text-on-surface-variant" onClick={() => selectMenuItem(onOpenHistory)}>
                  <HistoryClockIcon size={16} className="menu-item-icon shrink-0" />
                  <span className="font-body text-body-sm">History</span>
                </button>
                <button type="button" role="menuitem" className="aether-menu-item w-full px-gutter-md py-gutter-xs rounded-md flex items-center gap-gutter-md text-left text-on-surface-variant" onClick={() => selectMenuItem(onOpenDownloads)}>
                  <DownloadsCircleIcon active={downloadsActiveCount > 0} size={16} className="menu-item-icon shrink-0" />
                  <span className="font-body text-body-sm">Downloads</span>
                </button>
                <button type="button" role="menuitem" className="aether-menu-item w-full px-gutter-md py-gutter-xs rounded-md flex items-center gap-gutter-md text-left text-on-surface-variant hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/10" onClick={() => selectMenuItem(() => setClearDataConfirmOpen(true))}>
                  <ClearSweepIcon size={16} className="menu-item-icon shrink-0" />
                  <span className="font-body text-body-sm">Clear Browsing Data</span>
                </button>
              </div>

              <div className="aether-menu-divider my-gutter-sm mx-gutter-md" role="separator" />

              {/* Group 3: Zoom (stays open so the user can step repeatedly) */}
              <div className="px-gutter-xs">
                <div className="w-full px-gutter-md py-gutter-xs flex items-center justify-between gap-gutter-sm">
                  <span className="flex items-center gap-gutter-md min-w-0">
                    <span className="material-symbols-outlined text-[17px] text-on-surface-variant shrink-0" aria-hidden="true">zoom_in</span>
                    <span className="font-body text-body-sm text-on-surface">Zoom</span>
                  </span>
                  <div className="flex items-center gap-gutter-xs shrink-0">
                    <div className="flex items-center rounded-md bg-surface border border-outline-subtle p-0.5">
                      <button type="button" aria-label="Zoom out" className="w-6 h-6 rounded inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors duration-hover-shift" onClick={() => onZoomOut?.()}>
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">remove</span>
                      </button>
                      <button type="button" aria-label="Reset zoom" title="Reset zoom" className="font-mono text-mono-sm text-on-surface tabular-nums px-gutter-sm min-w-[44px] text-center hover:text-primary transition-colors" onClick={() => onZoomReset?.()}>
                        {zoomLevel}%
                      </button>
                      <button type="button" aria-label="Zoom in" className="w-6 h-6 rounded inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors duration-hover-shift" onClick={() => onZoomIn?.()}>
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">add</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="aether-menu-divider my-gutter-sm mx-gutter-md" role="separator" />

              {/* Group 4: Page Actions */}
              <div className="px-gutter-xs flex flex-col gap-gutter-xs">
                {onOpenCommandPalette && (
                  <button type="button" role="menuitem" className="aether-menu-item w-full px-gutter-md py-gutter-xs rounded-md flex items-center gap-gutter-md text-left text-on-surface-variant" onClick={() => selectMenuItem(onOpenCommandPalette)}>
                    <span className="menu-item-icon material-symbols-outlined text-[17px] shrink-0" aria-hidden="true">terminal</span>
                    <span className="font-body text-body-sm">Command Palette</span>
                  </button>
                )}
                <button type="button" role="menuitem" className="aether-menu-item w-full px-gutter-md py-gutter-xs rounded-md flex items-center gap-gutter-md text-left text-on-surface-variant" onClick={() => selectMenuItem(() => onPrint?.())}>
                  <span className="menu-item-icon material-symbols-outlined text-[17px] shrink-0" aria-hidden="true">print</span>
                  <span className="font-body text-body-sm">Print</span>
                </button>
                <button type="button" role="menuitem" className="aether-menu-item w-full px-gutter-md py-gutter-xs rounded-md flex items-center gap-gutter-md text-left text-on-surface-variant" onClick={() => selectMenuItem(() => onFindInPage?.())}>
                  <span className="menu-item-icon material-symbols-outlined text-[17px] shrink-0" aria-hidden="true">find_in_page</span>
                  <span className="font-body text-body-sm">Find in Page</span>
                </button>
              </div>

              <div className="aether-menu-divider my-gutter-sm mx-gutter-md" role="separator" />

              {/* Group 5: Settings */}
              <div className="px-gutter-xs">
                <button type="button" role="menuitem" className="aether-menu-item w-full px-gutter-md py-gutter-xs rounded-md flex items-center gap-gutter-md text-left text-on-surface-variant" onClick={() => selectMenuItem(onOpenSettings)}>
                  <span className="menu-item-icon material-symbols-outlined text-[17px] shrink-0" aria-hidden="true">settings</span>
                  <span className="font-body text-body-sm">Settings</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {unifiedTopBar ? (
          <>
            <div className="w-px h-4 bg-outline-subtle mx-1" aria-hidden="true" />
            <div className="flex items-center gap-gutter-xs shrink-0 chrome-no-drag" aria-label="Window controls">
              <button
                type="button"
                aria-label="Minimize window"
                className={winBtn}
                onClick={() => window.electronAPI?.minimize?.()}
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">remove</span>
              </button>
              <button
                type="button"
                aria-label={isMaximized ? "Restore window" : "Maximize window"}
                title={isMaximized ? "Restore window" : "Maximize window"}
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
          </>
        ) : (
          <>
            <div className="w-px h-4 bg-outline-subtle mx-gutter-xs" aria-hidden="true" />

            {/* AI Assistant — opens the chat sidebar (works on any tab). */}
            <button
              type="button"
              title={aiOpen ? "Hide AI Assistant" : "Open AI Assistant"}
              aria-label="Open AI Assistant"
              aria-pressed={aiOpen}
              onClick={() => setAiOpen((open) => !open)}
              className={`nav-ai-btn whitespace-nowrap shrink-0 inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full border font-label text-label-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus transition-colors duration-hover-shift ${aiOpen ? "bg-accent-purple-soft/60 border-outline-focus text-on-surface" : "bg-surface-container border-outline-subtle text-on-surface hover:bg-accent-purple-soft/60"}`}
            >
              <AxiomAiIcon size={15} className="text-primary shrink-0" />
              <span>AI Assistant</span>
            </button>
          </>
        )}
      </div>
    </nav>
    <ConfirmDialog
      isOpen={clearDataConfirmOpen}
      title="Clear browsing data?"
      description="This will remove your browsing history, cached files, and cookies. This action cannot be undone."
      confirmLabel="Clear data"
      cancelLabel="Cancel"
      destructive
      onConfirm={() => {
        setClearDataConfirmOpen(false);
        onClearBrowsingData?.();
      }}
      onCancel={() => setClearDataConfirmOpen(false)}
    />
    </>
  );
};
