import { useEffect, useRef, useState } from "react";
import { AxiomAiIcon } from "../common/AxiomAiIcon";
import { SiteFavicon } from "../common/SiteFavicon";

export interface LinkPeekModalProps {
  url: string;
  initialTitle?: string;
  partition?: string;
  onClose: () => void;
  onExpandToTab: (url: string, title?: string) => void;
  onOpenInSplit: (url: string, title?: string) => void;
  onAskAi?: (url: string, title?: string) => void;
  onCopyUrl?: (url: string) => void;
}

function isHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function hostnameOf(raw: string): string {
  try {
    return new URL(raw).hostname.replace(/^www\./, "");
  } catch {
    return raw;
  }
}

interface WebviewNavigateEvent extends Event {
  url?: string;
}

interface WebviewTitleEvent extends Event {
  title?: string;
}

interface WebviewFaviconEvent extends Event {
  favicons?: string[];
}

interface WebviewIpcEvent extends Event {
  channel?: string;
  args?: unknown[];
}

export function LinkPeekModal({
  url,
  initialTitle,
  partition,
  onClose,
  onExpandToTab,
  onOpenInSplit,
  onAskAi,
  onCopyUrl,
}: LinkPeekModalProps) {
  const webviewRef = useRef<ElectronWebviewElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const [currentUrl, setCurrentUrl] = useState<string>(url);
  const [currentTitle, setCurrentTitle] = useState<string>(initialTitle?.trim() || "");
  const [favicon, setFavicon] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState<boolean>(true);
  const [canGoBack, setCanGoBack] = useState<boolean>(false);
  const [canGoForward, setCanGoForward] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  // Sync navigation state & events once per mount (caller keys by peekLink.id).
  useEffect(() => {
    const wv = webviewRef.current;
    if (!wv) return;

    const syncHistory = () => {
      try {
        setCanGoBack(Boolean(wv.canGoBack()));
        setCanGoForward(Boolean(wv.canGoForward()));
      } catch {
        // Webview may not be ready yet.
      }
    };

    const handleStartLoading = () => {
      setLoading(true);
    };

    const handleStopLoading = () => {
      setLoading(false);
      syncHistory();
    };

    const handleNavigate = (event: Event) => {
      const nextUrl = (event as WebviewNavigateEvent).url;
      if (typeof nextUrl === "string" && isHttpUrl(nextUrl)) {
        setCurrentUrl(nextUrl);
      }
      syncHistory();
    };

    const handleTitleUpdated = (event: Event) => {
      const nextTitle = (event as WebviewTitleEvent).title;
      if (typeof nextTitle === "string") {
        setCurrentTitle(nextTitle.trim());
      }
    };

    const handleFaviconUpdated = (event: Event) => {
      const favicons = (event as WebviewFaviconEvent).favicons;
      if (Array.isArray(favicons) && typeof favicons[0] === "string" && favicons[0]) {
        setFavicon(favicons[0]);
      }
    };

    const handleIpcMessage = (event: Event) => {
      const ipcEvent = event as WebviewIpcEvent;
      if (ipcEvent.channel !== "axiom-key") return;
      const payload = ipcEvent.args?.[0] as { key?: string } | undefined;
      if (payload?.key === "Escape") {
        onCloseRef.current();
      }
    };

    wv.addEventListener("did-start-loading", handleStartLoading);
    wv.addEventListener("did-stop-loading", handleStopLoading);
    wv.addEventListener("did-navigate", handleNavigate);
    wv.addEventListener("did-navigate-in-page", handleNavigate);
    wv.addEventListener("page-title-updated", handleTitleUpdated);
    wv.addEventListener("page-favicon-updated", handleFaviconUpdated);
    wv.addEventListener("ipc-message", handleIpcMessage);

    return () => {
      wv.removeEventListener("did-start-loading", handleStartLoading);
      wv.removeEventListener("did-stop-loading", handleStopLoading);
      wv.removeEventListener("did-navigate", handleNavigate);
      wv.removeEventListener("did-navigate-in-page", handleNavigate);
      wv.removeEventListener("page-title-updated", handleTitleUpdated);
      wv.removeEventListener("page-favicon-updated", handleFaviconUpdated);
      wv.removeEventListener("ipc-message", handleIpcMessage);
    };
  }, []);

  // Host-side Escape handling.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleGoBack = () => {
    try {
      const wv = webviewRef.current;
      if (wv && wv.canGoBack()) wv.goBack();
    } catch {
      // ignore if webview is not ready
    }
  };

  const handleGoForward = () => {
    try {
      const wv = webviewRef.current;
      if (wv && wv.canGoForward()) wv.goForward();
    } catch {
      // ignore if webview is not ready
    }
  };

  const handleReloadOrStop = () => {
    try {
      const wv = webviewRef.current;
      if (!wv) return;
      if (loading) wv.stop();
      else wv.reload();
    } catch {
      // ignore if webview is not ready
    }
  };

  const handleCopyUrl = () => {
    try {
      if (onCopyUrl) {
        onCopyUrl(currentUrl);
      } else if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(currentUrl);
      }
    } catch {
      // ignore clipboard errors
    }
    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopied(false);
    }, 1500);
  };

  const domain = hostnameOf(currentUrl);
  const displayTitle = currentTitle || domain;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Link preview"
        className="peek-modal-enter w-[min(92vw,1040px)] h-[min(86vh,760px)] flex flex-col rounded-2xl border border-outline-subtle shadow-2xl bg-surface-container-low overflow-hidden"
      >
        {/* Header Bar */}
        <header className="h-11 shrink-0 relative flex items-center gap-2 px-3 bg-surface-container-low border-b border-outline-subtle select-none">
          {/* Left Navigation */}
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={handleGoBack}
              disabled={!canGoBack}
              aria-label="Back"
              title="Back"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface disabled:opacity-35 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[17px] leading-none">
                arrow_back
              </span>
            </button>
            <button
              type="button"
              onClick={handleGoForward}
              disabled={!canGoForward}
              aria-label="Forward"
              title="Forward"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface disabled:opacity-35 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[17px] leading-none">
                arrow_forward
              </span>
            </button>
            <button
              type="button"
              onClick={handleReloadOrStop}
              aria-label={loading ? "Stop loading" : "Reload"}
              title={loading ? "Stop loading" : "Reload"}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[17px] leading-none">
                {loading ? "close" : "refresh"}
              </span>
            </button>
          </div>

          {/* Center Title / Domain Pill */}
          <div className="flex-1 min-w-0 flex justify-center px-1">
            <button
              type="button"
              onClick={handleCopyUrl}
              title={copied ? "Copied URL" : `Copy URL: ${currentUrl}`}
              className="max-w-full min-w-0 h-7 px-2.5 rounded-lg flex items-center gap-2 bg-surface-container hover:bg-surface-container-high border border-outline-subtle/70 text-left transition-colors cursor-pointer"
            >
              <SiteFavicon
                url={currentUrl}
                favicon={favicon}
                className="w-3.5 h-3.5 rounded-sm object-contain shrink-0"
                iconClassName="text-[14px] leading-none text-on-surface-variant shrink-0"
              />
              <span className="text-[12.5px] font-medium text-on-surface truncate">
                {displayTitle}
              </span>
              {currentTitle && currentTitle !== domain && (
                <span className="text-[11.5px] text-on-surface-variant/75 truncate shrink-0 hidden sm:inline">
                  {domain}
                </span>
              )}
              {copied && (
                <span className="material-symbols-outlined text-[14px] leading-none text-primary shrink-0">
                  check
                </span>
              )}
            </button>
          </div>

          {/* Right Actions */}
          <div className="flex items-center gap-1.5 shrink-0">
            {onAskAi && (
              <button
                type="button"
                onClick={() => onAskAi(currentUrl, currentTitle || undefined)}
                title="Ask AI about this page"
                className="h-7 px-2.5 rounded-lg flex items-center gap-1.5 text-[12px] font-medium text-primary hover:bg-surface-container-high transition-colors cursor-pointer"
              >
                <AxiomAiIcon size={14} className="shrink-0" />
                <span className="hidden md:inline">Ask AI</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenInSplit(currentUrl, currentTitle || undefined)}
              title="Open in Split View"
              className="h-7 px-2.5 rounded-lg flex items-center gap-1.5 text-[12px] font-medium text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px] leading-none">
                vertical_split
              </span>
              <span className="hidden md:inline">Split View</span>
            </button>
            <button
              type="button"
              onClick={() => onExpandToTab(currentUrl, currentTitle || undefined)}
              title="Open in New Tab"
              className="h-7 px-2.5 rounded-lg flex items-center gap-1.5 text-[12px] font-medium bg-primary text-on-primary hover:opacity-90 transition-opacity cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px] leading-none">
                open_in_new
              </span>
              <span className="hidden sm:inline">Open Tab</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              title="Close"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px] leading-none">
                close
              </span>
            </button>
          </div>

          {/* Loading Progress Bar */}
          {loading && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden bg-transparent">
              <div className="h-full w-1/3 loading-sweep-bar" />
            </div>
          )}
        </header>

        {/* Preview Body */}
        <div className="flex-1 min-h-0 relative bg-surface">
          {isHttpUrl(url) ? (
            <webview
              ref={webviewRef}
              src={url}
              partition={partition}
              webpreferences="contextIsolation=yes,nodeIntegration=no,sandbox=yes"
              className="flex-1 w-full h-full bg-surface"
            />
          ) : (
            <div className="flex items-center justify-center h-full text-sm text-on-surface-variant">
              Only http and https links can be previewed.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default LinkPeekModal;
