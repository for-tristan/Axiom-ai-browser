import React, { useEffect, useMemo, useState } from "react";
import type { BookmarkEntry } from "../../hooks/useBookmarks";
import { SiteFavicon } from "../common/SiteFavicon";
import { BookmarkRibbonIcon, TrashBinIcon } from "../common/ToolbarIcons";

interface BookmarksPageProps {
  bookmarks: BookmarkEntry[];
  folders: string[];
  onNavigate: (url: string) => void;
  onRemoveBookmark: (id: string) => void;
  onAddBookmark: (title: string, url: string, favicon?: string, folder?: string) => void;
  onAddFolder: (name: string) => void;
  onRenameFolder: (oldName: string, newName: string) => void;
  onRemoveFolder: (name: string) => void;
  onMoveBookmark: (id: string, folder?: string) => void;
  onReorderFolders: (sourceName: string, targetName: string) => void;
}

type View =
  | { kind: "all" }
  | { kind: "recent" }
  | { kind: "unsorted" }
  | { kind: "folder"; name: string };

const RECENT_LIMIT = 12;

function formatBookmarkDate(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

function urlHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function BookmarksPage({
  bookmarks,
  folders,
  onNavigate,
  onRemoveBookmark,
  onAddBookmark,
  onAddFolder,
  onRenameFolder,
  onRemoveFolder,
  onMoveBookmark,
  onReorderFolders,
}: BookmarksPageProps) {
  const [search, setSearch] = useState("");
  const [isAddingNew, setIsAddingNew] = useState(false);
  const [customTitle, setCustomTitle] = useState("");
  const [customUrl, setCustomUrl] = useState("");
  const [customFolder, setCustomFolder] = useState("");
  const [view, setView] = useState<View>({ kind: "all" });
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [renamingFolder, setRenamingFolder] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deletingFolder, setDeletingFolder] = useState<string | null>(null);
  const [draggedFolder, setDraggedFolder] = useState<string | null>(null);
  const [folderDropTarget, setFolderDropTarget] = useState<string | null>(null);

  useEffect(() => {
    if (!isAddingNew && !deletingFolder) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsAddingNew(false);
        setDeletingFolder(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isAddingNew, deletingFolder]);

  const counts = useMemo(() => {
    const byFolder = (name: string) => bookmarks.filter((b) => b.folder === name).length;
    return {
      all: bookmarks.length,
      recent: Math.min(RECENT_LIMIT, bookmarks.length),
      unsorted: bookmarks.filter((b) => !b.folder).length,
      folders: Object.fromEntries(folders.map((f) => [f, byFolder(f)])),
    };
  }, [bookmarks, folders]);

  const filteredBookmarks = useMemo(() => {
    let list = bookmarks;
    if (view.kind === "recent") {
      list = [...bookmarks].sort((a, b) => b.createdAt - a.createdAt).slice(0, RECENT_LIMIT);
    } else if (view.kind === "unsorted") {
      list = bookmarks.filter((b) => !b.folder);
    } else if (view.kind === "folder") {
      list = bookmarks.filter((b) => b.folder === view.name);
    }
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (b) => b.title.toLowerCase().includes(q) || b.url.toLowerCase().includes(q),
      );
    }
    return list;
  }, [bookmarks, view, search]);

  const heading =
    view.kind === "all"
      ? "All Bookmarks"
      : view.kind === "recent"
        ? "Recently Added"
        : view.kind === "unsorted"
          ? "Unsorted"
          : view.name;

  function isActive(v: View) {
    if (view.kind !== v.kind) return false;
    if (view.kind === "folder" && v.kind === "folder") return view.name === v.name;
    return true;
  }

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customUrl.trim()) return;
    let url = customUrl.trim();
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    let fallbackTitle = url;
    try {
      fallbackTitle = new URL(url).hostname;
    } catch {
      // keep url
    }
    onAddBookmark(customTitle.trim() || fallbackTitle, url, undefined, customFolder || undefined);
    setCustomTitle("");
    setCustomUrl("");
    setCustomFolder("");
    setIsAddingNew(false);
  };

  function handleCreateFolder() {
    setNewFolderName("");
    setIsCreatingFolder(true);
  }

  function submitCreateFolder(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (trimmed) {
      onAddFolder(trimmed);
      setView({ kind: "folder", name: trimmed });
    }
    setNewFolderName("");
    setIsCreatingFolder(false);
  }

  function handleRenameFolder(oldName: string) {
    setRenamingFolder(oldName);
    setRenameValue(oldName);
  }

  function submitRenameFolder(e: React.FormEvent, oldName: string) {
    e.preventDefault();
    const trimmed = renameValue.trim();
    if (trimmed && trimmed !== oldName) {
      onRenameFolder(oldName, trimmed);
      if (view.kind === "folder" && view.name === oldName) {
        setView({ kind: "folder", name: trimmed });
      }
    }
    setRenamingFolder(null);
    setRenameValue("");
  }

  function handleDeleteFolder(name: string) {
    setDeletingFolder(name);
  }

  function confirmDeleteFolder() {
    if (!deletingFolder) return;
    onRemoveFolder(deletingFolder);
    if (view.kind === "folder" && view.name === deletingFolder) setView({ kind: "all" });
    setDeletingFolder(null);
  }

  // Drag a bookmark card → drop onto a folder button moves it there.
  function onCardDragStart(e: React.DragEvent, id: string) {
    e.dataTransfer.setData("text/bookmark-id", id);
    e.dataTransfer.effectAllowed = "move";
  }
  function onFolderDragStart(e: React.DragEvent, folder: string) {
    e.dataTransfer.setData("text/bookmark-folder", folder);
    e.dataTransfer.effectAllowed = "move";
    setDraggedFolder(folder);
  }
  function onFolderDrop(e: React.DragEvent, folder: string | undefined) {
    e.preventDefault();
    setDropTarget(null);
    setFolderDropTarget(null);
    const sourceFolder = e.dataTransfer.getData("text/bookmark-folder");
    if (sourceFolder && folder) {
      onReorderFolders(sourceFolder, folder);
      setDraggedFolder(null);
      return;
    }
    const id = e.dataTransfer.getData("text/bookmark-id");
    if (id) onMoveBookmark(id, folder);
  }
  function onFolderDragOver(e: React.DragEvent, key: string, targetFolder?: string) {
    if (targetFolder && e.dataTransfer.types.includes("text/bookmark-folder")) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setFolderDropTarget(targetFolder);
      return;
    }
    if (e.dataTransfer.types.includes("text/bookmark-id")) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setDropTarget(key);
    }
  }

  const sideBtn = (active: boolean) =>
    `folder-nav-btn w-full px-gutter-md py-gutter-sm rounded-md border flex items-center justify-between gap-gutter-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
      active
        ? "is-active"
        : "border-transparent text-on-surface-variant hover:bg-surface-container/60 hover:text-on-surface"
    }`;

  return (
    <div className="internal-page-container flex-1 w-full flex flex-col min-h-0 bg-surface">
      <div className="internal-page-split flex-1 flex min-h-0 bg-surface canvas-ambient">
        <aside
          aria-label="Bookmark folders"
          className="bookmarks-sidebar border-r border-outline-subtle bg-surface-container-low/55 px-gutter-md py-gutter-xl flex flex-col justify-between gap-gutter-xl"
        >
          <div className="flex flex-col gap-gutter-lg">
            <div className="flex flex-col gap-gutter-xs">
              <button
                type="button"
                className={sideBtn(isActive({ kind: "all" }))}
                onClick={() => setView({ kind: "all" })}
                onDragOver={(e) => onFolderDragOver(e, "all")}
                onDragLeave={() => setDropTarget((t) => (t === "all" ? null : t))}
                onDrop={(e) => onFolderDrop(e, undefined)}
              >
                <span className="flex items-center gap-gutter-md min-w-0">
                  <BookmarkRibbonIcon
                    bookmarked={isActive({ kind: "all" })}
                    size={16}
                    className="shrink-0"
                  />
                  <span className="font-label text-label-md truncate">All Bookmarks</span>
                </span>
                <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">{counts.all}</span>
              </button>
              <button
                type="button"
                className={sideBtn(isActive({ kind: "recent" }))}
                onClick={() => setView({ kind: "recent" })}
              >
                <span className="flex items-center gap-gutter-md min-w-0">
                  <span className="material-symbols-outlined icon-md shrink-0" aria-hidden="true">schedule</span>
                  <span className="font-label text-label-md truncate">Recently Added</span>
                </span>
                <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">{counts.recent}</span>
              </button>
              <button
                type="button"
                className={sideBtn(isActive({ kind: "unsorted" }))}
                onClick={() => setView({ kind: "unsorted" })}
                onDragOver={(e) => onFolderDragOver(e, "unsorted")}
                onDragLeave={() => setDropTarget((t) => (t === "unsorted" ? null : t))}
                onDrop={(e) => onFolderDrop(e, undefined)}
              >
                <span className="flex items-center gap-gutter-md min-w-0">
                  <span className="material-symbols-outlined icon-md shrink-0" aria-hidden="true">inbox</span>
                  <span className="font-label text-label-md truncate">Unsorted</span>
                </span>
                <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">{counts.unsorted}</span>
              </button>
            </div>

            <div className="h-px bg-outline-subtle mx-gutter-sm" />

            <div className="flex flex-col gap-gutter-sm">
              <div className="px-gutter-md flex items-center justify-between">
                <span className="font-label text-label-sm text-on-surface-variant">Folders</span>
                <button
                  type="button"
                  title="Create folder"
                  aria-label="Create new folder"
                  onClick={handleCreateFolder}
                  className="w-6 h-6 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <span className="material-symbols-outlined icon-sm" aria-hidden="true">create_new_folder</span>
                </button>
              </div>

              <div className="flex flex-col gap-gutter-xs">
                {isCreatingFolder && (
                  <form onSubmit={submitCreateFolder} className="flex items-center gap-gutter-xs px-gutter-xs py-1">
                    <input
                      type="text"
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          setIsCreatingFolder(false);
                          setNewFolderName("");
                        }
                      }}
                      placeholder="Folder name..."
                      autoFocus
                      className="flex-1 min-w-0 px-gutter-sm py-1 rounded-md bg-surface border border-outline-focus font-body text-body-sm text-on-surface focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="Save folder"
                      className="w-6 h-6 rounded inline-flex items-center justify-center bg-primary text-on-primary shrink-0"
                    >
                      <span className="material-symbols-outlined icon-xs" aria-hidden="true">check</span>
                    </button>
                    <button
                      type="button"
                      aria-label="Cancel"
                      onClick={() => { setIsCreatingFolder(false); setNewFolderName(""); }}
                      className="w-6 h-6 rounded inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container shrink-0"
                    >
                      <span className="material-symbols-outlined icon-xs" aria-hidden="true">close</span>
                    </button>
                  </form>
                )}
                {folders.length === 0 && !isCreatingFolder && (
                  <p className="px-gutter-md font-body text-body-sm text-on-surface-variant">
                    No folders yet. Click + to create one.
                  </p>
                )}
                {folders.map((folder) => {
                  const key = `folder:${folder}`;
                  const active = isActive({ kind: "folder", name: folder });
                  const isRenaming = renamingFolder === folder;
                  return (
                    <div
                      key={folder}
                      draggable={!isRenaming}
                      onDragStart={(e) => onFolderDragStart(e, folder)}
                      onDragEnd={() => { setDraggedFolder(null); setFolderDropTarget(null); }}
                      onDragOver={(e) => onFolderDragOver(e, key, folder)}
                      onDragLeave={() => {
                        setDropTarget((t) => (t === key ? null : t));
                        setFolderDropTarget((t) => (t === folder ? null : t));
                      }}
                      onDrop={(e) => onFolderDrop(e, folder)}
                      className={`group relative flex items-center rounded-md ${draggedFolder === folder ? "opacity-50" : ""} ${folderDropTarget === folder && draggedFolder !== folder ? "ring-2 ring-primary/70" : ""}`}
                    >
                      {isRenaming ? (
                        <form onSubmit={(e) => submitRenameFolder(e, folder)} className="flex items-center gap-gutter-xs w-full px-gutter-xs py-1">
                          <input
                            type="text"
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") {
                                setRenamingFolder(null);
                                setRenameValue("");
                              }
                            }}
                            autoFocus
                            className="flex-1 min-w-0 px-gutter-sm py-1 rounded-md bg-surface border border-outline-focus font-body text-body-sm text-on-surface focus:outline-none"
                          />
                          <button
                            type="submit"
                            aria-label="Save folder name"
                            className="w-6 h-6 rounded inline-flex items-center justify-center bg-primary text-on-primary shrink-0"
                          >
                            <span className="material-symbols-outlined icon-xs" aria-hidden="true">check</span>
                          </button>
                        </form>
                      ) : (
                        <>
                          <button
                            type="button"
                            className={`${sideBtn(active)} ${dropTarget === key ? "is-drop-target" : ""}`}
                            onClick={() => setView({ kind: "folder", name: folder })}
                          >
                            <span className="flex items-center gap-gutter-md min-w-0">
                              <span className="material-symbols-outlined icon-md shrink-0" aria-hidden="true">folder_open</span>
                              <span className="font-label text-label-md truncate">{folder}</span>
                            </span>
                            <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums group-hover:opacity-0 transition-opacity">
                              {counts.folders[folder] ?? 0}
                            </span>
                          </button>
                          <button
                            type="button"
                            title="Rename folder"
                            aria-label={`Rename ${folder}`}
                            onClick={() => handleRenameFolder(folder)}
                            className="absolute right-7 opacity-0 group-hover:opacity-100 w-5 h-5 rounded inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-opacity duration-hover-shift focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          >
                            <span className="material-symbols-outlined icon-xs" aria-hidden="true">edit</span>
                          </button>
                          <button
                            type="button"
                            title="Delete folder"
                            aria-label={`Delete ${folder}`}
                            onClick={() => handleDeleteFolder(folder)}
                            className="absolute right-1.5 opacity-0 group-hover:opacity-100 w-5 h-5 rounded inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-opacity duration-hover-shift focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          >
                            <TrashBinIcon size={14} />
                          </button>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="px-gutter-md py-gutter-sm rounded-md bg-surface-container-low border border-outline-subtle">
            <p className="font-body text-body-sm text-on-surface-variant">
              Drag any bookmark onto a folder to organize it.
            </p>
          </div>
        </aside>

        <main className="internal-page-main flex-1 min-w-0 min-h-0 flex flex-col overflow-y-auto px-gutter-xl py-gutter-xl gap-gutter-xl">
          <div className="max-w-5xl w-full mx-auto flex flex-col gap-gutter-lg">
            <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-lg border-b border-outline-subtle">
              <div className="flex items-baseline gap-gutter-md">
                <h1 className="font-editorial font-normal tracking-[-0.02em] text-headline-md text-on-surface">Bookmarks</h1>
                <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                  {bookmarks.length} saved
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <div className="relative flex items-center flex-1 min-w-0">
                  <span className="material-symbols-outlined icon-sm text-on-surface-variant absolute left-3 pointer-events-none" aria-hidden="true">search</span>
                  <input
                    type="search"
                    aria-label="Search bookmarks"
                    placeholder="Search bookmarks..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="internal-search-input pl-9 pr-3 py-1.5 w-64 rounded-md bg-surface-container-low border border-outline-subtle font-body text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-outline-focus focus:ring-1 focus:ring-outline-focus focus:outline-none transition-colors duration-focus-glow"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setIsAddingNew(true)}
                  className="px-gutter-md py-1.5 rounded-md bg-primary hover:bg-primary/90 text-on-primary inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <span className="material-symbols-outlined icon-sm" aria-hidden="true">add</span>
                  <span className="font-label text-label-sm text-on-primary">Add Bookmark</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-gutter-md">
              <div className="flex items-center gap-gutter-md">
                <h2 className="font-title text-title-md text-on-surface">{heading}</h2>
                <span className="font-body text-body-sm text-on-surface-variant tabular-nums">
                  {filteredBookmarks.length} items
                </span>
              </div>
              {view.kind === "folder" && (
                <button
                  type="button"
                  onClick={() => handleRenameFolder(view.name)}
                  className="px-gutter-sm py-1 rounded-md text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors duration-hover-shift inline-flex items-center gap-gutter-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <span className="material-symbols-outlined icon-xs" aria-hidden="true">edit</span>
                  <span className="font-label text-label-sm">Rename</span>
                </button>
              )}
            </div>

            {filteredBookmarks.length === 0 ? (
              <div className="relative py-section-lg px-gutter-xl rounded-lg border border-outline-subtle bg-surface-container-low/50 flex flex-col items-center justify-center text-center gap-gutter-md overflow-hidden">
                <div className="empty-glow absolute inset-0 pointer-events-none" aria-hidden="true" />
                <div className="relative z-10 w-20 h-20 rounded-xl bg-surface-container border border-outline-subtle flex items-center justify-center">
                  <span className="material-symbols-outlined icon-lg text-primary" aria-hidden="true">bookmark</span>
                </div>
                <div className="relative z-10 flex flex-col gap-gutter-xs max-w-sm">
                  <h3 className="font-title text-title-md text-on-surface">
                    {search ? "No matches found" : "No bookmarks here yet"}
                  </h3>
                  <p className="font-body text-body-sm text-on-surface-variant text-pretty">
                    {search
                      ? "Try a different search term."
                      : "Save pages here, or drag bookmarks from another view to organize them."}
                  </p>
                </div>
                {!search && (
                  <button
                    type="button"
                    onClick={() => setIsAddingNew(true)}
                    className="relative z-10 mt-gutter-xs px-gutter-lg py-gutter-sm rounded-md bg-primary hover:bg-primary/90 text-on-primary inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span className="material-symbols-outlined icon-sm" aria-hidden="true">add</span>
                    <span className="font-label text-label-md text-on-primary">Add Bookmark</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="bookmarks-grid grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-md items-stretch">
                {filteredBookmarks.map((bm) => (
                  <div
                    key={bm.id}
                    draggable
                    onDragStart={(e) => onCardDragStart(e, bm.id)}
                    className="bookmark-card group relative rounded-lg p-gutter-lg flex flex-col justify-between gap-gutter-md cursor-grab active:cursor-grabbing"
                  >
                    <div className="flex items-start justify-between gap-gutter-sm">
                      <div className="flex items-center gap-gutter-md min-w-0">
                        <button
                          type="button"
                          onClick={() => onNavigate(bm.url)}
                          title={bm.url}
                          aria-label={`Open ${bm.title}`}
                          className="flex items-center gap-gutter-md min-w-0 text-left rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <span className="w-9 h-9 rounded-md bg-surface-container border border-outline-subtle flex items-center justify-center text-primary shrink-0 overflow-hidden">
                            <SiteFavicon url={bm.url} favicon={bm.favicon} className="w-5 h-5 object-contain" iconClassName="icon-md" />
                          </span>
                          <span className="min-w-0">
                            <span className="block font-label text-label-md text-on-surface truncate">{bm.title}</span>
                            <span className="block font-body text-body-sm text-on-surface-variant truncate">{urlHost(bm.url)}</span>
                          </span>
                        </button>
                      </div>
                      <div className="relative shrink-0">
                        <button
                          type="button"
                          aria-label="Remove bookmark"
                          title="Remove bookmark"
                          onClick={() => onRemoveBookmark(bm.id)}
                          className="w-7 h-7 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <TrashBinIcon size={16} />
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-outline-subtle">
                      {bm.folder ? (
                        <span className="inline-flex items-center gap-gutter-xs font-label text-label-sm text-primary">
                          <span className="material-symbols-outlined icon-xs" aria-hidden="true">folder_open</span>
                          {bm.folder}
                        </span>
                      ) : (
                        <span className="font-label text-label-sm text-on-surface-variant">Unsorted</span>
                      )}
                      <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums shrink-0">
                        {formatBookmarkDate(bm.createdAt)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </main>
      </div>

      {isAddingNew && (
        <div
          className="fixed inset-0 z-50 bg-surface/75 backdrop-blur-sm flex items-center justify-center p-gutter-lg"
          onMouseDown={() => setIsAddingNew(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="bookmark-modal-title"
            className="modal-panel rounded-lg p-gutter-xl flex flex-col gap-gutter-lg"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 id="bookmark-modal-title" className="font-title text-title-md text-on-surface">Add Bookmark</h2>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setIsAddingNew(false)}
                className="w-7 h-7 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="material-symbols-outlined icon-md" aria-hidden="true">close</span>
              </button>
            </div>
            <form className="flex flex-col gap-gutter-md" onSubmit={handleAddCustom}>
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="bm-title-input" className="font-label text-label-sm text-on-surface-variant">Title</label>
                <input
                  id="bm-title-input"
                  type="text"
                  placeholder="e.g. Linear Design System"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  autoFocus
                  className="w-full px-gutter-md py-gutter-sm rounded-md bg-surface border border-outline-subtle font-body text-body-sm text-on-surface focus:border-outline-focus focus:ring-1 focus:ring-outline-focus focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="bm-url-input" className="font-label text-label-sm text-on-surface-variant">URL</label>
                <input
                  id="bm-url-input"
                  type="text"
                  required
                  placeholder="https://linear.app"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  className="w-full px-gutter-md py-gutter-sm rounded-md bg-surface border border-outline-subtle font-body text-body-sm text-on-surface focus:border-outline-focus focus:ring-1 focus:ring-outline-focus focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="bm-folder-select" className="font-label text-label-sm text-on-surface-variant">Folder</label>
                <select
                  id="bm-folder-select"
                  value={customFolder}
                  onChange={(e) => setCustomFolder(e.target.value)}
                  className="w-full px-gutter-md py-gutter-sm rounded-md bg-surface border border-outline-subtle font-body text-body-sm text-on-surface focus:border-outline-focus focus:ring-1 focus:ring-outline-focus focus:outline-none"
                >
                  <option value="">Unsorted</option>
                  {folders.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-center justify-end gap-gutter-sm pt-gutter-sm">
                <button
                  type="button"
                  onClick={() => setIsAddingNew(false)}
                  className="px-gutter-md py-gutter-sm rounded-md bg-surface-container border border-outline-subtle text-on-surface-variant hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <span className="font-label text-label-sm">Cancel</span>
                </button>
                <button
                  type="submit"
                  className="px-gutter-md py-gutter-sm rounded-md bg-primary hover:bg-primary/90 text-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <span className="font-label text-label-sm text-on-primary">Save Bookmark</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {deletingFolder && (
        <div className="fixed inset-0 z-50 bg-surface/75 backdrop-blur-sm flex items-center justify-center p-gutter-lg" onMouseDown={() => setDeletingFolder(null)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-folder-title"
            className="modal-panel rounded-lg p-gutter-xl flex flex-col gap-gutter-lg"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <h2 id="delete-folder-title" className="font-title text-title-md text-on-surface">Delete Folder</h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              Delete folder &ldquo;{deletingFolder}&rdquo;? Bookmarks inside it will become unsorted.
            </p>
            <div className="flex items-center justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setDeletingFolder(null)}
                className="px-gutter-md py-gutter-sm rounded-md bg-surface-container border border-outline-subtle text-on-surface-variant hover:text-on-surface"
              >
                <span className="font-label text-label-sm">Cancel</span>
              </button>
              <button
                type="button"
                onClick={confirmDeleteFolder}
                className="px-gutter-md py-gutter-sm rounded-md bg-primary hover:bg-primary/90 text-on-primary"
              >
                <span className="font-label text-label-sm text-on-primary">Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default BookmarksPage;
