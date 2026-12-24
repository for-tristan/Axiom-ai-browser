import { useState } from "react";
import type { ChangeEvent } from "react";
import type { SearchEngineId } from "../../hooks/useSearchEngine";
import { BRAND_ACCENTS, type BrandAccentId } from "../../hooks/useTheme";

interface SettingsPageProps {
  isDark: boolean;
  onToggleDarkMode: () => void;
  bgImage: string;
  previewBackground: string;
  onBgChange: (e: ChangeEvent<HTMLInputElement>) => void;
  onResetBackground: () => void;
  downloadsCount: number;
  searchEngineId: SearchEngineId;
  onSearchEngineChange: (id: SearchEngineId) => void;
  /** Privacy → Clear Browsing Data Now (history + completed downloads + cache/cookies). */
  onClearBrowsingData: () => void | Promise<void>;
  /** Downloads → remove completed downloads from the list. */
  onClearCompletedDownloads: () => void;
  /** General → open the configured homepage URL. */
  onOpenHomepage?: (url: string) => void;
  /** Appearance → vertical tabs sidebar toggle. */
  verticalTabs?: boolean;
  onToggleVerticalTabs?: () => void;
  /** General → Focus mode toggle (auto-hide tabs & toolbar). */
  zenMode?: boolean;
  onToggleZenMode?: () => void;
  /** Appearance → live brand accent preset. */
  brandAccentId?: BrandAccentId;
  onBrandAccentChange?: (id: BrandAccentId) => void;
}

type SettingsSectionTab =
  | "general"
  | "appearance"
  | "search"
  | "privacy"
  | "downloads"
  | "shortcuts";

const SETTINGS_SECTION_KEY = "axiom-settings-section";
const VALID_SECTIONS: SettingsSectionTab[] = [
  "general",
  "appearance",
  "search",
  "privacy",
  "downloads",
  "shortcuts",
];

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
];

