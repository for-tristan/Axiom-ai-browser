import type { Tab } from "../../types/browser";
import { SiteFavicon } from "./SiteFavicon";

export interface NowPlayingChipProps {
  audibleTabs: Tab[];
  activeTabId: number;
  onSelectTab: (id: number) => void;
  onToggleMute: (id: number) => void;
  onMuteAll: () => void;
  compact?: boolean;
  floating?: boolean;
}

function selectPrimaryTab(audibleTabs: Tab[], activeTabId: number): Tab {
  const activeAudible = audibleTabs.find((tab) => tab.id === activeTabId);
  if (activeAudible) return activeAudible;
  const firstUnmuted = audibleTabs.find((tab) => !tab.muted);
  return firstUnmuted ?? audibleTabs[0];
}

export function NowPlayingChip({
  audibleTabs,
  activeTabId,
  onSelectTab,
  onToggleMute,
  onMuteAll,
  compact = false,
  floating = false,
}: NowPlayingChipProps) {
  if (audibleTabs.length === 0) return null;

  const primaryTab = selectPrimaryTab(audibleTabs, activeTabId);
  const extraCount = audibleTabs.length - 1;
  const isMuted = Boolean(primaryTab.muted);
  const anyUnmuted = audibleTabs.some((tab) => !tab.muted);
  const waveBarClass = isMuted
    ? "audio-wave-bar !animate-none !h-[3px] opacity-45"
    : "audio-wave-bar";

  if (compact) {
    return (
      <div className={floating ? "fixed bottom-4 left-4 z-40" : "flex justify-center"}>
        <button
          type="button"
          onClick={() => onSelectTab(primaryTab.id)}
          title={
            extraCount > 0
              ? `${primaryTab.title} (+${extraCount} more playing)`
              : primaryTab.title
          }
          aria-label={
            isMuted
              ? `Jump to muted tab: ${primaryTab.title}`
              : `Jump to playing tab: ${primaryTab.title}`
          }
          className="tactile-press relative w-full h-9 rounded-xl bg-surface-container-high/90 border border-outline-subtle/70 backdrop-blur-md shadow-sm inline-flex items-center justify-center text-primary hover:bg-surface-container-highest transition-colors"
        >
          <div className={`audio-wave ${isMuted ? "is-muted" : ""}`} aria-hidden="true">
            <span className={waveBarClass} />
            <span className={waveBarClass} />
            <span className={waveBarClass} />
          </div>
          {extraCount > 0 && (
            <span
              className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-primary text-on-primary text-[9px] font-label font-semibold leading-none inline-flex items-center justify-center tabular-nums shadow-sm"
              aria-hidden="true"
            >
              +{extraCount}
            </span>
          )}
        </button>
      </div>
    );
  }

  return (
    <div
      role="region"
      aria-label="Now playing audio controls"
      className={`${
        floating ? "fixed bottom-4 left-4 z-40 max-w-[280px] " : ""
      }bg-surface-container-high/90 border border-outline-subtle/70 rounded-xl px-2.5 py-1.5 backdrop-blur-md shadow-sm flex items-center gap-2 min-w-0`}
    >
      <div
        className={`audio-wave shrink-0 ${isMuted ? "is-muted text-on-surface-variant" : "text-primary"}`}
        aria-hidden="true"
      >
        <span className={waveBarClass} />
        <span className={waveBarClass} />
        <span className={waveBarClass} />
      </div>

      <button
        type="button"
        onClick={() => onSelectTab(primaryTab.id)}
        title={`Jump to ${primaryTab.title}`}
        className="flex-1 min-w-0 flex items-center gap-1.5 text-left rounded-md py-0.5 -my-0.5 px-1 -mx-1 hover:bg-surface-container/70 transition-colors"
      >
        <SiteFavicon
          url={primaryTab.url || primaryTab.initialUrl || ""}
          favicon={primaryTab.favicon}
          className="w-3.5 h-3.5 rounded-sm shrink-0 object-contain"
          iconClassName="text-[13px] text-on-surface-variant"
        />
        <span className="font-label text-[11px] font-medium text-on-surface truncate">
          {primaryTab.title}
        </span>
      </button>

      {extraCount > 0 && (
        <span
          className="shrink-0 px-1.5 py-0.5 rounded-md bg-surface-container text-[10px] font-label font-medium text-on-surface-variant tabular-nums border border-outline-subtle/50"
          title={`${audibleTabs.length} tabs with audio`}
        >
          +{extraCount}
        </span>
      )}

      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={() => onToggleMute(primaryTab.id)}
          title={isMuted ? "Unmute tab" : "Mute tab"}
          aria-label={isMuted ? `Unmute ${primaryTab.title}` : `Mute ${primaryTab.title}`}
          className={`tactile-press w-6 h-6 rounded-lg inline-flex items-center justify-center transition-colors ${
            isMuted
              ? "text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
              : "text-on-surface-variant hover:text-primary hover:bg-surface-container"
          }`}
        >
          <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
            {isMuted ? "volume_off" : "volume_up"}
          </span>
        </button>

        {extraCount > 0 && (
          <button
            type="button"
            onClick={onMuteAll}
            disabled={!anyUnmuted}
            title="Mute all"
            aria-label="Mute all tabs"
            className="tactile-press w-6 h-6 rounded-lg inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container disabled:opacity-40 disabled:pointer-events-none transition-colors"
          >
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
              volume_mute
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
