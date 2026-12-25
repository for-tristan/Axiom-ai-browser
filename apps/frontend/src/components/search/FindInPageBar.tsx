import type { RefObject } from "react";

interface FindInPageBarProps {
  isOpen: boolean;
  query: string;
  matchCase: boolean;
  activeMatch: number;
  totalMatches: number;
  inputRef: RefObject<HTMLInputElement | null>;
  onQueryChange: (q: string) => void;
  onToggleMatchCase: () => void;
  onNext: () => void;
  onPrev: () => void;
  onClose: () => void;
}

export function FindInPageBar({
  isOpen,
  query,
  matchCase,
  activeMatch,
  totalMatches,
  inputRef,
  onQueryChange,
  onToggleMatchCase,
  onNext,
  onPrev,
  onClose,
}: FindInPageBarProps) {
  if (!isOpen) return null;

  const hasQuery = query.trim().length > 0;
  const noMatches = hasQuery && totalMatches === 0;

  return (
    <div
      role="search"
      aria-label="Find in page"
      className="aether-menu-panel find-bar-enter absolute top-3 right-4 z-30 !w-auto max-w-[calc(100%-2rem)] rounded-xl px-3 py-1.5 flex items-center gap-1.5"
    >
      <span className="material-symbols-outlined text-[17px] text-on-surface-variant shrink-0" aria-hidden="true">
        search
      </span>
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (e.shiftKey) onPrev();
            else onNext();
          } else if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          }
        }}
        placeholder="Find in page..."
        aria-label="Find in page"
        autoComplete="off"
        className="w-44 sm:w-52 bg-transparent border-0 p-0 font-body text-body-sm text-on-surface placeholder:text-on-surface-variant focus:ring-0 focus:outline-none"
      />

      {hasQuery && (
        <span
          className={`font-mono text-mono-sm tabular-nums px-1.5 shrink-0 ${
            noMatches ? "text-red-600 dark:text-red-400" : "text-on-surface-variant"
          }`}
        >
          {totalMatches > 0 ? `${activeMatch}/${totalMatches}` : "0/0"}
        </span>
      )}

      <button
        type="button"
        onClick={onToggleMatchCase}
        aria-pressed={matchCase}
        title="Match case"
        aria-label="Match case"
        className={`px-1.5 py-0.5 rounded-md font-mono text-mono-sm transition-colors shrink-0 ${
          matchCase
            ? "bg-primary/20 text-primary border border-primary/35"
            : "text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high border border-transparent"
        }`}
      >
        Aa
      </button>

      <div className="w-px h-4 bg-outline-subtle/70 mx-0.5 shrink-0" aria-hidden="true" />

      <button
        type="button"
        onClick={onPrev}
        disabled={totalMatches === 0}
        title="Previous match (Shift+Enter)"
        aria-label="Previous match"
        className="w-7 h-7 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high disabled:opacity-35 disabled:pointer-events-none transition-colors shrink-0"
      >
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">keyboard_arrow_up</span>
      </button>
      <button
        type="button"
        onClick={onNext}
        disabled={totalMatches === 0}
        title="Next match (Enter)"
        aria-label="Next match"
        className="w-7 h-7 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high disabled:opacity-35 disabled:pointer-events-none transition-colors shrink-0"
      >
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">keyboard_arrow_down</span>
      </button>
      <button
        type="button"
        onClick={onClose}
        title="Close (Esc)"
        aria-label="Close find bar"
        className="w-7 h-7 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors shrink-0"
      >
        <span className="material-symbols-outlined text-[17px]" aria-hidden="true">close</span>
      </button>
    </div>
  );
}
