import React, { useEffect, useRef, useState } from "react";
import type { FormEvent, RefObject } from "react";
import type { InternalPageId, Tab } from "../../types/browser";

interface NavigationBarProps {
  activeTab?: Tab;
  canGoBack: boolean;
  canGoForward: boolean;
  addressQuery: string;
  aiOpen: boolean;
  isCurrentBookmarked?: boolean;
  addressInputRef: RefObject<HTMLInputElement | null>;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onStop: () => void;
  onAddressSearch: () => void;
  setAddressQuery: (query: string) => void;
  setAiOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  onToggleBookmark: () => void;
  onOpenInternalPage: (page: InternalPageId) => void;
  onOpenBookmarks: () => void;
  onOpenHistory: () => void;
  onOpenDownloads: () => void;
  onNewIncognitoTab?: () => void;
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
  onBack,
  onForward,
  onReload,
  onStop,
  onAddressSearch,
  setAddressQuery,
  setAiOpen,
  onToggleBookmark,
  onOpenInternalPage,
  onOpenBookmarks,
  onOpenHistory,
  onOpenDownloads,
  onNewIncognitoTab,
  downloadsActiveCount = 0,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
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

  return (
    <div className="navigation-bar">
      <div className="nav-arrows">
        <button
          type="button"
          className="nav-arrow-btn"
          title="Back (Alt+Left)"
          aria-label="Back"
          onClick={onBack}
          disabled={!canGoBack}
        >
          <i className="fa-solid fa-arrow-left" aria-hidden="true"></i>
        </button>
        <button
          type="button"
          className="nav-arrow-btn"
          title="Forward (Alt+Right)"
          aria-label="Forward"
          onClick={onForward}
          disabled={!canGoForward}
        >
          <i className="fa-solid fa-arrow-right" aria-hidden="true"></i>
        </button>
        <button
          type="button"
          className={`nav-arrow-btn ${activeTab?.loading ? "is-loading" : ""}`}
          title={activeTab?.loading ? "Stop loading (Esc)" : "Reload (Ctrl+R)"}
          aria-label={activeTab?.loading ? "Stop loading" : "Reload"}
          onClick={activeTab?.loading ? onStop : onReload}
        >
          {activeTab?.loading ? (
            <span className="reload-ring-spinner" aria-hidden="true"></span>
          ) : (
            <i className="fa-solid fa-rotate-right" aria-hidden="true"></i>
          )}
        </button>
      </div>

      <form
        className="address-bar-form"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          onAddressSearch();
        }}
      >
        <i
          className={`fa-solid ${
            activeTab?.url?.startsWith("https://")
              ? "fa-lock"
              : activeTab?.url?.startsWith("axiom://")
                ? "fa-shield-halved"
                : "fa-globe"
          } address-lock`}
          aria-hidden="true"
        ></i>
        <input
          ref={addressInputRef}
          type="text"
          className="address-input"
          value={addressQuery}
          onChange={(e) => setAddressQuery(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              setAddressQuery(activeTab?.url ?? "");
              e.currentTarget.blur();
            }
          }}
          placeholder="Search or enter address"
        />
        <button
          type="button"
          className={`address-ai-btn ${aiOpen ? "active" : ""}`}
          title={aiOpen ? "Hide AI Assistant" : "Show AI Assistant"}
          aria-pressed={aiOpen}
          onClick={() => setAiOpen((open) => !open)}
        >
          <i className="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i> Ask AI
        </button>
      </form>

      <div className="browser-tools">
        <button
          type="button"
          className={`tool-btn ${isCurrentBookmarked ? "bookmarked-active" : ""}`}
          title={isCurrentBookmarked ? "Bookmarked (Click to remove)" : "Bookmark this page"}
          aria-label="Bookmark this page"
          aria-pressed={isCurrentBookmarked}
          onClick={onToggleBookmark}
        >
          <i
            className={isCurrentBookmarked ? "fa-solid fa-star text-gold" : "fa-regular fa-star"}
            aria-hidden="true"
          ></i>
        </button>

        <button
          type="button"
          className="tool-btn"
          title="History"
          aria-label="History"
          onClick={onOpenHistory}
        >
          <i className="fa-solid fa-clock-rotate-left" aria-hidden="true"></i>
        </button>

        <button
          type="button"
          className="tool-btn downloads-btn"
          title="Downloads"
          aria-label="Downloads"
          onClick={onOpenDownloads}
        >
          <i className="fa-solid fa-download" aria-hidden="true"></i>
          {downloadsActiveCount > 0 && (
            <span className="downloads-badge">{downloadsActiveCount}</span>
          )}
        </button>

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
                onClick={() =>
                  selectMenuItem(() => {
                    if (onNewIncognitoTab) {
                      onNewIncognitoTab();
                    }
                  })
                }
              >
                <i className="fa-solid fa-user-secret" aria-hidden="true"></i>
                <span>New incognito tab</span>
              </button>

              <button
                type="button"
                className="more-menu-item"
                role="menuitem"
                onClick={() => selectMenuItem(() => onOpenInternalPage("settings"))}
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