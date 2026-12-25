import { useEffect, useMemo, useRef, type RefObject } from "react";
import type { DownloadItem } from "../../hooks/useDownloads";
import { DownloadsCircleIcon } from "../common/ToolbarIcons";

export interface DownloadsPopoverProps {
  open: boolean;
  onClose: () => void;
  downloads: DownloadItem[];
  onOpenFile: (path: string) => void;
  onShowInFolder: (path: string) => void;
  onPause: (id: string | number) => void;
  onCancel: (id: string | number) => void;
  onOpenDownloadsPage: () => void;
  anchorRef?: RefObject<HTMLElement | null>;
}

const MAX_RECENT = 5;

function fileIcon(fileName: string, mimeType?: string): string {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";
  if (
    mimeType?.startsWith("image/") ||
    ["png", "jpg", "jpeg", "gif", "svg", "webp", "bmp"].includes(ext)
  ) {
    return "image";
  }
  if (mimeType?.startsWith("video/") || ["mp4", "webm", "avi", "mov", "mkv"].includes(ext)) {
    return "movie";
  }
  if (mimeType?.startsWith("audio/") || ["mp3", "wav", "ogg", "flac", "m4a"].includes(ext)) {
    return "music_note";
  }
  if (ext === "pdf") return "picture_as_pdf";
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return "folder_zip";
  if (["doc", "docx"].includes(ext)) return "description";
  if (["xls", "xlsx", "csv"].includes(ext)) return "table_chart";
  if (["ppt", "pptx"].includes(ext)) return "slideshow";
  if (["txt", "md", "rtf"].includes(ext)) return "article";
  if (
    ["js", "ts", "tsx", "jsx", "py", "java", "c", "cpp", "html", "css", "json", "xml"].includes(ext)
  ) {
    return "code";
  }
  return "draft";
}

