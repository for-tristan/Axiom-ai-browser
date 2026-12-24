import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Workspace } from "../../types/browser";
import { WORKSPACE_COLORS, WORKSPACE_ICONS } from "../../hooks/useWorkspaces";
import { ConfirmDialog } from "../ui/ConfirmDialog";

interface WorkspaceModalProps {
  isOpen: boolean;
  mode: "create" | "edit";
  initialWorkspace?: Workspace;
  onClose: () => void;
  onSubmit: (data: { name: string; icon: string; color: string; isolatedSession: boolean }) => void;
  onClearWorkspaceSession?: (workspaceId: string) => void | Promise<void>;
}

function WorkspaceModalContent({
  mode,
  initialWorkspace,
  onClose,
  onSubmit,
  onClearWorkspaceSession,
}: Omit<WorkspaceModalProps, "isOpen">) {
  const [name, setName] = useState(initialWorkspace?.name ?? "");
  const [icon, setIcon] = useState<string>(initialWorkspace?.icon ?? WORKSPACE_ICONS[0]);
  const [color, setColor] = useState<string>(initialWorkspace?.color ?? WORKSPACE_COLORS[0]);
  const [isolatedSession, setIsolatedSession] = useState<boolean>(
    Boolean(initialWorkspace?.isolatedSession),
  );
  const titleId = useId();
  const [error, setError] = useState("");
  const [sessionCleared, setSessionCleared] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const clearTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (clearTimerRef.current != null) window.clearTimeout(clearTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (showClearConfirm) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [onClose, showClearConfirm]);

  async function handleClearSession() {
    if (!initialWorkspace || !onClearWorkspaceSession) return;
    await onClearWorkspaceSession(initialWorkspace.id);
    setSessionCleared(true);
    if (clearTimerRef.current != null) window.clearTimeout(clearTimerRef.current);
    clearTimerRef.current = window.setTimeout(() => {
      setSessionCleared(false);
      clearTimerRef.current = null;
    }, 2500);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Please enter a workspace name.");
      return;
    }
    onSubmit({ name: trimmed, icon, color, isolatedSession });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-sm mx-4 rounded-xl bg-surface-container border border-outline-subtle shadow-[0_22px_56px_-12px_rgba(0,0,0,0.8)] p-5 flex flex-col gap-4"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
              style={{ backgroundColor: `${color}22`, color }}
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                {icon}
              </span>
            </span>
            <h2 id={titleId} className="font-headline text-headline-sm text-on-surface">
              {mode === "create" ? "New Workspace" : "Edit Workspace"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-7 h-7 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="workspace-name-input" className="font-label text-label-sm text-on-surface-variant">
            Name
          </label>
          <input
            id="workspace-name-input"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError("");
            }}
            placeholder="e.g. Design, Study, Client X"
            autoFocus
            className="w-full rounded-lg bg-surface border border-outline-subtle px-3 py-2 font-body text-body-md text-on-surface placeholder:text-on-surface-variant/70 focus:border-outline-focus focus:ring-2 focus:ring-outline-focus/25 focus:outline-none"
          />
          {error && <p className="font-body text-body-sm text-red-600 dark:text-red-400">{error}</p>}
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="font-label text-label-sm text-on-surface-variant">Icon</span>
          <div className="grid grid-cols-8 gap-1.5">
            {WORKSPACE_ICONS.map((iconName) => {
              const selected = icon === iconName;
              return (
                <button
                  key={iconName}
                  type="button"
                  onClick={() => setIcon(iconName)}
                  aria-label={`Choose ${iconName} icon`}
                  aria-pressed={selected}
                  className={`w-9 h-9 rounded-lg inline-flex items-center justify-center transition-colors border ${
                    selected
                      ? "bg-surface-container-high border-outline-focus text-on-surface"
                      : "bg-surface border-outline-subtle/60 text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low"
                  }`}
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    {iconName}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="font-label text-label-sm text-on-surface-variant">Color</span>
          <div className="flex items-center gap-2.5">
            {WORKSPACE_COLORS.map((swatch) => {
              const selected = color === swatch;
              return (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setColor(swatch)}
                  aria-label={`Choose color ${swatch}`}
                  aria-pressed={selected}
                  className={`w-6 h-6 rounded-full transition-transform ${
                    selected ? "ring-2 ring-offset-2 ring-offset-surface-container ring-on-surface scale-110" : "hover:scale-105"
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg bg-surface border border-outline-subtle/70 px-3 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-7 h-7 rounded-md bg-surface-container-low border border-outline-subtle/60 flex items-center justify-center shrink-0 text-primary"
              aria-hidden="true"
            >
              <span className="material-symbols-outlined text-[16px]">
                shield_person
              </span>
            </span>
            <div className="flex flex-col min-w-0">
              <span className="font-label text-label-sm text-on-surface">
                Isolate cookies &amp; logins
              </span>
              <span className="font-body text-[11px] leading-4 text-on-surface-variant">
                Keep separate accounts and cookies in this workspace
              </span>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={isolatedSession}
            aria-label="Isolate cookies and logins"
            onClick={() => setIsolatedSession((v) => !v)}
            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
              isolatedSession
                ? "bg-primary border-primary"
                : "bg-surface-container-high border-outline-subtle"
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-3.5 w-3.5 rounded-full bg-on-primary shadow-sm transition-transform ${
                isolatedSession ? "translate-x-[18px]" : "translate-x-[2px]"
              }`}
            />
          </button>
        </div>

        {mode === "edit" && initialWorkspace?.isolatedSession && onClearWorkspaceSession && (
          <button
            type="button"
            onClick={() => setShowClearConfirm(true)}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-surface hover:bg-surface-container-low border border-outline-subtle/70 font-label text-label-sm text-on-surface-variant hover:text-on-surface transition-colors"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <span className="material-symbols-outlined text-[16px] shrink-0" aria-hidden="true">
                {sessionCleared ? "check_circle" : "delete_sweep"}
              </span>
              <span className="truncate">
                {sessionCleared ? "Cleared" : "Clear workspace cookies & logins"}
              </span>
            </span>
          </button>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg font-label text-label-md text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-1.5 rounded-lg bg-primary text-on-primary font-label text-label-md hover:opacity-90 transition-opacity"
          >
            {mode === "create" ? "Create" : "Save"}
          </button>
        </div>
      </form>

      <ConfirmDialog
        isOpen={showClearConfirm}
        title="Clear cookies & logins?"
        description={`This will sign you out of all accounts and remove stored cookies for "${initialWorkspace?.name ?? "this workspace"}".`}
        confirmLabel="Clear Data"
        cancelLabel="Cancel"
        destructive
        onCancel={() => setShowClearConfirm(false)}
        onConfirm={() => {
          setShowClearConfirm(false);
          void handleClearSession();
        }}
      />
    </div>
  );
}

export function WorkspaceModal(props: WorkspaceModalProps) {
  if (!props.isOpen) return null;
  const key = props.mode === "edit" ? props.initialWorkspace?.id ?? "edit" : "create";
  return <WorkspaceModalContent key={key} {...props} />;
}
