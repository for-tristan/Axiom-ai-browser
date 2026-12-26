import { useEffect, useRef } from "react";
import type { Dispatch, RefObject, SetStateAction } from "react";
import type { InternalPageId, Tab, Workspace } from "../types/browser";

export interface UseKeyboardShortcutsParams {
  workspaces: Workspace[];
  activeWorkspaceId: string;
  handleSwitchWorkspace: (id: string) => void;
  reopenClosedTab: () => void;
  addTab: (url?: string, title?: string) => number;
  closeTab: (id: number) => void;
  selectTab: (id: number) => void;
  stepTab: (delta: number) => void;
  duplicateTab: (id: number) => void;
  tabs: Tab[];
  workspaceTabs?: Tab[];
  activeTab: Tab | undefined;
  activeTabId: number;
  openInternalPage: (page: InternalPageId) => void;
  toggleBookmark: (title: string, url: string, favicon?: string) => void;
  handleNewWindow: () => void;
  handleNewIncognitoWindow: () => void;
  handlePrint: () => void;
  handleClearBrowsingData: () => void | Promise<void>;
  handleZoomIn: () => void;
  handleZoomOut: () => void;
  handleZoomReset: () => void;
  handleFindInPage: () => void;
  handleFindClose: () => void;
  findOpen: boolean;
  handleToggleSplitView: () => void;
  handleToggleBookmarksBar?: () => void;
  handleFocusOtherPane?: () => void;
  handleGoBack: () => void;
  handleGoForward: () => void;
  handleToggleZenMode: () => void;
  zenMode?: boolean;
  commandPaletteOpen: boolean;
  toggleCommandPalette: () => void;
  closeCommandPalette: () => void;
  homeSearchInputRef: RefObject<HTMLInputElement | null>;
  addressInputRef: RefObject<HTMLInputElement | null>;
  webviewRefs: RefObject<Map<number, ElectronWebviewElement>>;
  setAiOpen: Dispatch<SetStateAction<boolean>>;
}

function safeReloadWebview(wv: ElectronWebviewElement | undefined) {
  try {
    wv?.reload?.();
  } catch {
    // Ignore if webview is not yet dom-ready
  }
}

function safeStopWebview(wv: ElectronWebviewElement | undefined) {
  try {
    wv?.stop?.();
  } catch {
    // Ignore if webview is not yet dom-ready
  }
}

