import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AxiomAiIcon } from "../common/AxiomAiIcon";

export interface WebviewMenuState {
  x: number;
  y: number;
  localX: number;
  localY: number;
  webContentsId: number;
  linkURL: string;
  srcURL: string;
  mediaType: string;
  selectionText: string;
  pageURL: string;
}

export interface WebviewContextMenuProps {
  menu: WebviewMenuState | null;
  canGoBack: boolean;
  canGoForward: boolean;
  onClose: () => void;
  onOpenLinkNewTab: (url: string) => void;
  onPeekLink?: (url: string) => void;
  onOpenLinkSplit: (url: string) => void;
  onCopyCleanLink: (cleanUrl: string) => void;
  onCopyMarkdown?: (markdown: string) => void;
  onAskAI: (prompt: string) => void;
  onSearchText: (text: string) => void;
  onCopyText: (text: string) => void;
  onCopyImage: (wcId: number, localX: number, localY: number) => void;
  onSaveImage: (wcId: number, url: string) => void;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onReadingMode: () => void;
  onInspect: (wcId: number, localX: number, localY: number) => void;
}

const TRACKING_PARAMS = new Set([
  "fbclid",
  "gclid",
  "mc_cid",
  "mc_eid",
  "igshid",
  "si",
]);

function sanitizeUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    const toDelete: string[] = [];
    parsed.searchParams.forEach((_value, key) => {
      const lower = key.toLowerCase();
      if (lower.startsWith("utm_") || TRACKING_PARAMS.has(lower)) {
        toDelete.push(key);
      }
    });
    for (const key of toDelete) {
      parsed.searchParams.delete(key);
    }
    return parsed.toString();
  } catch {
    return raw;
  }
}

function hostnameOf(raw: string): string {
  try {
    return new URL(raw).hostname.replace(/^www\./, "");
  } catch {
    return raw;
  }
}