/** Real keyboard shortcuts implemented in App.tsx's global keydown handler. */
const SHORTCUTS: { action: string; keys: string }[] = [
  { action: "New tab", keys: "Ctrl+T" },
  { action: "Reopen closed tab", keys: "Ctrl+Shift+T" },
  { action: "Close tab", keys: "Ctrl+W" },
  { action: "Duplicate tab", keys: "Ctrl+Shift+D" },
  { action: "New window", keys: "Ctrl+N" },
  { action: "Private window", keys: "Ctrl+Shift+N" },
  { action: "Next / previous tab", keys: "Ctrl+Tab / Ctrl+Shift+Tab" },
  { action: "Jump to tab 1–8", keys: "Ctrl+1 … Ctrl+8" },
  { action: "Jump to last tab", keys: "Ctrl+9" },
  { action: "Focus address bar", keys: "Ctrl+L" },
  { action: "Reload page", keys: "Ctrl+R / F5" },
  { action: "Back / forward", keys: "Alt+← / Alt+→" },
  { action: "Bookmark current page", keys: "Ctrl+D" },
  { action: "Zoom in / out / reset", keys: "Ctrl++ / Ctrl+- / Ctrl+0" },
  { action: "Print page", keys: "Ctrl+P" },
  { action: "History", keys: "Ctrl+H" },
  { action: "Bookmarks", keys: "Ctrl+B" },
  { action: "Downloads", keys: "Ctrl+J" },
  { action: "Clear browsing data", keys: "Ctrl+Shift+Delete" },
  { action: "Settings", keys: "Ctrl+," },
  { action: "Find in page", keys: "Ctrl+F" },
  { action: "Split view", keys: "Ctrl+\\" },
  { action: "Command palette", keys: "Ctrl+Shift+P" },
  { action: "Focus / Zen Mode", keys: "Alt+Z" },
  { action: "AI search / Assistant", keys: "Ctrl+K" },
  { action: "Switch workspace 1–9", keys: "Alt+1 … Alt+9" },
  { action: "Previous / next workspace", keys: "Ctrl+Alt+← / Ctrl+Alt+→" },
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
  downloadsCount,
  searchEngineId,
  onSearchEngineChange,
  onClearBrowsingData,
  onClearCompletedDownloads,
  onOpenHomepage,
  verticalTabs = false,
  onToggleVerticalTabs,
  zenMode = false,
  onToggleZenMode,
  brandAccentId = "violet",
  onBrandAccentChange,
}: SettingsPageProps) {
  const [activeTab, setActiveTabState] = useState<SettingsSectionTab>(() => {
    try {
      const saved = sessionStorage.getItem(SETTINGS_SECTION_KEY);
      if (saved && VALID_SECTIONS.includes(saved as SettingsSectionTab)) {
        return saved as SettingsSectionTab;
      }
    } catch {
      /* ignore */
    }
    return "general";
  });
  const setActiveTab = (tab: SettingsSectionTab) => {
    setActiveTabState(tab);
    try {
      sessionStorage.setItem(SETTINGS_SECTION_KEY, tab);
    } catch {
      /* ignore */
    }
  };

  // Privacy & Downloads preferences — persisted to localStorage and pushed to
  // the main process via IPC so they actually take effect (DNT header, save
  // dialog). "Clear on quit" / "Shortcuts enabled" are read by App.tsx at
  // quit-time and on each keydown, so no prop drilling is needed.
  const [dnt, setDnt] = useState(() => localStorage.getItem("axiom-dnt") === "1");
  const [clearOnQuit, setClearOnQuit] = useState(() => localStorage.getItem("axiom-clear-on-quit") === "1");
  const [alwaysAsk, setAlwaysAsk] = useState(() => localStorage.getItem("axiom-always-ask-downloads") !== "0");
  const [shortcutsEnabled, setShortcutsEnabled] = useState(() => localStorage.getItem("axiom-shortcuts-enabled") !== "0");
  const [privacyNotice, setPrivacyNotice] = useState(false);

  // General preferences — persisted to localStorage.
  type StartupMode = "new-tab" | "continue" | "specific";
  const [startupMode, setStartupMode] = useState<StartupMode>(() => {
    const saved = localStorage.getItem("axiom-startup-mode");
    return saved === "continue" || saved === "specific" ? saved : "new-tab";
  });
  const [startupUrl, setStartupUrl] = useState(() => localStorage.getItem("axiom-startup-url") ?? "");
  const [homepageUrl, setHomepageUrl] = useState(() => localStorage.getItem("axiom-homepage-url") ?? "axiom://home");
  const [newTabDest, setNewTabDest] = useState<"browser-home" | "workspace-hub" | "blank">(() => {
    const saved = localStorage.getItem("axiom-new-tab-dest");
    return saved === "blank" || saved === "workspace-hub" ? saved : "browser-home";
  });
  const [confirmQuit, setConfirmQuit] = useState(() => localStorage.getItem("axiom-confirm-quit") === "1");
  const [preloadShortcuts, setPreloadShortcuts] = useState(() => localStorage.getItem("axiom-preload-shortcuts") !== "0");
  const [openExternalBg, setOpenExternalBg] = useState(() => localStorage.getItem("axiom-open-external-bg") === "1");
  const [tabSleep, setTabSleep] = useState(() => localStorage.getItem("axiom-tab-sleep") !== "0");
  const [displayLang, setDisplayLang] = useState(() => localStorage.getItem("axiom-language") ?? "en-US");
  const [spellCheck, setSpellCheck] = useState(() => localStorage.getItem("axiom-spellcheck") !== "0");

  function persistString(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
  }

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
                        Choose what Axiom opens when launching a new browser session.
                      </span>
                    </div>
                    <div role="radiogroup" aria-label="On startup options" className="flex flex-col gap-gutter-sm">
                      {([
                        { id: "new-tab", label: "Open New Tab page" },
                        { id: "continue", label: "Continue where you left off" },
                        { id: "specific", label: "Open a specific page" },
                      ] as const).map((opt) => {
                        const selected = startupMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => {
                              setStartupMode(opt.id);
                              persistString("axiom-startup-mode", opt.id);
                            }}
                            className={`flex items-center gap-gutter-md px-gutter-md py-gutter-sm rounded-md text-left transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                              selected
                                ? "bg-surface-container/80 border border-outline-focus/40"
                                : "bg-surface/60 border border-outline-subtle hover:bg-surface-container/60"
                            }`}
                          >
                            <span
                              className={`radio-dot w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                selected ? "border-primary" : "border-on-surface-variant"
                              }`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full bg-primary transition-opacity duration-hover-shift ${
                                  selected ? "opacity-100" : "opacity-0"
                                }`}
                              />
                            </span>
                            <span className="font-body text-body-md text-on-surface">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    {startupMode === "specific" && (
                      <input
                        type="text"
                        aria-label="Startup page URL"
                        value={startupUrl}
                        onChange={(e) => {
                          setStartupUrl(e.target.value);
                          persistString("axiom-startup-url", e.target.value);
                        }}
                        placeholder="https://example.com"
                        className="w-full px-gutter-md py-gutter-sm rounded-md bg-surface border border-outline-subtle font-mono text-mono-sm text-on-surface placeholder:text-on-surface-variant focus:border-outline-focus focus:ring-1 focus:ring-outline-focus/40 focus:outline-none"
                      />
                    )}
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
                        Destination opened by the Home button and new windows.
                      </span>
                    </div>
                    <div className="flex items-center gap-gutter-sm">
                      <input
                        id="default-homepage-input"
                        type="text"
                        value={homepageUrl}
                        onChange={(e) => {
                          setHomepageUrl(e.target.value);
                          persistString("axiom-homepage-url", e.target.value);
                        }}
                        className="w-56 px-gutter-md py-gutter-sm rounded-md bg-surface border border-outline-subtle font-mono text-mono-sm text-on-surface focus:border-outline-focus focus:ring-1 focus:ring-outline-focus/40 focus:outline-none transition-colors duration-focus-glow"
                      />
                      <button
                        type="button"
                        onClick={() => onOpenHomepage?.(homepageUrl)}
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
                        Choose what appears when opening a new tab.
                      </span>
                    </div>
                    <select
                      id="new-tab-select"
                      value={newTabDest}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const val =
                          raw === "blank" || raw === "workspace-hub" ? raw : "browser-home";
                        setNewTabDest(val);
                        persistString("axiom-new-tab-dest", val);
                      }}
                      className="w-60 px-gutter-md py-gutter-sm rounded-md bg-surface border border-outline-subtle font-body text-body-sm text-on-surface focus:border-outline-focus focus:ring-1 focus:ring-outline-focus/40 focus:outline-none transition-colors duration-focus-glow"
                    >
                      <option value="browser-home">Open Axiom Home</option>
                      <option value="workspace-hub">Open Workspace Hub</option>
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
                    <Toggle
                      checked={confirmQuit}
                      onToggle={() => {
                        const v = !confirmQuit;
                        setConfirmQuit(v);
                        persistToggle("axiom-confirm-quit", v);
                      }}
                      label="Confirm before quitting"
                    />
                  </div>
                  <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface">Preload frequent shortcuts</span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Warm Quick Access connections in the background for instant loading.
                      </span>
                    </div>
                    <Toggle
                      checked={preloadShortcuts}
                      onToggle={() => {
                        const v = !preloadShortcuts;
                        setPreloadShortcuts(v);
                        persistToggle("axiom-preload-shortcuts", v);
                      }}
                      label="Preload frequent shortcuts"
                    />
                  </div>
                  <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface">Open external links in background</span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Keep focus on your current tab when opening links from other apps.
                      </span>
                    </div>
                    <Toggle
                      checked={openExternalBg}
                      onToggle={() => {
                        const v = !openExternalBg;
                        setOpenExternalBg(v);
                        persistToggle("axiom-open-external-bg", v);
                      }}
                      label="Open external links in background"
                    />
                  </div>
                  <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface">Sleep inactive tabs</span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Automatically put inactive tabs to sleep after 30 minutes to save memory.
                      </span>
                    </div>
                    <Toggle
                      checked={tabSleep}
                      onToggle={() => {
                        const v = !tabSleep;
                        setTabSleep(v);
                        persistToggle("axiom-tab-sleep", v);
                      }}
                      label="Sleep inactive tabs"
                    />
                  </div>
                  {onToggleZenMode && (
                    <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                      <div className="flex flex-col gap-gutter-xs">
                        <span className="font-title text-title-md text-on-surface">Focus mode</span>
                        <span className="font-body text-body-sm text-on-surface-variant">
                          Auto-hide tabs and toolbar. Move your cursor to the top or left edge to reveal them.
                        </span>
                      </div>
                      <Toggle
                        checked={zenMode}
                        onToggle={onToggleZenMode}
                        label="Focus mode"
                      />
                    </div>
                  )}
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
                        Language used for Axiom menus, settings, and AI responses.
                      </span>
                    </div>
                    <select
                      id="language-select"
                      value={displayLang}
                      onChange={(e) => {
                        setDisplayLang(e.target.value);
                        persistString("axiom-language", e.target.value);
                      }}
                      className="w-60 px-gutter-md py-gutter-sm rounded-md bg-surface border border-outline-subtle font-body text-body-sm text-on-surface focus:border-outline-focus focus:ring-1 focus:ring-outline-focus/40 focus:outline-none transition-colors duration-focus-glow"
                    >
                      <option value="en-US">English (United States)</option>
                      <option value="en-GB">English (United Kingdom)</option>
                      <option value="ar">العربية (Arabic)</option>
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
                    <Toggle
                      checked={spellCheck}
                      onToggle={() => {
                        const v = !spellCheck;
                        setSpellCheck(v);
                        persistToggle("axiom-spellcheck", v);
                        document.documentElement.spellcheck = v;
                      }}
                      label="Spell check"
                    />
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
                  <div className="settings-card-row p-gutter-lg flex flex-wrap items-center justify-between gap-gutter-lg">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface inline-flex items-center gap-gutter-sm">
                        <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                          palette
                        </span>
                        Brand Accent
                      </span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Live-preview Axiom&apos;s primary accent color across the browser chrome.
                      </span>
                    </div>
                    <div role="radiogroup" aria-label="Brand accent color" className="flex items-center gap-gutter-sm flex-wrap">
                      {(Object.keys(BRAND_ACCENTS) as BrandAccentId[]).map((id) => {
                        const preset = BRAND_ACCENTS[id];
                        const active = brandAccentId === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            title={preset.label}
                            onClick={() => onBrandAccentChange?.(id)}
                            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border font-label text-label-sm transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                              active
                                ? "bg-surface-container border-primary text-on-surface shadow-[0_0_12px_-3px_rgb(var(--c-primary)/0.45)]"
                                : "bg-surface/60 border-outline-subtle text-on-surface-variant hover:text-on-surface hover:border-primary/40"
                            }`}
                          >
                            <span
                              className="w-3 h-3 rounded-full shrink-0"
                              style={{ backgroundColor: preset.swatch }}
                              aria-hidden="true"
                            />
                            <span>{preset.shortLabel}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  {onToggleVerticalTabs && (
                    <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                      <div className="flex flex-col gap-gutter-xs">
                        <span className="font-title text-title-md text-on-surface inline-flex items-center gap-gutter-sm">
                          <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                            view_sidebar
                          </span>
                          Vertical tabs
                        </span>
                        <span className="font-body text-body-sm text-on-surface-variant">
                          Show open tabs in a collapsible left sidebar instead of the top strip.
                        </span>
                      </div>
                      <Toggle
                        checked={verticalTabs}
                        onToggle={onToggleVerticalTabs}
                        label="Vertical tabs"
                      />
                    </div>
                  )}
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
