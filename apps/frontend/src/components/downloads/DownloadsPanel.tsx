import { useMemo, useState } from "react";
import type { DownloadItem } from "../../hooks/useDownloads";
import { ClearSweepIcon, DownloadsCircleIcon, TrashBinIcon } from "../common/ToolbarIcons";

export type DownloadDisplayItem = DownloadItem & {
  speedBytesPerSec?: number;
  etaSeconds?: number;
};

interface DownloadsPanelProps {
  downloads: DownloadDisplayItem[];
  onRemove: (id: string | number) => void;
  onClearCompleted: () => void;
  onPause: (id: string | number) => void;
  onCancel: (id: string | number) => void;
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

function formatSpeed(bytesPerSec?: number): string | null {
  if (bytesPerSec == null || !Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return null;
  return `${formatBytes(bytesPerSec)}/s`;
}

function formatEta(seconds?: number): string | null {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return null;
  const rounded = Math.ceil(seconds);
  if (rounded < 60) return `${rounded}s left`;
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s left` : `${mins}m left`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m left` : `${hrs}h left`;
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
  const hasFilters = filter !== "all" || searchQuery.trim().length > 0;

  const hasOnlyFailed =
    completedList.length > 0 && completedList.every((d) => d.state !== "completed");
  const hasMixedCompletedAndFailed =
    completedList.some((d) => d.state === "completed") &&
    completedList.some((d) => d.state !== "completed");
  const completedSectionTitle =
    filter === "failed" || hasOnlyFailed
      ? "Failed Downloads"
      : filter === "completed" || !hasMixedCompletedAndFailed
        ? "Completed Downloads"
        : "Recent Downloads";

  const filters: { key: FilterType; label: string; count: number }[] = [
    { key: "all", label: "All", count: counts.all },
    { key: "downloading", label: "Downloading", count: counts.downloading },
    { key: "completed", label: "Completed", count: counts.completed },
    { key: "failed", label: "Failed", count: counts.failed },
  ];

  return (
    <div className="internal-page-container flex-1 w-full flex flex-col min-h-0 bg-surface">
      <main className="internal-page-main flex-1 w-full min-h-0 overflow-y-auto bg-surface canvas-ambient px-gutter-xl py-gutter-xl">
        <div className="max-w-4xl w-full mx-auto flex flex-col gap-gutter-lg">
          <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-lg border-b border-outline-subtle">
            <div className="flex items-baseline gap-gutter-md">
              <h1 className="font-editorial font-normal tracking-[-0.02em] text-headline-md text-on-surface">Downloads</h1>
              <span
                id="downloads-total-badge"
                className="font-mono text-mono-sm text-on-surface-variant tabular-nums"
              >
                {downloads.length} {downloads.length === 1 ? "file" : "files"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <div className="relative flex items-center flex-1 min-w-0">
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
                <ClearSweepIcon size={15} className="text-primary shrink-0" />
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
                  const speedText = d.isPaused ? null : formatSpeed(d.speedBytesPerSec);
                  const etaText = d.isPaused ? null : formatEta(d.etaSeconds);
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
                          <div className="flex items-center gap-gutter-sm min-w-0">
                            <span
                              className="font-body text-body-md text-on-surface truncate"
                              title={d.fileName}
                            >
                              {d.fileName}
                            </span>
                            {d.isPaused && (
                              <span className="px-1.5 py-0.5 rounded bg-surface-container border border-outline-subtle font-label text-label-sm text-on-surface-variant shrink-0">
                                Paused
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums shrink-0">
                            {formatBytes(d.receivedBytes)}
                            {d.totalBytes > 0 && ` / ${formatBytes(d.totalBytes)}`}
                          </span>
                        </div>
                        <div className="flex items-center gap-gutter-sm">
                          <div className="flex-1 h-1.5 rounded-full bg-surface-container overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-[width] duration-300 ease-out ${d.isPaused ? "bg-on-surface-variant" : "bg-primary"}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums shrink-0 w-10 text-right">
                            {Math.round(pct)}%
                          </span>
                        </div>
                        {(speedText || etaText) && (
                          <div className="flex items-center gap-gutter-sm font-mono text-mono-sm text-on-surface-variant tabular-nums">
                            {speedText && <span>{speedText}</span>}
                            {speedText && etaText && <span aria-hidden="true">·</span>}
                            {etaText && <span>{etaText}</span>}
                          </div>
                        )}
                      </div>
                      <div
                        className="flex items-center gap-gutter-xs shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          title={d.isPaused ? "Resume" : "Pause"}
                          aria-label={d.isPaused ? `Resume ${d.fileName}` : `Pause ${d.fileName}`}
                          onClick={() => onPause(d.id)}
                          className="w-8 h-8 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <span
                            className="material-symbols-outlined text-[18px]"
                            aria-hidden="true"
                          >
                            {d.isPaused ? "play_arrow" : "pause"}
                          </span>
                        </button>
                        <button
                          type="button"
                          title="Cancel"
                          aria-label={`Cancel ${d.fileName}`}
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
                  {completedSectionTitle}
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
                  const canOpen = d.state === "completed" && Boolean(d.savePath);
                  return (
                    <div
                      key={d.id}
                      onClick={canOpen ? () => onOpenFile(d.savePath!) : undefined}
                      className={`glass-tile rounded-lg p-gutter-md flex items-center gap-gutter-md border border-outline-subtle ${
                        canOpen ? "cursor-pointer hover:border-outline-focus/40 transition-colors" : ""
                      }`}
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
                      <div
                        className="flex items-center gap-gutter-xs shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {d.state === "completed" && d.savePath && (
                          <>
                            <button
                              type="button"
                              title="Open"
                              aria-label={`Open ${d.fileName}`}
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
                              aria-label={`Show ${d.fileName} in folder`}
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
                          aria-label={`Remove ${d.fileName} from list`}
                          onClick={() => onRemove(d.id)}
                          className="w-8 h-8 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <TrashBinIcon size={16} />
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
              <div className="relative z-10 w-14 h-14 rounded-2xl bg-primary/10 border border-primary/25 flex items-center justify-center text-primary">
                <DownloadsCircleIcon size={28} />
              </div>
              <div className="relative z-10 flex flex-col gap-gutter-xs max-w-sm">
                <h2 className="font-title text-title-md text-on-surface">No downloads found</h2>
                <p className="font-body text-body-sm text-on-surface-variant text-pretty">
                  Files you download in Axiom will appear here with live progress, speed, and
                  quick folder access.
                </p>
              </div>
              {(downloads.length > 0 || hasFilters) && (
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
                    className="material-symbols-outlined icon-sm text-primary"
                    aria-hidden="true"
                  >
                    restart_alt
                  </span>
                  <span className="font-label text-label-md">Show All Downloads</span>
                </button>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

export default DownloadsPanel;
