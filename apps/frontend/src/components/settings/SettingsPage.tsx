import { useState } from "react";
import type { ChangeEvent } from "react";
import type { SearchEngineId } from "../../hooks/useSearchEngine";

interface SettingsPageProps {
  isDark: boolean;
  onToggleDarkMode: () => void;
  bgImage: string;
  previewBackground: string;
  onBgChange: (e: ChangeEvent<HTMLInputElement>) => void;
  onResetBackground: () => void;
  historyCount: number;
  bookmarksCount: number;
  downloadsCount: number;
  onClearHistory: () => void;
  onOpenHistory: () => void;
  onOpenBookmarks: () => void;
  searchEngineId: SearchEngineId;
  onSearchEngineChange: (id: SearchEngineId) => void;
  /** Privacy → Clear Browsing Data Now (history + completed downloads + cache/cookies). */
  onClearBrowsingData: () => void | Promise<void>;
  /** Downloads → remove completed downloads from the list. */
  onClearCompletedDownloads: () => void;
}

type SettingsSectionTab =
  | "general"
  | "appearance"
  | "search"
  | "privacy"
  | "downloads"
  | "shortcuts"
  | "bookmarks"
  | "history";

interface SettingsNavItem {
  tab: SettingsSectionTab;
  icon: string;
  label: string;
}

const SETTINGS_NAV_ITEMS: SettingsNavItem[] = [
  { tab: "general", icon: "tune", label: "General" },
  { tab: "appearance", icon: "palette", label: "Appearance" },
  { tab: "search", icon: "search", label: "Search Engine" },
  { tab: "privacy", icon: "shield", label: "Privacy & Security" },
  { tab: "downloads", icon: "download", label: "Downloads" },
  { tab: "shortcuts", icon: "keyboard", label: "Shortcuts" },
  { tab: "bookmarks", icon: "bookmarks", label: "Bookmarks" },
  { tab: "history", icon: "history", label: "History" },
];

/** Real keyboard shortcuts implemented in App.tsx's global keydown handler. */
const SHORTCUTS: { action: string; keys: string }[] = [
  { action: "New tab", keys: "Ctrl+T" },
  { action: "Reopen closed tab", keys: "Ctrl+Shift+T" },
  { action: "Close tab", keys: "Ctrl+W" },
  { action: "Duplicate tab", keys: "Ctrl+Shift+D" },
  { action: "Next / previous tab", keys: "Ctrl+Tab / Ctrl+Shift+Tab" },
  { action: "Jump to tab 1–8", keys: "Ctrl+1 … Ctrl+8" },
  { action: "Jump to last tab", keys: "Ctrl+9" },
  { action: "Focus address bar", keys: "Ctrl+L" },
  { action: "Reload page", keys: "Ctrl+R / F5" },
  { action: "Back / forward", keys: "Alt+← / Alt+→" },
  { action: "History", keys: "Ctrl+H" },
  { action: "Bookmarks", keys: "Ctrl+B" },
  { action: "Downloads", keys: "Ctrl+J" },
  { action: "Settings", keys: "Ctrl+," },
  { action: "AI search (home)", keys: "Ctrl+K" },
];

/** A working on/off switch using the design's toggle-track/thumb classes. */
function Toggle({
  checked,
  onToggle,
  label,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className="toggle-btn shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus rounded-full"
    >
      <span
        className={`toggle-track flex items-center px-gutter-xs rounded-full border ${
          checked ? "bg-primary border-primary" : "bg-surface-container border-outline-subtle"
        }`}
      >
        <span className={`toggle-thumb rounded-full ${checked ? "bg-on-primary" : "bg-on-surface-variant"}`} />
      </span>
    </button>
  );
}

