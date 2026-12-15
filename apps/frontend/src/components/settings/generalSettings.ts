export type StartupOption = "new-tab" | "continue" | "specific-pages";
export type NewTabDestination = "browser-home" | "blank-page" | "search-engine";
export type DisplayLanguage = "en-US" | "en-GB" | "ar";

export const GENERAL_STORAGE_KEYS = {
  startupMode: "axiom-startup-mode",
  specificPages: "axiom-startup-pages",
  homepageUrl: "axiom-homepage-url",
  newTabDest: "axiom-new-tab-dest",
  confirmQuit: "axiom-confirm-before-quitting",
  preloadShortcuts: "axiom-preload-shortcuts",
  openExternalBg: "axiom-open-external-bg",
  displayLanguage: "axiom-display-language",
  spellCheck: "axiom-spell-check",
  autoClearHistory: "axiom-auto-clear-history",
  blockNonHttp: "axiom-block-non-http",
} as const;