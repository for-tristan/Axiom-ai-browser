import { useEffect, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { SEARCH_ENGINES, type SearchEngineId } from "../../hooks/useSearchEngine";
import type { ThemeMode } from "../../hooks/useTheme";
import type { Shortcut } from "../../types/browser";
import {
  GENERAL_STORAGE_KEYS,
  type DisplayLanguage,
  type NewTabDestination,
  type StartupOption,
} from "./generalSettings";
import "./SettingsPage.css";

interface SettingsPageProps {
  themeMode: ThemeMode;
  onThemeModeChange: (mode: ThemeMode) => void;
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
  onOpenDownloads: () => void;
  onOpenHome?: (targetUrl?: string) => void;
  searchEngineId: SearchEngineId;
  onSearchEngineChange: (id: SearchEngineId) => void;
  aiOpen: boolean;
  onToggleAiOpen: (nextOpen: boolean) => void;
  shortcuts: Shortcut[];
  onNavigateShortcut: (url: string) => void;
  onAddShortcut: (name: string, url: string) => void;
  onRemoveShortcut: (id: string) => void;
  displayLanguage?: DisplayLanguage;
  onDisplayLanguageChange?: (lang: DisplayLanguage) => void;
  newTabDest?: NewTabDestination;
  onNewTabDestChange?: (dest: NewTabDestination) => void;
  homepageUrl?: string;
  onHomepageUrlChange?: (url: string) => void;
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

function readBoolSetting(key: string, defaultValue: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return defaultValue;
    return raw === "1" || raw === "true";
  } catch {
    return defaultValue;
  }
}

function readStringSetting<T extends string>(key: string, defaultValue: T): T {
  try {
    const raw = localStorage.getItem(key);
    return (raw as T) || defaultValue;
  } catch {
    return defaultValue;
  }
}

function writeStorageSetting(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore storage write error */
  }
}

function normalizeShortcutUrl(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  const withProtocol = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const parsed = new URL(withProtocol);
    if (!parsed.hostname.includes(".") && parsed.hostname !== "localhost") return null;
    return parsed.href;
  } catch {
    return null;
  }
}

function SettingsShortcutIcon({ shortcut }: { shortcut: Shortcut }) {
  const [failed, setFailed] = useState(false);

  if (shortcut.icon) {
    return <i className={shortcut.icon}></i>;
  }

  const letter = (shortcut.name.trim()[0] ?? "?").toUpperCase();
  if (shortcut.builtin || failed) {
    return <span className="notion-letter">{letter}</span>;
  }

  let host = "";
  try {
    host = new URL(shortcut.url).hostname;
  } catch {
    /* ignore invalid shortcut url */
  }

  return (
    <img
      className="shortcut-favicon"
      src={`https://www.google.com/s2/favicons?domain=${host}&sz=64`}
      alt=""
      onError={() => setFailed(true)}
    />
  );
}

