import { useState } from "react";
import type { ChangeEvent } from "react";
import type { SearchEngineId } from "../../hooks/useSearchEngine";
import "./SettingsPage.css";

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

type SettingsSectionTab = "appearance" | "general" | "privacy";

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
  const [activeTab, setActiveTab] = useState<SettingsSectionTab>("appearance");
  const [clearedNotice, setClearedNotice] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);

  const handleClearHistory = () => {
    onClearHistory();
    setConfirmingClear(false);
    setClearedNotice(true);
    setTimeout(() => setClearedNotice(false), 3000);
  };

  return (
    <div className="settings-full-page">
      <div className="settings-page-shell">
        <aside className="settings-sidebar">
          <div className="settings-brand">
            <i className="fa-solid fa-gear"></i>
            <span>Settings</span>
          </div>

          <nav className="settings-nav">
            <button
              type="button"
              className={`settings-nav-btn ${activeTab === "appearance" ? "active" : ""}`}
              onClick={() => setActiveTab("appearance")}
            >
              <i className="fa-solid fa-circle-half-stroke"></i>
              <span>Appearance</span>
            </button>
            <button
              type="button"
              className={`settings-nav-btn ${activeTab === "general" ? "active" : ""}`}
              onClick={() => setActiveTab("general")}
            >
              <i className="fa-solid fa-sliders"></i>
              <span>Search & General</span>
            </button>
            <button
              type="button"
              className={`settings-nav-btn ${activeTab === "privacy" ? "active" : ""}`}
              onClick={() => setActiveTab("privacy")}
            >
              <i className="fa-solid fa-shield-halved"></i>
              <span>History & Privacy</span>
            </button>
          </nav>
        </aside>

        <main className="settings-content">
          <header className="settings-content-header">
            <div>
              <span className="internal-page-route">axiom://settings</span>
              <h2>
                {activeTab === "appearance" && "Appearance & Wallpaper"}
                {activeTab === "general" && "Search & Browser Preferences"}
                {activeTab === "privacy" && "History & Privacy Data"}
              </h2>
            </div>
          </header>

          <div className="settings-scroll-area">
            {activeTab === "appearance" && (
              <section className="settings-section">
                <div className="setting-card">
                  <div className="setting-card-info">
                    <div className="setting-card-icon">
                      <i className={`fa-solid ${isDark ? "fa-moon" : "fa-sun"}`}></i>
                    </div>
                    <div>
                      <strong>{isDark ? "Dark Mode" : "Light Mode"}</strong>
                      <p>Switch between Light Mode and Dark Mode</p>
                    </div>
                  </div>

                  <div className="mode-pill-group">
                    <button
                      type="button"
                      className={`mode-choice-btn ${!isDark ? "active" : ""}`}
                      onClick={() => isDark && onToggleDarkMode()}
                    >
                      <i className="fa-solid fa-sun"></i> Light
                    </button>
                    <button
                      type="button"
                      className={`mode-choice-btn ${isDark ? "active" : ""}`}
                      onClick={() => !isDark && onToggleDarkMode()}
                    >
                      <i className="fa-solid fa-moon"></i> Dark
                    </button>
                  </div>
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

            {activeTab === "general" && (
              <section className="settings-section">
                <div className="setting-card">
                  <div className="setting-card-info">
                    <div className="setting-card-icon">
                      <i className="fa-solid fa-magnifying-glass"></i>
                    </div>
                    <div>
                      <strong>Search Engine</strong>
                      <p>Search engine used in address bar and new tab</p>
                    </div>
                  </div>
                  <select
                    className="settings-select"
                    value={searchEngineId}
                    onChange={(e) => onSearchEngineChange(e.target.value as SearchEngineId)}
                  >
                    <option value="google">Google</option>
                    <option value="duckduckgo">DuckDuckGo</option>
                    <option value="bing">Bing</option>
                    <option value="ecosia">Ecosia</option>
                  </select>
                </div>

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
              </section>
            )}

            {activeTab === "privacy" && (
              <section className="settings-section">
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

                <div className="setting-card danger-zone">
                  <div className="setting-card-info">
                    <div className="setting-card-icon danger">
                      <i className="fa-solid fa-trash-can"></i>
                    </div>
                    <div>
                      <strong>Clear Browsing Data</strong>
                      <p>Permanently remove browsing history</p>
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