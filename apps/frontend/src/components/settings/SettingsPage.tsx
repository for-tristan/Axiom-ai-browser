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
  onClearHistory: () => void;
  onOpenHistory: () => void;
  onOpenBookmarks: () => void;
  searchEngineId: SearchEngineId;
  onSearchEngineChange: (id: SearchEngineId) => void;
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

export function SettingsPage({
  isDark,
  onToggleDarkMode,
  bgImage,
  previewBackground,
  onBgChange,
  onResetBackground,
  historyCount,
  bookmarksCount,
  onClearHistory,
  onOpenHistory,
  onOpenBookmarks,
  searchEngineId,
  onSearchEngineChange,
}: SettingsPageProps) {
  const [activeTab, setActiveTab] = useState<SettingsSectionTab>("general");
  const [clearedNotice, setClearedNotice] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);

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
        className="settings-sidebar shrink-0 bg-surface-container-low/60 border-r border-outline-subtle p-gutter-lg flex flex-col gap-gutter-lg"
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

          {(activeTab === "privacy" ||
            activeTab === "downloads" ||
            activeTab === "shortcuts") && (
            <>
              <header className="flex flex-col gap-gutter-xs pb-gutter-lg border-b border-outline-subtle">
                <h2 className="font-display text-display-lg-mobile text-on-surface">
                  {activeTab === "privacy"
                    ? "Privacy & Security"
                    : activeTab === "downloads"
                    ? "Downloads"
                    : "Shortcuts"}
                </h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  Preferences for this section are not yet available.
                </p>
              </header>
              <section className="flex flex-col gap-gutter-md">
                <div className="flex flex-col gap-gutter-xs p-gutter-lg rounded-lg bg-surface-container-low/70 border border-outline-subtle">
                  <span className="font-title text-title-md text-on-surface inline-flex items-center gap-gutter-sm">
                    <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                      {activeTab === "privacy"
                        ? "shield"
                        : activeTab === "downloads"
                        ? "download"
                        : "keyboard"}
                    </span>
                    {activeTab === "privacy"
                      ? "Privacy & Security"
                      : activeTab === "downloads"
                      ? "Downloads"
                      : "Shortcuts"}
                  </span>
                  <span className="font-body text-body-sm text-on-surface-variant">
                    This panel is a placeholder. Configuration options will appear here in a future release.
                  </span>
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
