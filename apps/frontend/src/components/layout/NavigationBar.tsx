import React from "react";
import type { FormEvent, RefObject } from "react";
import type { Tab } from "../../types/browser";
import type { BookmarkEntry } from "../../hooks/useBookmarks";
import { BookmarkPopup } from "../bookmarks/BookmarkPopup";

interface NavigationBarProps {
  activeTab?: Tab;
  canGoBack: boolean;
  canGoForward: boolean;
  addressQuery: string;
  aiOpen: boolean;
  isCurrentBookmarked?: boolean;

  bookmarkPopupOpen: boolean;
  bookmark?: BookmarkEntry;
  currentUrl?: string;
  currentTitle?: string;
  currentFavicon?: string;

  addressInputRef: RefObject<HTMLInputElement | null>;

  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onStop: () => void;
  onAddressSearch: () => void;

  setAddressQuery: (query: string) => void;
  setAiOpen: (open: boolean | ((prev: boolean) => boolean)) => void;

  onToggleBookmarkPopup: () => void;
  onCloseBookmarkPopup: () => void;

  // Must return true when the bookmark is added successfully.
  onAddBookmark: (
    title: string,
    url: string,
    favicon?: string
  ) => boolean;

  onUpdateBookmark: (
    id: string,
    title: string,
    url: string
  ) => boolean;

  onRemoveBookmark: (id: string) => void;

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

  bookmarkPopupOpen,
  bookmark,
  currentUrl,
  currentTitle,
  currentFavicon,

  addressInputRef,

  onBack,
  onForward,
  onReload,
  onStop,
  onAddressSearch,

  setAddressQuery,
  setAiOpen,

  onToggleBookmarkPopup,
  onCloseBookmarkPopup,
  onAddBookmark,
  onUpdateBookmark,
  onRemoveBookmark,

  onOpenHistory,
  onOpenSettings,
  onOpenDownloads,

  downloadsActiveCount = 0,
}) => {
  return (
    <div className="navigation-bar">
      {/* Navigation controls */}
      <div className="nav-arrows">
        <button
          type="button"
          className="nav-arrow-btn"
          title="Back (Alt+Left)"
          aria-label="Back"
          onClick={onBack}
          disabled={!canGoBack}
        >
          <i className="fa-solid fa-arrow-left"></i>
        </button>

        <button
          type="button"
          className="nav-arrow-btn"
          title="Forward (Alt+Right)"
          aria-label="Forward"
          onClick={onForward}
          disabled={!canGoForward}
        >
          <i className="fa-solid fa-arrow-right"></i>
        </button>

        <button
          type="button"
          className={`nav-arrow-btn ${
            activeTab?.loading ? "is-loading" : ""
          }`}
          title={
            activeTab?.loading
              ? "Stop loading (Esc)"
              : "Reload (Ctrl+R)"
          }
          aria-label={
            activeTab?.loading ? "Stop loading" : "Reload"
          }
          onClick={activeTab?.loading ? onStop : onReload}
        >
          {activeTab?.loading ? (
            <span
              className="reload-ring-spinner"
              aria-hidden="true"
            />
          ) : (
            <i className="fa-solid fa-rotate-right"></i>
          )}
        </button>
      </div>

      {/* Address bar */}
      <form
        className="address-bar-form"
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          onAddressSearch();
        }}
      >
        <i
          className={`fa-solid ${
            activeTab?.url?.startsWith("https://")
              ? "fa-lock"
              : "fa-globe"
          } address-lock`}
        ></i>

        <input
          ref={addressInputRef}
          type="text"
          className="address-input"
          value={addressQuery}
          onChange={(event) =>
            setAddressQuery(event.target.value)
          }
          onFocus={(event) => event.currentTarget.select()}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              setAddressQuery(activeTab?.url ?? "");
              event.currentTarget.blur();
            }
          }}
          placeholder="Search or enter address"
        />

        <button
          type="button"
          className={`address-ai-btn ${aiOpen ? "active" : ""}`}
          title={
            aiOpen
              ? "Hide AI Assistant"
              : "Show AI Assistant"
          }
          aria-pressed={aiOpen}
          onClick={() => setAiOpen((open) => !open)}
        >
          <i className="fa-solid fa-wand-magic-sparkles"></i>
          {" "}Ask AI
        </button>
      </form>

      {/* Browser tools */}
      <div className="browser-tools">

        {/* Bookmark button and popup */}
        <div className="bookmark-tool-wrapper">
          <button
            type="button"
            className={`tool-btn ${
              isCurrentBookmarked ? "bookmarked-active" : ""
            }`}
            title={
              isCurrentBookmarked
                ? "Edit bookmark"
                : "Add bookmark"
            }
            aria-label="Bookmarks"
            aria-expanded={bookmarkPopupOpen}
            onClick={onToggleBookmarkPopup}
          >
            <i
              className={
                isCurrentBookmarked
                  ? "fa-solid fa-star text-gold"
                  : "fa-regular fa-star"
              }
            ></i>
          </button>

          <BookmarkPopup
            isOpen={bookmarkPopupOpen}
            bookmark={bookmark}
            currentUrl={currentUrl}
            currentTitle={currentTitle}
            currentFavicon={currentFavicon}
            onClose={onCloseBookmarkPopup}
            onAdd={onAddBookmark}
            onUpdate={onUpdateBookmark}
            onRemove={onRemoveBookmark}
          />
        </div>

        {/* History */}
        <button
          type="button"
          className="tool-btn"
          title="History (Visited pages & customize)"
          aria-label="History"
          onClick={onOpenHistory}
        >
          <i className="fa-solid fa-clock-rotate-left"></i>
        </button>

        {/* Downloads */}
        <button
          type="button"
          className="tool-btn downloads-btn"
          title="Downloads"
          aria-label="Downloads"
          onClick={onOpenDownloads}
        >
          <i className="fa-solid fa-download"></i>

          {downloadsActiveCount > 0 && (
            <span className="downloads-badge">
              {downloadsActiveCount}
            </span>
          )}
        </button>

        {/* Settings */}
        <button
          type="button"
          className="tool-btn"
          title="Settings (Dark mode, themes, wallpaper, privacy)"
          aria-label="Settings"
          onClick={onOpenSettings}
        >
          <i className="fa-solid fa-gear"></i>
        </button>
      </div>
    </div>
  );
};