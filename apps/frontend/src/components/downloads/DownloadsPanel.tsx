import { useMemo, useState } from "react";
import type { DownloadItem } from "../../hooks/useDownloads";
import "./DownloadsPanel.css";

interface DownloadsPanelProps {
  isOpen: boolean;
  downloads: DownloadItem[];
  onClose: () => void;
  onRemove: (id: number) => void;
  onClearCompleted: () => void;
  onPause: (id: number) => void;
  onCancel: (id: number) => void;
  onRetry?: (id: number) => void | Promise<unknown>;
  onOpenFile: (path: string) => void;
  onShowInFolder: (path: string) => void;
}

type FilterType = "all" | "downloading" | "completed" | "failed";

const formatBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";

  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  );

  return `${(bytes / Math.pow(1024, index)).toFixed(1)} ${units[index]}`;
};

const formatTime = (timestamp: number): string => {
  if (!timestamp) return "";

  return new Date(timestamp).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const formatDuration = (seconds?: number): string => {
  if (
    seconds == null ||
    !Number.isFinite(seconds) ||
    seconds < 0
  ) {
    return "Calculating...";
  }

  if (seconds < 60) return `${Math.ceil(seconds)} sec left`;

  const minutes = Math.ceil(seconds / 60);

  if (minutes < 60) return `${minutes} min left`;

  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  return `${hours}h ${remainingMinutes}m left`;
};

const getFileIcon = (fileName: string): string => {
  const extension = fileName.split(".").pop()?.toLowerCase();

  const icons: Record<string, string> = {
    pdf: "fa-file-pdf",
    zip: "fa-file-zipper",
    rar: "fa-file-zipper",
    jpg: "fa-file-image",
    jpeg: "fa-file-image",
    png: "fa-file-image",
    mp4: "fa-file-video",
    mp3: "fa-file-audio",
    doc: "fa-file-word",
    docx: "fa-file-word",
    xls: "fa-file-excel",
    xlsx: "fa-file-excel",
    exe: "fa-file-code",
    js: "fa-file-code",
    ts: "fa-file-code",
  };

  return icons[extension || ""] || "fa-file";
};

const getStatus = (state: DownloadItem["state"]): string => {
  switch (state) {
    case "progressing":
      return "Downloading";
    case "paused":
      return "Paused";
    case "completed":
      return "Completed";
    case "interrupted":
      return "Failed";
    case "cancelled":
      return "Cancelled";
    default:
      return state;
  }
};

export function DownloadsPanel({
  isOpen,
  downloads,
  onClose,
  onRemove,
  onClearCompleted,
  onPause,
  onCancel,
  onRetry,
  onOpenFile,
  onShowInFolder,
}: DownloadsPanelProps) {
  const [filter, setFilter] = useState<FilterType>("all");
  const [search, setSearch] = useState("");

  const counts = useMemo(
    () => ({
      all: downloads.length,

      downloading: downloads.filter(
        (item) =>
          item.state === "progressing" ||
          item.state === "paused"
      ).length,

      completed: downloads.filter(
        (item) => item.state === "completed"
      ).length,

      failed: downloads.filter(
        (item) =>
          item.state === "interrupted" ||
          item.state === "cancelled"
      ).length,
    }),
    [downloads]
  );

  const filteredDownloads = useMemo(() => {
    const query = search.trim().toLowerCase();

    return downloads.filter((item) => {
      const matchesSearch =
        !query ||
        item.fileName.toLowerCase().includes(query) ||
        item.url?.toLowerCase().includes(query);

      const matchesFilter =
        filter === "all" ||
        (filter === "downloading" &&
          (item.state === "progressing" ||
            item.state === "paused")) ||
        (filter === "completed" &&
          item.state === "completed") ||
        (filter === "failed" &&
          (item.state === "interrupted" ||
            item.state === "cancelled"));

      return matchesSearch && matchesFilter;
    });
  }, [downloads, filter, search]);

  if (!isOpen) return null;

  const filters: { id: FilterType; label: string }[] = [
    { id: "all", label: "All downloads" },
    { id: "downloading", label: "Downloading" },
    { id: "completed", label: "Completed" },
    { id: "failed", label: "Failed" },
  ];

  const hasHistory = downloads.some(
    (item) =>
      item.state !== "progressing" &&
      item.state !== "paused"
  );

  return (
    <div
      className="downloads-backdrop"
      onClick={onClose}
    >
      <section
        className="downloads-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Downloads"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Header */}
        <header className="downloads-header">
          <div className="downloads-heading">
            <div className="downloads-title-icon">
              <i className="fas fa-download" />
            </div>

            <div>
              <h2>Downloads</h2>
              <p>
                {counts.all} files · {counts.downloading} active
              </p>
            </div>
          </div>

          <div className="downloads-header-actions">
            {hasHistory && (
              <button
                className="downloads-clear-btn"
                onClick={onClearCompleted}
                title="Clear download history"
              >
                <i className="fas fa-trash-can" />
                <span>Clear history</span>
              </button>
            )}

            <button
              className="downloads-close-btn"
              onClick={onClose}
              aria-label="Close downloads"
            >
              <i className="fas fa-xmark" />
            </button>
          </div>
        </header>

        {/* Search */}
        <div className="downloads-search">
          <i className="fas fa-search" />

          <input
            type="text"
            placeholder="Search downloads..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />

          {search && (
            <button
              onClick={() => setSearch("")}
              aria-label="Clear search"
            >
              <i className="fas fa-xmark" />
            </button>
          )}
        </div>

        {/* Filters */}
        <nav className="downloads-filters">
          {filters.map((item) => (
            <button
              key={item.id}
              className={`downloads-filter ${
                filter === item.id ? "active" : ""
              }`}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
              <span>{counts[item.id]}</span>
            </button>
          ))}
        </nav>

        {/* Downloads list */}
        <div className="downloads-list">
          {filteredDownloads.length === 0 ? (
            <div className="downloads-empty">
              <div className="downloads-empty-icon">
                <i
                  className={
                    search
                      ? "fas fa-search"
                      : "fas fa-cloud-arrow-down"
                  }
                />
              </div>

              <h3>
                {search
                  ? "No matching downloads"
                  : filter === "all"
                    ? "No downloads yet"
                    : `No ${
                        filter === "failed" ? "failed" : filter
                      } downloads`}
              </h3>

              <p>
                {search
                  ? "Try another search term."
                  : "Your downloaded files will appear here."}
              </p>
            </div>
          ) : (
            filteredDownloads.map((item) => {
              const isDownloading =
                item.state === "progressing";

              const isPaused =
                item.state === "paused";

              const isActive =
                isDownloading || isPaused;

              const percent =
                item.totalBytes > 0
                  ? Math.min(
                      100,
                      Math.round(
                        (item.receivedBytes / item.totalBytes) * 100
                      )
                    )
                  : 0;

              const canRetry =
                !isActive &&
                (item.state === "interrupted" ||
                  item.state === "cancelled") &&
                typeof onRetry === "function";

              return (
                <article
                  className="download-item"
                  key={item.id}
                >
                  {/* File icon */}
                  <div
                    className={`download-file-icon ${getFileIcon(
                      item.fileName
                    )}`}
                  >
                    <i
                      className={`fas ${getFileIcon(item.fileName)}`}
                    />
                  </div>

                  {/* File information */}
                  <div className="download-details">
                    <div className="download-main-info">
                      <div
                        className="download-file-name"
                        title={item.fileName}
                      >
                        {item.fileName}
                      </div>

                      <span
                        className={`download-status ${item.state}`}
                      >
                        {getStatus(item.state)}
                      </span>
                    </div>

                    {isActive ? (
                      <>
                        <div className="download-progress-info">
                          <span>
                            {formatBytes(item.receivedBytes)} of{" "}
                            {formatBytes(item.totalBytes)}
                          </span>

                          <strong>{percent}%</strong>
                        </div>

                        <div
                          className="download-progress-track"
                          role="progressbar"
                          aria-valuenow={percent}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        >
                          <div
                            className={`download-progress-fill ${
                              isPaused ? "paused" : ""
                            }`}
                            style={{
                              width: `${percent}%`,
                            }}
                          />
                        </div>

                        <div className="download-extra-info">
                          {isDownloading && (
                            <span>
                              <i className="fas fa-gauge-high" />
                              {formatBytes(item.speed || 0)}/s
                            </span>
                          )}

                          {isDownloading && (
                            <span>
                              <i className="far fa-clock" />
                              {formatDuration(item.timeRemaining)}
                            </span>
                          )}

                          {isPaused && (
                            <span>Download paused</span>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="download-meta">
                        <span>
                          {formatBytes(
                            item.totalBytes || item.receivedBytes
                          )}
                        </span>

                        <span>·</span>

                        <span>
                          {formatTime(
                            item.completedAt || item.startedAt
                          )}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="download-actions">
                    {isActive ? (
                      <>
                        <button
                          onClick={() => onPause(item.id)}
                          title={
                            isPaused
                              ? "Resume download"
                              : "Pause download"
                          }
                          aria-label={
                            isPaused
                              ? "Resume download"
                              : "Pause download"
                          }
                        >
                          <i
                            className={`fas ${
                              isPaused
                                ? "fa-play"
                                : "fa-pause"
                            }`}
                          />
                        </button>

                        <button
                          onClick={() => onCancel(item.id)}
                          title="Cancel download"
                          aria-label="Cancel download"
                        >
                          <i className="fas fa-xmark" />
                        </button>
                      </>
                    ) : (
                      <>
                        {canRetry && (
                          <button
                            className="download-retry-btn"
                            onClick={() => onRetry?.(item.id)}
                            title="Retry download"
                            aria-label="Retry download"
                          >
                            <i className="fas fa-rotate-right" />
                          </button>
                        )}

                        {item.state === "completed" &&
                          item.savePath && (
                            <>
                              <button
                                onClick={() =>
                                  onOpenFile(item.savePath!)
                                }
                                title="Open file"
                                aria-label="Open file"
                              >
                                <i className="fas fa-folder-open" />
                              </button>

                              <button
                                onClick={() =>
                                  onShowInFolder(item.savePath!)
                                }
                                title="Show in folder"
                                aria-label="Show in folder"
                              >
                                <i className="fas fa-folder" />
                              </button>
                            </>
                          )}

                        <button
                          onClick={() => onRemove(item.id)}
                          title="Remove from history"
                          aria-label="Remove download"
                        >
                          <i className="fas fa-trash-can" />
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>

        {/* Footer */}
        <footer className="downloads-footer">
          <span>
            Showing {filteredDownloads.length} of {downloads.length} downloads
          </span>

          <button onClick={onClose}>
            Close
          </button>
        </footer>
      </section>
    </div>
  );
}

// Support both named and default imports.
export default DownloadsPanel;