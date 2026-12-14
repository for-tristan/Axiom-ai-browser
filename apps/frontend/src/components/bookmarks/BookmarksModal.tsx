import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { BookmarkEntry, BookmarkFolder, ImportedBookmark } from "../../hooks/useBookmarks";
import { BAR_ID, OTHER_ID } from "../../hooks/useBookmarks";
import { buildBookmarksHtml, downloadTextFile, parseBookmarksFile } from "./bookmarkIO";
import "./BookmarksModal.css";

interface BookmarksModalProps {
  isOpen: boolean;
  bookmarks: BookmarkEntry[];
  folders: BookmarkFolder[];
  currentUrl?: string;
  currentTitle?: string;
  currentFavicon?: string;
  isCurrentBookmarked: boolean;
  onClose: () => void;
  onNavigate: (url: string) => void;
  onOpenInNewTab?: (url: string) => void;
  onToggleCurrent: () => void;
  onAddBookmark: (title: string, url: string, favicon?: string, folderId?: string) => boolean | void;
  onUpdateBookmark: (id: string, patch: Partial<Pick<BookmarkEntry, "title" | "url" | "folderId">>) => void;
  onMoveBookmarks: (ids: string[], folderId: string) => void;
  onRemoveBookmarks: (ids: string[]) => void;
  onRestoreBookmarks: (items: BookmarkEntry[]) => void;
  onAddFolder: (name: string) => string | null;
  onRenameFolder: (id: string, name: string) => void;
  onRemoveFolder: (id: string) => void;
  onImportBookmarks: (items: ImportedBookmark[]) => number;
}

type ViewId = "all" | "recent" | string;
type Layout = "grid" | "list";

interface DialogState {
  id?: string;
  title: string;
  url: string;
  folderId: string;
  error: string;
}

interface MenuState {
  id: string;
  right: number;
  top: number;
  btnTop: number;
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

const LAYOUT_KEY = "axiom-bookmarks-layout";
const RECENT_MS = 3 * 24 * 60 * 60 * 1000;
const TOAST_SECONDS = 5;

function hostOf(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ""); }
  catch { return url; }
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

function fmtDate(ts: number) {
  return new Date(ts).toLocaleDateString("en-US", { month: "short", day: "2-digit" });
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
    <span className="bm-icon">
      {currentSrc ? (
        <img
          src={currentSrc}
          alt=""
          onError={() => setIdx((prev) => prev + 1)}
        />
      ) : (
        <span className="bm-icon-letter">{letter}</span>
      )}
    </span>
  );
}

