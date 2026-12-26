export interface Shortcut {
  id: string;
  name: string;
  url: string;
  icon?: string;
  colorClass?: string;
  builtin?: boolean;
}

/** Internal browser pages rendered in place of a webview (axiom://...). */
export type InternalPageId = "settings" | "history" | "bookmarks" | "downloads" | "workspaces" | "pdf";

export interface Workspace {
  id: string;
  name: string;
  icon: string;
  color: string;
  createdAt: number;
  /** When true, tabs in this workspace use an isolated Electron session partition (separate cookies/logins). */
  isolatedSession?: boolean;
}

export interface TabFolder {
  id: string;
  workspaceId: string;
  name: string;
  collapsed?: boolean;
  createdAt: number;
}

export interface TabHomeForwardState {
  title: string;
  url: string;
  initialUrl?: string;
  favicon?: string;
  internalPage?: InternalPageId;
  pdfPath?: string;
  error?: string;
}

export interface Tab {
  id: number;
  title: string;
  active: boolean;
  url: string;
  initialUrl?: string;
  /** When set, the tab shows an internal page (Bookmarks/History/...) instead of a webview. */
  internalPage?: InternalPageId;
  favicon?: string;
  loading?: boolean;
  error?: string;
  /** Set by closeTab() to trigger the exit animation before removal. */
  closing?: boolean;
  /** Workspace this tab belongs to. */
  workspaceId?: string;
  /** Pinned tabs stay compact at the start of the workspace tab strip. */
  pinned?: boolean;
  /** Optional folder inside the tab's workspace. */
  folderId?: string;
  /** Keeps the <webview> mounted in the background when the user navigates Back to Homepage. */
  mountedWebviewUrl?: string;
  /** Incremented when navigating to a new site from Homepage after going Back, replacing discarded forward history. */
  webviewInstanceId?: number;
  /** Saved forward entry so pressing Forward from Homepage restores the page instantly without reload. */
  homeForwardState?: TabHomeForwardState;
  /** Cached JPEG data URL thumbnail captured from the guest <webview>. */
  thumbnail?: string;
  /** True while the tab's guest <webview> is actively emitting audio. */
  audible?: boolean;
  /** True when the user muted this tab's audio. */
  muted?: boolean;
  /** True when the tab's <webview> is unmounted to save RAM while preserving metadata/thumbnail. */
  sleeping?: boolean;
  /** Timestamp (ms) of the last time this tab was active/focused. */
  lastActiveAt?: number;
  /** Absolute local path of a PDF opened in-app (only when internalPage === "pdf").
      The PDF is rendered by the in-app PdfViewer (via a file:// webview) and its
      text is extracted for the AI exactly like a normal web page. */
  pdfPath?: string;
}

export interface StoredTab {
  url: string;
  title: string;
}

export interface ColorTheme {
  id: string;
  name: string;
  gradient: string;
  /** Solid color used for the tab bar and the native window controls
   *  overlay so they match the selected theme. This is the top color
   *  of the theme's gradient. */
  tabBarColor: string;
  /** Vibrant accent color used for the AI mascot glow, focus rings,
   *  and highlights. Changes with each theme so the mascot picks up
   *  the theme's personality (e.g. Ocean → blue, Mint → green). */
  accentColor: string;
}
