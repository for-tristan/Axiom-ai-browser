import { useEffect, useId, useRef } from "react";

export interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  isOpen,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const cancelBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    cancelBtnRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }
    };

    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onCancel();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onMouseDown={(event) => event.stopPropagation()}
        className="w-full max-w-sm rounded-xl bg-surface-container border border-outline-subtle shadow-[0_22px_56px_-12px_rgba(0,0,0,0.45)] p-5 flex flex-col gap-4"
      >
        <div className="flex items-start gap-3">
          <span
            className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
              destructive
                ? "bg-red-500/12 border-red-500/30 text-red-500"
                : "bg-primary/12 border-primary/30 text-primary"
            }`}
            aria-hidden="true"
          >
            <span className="material-symbols-outlined text-[19px]">
              {destructive ? "warning" : "help"}
            </span>
          </span>
          <div className="flex flex-col gap-1 min-w-0">
            <h2
              id={titleId}
              className="font-headline text-headline-sm text-on-surface"
            >
              {title}
            </h2>
            <p
              id={descriptionId}
              className="font-body text-body-sm text-on-surface-variant text-pretty"
            >
              {description}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            ref={cancelBtnRef}
            type="button"
            onClick={onCancel}
            className="px-3.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-subtle font-label text-label-md text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-1.5 rounded-lg font-label text-label-md transition-colors focus-visible:outline-none focus-visible:ring-2 ${
              destructive
                ? "bg-red-600 text-white hover:bg-red-500 focus-visible:ring-red-500"
                : "bg-primary text-on-primary hover:opacity-90 focus-visible:ring-primary"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export default ConfirmDialog;
