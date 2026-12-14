import { useEffect, useMemo, useState } from "react";
import type { DownloadItem } from "../../hooks/useDownloads";
import "./DownloadsPanel.css";

interface DownloadsPanelProps {
  downloads: DownloadItem[];
  onRemove: (id: number) => void;
  onClearCompleted: () => void;
  onPause: (id: number) => void;
  onCancel: (id: number) => void;
  onOpenFile: (filePath: string) => void;
  onShowInFolder: (filePath: string) => void;
  onRetry: (id: number) => void;
}

type FilterType = "all" | "downloading" | "completed" | "failed";

interface PendingAction {
  message: string;
  action: () => void;
}

function fileIcon(fileName: string, mimeType?: string): string {
  const ext = fileName.split(".").pop()?.toLowerCase() ?? "";

  if (mimeType?.startsWith("image/") ||
    ["png", "jpg", "jpeg", "gif", "svg", "webp", "bmp"].includes(ext))
    return "fa-solid fa-image";

  if (mimeType?.startsWith("video/") ||
    ["mp4", "webm", "avi", "mov", "mkv"].includes(ext))
    return "fa-solid fa-film";

  if (mimeType?.startsWith("audio/") ||
    ["mp3", "wav", "ogg", "flac", "m4a"].includes(ext))
    return "fa-solid fa-music";

  if (ext === "pdf") return "fa-solid fa-file-pdf";
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext))
    return "fa-solid fa-file-zipper";
  if (["doc", "docx"].includes(ext)) return "fa-solid fa-file-word";
  if (["xls", "xlsx", "csv"].includes(ext))
    return "fa-solid fa-file-excel";
  if (["ppt", "pptx"].includes(ext))
    return "fa-solid fa-file-powerpoint";
  if (["txt", "md", "rtf"].includes(ext))
    return "fa-solid fa-file-lines";

  if (["js", "ts", "tsx", "jsx", "py", "java", "c", "cpp",
    "html", "css", "json", "xml"].includes(ext))
    return "fa-solid fa-file-code";

  return "fa-solid fa-file";
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";

  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));

  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

function formatTime(ts: number): string {
  const diff = Math.max(0, Date.now() - ts);

  if (diff < 60_000) return "just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;

  return new Date(ts).toLocaleDateString();
}

function formatRemaining(seconds?: number): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return "";
  const value = Math.ceil(seconds);
  if (value < 60) return `${value}s left`;
  if (value < 3600) return `${Math.floor(value / 60)}m ${value % 60}s left`;
  return `${Math.floor(value / 3600)}h ${Math.floor((value % 3600) / 60)}m left`;
}

function isActive(state: string): boolean {
  return state === "progressing" || state === "paused";
}

function isCompleted(state: string): boolean {
  return state === "completed";
}

function isFailed(state: string): boolean {
  return ["failed", "interrupted", "cancelled"].includes(state);
}