export function SettingsPage({
  isDark,
  onToggleDarkMode,
  bgImage,
  previewBackground,
  onBgChange,
  onResetBackground,
  historyCount,
  bookmarksCount,
  downloadsCount,
  onClearHistory,
  onOpenHistory,
  onOpenBookmarks,
  searchEngineId,
  onSearchEngineChange,
  onClearBrowsingData,
  onClearCompletedDownloads,
}: SettingsPageProps) {
  const [activeTab, setActiveTab] = useState<SettingsSectionTab>("general");
  const [clearedNotice, setClearedNotice] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);

  // Privacy & Downloads preferences — persisted to localStorage and pushed to
  // the main process via IPC so they actually take effect (DNT header, save
  // dialog). "Clear on quit" / "Shortcuts enabled" are read by App.tsx at
  // quit-time and on each keydown, so no prop drilling is needed.
  const [dnt, setDnt] = useState(() => localStorage.getItem("axiom-dnt") === "1");
  const [clearOnQuit, setClearOnQuit] = useState(() => localStorage.getItem("axiom-clear-on-quit") === "1");
  const [alwaysAsk, setAlwaysAsk] = useState(() => localStorage.getItem("axiom-always-ask-downloads") !== "0");
  const [shortcutsEnabled, setShortcutsEnabled] = useState(() => localStorage.getItem("axiom-shortcuts-enabled") !== "0");
  const [privacyNotice, setPrivacyNotice] = useState(false);

  function persistToggle(key: string, value: boolean, ipc?: (v: boolean) => void) {
    try {
      localStorage.setItem(key, value ? "1" : "0");
    } catch {
      /* ignore quota errors */
    }
    ipc?.(value);
  }
  const toggleDnt = () => {
    const v = !dnt;
    setDnt(v);
    persistToggle("axiom-dnt", v, (x) => window.electronAPI?.setDnt?.(x));
  };
  const toggleClearOnQuit = () => {
    const v = !clearOnQuit;
    setClearOnQuit(v);
    persistToggle("axiom-clear-on-quit", v);
  };
  const toggleAlwaysAsk = () => {
    const v = !alwaysAsk;
    setAlwaysAsk(v);
    persistToggle("axiom-always-ask-downloads", v, (x) => window.electronAPI?.setAlwaysAskDownloads?.(x));
  };
  const toggleShortcuts = () => {
    const v = !shortcutsEnabled;
    setShortcutsEnabled(v);
    persistToggle("axiom-shortcuts-enabled", v);
  };

  function handleClearBrowsingDataNow() {
    Promise.resolve(onClearBrowsingData()).finally(() => {
      setPrivacyNotice(true);
      setTimeout(() => setPrivacyNotice(false), 3000);
    });
  }

  const handleClearHistory = () => {
    onClearHistory();
    setConfirmingClear(false);
    setClearedNotice(true);
    setTimeout(() => setClearedNotice(false), 3000);
  };

  return (
    <div className="flex-1 flex min-h-0 w-full bg-surface">
      <aside
        aria-label="Settings navigation"
        className="settings-sidebar shrink-0 bg-surface-container-low border-r border-outline-subtle p-gutter-lg flex flex-col gap-gutter-lg"
      >
        <div className="px-gutter-sm pt-gutter-xs">
          <h1 className="font-headline text-headline-md text-on-surface">Settings</h1>
        </div>
        <nav className="flex flex-col gap-gutter-xs" aria-label="Settings sections">
          {SETTINGS_NAV_ITEMS.map((item) => {
            const active = activeTab === item.tab;
            return (
              <button
                key={item.tab}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => setActiveTab(item.tab)}
                className={`flex items-center gap-gutter-md px-gutter-md py-gutter-sm rounded-md font-label text-label-md transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                  active
                    ? "bg-surface-container border border-outline-subtle text-on-surface"
                    : "text-on-surface-variant hover:bg-surface-container/60 hover:text-on-surface"
                }`}
              >
                <span
                  className={`material-symbols-outlined text-[18px] ${active ? "text-primary" : ""}`}
                  aria-hidden="true"
                >
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      <main className="canvas-ambient flex-1 min-w-0 overflow-y-auto px-section-lg py-section-sm">
        <div className="w-full max-w-3xl mx-auto flex flex-col gap-section-sm">
          {activeTab === "general" && (
            <>
              <header className="flex flex-col gap-gutter-xs pb-gutter-lg border-b border-outline-subtle">
                <h2
                  data-component-id="typography-display"
                  data-component-type="typography"
                  data-component-variant="display"
                  className="font-display text-display-lg-mobile text-on-surface"
                >
                  General
                </h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  Configure startup behavior, homepage defaults, new tab preferences, and language.
                </p>
              </header>

              <section aria-labelledby="startup-heading" className="flex flex-col gap-gutter-md">
                <h3 id="startup-heading" className="font-label text-label-md text-neutral-90">
                  Startup Behavior
                </h3>
                <div className="flex flex-col divide-y divide-outline-subtle/70 rounded-lg bg-surface-container-low/70 border border-outline-subtle overflow-hidden">
                  <div className="p-gutter-lg flex flex-col gap-gutter-md">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface">On startup</span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Choose what Browser opens when launching a new browser session.
                      </span>
                    </div>
                    <div role="radiogroup" aria-label="On startup options" className="flex flex-col gap-gutter-sm">
                      <button
                        type="button"
                        role="radio"
                        aria-checked="false"
                        data-radio-group="startup"
                        className="flex items-center gap-gutter-md px-gutter-md py-gutter-sm rounded-md bg-surface/60 border border-outline-subtle hover:bg-surface-container/60 text-left transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                      >
                        <span className="radio-dot w-4 h-4 rounded-full border border-on-surface-variant flex items-center justify-center shrink-0">
                          <span className="w-2 h-2 rounded-full bg-primary opacity-0 transition-opacity duration-hover-shift" />
                        </span>
                        <span className="font-body text-body-md text-on-surface">Open New Tab page</span>
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked="true"
                        data-radio-group="startup"
                        className="flex items-center gap-gutter-md px-gutter-md py-gutter-sm rounded-md bg-surface-container/80 border border-outline-focus/40 text-left transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                      >
                        <span className="radio-dot w-4 h-4 rounded-full border border-primary flex items-center justify-center shrink-0">
                          <span className="w-2 h-2 rounded-full bg-primary opacity-100 transition-opacity duration-hover-shift" />
                        </span>
                        <span className="font-body text-body-md text-on-surface">Continue where you left off</span>
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked="false"
                        data-radio-group="startup"
                        className="flex items-center gap-gutter-md px-gutter-md py-gutter-sm rounded-md bg-surface/60 border border-outline-subtle hover:bg-surface-container/60 text-left transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                      >
                        <span className="radio-dot w-4 h-4 rounded-full border border-on-surface-variant flex items-center justify-center shrink-0">
                          <span className="w-2 h-2 rounded-full bg-primary opacity-0 transition-opacity duration-hover-shift" />
                        </span>
                        <span className="font-body text-body-md text-on-surface">Open a specific set of pages</span>
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              <section aria-labelledby="homepage-heading" className="flex flex-col gap-gutter-md">
                <h3 id="homepage-heading" className="font-label text-label-md text-neutral-90">
                  Homepage
                </h3>
                <div className="flex flex-col divide-y divide-outline-subtle/70 rounded-lg bg-surface-container-low/70 border border-outline-subtle overflow-hidden">
                  <div className="settings-card-row p-gutter-lg flex flex-wrap items-center justify-between gap-gutter-lg">
                    <div className="flex flex-col gap-gutter-xs">
                      <label htmlFor="default-homepage-input" className="font-title text-title-md text-on-surface">
                        Default homepage URL
                      </label>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Destination opened by the Home shortcut and new windows.
                      </span>
                    </div>
                    <div className="flex items-center gap-gutter-sm">
                      <input
                        id="default-homepage-input"
                        type="text"
                        defaultValue="browser://home"
                        className="w-56 px-gutter-md py-gutter-sm rounded-md bg-surface border border-outline-subtle font-mono text-mono-sm text-on-surface focus:border-outline-focus focus:ring-1 focus:ring-outline-focus/40 focus:outline-none transition-colors duration-focus-glow"
                      />
                      <button
                        type="button"
                        className="px-gutter-md py-gutter-sm rounded-md bg-surface-container border border-outline-subtle hover:border-primary/40 text-on-surface inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                      >
                        <span className="material-symbols-outlined text-[15px] text-primary-70" aria-hidden="true">
                          open_in_new
                        </span>
                        <span className="font-label text-label-sm">Open homepage</span>
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              <section aria-labelledby="newtab-heading" className="flex flex-col gap-gutter-md">
                <h3 id="newtab-heading" className="font-label text-label-md text-neutral-90">
                  New Tab Behavior
                </h3>
                <div className="flex flex-col divide-y divide-outline-subtle/70 rounded-lg bg-surface-container-low/70 border border-outline-subtle overflow-hidden">
                  <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                    <div className="flex flex-col gap-gutter-xs">
                      <label htmlFor="new-tab-select" className="font-title text-title-md text-on-surface">
                        New tab destination
                      </label>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Choose what appears when pressing ⌘T or clicking New Tab.
                      </span>
                    </div>
                    <select
                      id="new-tab-select"
                      defaultValue="browser-home"
                      className="w-60 px-gutter-md py-gutter-sm rounded-md bg-surface border border-outline-subtle font-body text-body-sm text-on-surface focus:border-outline-focus focus:ring-1 focus:ring-outline-focus/40 focus:outline-none transition-colors duration-focus-glow"
                    >
                      <option value="browser-home">Open Browser Home</option>
                      <option value="blank">Open blank page</option>
                    </select>
                  </div>
                </div>
              </section>

              <section aria-labelledby="behavior-heading" className="flex flex-col gap-gutter-md">
                <h3 id="behavior-heading" className="font-label text-label-md text-neutral-90">
                  Browser Behavior
                </h3>
                <div className="flex flex-col divide-y divide-outline-subtle/70 rounded-lg bg-surface-container-low/70 border border-outline-subtle overflow-hidden">
                  <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface">Confirm before quitting</span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Warn when closing the browser with multiple active tabs.
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked="true"
                      aria-label="Confirm before quitting"
                      className="toggle-btn shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus rounded-full"
                    >
                      <span className="toggle-track flex items-center px-gutter-xs rounded-full bg-primary border border-primary">
                        <span className="toggle-thumb rounded-full bg-on-primary" />
                      </span>
                    </button>
                  </div>
                  <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface">Preload frequent shortcuts</span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Warm Quick Access connections in the background for instant loading.
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked="true"
                      aria-label="Preload frequent shortcuts"
                      className="toggle-btn shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus rounded-full"
                    >
                      <span className="toggle-track flex items-center px-gutter-xs rounded-full bg-primary border border-primary">
                        <span className="toggle-thumb rounded-full bg-on-primary" />
                      </span>
                    </button>
                  </div>
                  <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface">Open external links in background</span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Keep focus on your current tab when opening links from other apps.
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked="false"
                      aria-label="Open external links in background"
                      className="toggle-btn shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus rounded-full"
                    >
                      <span className="toggle-track flex items-center px-gutter-xs rounded-full bg-surface-container border border-outline-subtle">
                        <span className="toggle-thumb rounded-full bg-on-surface-variant" />
                      </span>
                    </button>
                  </div>
                </div>
              </section>

              <section aria-labelledby="language-heading" className="flex flex-col gap-gutter-md">
                <h3 id="language-heading" className="font-label text-label-md text-neutral-90">
                  Language Preferences
                </h3>
                <div className="flex flex-col divide-y divide-outline-subtle/70 rounded-lg bg-surface-container-low/70 border border-outline-subtle overflow-hidden">
                  <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                    <div className="flex flex-col gap-gutter-xs">
                      <label htmlFor="language-select" className="font-title text-title-md text-on-surface">
                        Display language
                      </label>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Language used for Browser menus, settings, and AI responses.
                      </span>
                    </div>
                    <select
                      id="language-select"
                      defaultValue="en-US"
                      className="w-60 px-gutter-md py-gutter-sm rounded-md bg-surface border border-outline-subtle font-body text-body-sm text-on-surface focus:border-outline-focus focus:ring-1 focus:ring-outline-focus/40 focus:outline-none transition-colors duration-focus-glow"
                    >
                      <option value="en-US">English (United States)</option>
                      <option value="en-GB">English (United Kingdom)</option>
                      <option value="ja">日本語 (Japanese)</option>
                      <option value="de">Deutsch (German)</option>
                    </select>
                  </div>
                  <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface">Spell check</span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Highlight spelling errors in web forms and text fields.
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked="true"
                      aria-label="Spell check"
                      className="toggle-btn shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus rounded-full"
                    >
                      <span className="toggle-track flex items-center px-gutter-xs rounded-full bg-primary border border-primary">
                        <span className="toggle-thumb rounded-full bg-on-primary" />
                      </span>
                    </button>
                  </div>
                </div>
              </section>
            </>
          )}

          {activeTab === "appearance" && (
            <>
              <header className="flex flex-col gap-gutter-xs pb-gutter-lg border-b border-outline-subtle">
                <h2 className="font-display text-display-lg-mobile text-on-surface">Appearance</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  Switch between light and dark mode, and choose a custom background image for the browser.
                </p>
              </header>

              <section aria-labelledby="theme-heading" className="flex flex-col gap-gutter-md">
                <h3 id="theme-heading" className="font-label text-label-md text-neutral-90">
                  Theme
                </h3>
                <div className="flex flex-col divide-y divide-outline-subtle/70 rounded-lg bg-surface-container-low/70 border border-outline-subtle overflow-hidden">
                  <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface inline-flex items-center gap-gutter-sm">
                        <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                          {isDark ? "dark_mode" : "light_mode"}
                        </span>
                        {isDark ? "Dark Mode" : "Light Mode"}
                      </span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Switch between Light Mode and Dark Mode.
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isDark}
                      aria-label="Toggle dark mode"
                      onClick={onToggleDarkMode}
                      className="toggle-btn shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus rounded-full"
                    >
                      <span
                        className={`toggle-track flex items-center px-gutter-xs rounded-full border ${
                          isDark ? "bg-primary border-primary" : "bg-surface-container border-outline-subtle"
                        }`}
                      >
                        <span
                          className={`toggle-thumb rounded-full ${isDark ? "bg-on-primary" : "bg-on-surface-variant"}`}
                        />
                      </span>
                    </button>
                  </div>
                </div>
              </section>

              <section aria-labelledby="background-heading" className="flex flex-col gap-gutter-md">
                <h3 id="background-heading" className="font-label text-label-md text-neutral-90">
                  Background Image
                </h3>
                <div className="flex flex-col divide-y divide-outline-subtle/70 rounded-lg bg-surface-container-low/70 border border-outline-subtle overflow-hidden">
                  <div className="p-gutter-lg flex flex-col gap-gutter-md">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface">Preview</span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        A live preview of your current browser background.
                      </span>
                    </div>
                    <div
                      className="h-32 rounded-md border border-outline-subtle bg-surface"
                      style={{
                        backgroundImage: previewBackground,
                        backgroundSize: "cover",
                        backgroundPosition: "center",
                      }}
                    />
                    <div className="flex flex-wrap items-center gap-gutter-sm">
                      <label className="px-gutter-md py-gutter-sm rounded-md bg-surface-container border border-outline-subtle hover:border-primary/40 text-on-surface inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus cursor-pointer">
                        <span className="material-symbols-outlined text-[15px] text-primary" aria-hidden="true">
                          image
                        </span>
                        <span className="font-label text-label-sm">Choose Image</span>
                        <input type="file" accept="image/*" onChange={onBgChange} className="sr-only" />
                      </label>
                      {bgImage && (
                        <button
                          type="button"
                          onClick={onResetBackground}
                          className="px-gutter-md py-gutter-sm rounded-md bg-surface-container border border-outline-subtle hover:border-primary/40 text-on-surface inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                        >
                          <span className="material-symbols-outlined text-[15px] text-primary" aria-hidden="true">
                            delete
                          </span>
                          <span className="font-label text-label-sm">Remove Image</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </section>
            </>
          )}

          {activeTab === "search" && (
            <>
              <header className="flex flex-col gap-gutter-xs pb-gutter-lg border-b border-outline-subtle">
                <h2 className="font-display text-display-lg-mobile text-on-surface">Search Engine</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  Choose the search engine used in the address bar and new tab.
                </p>
              </header>

              <section aria-labelledby="engine-heading" className="flex flex-col gap-gutter-md">
                <h3 id="engine-heading" className="font-label text-label-md text-neutral-90">
                  Default Search Engine
                </h3>
                <div className="flex flex-col divide-y divide-outline-subtle/70 rounded-lg bg-surface-container-low/70 border border-outline-subtle overflow-hidden">
                  <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface inline-flex items-center gap-gutter-sm">
                        <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                          search
                        </span>
                        Search Engine
                      </span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Search engine used in the address bar and new tab.
                      </span>
                    </div>
                    <select
                      value={searchEngineId}
                      onChange={(e) => onSearchEngineChange(e.target.value as SearchEngineId)}
                      className="w-60 px-gutter-md py-gutter-sm rounded-md bg-surface border border-outline-subtle font-body text-body-sm text-on-surface focus:border-outline-focus focus:ring-1 focus:ring-outline-focus/40 focus:outline-none transition-colors duration-focus-glow"
                    >
                      <option value="google">Google</option>
                      <option value="duckduckgo">DuckDuckGo</option>
                      <option value="bing">Bing</option>
                      <option value="ecosia">Ecosia</option>
                    </select>
                  </div>
                </div>
              </section>
            </>
          )}

          {activeTab === "bookmarks" && (
            <>
              <header className="flex flex-col gap-gutter-xs pb-gutter-lg border-b border-outline-subtle">
                <h2 className="font-display text-display-lg-mobile text-on-surface">Bookmarks</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  View and manage your saved bookmarks.
                </p>
              </header>

              <section aria-labelledby="bookmarks-heading" className="flex flex-col gap-gutter-md">
                <h3 id="bookmarks-heading" className="font-label text-label-md text-neutral-90">
                  Saved Bookmarks
                </h3>
                <div className="flex flex-col divide-y divide-outline-subtle/70 rounded-lg bg-surface-container-low/70 border border-outline-subtle overflow-hidden">
                  <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface inline-flex items-center gap-gutter-sm">
                        <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                          bookmark
                        </span>
                        Bookmarks
                      </span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        {bookmarksCount} saved bookmark{bookmarksCount === 1 ? "" : "s"}.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenBookmarks}
                      className="px-gutter-md py-gutter-sm rounded-md bg-surface-container border border-outline-subtle hover:border-primary/40 text-on-surface inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                    >
                      <span className="material-symbols-outlined text-[15px] text-primary" aria-hidden="true">
                        chevron_right
                      </span>
                      <span className="font-label text-label-sm">Open Bookmarks</span>
                    </button>
                  </div>
                </div>
              </section>
            </>
          )}

          {activeTab === "history" && (
            <>
              <header className="flex flex-col gap-gutter-xs pb-gutter-lg border-b border-outline-subtle">
                <h2 className="font-display text-display-lg-mobile text-on-surface">History</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  View your browsing history and clear browsing data.
                </p>
              </header>

              <section aria-labelledby="history-heading" className="flex flex-col gap-gutter-md">
                <h3 id="history-heading" className="font-label text-label-md text-neutral-90">
                  Browsing Data
                </h3>
                <div className="flex flex-col divide-y divide-outline-subtle/70 rounded-lg bg-surface-container-low/70 border border-outline-subtle overflow-hidden">
                  <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface inline-flex items-center gap-gutter-sm">
                        <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                          history
                        </span>
                        Browsing History
                      </span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        {historyCount} page visit{historyCount === 1 ? "" : "s"} recorded.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={onOpenHistory}
                      className="px-gutter-md py-gutter-sm rounded-md bg-surface-container border border-outline-subtle hover:border-primary/40 text-on-surface inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                    >
                      <span className="material-symbols-outlined text-[15px] text-primary" aria-hidden="true">
                        chevron_right
                      </span>
                      <span className="font-label text-label-sm">Open History</span>
                    </button>
                  </div>

                  <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface inline-flex items-center gap-gutter-sm">
                        <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                          delete
                        </span>
                        Clear Browsing Data
                      </span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Permanently remove browsing history.
                      </span>
                    </div>
                    {!confirmingClear ? (
                      <button
                        type="button"
                        onClick={() => setConfirmingClear(true)}
                        className="px-gutter-md py-gutter-sm rounded-md bg-surface-container border border-outline-subtle hover:border-primary/40 text-on-surface inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                      >
                        <span className="material-symbols-outlined text-[15px] text-primary" aria-hidden="true">
                          delete
                        </span>
                        <span className="font-label text-label-sm">Clear All History</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-gutter-sm">
                        <button
                          type="button"
                          onClick={() => setConfirmingClear(false)}
                          className="px-gutter-md py-gutter-sm rounded-md bg-surface-container border border-outline-subtle hover:border-primary/40 text-on-surface inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                        >
                          <span className="font-label text-label-sm">Cancel</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleClearHistory}
                          className="px-gutter-md py-gutter-sm rounded-md bg-primary text-on-primary border border-primary hover:bg-primary-70 inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                        >
                          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                            delete
                          </span>
                          <span className="font-label text-label-sm">Yes, clear it</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {clearedNotice && (
                  <div className="flex items-center gap-gutter-sm px-gutter-lg py-gutter-md rounded-md bg-accent-purple-soft/40 border border-outline-subtle">
                    <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                      check_circle
                    </span>
                    <span className="font-body text-body-sm text-on-surface">
                      Browsing history cleared successfully.
                    </span>
                  </div>
                )}
              </section>
            </>
          )}

          {activeTab === "privacy" && (
            <>
              <header className="flex flex-col gap-gutter-xs pb-gutter-lg border-b border-outline-subtle">
                <h2 className="font-display text-display-lg-mobile text-on-surface">Privacy &amp; Security</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  Control tracking and browsing data. Preferences here take effect immediately and persist across launches.
                </p>
              </header>

              <section aria-labelledby="privacy-heading" className="flex flex-col gap-gutter-md">
                <h3 id="privacy-heading" className="font-label text-label-md text-neutral-90">Tracking</h3>
                <div className="flex flex-col divide-y divide-outline-subtle/70 rounded-lg bg-surface-container-low/70 border border-outline-subtle overflow-hidden">
                  <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface inline-flex items-center gap-gutter-sm">
                        <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">shield</span>
                        Send &ldquo;Do Not Track&rdquo; header
                      </span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Asks sites not to track you. Applied to every outgoing request; some sites ignore it.
                      </span>
                    </div>
                    <Toggle checked={dnt} onToggle={toggleDnt} label="Send Do Not Track header" />
                  </div>
                  <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface inline-flex items-center gap-gutter-sm">
                        <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">delete_sweep</span>
                        Clear browsing data on quit
                      </span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Wipe local history and completed downloads when the browser closes. Bookmarks and settings are kept.
                      </span>
                    </div>
                    <Toggle checked={clearOnQuit} onToggle={toggleClearOnQuit} label="Clear browsing data on quit" />
                  </div>
                </div>
              </section>

              <section aria-labelledby="privacy-data-heading" className="flex flex-col gap-gutter-md">
                <h3 id="privacy-data-heading" className="font-label text-label-md text-neutral-90">Browsing Data</h3>
                <div className="flex flex-col divide-y divide-outline-subtle/70 rounded-lg bg-surface-container-low/70 border border-outline-subtle overflow-hidden">
                  <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface inline-flex items-center gap-gutter-sm">
                        <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">cleaning_services</span>
                        Clear browsing data now
                      </span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Clears history, completed downloads, cache, cookies and service workers. Bookmarks and settings are kept.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleClearBrowsingDataNow}
                      className="px-gutter-md py-gutter-sm rounded-md bg-primary text-on-primary border border-primary hover:bg-primary-70 inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                    >
                      <span className="material-symbols-outlined text-[15px]" aria-hidden="true">delete_sweep</span>
                      <span className="font-label text-label-sm text-on-primary">Clear Now</span>
                    </button>
                  </div>
                </div>
                {privacyNotice && (
                  <div className="flex items-center gap-gutter-sm px-gutter-lg py-gutter-md rounded-md bg-accent-purple-soft/40 border border-outline-subtle">
                    <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">check_circle</span>
                    <span className="font-body text-body-sm text-on-surface">Browsing data cleared successfully.</span>
                  </div>
                )}
              </section>
            </>
          )}

          {activeTab === "downloads" && (
            <>
              <header className="flex flex-col gap-gutter-xs pb-gutter-lg border-b border-outline-subtle">
                <h2 className="font-display text-display-lg-mobile text-on-surface">Downloads</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  Choose where files are saved and manage the download list.
                </p>
              </header>

              <section aria-labelledby="dl-location-heading" className="flex flex-col gap-gutter-md">
                <h3 id="dl-location-heading" className="font-label text-label-md text-neutral-90">Download Location</h3>
                <div className="flex flex-col divide-y divide-outline-subtle/70 rounded-lg bg-surface-container-low/70 border border-outline-subtle overflow-hidden">
                  <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface inline-flex items-center gap-gutter-sm">
                        <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">folder</span>
                        Downloads folder
                      </span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Files are saved to your system Downloads folder.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => window.electronAPI?.openDownloadsFolder?.()}
                      className="px-gutter-md py-gutter-sm rounded-md bg-surface-container border border-outline-subtle hover:border-primary/40 text-on-surface inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                    >
                      <span className="material-symbols-outlined text-[15px] text-primary-70" aria-hidden="true">open_in_new</span>
                      <span className="font-label text-label-sm">Open folder</span>
                    </button>
                  </div>
                  <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface inline-flex items-center gap-gutter-sm">
                        <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">help</span>
                        Always ask where to save
                      </span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Show the save dialog for every download. Turn off to save straight to the Downloads folder.
                      </span>
                    </div>
                    <Toggle checked={alwaysAsk} onToggle={toggleAlwaysAsk} label="Always ask where to save" />
                  </div>
                </div>
              </section>

              <section aria-labelledby="dl-list-heading" className="flex flex-col gap-gutter-md">
                <h3 id="dl-list-heading" className="font-label text-label-md text-neutral-90">Download List</h3>
                <div className="flex flex-col divide-y divide-outline-subtle/70 rounded-lg bg-surface-container-low/70 border border-outline-subtle overflow-hidden">
                  <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface inline-flex items-center gap-gutter-sm">
                        <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">download</span>
                        {downloadsCount} download{downloadsCount === 1 ? "" : "s"} recorded
                      </span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Remove completed downloads from the list. The files themselves are not deleted from disk.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={onClearCompletedDownloads}
                      disabled={downloadsCount === 0}
                      className="px-gutter-md py-gutter-sm rounded-md bg-surface-container border border-outline-subtle hover:border-primary/40 text-on-surface inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-50 disabled:pointer-events-none"
                    >
                      <span className="material-symbols-outlined text-[15px] text-primary-70" aria-hidden="true">delete_sweep</span>
                      <span className="font-label text-label-sm">Clear completed</span>
                    </button>
                  </div>
                </div>
              </section>
            </>
          )}

          {activeTab === "shortcuts" && (
            <>
              <header className="flex flex-col gap-gutter-xs pb-gutter-lg border-b border-outline-subtle">
                <h2 className="font-display text-display-lg-mobile text-on-surface">Shortcuts</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  Keyboard shortcuts in the browser. Turn them off if they conflict with sites you use.
                </p>
              </header>

              <section aria-labelledby="sc-enable-heading" className="flex flex-col gap-gutter-md">
                <h3 id="sc-enable-heading" className="font-label text-label-md text-neutral-90">Keyboard Shortcuts</h3>
                <div className="flex flex-col divide-y divide-outline-subtle/70 rounded-lg bg-surface-container-low/70 border border-outline-subtle overflow-hidden">
                  <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface inline-flex items-center gap-gutter-sm">
                        <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">keyboard</span>
                        Enable keyboard shortcuts
                      </span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        When off, the browser stops intercepting Ctrl+T, Ctrl+W, Ctrl+Tab and the rest.
                      </span>
                    </div>
                    <Toggle checked={shortcutsEnabled} onToggle={toggleShortcuts} label="Enable keyboard shortcuts" />
                  </div>
                </div>
              </section>

              <section aria-labelledby="sc-ref-heading" className="flex flex-col gap-gutter-md">
                <h3 id="sc-ref-heading" className="font-label text-label-md text-neutral-90">Reference</h3>
                <div className="rounded-lg bg-surface-container-low/70 border border-outline-subtle overflow-hidden">
                  <ul className="divide-y divide-outline-subtle/70">
                    {SHORTCUTS.map((s) => (
                      <li key={s.action} className="px-gutter-lg py-gutter-sm flex items-center justify-between gap-gutter-md">
                        <span className="font-body text-body-sm text-on-surface">{s.action}</span>
                        <kbd className="font-mono text-mono-sm text-on-surface-variant bg-surface border border-outline-subtle rounded px-gutter-xs py-0.5 shrink-0">{s.keys}</kbd>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

export default SettingsPage;
