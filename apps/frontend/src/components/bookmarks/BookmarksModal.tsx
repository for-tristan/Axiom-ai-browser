import React, { useEffect, useMemo, useRef, useState } from "react";
import type { BookmarkEntry } from "../../hooks/useBookmarks";
import "./BookmarksPage.css";

interface BookmarksPageProps {
  bookmarks: BookmarkEntry[];
  onNavigate: (url: string) => void;
  onRemoveBookmark: (id: string) => void;
  onAddBookmark: (title: string, url: string, favicon?: string) => void;
  onRemoveBookmarks?: (ids: string[]) => void;
  onRestoreBookmarks?: (items: BookmarkEntry[]) => void;
}

interface ToastState {
  msg: string;
  secondsLeft: number;
  undo?: () => void;
}

interface ConfirmDeleteState {
  ids: string[];
  all?: boolean;
  label: string;
}

const TOAST_SECONDS = 5;

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function faviconCandidates(bm: BookmarkEntry): string[] {
  const list: string[] = [];
  if (bm.favicon) list.push(bm.favicon);
  try {
    const { origin, hostname } = new URL(bm.url);
    list.push(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=64`);
    list.push(`${origin}/favicon.ico`);
  } catch {
    /* ignore invalid URL */
  }
  return Array.from(new Set(list));
}

function BookmarkIcon({ bm }: { bm: BookmarkEntry }) {
  const sources = useMemo(() => faviconCandidates(bm), [bm.favicon, bm.url]);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    setIdx(0);
  }, [sources]);

  const currentSrc = sources[idx];
  const letter = (bm.title || hostOf(bm.url)).trim().charAt(0).toUpperCase() || "?";

  return (
    <span className="bookmarks-page-fav-wrap">
      {currentSrc ? (
        <img
          src={currentSrc}
          alt=""
          className="bookmarks-page-fav"
          onError={() => setIdx((prev) => prev + 1)}
        />
      ) : (
        <span className="bookmarks-page-letter">{letter}</span>
      )}
    </span>
  );
}

export function BookmarksPage({
  bookmarks,
  onNavigate,
  onRemoveBookmark,
  onAddBookmark,
  onRemoveBookmarks,
  onRestoreBookmarks,
}: BookmarksPageProps) {
  const [search, setSearch] = useState("");
  const [isAddingNew, setIsAddingNew] = useState(false);
  const [customTitle, setCustomTitle] = useState("");
  const [customUrl, setCustomUrl] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<ConfirmDeleteState | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const countdownInterval = useRef<number | undefined>(undefined);

  const clearToastTimers = () => {
    if (countdownInterval.current !== undefined) {
      window.clearInterval(countdownInterval.current);
      countdownInterval.current = undefined;
    }
  };

  useEffect(() => () => clearToastTimers(), []);

  useEffect(() => {
    if (!confirmDelete) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setConfirmDelete(null);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [confirmDelete]);

  const showToast = (msg: string, undo?: () => void) => {
    clearToastTimers();
    let remaining = TOAST_SECONDS;
    setToast({ msg, secondsLeft: remaining, undo });

    countdownInterval.current = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearToastTimers();
        setToast(null);
      } else {
        setToast((prev) => (prev ? { ...prev, secondsLeft: remaining } : null));
      }
    }, 1000);
  };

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
    showToast("Bookmark added");
  };

  const executeDeleteMany = (ids: string[], isAll = false) => {
    if (!ids.length) return;
    const removed = bookmarks.filter((b) => ids.includes(b.id));

    if (onRemoveBookmarks) {
      onRemoveBookmarks(ids);
    } else {
      ids.forEach((id) => onRemoveBookmark(id));
    }

    setConfirmDelete(null);

    const canUndo = Boolean(onRestoreBookmarks) || removed.every((item) => Boolean(item.url));
    showToast(
      isAll
        ? "All bookmarks deleted"
        : removed.length === 1
          ? "Bookmark deleted"
          : `${removed.length} bookmarks deleted`,
      canUndo
        ? () => {
            clearToastTimers();
            if (onRestoreBookmarks) {
              onRestoreBookmarks(removed);
            } else {
              removed.forEach((item) => onAddBookmark(item.title, item.url, item.favicon));
            }
            setToast(null);
          }
        : undefined
    );
  };

  const requestDeleteSingle = (bm: BookmarkEntry) => {
    setConfirmDelete({
      ids: [bm.id],
      label: `Delete “${bm.title || hostOf(bm.url) || "this bookmark"}”?`,
    });
  };

  const requestDeleteAll = () => {
    if (!bookmarks.length) {
      showToast("No bookmarks to delete");
      return;
    }
    setConfirmDelete({
      ids: bookmarks.map((b) => b.id),
      all: true,
      label: `Delete all ${bookmarks.length} bookmarks?`,
    });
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
            {bookmarks.length > 0 && (
              <button
                type="button"
                className="delete-all-bm-btn"
                onClick={requestDeleteAll}
              >
                <i className="fa-solid fa-trash-can"></i>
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
            filteredBookmarks.map((bm) => (
              <div key={bm.id} className="bookmarks-page-row">
                <button
                  type="button"
                  className="bookmarks-page-item-btn"
                  onClick={() => onNavigate(bm.url)}
                  title={bm.url}
                >
                  <BookmarkIcon bm={bm} />
                  <div className="bookmarks-page-text">
                    <strong>{bm.title}</strong>
                    <span>{bm.url}</span>
                  </div>
                </button>
                <button
                  type="button"
                  className="bookmarks-page-delete"
                  onClick={() => requestDeleteSingle(bm)}
                  title="Remove bookmark"
                  aria-label="Remove bookmark"
                >
                  <i className="fa-solid fa-trash-can"></i>
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {confirmDelete && (
        <div className="bookmarks-dialog-backdrop" onClick={() => setConfirmDelete(null)}>
          <div
            className="bookmarks-confirm-dialog"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Confirm delete"
          >
            <h4>Confirm delete</h4>
            <p>{confirmDelete.label}</p>
            <div className="bookmarks-confirm-actions">
              <button
                type="button"
                className="bookmarks-btn-secondary"
                onClick={() => setConfirmDelete(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="bookmarks-btn-danger"
                onClick={() => executeDeleteMany(confirmDelete.ids, confirmDelete.all)}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="bm-toast" role="status">
          <span>
            {toast.msg} ({toast.secondsLeft}s)
          </span>
          {toast.undo && (
            <button type="button" onClick={toast.undo}>
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default BookmarksPage;