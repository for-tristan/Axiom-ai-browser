import React, { useMemo, useState } from "react";
import type { BookmarkEntry } from "../../hooks/useBookmarks";

interface BookmarksPageProps {
  bookmarks: BookmarkEntry[];
  onNavigate: (url: string) => void;
  onRemoveBookmark: (id: string) => void;
  onAddBookmark: (title: string, url: string, favicon?: string) => void;
}

function formatBookmarkDate(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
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
    <div className="flex-1 w-full flex flex-col min-h-0 bg-surface">

      <div className="flex-1 flex min-h-0 bg-surface canvas-ambient">
        <aside
          aria-label="Bookmark folders"
          className="bookmarks-sidebar border-r border-outline-subtle bg-surface-container-low/55 px-gutter-md py-gutter-xl flex flex-col justify-between gap-gutter-xl"
        >
          <div className="flex flex-col gap-gutter-lg">
            <div className="flex flex-col gap-gutter-xs">
              <button
                type="button"
                className="folder-nav-btn is-active w-full px-gutter-md py-gutter-sm rounded-md border border-transparent flex items-center justify-between gap-gutter-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="flex items-center gap-gutter-md min-w-0">
                  <span
                    className="material-symbols-outlined icon-md text-primary shrink-0"
                    aria-hidden="true"
                  >
                    bookmarks
                  </span>
                  <span className="font-label text-label-md truncate">All Bookmarks</span>
                </span>
                <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                  {bookmarks.length}
                </span>
              </button>
              <button
                type="button"
                className="folder-nav-btn w-full px-gutter-md py-gutter-sm rounded-md border border-transparent text-on-surface-variant hover:bg-surface-container/60 hover:text-on-surface flex items-center justify-between gap-gutter-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="flex items-center gap-gutter-md min-w-0">
                  <span
                    className="material-symbols-outlined icon-md shrink-0"
                    aria-hidden="true"
                  >
                    star
                  </span>
                  <span className="font-label text-label-md truncate">Bookmarks Bar</span>
                </span>
                <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                  3
                </span>
              </button>
              <button
                type="button"
                className="folder-nav-btn w-full px-gutter-md py-gutter-sm rounded-md border border-transparent text-on-surface-variant hover:bg-surface-container/60 hover:text-on-surface flex items-center justify-between gap-gutter-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="flex items-center gap-gutter-md min-w-0">
                  <span
                    className="material-symbols-outlined icon-md shrink-0"
                    aria-hidden="true"
                  >
                    folder
                  </span>
                  <span className="font-label text-label-md truncate">Other Bookmarks</span>
                </span>
                <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                  1
                </span>
              </button>
              <button
                type="button"
                className="folder-nav-btn w-full px-gutter-md py-gutter-sm rounded-md border border-transparent text-on-surface-variant hover:bg-surface-container/60 hover:text-on-surface flex items-center justify-between gap-gutter-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="flex items-center gap-gutter-md min-w-0">
                  <span
                    className="material-symbols-outlined icon-md shrink-0"
                    aria-hidden="true"
                  >
                    schedule
                  </span>
                  <span className="font-label text-label-md truncate">Recently Added</span>
                </span>
                <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                  4
                </span>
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
                  className="w-6 h-6 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <span className="material-symbols-outlined icon-sm" aria-hidden="true">
                    create_new_folder
                  </span>
                </button>
              </div>

              <div className="flex flex-col gap-gutter-xs">
                {[
                  { name: "Design Systems", count: 2 },
                  { name: "AI Research", count: 2 },
                  { name: "Engineering", count: 1 },
                  { name: "Reading List", count: 0 },
                ].map((folder) => (
                  <div key={folder.name} className="group relative flex items-center">
                    <button
                      type="button"
                      className="folder-nav-btn w-full px-gutter-md py-gutter-sm rounded-md border border-transparent flex items-center justify-between gap-gutter-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary text-on-surface-variant hover:bg-surface-container/60 hover:text-on-surface"
                    >
                      <span className="flex items-center gap-gutter-md min-w-0">
                        <span
                          className="material-symbols-outlined icon-md shrink-0"
                          aria-hidden="true"
                        >
                          folder_open
                        </span>
                        <span className="font-label text-label-md truncate">{folder.name}</span>
                      </span>
                      <span className="flex items-center gap-gutter-xs shrink-0">
                        <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                          {folder.count}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      title="Rename folder"
                      aria-label={`Rename ${folder.name}`}
                      className="absolute right-8 opacity-0 group-hover:opacity-100 w-5 h-5 rounded inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-opacity duration-hover-shift focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <span className="material-symbols-outlined icon-xs" aria-hidden="true">
                        edit
                      </span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="px-gutter-md py-gutter-sm rounded-md bg-surface-container-low border border-outline-subtle">
            <p className="font-body text-body-sm text-on-surface-variant">
              Drag any bookmark onto a folder to organize.
            </p>
          </div>
        </aside>

        <main className="flex-1 min-w-0 flex flex-col px-gutter-xl py-gutter-xl gap-gutter-xl">
          <div className="max-w-5xl w-full mx-auto flex flex-col gap-gutter-lg">
            <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-lg border-b border-outline-subtle">
              <div className="flex items-baseline gap-gutter-md">
                <h1 className="font-headline text-headline-md text-on-surface">Bookmarks</h1>
                <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                  {bookmarks.length} saved
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <div className="relative flex items-center">
                  <span
                    className="material-symbols-outlined icon-sm text-on-surface-variant absolute left-3 pointer-events-none"
                    aria-hidden="true"
                  >
                    search
                  </span>
                  <input
                    type="search"
                    aria-label="Search bookmarks"
                    placeholder="Search bookmarks..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="pl-9 pr-3 py-1.5 w-64 rounded-md bg-surface-container-low border border-outline-subtle font-body text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-outline-focus focus:ring-1 focus:ring-outline-focus focus:outline-none transition-colors duration-focus-glow"
                  />
                </div>
                <button
                  type="button"
                  className="px-gutter-md py-1.5 rounded-md bg-surface-container-low border border-outline-subtle hover:bg-surface-container hover:text-on-surface text-on-surface-variant inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <span className="material-symbols-outlined icon-sm" aria-hidden="true">
                    upload
                  </span>
                  <span className="font-label text-label-sm">Import</span>
                </button>
                <button
                  type="button"
                  className="px-gutter-md py-1.5 rounded-md bg-surface-container-low border border-outline-subtle hover:bg-surface-container hover:text-on-surface text-on-surface-variant inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <span className="material-symbols-outlined icon-sm" aria-hidden="true">
                    download
                  </span>
                  <span className="font-label text-label-sm">Export</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsAddingNew(true)}
                  className="px-gutter-md py-1.5 rounded-md bg-primary hover:bg-primary-60 text-on-primary inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <span className="material-symbols-outlined icon-sm" aria-hidden="true">
                    add
                  </span>
                  <span className="font-label text-label-sm text-on-primary">Add Bookmark</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-gutter-md">
              <div className="flex items-center gap-gutter-md">
                <h2 className="font-title text-title-md text-on-surface">All Bookmarks</h2>
                <span className="font-body text-body-sm text-on-surface-variant tabular-nums">
                  {filteredBookmarks.length} items
                </span>
              </div>
              <div className="flex items-center gap-gutter-sm">
                <div
                  hidden
                  className="flex items-center gap-gutter-xs px-gutter-sm py-1 rounded-md bg-accent-purple-soft/50 border border-primary/30"
                >
                  <span className="font-label text-label-sm text-primary-90 px-gutter-xs tabular-nums">
                    0 selected
                  </span>
                  <button
                    type="button"
                    className="px-gutter-sm py-0.5 rounded text-on-surface hover:bg-surface-container transition-colors duration-hover-shift inline-flex items-center gap-gutter-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span className="material-symbols-outlined icon-xs" aria-hidden="true">
                      drive_file_move
                    </span>
                    <span className="font-label text-label-sm">Move</span>
                  </button>
                  <button
                    type="button"
                    className="px-gutter-sm py-0.5 rounded text-on-surface hover:bg-surface-container transition-colors duration-hover-shift inline-flex items-center gap-gutter-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span className="material-symbols-outlined icon-xs" aria-hidden="true">
                      delete
                    </span>
                    <span className="font-label text-label-sm">Delete</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Clear selection"
                    className="w-5 h-5 rounded inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span className="material-symbols-outlined icon-xs" aria-hidden="true">
                      close
                    </span>
                  </button>
                </div>

                <div
                  className="flex items-center rounded-md bg-surface-container-low border border-outline-subtle p-0.5"
                  role="group"
                  aria-label="View mode"
                >
                  <button
                    type="button"
                    aria-label="Grid view"
                    aria-pressed="true"
                    className="px-gutter-sm py-1 rounded inline-flex items-center gap-gutter-xs bg-surface-container text-on-surface transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span className="material-symbols-outlined icon-sm" aria-hidden="true">
                      grid_view
                    </span>
                    <span className="font-label text-label-sm">Grid</span>
                  </button>
                  <button
                    type="button"
                    aria-label="List view"
                    aria-pressed="false"
                    className="px-gutter-sm py-1 rounded inline-flex items-center gap-gutter-xs text-on-surface-variant hover:text-on-surface transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span className="material-symbols-outlined icon-sm" aria-hidden="true">
                      view_list
                    </span>
                    <span className="font-label text-label-sm">List</span>
                  </button>
                </div>
              </div>
            </div>

            {filteredBookmarks.length === 0 ? (
              <div className="relative py-section-lg px-gutter-xl rounded-lg border border-outline-subtle bg-surface-container-low/50 flex flex-col items-center justify-center text-center gap-gutter-md overflow-hidden">
                <div
                  className="empty-glow absolute inset-0 pointer-events-none"
                  aria-hidden="true"
                />
                <div className="relative z-10 w-20 h-20 rounded-xl bg-surface-container border border-outline-subtle flex items-center justify-center">
                  <span
                    className="material-symbols-outlined icon-lg text-primary"
                    aria-hidden="true"
                  >
                    bookmark
                  </span>
                </div>
                <div className="relative z-10 flex flex-col gap-gutter-xs max-w-sm">
                  <h3 className="font-title text-title-md text-on-surface">
                    {search ? "No matches found" : "No bookmarks here yet"}
                  </h3>
                  <p className="font-body text-body-sm text-on-surface-variant text-pretty">
                    {search
                      ? "Try a different search term."
                      : "Save pages to this folder or drag bookmarks from another collection to keep them organized."}
                  </p>
                </div>
                {!search && (
                  <button
                    type="button"
                    onClick={() => setIsAddingNew(true)}
                    className="relative z-10 mt-gutter-xs px-gutter-lg py-gutter-sm rounded-md bg-primary hover:bg-primary-60 text-on-primary inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span className="material-symbols-outlined icon-sm" aria-hidden="true">
                      add
                    </span>
                    <span className="font-label text-label-md text-on-primary">Add Bookmark</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-md items-stretch">
                {filteredBookmarks.map((bm) => (
                  <div
                    key={bm.id}
                    draggable="true"
                    data-bookmark-id={bm.id}
                    className="bookmark-card group relative rounded-lg p-gutter-lg flex flex-col justify-between gap-gutter-md cursor-grab active:cursor-grabbing"
                  >
                    <div className="flex items-start justify-between gap-gutter-sm">
                      <div className="flex items-center gap-gutter-md min-w-0">
                        <button
                          type="button"
                          aria-label="Select bookmark"
                          className="w-5 h-5 rounded border border-outline-subtle bg-surface text-transparent group-hover:border-neutral-30 inline-flex items-center justify-center shrink-0 transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <span className="material-symbols-outlined icon-xs" aria-hidden="true">
                            check
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigate(bm.url)}
                          title={bm.url}
                          aria-label={`Open ${bm.title}`}
                          className="flex items-center gap-gutter-md min-w-0 text-left rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <span className="w-9 h-9 rounded-md bg-surface-container border border-outline-subtle flex items-center justify-center text-primary-70 shrink-0 overflow-hidden">
                            {bm.favicon ? (
                              <img
                                src={bm.favicon}
                                alt=""
                                className="w-5 h-5 object-contain"
                              />
                            ) : (
                              <span
                                className="material-symbols-outlined icon-md"
                                aria-hidden="true"
                              >
                                public
                              </span>
                            )}
                          </span>
                          <span className="min-w-0">
                            <span className="block font-label text-label-md text-on-surface truncate">
                              {bm.title}
                            </span>
                            <span className="block font-body text-body-sm text-on-surface-variant truncate">
                              {urlHost(bm.url)}
                            </span>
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
                          <span className="material-symbols-outlined icon-md" aria-hidden="true">
                            delete
                          </span>
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-outline-subtle">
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
        <div className="fixed inset-0 z-50 bg-surface/75 backdrop-blur-sm flex items-center justify-center p-gutter-lg">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="bookmark-modal-title"
            className="modal-panel rounded-lg p-gutter-xl flex flex-col gap-gutter-lg"
          >
            <div className="flex items-center justify-between">
              <h2
                id="bookmark-modal-title"
                className="font-title text-title-md text-on-surface"
              >
                Add Bookmark
              </h2>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setIsAddingNew(false)}
                className="w-7 h-7 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="material-symbols-outlined icon-md" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <form className="flex flex-col gap-gutter-md" onSubmit={handleAddCustom}>
              <div className="flex flex-col gap-gutter-xs">
                <label
                  htmlFor="bm-title-input"
                  className="font-label text-label-sm text-on-surface-variant"
                >
                  Title
                </label>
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
                <label
                  htmlFor="bm-url-input"
                  className="font-label text-label-sm text-on-surface-variant"
                >
                  URL
                </label>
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
                <label
                  htmlFor="bm-folder-select"
                  className="font-label text-label-sm text-on-surface-variant"
                >
                  Folder
                </label>
                <select
                  id="bm-folder-select"
                  defaultValue=""
                  className="w-full px-gutter-md py-gutter-sm rounded-md bg-surface border border-outline-subtle font-body text-body-sm text-on-surface focus:border-outline-focus focus:ring-1 focus:ring-outline-focus focus:outline-none"
                >
                  <option value="">Unsorted</option>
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
                  className="px-gutter-md py-gutter-sm rounded-md bg-primary hover:bg-primary-60 text-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <span className="font-label text-label-sm text-on-primary">Save Bookmark</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default BookmarksPage;
