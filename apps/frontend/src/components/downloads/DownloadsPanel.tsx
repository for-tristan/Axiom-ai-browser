import { useMemo, useState } from "react";
import type { DownloadItem } from "../../hooks/useDownloads";

interface DownloadsPanelProps {
  downloads: DownloadItem[];
  onRemove: (id: number) => void;
  onClearCompleted: () => void;
  onPause: (id: number) => void;
  onCancel: (id: number) => void;
  onOpenFile: (filePath: string) => void;
  onShowInFolder: (filePath: string) => void;
}

type FilterType = "all" | "downloading" | "completed" | "failed";

/** Map a file name / mime to a Material Symbols ligature name. */
function fileIcon(fileName: string, mimeType?: string): string {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  if (
    mimeType?.startsWith("image/") ||
    ["png", "jpg", "jpeg", "gif", "svg", "webp", "bmp"].includes(ext)
  )
    return "image";
  if (mimeType?.startsWith("video/") || ["mp4", "webm", "avi", "mov", "mkv"].includes(ext))
    return "movie";
  if (mimeType?.startsWith("audio/") || ["mp3", "wav", "ogg", "flac", "m4a"].includes(ext))
    return "music_note";
  if (["pdf"].includes(ext)) return "picture_as_pdf";
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return "folder_zip";
  if (["doc", "docx"].includes(ext)) return "description";
  if (["xls", "xlsx", "csv"].includes(ext)) return "table_chart";
  if (["ppt", "pptx"].includes(ext)) return "slideshow";
  if (["txt", "md", "rtf"].includes(ext)) return "article";
  if (
    [
      "js",
      "ts",
      "tsx",
      "jsx",
      "py",
      "java",
      "c",
      "cpp",
      "html",
      "css",
      "json",
      "xml",
    ].includes(ext)
  )
    return "code";
  return "draft";
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function formatTime(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return "just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return new Date(ts).toLocaleDateString();
}

function stateMeta(state: DownloadItem["state"]): {
  icon: string;
  label: string;
  className: string;
} {
  switch (state) {
    case "completed":
      return { icon: "check_circle", label: "Completed", className: "text-primary" };
    case "cancelled":
      return { icon: "cancel", label: "Cancelled", className: "text-on-surface-variant" };
    case "interrupted":
      return { icon: "warning", label: "Interrupted", className: "text-on-surface-variant" };
    default:
      return { icon: "downloading", label: "Downloading", className: "text-primary" };
  }
}

export function DownloadsPanel({
  downloads,
  onRemove,
  onClearCompleted,
  onPause,
  onCancel,
  onOpenFile,
  onShowInFolder,
}: DownloadsPanelProps) {
  const [filter, setFilter] = useState<FilterType>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const hasCompleted = useMemo(
    () =>
      downloads.some(
        (d) => d.state === "completed" || d.state === "cancelled" || d.state === "interrupted"
      ),
    [downloads]
  );

  const counts = useMemo(() => {
    const downloading = downloads.filter((d) => d.state === "progressing").length;
    const completed = downloads.filter((d) => d.state === "completed").length;
    const failed = downloads.filter(
      (d) => d.state === "cancelled" || d.state === "interrupted"
    ).length;
    return { all: downloads.length, downloading, completed, failed };
  }, [downloads]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return downloads.filter((d) => {
      if (q && !d.fileName.toLowerCase().includes(q)) return false;
      if (filter === "downloading") return d.state === "progressing";
      if (filter === "completed") return d.state === "completed";
      if (filter === "failed") return d.state === "cancelled" || d.state === "interrupted";
      return true;
    });
  }, [downloads, filter, searchQuery]);

  const active = filtered.filter((d) => d.state === "progressing");
  const completedList = filtered.filter((d) => d.state !== "progressing");
  const isEmpty = filtered.length === 0;

  const filters: { key: FilterType; label: string; count: number }[] = [
    { key: "all", label: "All", count: counts.all },
    { key: "downloading", label: "Downloading", count: counts.downloading },
    { key: "completed", label: "Completed", count: counts.completed },
    { key: "failed", label: "Failed", count: counts.failed },
  ];

  return (
    <div className="flex-1 w-full flex flex-col min-h-0 bg-surface">
      <main className="flex-1 w-full bg-surface canvas-ambient px-gutter-xl py-gutter-xl">
        <div className="max-w-4xl w-full mx-auto flex flex-col gap-gutter-lg">
          <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-lg border-b border-outline-subtle">
            <div className="flex items-baseline gap-gutter-md">
              <h1 className="font-headline text-headline-md text-on-surface">Downloads</h1>
              <span
                id="downloads-total-badge"
                className="font-mono text-mono-sm text-on-surface-variant tabular-nums"
              >
                {downloads.length} {downloads.length === 1 ? "file" : "files"}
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
                  id="downloads-search-input"
                  type="search"
                  aria-label="Search downloads"
                  placeholder="Search downloads..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 pr-3 py-1.5 w-64 rounded-md bg-surface-container-low border border-outline-subtle font-body text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-outline-focus focus:ring-1 focus:ring-outline-focus focus:outline-none transition-colors duration-focus-glow"
                />
              </div>
              <button
                id="clear-downloads-btn"
                type="button"
                onClick={onClearCompleted}
                disabled={!hasCompleted}
                className="px-gutter-md py-1.5 rounded-md bg-surface-container-low border border-outline-subtle hover:bg-surface-container hover:text-on-surface text-on-surface-variant inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span
                  className="material-symbols-outlined icon-sm text-primary-70"
                  aria-hidden="true"
                >
                  clear_all
                </span>
                <span className="font-label text-label-sm">Clear download history</span>
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div
              className="flex flex-wrap items-center gap-gutter-xs"
              role="tablist"
              aria-label="Download status filters"
            >
              {filters.map((f) => {
                const isActive = filter === f.key;
                return (
                  <button
                    key={f.key}
                    type="button"
                    data-filter={f.key}
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setFilter(f.key)}
                    className={`filter-pill px-gutter-md py-1.5 rounded-full border border-outline-subtle inline-flex items-center gap-gutter-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                      isActive
                        ? "is-active"
                        : "bg-surface-container-low text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    <span className="font-label text-label-sm">{f.label}</span>
                    <span
                      data-filter-count={f.key}
                      className="font-mono text-mono-sm text-on-surface-variant tabular-nums"
                    >
                      {f.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {active.length > 0 && (
            <section id="active-downloads-section" className="flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between px-gutter-xs">
                <h2 className="font-label text-label-md text-on-surface-variant">
                  Active Downloads
                </h2>
                <span
                  id="active-section-count"
                  className="font-mono text-mono-sm text-on-surface-variant tabular-nums"
                >
                  {active.length} active
                </span>
              </div>
              <div id="active-downloads-list" className="flex flex-col gap-gutter-sm">
                {active.map((d) => {
                  const pct =
                    d.totalBytes > 0
                      ? Math.min(100, (d.receivedBytes / d.totalBytes) * 100)
                      : 0;
                  return (
                    <div
                      key={d.id}
                      className="glass-tile rounded-lg p-gutter-md flex items-center gap-gutter-md border border-outline-subtle"
                    >
                      <span
                        className="material-symbols-outlined text-[24px] text-primary shrink-0"
                        aria-hidden="true"
                      >
                        {fileIcon(d.fileName, d.mimeType)}
                      </span>
                      <div className="flex-1 min-w-0 flex flex-col gap-gutter-xs">
                        <div className="flex items-baseline justify-between gap-gutter-md min-w-0">
                          <span
                            className="font-body text-body-md text-on-surface truncate"
                            title={d.fileName}
                          >
                            {d.fileName}
                          </span>
                          <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums shrink-0">
                            {formatBytes(d.receivedBytes)}
                            {d.totalBytes > 0 && ` / ${formatBytes(d.totalBytes)}`}
                          </span>
                        </div>
                        <div className="flex items-center gap-gutter-sm">
                          <div className="flex-1 h-1.5 rounded-full bg-surface-container overflow-hidden">
                            <div
                              className="h-full rounded-full bg-primary transition-[width] duration-300 ease-out"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums shrink-0 w-10 text-right">
                            {Math.round(pct)}%
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-gutter-xs shrink-0">
                        <button
                          type="button"
                          title="Pause / Resume"
                          onClick={() => onPause(d.id)}
                          className="w-8 h-8 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <span
                            className="material-symbols-outlined text-[18px]"
                            aria-hidden="true"
                          >
                            pause
                          </span>
                        </button>
                        <button
                          type="button"
                          title="Cancel"
                          onClick={() => onCancel(d.id)}
                          className="w-8 h-8 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <span
                            className="material-symbols-outlined text-[18px]"
                            aria-hidden="true"
                          >
                            cancel
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {completedList.length > 0 && (
            <section id="completed-downloads-section" className="flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between px-gutter-xs">
                <h2
                  id="completed-section-title"
                  className="font-label text-label-md text-on-surface-variant"
                >
                  Completed Downloads
                </h2>
                <span
                  id="completed-section-count"
                  className="font-mono text-mono-sm text-on-surface-variant tabular-nums"
                >
                  {completedList.length}{" "}
                  {completedList.length === 1 ? "item" : "items"}
                </span>
              </div>
              <div id="completed-downloads-list" className="flex flex-col gap-gutter-sm">
                {completedList.map((d) => {
                  const meta = stateMeta(d.state);
                  return (
                    <div
                      key={d.id}
                      className="glass-tile rounded-lg p-gutter-md flex items-center gap-gutter-md border border-outline-subtle"
                    >
                      <span
                        className="material-symbols-outlined text-[24px] text-on-surface-variant shrink-0"
                        aria-hidden="true"
                      >
                        {fileIcon(d.fileName, d.mimeType)}
                      </span>
                      <div className="flex-1 min-w-0 flex flex-col gap-gutter-xs">
                        <div className="flex items-baseline justify-between gap-gutter-md min-w-0">
                          <span
                            className="font-body text-body-md text-on-surface truncate"
                            title={d.fileName}
                          >
                            {d.fileName}
                          </span>
                          <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums shrink-0">
                            {formatBytes(d.totalBytes || d.receivedBytes)}
                          </span>
                        </div>
                        <div className="flex items-center gap-gutter-sm">
                          <span
                            className={`inline-flex items-center gap-gutter-xs font-label text-label-sm ${meta.className}`}
                          >
                            <span
                              className="material-symbols-outlined text-[14px]"
                              aria-hidden="true"
                            >
                              {meta.icon}
                            </span>
                            {meta.label}
                          </span>
                          {d.completedAt && (
                            <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                              {formatTime(d.completedAt)}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-gutter-xs shrink-0">
                        {d.state === "completed" && d.savePath && (
                          <>
                            <button
                              type="button"
                              title="Open"
                              onClick={() => onOpenFile(d.savePath!)}
                              className="w-8 h-8 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                              <span
                                className="material-symbols-outlined text-[18px]"
                                aria-hidden="true"
                              >
                                open_in_new
                              </span>
                            </button>
                            <button
                              type="button"
                              title="Show in folder"
                              onClick={() => onShowInFolder(d.savePath!)}
                              className="w-8 h-8 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                              <span
                                className="material-symbols-outlined text-[18px]"
                                aria-hidden="true"
                              >
                                folder
                              </span>
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          title="Remove from list"
                          onClick={() => onRemove(d.id)}
                          className="w-8 h-8 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <span
                            className="material-symbols-outlined text-[18px]"
                            aria-hidden="true"
                          >
                            delete
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {isEmpty && (
            <div
              id="downloads-empty-state"
              className="relative py-section-lg px-gutter-xl rounded-lg border border-outline-subtle bg-surface-container-low/50 flex flex-col items-center justify-center text-center gap-gutter-md overflow-hidden"
            >
              <div
                className="empty-glow absolute inset-0 pointer-events-none"
                aria-hidden="true"
              />
              <div className="relative z-10 w-20 h-20 rounded-xl bg-surface-container border border-outline-subtle flex items-center justify-center">
                <svg
                  className="w-10 h-10"
                  viewBox="0 0 48 48"
                  fill="none"
                  aria-hidden="true"
                >
                  <rect
                    x="10"
                    y="10"
                    width="28"
                    height="28"
                    rx="8"
                    fill="#2D284E"
                    stroke="#8B7CFF"
                    strokeWidth="2"
                  />
                  <path
                    d="M24 16V29M24 29L18.5 23.5M24 29L29.5 23.5"
                    stroke="#E4DFFF"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M17 33H31"
                    stroke="#8B7CFF"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <div className="relative z-10 flex flex-col gap-gutter-xs max-w-sm">
                <h2 className="font-title text-title-md text-on-surface">No downloads found</h2>
                <p className="font-body text-body-sm text-on-surface-variant text-pretty">
                  Files you download in Browser will appear here with live progress, speed, and
                  quick folder access.
                </p>
              </div>
              <button
                id="empty-reset-btn"
                type="button"
                onClick={() => {
                  setFilter("all");
                  setSearchQuery("");
                }}
                className="relative z-10 mt-gutter-xs px-gutter-lg py-gutter-sm rounded-md bg-surface-container border border-outline-subtle hover:border-primary/40 text-on-surface inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span
                  className="material-symbols-outlined icon-sm text-primary-70"
                  aria-hidden="true"
                >
                  restart_alt
                </span>
                <span className="font-label text-label-md">Show All Downloads</span>
              </button>
            </div>
          )}
        </div>
      </main>
      <div
        id="confirm-modal-backdrop"
        hidden
        className="fixed inset-0 z-50 bg-surface/75 backdrop-blur-sm flex items-center justify-center p-gutter-lg"
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-modal-title"
          className="modal-panel rounded-lg p-gutter-xl flex flex-col gap-gutter-lg"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-gutter-sm">
              <span className="w-8 h-8 rounded-md bg-accent-purple-soft border border-primary/30 flex items-center justify-center text-primary-80">
                <span className="material-symbols-outlined icon-md" aria-hidden="true">
                  download
                </span>
              </span>
              <h2 id="confirm-modal-title" className="font-title text-title-md text-on-surface">
                Confirm Action
              </h2>
            </div>
            <button
              type="button"
              aria-label="Close dialog"
              className="w-7 h-7 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="material-symbols-outlined icon-md" aria-hidden="true">
                close
              </span>
            </button>
          </div>
          <p
            id="confirm-modal-desc"
            className="font-body text-body-sm text-on-surface-variant text-pretty"
          >
            Are you sure you want to proceed?
          </p>
          <div className="flex items-center justify-end gap-gutter-sm pt-gutter-xs">
            <button
              type="button"
              className="px-gutter-md py-gutter-sm rounded-md bg-surface-container border border-outline-subtle text-on-surface-variant hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="font-label text-label-sm">Keep</span>
            </button>
            <button
              type="button"
              className="px-gutter-md py-gutter-sm rounded-md bg-primary hover:bg-primary-60 text-on-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="font-label text-label-sm text-on-primary">Confirm</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default DownloadsPanel;
