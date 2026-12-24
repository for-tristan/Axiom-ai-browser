import { useState } from "react";

export interface ZenExitPillProps {
  zenMode: boolean;
  onExitZen: () => void;
}

function ZenExitPillInner({ onExitZen }: { onExitZen: () => void }) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="fixed top-0 inset-x-0 z-[90] flex justify-center pointer-events-none">
      <div
        className="w-44 h-3 pointer-events-auto flex justify-center items-start"
        onPointerEnter={() => setVisible(true)}
        onPointerLeave={() => setVisible(false)}
        onFocus={() => setVisible(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setVisible(false);
          }
        }}
      >
        <button
          type="button"
          onClick={onExitZen}
          aria-label="Exit Zen Mode"
          className={`zen-exit-pill ${visible ? "is-visible" : ""} aether-menu-panel !w-auto flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-on-surface font-label text-label-sm hover:bg-surface-container-high active:scale-[0.98] transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`}
        >
          <span className="material-symbols-outlined text-[16px] text-primary shrink-0" aria-hidden="true">
            fullscreen_exit
          </span>
          <span className="whitespace-nowrap">Exit Zen Mode</span>
        </button>
      </div>
    </div>
  );
}

export function ZenExitPill({ zenMode, onExitZen }: ZenExitPillProps) {
  if (!zenMode) return null;
  return <ZenExitPillInner onExitZen={onExitZen} />;
}
