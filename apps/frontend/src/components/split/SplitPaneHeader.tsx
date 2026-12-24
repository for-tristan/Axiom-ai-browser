import type { Tab } from "../../types/browser";
import { SiteFavicon } from "../common/SiteFavicon";

interface SplitPaneHeaderProps {
  tab?: Tab;
  isFocused: boolean;
  canSwap: boolean;
  onFocus: () => void;
  onSwap?: () => void;
  onDetach?: () => void;
  onClose: () => void;
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function SplitPaneHeader({
  tab,
  isFocused,
  canSwap,
  onFocus,
  onSwap,
  onDetach,
  onClose,
}: SplitPaneHeaderProps) {
  const title = tab ? tab.title || "New Tab" : "Choose a tab or URL";
  const domain = tab?.url && /^https?:\/\//i.test(tab.url) ? hostnameOf(tab.url) : "";

  return (
    <div
      onMouseDown={onFocus}
      className={`h-[30px] shrink-0 relative flex items-center justify-between gap-2 px-2.5 border-b border-outline-subtle/70 select-none cursor-pointer transition-colors ${
        isFocused ? "bg-surface-container text-on-surface" : "bg-surface-container-low/80 text-on-surface-variant hover:bg-surface-container/70"
      }`}
    >
      {/* Top 2px focus indicator */}
      <span
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-[2px] transition-colors ${
          isFocused ? "bg-primary" : "bg-transparent"
        }`}
      />

      <div className="flex items-center gap-2 min-w-0 flex-1">
        {tab ? (
          tab.initialUrl || tab.url ? (
            <SiteFavicon
              url={tab.url || tab.initialUrl || ""}
              favicon={tab.favicon}
              className="w-3.5 h-3.5 rounded-sm shrink-0 object-contain"
              iconClassName="text-[14px]"
            />
          ) : (
            <span className="material-symbols-outlined text-[14px] text-primary shrink-0" aria-hidden="true">
              auto_awesome
            </span>
          )
        ) : (
          <span className="material-symbols-outlined text-[14px] text-primary shrink-0" aria-hidden="true">
            vertical_split
          </span>
        )}
        <span className="font-label text-label-sm truncate">{title}</span>
        {domain && (
          <span className="hidden sm:inline font-body text-body-sm text-on-surface-variant/70 truncate">
            · {domain}
          </span>
        )}
      </div>

      <div className="flex items-center gap-0.5 shrink-0" onMouseDown={(e) => e.stopPropagation()}>
        {canSwap && onSwap && (
          <button
            type="button"
            onClick={onSwap}
            title="Swap panes"
            aria-label="Swap split panes"
            className="w-6 h-6 rounded inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
          >
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">swap_horiz</span>
          </button>
        )}
        {tab && onDetach && (
          <button
            type="button"
            onClick={onDetach}
            title="Exit Split View to this tab"
            aria-label="Exit Split View to this tab"
            className="w-6 h-6 rounded inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
          >
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">open_in_full</span>
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          title="Close pane"
          aria-label="Close split pane"
          className="w-6 h-6 rounded inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
        >
          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">close</span>
        </button>
      </div>
    </div>
  );
}
