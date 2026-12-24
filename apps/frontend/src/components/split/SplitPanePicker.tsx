import { useState } from "react";
import type { FormEvent } from "react";
import type { Shortcut, Tab } from "../../types/browser";
import { SiteFavicon } from "../common/SiteFavicon";
import { AxiomAiIcon } from "../common/AxiomAiIcon";

interface SplitPanePickerProps {
  tabs: Tab[];
  leftTabId: number;
  shortcuts: Shortcut[];
  onPickTab: (tabId: number) => void;
  onPickUrl: (input: string) => void;
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function SplitPanePicker({
  tabs,
  leftTabId,
  shortcuts,
  onPickTab,
  onPickUrl,
}: SplitPanePickerProps) {
  const [urlInput, setUrlInput] = useState("");
  const [tabFilter, setTabFilter] = useState("");
  const availableTabs = tabs.filter((t) => !t.closing && t.id !== leftTabId);
  const showTabFilter = availableTabs.length > 4;
  const normalizedFilter = tabFilter.trim().toLowerCase();
  const filteredTabs =
    showTabFilter && normalizedFilter
      ? availableTabs.filter(
          (t) =>
            (t.title || "").toLowerCase().includes(normalizedFilter) ||
            (t.url || "").toLowerCase().includes(normalizedFilter),
        )
      : availableTabs;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    onPickUrl(trimmed);
  }

  return (
    <div className="canvas-ambient flex-1 min-h-0 flex items-center justify-center p-6 overflow-y-auto pointer-events-auto">
      <div className="aether-menu-panel !w-full max-w-md rounded-2xl p-5 flex flex-col gap-5">
        <div className="flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-lg bg-primary/15 border border-primary/30 flex items-center justify-center text-primary shrink-0">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">vertical_split</span>
          </span>
          <div>
            <h2 className="font-title text-title-md text-on-surface">Open in Split View</h2>
            <p className="font-body text-body-sm text-on-surface-variant">Enter a URL, search, or pick an open tab</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <div className="flex-1 flex items-center gap-2 rounded-lg bg-surface-container-low border border-outline-subtle px-3 py-2 focus-within:border-outline-focus">
            <span className="material-symbols-outlined text-[17px] text-on-surface-variant shrink-0" aria-hidden="true">search</span>
            <input
              type="text"
              autoFocus
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Enter URL or search to open here..."
              className="w-full bg-transparent border-0 p-0 font-body text-body-sm text-on-surface placeholder:text-on-surface-variant focus:ring-0 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={!urlInput.trim()}
            className="px-3.5 py-2 rounded-lg bg-primary text-on-primary font-label text-label-sm hover:bg-primary-70 disabled:opacity-40 transition-colors shrink-0"
          >
            Open
          </button>
        </form>

        {availableTabs.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm text-on-surface-variant px-1">Open tabs</span>
            {showTabFilter && (
              <div className="flex items-center gap-2 rounded-lg bg-surface-container-low border border-outline-subtle px-2.5 py-1.5 focus-within:border-outline-focus">
                <span className="material-symbols-outlined text-[15px] text-on-surface-variant shrink-0" aria-hidden="true">
                  filter_list
                </span>
                <input
                  type="text"
                  value={tabFilter}
                  onChange={(e) => setTabFilter(e.target.value)}
                  placeholder="Filter open tabs..."
                  aria-label="Filter open tabs"
                  className="w-full bg-transparent border-0 p-0 font-body text-body-sm text-on-surface placeholder:text-on-surface-variant focus:ring-0 focus:outline-none"
                />
                {tabFilter && (
                  <button
                    type="button"
                    onClick={() => setTabFilter("")}
                    aria-label="Clear filter"
                    className="w-4 h-4 rounded inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface transition-colors shrink-0"
                  >
                    <span className="material-symbols-outlined text-[14px]" aria-hidden="true">close</span>
                  </button>
                )}
              </div>
            )}
            <div className="flex flex-col gap-1 max-h-48 overflow-y-auto">
              {filteredTabs.length === 0 ? (
                <div className="px-2.5 py-4 text-center font-body text-body-sm text-on-surface-variant">
                  No matching tabs
                </div>
              ) : (
                filteredTabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onPickTab(t.id)}
                    className="aether-menu-item w-full px-2.5 py-2 rounded-lg flex items-center gap-2.5 text-left"
                  >
                    {t.initialUrl || t.url ? (
                      <SiteFavicon
                        url={t.url || t.initialUrl || ""}
                        favicon={t.favicon}
                        className="w-4 h-4 rounded-sm shrink-0 object-contain"
                        iconClassName="text-[16px]"
                      />
                    ) : (
                      <AxiomAiIcon size={16} className="text-primary shrink-0" />
                    )}
                    <span className="min-w-0 flex-1 flex flex-col">
                      <span className="font-label text-label-sm text-on-surface truncate">{t.title}</span>
                      {t.url && (
                        <span className="font-body text-body-sm text-on-surface-variant truncate">{hostnameOf(t.url)}</span>
                      )}
                    </span>
                    <span className="material-symbols-outlined text-[15px] text-on-surface-variant shrink-0" aria-hidden="true">
                      arrow_forward
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        )}

        {shortcuts.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="font-label text-label-sm text-on-surface-variant px-1">Quick shortcuts</span>
            <div className="grid grid-cols-3 gap-2">
              {shortcuts.slice(0, 6).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onPickUrl(s.url)}
                  title={s.url}
                  className="glass-tile rounded-lg px-2.5 py-2 flex items-center gap-2 text-left min-w-0"
                >
                  <SiteFavicon
                    url={s.url}
                    className="w-4 h-4 rounded-sm shrink-0 object-contain"
                    iconClassName="text-[15px]"
                  />
                  <span className="font-label text-label-sm text-on-surface truncate">{s.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
