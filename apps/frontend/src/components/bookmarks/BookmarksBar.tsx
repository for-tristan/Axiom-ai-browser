import type { MouseEvent } from "react";
import type { BookmarkEntry } from "../../hooks/useBookmarks";
import { SiteFavicon } from "../common/SiteFavicon";

export type BookmarkItem = BookmarkEntry;

export interface BookmarksBarProps {
  bookmarks: BookmarkItem[];
  onOpenUrl: (url: string, background?: boolean) => void;
  onOpenBookmarksPage: () => void;
  onRemoveBookmark?: (id: string) => void;
  onCloseBar?: () => void;
}

const MAX_VISIBLE_BOOKMARKS = 12;
const HTTP_URL_RE = /^https?:\/\//i;

function isSafeHttpUrl(url: string): boolean {
  return HTTP_URL_RE.test(url.trim());
}

function getBookmarkLabel(bookmark: BookmarkItem): string {
  const title = bookmark.title?.trim();
  if (title) return title;
  try {
    return new URL(bookmark.url).hostname.replace(/^www\./, "");
  } catch {
    return bookmark.url;
  }
}

export function BookmarksBar({
  bookmarks,
  onOpenUrl,
  onOpenBookmarksPage,
  onRemoveBookmark,
  onCloseBar,
}: BookmarksBarProps) {
  const visibleBookmarks = bookmarks.slice(0, MAX_VISIBLE_BOOKMARKS);
  const overflowCount = Math.max(0, bookmarks.length - MAX_VISIBLE_BOOKMARKS);

  const openIfValid = (url: string, background: boolean) => {
    const trimmed = url.trim();
    if (!isSafeHttpUrl(trimmed)) return;
    onOpenUrl(trimmed, background);
  };

  const handleBookmarkClick = (e: MouseEvent<HTMLButtonElement>, url: string) => {
    e.preventDefault();
    const openInBackground = e.ctrlKey || e.metaKey;
    openIfValid(url, openInBackground);
  };

  const handleBookmarkAuxClick = (e: MouseEvent<HTMLButtonElement>, url: string) => {
    if (e.button !== 1) return;
    e.preventDefault();
    openIfValid(url, true);
  };

  return (
    <div
      role="navigation"
      aria-label="Bookmarks bar"
      className="h-[30px] shrink-0 bg-surface-container-low/95 border-b border-outline-subtle/60 px-2.5 flex items-center gap-1 overflow-hidden select-none"
    >
      <div className="flex items-center gap-1 min-w-0 flex-1 overflow-hidden">
        {visibleBookmarks.length === 0 ? (
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-body text-[11px] text-on-surface-variant/80 truncate">
              No bookmarks yet
            </span>
            <button
              type="button"
              onClick={onOpenBookmarksPage}
              className="font-label text-[11px] font-medium text-primary hover:underline underline-offset-2 shrink-0 cursor-pointer transition-colors"
            >
              Open Bookmarks
            </button>
          </div>
        ) : (
          visibleBookmarks.map((bookmark) => {
            const label = getBookmarkLabel(bookmark);
            const valid = isSafeHttpUrl(bookmark.url);
            return (
              <div
                key={bookmark.id}
                className="group relative flex items-center h-[22px] rounded-md hover:bg-surface-container-high/80 transition-colors shrink-0 max-w-[172px]"
              >
                <button
                  type="button"
                  disabled={!valid}
                  onClick={(e) => handleBookmarkClick(e, bookmark.url)}
                  onAuxClick={(e) => handleBookmarkAuxClick(e, bookmark.url)}
                  onMouseDown={(e) => {
                    if (e.button === 1) e.preventDefault();
                  }}
                  title={bookmark.url}
                  className={`flex items-center gap-1.5 h-full px-2 rounded-md text-left min-w-0 ${
                    valid
                      ? "text-on-surface-variant hover:text-on-surface cursor-pointer"
                      : "text-on-surface-variant/45 cursor-not-allowed"
                  } ${onRemoveBookmark ? "group-hover:pr-5 group-focus-within:pr-5" : ""}`}
                >
                  <SiteFavicon
                    url={bookmark.url}
                    favicon={bookmark.favicon}
                    className="w-3.5 h-3.5 rounded-[2px] object-contain shrink-0"
                    iconClassName="text-[13px] text-on-surface-variant shrink-0"
                  />
                  <span className="font-label text-[11px] leading-none truncate max-w-[140px]">
                    {label}
                  </span>
                </button>
                {onRemoveBookmark && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveBookmark(bookmark.id);
                    }}
                    title={`Remove ${label}`}
                    aria-label={`Remove bookmark ${label}`}
                    className="absolute right-0.5 top-1/2 -translate-y-1/2 w-4 h-4 rounded flex items-center justify-center text-on-surface-variant/70 hover:text-on-surface hover:bg-surface-container-highest/90 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[12px]" aria-hidden="true">
                      close
                    </span>
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="flex items-center gap-1 shrink-0 pl-1 border-l border-outline-subtle/50">
        <button
          type="button"
          onClick={onOpenBookmarksPage}
          title={overflowCount > 0 ? `All Bookmarks (+${overflowCount} more)` : "All Bookmarks"}
          aria-label={overflowCount > 0 ? `All Bookmarks, ${overflowCount} more` : "All Bookmarks"}
          className="h-[22px] px-1.5 rounded-md inline-flex items-center gap-1 text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high/80 transition-colors cursor-pointer shrink-0"
        >
          <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
            bookmarks
          </span>
          {overflowCount > 0 && (
            <span className="font-label text-[10px] font-medium px-1 rounded-full bg-surface-container-high text-on-surface-variant leading-[14px]">
              +{overflowCount}
            </span>
          )}
        </button>

        {onCloseBar && (
          <button
            type="button"
            onClick={onCloseBar}
            title="Hide Bookmarks Bar"
            aria-label="Hide bookmarks bar"
            className="w-[22px] h-[22px] rounded-md inline-flex items-center justify-center text-on-surface-variant/75 hover:text-on-surface hover:bg-surface-container-high/80 transition-colors cursor-pointer shrink-0"
          >
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
              close
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
