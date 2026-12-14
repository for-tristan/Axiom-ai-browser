import React, { useEffect, useMemo, useRef, useState } from "react";
import type { BookmarkEntry } from "../../hooks/useBookmarks";
import "./BookmarksPage.css";

export interface BookmarkFolderItem {
  id: string;
  name: string;
  count?: number;
}

interface BookmarksPageProps {
  bookmarks: BookmarkEntry[];
  folders?: BookmarkFolderItem[];
  onNavigate: (url: string) => void;
  onRemoveBookmark: (id: string) => void;
  onAddBookmark: (
    title: string,
    url: string,
    favicon?: string,
    folderId?: string
  ) => void;
  onCreateFolder?: (name: string) => void;
}

interface DeletedItemSnapshot {
  bookmark: BookmarkEntry;
  index: number;
}

interface PendingDelete {
  items: DeletedItemSnapshot[];
  message: string;
}

type ViewFilter =
  | { kind: "all" }
  | { kind: "bar" }
  | { kind: "other" }
  | { kind: "folder"; folderId: string };

const LAST_DELETED_STORAGE_KEY = "axiom-bookmarks-last-deleted";

const DEFAULT_FOLDERS: BookmarkFolderItem[] = [
  { id: "design-systems", name: "Design Systems" },
  { id: "ai-research", name: "AI Research" },
  { id: "engineering", name: "Engineering" },
  { id: "reading-list", name: "Reading List" },
];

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

