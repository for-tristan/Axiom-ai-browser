import React, { useEffect, useRef } from 'react';
import { AxiomAiIcon } from './AxiomAiIcon';

export interface SiteInfoPopoverProps {
  isOpen: boolean;
  url: string;
  isIncognito?: boolean;
  isIsolatedWorkspace?: boolean;
  workspaceName?: string;
  zoomLevel?: number;
  onResetZoom?: () => void;
  onClearWorkspaceSession?: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

function getHostname(rawUrl: string): string {
  if (!rawUrl) return 'New tab';
  if (rawUrl.startsWith('axiom://')) return rawUrl;
  try {
    return new URL(rawUrl).hostname || rawUrl;
  } catch {
    return rawUrl;
  }
}

export const SiteInfoPopover: React.FC<SiteInfoPopoverProps> = ({
  isOpen,
  url,
  isIncognito = false,
  isIsolatedWorkspace = false,
  workspaceName,
  zoomLevel,
  onResetZoom,
  onClearWorkspaceSession,
  onOpenSettings,
  onClose,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleWindowBlur = () => onClose();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isHttps = url.startsWith('https://');
  const isInternal = !url || url.startsWith('axiom://');
  const hostname = getHostname(url);

  const statusIcon = isHttps ? 'lock' : isInternal ? 'axiom-ai' : 'warning';
  const statusColor = isHttps
    ? 'text-emerald-600 dark:text-emerald-400'
    : isInternal
      ? 'text-primary'
      : 'text-amber-600 dark:text-amber-400';
  const statusLabel = isHttps
    ? 'Connection is secure (HTTPS)'
    : isInternal
      ? 'Axiom internal page'
      : 'Not secure (HTTP)';

  const sessionLabel = isIncognito
    ? 'Private Window'
    : isIsolatedWorkspace
      ? `Isolated Workspace (${workspaceName || 'Workspace'})`
      : 'Shared Session';
  const sessionIcon = isIncognito
    ? 'visibility_off'
    : isIsolatedWorkspace
      ? 'shield_person'
      : 'public';

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Site information"
      className="aether-menu-panel absolute left-0 top-full mt-2 z-50 rounded-xl p-3 !w-[272px] flex flex-col gap-2.5"
    >
      {/* Connection status + hostname */}
      <div className="flex items-start gap-2.5 min-w-0">
        {statusIcon === 'axiom-ai' ? (
          <AxiomAiIcon size={18} className={`shrink-0 mt-0.5 ${statusColor}`} />
        ) : (
          <span
            className={`material-symbols-outlined text-[18px] shrink-0 mt-0.5 ${statusColor}`}
            aria-hidden="true"
          >
            {statusIcon}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="font-body text-body-sm font-medium text-on-surface leading-snug">
            {statusLabel}
          </div>
          <div className="font-mono text-[11px] text-on-surface-variant truncate mt-0.5">
            {hostname}
          </div>
        </div>
      </div>

      {/* Active session badge */}
      <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface-container border border-outline-subtle/80 text-on-surface-variant">
        <span
          className={`material-symbols-outlined text-[15px] shrink-0 ${
            isIncognito || isIsolatedWorkspace ? 'text-primary' : 'text-on-surface-variant'
          }`}
          aria-hidden="true"
        >
          {sessionIcon}
        </span>
        <span className="font-label text-label-sm truncate">{sessionLabel}</span>
      </div>

      {/* Zoom row when non-default */}
      {Boolean(zoomLevel && zoomLevel !== 100) && (
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-surface-container/60 border border-outline-subtle/60">
          <span className="font-body text-body-sm text-on-surface-variant">
            Zoom <span className="font-mono text-on-surface tabular-nums">{zoomLevel}%</span>
          </span>
          {onResetZoom && (
            <button
              type="button"
              onClick={() => {
                onResetZoom();
                onClose();
              }}
              className="font-label text-label-sm text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus rounded px-1"
            >
              Reset
            </button>
          )}
        </div>
      )}

      <div className="aether-menu-divider" role="separator" />

      {/* Actions */}
      <div className="flex flex-col gap-0.5">
        {isIsolatedWorkspace && onClearWorkspaceSession && (
          <button
            type="button"
            onClick={() => {
              onClearWorkspaceSession();
              onClose();
            }}
            className="aether-menu-item w-full px-2.5 py-1.5 rounded-md flex items-center gap-2.5 text-left text-on-surface-variant hover:text-red-600 dark:hover:text-red-400"
          >
            <span className="material-symbols-outlined text-[16px] shrink-0" aria-hidden="true">
              delete_sweep
            </span>
            <span className="font-body text-body-sm">Clear workspace data</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onClose();
          }}
          className="aether-menu-item w-full px-2.5 py-1.5 rounded-md flex items-center gap-2.5 text-left text-on-surface-variant"
        >
          <span className="material-symbols-outlined text-[16px] shrink-0" aria-hidden="true">
            settings
          </span>
          <span className="font-body text-body-sm">Browser settings</span>
        </button>
      </div>
    </div>
  );
};
