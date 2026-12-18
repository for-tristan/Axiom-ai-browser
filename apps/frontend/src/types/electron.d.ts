/** A download progress/state update sent from the main process. */
export interface DownloadUpdate {
  id: number;
  state: "progressing" | "completed" | "cancelled" | "interrupted";
  fileName: string;
  savePath?: string;
  receivedBytes: number;
  totalBytes: number;
  url?: string;
  mimeType?: string;
  isPaused?: boolean;
}

export interface IElectronAPI {
  minimize: () => void;
  maximize: () => void;
  close: () => void;
  /** Control center → open another browser window (main process creates it). */
  newWindow: () => void;
  /** Control center → open a private/incognito window (in-memory session). */
  newIncognitoWindow: () => void;
  /** Control center → Clear Browsing Data (cache + cookies + service workers). */
  clearBrowsingData: () => Promise<boolean>;
  /** Settings → Privacy: toggle the Do Not Track header on outgoing requests. */
  setDnt: (enabled: boolean) => void;
  /** Settings → Downloads: toggle the save dialog (off = auto-save to Downloads). */
  setAlwaysAskDownloads: (enabled: boolean) => void;
  /** Settings → Downloads: open the OS Downloads folder in the file manager. */
  openDownloadsFolder: () => Promise<void>;
  on: (channel: string, callback: (...args: unknown[]) => void) => () => void;
  send: (channel: string, data?: unknown) => void;
  invoke: (channel: string, data?: unknown) => Promise<unknown>;
  /** Toggle DevTools (F12 / Ctrl+Shift+I). */
  toggleDevTools: () => void;
  /**
   * Live search autocomplete (Google). Returns [] when offline.
   * `url` is set only on rows Google marks as a site to open directly.
   */
  getSearchSuggestions: (query: string) => Promise<Array<{ text: string; url?: string }>>;
  /** Subscribe to download progress updates. Returns an unsubscribe fn. */
  onDownloadUpdate: (callback: (update: DownloadUpdate) => void) => () => void;
  /** Open a downloaded file in the OS default app. */
  openFile: (filePath: string) => Promise<void>;
  /** Reveal a downloaded file in the OS file manager. */
  showInFolder: (filePath: string) => Promise<void>;
  /** Pause/resume an active download (toggles). */
  pauseDownload: (id: number) => void;
  /** Cancel an active download. */
  cancelDownload: (id: number) => void;
  /** Read a local PDF file's bytes (Buffer→ArrayBuffer) for in-app viewing
   *  and AI text extraction. Used by the in-app PDF viewer. */
  readPdfBytes: (filePath: string) => Promise<ArrayBuffer>;
  /** Save drag-and-dropped PDF bytes to a temp file; returns its absolute
   *  path so the renderer can open it in an in-app tab. */
  saveDroppedPdf: (name: string, bytes: ArrayBuffer | Uint8Array) => Promise<string>;
}

declare global {
  interface Window {
    electronAPI: IElectronAPI;
  }
}
