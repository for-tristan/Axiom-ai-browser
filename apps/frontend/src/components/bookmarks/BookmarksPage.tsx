import React, { useEffect, useMemo, useRef, useState } from "react";
import type { BookmarkEntry } from "../../hooks/useBookmarks";
import "./BookmarksPage.css";

interface BookmarksPageProps {
  bookmarks: BookmarkEntry[];
  onNavigate: (url: string) => void;
  onRemoveBookmark: (id: string) => void;
  onAddBookmark: (title: string, url: string, favicon?: string) => void;
}

interface DeletedItemSnapshot {
  bookmark: BookmarkEntry;
  index: number;
}

interface PendingDelete {
  items: DeletedItemSnapshot[];
  message: string;
}

const LAST_DELETED_STORAGE_KEY = "axiom-bookmarks-last-deleted";

function getHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function getFallbackLetter(title: string, url: string): string {
  const source = (title || getHostname(url) || "?").trim();
  return source.charAt(0).toUpperCase() || "?";
}

function BookmarkIcon({ bookmark }: { bookmark: BookmarkEntry }) {
  const [stage, setStage] = useState<"custom" | "google" | "letter">(() =>
    bookmark.favicon ? "custom" : "google"
  );

  useEffect(() => {
    setStage(bookmark.favicon ? "custom" : "google");
  }, [bookmark.id, bookmark.favicon, bookmark.url]);

  const host = useMemo(() => getHostname(bookmark.url), [bookmark.url]);
  const letter = useMemo(
    () => getFallbackLetter(bookmark.title, bookmark.url),
    [bookmark.title, bookmark.url]
  );

  if (stage === "letter" || !host) {
    return (
      <span className="bookmarks-page-fav-wrap" aria-hidden="true">
        <span className="bookmarks-page-letter">{letter}</span>
      </span>
    );
  }

  const src =
    stage === "custom" && bookmark.favicon
      ? bookmark.favicon
      : `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=32`;

  return (
    <span className="bookmarks-page-fav-wrap" aria-hidden="true">
      <img
        src={src}
        alt=""
        className="bookmarks-page-fav"
        onError={() => {
          if (stage === "custom") {
            setStage("google");
          } else {
            setStage("letter");
          }
        }}
      />
    </span>
  );
}

