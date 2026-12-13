import { useEffect, useState, useCallback, useMemo } from "react";

export type DownloadState =
  | "progressing"
  | "paused"
  | "completed"
  | "cancelled"
  | "interrupted";

export interface DownloadItem {
  id: number;
  fileName: string;
  state: DownloadState;
  savePath?: string;
  receivedBytes: number;
  totalBytes: number;
  url?: string;
  mimeType?: string;
  startedAt: number;
  completedAt?: number;
  speed?: number;
  timeRemaining?: number;
}

const STORAGE_KEY = "axiom-downloads";
const MAX_STORED = 100;

function loadStored(): DownloadItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);

    if (raw) {
      const parsed = JSON.parse(raw);

      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore invalid stored data.
  }

  return [];
}

export function useDownloads() {
  const [downloads, setDownloads] = useState<DownloadItem[]>(loadStored);

  // Persist download history.
  useEffect(() => {
    try {
      const stored = downloads
        .filter((d) =>
          ["completed", "cancelled", "interrupted"].includes(d.state)
        )
        .slice(0, MAX_STORED);

      localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    } catch {
      // Ignore storage errors.
    }
  }, [downloads]);

  // Receive updates from Electron.
  useEffect(() => {
    const api = window.electronAPI;

    if (!api?.onDownloadUpdate) return;

    const unsubscribe = api.onDownloadUpdate((update) => {
      setDownloads((prev) => {
        const existing = prev.find((d) => d.id === update.id);

        if (existing) {
          return prev.map((d) =>
            d.id === update.id
              ? {
                  ...d,
                  state: update.state,
                  receivedBytes: update.receivedBytes,
                  totalBytes: update.totalBytes,
                  savePath: update.savePath ?? d.savePath,
                  url: update.url ?? d.url,
                  mimeType: update.mimeType ?? d.mimeType,
                  speed: update.speed ?? d.speed,
                  timeRemaining:
                    update.timeRemaining ?? d.timeRemaining,
                  completedAt:
                    update.state === "completed"
                      ? Date.now()
                      : d.completedAt,
                }
              : d
          );
        }

        return [
          {
            id: update.id,
            fileName: update.fileName,
            state: update.state,
            savePath: update.savePath,
            receivedBytes: update.receivedBytes,
            totalBytes: update.totalBytes,
            url: update.url,
            mimeType: update.mimeType,
            speed: update.speed,
            timeRemaining: update.timeRemaining,
            startedAt: Date.now(),
            completedAt:
              update.state === "completed" ? Date.now() : undefined,
          },
          ...prev,
        ];
      });
    });

    return unsubscribe;
  }, []);

  const removeDownload = useCallback((id: number) => {
    setDownloads((prev) => prev.filter((d) => d.id !== id));
  }, []);

  const clearCompleted = useCallback(() => {
    setDownloads((prev) =>
      prev.filter(
        (d) => d.state === "progressing" || d.state === "paused"
      )
    );
  }, []);

  const pauseDownload = useCallback((id: number) => {
    window.electronAPI?.pauseDownload?.(id);
  }, []);

  const cancelDownload = useCallback((id: number) => {
    window.electronAPI?.cancelDownload?.(id);
  }, []);

  // Retry using the original download URL.
  const retryDownload = useCallback(
    async (id: number) => {
      const download = downloads.find((d) => d.id === id);

      if (!download?.url) {
        console.error("Retry failed: download URL not found.", id);
        return false;
      }

      if (
        download.state !== "cancelled" &&
        download.state !== "interrupted"
      ) {
        return false;
      }

      try {
        const result = await window.electronAPI.retryDownload(
          id,
          download.url
        );

        if (!result) {
          console.error("Retry request was rejected:", id);
        }

        return result;
      } catch (error) {
        console.error("Retry download failed:", error);
        return false;
      }
    },
    [downloads]
  );

  const openFile = useCallback((filePath: string) => {
    window.electronAPI?.openFile?.(filePath);
  }, []);

  const showInFolder = useCallback((filePath: string) => {
    window.electronAPI?.showInFolder?.(filePath);
  }, []);

  const activeCount = useMemo(
    () =>
      downloads.filter(
        (d) => d.state === "progressing" || d.state === "paused"
      ).length,
    [downloads]
  );

  return {
    downloads,
    activeCount,
    removeDownload,
    clearCompleted,
    pauseDownload,
    cancelDownload,
    retryDownload,
    openFile,
    showInFolder,
  };
}