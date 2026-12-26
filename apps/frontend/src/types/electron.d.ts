/** A download progress/state update sent from the main process. */
export interface DownloadUpdate {
  id: string | number;
  state: "progressing" | "completed" | "cancelled" | "interrupted";
  fileName: string;
  savePath?: string;
  receivedBytes: number;
  totalBytes: number;
  url?: string;
  mimeType?: string;
  isPaused?: boolean;
  speedBytesPerSec?: number | null;
  etaSeconds?: number | null;
}

/** Payload emitted by main process when the user right-clicks inside a <webview>. */
export interface WebviewContextMenuPayload {
  webContentsId: number;
  x: number;
  y: number;
  linkURL: string;
  srcURL: string;
  mediaType: string;
  selectionText: string;
  isEditable: boolean;
  pageURL: string;
}

/** Payload emitted by main process when a <webview> starts/stops playing audio. */
export interface WebviewAudioStatePayload {
  webContentsId: number;
  audible: boolean;
}

/** Payload emitted by main process when a <webview> requests opening a URL (target=_blank / window.open). */
export interface WebviewOpenUrlPayload {
  url: string;
  background: boolean;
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
  /** Workspace → clear isolated partition cache and storage. */
  clearWorkspaceSession: (workspaceId: string) => Promise<boolean>;
  /** Settings → Privacy: toggle the Do Not Track header on outgoing requests. */
  setDnt: (enabled: boolean) => void;
  /** Settings → Downloads: toggle the save dialog (off = auto-save to Downloads). */
  setAlwaysAskDownloads: (enabled: boolean) => void;
  /** Settings → Downloads: open the OS Downloads folder in the file manager. */
  openDownloadsFolder: () => Promise<void>;
  on: (channel: string, callback: (...args: unknown[]) => void) => () => void;
  send: (channel: string, data?: unknown) => void;
  /** Toggle DevTools (F12 / Ctrl+Shift+I). */
  toggleDevTools: () => void;
  /** Open DevTools Inspector at webview-local coordinates (x, y). */
  inspectWebviewElement: (webContentsId: number, x: number, y: number) => void;
  /** Copy image at webview-local coordinates (x, y) to clipboard. */
  copyWebviewImageAt: (webContentsId: number, x: number, y: number) => void;
  /** Download an image from a webview URL. */
  saveWebviewImage: (webContentsId: number, url: string) => void;
  /** Set audio muted state on a webview via the main process. */
  setWebviewAudioMuted?: (webContentsId: number, muted: boolean) => void;
  /** Capture a resized JPEG data-URL thumbnail of a webview. */
  captureWebviewThumbnail: (webContentsId: number) => Promise<string | null>;
  /**
   * Live search autocomplete (Google). Returns [] when offline.
   * `url` is set only on rows Google marks as a site to open directly.
   */
  getSearchSuggestions: (query: string) => Promise<Array<{ text: string; url?: string }>>;
  /** Subscribe to download progress updates. Returns an unsubscribe fn. */
  onDownloadUpdate: (callback: (update: DownloadUpdate) => void) => () => void;
  /** Open a downloaded file in the OS default app. */
  openFile: (filePath: string) => Promise<{ ok: boolean; error?: string } | void>;
  /** Reveal a downloaded file in the OS file manager. */
  showInFolder: (filePath: string) => Promise<void>;
  /** Pause/resume an active download (toggles). */
  pauseDownload: (id: string | number) => void;
  /** Cancel an active download. */
  cancelDownload: (id: string | number) => void;
  /** Read a local PDF file's bytes (Buffer→ArrayBuffer) for in-app viewing
   *  and AI text extraction. Used by the in-app PDF viewer. */
  readPdfBytes: (filePath: string) => Promise<ArrayBuffer>;
  /** Save drag-and-dropped PDF bytes to a temp file; returns its absolute
   *  path so the renderer can open it in an in-app tab. */
  saveDroppedPdf: (name: string, bytes: ArrayBuffer | Uint8Array) => Promise<string>;
  /** Safely open a mailto: or tel: link in the OS default handler. */
  openExternalUrl?: (url: string) => Promise<boolean>;
}

declare global {
  interface Window {
    electronAPI: IElectronAPI;
  }
}
