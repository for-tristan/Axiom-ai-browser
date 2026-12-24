import type { DetailedHTMLProps, HTMLAttributes } from "react";

declare global {
  interface ElectronWebviewElement extends HTMLElement {
    canGoBack(): boolean;
    canGoForward(): boolean;
    goBack(): void;
    goForward(): void;
    loadURL(url: string): Promise<void>;
    reload(): void;
    stop(): void;
    isLoading(): boolean;
    getTitle(): string;
    getURL(): string;
    /** Execute JavaScript in the webview's context. Returns the result. */
    executeJavaScript(code: string): Promise<unknown>;
    /** Inject CSS into the webview's page. Returns a key for removeInsertedCSS. */
    insertCSS(css: string): Promise<string>;
    /** Set the page zoom factor (1 = 100%). Used by the control-center zoom. */
    setZoomFactor(factor: number): void;
    /** Search text inside the webview page. Returns the request ID. */
    findInPage(
      text: string,
      options?: { forward?: boolean; findNext?: boolean; matchCase?: boolean }
    ): number;
    /** Stop finding in page and clear/keep/activate the selection. */
    stopFindInPage(action: "clearSelection" | "keepSelection" | "activateSelection"): void;
    /** Return Electron webContents numeric id for IPC actions. */
    getWebContentsId(): number;
    /** Mute/unmute guest page audio. */
    setAudioMuted(muted: boolean): void;
    /** Query whether guest page audio is muted. */
    isAudioMuted(): boolean;
    /** Query whether guest page is currently emitting audio. */
    isCurrentlyAudible(): boolean;
  }
}

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      webview: DetailedHTMLProps<
        HTMLAttributes<ElectronWebviewElement>,
        ElectronWebviewElement
      > & {
        src: string;
        webpreferences?: string;
        partition?: string;
      };
    }
  }
}