function readStoredLastDeleted(): DeletedItemSnapshot[] {
  try {
    const raw = sessionStorage.getItem(LAST_DELETED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function BookmarksPage({
  bookmarks,
  onNavigate,
  onRemoveBookmark,
  onAddBookmark,
}: BookmarksPageProps) {
  const [search, setSearch] = useState("");
  const [isAddingNew, setIsAddingNew] = useState(false);
  const [customTitle, setCustomTitle] = useState("");
  const [customUrl, setCustomUrl] = useState("");

  const [confirmTarget, setConfirmTarget] = useState<
    | { type: "single"; bookmark: BookmarkEntry; index: number }
    | { type: "all" }
    | null
  >(null);

  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const [lastDeleted, setLastDeleted] = useState<DeletedItemSnapshot[]>(() =>
    readStoredLastDeleted()
  );
  const undoTimerRef = useRef<number | null>(null);

  const clearUndoTimer = () => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearUndoTimer();
  }, []);

  useEffect(() => {
    try {
      if (lastDeleted.length > 0) {
        sessionStorage.setItem(LAST_DELETED_STORAGE_KEY, JSON.stringify(lastDeleted));
      } else {
        sessionStorage.removeItem(LAST_DELETED_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, [lastDeleted]);

  const filteredBookmarks = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return bookmarks;
    return bookmarks.filter(
      (b) => b.title.toLowerCase().includes(q) || b.url.toLowerCase().includes(q)
    );
  }, [bookmarks, search]);

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customUrl.trim()) return;
    let url = customUrl.trim();
    if (!/^https?:\/\//i.test(url)) {
      url = `https://${url}`;
    }
    let fallbackTitle = url;
    try {
      fallbackTitle = new URL(url).hostname;
    } catch {
      // keep url
    }
    onAddBookmark(customTitle.trim() || fallbackTitle, url);
    setCustomTitle("");
    setCustomUrl("");
    setIsAddingNew(false);
  };

  const startUndoToast = (items: DeletedItemSnapshot[], message: string) => {
    clearUndoTimer();
    setLastDeleted(items);
    setPendingDelete({ items, message });
    undoTimerRef.current = window.setTimeout(() => {
      setPendingDelete(null);
      undoTimerRef.current = null;
    }, 5000);
  };

  const handleConfirmDelete = () => {
    if (!confirmTarget) return;

    if (confirmTarget.type === "single") {
      const { bookmark, index } = confirmTarget;
      onRemoveBookmark(bookmark.id);
      startUndoToast(
        [{ bookmark, index }],
        `Removed "${bookmark.title || bookmark.url}"`
      );
    } else if (confirmTarget.type === "all") {
      const snapshot = bookmarks.map((bookmark, index) => ({ bookmark, index }));
      if (snapshot.length > 0) {
        snapshot.forEach(({ bookmark }) => onRemoveBookmark(bookmark.id));
        startUndoToast(
          snapshot,
          `Deleted ${snapshot.length} bookmark${snapshot.length === 1 ? "" : "s"}`
        );
      }
    }

    setConfirmTarget(null);
  };

  const restoreSnapshot = (items: DeletedItemSnapshot[]) => {
    const existingUrls = new Set(bookmarks.map((b) => b.url));
    const sorted = [...items].sort((a, b) => a.index - b.index);
    sorted.forEach(({ bookmark }) => {
      if (!existingUrls.has(bookmark.url)) {
        onAddBookmark(bookmark.title, bookmark.url, bookmark.favicon);
        existingUrls.add(bookmark.url);
      }
    });
  };

  const handleUndo = () => {
    if (!pendingDelete) return;
    clearUndoTimer();
    restoreSnapshot(pendingDelete.items);
    setPendingDelete(null);
    setLastDeleted([]);
  };

  const handleRestoreLastDeleted = () => {
    if (lastDeleted.length === 0) return;
    clearUndoTimer();
    restoreSnapshot(lastDeleted);
    setPendingDelete(null);
    setLastDeleted([]);
  };

  return (
    <div className="bookmarks-full-page">
      <div className="bookmarks-page-shell">
        <header className="bookmarks-page-header">
          <div>
            <span className="internal-page-route">axiom://bookmarks</span>
            <h1>Bookmarks</h1>
            <span>
              {bookmarks.length} saved page{bookmarks.length === 1 ? "" : "s"}
            </span>
          </div>
          <div className="bookmarks-header-actions">
            {lastDeleted.length > 0 && (
              <button
                type="button"
                className="bookmarks-btn-secondary"
                onClick={handleRestoreLastDeleted}
              >
                <i className="fa-solid fa-rotate-left"></i>
                Restore Last Deleted ({lastDeleted.length})
              </button>
            )}
            {bookmarks.length > 0 && (
              <button
                type="button"
                className="delete-all-bm-btn"
                onClick={() => setConfirmTarget({ type: "all" })}
              >
                <i className="fa-solid fa-trash"></i>
                Delete All
              </button>
            )}
            <button
              type="button"
              className="add-bm-primary-btn"
              onClick={() => setIsAddingNew((v) => !v)}
            >
              <i className={`fa-solid ${isAddingNew ? "fa-minus" : "fa-plus"}`}></i>
              {isAddingNew ? "Close Form" : "Add Bookmark"}
            </button>
          </div>
        </header>

        <div className="bookmarks-page-tools">
          <div className="bookmarks-page-search">
            <i className="fa-solid fa-magnifying-glass"></i>
            <input
              type="text"
              placeholder="Search bookmarks by title or URL..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button type="button" onClick={() => setSearch("")} aria-label="Clear search">
                <i className="fa-solid fa-xmark"></i>
              </button>
            )}
          </div>
        </div>

        {isAddingNew && (
          <form className="bookmarks-add-card" onSubmit={handleAddCustom}>
            <input
              type="text"
              placeholder="Title (optional)"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              autoFocus
            />
            <input
              type="text"
              placeholder="https://example.com"
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              required
            />
            <div className="bookmarks-add-actions">
              <button type="button" onClick={() => setIsAddingNew(false)}>
                Cancel
              </button>
              <button type="submit" className="save-bm-btn">
                Save Bookmark
              </button>
            </div>
          </form>
        )}

        <div className="bookmarks-page-list">
          {filteredBookmarks.length === 0 ? (
            <div className="bookmarks-page-empty">
              <i className="fa-regular fa-star"></i>
              <p>{search ? "No bookmarks match your search" : "No bookmarks saved yet"}</p>
              <span>Click the star icon in the navigation bar on any page to bookmark it.</span>
            </div>
          ) : (
            filteredBookmarks.map((bm) => {
              const originalIndex = bookmarks.findIndex((item) => item.id === bm.id);
              return (
                <div key={bm.id} className="bookmarks-page-row">
                  <button
                    type="button"
                    className="bookmarks-page-item-btn"
                    onClick={() => onNavigate(bm.url)}
                    title={bm.url}
                  >
                    <BookmarkIcon bookmark={bm} />
                    <div className="bookmarks-page-text">
                      <strong>{bm.title}</strong>
                      <span>{bm.url}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    className="bookmarks-page-delete"
                    onClick={() =>
                      setConfirmTarget({
                        type: "single",
                        bookmark: bm,
                        index: originalIndex >= 0 ? originalIndex : 0,
                      })
                    }
                    title="Remove bookmark"
                    aria-label="Remove bookmark"
                  >
                    <i className="fa-solid fa-trash-can"></i>
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {confirmTarget && (
        <div
          className="bookmarks-dialog-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setConfirmTarget(null)}
        >
          <div className="bookmarks-confirm-dialog" onClick={(e) => e.stopPropagation()}>
            <h4>
              {confirmTarget.type === "all" ? "Delete all bookmarks?" : "Remove bookmark?"}
            </h4>
            <p>
              {confirmTarget.type === "all"
                ? `This will remove all ${bookmarks.length} saved bookmark${
                    bookmarks.length === 1 ? "" : "s"
                  }. You can undo for 5 seconds after deleting.`
                : `Are you sure you want to remove "${
                    confirmTarget.bookmark.title || confirmTarget.bookmark.url
                  }"? You can undo for 5 seconds.`}
            </p>
            <div className="bookmarks-confirm-actions">
              <button
                type="button"
                className="bookmarks-btn-secondary"
                onClick={() => setConfirmTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="bookmarks-btn-danger"
                onClick={handleConfirmDelete}
              >
                {confirmTarget.type === "all" ? "Delete All" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

     {pendingDelete && (
        <div className="bm-toast" role="status" aria-live="polite">
          <span>{pendingDelete.message}</span>
          <button type="button" onClick={handleUndo}>
            Undo
          </button>
        </div>
      )}
    </div>
  );
}

export default BookmarksPage;