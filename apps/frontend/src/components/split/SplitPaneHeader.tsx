import { useEffect, useRef, useState } from "react";
import type { Tab } from "../../types/browser";
import { SiteFavicon } from "../common/SiteFavicon";
import { AxiomAiIcon } from "../common/AxiomAiIcon";

interface SplitPaneHeaderProps {
  tab?: Tab;
  isFocused: boolean;
  canSwap: boolean;
  onFocus: () => void;
  onSwap?: () => void;
  onDetach?: () => void;
  onClose: () => void;
  onReload?: () => void;
  onCopyUrl?: () => void;
  splitRatio?: number;
  onSetSplitRatio?: (ratio: number) => void;
  side?: "left" | "right";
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
  onReload,
  onCopyUrl,
  side,
}: SplitPaneHeaderProps) {
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const title = tab ? tab.title || "New Tab" : "Choose a tab or URL";
  const hasHttpUrl = Boolean(tab?.url && /^https?:\/\//i.test(tab.url));
  const domain = hasHttpUrl && tab?.url ? hostnameOf(tab.url) : "";
  const canReload = Boolean(tab && onReload && (tab.initialUrl || tab.url) && !tab.internalPage);
  const canCopy = Boolean(tab && onCopyUrl && hasHttpUrl);

  function handleCopyClick() {
    if (!onCopyUrl) return;
    onCopyUrl();
    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopied(false);
    }, 1200);
  }

  return (
    <div
      data-pane-side={side}
      onMouseDown={onFocus}
      className={`h-[30px] shrink-0 relative flex items-center justify-between gap-2 px-2.5 border-b border-outline-subtle/70 select-none cursor-pointer transition-colors ${
        isFocused
          ? "bg-surface-container text-on-surface"
          : "bg-surface-container-low/85 text-on-surface-variant hover:bg-surface-container/70"
      }`}
    >
      {/* Top 2px focus indicator */}
      <span
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-[2px] transition-colors ${
          isFocused ? "bg-primary" : "bg-transparent"
        }`}
      />

      {/* Subtle loading progress bar along top edge */}
      {tab?.loading && (
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-[2px] overflow-hidden bg-primary/20 pointer-events-none"
        >
          <span className="block h-full w-2/3 bg-primary rounded-full animate-pulse motion-reduce:animate-none" />
        </span>
      )}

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
            <AxiomAiIcon size={14} className="text-primary shrink-0" />
          )
        ) : (
          <span className="material-symbols-outlined text-[14px] text-primary shrink-0" aria-hidden="true">
            vertical_split
          </span>
        )}
        <span className={`font-label text-label-sm truncate ${isFocused ? "font-medium" : ""}`}>
          {title}
        </span>
        {domain && (
          <span className="hidden sm:inline font-body text-body-sm text-on-surface-variant/70 truncate">
            · {domain}
          </span>
        )}
      </div>

      <div className="flex items-center gap-0.5 shrink-0" onMouseDown={(e) => e.stopPropagation()}>
        {canReload && (
          <button
            type="button"
            onClick={onReload}
            title="Reload pane"
            aria-label="Reload split pane"
            className="w-6 h-6 rounded inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
          >
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">refresh</span>
          </button>
        )}
        {canCopy && (
          <button
            type="button"
            onClick={handleCopyClick}
            title={copied ? "Copied!" : "Copy URL"}
            aria-label={copied ? "URL copied" : "Copy pane URL"}
            className={`w-6 h-6 rounded inline-flex items-center justify-center hover:bg-surface-container-high transition-colors ${
              copied ? "text-emerald-600 dark:text-emerald-400" : "text-on-surface-variant hover:text-on-surface"
            }`}
          >
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
              {copied ? "check" : "link"}
            </span>
          </button>
        )}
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