export function DownloadsPanel({
  downloads,
  onRemove,
  onClearCompleted,
  onPause,
  onCancel,
  onOpenFile,
  onShowInFolder,
  onRetry,
}: DownloadsPanelProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<FilterType>("all");

  const [pendingAction, setPendingAction] =
    useState<PendingAction | null>(null);

  const [remainingSeconds, setRemainingSeconds] = useState(5);

  const activeDownloads = useMemo(
    () => downloads.filter((d) => isActive(d.state)),
    [downloads]
  );

  const completedDownloads = useMemo(
    () => downloads.filter((d) => isCompleted(d.state)),
    [downloads]
  );

  const failedDownloads = useMemo(
    () => downloads.filter((d) => isFailed(d.state)),
    [downloads]
  );

  const filteredDownloads = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return downloads.filter((d) => {
      const matchesSearch = d.fileName.toLowerCase().includes(query);

      const matchesFilter =
        activeFilter === "all" ||
        (activeFilter === "downloading" && isActive(d.state)) ||
        (activeFilter === "completed" && isCompleted(d.state)) ||
        (activeFilter === "failed" && isFailed(d.state));

      return matchesSearch && matchesFilter;
    });
  }, [downloads, searchQuery, activeFilter]);

  const filteredActive = filteredDownloads.filter(
    (d) => isActive(d.state)
  );

  const filteredCompleted = filteredDownloads.filter(
    (d) => isCompleted(d.state)
  );

  const filteredFailed = filteredDownloads.filter(
    (d) => isFailed(d.state)
  );

  // Show confirmation snackbar before deleting.
  const showDeleteSnackbar = (message: string, action: () => void) => {
    setPendingAction({ message, action });
    setRemainingSeconds(5);
  };

  // Cancel the pending deletion.
  const undoDelete = () => {
    setPendingAction(null);
    setRemainingSeconds(5);
  };

  // Execute deletion after the countdown finishes.
  useEffect(() => {
    if (!pendingAction) return;

    if (remainingSeconds <= 0) {
      pendingAction.action();
      setPendingAction(null);
      setRemainingSeconds(5);
      return;
    }

    const timer = window.setTimeout(() => {
      setRemainingSeconds((seconds) => seconds - 1);
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [pendingAction, remainingSeconds]);

  const renderDownload = (d: DownloadItem) => {
    const pct = d.totalBytes > 0
      ? Math.min(100, (d.receivedBytes / d.totalBytes) * 100)
      : 0;

    const active = isActive(d.state);
    const completed = isCompleted(d.state);
    const failed = isFailed(d.state);

    const statusClass = completed
      ? "completed"
      : failed
        ? "failed"
        : d.state;

    return (
      <div key={d.id} className={`download-row ${statusClass}`}>
        <div className={`download-icon ${statusClass}`}>
          <i className={fileIcon(d.fileName, d.mimeType)} />
        </div>

        <div className="download-info">
          <div className="download-name-row">
            <strong className="download-name" title={d.fileName}>
              {d.fileName}
            </strong>

            <span className="download-size">
              {formatBytes(d.receivedBytes)}
              {d.totalBytes > 0 &&
                ` / ${formatBytes(d.totalBytes)}`}
            </span>
          </div>

          {active ? (
            <>
              <div className="download-meta">
                <span className={`download-state ${statusClass}`}>
                  {d.state === "paused" ? "Paused" : "Downloading"}
                </span>
                {d.state !== "paused" && d.speed !== undefined && d.speed > 0 && (
                  <span className="download-time">{formatBytes(d.speed)}/s</span>
                )}
                {d.state !== "paused" && d.timeRemaining !== undefined && (
                  <span className="download-time">{formatRemaining(d.timeRemaining)}</span>
                )}
                <span className="download-time">{Math.round(pct)}%</span>
                <span className="download-time">{formatTime(d.startedAt)}</span>
              </div>

              <div className="download-progress-bar">
                <div
                  className="download-progress-fill"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </>
          ) : (
            <div className="download-meta">
              <span className={`download-state ${statusClass}`}>
                <i className={
                  completed
                    ? "fa-solid fa-circle-check"
                    : "fa-solid fa-circle-xmark"
                } />

                {completed
                  ? "Completed"
                  : d.state === "cancelled"
                    ? "Cancelled"
                    : failed
                      ? "Failed"
                      : d.state}
              </span>

              {d.error && failed && (
                <span className="download-time">{d.error}</span>
              )}

              {d.completedAt && (
                <span className="download-time">
                  {formatTime(d.completedAt)}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="download-actions">
          {active ? (
            <>
              <button
                type="button"
                className="download-action-btn"
                title={d.state === "paused" ? "Resume" : "Pause"}
                onClick={() => onPause(d.id)}
              >
                <i className={
                  d.state === "paused"
                    ? "fa-solid fa-play"
                    : "fa-solid fa-pause"
                } />
              </button>

              <button
                type="button"
                className="download-action-btn danger"
                title="Cancel"
                onClick={() => onCancel(d.id)}
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </>
          ) : (
            <>
              {failed && d.url && (
                <button
                  type="button"
                  className="download-action-btn retry"
                  title="Retry download"
                  aria-label={`Retry ${d.fileName}`}
                  onClick={() => onRetry(d.id)}
                >
                  <i className="fa-solid fa-rotate-right" />
                </button>
              )}

              {completed && d.savePath && (
                <>
                  <button
                    type="button"
                    className="download-action-btn"
                    title="Open"
                    onClick={() => onOpenFile(d.savePath!)}
                  >
                    <i className="fa-solid fa-folder-open" />
                  </button>

                  <button
                    type="button"
                    className="download-action-btn"
                    title="Show in folder"
                    onClick={() => onShowInFolder(d.savePath!)}
                  >
                    <i className="fa-solid fa-folder" />
                  </button>
                </>
              )}

              <button
                type="button"
                className="download-action-btn danger"
                title="Remove from list"
                onClick={() =>
                  showDeleteSnackbar(
                    `File will be removed: ${d.fileName}`,
                    () => onRemove(d.id)
                  )
                }
              >
                <i className="fa-solid fa-trash-can" />
              </button>
            </>
          )}
        </div>
      </div>
    );
  };

  const renderSection = (
    title: string,
    items: DownloadItem[]
  ) => {
    if (items.length === 0) return null;

    return (
      <section className="downloads-section">
        <div className="downloads-section-header">
          <h4>{title}</h4>
          <span>
            {items.length} {items.length === 1 ? "item" : "items"}
          </span>
        </div>

        <div className="downloads-list">
          {items.map(renderDownload)}
        </div>
      </section>
    );
  };

  const filters: {
    id: FilterType;
    label: string;
    count: number;
  }[] = [
    { id: "all", label: "All", count: downloads.length },
    { id: "downloading", label: "Downloading", count: activeDownloads.length },
    { id: "completed", label: "Completed", count: completedDownloads.length },
    { id: "failed", label: "Failed", count: failedDownloads.length },
  ];

  const hasSearch = searchQuery.trim().length > 0;

  return (
    <div className="downloads-full-page">
      <div className="downloads-panel">

        {/* Header */}
        <div className="downloads-header">
          <div className="downloads-title">
            <div>
              <h3>Downloads</h3>
              <span>{downloads.length} files</span>
            </div>
          </div>

          <div className="downloads-header-actions">
            {/* Search */}
            <div className="downloads-search">
              <i className="fa-solid fa-magnifying-glass" />

              <input
                type="text"
                placeholder="Search downloads..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search downloads"
              />

              {searchQuery && (
                <button
                  type="button"
                  title="Clear search"
                  onClick={() => setSearchQuery("")}
                >
                  <i className="fa-solid fa-xmark" />
                </button>
              )}
            </div>

            {/* Clear completed */}
            {completedDownloads.length > 0 && (
              <button
                type="button"
                className="downloads-clear-btn"
                onClick={() =>
                  showDeleteSnackbar(
                    "Completed downloads will be removed",
                    onClearCompleted
                  )
                }
              >
                <i className="fa-solid fa-broom" />
                Clear completed
              </button>
            )}
          </div>
        </div>

        {/* Filters */}
        <div className="downloads-filters">
          {filters.map((filter) => (
            <button
              key={filter.id}
              type="button"
              className={`downloads-filter-btn ${
                activeFilter === filter.id ? "active" : ""
              }`}
              onClick={() => setActiveFilter(filter.id)}
            >
              {filter.label}
              <span>{filter.count}</span>
            </button>
          ))}
        </div>

        {/* Downloads content */}
        {downloads.length === 0 ? (
          <div className="downloads-empty">
            <i className="fa-solid fa-download" />
            <p>No downloads yet</p>
            <span>
              Files you download will appear here with live progress.
            </span>
          </div>
        ) : filteredDownloads.length === 0 ? (
          <div className="downloads-empty">
            <i className="fa-solid fa-magnifying-glass" />
            <p>No matching downloads</p>
            <span>
              {hasSearch
                ? "Try another file name or clear your search."
                : "There are no downloads in this category."}
            </span>
          </div>
        ) : (
          <>
            {(activeFilter === "all" ||
              activeFilter === "downloading") &&
              renderSection("Active Downloads", filteredActive)}

            {(activeFilter === "all" ||
              activeFilter === "completed") &&
              renderSection("Completed Downloads", filteredCompleted)}

            {(activeFilter === "all" ||
              activeFilter === "failed") &&
              renderSection("Failed Downloads", filteredFailed)}
          </>
        )}

        {/* Undo Snackbar */}
        {pendingAction && (
          <div
            className="downloads-snackbar"
            role="status"
            aria-live="polite"
          >
            <span className="snackbar-message">
              <i className="fa-solid fa-trash-can" />
              {pendingAction.message}
            </span>

            <button
              type="button"
              onClick={undoDelete}
            >
              Undo
            </button>

            <span className="snackbar-timer">
              {remainingSeconds}s
            </span>
          </div>
        )}

      </div>
    </div>
  );
}

export default DownloadsPanel;