function getBookmarkFolderId(bookmark: BookmarkEntry): string | undefined {
  const anyBm = bookmark as BookmarkEntry & {
    folderId?: string;
    folder?: string;
    category?: string;
  };
  return anyBm.folderId || anyBm.folder || anyBm.category;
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
      : `https://www.google.com/s2/favicons?domain=${encodeURIComponent(
          host
        )}&sz=32`;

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
  folders,
  onNavigate,
  onRemoveBookmark,
  onAddBookmark,
  onCreateFolder,
}: BookmarksPageProps) {
  const [search, setSearch] = useState("");
  const [layoutMode, setLayoutMode] = useState<"grid" | "list">("grid");
  const [activeFilter, setActiveFilter] = useState<ViewFilter>({ kind: "all" });
  const [customFolders, setCustomFolders] = useState<BookmarkFolderItem[]>([]);
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");

  const [isAddingNew, setIsAddingNew] = useState(false);
  const [customTitle, setCustomTitle] = useState("");
  const [customUrl, setCustomUrl] = useState("");
  const [selectedFolderId, setSelectedFolderId] = useState<string>("");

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
  const importInputRef = useRef<HTMLInputElement | null>(null);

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
        sessionStorage.setItem(
          LAST_DELETED_STORAGE_KEY,
          JSON.stringify(lastDeleted)
        );
      } else {
        sessionStorage.removeItem(LAST_DELETED_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, [lastDeleted]);

  const availableFolders = useMemo(() => {
    const base = folders && folders.length > 0 ? folders : DEFAULT_FOLDERS;
    const merged = [...base];
    customFolders.forEach((cf) => {
      if (!merged.some((f) => f.id === cf.id)) {
        merged.push(cf);
      }
    });
    return merged.map((folder) => {
      const count = bookmarks.filter((b) => {
        const fid = getBookmarkFolderId(b);
        return (
          fid === folder.id ||
          (fid && fid.toLowerCase() === folder.name.toLowerCase())
        );
      }).length;
      return {
        ...folder,
        count: typeof folder.count === "number" ? folder.count : count,
      };
    });
  }, [folders, customFolders, bookmarks]);

  const activeFilterLabel = useMemo(() => {
    if (activeFilter.kind === "all") return "All Bookmarks";
    if (activeFilter.kind === "bar") return "Bookmarks Bar";
    if (activeFilter.kind === "other") return "Other Bookmarks";
    const found = availableFolders.find((f) => f.id === activeFilter.folderId);
    return found ? found.name : "Folder";
  }, [activeFilter, availableFolders]);

  const filteredBookmarks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookmarks.filter((b) => {
      const matchesSearch =
        !q ||
        b.title.toLowerCase().includes(q) ||
        b.url.toLowerCase().includes(q);
      if (!matchesSearch) return false;

      if (activeFilter.kind === "all") return true;
      if (activeFilter.kind === "bar") {
        return getBookmarkFolderId(b) === "bookmarks-bar";
      }
      if (activeFilter.kind === "other") {
        const fid = getBookmarkFolderId(b);
        return (
          !fid ||
          (!availableFolders.some(
            (f) =>
              f.id === fid || f.name.toLowerCase() === fid.toLowerCase()
          ) &&
            fid !== "bookmarks-bar")
        );
      }
      const targetFolder = availableFolders.find(
        (f) => f.id === activeFilter.folderId
      );
      const fid = getBookmarkFolderId(b);
      return (
        fid === activeFilter.folderId ||
        Boolean(
          targetFolder &&
            fid &&
            fid.toLowerCase() === targetFolder.name.toLowerCase()
        )
      );
    });
  }, [bookmarks, search, activeFilter, availableFolders]);

  const handleCreateFolderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    const id = `${trimmed.toLowerCase().replace(/\s+/g, "-")}-${Date.now()}`;
    if (onCreateFolder) {
      onCreateFolder(trimmed);
    }
    setCustomFolders((prev) => [...prev, { id, name: trimmed, count: 0 }]);
    setNewFolderName("");
    setIsCreatingFolder(false);
  };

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
    const targetFolder =
      selectedFolderId ||
      (activeFilter.kind === "folder" ? activeFilter.folderId : undefined);
    onAddBookmark(customTitle.trim() || fallbackTitle, url, undefined, targetFolder);
    setCustomTitle("");
    setCustomUrl("");
    setSelectedFolderId("");
    setIsAddingNew(false);
  };

  const handleExportBookmarks = () => {
    const dataStr = JSON.stringify(bookmarks, null, 2);
    const blob = new Blob([dataStr], { type: "application/json" });
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = "axiom-bookmarks.json";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(href);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        const existingUrls = new Set(bookmarks.map((b) => b.url));
        parsed.forEach((item) => {
          if (item && typeof item.url === "string" && item.url.trim()) {
            const cleanUrl = item.url.trim();
            if (!existingUrls.has(cleanUrl)) {
              onAddBookmark(
                typeof item.title === "string" && item.title.trim()
                  ? item.title.trim()
                  : getHostname(cleanUrl),
                cleanUrl,
                typeof item.favicon === "string" ? item.favicon : undefined,
                typeof item.folderId === "string" ? item.folderId : undefined
              );
              existingUrls.add(cleanUrl);
            }
          }
        });
      }
    } catch {
      // ignore invalid file
    } finally {
      e.target.value = "";
    }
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
          `Deleted ${snapshot.length} bookmark${
            snapshot.length === 1 ? "" : "s"
          }`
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
        onAddBookmark(
          bookmark.title,
          bookmark.url,
          bookmark.favicon,
          getBookmarkFolderId(bookmark)
        );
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
        <aside className="bookmarks-sidebar" aria-label="Bookmark folders">
          <nav className="bookmarks-nav-group">
            <button
              type="button"
              className={`bookmarks-nav-item ${
                activeFilter.kind === "all" ? "is-active" : ""
              }`}
              onClick={() => setActiveFilter({ kind: "all" })}
            >
              <span className="bookmarks-nav-left">
                <i className="fa-solid fa-bookmark"></i>
                <span>All Bookmarks</span>
              </span>
              <span className="bookmarks-nav-count">{bookmarks.length}</span>
            </button>

            <button
              type="button"
              className={`bookmarks-nav-item ${
                activeFilter.kind === "bar" ? "is-active" : ""
              }`}
              onClick={() => setActiveFilter({ kind: "bar" })}
            >
              <span className="bookmarks-nav-left">
                <i className="fa-regular fa-star"></i>
                <span>Bookmarks Bar</span>
              </span>
              <span className="bookmarks-nav-count">
                {
                  bookmarks.filter(
                    (b) => getBookmarkFolderId(b) === "bookmarks-bar"
                  ).length
                }
              </span>
            </button>

            <button
              type="button"
              className={`bookmarks-nav-item ${
                activeFilter.kind === "other" ? "is-active" : ""
              }`}
              onClick={() => setActiveFilter({ kind: "other" })}
            >
              <span className="bookmarks-nav-left">
                <i className="fa-regular fa-folder"></i>
                <span>Other Bookmarks</span>
              </span>
            </button>
          </nav>

          <div className="bookmarks-folders-section">
            <div className="bookmarks-folders-header">
              <span>Folders</span>
              <button
                type="button"
                className="bookmarks-folder-add-btn"
                onClick={() => setIsCreatingFolder((v) => !v)}
                title="New Folder"
                aria-label="New Folder"
              >
                <i className="fa-regular fa-folder-plus"></i>
              </button>
            </div>

            {isCreatingFolder && (
              <form
                className="bookmarks-new-folder-form"
                onSubmit={handleCreateFolderSubmit}
              >
                <input
                  type="text"
                  placeholder="Folder name..."
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  autoFocus
                />
                <button type="submit">Add</button>
              </form>
            )}

            <div className="bookmarks-folder-list">
              {availableFolders.map((folder) => {
                const isSelected =
                  activeFilter.kind === "folder" &&
                  activeFilter.folderId === folder.id;
                return (
                  <button
                    key={folder.id}
                    type="button"
                    className={`bookmarks-nav-item ${
                      isSelected ? "is-active" : ""
                    }`}
                    onClick={() =>
                      setActiveFilter({ kind: "folder", folderId: folder.id })
                    }
                  >
                    <span className="bookmarks-nav-left">
                      <i className="fa-regular fa-folder"></i>
                      <span>{folder.name}</span>
                    </span>
                    <span className="bookmarks-nav-count">
                      {folder.count ?? 0}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        <main className="bookmarks-main-panel">
          <header className="bookmarks-page-header">
            <div className="bookmarks-title-block">
              <span className="internal-page-route">axiom://bookmarks</span>
              <div className="bookmarks-title-row">
                <h1>Bookmarks</h1>
                <span className="bookmarks-saved-pill">
                  {bookmarks.length} saved
                </span>
              </div>
            </div>

            <div className="bookmarks-page-search">
              <i className="fa-solid fa-magnifying-glass"></i>
              <input
                type="text"
                placeholder="Search bookmarks..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              )}
            </div>

            <div className="bookmarks-header-actions">
              <input
                ref={importInputRef}
                type="file"
                accept="application/json"
                style={{ display: "none" }}
                onChange={handleImportFile}
              />
              <button
                type="button"
                className="bookmarks-btn-secondary"
                onClick={() => importInputRef.current?.click()}
              >
                <i className="fa-solid fa-arrow-up-from-bracket"></i>
                Import
              </button>

              <button
                type="button"
                className="bookmarks-btn-secondary"
                onClick={handleExportBookmarks}
              >
                <i className="fa-solid fa-arrow-down-to-line"></i>
                Export
              </button>

              {lastDeleted.length > 0 && (
                <button
                  type="button"
                  className="bookmarks-btn-secondary"
                  onClick={handleRestoreLastDeleted}
                >
                  <i className="fa-solid fa-rotate-left"></i>
                  Restore ({lastDeleted.length})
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
                <i
                  className={`fa-solid ${isAddingNew ? "fa-minus" : "fa-plus"}`}
                ></i>
                {isAddingNew ? "Close Form" : "Add Bookmark"}
              </button>
            </div>
          </header>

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
              <select
                value={selectedFolderId}
                onChange={(e) => setSelectedFolderId(e.target.value)}
                className="bookmarks-folder-select"
              >
                <option value="">No Folder</option>
                {availableFolders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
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

          <div className="bookmarks-section-toolbar">
            <div className="bookmarks-section-heading">
              <strong>{activeFilterLabel}</strong>
              <span>
                {filteredBookmarks.length} item
                {filteredBookmarks.length === 1 ? "" : "s"}
              </span>
            </div>

            <div className="bookmarks-view-toggle" role="group" aria-label="View mode">
              <button
                type="button"
                className={`bookmarks-view-btn ${
                  layoutMode === "grid" ? "is-active" : ""
                }`}
                onClick={() => setLayoutMode("grid")}
              >
                <i className="fa-solid fa-border-all"></i>
                Grid
              </button>
              <button
                type="button"
                className={`bookmarks-view-btn ${
                  layoutMode === "list" ? "is-active" : ""
                }`}
                onClick={() => setLayoutMode("list")}
              >
                <i className="fa-solid fa-list"></i>
                List
              </button>
            </div>
          </div>

          <div
            className={`bookmarks-page-list ${
              layoutMode === "grid" ? "is-grid" : "is-list"
            }`}
          >
            {filteredBookmarks.length === 0 ? (
              <div className="bookmarks-page-empty">
                <i className="fa-regular fa-star"></i>
                <p>
                  {search
                    ? "No bookmarks match your search"
                    : "No bookmarks in this view yet"}
                </p>
                <span>
                  Click the star icon in the navigation bar on any page to
                  bookmark it.
                </span>
              </div>
            ) : (
              filteredBookmarks.map((bm) => {
                const originalIndex = bookmarks.findIndex(
                  (item) => item.id === bm.id
                );
                const folderName = availableFolders.find((f) => {
                  const fid = getBookmarkFolderId(bm);
                  return (
                    f.id === fid ||
                    (fid && fid.toLowerCase() === f.name.toLowerCase())
                  );
                })?.name;

                return (
                  <div key={bm.id} className="bookmarks-page-card">
                    <button
                      type="button"
                      className="bookmarks-page-item-btn"
                      onClick={() => onNavigate(bm.url)}
                      title={bm.url}
                    >
                      <BookmarkIcon bookmark={bm} />
                      <div className="bookmarks-page-text">
                        <strong>{bm.title}</strong>
                        <span>{getHostname(bm.url) || bm.url}</span>
                      </div>
                    </button>

                    <div className="bookmarks-card-footer">
                      <span className="bookmarks-card-tag">
                        {folderName || "All Bookmarks"}
                      </span>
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
                  </div>
                );
              })
            )}
          </div>
        </main>
      </div>

      {confirmTarget && (
        <div
          className="bookmarks-dialog-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setConfirmTarget(null)}
        >
          <div
            className="bookmarks-confirm-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <h4>
              {confirmTarget.type === "all"
                ? "Delete all bookmarks?"
                : "Remove bookmark?"}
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