export function useKeyboardShortcuts(params: UseKeyboardShortcutsParams) {
  const workspaceShortcutRef = useRef({
    workspaces: params.workspaces,
    activeWorkspaceId: params.activeWorkspaceId,
    handleSwitchWorkspace: params.handleSwitchWorkspace,
  });

  const shortcutsRef = useRef(params);

  useEffect(() => {
    workspaceShortcutRef.current = {
      workspaces: params.workspaces,
      activeWorkspaceId: params.activeWorkspaceId,
      handleSwitchWorkspace: params.handleSwitchWorkspace,
    };
    shortcutsRef.current = params;
  });

  // Silent workspace keyboard shortcuts: Alt+1..9 and Ctrl+Alt+Left/Right.
  // Uses event.code for Digit1..Digit9 so shortcuts work in Arabic & English layouts.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (localStorage.getItem("axiom-shortcuts-enabled") === "0") return;
      const {
        workspaces: wsList,
        activeWorkspaceId: currentId,
        handleSwitchWorkspace: switchWs,
      } = workspaceShortcutRef.current;
      if (wsList.length <= 1) return;

      if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
        const m = event.code.match(/^Digit([1-9])$/);
        if (m) {
          const idx = Number(m[1]) - 1;
          const target = wsList[idx];
          if (target) {
            event.preventDefault();
            switchWs(target.id);
          }
        }
      } else if (event.ctrlKey && event.altKey && !event.metaKey && !event.shiftKey) {
        if (event.code === "ArrowRight" || event.code === "ArrowLeft") {
          event.preventDefault();
          const currentIdx = Math.max(0, wsList.findIndex((w) => w.id === currentId));
          const delta = event.code === "ArrowRight" ? 1 : -1;
          const nextIdx = (currentIdx + delta + wsList.length) % wsList.length;
          switchWs(wsList[nextIdx].id);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      const s = shortcutsRef.current;

      // Settings → Shortcuts: if the user disabled keyboard shortcuts, let
      // everything fall through to the page/webview (no browser intercepts).
      if (localStorage.getItem("axiom-shortcuts-enabled") === "0") return;

      if (mod && event.shiftKey && key === "t") { event.preventDefault(); s.reopenClosedTab(); return; }
      if (mod && !event.shiftKey && key === "t") { event.preventDefault(); s.addTab(); return; }
      if (mod && key === "w") {
        event.preventDefault();
        const wsTabs = s.workspaceTabs ?? s.tabs;
        if (s.activeTab && wsTabs.length > 1) s.closeTab(s.activeTab.id);
        return;
      }
      if (mod && event.shiftKey && key === "d") { event.preventDefault(); if (s.activeTab) s.duplicateTab(s.activeTab.id); return; }
      if (mod && !event.shiftKey && key === "d") {
        event.preventDefault();
        if (s.activeTab?.url && /^https?:\/\//i.test(s.activeTab.url)) {
          s.toggleBookmark(s.activeTab.title || s.activeTab.url, s.activeTab.url, s.activeTab.favicon);
        }
        return;
      }
      if (mod && event.shiftKey && key === "n") { event.preventDefault(); s.handleNewIncognitoWindow(); return; }
      if (mod && !event.shiftKey && key === "n") { event.preventDefault(); s.handleNewWindow(); return; }
      if (mod && event.shiftKey && (key === "p" || event.code === "KeyP")) { event.preventDefault(); s.toggleCommandPalette(); return; }
      if (mod && !event.shiftKey && key === "p") { event.preventDefault(); s.handlePrint(); return; }
      if (mod && key === "f") { event.preventDefault(); s.handleFindInPage(); return; }
      if (mod && event.key === "\\") { event.preventDefault(); s.handleToggleSplitView(); return; }
      if (mod && event.shiftKey && (key === "delete" || key === "backspace")) { event.preventDefault(); void s.handleClearBrowsingData(); return; }
      if (mod && (key === "=" || key === "+")) { event.preventDefault(); s.handleZoomIn(); return; }
      if (mod && (key === "-" || key === "_")) { event.preventDefault(); s.handleZoomOut(); return; }
      if (mod && key === "0") { event.preventDefault(); s.handleZoomReset(); return; }
      if (mod && !event.shiftKey && (key === "k" || event.code === "KeyK")) {
        event.preventDefault();
        s.toggleCommandPalette();
        return;
      }
      if (mod && key === "l") {
        event.preventDefault();
        if (!s.zenMode && s.addressInputRef.current) {
          s.addressInputRef.current.focus();
          s.addressInputRef.current.select();
        } else {
          s.toggleCommandPalette();
        }
        return;
      }
      if (mod && key === "h") { event.preventDefault(); s.openInternalPage("history"); return; }
      if (mod && event.shiftKey && key === "b") { event.preventDefault(); s.handleToggleBookmarksBar?.(); return; }
      if (mod && !event.shiftKey && key === "b") { event.preventDefault(); s.openInternalPage("bookmarks"); return; }
      if (mod && !event.altKey && event.shiftKey && key === "o") { event.preventDefault(); s.handleFocusOtherPane?.(); return; }
      if (mod && key === "j") { event.preventDefault(); s.openInternalPage("downloads"); return; }
      if (mod && key === ",") { event.preventDefault(); s.openInternalPage("settings"); return; }
      if ((mod && key === "r") || event.key === "F5") {
        event.preventDefault();
        if (s.activeTab?.initialUrl && !s.activeTab.internalPage) {
          safeReloadWebview(s.webviewRefs.current.get(s.activeTabId));
        }
        return;
      }
      if (mod && event.key === "Tab") { event.preventDefault(); s.stepTab(event.shiftKey ? -1 : 1); return; }
      if (mod && /^[1-9]$/.test(event.key)) {
        event.preventDefault();
        const wsTabs = s.workspaceTabs ?? s.tabs;
        const index = event.key === "9" ? wsTabs.length - 1 : Number(event.key) - 1;
        if (wsTabs[index]) s.selectTab(wsTabs[index].id);
        return;
      }
      if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.key === "ArrowLeft") {
        event.preventDefault();
        s.handleGoBack();
        return;
      }
      if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.key === "ArrowRight") {
        event.preventDefault();
        s.handleGoForward();
        return;
      }
      if (event.altKey && !mod && !event.shiftKey && event.key === "\\") {
        event.preventDefault();
        s.handleFocusOtherPane?.();
        return;
      }
      if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && key === "z") {
        event.preventDefault();
        s.handleToggleZenMode();
        return;
      }
      if (event.key === "Escape") {
        if (s.commandPaletteOpen) { event.preventDefault(); s.closeCommandPalette(); return; }
        if (s.findOpen) { event.preventDefault(); s.handleFindClose(); return; }
        if (s.activeTab?.loading) safeStopWebview(s.webviewRefs.current.get(s.activeTabId));
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);
}
