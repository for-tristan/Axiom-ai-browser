import { useEffect, useState } from "react";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastData {
  id: number;
  message: string;
  icon?: string;
  action?: ToastAction;
}

interface ToastProps {
  toast: ToastData | null;
  onDismiss?: () => void;
}

const ACTION_AUTO_DISMISS_MS = 4500;

export function Toast({ toast, onDismiss }: ToastProps) {
  const [dismissedId, setDismissedId] = useState<number | null>(null);

  useEffect(() => {
    if (!toast?.action) return;
    const timer = window.setTimeout(() => {
      setDismissedId(toast.id);
      onDismiss?.();
    }, ACTION_AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);

  if (!toast || dismissedId === toast.id) return null;

  const hasAction = Boolean(toast.action);

  return (
    <div
      key={toast.id}
      role="status"
      aria-live="polite"
      className={`aether-menu-panel !w-auto toast-enter fixed bottom-5 left-1/2 -translate-x-1/2 z-50 rounded-full px-3.5 py-2 flex items-center gap-2 text-on-surface ${
        hasAction ? "pointer-events-auto" : "pointer-events-none"
      }`}
    >
      {toast.icon && (
        <span className="material-symbols-outlined text-[16px] text-primary shrink-0" aria-hidden="true">
          {toast.icon}
        </span>
      )}
      <span className="font-label text-label-sm whitespace-nowrap">{toast.message}</span>
      {toast.action && (
        <button
          type="button"
          onClick={() => {
            toast.action?.onClick();
            setDismissedId(toast.id);
            onDismiss?.();
          }}
          className="ml-1 px-2 py-0.5 rounded-full font-label text-label-sm text-primary hover:bg-surface-container-high transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {toast.action.label}
        </button>
      )}
    </div>
  );
}
