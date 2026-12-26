import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import type { SearchEngineId } from "../../hooks/useSearchEngine";
import type { AutoArchiveHours } from "../../hooks/useArchivedTabs";
import {
  BRAND_ACCENTS,
  UI_FONTS,
  type BrandAccentId,
  type ThemeMode,
  type UiDensity,
  type UiFontId,
} from "../../hooks/useTheme";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { ClearSweepIcon, DownloadsCircleIcon, ShieldPrivacyIcon } from "../common/ToolbarIcons";

interface SettingsPageProps {
  isDark: boolean;
  onToggleDarkMode: () => void;
  /** Appearance → 3-way theme mode (System / Light / Dark). Optional for backwards-compat. */
  themeMode?: ThemeMode;
  onSetThemeMode?: (mode: ThemeMode) => void;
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
  /** Appearance → floating viewport card frame toggle. */
  frameMode?: boolean;
  onToggleFrameMode?: () => void;
  /** Appearance → hide top toolbar and move controls/URL bar into sidebar. */
  sidebarOnlyChrome?: boolean;
  onToggleSidebarOnlyChrome?: () => void;
  /** Appearance → subtle outer window frame tint using active workspace color. */
  workspaceFrameTint?: boolean;
  onToggleWorkspaceFrameTint?: () => void;
  /** General → Focus mode toggle (auto-hide tabs & toolbar). */
  zenMode?: boolean;
  onToggleZenMode?: () => void;
  /** Appearance → live brand accent preset. */
  brandAccentId?: BrandAccentId;
  onBrandAccentChange?: (id: BrandAccentId) => void;
  /** Appearance → live UI font family preset. */
  uiFontId?: UiFontId;
  onUiFontChange?: (id: UiFontId) => void;
  /** Appearance → interface density (comfortable / compact). */
  uiDensity?: UiDensity;
  onUiDensityChange?: (density: UiDensity) => void;
  /** General → auto-archive inactive tabs after N hours (0 = Off). */
  autoArchiveHours?: AutoArchiveHours;
  onAutoArchiveHoursChange?: (hours: AutoArchiveHours) => void;
  /** General → reopen the 3-step OnboardingModal. */
  onLaunchOnboarding?: () => void;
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

/** Real keyboard shortcuts implemented in useKeyboardShortcuts.ts / App.tsx. */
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
  { action: "Stop loading", keys: "Esc" },
  { action: "Back / forward", keys: "Alt+← / Alt+→" },
  { action: "Bookmark current page", keys: "Ctrl+D" },
  { action: "Bookmarks bar", keys: "Ctrl+Shift+B" },
  { action: "Zoom in / out / reset", keys: "Ctrl++ / Ctrl+- / Ctrl+0" },
  { action: "Print page", keys: "Ctrl+P" },
  { action: "History", keys: "Ctrl+H" },
  { action: "Bookmarks", keys: "Ctrl+B" },
  { action: "Downloads", keys: "Ctrl+J" },
  { action: "Clear browsing data", keys: "Ctrl+Shift+Delete" },
  { action: "Settings", keys: "Ctrl+," },
  { action: "Find in page", keys: "Ctrl+F" },
  { action: "Split view", keys: "Ctrl+\\" },
  { action: "Focus other split pane", keys: "Alt+\\ / Ctrl+Shift+O" },
  { action: "Link peek", keys: "Shift+Click link" },
  { action: "Reading mode", keys: "Toolbar / Command Palette" },
  { action: "Mute tab", keys: "Tab Speaker / Command Palette" },
  { action: "Command palette", keys: "Ctrl+K / Ctrl+Shift+P" },
  { action: "Focus / Zen Mode", keys: "Alt+Z" },
  { action: "DevTools", keys: "F12 / Ctrl+Shift+I" },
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
  themeMode,
  onSetThemeMode,
  bgImage,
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
  frameMode = true,
  onToggleFrameMode,
  sidebarOnlyChrome = true,
  onToggleSidebarOnlyChrome,
  workspaceFrameTint = true,
  onToggleWorkspaceFrameTint,
  zenMode = false,
  onToggleZenMode,
  brandAccentId = "violet",
  onBrandAccentChange,
  uiFontId = "jakarta",
  onUiFontChange,
  uiDensity = "comfortable",
  onUiDensityChange,
  autoArchiveHours = 12,
  onAutoArchiveHoursChange,
  onLaunchOnboarding,
}: SettingsPageProps) {
  const bgFileInputRef = useRef<HTMLInputElement>(null);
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
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  // General preferences — persisted to localStorage.
  type StartupMode = "new-tab" | "continue" | "specific";
  const [startupMode, setStartupMode] = useState<StartupMode>(() => {
    const saved = localStorage.getItem("axiom-startup-mode");
    return saved === "continue" || saved === "specific" ? saved : "new-tab";
  });
  const [startupUrl, setStartupUrl] = useState(() => localStorage.getItem("axiom-startup-url") ?? "");
  const [homepageUrl, setHomepageUrl] = useState(() => localStorage.getItem("axiom-homepage-url") ?? "axiom://home");
  type NewTabDestination = "browser-home" | "workspace-hub" | "command-bar" | "blank";
  const [newTabDest, setNewTabDest] = useState<NewTabDestination>(() => {
    const saved = localStorage.getItem("axiom-new-tab-dest");
    return saved === "blank" || saved === "workspace-hub" || saved === "command-bar"
      ? saved
      : "browser-home";
  });

  useEffect(() => {
    const syncNewTabDest = () => {
      const saved = localStorage.getItem("axiom-new-tab-dest");
      setNewTabDest(
        saved === "blank" || saved === "workspace-hub" || saved === "command-bar"
          ? saved
          : "browser-home",
      );
    };
    window.addEventListener("axiom-new-tab-dest-changed", syncNewTabDest);
    return () => window.removeEventListener("axiom-new-tab-dest-changed", syncNewTabDest);
  }, []);
  const [confirmQuit, setConfirmQuit] = useState(() => localStorage.getItem("axiom-confirm-quit") === "1");
  const [openExternalBg, setOpenExternalBg] = useState(() => localStorage.getItem("axiom-open-external-bg") === "1");
  const [tabSleep, setTabSleep] = useState(() => localStorage.getItem("axiom-tab-sleep") !== "0");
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
    window.dispatchEvent(new CustomEvent("axiom-shortcuts-changed", { detail: { enabled: v } }));
  };

  function handleClearBrowsingDataNow() {
    setConfirmClearOpen(true);
  }

  function confirmClearBrowsingData() {
    setConfirmClearOpen(false);
    Promise.resolve(onClearBrowsingData()).finally(() => {
      setPrivacyNotice(true);
      setTimeout(() => setPrivacyNotice(false), 3000);
    });
  }

  return (
    <div className="internal-page-container flex-1 flex flex-col min-h-0 h-full w-full bg-surface overflow-clip">
      <div className="internal-page-split flex-1 flex min-h-0 w-full">
        <aside
          aria-label="Settings navigation"
          className="settings-sidebar shrink-0 overflow-y-auto bg-surface-container-low border-r border-outline-subtle p-gutter-lg flex flex-col gap-gutter-lg"
        >
        <div className="px-gutter-sm pt-gutter-xs">
          <h1 className="font-editorial font-normal tracking-[-0.02em] text-headline-md text-on-surface">Settings</h1>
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
                {item.tab === "privacy" ? (
                  <ShieldPrivacyIcon
                    size={17}
                    className={active ? "text-primary shrink-0" : "shrink-0"}
                  />
                ) : item.tab === "downloads" ? (
                  <DownloadsCircleIcon
                    size={17}
                    className={active ? "text-primary shrink-0" : "shrink-0"}
                  />
                ) : (
                  <span
                    className={`material-symbols-outlined text-[18px] ${active ? "text-primary" : ""}`}
                    aria-hidden="true"
                  >
                    {item.icon}
                  </span>
                )}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      <main className="internal-page-main canvas-ambient flex-1 min-w-0 min-h-0 overflow-y-auto px-section-lg py-section-sm">
        <div className="w-full max-w-3xl mx-auto flex flex-col gap-section-sm">
          {activeTab === "general" && (
            <>
              <header className="flex flex-col gap-gutter-xs pb-gutter-lg border-b border-outline-subtle">
                <h2
                  data-component-id="typography-display"
                  data-component-type="typography"
                  data-component-variant="display"
                  className="font-editorial font-normal tracking-[-0.025em] text-display-lg-mobile text-on-surface"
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
                  <div className="settings-card-row p-gutter-lg flex flex-col gap-gutter-md">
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
                        className="w-full px-gutter-md py-gutter-sm rounded-md bg-surface border border-outline-subtle hover:border-primary/40 font-mono text-mono-sm text-on-surface placeholder:text-on-surface-variant focus:border-outline-focus focus:ring-1 focus:ring-outline-focus/40 focus:outline-none transition-colors"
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
                    <div className="flex flex-wrap items-center gap-gutter-sm w-full">
                      <input
                        id="default-homepage-input"
                        type="text"
                        value={homepageUrl}
                        onChange={(e) => {
                          setHomepageUrl(e.target.value);
                          persistString("axiom-homepage-url", e.target.value);
                        }}
                        className="flex-1 min-w-[160px] px-gutter-md py-gutter-sm rounded-md bg-surface border border-outline-subtle hover:border-primary/40 font-mono text-mono-sm text-on-surface focus:border-outline-focus focus:ring-1 focus:ring-outline-focus/40 focus:outline-none transition-colors duration-focus-glow"
                      />
                      <button
                        type="button"
                        onClick={() => onOpenHomepage?.(homepageUrl)}
                        className="whitespace-nowrap shrink-0 px-gutter-md py-gutter-sm rounded-md bg-surface-container border border-outline-subtle hover:border-primary/40 text-on-surface inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                      >
                        <span className="material-symbols-outlined text-[15px] text-primary" aria-hidden="true">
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
                  <div className="settings-card-row p-gutter-lg flex flex-col gap-gutter-md">
                    <div className="flex flex-col gap-gutter-xs">
                      <span id="new-tab-dest-label" className="font-title text-title-md text-on-surface">
                        New tab destination
                      </span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Choose what appears when opening a new tab.
                      </span>
                    </div>
                    <div
                      role="radiogroup"
                      aria-labelledby="new-tab-dest-label"
                      className="settings-radio-grid grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                    >
                      {(
                        [
                          {
                            value: "browser-home",
                            label: "Home",
                            description: "Search, pinned shortcuts, and recent sites",
                          },
                          {
                            value: "command-bar",
                            label: "Command Bar",
                            description: "Centered search & quick switcher",
                          },
                          {
                            value: "workspace-hub",
                            label: "Workspace Hub",
                            description: "Active space overview and quick links",
                          },
                          {
                            value: "blank",
                            label: "Blank",
                            description: "Clean empty page on new tab",
                          },
                        ] as const
                      ).map((opt) => {
                        const selected = newTabDest === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => {
                              setNewTabDest(opt.value);
                              persistString("axiom-new-tab-dest", opt.value);
                              window.dispatchEvent(new Event("axiom-new-tab-dest-changed"));
                            }}
                            className={`text-left rounded-xl border px-3.5 py-3 flex items-start gap-gutter-md transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                              selected
                                ? "bg-surface-container border-primary text-on-surface shadow-sm"
                                : "bg-surface/60 border-outline-subtle text-on-surface-variant hover:text-on-surface hover:bg-surface-container hover:border-primary/40"
                            }`}
                          >
                            <span
                              className={`radio-dot mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                selected ? "border-primary" : "border-on-surface-variant"
                              }`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full bg-primary transition-opacity duration-hover-shift ${
                                  selected ? "opacity-100" : "opacity-0"
                                }`}
                              />
                            </span>
                            <span className="flex flex-col gap-0.5 min-w-0">
                              <span className="font-title text-title-sm text-on-surface">
                                {opt.label}
                              </span>
                              <span className="font-body text-body-sm text-on-surface-variant">
                                {opt.description}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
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
                  <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                    <div className="flex flex-col gap-gutter-xs">
                      <label htmlFor="auto-archive-select" className="font-title text-title-md text-on-surface">
                        Auto-archive inactive tabs
                      </label>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Move tabs inactive for the selected duration into the archive to keep workspaces tidy.
                      </span>
                    </div>
                    <select
                      id="auto-archive-select"
                      value={autoArchiveHours}
                      onChange={(e) => {
                        const parsed = Number(e.target.value);
                        if (parsed === 0 || parsed === 6 || parsed === 12 || parsed === 24) {
                          onAutoArchiveHoursChange?.(parsed);
                        }
                      }}
                      className="w-40 px-gutter-md py-gutter-sm rounded-md bg-surface border border-outline-subtle hover:border-primary/40 font-body text-body-sm text-on-surface focus:border-outline-focus focus:ring-1 focus:ring-outline-focus/40 focus:outline-none transition-colors duration-focus-glow"
                    >
                      <option value={0}>Off</option>
                      <option value={6}>6 hours</option>
                      <option value={12}>12 hours</option>
                      <option value={24}>24 hours</option>
                    </select>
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

              <section aria-labelledby="welcome-setup-heading" className="flex flex-col gap-gutter-md">
                <h3 id="welcome-setup-heading" className="font-label text-label-md text-neutral-90">
                  Onboarding
                </h3>
                <div className="flex flex-col divide-y divide-outline-subtle/70 rounded-lg bg-surface-container-low/70 border border-outline-subtle overflow-hidden">
                  <div className="settings-card-row p-gutter-lg flex flex-wrap items-center justify-between gap-gutter-lg">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface">
                        Welcome Setup
                      </span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Reopen the 3-step walkthrough to configure theme, typography, and your New Tab style.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onLaunchOnboarding?.()}
                      className="whitespace-nowrap shrink-0 px-gutter-md py-gutter-sm rounded-md bg-surface-container border border-outline-subtle hover:border-primary/40 text-on-surface inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                    >
                      <span className="material-symbols-outlined text-[15px] text-primary" aria-hidden="true">
                        rocket_launch
                      </span>
                      <span className="font-label text-label-sm">Launch Setup</span>
                    </button>
                  </div>
                </div>
              </section>
            </>
          )}

          {activeTab === "appearance" && (
            <>
              <header className="flex flex-col gap-gutter-xs pb-gutter-lg border-b border-outline-subtle">
                <h2 className="font-editorial font-normal tracking-[-0.025em] text-display-lg-mobile text-on-surface">Appearance</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  Switch between light and dark mode, and choose a custom background image for the browser.
                </p>
              </header>

              <section aria-labelledby="theme-heading" className="flex flex-col gap-gutter-md">
                <h3 id="theme-heading" className="font-label text-label-md text-neutral-90">
                  Theme
                </h3>
                <div className="flex flex-col divide-y divide-outline-subtle/70 rounded-lg bg-surface-container-low/70 border border-outline-subtle overflow-hidden">
                  <div className="settings-card-row p-gutter-lg flex flex-wrap items-center justify-between gap-gutter-lg">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface inline-flex items-center gap-gutter-sm">
                        <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                          {themeMode === "system" ? "contrast" : isDark ? "dark_mode" : "light_mode"}
                        </span>
                        Color Theme
                      </span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        {onSetThemeMode
                          ? "Follow your system preference or pick Light or Dark mode."
                          : "Switch between Light Mode and Dark Mode."}
                      </span>
                    </div>
                    {onSetThemeMode ? (
                      <div
                        role="radiogroup"
                        aria-label="Theme mode"
                        className="inline-flex items-center p-1 rounded-lg bg-surface-container border border-outline-subtle gap-0.5"
                      >
                        {([
                          { id: "system", label: "System", icon: "desktop_windows" },
                          { id: "light", label: "Light", icon: "light_mode" },
                          { id: "dark", label: "Dark", icon: "dark_mode" },
                        ] as const).map((opt) => {
                          const currentMode: ThemeMode = themeMode ?? (isDark ? "dark" : "light");
                          const active = currentMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => onSetThemeMode(opt.id)}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-label text-label-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                                active
                                  ? "bg-primary text-on-primary shadow-sm"
                                  : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high/60"
                              }`}
                            >
                              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                {opt.icon}
                              </span>
                              <span>{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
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
                    )}
                  </div>
                  <div className="settings-card-row p-gutter-lg flex flex-wrap items-center justify-between gap-gutter-lg">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface inline-flex items-center gap-gutter-sm">
                        <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                          palette
                        </span>
                        Accent Color
                      </span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Choose the accent color applied across tabs, controls, and highlights.
                      </span>
                    </div>
                    <div role="radiogroup" aria-label="Accent color" className="flex items-center gap-gutter-sm flex-wrap">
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
                  {onToggleFrameMode && (
                    <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                      <div className="flex flex-col gap-gutter-xs">
                        <span className="font-title text-title-md text-on-surface inline-flex items-center gap-gutter-sm">
                          <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                            rounded_corner
                          </span>
                          Floating viewport frame
                        </span>
                        <span className="font-body text-body-sm text-on-surface-variant">
                          Frame web pages inside a rounded floating card with subtle window spacing.
                        </span>
                      </div>
                      <Toggle
                        checked={frameMode}
                        onToggle={onToggleFrameMode}
                        label="Floating viewport frame"
                      />
                    </div>
                  )}
                  {verticalTabs && onToggleSidebarOnlyChrome && (
                    <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                      <div className="flex flex-col gap-gutter-xs">
                        <span className="font-title text-title-md text-on-surface inline-flex items-center gap-gutter-sm">
                          <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                            dock_to_left
                          </span>
                          Sidebar-only toolbar
                        </span>
                        <span className="font-body text-body-sm text-on-surface-variant">
                          Hide the top toolbar and keep navigation, URL bar, and controls inside the sidebar.
                        </span>
                      </div>
                      <Toggle
                        checked={sidebarOnlyChrome}
                        onToggle={onToggleSidebarOnlyChrome}
                        label="Sidebar-only toolbar"
                      />
                    </div>
                  )}
                  {onToggleWorkspaceFrameTint && (
                    <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-xl">
                      <div className="flex flex-col gap-gutter-xs">
                        <span className="font-title text-title-md text-on-surface inline-flex items-center gap-gutter-sm">
                          <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                            gradient
                          </span>
                          Workspace frame tint
                        </span>
                        <span className="font-body text-body-sm text-on-surface-variant">
                          Subtly tint the sidebar and frame with your active workspace color.
                        </span>
                      </div>
                      <Toggle
                        checked={workspaceFrameTint}
                        onToggle={onToggleWorkspaceFrameTint}
                        label="Workspace frame tint"
                      />
                    </div>
                  )}
                </div>
              </section>

              <section aria-labelledby="typography-heading" className="flex flex-col gap-gutter-md">
                <h3 id="typography-heading" className="font-label text-label-md text-neutral-90">
                  Typography &amp; Density
                </h3>
                <div className="flex flex-col divide-y divide-outline-subtle/70 rounded-lg bg-surface-container-low/70 border border-outline-subtle overflow-hidden">
                  <div className="settings-card-row p-gutter-lg flex flex-col gap-gutter-md">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface inline-flex items-center gap-gutter-sm">
                        <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                          text_fields
                        </span>
                        Interface Font
                      </span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        Compare real bundled typefaces live across tabs, menus, and pages.
                      </span>
                    </div>
                    <div role="radiogroup" aria-label="Interface font" className="settings-radio-grid grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {(Object.keys(UI_FONTS) as UiFontId[]).map((id) => {
                        const preset = UI_FONTS[id];
                        const active = uiFontId === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => onUiFontChange?.(id)}
                            style={{ fontFamily: preset.stack }}
                            className={`text-left rounded-xl border px-3.5 py-3 flex flex-col gap-1 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                              active
                                ? "bg-surface-container border-primary text-on-surface shadow-sm"
                                : "bg-surface/60 border-outline-subtle text-on-surface-variant hover:text-on-surface hover:bg-surface-container hover:border-primary/40"
                            }`}
                          >
                            <span className="text-[14px] font-semibold text-on-surface">
                              {preset.label}
                            </span>
                            <span className="text-[12.5px] text-on-surface/85 truncate w-full">
                              {preset.sample}
                            </span>
                            <span className="text-[11px] font-body text-on-surface-variant line-clamp-1">
                              {preset.description}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {onUiDensityChange && (
                    <div className="settings-card-row p-gutter-lg flex flex-wrap items-center justify-between gap-gutter-lg">
                      <div className="flex flex-col gap-gutter-xs">
                        <span className="font-title text-title-md text-on-surface inline-flex items-center gap-gutter-sm">
                          <span className="material-symbols-outlined text-[18px] text-primary" aria-hidden="true">
                            density_small
                          </span>
                          Interface Density
                        </span>
                        <span className="font-body text-body-sm text-on-surface-variant">
                          Adjust spacing and height of tabs and navigation bars.
                        </span>
                      </div>
                      <div
                        role="radiogroup"
                        aria-label="Interface density"
                        className="inline-flex items-center p-1 rounded-lg bg-surface-container border border-outline-subtle gap-0.5"
                      >
                        {(["comfortable", "compact"] as const).map((mode) => {
                          const active = uiDensity === mode;
                          return (
                            <button
                              key={mode}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => onUiDensityChange(mode)}
                              className={`px-3 py-1.5 rounded-md font-label text-label-sm capitalize transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                                active
                                  ? "bg-primary text-on-primary shadow-sm"
                                  : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high/60"
                              }`}
                            >
                              {mode}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </section>

              <section aria-labelledby="background-heading" className="flex flex-col gap-gutter-md">
                <h3 id="background-heading" className="font-label text-label-md text-neutral-90">
                  Background Image
                </h3>
                <div className="flex flex-col divide-y divide-outline-subtle/70 rounded-lg bg-surface-container-low/70 border border-outline-subtle overflow-hidden">
                  <div className="settings-card-row p-gutter-lg flex flex-col gap-gutter-md">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-title text-title-md text-on-surface">Preview</span>
                      <span className="font-body text-body-sm text-on-surface-variant">
                        A live preview of your current browser background.
                      </span>
                    </div>
                    <div
                      className="h-32 rounded-md border border-outline-subtle bg-surface flex items-center justify-center overflow-hidden"
                      style={
                        bgImage
                          ? {
                              backgroundImage: `url(${bgImage})`,
                              backgroundSize: "cover",
                              backgroundPosition: "center",
                            }
                          : { backgroundImage: "none" }
                      }
                    >
                      {!bgImage && (
                        <span className="font-label text-label-sm text-on-surface-variant/75">
                          No wallpaper selected
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-gutter-sm">
                      <button
                        type="button"
                        onClick={() => bgFileInputRef.current?.click()}
                        className="px-gutter-md py-gutter-sm rounded-md bg-surface-container border border-outline-subtle hover:border-primary/40 text-on-surface inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                      >
                        <span className="material-symbols-outlined text-[15px] text-primary" aria-hidden="true">
                          image
                        </span>
                        <span className="font-label text-label-sm">Choose Image</span>
                      </button>
                      <input
                        ref={bgFileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          onBgChange(e);
                          e.target.value = "";
                        }}
                        className="hidden"
                      />
                      {bgImage && (
                        <button
                          type="button"
                          onClick={onResetBackground}
                          className="whitespace-nowrap shrink-0 px-gutter-md py-gutter-sm rounded-md bg-surface-container border border-outline-subtle hover:border-primary/40 text-on-surface inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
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
                <h2 className="font-editorial font-normal tracking-[-0.025em] text-display-lg-mobile text-on-surface">Search Engine</h2>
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
                      className="w-60 px-gutter-md py-gutter-sm rounded-md bg-surface border border-outline-subtle hover:border-primary/40 font-body text-body-sm text-on-surface focus:border-outline-focus focus:ring-1 focus:ring-outline-focus/40 focus:outline-none transition-colors duration-focus-glow"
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
                <h2 className="font-editorial font-normal tracking-[-0.025em] text-display-lg-mobile text-on-surface">Privacy &amp; Security</h2>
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
                        <ShieldPrivacyIcon size={17} className="text-primary shrink-0" />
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
                        <ClearSweepIcon size={17} className="text-primary shrink-0" />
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
                      className="px-gutter-md py-gutter-sm rounded-md bg-primary text-on-primary border border-primary hover:bg-primary/90 inline-flex items-center gap-gutter-xs transition-colors duration-hover-shift focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                    >
                      <ClearSweepIcon size={15} className="shrink-0" />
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
                <h2 className="font-editorial font-normal tracking-[-0.025em] text-display-lg-mobile text-on-surface">Downloads</h2>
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
                      <span className="material-symbols-outlined text-[15px] text-primary" aria-hidden="true">open_in_new</span>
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
                      <ClearSweepIcon size={15} className="text-primary shrink-0" />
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
                <h2 className="font-editorial font-normal tracking-[-0.025em] text-display-lg-mobile text-on-surface">Shortcuts</h2>
                <p className="font-body text-body-md text-on-surface-variant">
                  Keyboard shortcuts in the browser. Turn them off if they conflict with sites you use.
                </p>
              </header>

              <section aria-labelledby="sc-enable-heading" className="flex flex-col gap-gutter-md">
                <h3 id="sc-enable-heading" className="font-label text-label-md text-neutral-90">Keyboard Shortcuts</h3>
                <div className="flex flex-col divide-y divide-outline-subtle/70 rounded-lg bg-surface-container-low/70 border border-outline-subtle overflow-hidden">
                  <div className="settings-card-row p-gutter-lg flex items-center justify-between gap-gutter-md">
                    <div className="flex flex-col gap-gutter-xs min-w-0 flex-1">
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
                      <li key={s.action} className="settings-card-row px-gutter-lg py-gutter-sm flex items-center justify-between gap-gutter-md">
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
      <ConfirmDialog
        isOpen={confirmClearOpen}
        title="Clear browsing data?"
        description="This will clear your local history, completed downloads, cache, cookies, and service workers. Bookmarks and settings will be kept."
        confirmLabel="Clear Now"
        cancelLabel="Cancel"
        destructive
        onConfirm={confirmClearBrowsingData}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
}

export default SettingsPage;