export function SettingsPage({
  themeMode,
  onThemeModeChange,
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
  onOpenDownloads,
  onOpenHome,
  searchEngineId,
  onSearchEngineChange,
  shortcuts,
  onNavigateShortcut,
  onAddShortcut,
  onRemoveShortcut,
  displayLanguage: controlledLang,
  onDisplayLanguageChange,
  newTabDest: controlledNewTabDest,
  onNewTabDestChange,
  homepageUrl: controlledHomepageUrl,
  onHomepageUrlChange,
}: SettingsPageProps) {
  const [activeTab, setActiveTab] = useState<SettingsSectionTab>("general");
  const [clearedNotice, setClearedNotice] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);

  const [addingShortcut, setAddingShortcut] = useState(false);
  const [shortcutName, setShortcutName] = useState("");
  const [shortcutUrl, setShortcutUrl] = useState("");
  const [shortcutError, setShortcutError] = useState("");

  const [startupMode, setStartupMode] = useState<StartupOption>(() =>
    readStringSetting<StartupOption>(GENERAL_STORAGE_KEYS.startupMode, "continue")
  );
  const [specificPages, setSpecificPages] = useState<string>(() =>
    readStringSetting<string>(GENERAL_STORAGE_KEYS.specificPages, "https://github.com")
  );
  const [localHomepageUrl, setLocalHomepageUrl] = useState<string>(() =>
    readStringSetting<string>(GENERAL_STORAGE_KEYS.homepageUrl, "axiom://home")
  );
  const [localNewTabDest, setLocalNewTabDest] = useState<NewTabDestination>(() =>
    readStringSetting<NewTabDestination>(GENERAL_STORAGE_KEYS.newTabDest, "browser-home")
  );
  const [confirmBeforeQuitting, setConfirmBeforeQuitting] = useState<boolean>(() =>
    readBoolSetting(GENERAL_STORAGE_KEYS.confirmQuit, true)
  );
  const [preloadShortcuts, setPreloadShortcuts] = useState<boolean>(() =>
    readBoolSetting(GENERAL_STORAGE_KEYS.preloadShortcuts, true)
  );
  const [openExternalInBackground, setOpenExternalInBackground] = useState<boolean>(() =>
    readBoolSetting(GENERAL_STORAGE_KEYS.openExternalBg, false)
  );
  const [localDisplayLanguage, setLocalDisplayLanguage] = useState<DisplayLanguage>(() =>
    readStringSetting<DisplayLanguage>(GENERAL_STORAGE_KEYS.displayLanguage, "en-US")
  );
  const [spellCheck, setSpellCheck] = useState<boolean>(() =>
    readBoolSetting(GENERAL_STORAGE_KEYS.spellCheck, true)
  );

  const [autoClearHistory, setAutoClearHistory] = useState(() =>
    readBoolSetting(GENERAL_STORAGE_KEYS.autoClearHistory, false)
  );
  const [blockNonHttp, setBlockNonHttp] = useState(() =>
    readBoolSetting(GENERAL_STORAGE_KEYS.blockNonHttp, true)
  );

  const displayLanguage = controlledLang ?? localDisplayLanguage;
  const newTabDest = controlledNewTabDest ?? localNewTabDest;
  const homepageUrl = controlledHomepageUrl ?? localHomepageUrl;
  const isAr = displayLanguage === "ar";

  useEffect(() => {
    writeStorageSetting(GENERAL_STORAGE_KEYS.startupMode, startupMode);
  }, [startupMode]);

  useEffect(() => {
    writeStorageSetting(GENERAL_STORAGE_KEYS.specificPages, specificPages);
  }, [specificPages]);

  useEffect(() => {
    writeStorageSetting(GENERAL_STORAGE_KEYS.homepageUrl, homepageUrl);
  }, [homepageUrl]);

  useEffect(() => {
    writeStorageSetting(GENERAL_STORAGE_KEYS.newTabDest, newTabDest);
  }, [newTabDest]);

  useEffect(() => {
    writeStorageSetting(GENERAL_STORAGE_KEYS.confirmQuit, confirmBeforeQuitting ? "1" : "0");
  }, [confirmBeforeQuitting]);

  useEffect(() => {
    writeStorageSetting(GENERAL_STORAGE_KEYS.preloadShortcuts, preloadShortcuts ? "1" : "0");
  }, [preloadShortcuts]);

  useEffect(() => {
    writeStorageSetting(GENERAL_STORAGE_KEYS.openExternalBg, openExternalInBackground ? "1" : "0");
  }, [openExternalInBackground]);

  useEffect(() => {
    writeStorageSetting(GENERAL_STORAGE_KEYS.displayLanguage, displayLanguage);
  }, [displayLanguage]);

  useEffect(() => {
    writeStorageSetting(GENERAL_STORAGE_KEYS.spellCheck, spellCheck ? "1" : "0");
  }, [spellCheck]);

  useEffect(() => {
    writeStorageSetting(GENERAL_STORAGE_KEYS.autoClearHistory, autoClearHistory ? "1" : "0");
  }, [autoClearHistory]);

  useEffect(() => {
    writeStorageSetting(GENERAL_STORAGE_KEYS.blockNonHttp, blockNonHttp ? "1" : "0");
  }, [blockNonHttp]);

  const handleLanguageSelect = (nextLang: DisplayLanguage) => {
    setLocalDisplayLanguage(nextLang);
    onDisplayLanguageChange?.(nextLang);
  };

  const handleNewTabDestSelect = (nextDest: NewTabDestination) => {
    setLocalNewTabDest(nextDest);
    onNewTabDestChange?.(nextDest);
  };

  const handleHomepageChange = (nextUrl: string) => {
    setLocalHomepageUrl(nextUrl);
    onHomepageUrlChange?.(nextUrl);
  };

  const handleClearHistory = () => {
    onClearHistory();
    setConfirmingClear(false);
    setClearedNotice(true);
    setTimeout(() => setClearedNotice(false), 3000);
  };

  const handleSubmitShortcut = (e: FormEvent) => {
    e.preventDefault();
    const normalized = normalizeShortcutUrl(shortcutUrl);
    if (!normalized) {
      setShortcutError(
        isAr
          ? "أدخل رابط موقع صحيح مثل example.com"
          : "Enter a valid website address, like example.com"
      );
      return;
    }
    let fallbackHost = normalized;
    try {
      fallbackHost = new URL(normalized).hostname.replace(/^www\./, "");
    } catch {
      /* ignore url parse error */
    }
    const cleanName = shortcutName.trim() || fallbackHost;
    onAddShortcut(cleanName, normalized);
    setShortcutName("");
    setShortcutUrl("");
    setShortcutError("");
    setAddingShortcut(false);
  };

  const handleNavClick = (id: SettingsSectionTab) => {
    if (id === "downloads") {
      onOpenDownloads();
      return;
    }
    if (id === "bookmarks") {
      onOpenBookmarks();
      return;
    }
    if (id === "history") {
      onOpenHistory();
      return;
    }
    setActiveTab(id);
  };

  const navItems: Array<{
    id: SettingsSectionTab;
    label: string;
    icon: string;
    iconClass?: string;
  }> = [
    {
      id: "general",
      label: isAr ? "العامة" : "General",
      icon: "fa-sliders",
      iconClass: "nav-icon-purple",
    },
    { id: "appearance", label: isAr ? "المظهر" : "Appearance", icon: "fa-desktop" },
    { id: "search", label: isAr ? "محرك البحث" : "Search Engine", icon: "fa-magnifying-glass" },
    {
      id: "privacy",
      label: isAr ? "الخصوصية والأمان" : "Privacy & Security",
      icon: "fa-shield-halved",
    },
    { id: "downloads", label: isAr ? "التحميلات" : "Downloads", icon: "fa-download" },
    {
      id: "shortcuts",
      label: isAr ? "الاختصارات" : "Shortcuts",
      icon: "fa-table-cells-large",
    },
    {
      id: "bookmarks",
      label: isAr ? "العلامات المرجعية" : "Bookmarks",
      icon: "fa-bookmark",
    },
    { id: "history", label: isAr ? "السجل" : "History", icon: "fa-clock-rotate-left" },
  ];

  const sectionHeader: Record<
    SettingsSectionTab,
    { route: string; title: string; subtitle: string }
  > = {
    general: {
      route: "axiom://settings/general",
      title: isAr ? "العامة" : "General",
      subtitle: isAr
        ? "إعداد سلوك بدء التشغيل، الصفحة الرئيسية، وجهة التبويب الجديد، واللغة."
        : "Configure startup behavior, homepage defaults, new tab preferences, and language.",
    },
    appearance: {
      route: "axiom://settings/appearance",
      title: isAr ? "المظهر" : "Appearance",
      subtitle: isAr
        ? "تخصيص وضع السمة، معاينة النافذة، وخلفية المتصفح."
        : "Customize theme mode, window preview, and background wallpaper.",
    },
    search: {
      route: "axiom://settings/search",
      title: isAr ? "محرك البحث" : "Search Engine",
      subtitle: isAr
        ? "اختر محرك البحث الافتراضي المستخدم في شريط العنوان وتبويب البحث."
        : "Choose the default search engine used in the address bar and new tab search.",
    },
    privacy: {
      route: "axiom://settings/privacy",
      title: isAr ? "الخصوصية والأمان" : "Privacy & Security",
      subtitle: isAr
        ? "إدارة سجل التصفح، حماية التنقل، وبيانات الخصوصية."
        : "Manage browsing history, navigation guards, and stored privacy data.",
    },
    downloads: {
      route: "axiom://settings/downloads",
      title: isAr ? "التحميلات" : "Downloads",
      subtitle: isAr ? "إدارة الملفات المحمّلة." : "Manage downloaded files and transfer preferences.",
    },
    shortcuts: {
      route: "axiom://settings/shortcuts",
      title: isAr ? "الاختصارات" : "Shortcuts",
      subtitle: isAr
        ? "إدارة اختصارات الوصول السريع في التبويب الجديد."
        : "Manage quick-access shortcuts shown on your New Tab grid.",
    },
    bookmarks: {
      route: "axiom://settings/bookmarks",
      title: isAr ? "العلامات المرجعية" : "Bookmarks",
      subtitle: isAr ? "الوصول إلى العلامات المرجعية المحفوظة." : "Access and manage saved bookmarks.",
    },
    history: {
      route: "axiom://settings/history",
      title: isAr ? "السجل" : "History",
      subtitle: isAr ? "مراجعة وإدارة سجل التصفح." : "Review and manage your browsing history.",
    },
  };

  return (
    <div className="settings-full-page">
      <div className="settings-page-shell">
        <aside className="settings-sidebar">
          <div className="settings-brand">
            <span>{isAr ? "الإعدادات" : "Settings"}</span>
          </div>

          <nav className="settings-nav" aria-label="Settings sections">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`settings-nav-btn ${activeTab === item.id ? "active" : ""}`}
                onClick={() => handleNavClick(item.id)}
              >
                <i className={`fa-solid ${item.icon} ${item.iconClass ?? ""}`}></i>
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </aside>

        <main className="settings-content">
          <header className="settings-content-header">
            <div>
              <span className="internal-page-route">{sectionHeader[activeTab].route}</span>
              <h2>{sectionHeader[activeTab].title}</h2>
              <p className="settings-header-subtitle">{sectionHeader[activeTab].subtitle}</p>
            </div>
          </header>

          <div className="settings-scroll-area">
            {activeTab === "general" && (
              <section className="settings-section general-layout">
                <div className="general-block">
                  <h3 className="general-block-title">
                    {isAr ? "سلوك بدء التشغيل" : "Startup Behavior"}
                  </h3>
                  <div className="general-card-panel">
                    <div className="general-panel-head">
                      <strong>{isAr ? "عند البدء" : "On startup"}</strong>
                      <p>
                        {isAr
                          ? "اختر ما يفتحه المتصفح عند بدء جلسة جديدة."
                          : "Choose what Browser opens when launching a new browser session."}
                      </p>
                    </div>

                    <div className="startup-radio-list" role="radiogroup" aria-label="On startup">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={startupMode === "new-tab"}
                        className={`startup-radio-row ${startupMode === "new-tab" ? "selected" : ""}`}
                        onClick={() => setStartupMode("new-tab")}
                      >
                        <span className="radio-indicator">
                          {startupMode === "new-tab" && <span className="radio-dot" />}
                        </span>
                        <span className="startup-radio-label">
                          {isAr ? "فتح صفحة تبويب جديد" : "Open New Tab page"}
                        </span>
                      </button>

                      <button
                        type="button"
                        role="radio"
                        aria-checked={startupMode === "continue"}
                        className={`startup-radio-row ${startupMode === "continue" ? "selected" : ""}`}
                        onClick={() => setStartupMode("continue")}
                      >
                        <span className="radio-indicator">
                          {startupMode === "continue" && <span className="radio-dot" />}
                        </span>
                        <span className="startup-radio-label">
                          {isAr ? "المتابعة من حيث توقفت" : "Continue where you left off"}
                        </span>
                      </button>

                      <button
                        type="button"
                        role="radio"
                        aria-checked={startupMode === "specific-pages"}
                        className={`startup-radio-row ${startupMode === "specific-pages" ? "selected" : ""}`}
                        onClick={() => setStartupMode("specific-pages")}
                      >
                        <span className="radio-indicator">
                          {startupMode === "specific-pages" && <span className="radio-dot" />}
                        </span>
                        <span className="startup-radio-label">
                          {isAr ? "فتح مجموعة محددة من الصفحات" : "Open a specific set of pages"}
                        </span>
                      </button>
                    </div>

                    {startupMode === "specific-pages" && (
                      <div className="startup-pages-input-wrap">
                        <input
                          type="text"
                          className="general-text-input full"
                          value={specificPages}
                          onChange={(e) => setSpecificPages(e.target.value)}
                          placeholder="https://example.com, https://github.com"
                        />
                      </div>
                    )}
                  </div>
                </div>

                <div className="general-block">
                  <h3 className="general-block-title">{isAr ? "الصفحة الرئيسية" : "Homepage"}</h3>
                  <div className="general-card-panel">
                    <div className="general-panel-head">
                      <strong>
                        {isAr ? "رابط الصفحة الرئيسية الافتراضي" : "Default homepage URL"}
                      </strong>
                      <p>
                        {isAr
                          ? "الوجهة التي يفتحها زر الرئيسية والنوافذ الجديدة."
                          : "Destination opened by the Home shortcut and new windows."}
                      </p>
                    </div>
                    <div className="homepage-controls-row">
                      <input
                        type="text"
                        className="general-text-input"
                        value={homepageUrl}
                        onChange={(e) => handleHomepageChange(e.target.value)}
                        aria-label="Default homepage URL"
                      />
                      <button
                        type="button"
                        className="general-action-btn"
                        onClick={() => {
                          if (onOpenHome) {
                            onOpenHome(homepageUrl);
                          } else {
                            setActiveTab("appearance");
                          }
                        }}
                      >
                        <i className="fa-solid fa-arrow-up-right-from-square"></i>
                        <span>{isAr ? "فتح الصفحة الرئيسية" : "Open homepage"}</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="general-block">
                  <h3 className="general-block-title">
                    {isAr ? "سلوك التبويب الجديد" : "New Tab Behavior"}
                  </h3>
                  <div className="general-card-panel general-row-between">
                    <div className="general-panel-head no-margin">
                      <strong>{isAr ? "وجهة التبويب الجديد" : "New tab destination"}</strong>
                      <p>
                        {isAr
                          ? "اختر ما يظهر عند الضغط على Ctrl+T أو فتح تبويب جديد."
                          : "Choose what appears when pressing Ctrl+T or clicking New Tab."}
                      </p>
                    </div>
                    <select
                      className="general-select"
                      value={newTabDest}
                      onChange={(e) => handleNewTabDestSelect(e.target.value as NewTabDestination)}
                      aria-label="New tab destination"
                    >
                      <option value="browser-home">
                        {isAr ? "صفحة المتصفح الرئيسية" : "Open Browser Home"}
                      </option>
                      <option value="blank-page">
                        {isAr ? "تبويب فارغ" : "Open Blank Tab"}
                      </option>
                      <option value="search-engine">
                        {isAr ? "فتح محرك البحث" : "Open Search Engine"}
                      </option>
                    </select>
                  </div>
                </div>

                <div className="general-block">
                  <h3 className="general-block-title">
                    {isAr ? "سلوك المتصفح" : "Browser Behavior"}
                  </h3>
                  <div className="general-card-panel general-stacked-rows">
                    <div className="general-stacked-row">
                      <div className="general-panel-head no-margin">
                        <strong>{isAr ? "تأكيد قبل الإغلاق" : "Confirm before quitting"}</strong>
                        <p>
                          {isAr
                            ? "تنبيه عند إغلاق المتصفح بوجود أكثر من تبويب مفتوح."
                            : "Warn when closing the browser with multiple active tabs."}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={confirmBeforeQuitting}
                        className={`ui-switch ${confirmBeforeQuitting ? "checked" : ""}`}
                        onClick={() => setConfirmBeforeQuitting((prev) => !prev)}
                      >
                        <span className="ui-switch-thumb" />
                      </button>
                    </div>

                    <div className="general-stacked-row">
                      <div className="general-panel-head no-margin">
                        <strong>
                          {isAr ? "تحميل الاختصارات مسبقاً" : "Preload frequent shortcuts"}
                        </strong>
                        <p>
                          {isAr
                            ? "تجهيز اتصالات الاختصارات في الخلفية لسرعة الفتح."
                            : "Warm Quick Access connections in the background for instant loading."}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={preloadShortcuts}
                        className={`ui-switch ${preloadShortcuts ? "checked" : ""}`}
                        onClick={() => setPreloadShortcuts((prev) => !prev)}
                      >
                        <span className="ui-switch-thumb" />
                      </button>
                    </div>

                    <div className="general-stacked-row">
                      <div className="general-panel-head no-margin">
                        <strong>
                          {isAr
                            ? "فتح الروابط الخارجية في الخلفية"
                            : "Open external links in background"}
                        </strong>
                        <p>
                          {isAr
                            ? "إبقاء التركيز على التبويب الحالي عند فتح روابط خارجية."
                            : "Keep focus on your current tab when opening links from other apps."}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={openExternalInBackground}
                        className={`ui-switch ${openExternalInBackground ? "checked" : ""}`}
                        onClick={() => setOpenExternalInBackground((prev) => !prev)}
                      >
                        <span className="ui-switch-thumb" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="general-block">
                  <h3 className="general-block-title">
                    {isAr ? "تفضيلات اللغة" : "Language Preferences"}
                  </h3>
                  <div className="general-card-panel general-stacked-rows">
                    <div className="general-stacked-row">
                      <div className="general-panel-head no-margin">
                        <strong>{isAr ? "لغة العرض" : "Display language"}</strong>
                        <p>
                          {isAr
                            ? "اللغة المستخدمة لقوائم المتصفح والإعدادات والاتجاه."
                            : "Language used for Browser menus, settings, and AI responses."}
                        </p>
                      </div>
                      <select
                        className="general-select"
                        value={displayLanguage}
                        onChange={(e) => handleLanguageSelect(e.target.value as DisplayLanguage)}
                        aria-label="Display language"
                      >
                        <option value="en-US">English (United States)</option>
                        <option value="en-GB">English (United Kingdom)</option>
                        <option value="ar">العربية</option>
                      </select>
                    </div>

                    <div className="general-stacked-row">
                      <div className="general-panel-head no-margin">
                        <strong>{isAr ? "التدقيق الإملائي" : "Spell check"}</strong>
                        <p>
                          {isAr
                            ? "تمييز الأخطاء الإملائية في حقول الإدخال."
                            : "Highlight spelling errors in web forms and text fields."}
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={spellCheck}
                        className={`ui-switch ${spellCheck ? "checked" : ""}`}
                        onClick={() => setSpellCheck((prev) => !prev)}
                      >
                        <span className="ui-switch-thumb" />
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {activeTab === "shortcuts" && (
              <section className="settings-section general-layout">
                <div className="general-block">
                  <h3 className="general-block-title">
                    {isAr ? `الاختصارات (${shortcuts.length})` : `Shortcuts (${shortcuts.length})`}
                  </h3>
                  <div className="general-card-panel">
                    <div className="general-panel-head">
                      <strong>
                        {isAr ? "شبكة اختصارات التبويب الجديد" : "New Tab Shortcuts Grid"}
                      </strong>
                      <p>
                        {isAr
                          ? "اضغط على أي اختصار لفتحه، أو احذفه، أو أضف اختصاراً جديداً."
                          : "Click any shortcut to open it, hover to remove, or add a new shortcut."}
                      </p>
                    </div>

                    <div className="settings-shortcuts-grid">
                      {shortcuts.map((sc) => (
                        <div className="shortcut-wrap" key={sc.id}>
                          <a
                            href={sc.url}
                            className="shortcut-item"
                            onClick={(event) => {
                              event.preventDefault();
                              onNavigateShortcut(sc.url);
                            }}
                          >
                            <div className={`shortcut-icon ${sc.colorClass ?? ""}`}>
                              <SettingsShortcutIcon shortcut={sc} />
                            </div>
                            <span>{sc.name}</span>
                          </a>
                          <button
                            type="button"
                            className="shortcut-remove"
                            onClick={() => onRemoveShortcut(sc.id)}
                            title={`Remove ${sc.name}`}
                            aria-label={`Remove ${sc.name}`}
                          >
                            <i className="fa-solid fa-xmark"></i>
                          </button>
                        </div>
                      ))}

                      <button
                        type="button"
                        className="shortcut-item shortcut-btn"
                        onClick={() => {
                          setShortcutError("");
                          setAddingShortcut((prev) => !prev);
                        }}
                      >
                        <div className="shortcut-icon icon-add">
                          <i className="fa-solid fa-plus"></i>
                        </div>
                        <span>{isAr ? "إضافة" : "Add"}</span>
                      </button>
                    </div>

                    {addingShortcut && (
                      <form className="settings-inline-shortcut-form" onSubmit={handleSubmitShortcut}>
                        <div className="settings-inline-shortcut-inputs">
                          <input
                            type="text"
                            className="general-text-input"
                            placeholder={
                              isAr ? "اسم الاختصار (مثال: YouTube)" : "Shortcut name (e.g. YouTube)"
                            }
                            value={shortcutName}
                            onChange={(e) => setShortcutName(e.target.value)}
                          />
                          <input
                            type="text"
                            className="general-text-input"
                            placeholder={
                              isAr
                                ? "رابط الموقع (مثال: https://youtube.com)"
                                : "Website address (e.g. https://youtube.com)"
                            }
                            value={shortcutUrl}
                            onChange={(e) => {
                              setShortcutUrl(e.target.value);
                              setShortcutError("");
                            }}
                          />
                          <button type="submit" className="general-action-btn primary-action">
                            <i className="fa-solid fa-plus"></i>
                            <span>{isAr ? "حفظ" : "Save"}</span>
                          </button>
                          <button
                            type="button"
                            className="general-action-btn"
                            onClick={() => setAddingShortcut(false)}
                          >
                            {isAr ? "إلغاء" : "Cancel"}
                          </button>
                        </div>
                        {shortcutError && <p className="shortcut-error">{shortcutError}</p>}
                      </form>
                    )}
                  </div>
                </div>
              </section>
            )}

            {activeTab === "appearance" && (
              <section className="settings-section">
                <div className="setting-card">
                  <div className="setting-card-info">
                    <div className="setting-card-icon">
                      <i className={`fa-solid ${isDark ? "fa-moon" : "fa-sun"}`}></i>
                    </div>
                    <div>
                      <strong>Theme Mode</strong>
                      <p>
                        {themeMode === "system"
                          ? `Following system (${isDark ? "Dark" : "Light"})`
                          : isDark
                          ? "Dark Mode"
                          : "Light Mode"}
                      </p>
                    </div>
                  </div>

                  <div className="mode-pill-group">
                    <button
                      type="button"
                      className={`mode-choice-btn ${themeMode === "light" ? "active" : ""}`}
                      onClick={() => onThemeModeChange("light")}
                    >
                      <i className="fa-solid fa-sun"></i> Light
                    </button>
                    <button
                      type="button"
                      className={`mode-choice-btn ${themeMode === "dark" ? "active" : ""}`}
                      onClick={() => onThemeModeChange("dark")}
                    >
                      <i className="fa-solid fa-moon"></i> Dark
                    </button>
                    <button
                      type="button"
                      className={`mode-choice-btn ${themeMode === "system" ? "active" : ""}`}
                      onClick={() => onThemeModeChange("system")}
                    >
                      <i className="fa-solid fa-display"></i> System
                    </button>
                  </div>
                </div>

                <div className="setting-card">
                  <div className="setting-card-info">
                    <div className="setting-card-icon">
                      <i className="fa-solid fa-repeat"></i>
                    </div>
                    <div>
                      <strong>Quick Light / Dark Toggle</strong>
                      <p>Flip between Light and Dark mode in one click</p>
                    </div>
                  </div>
                  <button type="button" className="settings-btn-outline" onClick={onToggleDarkMode}>
                    Switch to {isDark ? "Light" : "Dark"}
                  </button>
                </div>

                <div className="settings-group">
                  <h4>Preview</h4>
                  <div
                    className="settings-theme-preview"
                    style={{
                      backgroundImage: previewBackground,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                    }}
                  >
                    <div className="theme-preview-ui">
                      <div className="preview-top-bar">
                        <span className="dot dot-red"></span>
                        <span className="dot dot-yellow"></span>
                        <span className="dot dot-green"></span>
                        <div className="preview-tab-pill">
                          {isDark ? "Dark Mode" : "Light Mode"} {bgImage ? "• Custom Image" : ""}
                        </div>
                      </div>
                      <div className="preview-nav-mock">
                        <div className="preview-arrow"></div>
                        <div className="preview-search-mock"></div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="settings-group">
                  <h4>Custom Background Image</h4>
                  <p className="settings-hint">
                    Choose an image from your device as the browser background.
                  </p>
                  <div className="wallpaper-actions">
                    <label className="settings-upload-btn">
                      <i className="fa-solid fa-image"></i> Choose Image
                      <input
                        type="file"
                        accept="image/*"
                        onChange={onBgChange}
                        style={{ display: "none" }}
                      />
                    </label>
                    {bgImage && (
                      <button
                        type="button"
                        className="settings-reset-btn"
                        onClick={onResetBackground}
                      >
                        <i className="fa-solid fa-rotate-left"></i> Remove Image
                      </button>
                    )}
                  </div>
                </div>
              </section>
            )}

            {activeTab === "search" && (
              <section className="settings-section">
                <div className="setting-card">
                  <div className="setting-card-info">
                    <div className="setting-card-icon">
                      <i className="fa-solid fa-magnifying-glass"></i>
                    </div>
                    <div>
                      <strong>Default Search Engine</strong>
                      <p>Search engine used in the address bar and new tab search box</p>
                    </div>
                  </div>
                  <select
                    className="settings-select"
                    value={searchEngineId}
                    onChange={(e) => onSearchEngineChange(e.target.value as SearchEngineId)}
                  >
                    {Object.values(SEARCH_ENGINES).map((engine) => (
                      <option key={engine.id} value={engine.id}>
                        {engine.name}
                      </option>
                    ))}
                  </select>
                </div>
              </section>
            )}

            {activeTab === "privacy" && (
              <section className="settings-section">
                <div className="setting-card">
                  <div className="setting-card-info">
                    <div className="setting-card-icon">
                      <i className="fa-solid fa-bookmark"></i>
                    </div>
                    <div>
                      <strong>Bookmarks</strong>
                      <p>
                        {bookmarksCount} saved bookmark{bookmarksCount === 1 ? "" : "s"}
                      </p>
                    </div>
                  </div>
                  <button type="button" className="settings-btn-outline" onClick={onOpenBookmarks}>
                    Open Bookmarks
                  </button>
                </div>

                <div className="setting-card">
                  <div className="setting-card-info">
                    <div className="setting-card-icon">
                      <i className="fa-solid fa-clock-rotate-left"></i>
                    </div>
                    <div>
                      <strong>Browsing History</strong>
                      <p>
                        {historyCount} page visit{historyCount === 1 ? "" : "s"} recorded
                      </p>
                    </div>
                  </div>
                  <button type="button" className="settings-btn-outline" onClick={onOpenHistory}>
                    Open History
                  </button>
                </div>

                <div className="setting-card">
                  <div className="setting-card-info">
                    <div className="setting-card-icon">
                      <i className="fa-solid fa-shield-virus"></i>
                    </div>
                    <div>
                      <strong>Restrict Non-HTTP(S) Navigations</strong>
                      <p>Block webview navigations outside http:// and https://</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={blockNonHttp}
                    className={`ui-switch ${blockNonHttp ? "checked" : ""}`}
                    onClick={() => setBlockNonHttp((prev) => !prev)}
                  >
                    <span className="ui-switch-thumb" />
                  </button>
                </div>

                <div className="setting-card">
                  <div className="setting-card-info">
                    <div className="setting-card-icon">
                      <i className="fa-solid fa-broom"></i>
                    </div>
                    <div>
                      <strong>Clear History on Next Launch</strong>
                      <p>Automatically wipe browsing history when the browser starts</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoClearHistory}
                    className={`ui-switch ${autoClearHistory ? "checked" : ""}`}
                    onClick={() => setAutoClearHistory((prev) => !prev)}
                  >
                    <span className="ui-switch-thumb" />
                  </button>
                </div>

                <div className="setting-card danger-zone">
                  <div className="setting-card-info">
                    <div className="setting-card-icon danger">
                      <i className="fa-solid fa-trash-can"></i>
                    </div>
                    <div>
                      <strong>Clear Browsing Data</strong>
                      <p>Permanently remove recorded browsing history ({downloadsCount} downloads)</p>
                    </div>
                  </div>
                  {!confirmingClear ? (
                    <button
                      type="button"
                      className="settings-danger-btn"
                      onClick={() => setConfirmingClear(true)}
                    >
                      Clear All History
                    </button>
                  ) : (
                    <div className="settings-confirm-inline">
                      <button
                        type="button"
                        className="settings-confirm-cancel"
                        onClick={() => setConfirmingClear(false)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="settings-danger-btn"
                        onClick={handleClearHistory}
                      >
                        <i className="fa-solid fa-trash-can"></i> Yes, clear it
                      </button>
                    </div>
                  )}
                </div>

                {clearedNotice && (
                  <div className="settings-alert-success">
                    <i className="fa-solid fa-circle-check"></i> Browsing history cleared successfully!
                  </div>
                )}
              </section>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

export default SettingsPage;