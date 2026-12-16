import React, { useState } from 'react';
import type { Shortcut } from '../../types/browser';

interface ShortcutsGridProps {
  shortcuts: Shortcut[];
  onNavigate: (url: string) => void;
  onRemove: (id: string) => void;
  onOpenAdd: () => void;
}

const MAX_VISIBLE_SHORTCUTS = 6;

function ShortcutIcon({ shortcut }: { shortcut: Shortcut }) {
  const [failed, setFailed] = useState(false);

  if (shortcut.icon) {
    // Built-in shortcuts may carry a Material Symbols / FA icon class.
    return <span className="material-symbols-outlined text-[20px]">{shortcut.icon.replace(/^fa-solid fa-/, '').replace(/^fa-/, '')}</span>;
  }

  const letter = (shortcut.name.trim()[0] ?? "?").toUpperCase();
  if (shortcut.builtin || failed) {
    return <span className="font-label text-label-md text-on-surface">{letter}</span>;
  }

  let host = "";
  try {
    host = new URL(shortcut.url).hostname;
  } catch { /* ignore */ }

  return (
    <img
      className="w-5 h-5 rounded-sm object-contain"
      src={`https://www.google.com/s2/favicons?domain=${host}&sz=64`}
      alt=""
      onError={() => setFailed(true)}
    />
  );
}

export const ShortcutsGrid: React.FC<ShortcutsGridProps> = ({
  shortcuts,
  onNavigate,
  onRemove,
  onOpenAdd,
}) => {
  const [showAll, setShowAll] = useState(false);
  const visibleShortcuts = showAll ? shortcuts : shortcuts.slice(0, MAX_VISIBLE_SHORTCUTS);

  return (
    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-gutter-md items-stretch">
      {visibleShortcuts.map((sc) => (
        <div className="group relative" key={sc.id}>
          <a
            href={sc.url}
            className="glass-tile h-full rounded-lg px-gutter-md py-gutter-lg flex flex-col items-center justify-center gap-gutter-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
            onClick={(event) => {
              event.preventDefault();
              onNavigate(sc.url);
            }}
          >
            <span className="w-10 h-10 rounded-md bg-surface-container border border-outline-subtle flex items-center justify-center text-on-surface">
              <ShortcutIcon shortcut={sc} />
            </span>
            <span className="font-label text-label-md text-on-surface truncate max-w-full">{sc.name}</span>
          </a>
          {/* Remove (hover affordance, top-right) */}
          <button
            type="button"
            className="absolute top-gutter-xs right-gutter-xs w-5 h-5 rounded-full inline-flex items-center justify-center text-on-surface-variant opacity-0 group-hover:opacity-100 hover:bg-surface-container-high hover:text-on-surface transition-opacity transition-colors duration-hover-shift"
            onClick={() => onRemove(sc.id)}
            title={`Remove ${sc.name}`}
            aria-label={`Remove ${sc.name}`}
          >
            <span className="material-symbols-outlined text-[13px]" aria-hidden="true">close</span>
          </button>
        </div>
      ))}

      {/* Add shortcut tile */}
      <button
        type="button"
        className="group glass-tile-add h-full rounded-lg px-gutter-md py-gutter-lg flex flex-col items-center justify-center gap-gutter-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
        onClick={onOpenAdd}
        aria-label="Add shortcut"
      >
        <span className="w-10 h-10 rounded-md bg-surface-container-low border border-outline-subtle group-hover:border-primary/40 group-hover:bg-accent-purple-soft/50 flex items-center justify-center text-on-surface-variant group-hover:text-primary transition-colors duration-hover-shift">
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">add</span>
        </span>
        <span className="font-label text-label-md text-on-surface-variant group-hover:text-on-surface transition-colors duration-hover-shift">Add Shortcut</span>
      </button>

      {shortcuts.length > MAX_VISIBLE_SHORTCUTS && (
        <button
          type="button"
          className="glass-tile-add h-full rounded-lg px-gutter-md py-gutter-lg flex flex-col items-center justify-center gap-gutter-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
          onClick={() => setShowAll((v) => !v)}
        >
          <span className="w-10 h-10 rounded-md bg-surface-container-low border border-outline-subtle flex items-center justify-center text-on-surface-variant">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              {showAll ? "expand_less" : "more_horiz"}
            </span>
          </span>
          <span className="font-label text-label-md text-on-surface-variant">{showAll ? "Less" : "More"}</span>
        </button>
      )}
    </div>
  );
};
