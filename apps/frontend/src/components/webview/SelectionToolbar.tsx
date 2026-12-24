import { useEffect, useLayoutEffect, useRef, useState } from "react";

export type SelectionToolbarAction =
  | "ask"
  | "explain"
  | "summarize"
  | "translate"
  | "copy";

export interface SelectionToolbarProps {
  selection: { text: string; x: number; y: number } | null;
  onAction: (action: SelectionToolbarAction, text: string) => void;
  onDismiss: () => void;
}

const VIEWPORT_MARGIN = 12;
const VERTICAL_OFFSET = 12;

export function SelectionToolbar({
  selection,
  onAction,
  onDismiss,
}: SelectionToolbarProps) {
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ left: number; top: number }>({
    left: -9999,
    top: -9999,
  });

  useEffect(() => {
    if (!selection) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onDismiss();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selection, onDismiss]);

  useLayoutEffect(() => {
    if (!selection || !toolbarRef.current) return;
    const rect = toolbarRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = selection.x - rect.width / 2;
    left = Math.max(VIEWPORT_MARGIN, Math.min(left, vw - rect.width - VIEWPORT_MARGIN));

    let top = selection.y - rect.height - VERTICAL_OFFSET;
    if (top < VIEWPORT_MARGIN) {
      top = Math.min(
        selection.y + VERTICAL_OFFSET + 16,
        vh - rect.height - VIEWPORT_MARGIN,
      );
    }
    top = Math.max(VIEWPORT_MARGIN, top);

    setCoords({ left, top });
  }, [selection]);

  if (!selection) return null;

  const actions: Array<{
    id: SelectionToolbarAction;
    label: string;
    icon: string;
    primary?: boolean;
  }> = [
    { id: "explain", label: "Explain", icon: "lightbulb" },
    { id: "summarize", label: "Summarize", icon: "compress" },
    { id: "translate", label: "Translate", icon: "translate" },
    { id: "ask", label: "Ask AI", icon: "auto_awesome", primary: true },
  ];

  return (
    <div
      ref={toolbarRef}
      role="toolbar"
      aria-label="Selection actions"
      style={{ left: `${coords.left}px`, top: `${coords.top}px` }}
      className="aether-menu-panel fixed z-50 flex items-center gap-0.5 px-1.5 py-1 rounded-full"
    >
      {actions.map((item) => (
        <button
          key={item.id}
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onAction(item.id, selection.text)}
          className={`tactile-press flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
            item.primary
              ? "text-primary hover:bg-surface-container-high"
              : "text-on-surface hover:bg-surface-container-high"
          }`}
        >
          <span className="material-symbols-outlined text-[15px] leading-none">
            {item.icon}
          </span>
          <span>{item.label}</span>
        </button>
      ))}
      <div className="w-px h-4 bg-outline-subtle mx-0.5 shrink-0" />
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onAction("copy", selection.text)}
        aria-label="Copy selected text"
        className="tactile-press flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium text-on-surface hover:bg-surface-container-high whitespace-nowrap transition-colors cursor-pointer"
      >
        <span className="material-symbols-outlined text-[15px] leading-none">
          content_copy
        </span>
        <span>Copy</span>
      </button>
    </div>
  );
}
