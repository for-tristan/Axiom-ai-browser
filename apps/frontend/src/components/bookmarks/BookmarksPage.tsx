import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  | { kind: "recent" }
  | { kind: "folder"; folderId: string };

const LAST_DELETED_STORAGE_KEY = "axiom-bookmarks-last-deleted";
const CUSTOM_META_STORAGE_KEY = "axiom-bookmarks-custom-meta";

interface BookmarkLocalMeta {
  folderId?: string;
  addedDate?: string;
}

const DEFAULT_FOLDERS: BookmarkFolderItem[] = [
  { id: "design-systems", name: "Design Systems" },
  { id: "ai-research", name: "AI Research" },
  { id: "engineering", name: "Engineering" },
  { id: "reading-list", name: "Reading List" },
];

function formatShortDate(input?: unknown): string {
  if (typeof input === "number" && Number.isFinite(input)) {
    const d = new Date(input);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString("en-US", { month: "short", day: "2-digit" });
    }
  }
  if (typeof input === "string" && input.trim()) {
    const d = new Date(input);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString("en-US", { month: "short", day: "2-digit" });
    }
    return input.trim();
  }
  return "Dec 12";
}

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
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const itemKey = `${bookmark.id}|${bookmark.favicon || ""}|${bookmark.url}`;
  const host = useMemo(() => getHostname(bookmark.url), [bookmark.url]);
  const letter = useMemo(
    () => getFallbackLetter(bookmark.title, bookmark.url),
    [bookmark.title, bookmark.url]
  );

  const stage: "custom" | "google" | "letter" = useMemo(() => {
    if (failedKey === `${itemKey}|google`) return "letter";
    if (failedKey === `${itemKey}|custom`) return host ? "google" : "letter";
    if (bookmark.favicon) return "custom";
    return host ? "google" : "letter";
  }, [bookmark.favicon, failedKey, host, itemKey]);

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
          setFailedKey(
            stage === "custom" ? `${itemKey}|custom` : `${itemKey}|google`
          );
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