export function BookmarksModal({
  isOpen,
  bookmarks,
  folders,
  currentUrl,
  currentTitle,
  currentFavicon,
  isCurrentBookmarked,
  onClose,
  onNavigate,
  onOpenInNewTab,
  onToggleCurrent,
  onAddBookmark,
  onUpdateBookmark,
  onMoveBookmarks,
  onRemoveBookmarks,
  onRestoreBookmarks,
  onAddFolder,
  onRenameFolder,
  onRemoveFolder,
  onImportBookmarks,
}: BookmarksModalProps) {
  const [view, setView] = useState<ViewId>("all");
  const [search, setSearch] = useState("");
  const [layout, setLayout] = useState<Layout>(() => {
    try { return localStorage.getItem(LAYOUT_KEY) === "list" ? "list" : "grid"; }
    catch { return "grid"; }
  });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ConfirmDeleteState | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const modalRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const countdownInterval = useRef<number | undefined>(undefined);

  const clearToastTimers = () => {
    if (countdownInterval.current !== undefined) {
      window.clearInterval(countdownInterval.current);
      countdownInterval.current = undefined;
    }
  };

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    if (isOpen) {
      setNow(Date.now());
    } else {
      clearToastTimers();
      setMenu(null);
      setDialog(null);
      setConfirmDelete(null);
      setToast(null);
      setSelected(new Set());
      setSearch("");
      setCreatingFolder(false);
      setRenamingId(null);
      setConfirmDeleteId(null);
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [isOpen]);

  /* ---------- derived data ---------- */
  const folderIds = useMemo(() => new Set(folders.map((f) => f.id)), [folders]);
  const activeView: ViewId =
    view === "all" || view === "recent" || view === BAR_ID || view === OTHER_ID || folderIds.has(view) ? view : "all";

  const folderOf = (b: BookmarkEntry) => {
    const id = b.folderId || BAR_ID;
    return id === BAR_ID || id === OTHER_ID || folderIds.has(id) ? id : OTHER_ID;
  };
  const locName = (id: string) =>
    id === BAR_ID ? "Bookmarks Bar" : id === OTHER_ID ? "Other Bookmarks" : folders.find((f) => f.id === id)?.name || "Other Bookmarks";

  const sorted = useMemo(() => [...bookmarks].sort((a, b) => b.createdAt - a.createdAt), [bookmarks]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: bookmarks.length, recent: 0, [BAR_ID]: 0, [OTHER_ID]: 0 };
    folders.forEach((f) => { c[f.id] = 0; });
    bookmarks.forEach((b) => {
      const id = b.folderId || BAR_ID;
      const key = id === BAR_ID || id === OTHER_ID || folderIds.has(id) ? id : OTHER_ID;
      c[key] = (c[key] || 0) + 1;
      if (now - b.createdAt <= RECENT_MS) c.recent += 1;
    });
    return c;
  }, [bookmarks, folders, folderIds, now]);

  const query = search.trim().toLowerCase();
  const list = useMemo(() => {
    if (query) {
      return sorted.filter((b) => b.title.toLowerCase().includes(query) || b.url.toLowerCase().includes(query));
    }
    if (activeView === "all") return sorted;
    if (activeView === "recent") {
      return sorted.filter((b) => now - b.createdAt <= RECENT_MS);
    }
    return sorted.filter((b) => {
      const id = b.folderId || BAR_ID;
      const key = id === BAR_ID || id === OTHER_ID || folderIds.has(id) ? id : OTHER_ID;
      return key === activeView;
    });
  }, [sorted, query, activeView, folderIds, now]);

  const selectedIds = list.filter((b) => selected.has(b.id)).map((b) => b.id);
  const viewTitle = query
    ? "Search results"
    : activeView === "all" ? "All Bookmarks"
    : activeView === "recent" ? "Recently Added"
    : locName(activeView);

  /* ---------- helpers ---------- */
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

  useEffect(() => () => clearToastTimers(), []);

  const changeView = (v: ViewId) => {
    setView(v);
    setSearch("");
    setSelected(new Set());
    setMenu(null);
  };

  const changeLayout = (l: Layout) => {
    setLayout(l);
    try { localStorage.setItem(LAYOUT_KEY, l); } catch { /* ignore */ }
  };

  const toggleSelect = (id: string) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });

  const executeDeleteMany = (ids: string[], isAll = false) => {
    if (!ids.length) return;
    const removed = bookmarks.filter((b) => ids.includes(b.id));
    onRemoveBookmarks(ids);
    setSelected(new Set());
    setMenu(null);
    setConfirmDelete(null);
    showToast(
      isAll
        ? "All bookmarks deleted"
        : removed.length === 1
          ? "Bookmark deleted"
          : `${removed.length} bookmarks deleted`,
      () => {
        clearToastTimers();
        onRestoreBookmarks(removed);
        setToast(null);
      }
    );
  };

  const requestDeleteMany = (ids: string[]) => {
    if (!ids.length) return;
    setMenu(null);
    const label =
      ids.length === 1
        ? `Delete “${bookmarks.find((b) => b.id === ids[0])?.title || "this bookmark"}”?`
        : `Delete ${ids.length} selected bookmarks?`;
    setConfirmDelete({ ids, label });
  };

  const requestDeleteAll = () => {
    if (!bookmarks.length) {
      showToast("No bookmarks to delete");
      return;
    }
    setMenu(null);
    setConfirmDelete({
      ids: bookmarks.map((b) => b.id),
      all: true,
      label: `Delete all ${bookmarks.length} bookmarks?`,
    });
  };

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch { /* ignore */ }
      ta.remove();
    }
    showToast("Link copied");
  };

  const openBookmark = (url: string) => { onNavigate(url); onClose(); };

  const openMenu = (e: React.MouseEvent<HTMLButtonElement>, id: string) => {
    e.stopPropagation();
    if (menu?.id === id) { setMenu(null); return; }
    const mr = modalRef.current?.getBoundingClientRect();
    const br = e.currentTarget.getBoundingClientRect();
    if (!mr) return;
    setMenu({ id, right: mr.right - br.right, top: br.bottom - mr.top + 4, btnTop: br.top - mr.top });
  };

  useLayoutEffect(() => {
    if (!menu || !menuRef.current || !modalRef.current) return;
    const h = menuRef.current.offsetHeight;
    const mh = modalRef.current.offsetHeight;
    let top = menu.top;
    if (top + h > mh - 8) top = Math.max(8, menu.btnTop - h - 4);
    menuRef.current.style.top = `${top}px`;
  }, [menu]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (confirmDelete) { e.stopPropagation(); setConfirmDelete(null); }
      else if (dialog) { e.stopPropagation(); setDialog(null); }
      else if (menu) { e.stopPropagation(); setMenu(null); }
      else if (creatingFolder || renamingId) { e.stopPropagation(); setCreatingFolder(false); setRenamingId(null); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [isOpen, confirmDelete, dialog, menu, creatingFolder, renamingId]);

  /* ---------- add / edit dialog ---------- */
  const openAdd = () => {
    const f = activeView === "all" || activeView === "recent" ? BAR_ID : activeView;
    setMenu(null);
    setDialog({ title: "", url: "", folderId: f, error: "" });
  };
  const openEdit = (bm: BookmarkEntry) => {
    setMenu(null);
    setDialog({ id: bm.id, title: bm.title, url: bm.url, folderId: folderOf(bm), error: "" });
  };

  const saveDialog = (e: FormEvent) => {
    e.preventDefault();
    if (!dialog) return;
    let url = dialog.url.trim();
    if (!url) { setDialog({ ...dialog, error: "Enter a web address" }); return; }
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    try { new URL(url); } catch { setDialog({ ...dialog, error: "That address doesn't look valid" }); return; }
    const clean = (u: string) => u.replace(/\/$/, "").toLowerCase();
    const dup = bookmarks.some((b) => b.id !== dialog.id && clean(b.url) === clean(url));
    if (dup) { setDialog({ ...dialog, error: "This page is already bookmarked" }); return; }
    const title = dialog.title.trim() || hostOf(url);
    if (dialog.id) {
      onUpdateBookmark(dialog.id, { title, url, folderId: dialog.folderId });
      showToast("Bookmark updated");
    } else {
      onAddBookmark(title, url, undefined, dialog.folderId);
      showToast("Bookmark added");
    }
    setDialog(null);
  };

  /* ---------- import / export ---------- */
  const handleImportFile = async (file?: File) => {
    if (!file) return;
    try {
      const items = await parseBookmarksFile(file);
      const n = onImportBookmarks(items);
      showToast(n ? `Imported ${n} bookmark${n === 1 ? "" : "s"}` : "No new bookmarks found in that file");
    } catch {
      showToast("Couldn't read that file");
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleExport = () => {
    if (!bookmarks.length) { showToast("Nothing to export yet"); return; }
    downloadTextFile("axiom-bookmarks.html", buildBookmarksHtml(bookmarks, folders));
    showToast("Bookmarks exported");
  };

  /* ---------- folders ---------- */
  const submitNewFolder = () => {
    const id = onAddFolder(newFolderName);
    setCreatingFolder(false);
    setNewFolderName("");
    if (id) changeView(id);
  };
  const submitRename = () => {
    if (renamingId) onRenameFolder(renamingId, renameValue);
    setRenamingId(null);
  };

  if (!isOpen) return null;

  const menuBm = menu ? bookmarks.find((b) => b.id === menu.id) : undefined;
  const hasCurrent = !!currentUrl && currentUrl !== "about:blank";
  const allLocations: { id: string; name: string }[] = [
    { id: BAR_ID, name: "Bookmarks Bar" },
    { id: OTHER_ID, name: "Other Bookmarks" },
    ...folders.map((f) => ({ id: f.id, name: f.name })),
  ];

  const navItem = (id: ViewId, icon: string, label: string, count: number) => (
    <button
      type="button"
      key={id}
      className={`bm-nav-item ${!query && activeView === id ? "active" : ""}`}
      onClick={() => changeView(id)}
    >
      <i className={icon}></i>
      <span className="bm-nav-label">{label}</span>
      <span className="bm-count">{count}</span>
    </button>
  );

  return (
    <div className="bookmarks-modal-backdrop" onClick={onClose}>
      <div className="bm-modal" ref={modalRef} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Bookmarks">
        {/* ============ Sidebar ============ */}
        <aside className="bm-sidebar">
          <nav className="bm-nav">
            {navItem("all", "fa-solid fa-bookmark", "All Bookmarks", counts.all)}
            {navItem(BAR_ID, "fa-regular fa-star", "Bookmarks Bar", counts[BAR_ID])}
            {navItem(OTHER_ID, "fa-regular fa-folder", "Other Bookmarks", counts[OTHER_ID])}
            {navItem("recent", "fa-regular fa-clock", "Recently Added", counts.recent)}
          </nav>

          <div className="bm-nav-divider" />

          <div className="bm-folders-head">
            <span>Folders</span>
            <button
              type="button"
              className="bm-icon-btn"
              title="New folder"
              aria-label="New folder"
              onClick={() => { setCreatingFolder(true); setNewFolderName(""); }}
            >
              <i className="fa-solid fa-folder-plus"></i>
            </button>
          </div>

          <div className="bm-folders">
            {creatingFolder && (
              <div className="bm-folder-edit">
                <i className="fa-regular fa-folder"></i>
                <input
                  autoFocus
                  value={newFolderName}
                  placeholder="Folder name"
                  onChange={(e) => setNewFolderName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") submitNewFolder(); }}
                  onBlur={() => { if (newFolderName.trim()) submitNewFolder(); else setCreatingFolder(false); }}
                />
              </div>
            )}

            {folders.map((f) => {
              if (renamingId === f.id) {
                return (
                  <div className="bm-folder-edit" key={f.id}>
                    <i className="fa-regular fa-folder-open"></i>
                    <input
                      autoFocus
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") submitRename(); }}
                      onBlur={submitRename}
                    />
                  </div>
                );
              }
              if (confirmDeleteId === f.id) {
                return (
                  <div className="bm-folder-confirm" key={f.id}>
                    <span>Delete “{f.name}”?</span>
                    <button
                      type="button"
                      className="bm-mini danger"
                      onClick={() => {
                        onRemoveFolder(f.id);
                        setConfirmDeleteId(null);
                        if (activeView === f.id) changeView("all");
                        showToast("Folder deleted — its bookmarks moved to Other Bookmarks");
                      }}
                    >
                      Delete
                    </button>
                    <button type="button" className="bm-mini" onClick={() => setConfirmDeleteId(null)}>No</button>
                  </div>
                );
              }
              return (
                <div className={`bm-folder-row ${!query && activeView === f.id ? "active" : ""}`} key={f.id}>
                  <button type="button" className="bm-nav-item" onClick={() => changeView(f.id)}>
                    <i className={`fa-regular ${!query && activeView === f.id ? "fa-folder-open" : "fa-folder"}`}></i>
                    <span className="bm-nav-label">{f.name}</span>
                    <span className="bm-count">{counts[f.id] || 0}</span>
                  </button>
                  <span className="bm-folder-actions">
                    <button
                      type="button"
                      className="bm-icon-btn"
                      title="Rename folder"
                      aria-label="Rename folder"
                      onClick={() => { setRenamingId(f.id); setRenameValue(f.name); }}
                    >
                      <i className="fa-solid fa-pen"></i>
                    </button>
                    <button
                      type="button"
                      className="bm-icon-btn"
                      title="Delete folder"
                      aria-label="Delete folder"
                      onClick={() => setConfirmDeleteId(f.id)}
                    >
                      <i className="fa-solid fa-trash-can"></i>
                    </button>
                  </span>
                </div>
              );
            })}

            {folders.length === 0 && !creatingFolder && <p className="bm-folders-empty">No folders yet</p>}
          </div>
        </aside>

        {/* ============ Main ============ */}
        <section className="bm-main">
          <header className="bm-header">
            <div className="bm-title">
              <h3>Bookmarks</h3>
              <span className="bm-mono">{bookmarks.length} saved</span>
            </div>

            <div className="bm-tools">
              <label className="bm-search">
                <i className="fa-solid fa-magnifying-glass"></i>
                <input
                  type="text"
                  placeholder="Search bookmarks..."
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setSelected(new Set()); }}
                />
                {search && (
                  <button type="button" onClick={() => setSearch("")} aria-label="Clear search">
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                )}
              </label>
              <button type="button" className="bm-btn" onClick={() => fileRef.current?.click()} title="Import bookmarks (.html or .json)">
                <i className="fa-solid fa-upload"></i><span>Import</span>
              </button>
              <button type="button" className="bm-btn" onClick={handleExport} title="Export bookmarks as an .html file">
                <i className="fa-solid fa-download"></i><span>Export</span>
              </button>
              {bookmarks.length > 0 && (
                <button type="button" className="bm-btn danger" onClick={requestDeleteAll} title="Delete all bookmarks">
                  <i className="fa-solid fa-trash-can"></i><span>Delete All</span>
                </button>
              )}
              <button type="button" className="bm-btn primary" onClick={openAdd}>
                <i className="fa-solid fa-plus"></i><span>Add Bookmark</span>
              </button>
              <button type="button" className="bm-close" onClick={onClose} title="Close" aria-label="Close">
                <i className="fa-solid fa-xmark"></i>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".html,.htm,.json,text/html,application/json"
                hidden
                onChange={(e) => handleImportFile(e.target.files?.[0])}
              />
            </div>
          </header>

          {hasCurrent && (
            <div className="bm-current">
              <div className="bm-current-info">
                {currentFavicon ? (
                  <img src={currentFavicon} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                ) : (
                  <i className="fa-solid fa-globe"></i>
                )}
                <div>
                  <strong>{currentTitle || currentUrl}</strong>
                  <span>{currentUrl}</span>
                </div>
              </div>
              <button type="button" className={`bm-btn ${isCurrentBookmarked ? "saved" : ""}`} onClick={onToggleCurrent}>
                <i className={`fa-${isCurrentBookmarked ? "solid" : "regular"} fa-star`}></i>
                <span>{isCurrentBookmarked ? "Saved" : "Save Tab"}</span>
              </button>
            </div>
          )}

          <div className="bm-subheader">
            <div className="bm-subtitle">
              <h4>{viewTitle}</h4>
              <span className="bm-mono">{list.length} item{list.length === 1 ? "" : "s"}</span>
            </div>
            <div className="bm-layout-toggle" role="group" aria-label="Layout">
              <button type="button" className={layout === "grid" ? "active" : ""} onClick={() => changeLayout("grid")}>
                <i className="fa-solid fa-border-all"></i> Grid
              </button>
              <button type="button" className={layout === "list" ? "active" : ""} onClick={() => changeLayout("list")}>
                <i className="fa-solid fa-list"></i> List
              </button>
            </div>
          </div>

          <div className="bm-content">
            {list.length === 0 ? (
              <div className="bm-empty">
                <i className={query ? "fa-solid fa-magnifying-glass" : "fa-regular fa-star"}></i>
                <p>{query ? "No bookmarks match your search" : "Nothing here yet"}</p>
                <span>
                  {query
                    ? "Try a different word."
                    : "Click the star in the address bar, or use “Add Bookmark” to save a page."}
                </span>
              </div>
            ) : (
              <div className={layout === "grid" ? "bm-grid" : "bm-rows"}>
                {list.map((bm) => {
                  const isSel = selected.has(bm.id);
                  return (
                    <div key={bm.id} className={`bm-card ${isSel ? "selected" : ""}`}>
                      <div className="bm-card-top">
                        <input
                          type="checkbox"
                          className="bm-check"
                          checked={isSel}
                          onChange={() => toggleSelect(bm.id)}
                          aria-label={`Select ${bm.title}`}
                        />
                        <button type="button" className="bm-card-main" onClick={() => openBookmark(bm.url)} title={bm.url}>
                          <BookmarkIcon bm={bm} />
                          <span className="bm-card-text">
                            <span className="bm-card-title">{bm.title}</span>
                            <span className="bm-card-url">{hostOf(bm.url)}</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          className="bm-more"
                          onClick={(e) => openMenu(e, bm.id)}
                          aria-label="More actions"
                          title="More"
                        >
                          <i className="fa-solid fa-ellipsis-vertical"></i>
                        </button>
                      </div>
                      <div className="bm-card-foot">
                        <button type="button" className="bm-chip" onClick={() => changeView(folderOf(bm))} title="Show this folder">
                          {locName(folderOf(bm))}
                        </button>
                        <span className="bm-mono bm-date">{fmtDate(bm.createdAt)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {selectedIds.length > 0 && (
            <div className="bm-bulk">
              <span className="bm-bulk-count">{selectedIds.length} selected</span>
              <button type="button" className="bm-mini" onClick={() => setSelected(new Set(list.map((b) => b.id)))}>
                Select all
              </button>
              <select
                value=""
                aria-label="Move selected to"
                onChange={(e) => {
                  if (!e.target.value) return;
                  onMoveBookmarks(selectedIds, e.target.value);
                  showToast(`Moved ${selectedIds.length} to ${locName(e.target.value)}`);
                  setSelected(new Set());
                }}
              >
                <option value="">Move to…</option>
                {allLocations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
              <button type="button" className="bm-mini danger" onClick={() => requestDeleteMany(selectedIds)}>
                <i className="fa-solid fa-trash-can"></i> Delete
              </button>
              <button type="button" className="bm-mini" onClick={() => setSelected(new Set())} aria-label="Clear selection">
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>
          )}
        </section>

        {/* ============ Card dropdown menu ============ */}
        {menu && menuBm && (
          <>
            <div className="bm-menu-overlay" onClick={() => setMenu(null)} />
            <div className="bm-menu" ref={menuRef} style={{ right: menu.right, top: menu.top }} role="menu">
              <button type="button" role="menuitem" onClick={() => openBookmark(menuBm.url)}>
                <i className="fa-solid fa-arrow-up-right-from-square"></i> Open
              </button>
              {onOpenInNewTab && (
                <button type="button" role="menuitem" onClick={() => { onOpenInNewTab(menuBm.url); onClose(); }}>
                  <i className="fa-regular fa-window-restore"></i> Open in new tab
                </button>
              )}
              <button type="button" role="menuitem" onClick={() => { copyLink(menuBm.url); setMenu(null); }}>
                <i className="fa-regular fa-copy"></i> Copy link
              </button>
              <button type="button" role="menuitem" onClick={() => openEdit(menuBm)}>
                <i className="fa-solid fa-pen"></i> Edit
              </button>
              <div className="bm-menu-label">Move to</div>
              {allLocations.map((l) => (
                <button
                  type="button"
                  role="menuitem"
                  key={l.id}
                  className={folderOf(menuBm) === l.id ? "current" : ""}
                  onClick={() => {
                    if (folderOf(menuBm) !== l.id) {
                      onMoveBookmarks([menuBm.id], l.id);
                      showToast(`Moved to ${l.name}`);
                    }
                    setMenu(null);
                  }}
                >
                  <i className={`fa-regular ${folderOf(menuBm) === l.id ? "fa-circle-check" : "fa-folder"}`}></i> {l.name}
                </button>
              ))}
              <div className="bm-menu-sep" />
              <button type="button" role="menuitem" className="danger" onClick={() => requestDeleteMany([menuBm.id])}>
                <i className="fa-solid fa-trash-can"></i> Delete
              </button>
            </div>
          </>
        )}

        {/* ============ Add / Edit dialog ============ */}
        {dialog && (
          <div className="bm-dialog-backdrop" onClick={() => setDialog(null)}>
            <form className="bm-dialog" onClick={(e) => e.stopPropagation()} onSubmit={saveDialog}>
              <h4>{dialog.id ? "Edit bookmark" : "Add bookmark"}</h4>
              <label>
                <span>Title</span>
                <input
                  autoFocus={!!dialog.id}
                  value={dialog.title}
                  placeholder="My favorite site"
                  onChange={(e) => setDialog({ ...dialog, title: e.target.value, error: "" })}
                />
              </label>
              <label>
                <span>Address</span>
                <input
                  autoFocus={!dialog.id}
                  value={dialog.url}
                  placeholder="https://example.com"
                  onChange={(e) => setDialog({ ...dialog, url: e.target.value, error: "" })}
                />
              </label>
              <label>
                <span>Save in</span>
                <select value={dialog.folderId} onChange={(e) => setDialog({ ...dialog, folderId: e.target.value })}>
                  {allLocations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </label>
              {dialog.error && <p className="bm-dialog-error">{dialog.error}</p>}
              <div className="bm-dialog-actions">
                <button type="button" className="bm-btn" onClick={() => setDialog(null)}>Cancel</button>
                <button type="submit" className="bm-btn primary">{dialog.id ? "Save" : "Add Bookmark"}</button>
              </div>
            </form>
          </div>
        )}

        {/* ============ Confirm delete dialog ============ */}
        {confirmDelete && (
          <div className="bm-dialog-backdrop" onClick={() => setConfirmDelete(null)}>
            <div className="bm-dialog" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Confirm delete">
              <h4>Confirm delete</h4>
              <p style={{ margin: "8px 0 18px" }}>{confirmDelete.label}</p>
              <div className="bm-dialog-actions">
                <button type="button" className="bm-btn" onClick={() => setConfirmDelete(null)}>Cancel</button>
                <button
                  type="button"
                  className="bm-btn danger"
                  onClick={() => executeDeleteMany(confirmDelete.ids, confirmDelete.all)}
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ============ Toast / Snackbar (5s timer + Undo) ============ */}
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
    </div>
  );
}
export default BookmarksModal;
