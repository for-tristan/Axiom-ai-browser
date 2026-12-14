import React, { useMemo, useState } from "react";
import type { BookmarkEntry } from "../../hooks/useBookmarks";
import "./BookmarksPage.css";

interface BookmarksPageProps {
  bookmarks: BookmarkEntry[];
  onNavigate: (url: string) => void;
  onRemoveBookmark: (id: string) => void;
  onAddBookmark: (title: string, url: string, favicon?: string) => void;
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
          <button
            type="button"
            className="add-bm-primary-btn"
            onClick={() => setIsAddingNew((v) => !v)}
          >
            <i className={`fa-solid ${isAddingNew ? "fa-minus" : "fa-plus"}`}></i>
            {isAddingNew ? "Close Form" : "Add Bookmark"}
          </button>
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
                  {bm.favicon ? (
                    <img
                      src={bm.favicon}
                      alt=""
                      className="bookmarks-page-fav"
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                    />
                  ) : (
                    <span className="bookmarks-page-globe">
                      <i className="fa-solid fa-globe"></i>
                    </span>
                  )}
                  <div className="bookmarks-page-text">
                    <strong>{bm.title}</strong>
                    <span>{bm.url}</span>
                  </div>
                </button>
                <button
                  type="button"
                  className="bookmarks-page-delete"
                  onClick={() => onRemoveBookmark(bm.id)}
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
    </div>
  );
}

export default BookmarksPage;