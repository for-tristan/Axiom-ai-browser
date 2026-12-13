/** A download progress/state update sent from the main process. */
export interface DownloadUpdate {
  id: number;
  state:
    | "progressing"
    | "paused"
    | "completed"
    | "cancelled"
    | "interrupted";

  fileName: string;
  savePath?: string;
  receivedBytes: number;
  totalBytes: number;
  speed?: number;
  timeRemaining?: number;
  url?: string;
  mimeType?: string;
}

export interface IElectronAPI {
  minimize: () => void;
  maximize: () => void;
  close: () => void;

  on: (
    channel: string,
    callback: (...args: unknown[]) => void
  ) => () => void;

  send: (channel: string, data?: unknown) => void;
  invoke: (channel: string, data?: unknown) => Promise<unknown>;

  /** Toggle DevTools (F12 / Ctrl+Shift+I). */
  toggleDevTools: () => void;

  /** Subscribe to download progress updates. */
  onDownloadUpdate: (
    callback: (update: DownloadUpdate) => void
  ) => () => void;

  /** Open a downloaded file. */
  openFile: (filePath: string) => Promise<void>;

  /** Reveal a downloaded file in the OS file manager. */
  showInFolder: (filePath: string) => Promise<void>;

  /** Pause or resume an active download. */
  pauseDownload: (id: number) => void;

  /** Cancel an active download. */
  cancelDownload: (id: number) => void;

  /** Retry a failed or cancelled download. */
  retryDownload: (id: number, url: string) => Promise<boolean>;
}

declare global {
  interface Window {
    electronAPI: IElectronAPI;
  }
}