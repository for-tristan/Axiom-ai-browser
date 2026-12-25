import { useEffect, useRef, useState } from "react";
import type { Workspace } from "../../types/browser";
import { ConfirmDialog } from "../ui/ConfirmDialog";

interface WorkspaceSwitcherProps {
  workspaces: Workspace[];
  activeWorkspace: Workspace;
  tabCountByWorkspace: Record<string, number>;
  compact?: boolean;
  fullWidth?: boolean;
  inlineStrip?: boolean;
  align?: "left" | "right";
  onSelectWorkspace: (id: string) => void;
  onCreateWorkspace: () => void;
  onEditWorkspace: (workspace: Workspace) => void;
  onDeleteWorkspace: (workspace: Workspace) => void;
  onDropTabToWorkspace?: (tabId: number, workspaceId: string) => void;
}

export function WorkspaceSwitcher({
  workspaces,
  activeWorkspace,
  tabCountByWorkspace,
  compact = false,
  fullWidth = false,
  inlineStrip = false,
  align = "left",
  onSelectWorkspace,
  onCreateWorkspace,
  onEditWorkspace,
  onDeleteWorkspace,
  onDropTabToWorkspace,
}: WorkspaceSwitcherProps) {
  const [open, setOpen] = useState(false);
  const [dragOverWsId, setDragOverWsId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Workspace | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
      }
    };
    const onBlur = () => setOpen(false);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("blur", onBlur);
    };
  }, [open]);

  const canDelete = workspaces.length > 1;
  const otherWorkspaces = workspaces.filter((ws) => ws.id !== activeWorkspace.id);

  return (
    <div
      ref={containerRef}
      className={`relative flex items-center gap-1 ${fullWidth && !compact ? "w-full" : "shrink-0"}`}
    >
      {compact ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          title={`Workspace: ${activeWorkspace.name}`}
          aria-label={`Switch workspace (current: ${activeWorkspace.name})`}
          aria-expanded={open}
          className="tactile-press w-8 h-8 rounded-md inline-flex items-center justify-center bg-surface-container-low/80 hover:bg-surface-container border border-outline-subtle/70 transition-colors"
          style={{ color: activeWorkspace.color }}
        >
          <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
            {activeWorkspace.icon}
          </span>
        </button>
      ) : fullWidth ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={`Switch workspace (current: ${activeWorkspace.name})`}
          aria-expanded={open}
          className="tactile-press w-full h-9 px-3 rounded-lg bg-surface-container/75 hover:bg-surface-container border border-outline-subtle/80 flex items-center justify-between text-on-surface transition-colors"
        >
          <span className="flex items-center gap-2 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: activeWorkspace.color }}
              aria-hidden="true"
            />
            <span className="font-label text-label-sm truncate">{activeWorkspace.name}</span>
          </span>
          <span
            className={`material-symbols-outlined text-[16px] text-on-surface-variant shrink-0 transition-transform duration-150 ${
              open ? "rotate-180" : ""
            }`}
            aria-hidden="true"
          >
            expand_more
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={`Switch workspace (current: ${activeWorkspace.name})`}
          aria-expanded={open}
          className="h-[28px] max-w-[160px] px-2.5 rounded-md inline-flex items-center gap-1.5 bg-surface-container-low/80 hover:bg-surface-container border border-outline-subtle/70 text-on-surface transition-colors"
        >
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: activeWorkspace.color }}
            aria-hidden="true"
          />
          <span
            className="material-symbols-outlined text-[15px] shrink-0"
            style={{ color: activeWorkspace.color }}
            aria-hidden="true"
          >
            {activeWorkspace.icon}
          </span>
          <span className="font-label text-label-sm truncate">{activeWorkspace.name}</span>
          <span className="material-symbols-outlined text-[14px] text-on-surface-variant shrink-0" aria-hidden="true">
            expand_more
          </span>
        </button>
      )}

      {inlineStrip && !compact && !fullWidth && (
        <div className="flex items-center gap-0.5" aria-label="Quick switch workspace">
          {otherWorkspaces.map((ws) => {
            const count = tabCountByWorkspace[ws.id] ?? 0;
            const isDragOver = dragOverWsId === ws.id;
            return (
              <button
                key={ws.id}
                type="button"
                title={`${ws.name} (${count} ${count === 1 ? "tab" : "tabs"})`}
                aria-label={`Switch to ${ws.name} workspace`}
                onClick={() => onSelectWorkspace(ws.id)}
                onDragOver={(e) => {
                  if (!onDropTabToWorkspace) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (dragOverWsId !== ws.id) setDragOverWsId(ws.id);
                }}
                onDragLeave={() => {
                  if (dragOverWsId === ws.id) setDragOverWsId(null);
                }}
                onDrop={(e) => {
                  if (!onDropTabToWorkspace) return;
                  e.preventDefault();
                  setDragOverWsId(null);
                  const sourceId =
                    Number(e.dataTransfer.getData("application/x-axiom-tab-id")) ||
                    Number(e.dataTransfer.getData("text/plain"));
                  if (Number.isFinite(sourceId) && sourceId > 0) onDropTabToWorkspace(sourceId, ws.id);
                }}
                className={`w-[26px] h-[26px] rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-all ${
                  isDragOver ? "scale-105 bg-surface-container text-on-surface" : ""
                }`}
                style={
                  isDragOver
                    ? { boxShadow: `0 0 0 2px ${ws.color}`, color: ws.color }
                    : undefined
                }
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  {ws.icon}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={onCreateWorkspace}
            title="New workspace"
            aria-label="New workspace"
            className="w-[24px] h-[24px] rounded-md inline-flex items-center justify-center text-on-surface-variant/80 hover:text-on-surface hover:bg-surface-container transition-colors"
          >
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
              add
            </span>
          </button>
        </div>
      )}

      {open && (
        <div
          role="menu"
          aria-label="Workspaces"
          className={`aether-menu-panel ${
            fullWidth && !compact ? "!w-full min-w-[220px]" : "!w-[260px]"
          } absolute top-full mt-1.5 z-50 rounded-xl p-1.5 flex flex-col gap-1 ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          <div className="flex items-center justify-between px-2 py-1">
            <span className="font-label text-label-sm text-on-surface-variant">Workspaces</span>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onCreateWorkspace();
              }}
              title="New workspace"
              aria-label="New workspace"
              className="w-6 h-6 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                add
              </span>
            </button>
          </div>

          <div className="flex flex-col gap-0.5 max-h-[280px] overflow-y-auto">
            {workspaces.map((ws) => {
              const isActive = ws.id === activeWorkspace.id;
              const count = tabCountByWorkspace[ws.id] ?? 0;
              return (
                <div
                  key={ws.id}
                  role="none"
                  className={`group flex items-center gap-1 px-1.5 py-1 rounded-lg transition-colors ${
                    isActive
                      ? "bg-surface-container-high text-on-surface"
                      : "text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface"
                  }`}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false);
                      onSelectWorkspace(ws.id);
                    }}
                    className="flex-1 min-w-0 flex items-center gap-2 px-0.5 py-0.5 text-left rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span
                      className="w-6 h-6 rounded-md flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `${ws.color}22`, color: ws.color }}
                    >
                      <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                        {ws.icon}
                      </span>
                    </span>
                    <span className="font-label text-label-sm truncate flex-1 flex items-center gap-1 min-w-0">
                      <span className="truncate">{ws.name}</span>
                      {ws.isolatedSession && (
                        <span
                          className="material-symbols-outlined text-[13px] text-on-surface-variant/80 shrink-0"
                          title="Isolated session"
                          aria-label="Isolated session"
                        >
                          shield_person
                        </span>
                      )}
                    </span>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <span className="font-label text-[11px] text-on-surface-variant tabular-nums px-1 group-hover:hidden group-focus-within:hidden">
                      {count}
                    </span>
                    <button
                      type="button"
                      title="Edit workspace"
                      aria-label={`Edit ${ws.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpen(false);
                        onEditWorkspace(ws);
                      }}
                      className="hidden group-hover:inline-flex group-focus-within:inline-flex w-6 h-6 rounded-md items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                        edit
                      </span>
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        title="Delete workspace"
                        aria-label={`Delete ${ws.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpen(false);
                          setPendingDelete(ws);
                        }}
                        className="hidden group-hover:inline-flex group-focus-within:inline-flex w-6 h-6 rounded-md items-center justify-center text-on-surface-variant hover:text-red-600 dark:hover:text-red-400 hover:bg-surface-container transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          delete
                        </span>
                      </button>
                    )}
                    {isActive && (
                      <span
                        className="w-1.5 h-1.5 rounded-full ml-0.5 shrink-0"
                        style={{ backgroundColor: ws.color }}
                        aria-hidden="true"
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="h-px bg-outline-subtle/60 my-0.5" />

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onCreateWorkspace();
            }}
            className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low transition-colors font-label text-label-sm"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              add
            </span>
            <span>New Workspace</span>
          </button>
        </div>
      )}

      <ConfirmDialog
        isOpen={pendingDelete !== null}
        title={pendingDelete ? `Delete "${pendingDelete.name}"?` : "Delete workspace?"}
        description="This workspace will be removed. Its open tabs and folders will be moved to the fallback workspace."
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) {
            onDeleteWorkspace(pendingDelete);
          }
          setPendingDelete(null);
        }}
      />
    </div>
  );
}