function readStoredMeta(): Record<string, BookmarkLocalMeta> {
  try {
    const raw = localStorage.getItem(CUSTOM_META_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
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

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [localMeta, setLocalMeta] = useState<Record<string, BookmarkLocalMeta>>(
    () => readStoredMeta()
  );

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

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_META_STORAGE_KEY, JSON.stringify(localMeta));
    } catch {
      // ignore storage errors
    }
  }, [localMeta]);

  useEffect(() => {
    if (!openMenuId) return;
    const handleOutsideClick = () => setOpenMenuId(null);
    window.addEventListener("click", handleOutsideClick);
    return () => window.removeEventListener("click", handleOutsideClick);
  }, [openMenuId]);

  const getFolderIdForBookmark = useCallback(
    (bookmark: BookmarkEntry): string | undefined => {
      const anyBm = bookmark as BookmarkEntry & {
        folderId?: string;
        folder?: string;
        category?: string;
      };
      return (
        localMeta[bookmark.id]?.folderId ||
        localMeta[bookmark.url]?.folderId ||
        anyBm.folderId ||
        anyBm.folder ||
        anyBm.category
      );
    },
    [localMeta]
  );

  const getDateLabelForBookmark = (bookmark: BookmarkEntry): string => {
    const anyBm = bookmark as BookmarkEntry & {
      createdAt?: string | number;
      dateAdded?: string | number;
      addedAt?: string | number;
      date?: string;
    };
    return (
      localMeta[bookmark.id]?.addedDate ||
      localMeta[bookmark.url]?.addedDate ||
      formatShortDate(
        anyBm.dateAdded || anyBm.createdAt || anyBm.addedAt || anyBm.date
      )
    );
  };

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
        const fid = getFolderIdForBookmark(b);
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
  }, [folders, customFolders, bookmarks, getFolderIdForBookmark]);

  const activeFilterLabel = useMemo(() => {
    if (activeFilter.kind === "all") return "All Bookmarks";
    if (activeFilter.kind === "bar") return "Bookmarks Bar";
    if (activeFilter.kind === "other") return "Other Bookmarks";
    if (activeFilter.kind === "recent") return "Recently Added";
    const found = availableFolders.find((f) => f.id === activeFilter.folderId);
    return found ? found.name : "Folder";
  }, [activeFilter, availableFolders]);

  const filteredBookmarks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = bookmarks.filter((b) => {
      const matchesSearch =
        !q ||
        b.title.toLowerCase().includes(q) ||
        b.url.toLowerCase().includes(q);
      if (!matchesSearch) return false;

      if (activeFilter.kind === "all") return true;
      if (activeFilter.kind === "recent") return true;
      if (activeFilter.kind === "bar") {
        return getFolderIdForBookmark(b) === "bookmarks-bar";
      }
      if (activeFilter.kind === "other") {
        const fid = getFolderIdForBookmark(b);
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
      const fid = getFolderIdForBookmark(b);
      return (
        fid === activeFilter.folderId ||
        Boolean(
          targetFolder &&
            fid &&
            fid.toLowerCase() === targetFolder.name.toLowerCase()
        )
      );
    });

    if (activeFilter.kind === "recent") {
      return [...list].reverse().slice(0, 6);
    }
    return list;
  }, [bookmarks, search, activeFilter, availableFolders, getFolderIdForBookmark]);

  const toggleSelectBookmark = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const assignBookmarkFolder = (bookmark: BookmarkEntry, folderId?: string) => {
    const todayLabel = new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "2-digit",
    });
    setLocalMeta((prev) => ({
      ...prev,
      [bookmark.id]: {
        ...prev[bookmark.id],
        folderId,
        addedDate: prev[bookmark.id]?.addedDate || todayLabel,
      },
      [bookmark.url]: {
        ...prev[bookmark.url],
        folderId,
        addedDate: prev[bookmark.url]?.addedDate || todayLabel,
      },
    }));
    setOpenMenuId(null);
  };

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
    const todayLabel = new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "2-digit",
    });
    if (targetFolder) {
      setLocalMeta((prev) => ({
        ...prev,
        [url]: { folderId: targetFolder, addedDate: todayLabel },
      }));
    }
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
      const folderSnapshot = getFolderIdForBookmark(bookmark);
      onRemoveBookmark(bookmark.id);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(bookmark.id);
        return next;
      });
      startUndoToast(
        [
          {
            bookmark: { ...bookmark, folderId: folderSnapshot } as BookmarkEntry,
            index,
          },
        ],
        `Removed "${bookmark.title || bookmark.url}"`
      );
    } else if (confirmTarget.type === "all") {
      const snapshot = bookmarks.map((bookmark, index) => ({
        bookmark: {
          ...bookmark,
          folderId: getFolderIdForBookmark(bookmark),
        } as BookmarkEntry,
        index,
      }));
      if (snapshot.length > 0) {
        snapshot.forEach(({ bookmark }) => onRemoveBookmark(bookmark.id));
        setSelectedIds(new Set());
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
      const fid = getFolderIdForBookmark(bookmark);
      if (fid) {
        setLocalMeta((prev) => ({
          ...prev,
          [bookmark.url]: { ...prev[bookmark.url], folderId: fid },
        }));
      }
      if (!existingUrls.has(bookmark.url)) {
        onAddBookmark(bookmark.title, bookmark.url, bookmark.favicon, fid);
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

  const recentCount = Math.min(bookmarks.length, 6);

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
                    (b) => getFolderIdForBookmark(b) === "bookmarks-bar"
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
              <span className="bookmarks-nav-count">
                {
                  bookmarks.filter((b) => {
                    const fid = getFolderIdForBookmark(b);
                    return (
                      !fid ||
                      (!availableFolders.some(
                        (f) =>
                          f.id === fid ||
                          f.name.toLowerCase() === fid.toLowerCase()
                      ) &&
                        fid !== "bookmarks-bar")
                    );
                  }).length
                }
              </span>
            </button>

            <button
              type="button"
              className={`bookmarks-nav-item ${
                activeFilter.kind === "recent" ? "is-active" : ""
              }`}
              onClick={() => setActiveFilter({ kind: "recent" })}
            >
              <span className="bookmarks-nav-left">
                <i className="fa-regular fa-clock"></i>
                <span>Recently Added</span>
              </span>
              <span className="bookmarks-nav-count">{recentCount}</span>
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
            <div className="bookmarks-title-row">
              <h1>Bookmarks</h1>
              <span className="bookmarks-saved-count">
                {bookmarks.length} saved
              </span>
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
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M8 2.5v7.5m0 0l-3-3m3 3l3-3M3 12.5h10"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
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

            <div
              className="bookmarks-view-toggle"
              role="group"
              aria-label="View mode"
            >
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
                const fid = getFolderIdForBookmark(bm);
                const folderName =
                  fid === "bookmarks-bar"
                    ? "Bookmarks Bar"
                    : availableFolders.find(
                        (f) =>
                          f.id === fid ||
                          (fid && fid.toLowerCase() === f.name.toLowerCase())
                      )?.name || "Other Bookmarks";
                const isChecked = selectedIds.has(bm.id);
                const dateLabel = getDateLabelForBookmark(bm);

                return (
                  <div
                    key={bm.id}
                    className={`bookmarks-page-card ${
                      isChecked ? "is-selected" : ""
                    }`}
                  >
                    <div className="bookmarks-card-top">
                      <label className="bookmarks-card-check-wrap">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectBookmark(bm.id)}
                          aria-label={`Select ${bm.title}`}
                        />
                        <span className="bookmarks-card-checkmark"></span>
                      </label>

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

                      <div
                        className="bookmarks-card-menu-wrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="bookmarks-card-more-btn"
                          onClick={() =>
                            setOpenMenuId((prev) =>
                              prev === bm.id ? null : bm.id
                            )
                          }
                          aria-label="Bookmark options"
                        >
                          <i className="fa-solid fa-ellipsis-vertical"></i>
                        </button>

                        {openMenuId === bm.id && (
                          <div className="bookmarks-card-menu" role="menu">
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setOpenMenuId(null);
                                onNavigate(bm.url);
                              }}
                            >
                              Open link
                            </button>
                            <div className="bookmarks-menu-divider" />
                            <span className="bookmarks-menu-label">
                              Move to folder
                            </span>
                            {availableFolders.map((f) => (
                              <button
                                key={f.id}
                                type="button"
                                role="menuitem"
                                onClick={() => assignBookmarkFolder(bm, f.id)}
                              >
                                {f.name}
                              </button>
                            ))}
                            <div className="bookmarks-menu-divider" />
                            <button
                              type="button"
                              role="menuitem"
                              className="is-danger"
                              onClick={() => {
                                setOpenMenuId(null);
                                setConfirmTarget({
                                  type: "single",
                                  bookmark: bm,
                                  index: originalIndex >= 0 ? originalIndex : 0,
                                });
                              }}
                            >
                              Delete
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="bookmarks-card-footer">
                      <span className="bookmarks-card-tag">{folderName}</span>
                      <span className="bookmarks-card-date">{dateLabel}</span>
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