function formatBytes(bytes: number): string {
  if (bytes <= 0 || !Number.isFinite(bytes)) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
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

function recentStatusMeta(item: DownloadItem): { label: string; className: string } {
  switch (item.state) {
    case "completed":
      return {
        label: item.totalBytes > 0 ? formatBytes(item.totalBytes) : formatBytes(item.receivedBytes),
        className: "text-on-surface-variant",
      };
    case "cancelled":
      return { label: "Cancelled", className: "text-on-surface-variant" };
    case "interrupted":
      return { label: "Interrupted", className: "text-red-600 dark:text-red-400" };
    default:
      return { label: "", className: "text-on-surface-variant" };
  }
}

export function DownloadsPopover({
  open,
  onClose,
  downloads,
  onOpenFile,
  onShowInFolder,
  onPause,
  onCancel,
  onOpenDownloadsPage,
  anchorRef,
}: DownloadsPopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (anchorRef?.current?.contains(target)) return;
      onClose();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };

    const handleBlur = () => onClose();

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("blur", handleBlur);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("blur", handleBlur);
    };
  }, [open, onClose, anchorRef]);

  const { activeDownloads, recentDownloads } = useMemo(() => {
    const active: DownloadItem[] = [];
    const inactive: DownloadItem[] = [];

    for (const item of downloads) {
      if (item.state === "progressing") {
        active.push(item);
      } else {
        inactive.push(item);
      }
    }

    inactive.sort((a, b) => (b.completedAt ?? b.startedAt) - (a.completedAt ?? a.startedAt));

    return {
      activeDownloads: active,
      recentDownloads: inactive.slice(0, MAX_RECENT),
    };
  }, [downloads]);

  if (!open) return null;

  const isEmpty = activeDownloads.length === 0 && recentDownloads.length === 0;

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Recent downloads"
      className="aether-menu-panel !w-[340px] max-h-[420px] absolute right-0 top-full mt-gutter-xs rounded-xl flex flex-col overflow-hidden z-50"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-outline-subtle/70 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-body text-[13px] font-semibold text-on-surface">
            Downloads
          </span>
          {activeDownloads.length > 0 && (
            <span className="inline-flex items-center justify-center rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary tabular-nums leading-none">
              {activeDownloads.length} active
            </span>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-2 py-2 flex flex-col gap-1">
        {isEmpty ? (
          <div className="flex flex-col items-center justify-center gap-2 py-9 px-4 text-center">
            <div className="text-on-surface-variant/70">
              <DownloadsCircleIcon size={26} />
            </div>
            <p className="font-body text-[13px] text-on-surface-variant">
              No downloads yet
            </p>
          </div>
        ) : (
          <>
            {activeDownloads.map((item) => {
              const hasTotal = item.totalBytes > 0;
              const pct = hasTotal
                ? Math.max(0, Math.min(100, Math.round((item.receivedBytes / item.totalBytes) * 100)))
                : 0;
              const speedLabel = !item.isPaused ? formatSpeed(item.speedBytesPerSec) : null;
              const etaLabel = !item.isPaused ? formatEta(item.etaSeconds) : null;

              return (
                <div
                  key={item.id}
                  className="rounded-lg bg-surface-container-low/75 border border-outline-subtle/60 px-2.5 py-2 flex flex-col gap-1.5"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="material-symbols-outlined text-[18px] text-primary shrink-0"
                      aria-hidden="true"
                    >
                      {fileIcon(item.fileName, item.mimeType)}
                    </span>
                    <span
                      className="flex-1 min-w-0 truncate font-body text-[12.5px] font-medium text-on-surface"
                      title={item.fileName}
                    >
                      {item.fileName}
                    </span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onPause(item.id)}
                        title={item.isPaused ? "Resume download" : "Pause download"}
                        aria-label={item.isPaused ? `Resume ${item.fileName}` : `Pause ${item.fileName}`}
                        className="w-6 h-6 rounded-md flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                          {item.isPaused ? "play_arrow" : "pause"}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onCancel(item.id)}
                        title="Cancel download"
                        aria-label={`Cancel ${item.fileName}`}
                        className="w-6 h-6 rounded-md flex items-center justify-center text-on-surface-variant hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/10 transition-colors"
                      >
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                          close
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Progress bar */}
                  <div className="h-1 w-full rounded-full bg-surface-container-high overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-[width] duration-200 ${
                        item.isPaused ? "bg-on-surface-variant/50" : "bg-primary"
                      }`}
                      style={{ width: hasTotal ? `${pct}%` : "40%" }}
                    />
                  </div>

                  {/* Stats row */}
                  <div className="flex items-center justify-between gap-2 text-[11px] text-on-surface-variant tabular-nums">
                    <span className="truncate">
                      {hasTotal
                        ? `${formatBytes(item.receivedBytes)} / ${formatBytes(item.totalBytes)}`
                        : formatBytes(item.receivedBytes)}
                    </span>
                    <span className="shrink-0 flex items-center gap-1.5">
                      {item.isPaused ? (
                        <span>Paused</span>
                      ) : (
                        <>
                          {speedLabel && <span>{speedLabel}</span>}
                          {speedLabel && etaLabel && <span aria-hidden="true">·</span>}
                          {etaLabel && <span>{etaLabel}</span>}
                        </>
                      )}
                    </span>
                  </div>
                </div>
              );
            })}

            {activeDownloads.length > 0 && recentDownloads.length > 0 && (
              <div className="aether-menu-divider my-1 mx-1" role="separator" />
            )}

            {recentDownloads.map((item) => {
              const meta = recentStatusMeta(item);
              const canOpen = item.state === "completed" && Boolean(item.savePath);

              return (
                <div
                  key={item.id}
                  onClick={
                    canOpen && item.savePath
                      ? () => {
                          onOpenFile(item.savePath!);
                          onClose();
                        }
                      : undefined
                  }
                  role={canOpen ? "button" : undefined}
                  tabIndex={canOpen ? 0 : undefined}
                  onKeyDown={
                    canOpen && item.savePath
                      ? (e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onOpenFile(item.savePath!);
                            onClose();
                          }
                        }
                      : undefined
                  }
                  className={`group rounded-lg px-2.5 py-2 flex items-center gap-2.5 hover:bg-surface-container-high/60 transition-colors ${
                    canOpen ? "cursor-pointer" : ""
                  }`}
                >
                  <span
                    className={`material-symbols-outlined text-[18px] shrink-0 ${
                      item.state === "completed"
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-on-surface-variant"
                    }`}
                    aria-hidden="true"
                  >
                    {fileIcon(item.fileName, item.mimeType)}
                  </span>

                  <div className="flex-1 min-w-0">
                    <p
                      className={`truncate font-body text-[12.5px] font-medium ${
                        item.state === "cancelled"
                          ? "text-on-surface-variant line-through"
                          : "text-on-surface"
                      }`}
                      title={item.fileName}
                    >
                      {item.fileName}
                    </p>
                    <p className={`text-[11px] tabular-nums truncate ${meta.className}`}>
                      {meta.label}
                    </p>
                  </div>

                  {canOpen && item.savePath && (
                    <div
                      className="flex items-center gap-0.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onOpenFile(item.savePath!);
                          onClose();
                        }}
                        title="Open file"
                        aria-label={`Open ${item.fileName}`}
                        className="w-6 h-6 rounded-md flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                      >
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                          open_in_new
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onShowInFolder(item.savePath!)}
                        title="Show in folder"
                        aria-label={`Show ${item.fileName} in folder`}
                        className="w-6 h-6 rounded-md flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                      >
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                          folder_open
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </>
        )}
      </div>

      {/* Footer */}
      <div className="border-t border-outline-subtle/70 p-1.5 shrink-0">
        <button
          type="button"
          onClick={() => {
            onOpenDownloadsPage();
            onClose();
          }}
          className="aether-menu-item w-full px-3 py-1.5 rounded-lg flex items-center justify-between text-[12.5px] font-medium text-on-surface-variant"
        >
          <span>View all downloads</span>
          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
            arrow_forward
          </span>
        </button>
      </div>
    </div>
  );
}