function truncateText(text: string, maxLength = 26): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 1)}…`;
}

const VIEWPORT_MARGIN = 8;

interface MenuItemProps {
  icon: string;
  label: string;
  disabled?: boolean;
  accent?: boolean;
  onClick: () => void;
}

function MenuItem({ icon, label, disabled, accent, onClick }: MenuItemProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`aether-menu-item w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-[13px] transition-colors ${
        disabled
          ? "opacity-40 cursor-not-allowed"
          : "cursor-pointer hover:bg-surface-container-high"
      } ${accent ? "text-primary" : "text-on-surface"}`}
    >
      {icon === "axiom-ai" ? (
        <AxiomAiIcon size={16} className="shrink-0" />
      ) : (
        <span className="material-symbols-outlined text-[16px] leading-none shrink-0 text-on-surface-variant">
          {icon}
        </span>
      )}
      <span className="truncate">{label}</span>
    </button>
  );
}

export function WebviewContextMenu({
  menu,
  canGoBack,
  canGoForward,
  onClose,
  onOpenLinkNewTab,
  onPeekLink,
  onOpenLinkSplit,
  onCopyCleanLink,
  onCopyMarkdown,
  onAskAI,
  onSearchText,
  onCopyText,
  onCopyImage,
  onSaveImage,
  onBack,
  onForward,
  onReload,
  onReadingMode,
  onInspect,
}: WebviewContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ left: number; top: number }>({
    left: -9999,
    top: -9999,
  });

  useEffect(() => {
    if (!menu) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    const handleBlur = () => {
      onClose();
    };

    window.addEventListener("mousedown", handleMouseDown, true);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("blur", handleBlur);
    return () => {
      window.removeEventListener("mousedown", handleMouseDown, true);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("blur", handleBlur);
    };
  }, [menu, onClose]);

  useLayoutEffect(() => {
    if (!menu || !menuRef.current) return;
    const rect = menuRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = menu.x;
    let top = menu.y;

    if (left + rect.width > vw - VIEWPORT_MARGIN) {
      left = Math.max(VIEWPORT_MARGIN, vw - rect.width - VIEWPORT_MARGIN);
    }
    if (top + rect.height > vh - VIEWPORT_MARGIN) {
      top = Math.max(VIEWPORT_MARGIN, vh - rect.height - VIEWPORT_MARGIN);
    }

    setCoords({ left, top });
  }, [menu]);

  if (!menu) return null;

  const hasLink = Boolean(menu.linkURL);
  const hasSelection = Boolean(menu.selectionText && menu.selectionText.trim());
  const hasImage = menu.mediaType === "image" && Boolean(menu.srcURL);

  const runAndClose = (fn: () => void) => () => {
    fn();
    onClose();
  };

  return (
    <>
      <div
        className="fixed inset-0 z-40"
        onMouseDown={onClose}
        onContextMenu={(e) => {
          e.preventDefault();
          onClose();
        }}
      />
      <div
        ref={menuRef}
        role="menu"
        style={{ left: `${coords.left}px`, top: `${coords.top}px` }}
        className="fixed z-50 aether-menu-panel rounded-xl py-1.5 min-w-[216px] max-w-[280px] select-none"
      >
      {hasLink && (
        <>
          <MenuItem
            icon="open_in_new"
            label="Open Link in New Tab"
            onClick={runAndClose(() => onOpenLinkNewTab(menu.linkURL))}
          />
          {onPeekLink && /^https?:\/\//i.test(menu.linkURL) && (
            <MenuItem
              icon="preview"
              label="Peek Link"
              onClick={runAndClose(() => onPeekLink(menu.linkURL))}
            />
          )}
          <MenuItem
            icon="vertical_split"
            label="Open in Split View"
            onClick={runAndClose(() => onOpenLinkSplit(menu.linkURL))}
          />
          <MenuItem
            icon="link"
            label="Copy Clean Link"
            onClick={runAndClose(() => onCopyCleanLink(sanitizeUrl(menu.linkURL)))}
          />
          {onCopyMarkdown && (
            <MenuItem
              icon="format_quote"
              label="Copy as Markdown"
              onClick={runAndClose(() => {
                const cleanUrl = sanitizeUrl(menu.linkURL);
                onCopyMarkdown(`[${hostnameOf(cleanUrl)}](${cleanUrl})`);
              })}
            />
          )}
          <MenuItem
            icon="axiom-ai"
            label="Ask AI about link"
            accent
            onClick={runAndClose(() =>
              onAskAI(`Tell me about this link: ${sanitizeUrl(menu.linkURL)}`),
            )}
          />
          <div className="aether-menu-divider my-1" />
        </>
      )}

      {hasSelection && (
        <>
          <MenuItem
            icon="content_copy"
            label="Copy"
            onClick={runAndClose(() => onCopyText(menu.selectionText))}
          />
          {onCopyMarkdown && (
            <MenuItem
              icon="format_quote"
              label="Copy as Markdown"
              onClick={runAndClose(() => {
                const cleanPageUrl = sanitizeUrl(menu.pageURL);
                onCopyMarkdown(
                  `> "${menu.selectionText}"\n— [${hostnameOf(cleanPageUrl)}](${cleanPageUrl})`,
                );
              })}
            />
          )}
          <MenuItem
            icon="search"
            label={`Search "${truncateText(menu.selectionText)}"`}
            onClick={runAndClose(() => onSearchText(menu.selectionText))}
          />
          <MenuItem
            icon="lightbulb"
            label="Explain with AI"
            accent
            onClick={runAndClose(() =>
              onAskAI(`Explain this clearly:\n\n"${menu.selectionText}"`),
            )}
          />
          <MenuItem
            icon="translate"
            label="Translate with AI"
            accent
            onClick={runAndClose(() =>
              onAskAI(`Translate this to English:\n\n"${menu.selectionText}"`),
            )}
          />
          <div className="aether-menu-divider my-1" />
        </>
      )}

      {hasImage && (
        <>
          <MenuItem
            icon="content_copy"
            label="Copy Image"
            onClick={runAndClose(() =>
              onCopyImage(menu.webContentsId, menu.localX, menu.localY),
            )}
          />
          <MenuItem
            icon="download"
            label="Save Image As…"
            onClick={runAndClose(() => onSaveImage(menu.webContentsId, menu.srcURL))}
          />
          <MenuItem
            icon="axiom-ai"
            label="Ask AI about image"
            accent
            onClick={runAndClose(() =>
              onAskAI(`Describe and analyze this image URL: ${menu.srcURL}`),
            )}
          />
          <div className="aether-menu-divider my-1" />
        </>
      )}

      <MenuItem
        icon="arrow_back"
        label="Back"
        disabled={!canGoBack}
        onClick={runAndClose(onBack)}
      />
      <MenuItem
        icon="arrow_forward"
        label="Forward"
        disabled={!canGoForward}
        onClick={runAndClose(onForward)}
      />
      <MenuItem
        icon="refresh"
        label="Reload"
        onClick={runAndClose(onReload)}
      />
      <MenuItem
        icon="menu_book"
        label="Reading Mode"
        onClick={runAndClose(onReadingMode)}
      />

      <div className="aether-menu-divider my-1" />

      <MenuItem
        icon="code"
        label="Inspect Element"
        onClick={runAndClose(() =>
          onInspect(menu.webContentsId, menu.localX, menu.localY),
        )}
      />
      </div>
    </>
  );
}
