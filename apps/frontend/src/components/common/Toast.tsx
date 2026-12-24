export interface ToastData {
  id: number;
  message: string;
  icon?: string;
}

interface ToastProps {
  toast: ToastData | null;
}

export function Toast({ toast }: ToastProps) {
  if (!toast) return null;

  return (
    <div
      key={toast.id}
      role="status"
      aria-live="polite"
      className="aether-menu-panel !w-auto toast-enter fixed bottom-5 left-1/2 -translate-x-1/2 z-50 pointer-events-none rounded-full px-3.5 py-2 flex items-center gap-2 text-on-surface"
    >
      {toast.icon && (
        <span className="material-symbols-outlined text-[16px] text-primary shrink-0" aria-hidden="true">
          {toast.icon}
        </span>
      )}
      <span className="font-label text-label-sm whitespace-nowrap">{toast.message}</span>
    </div>
  );
}
