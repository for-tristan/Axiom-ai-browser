import { useEffect, useRef, useState } from "react";
import { AxiomAiIcon } from "../common/AxiomAiIcon";
import "./PdfViewer.css";

interface PdfViewerProps {
  /** Absolute local path of the PDF file to render. */
  pdfPath: string;
  /** Title shown in the viewer header (usually the file name). */
  title: string;
  /** Optional callback to open the AI assistant scoped to this PDF. */
  onAskAi?: (pdfPath: string, pdfTitle: string) => void;
}

/**
 * In-app PDF viewer. Renders the PDF with Chromium's built-in PDF viewer
 * (PDFium) inside an isolated <webview src="file://...">, so a PDF opened
 * from drag-and-drop or the Downloads list shows in its own browser tab
 * instead of a separate OS window. The <webview> is the same primitive the
 * browser uses for web pages, so it gets the same security defaults
 * (contextIsolation, no node integration, sandboxed).
 */
export function PdfViewer({ pdfPath, title, onAskAi }: PdfViewerProps) {
  const webviewRef = useRef<ElectronWebviewElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Format local path as a file:/// URL, preserving Windows drive letters
  // and encoding spaces / special characters (#, ?, &, etc.) per segment.
  const normalized = pdfPath.replace(/\\/g, "/");
  const encodedPath = normalized
    .split("/")
    .map((seg) => (/^[a-zA-Z]:$/.test(seg) ? seg : encodeURIComponent(seg)))
    .join("/");
  const fileUrl = encodedPath.startsWith("/")
    ? `file://${encodedPath}`
    : `file:///${encodedPath}`;

  useEffect(() => {
    const wv = webviewRef.current;
    if (!wv) return;
    setLoading(true);
    setError(null);

    const onLoadStop = () => setLoading(false);
    const onDidFail = (event: Event) => {
      // did-fail-load carries errorDescription on the event object.
      const desc = (event as unknown as { errorDescription?: string }).errorDescription;
      // Filter the noisy "ERR_BLOCKED_BY_CLIENT"/aborts that fire when the
      // built-in PDF viewer swaps in; only surface real load failures.
      if (desc && !/interrupted|aborted|blocked/i.test(desc)) {
        setError(desc);
      }
      setLoading(false);
    };
    const onIpcMessage = (event: Event) => {
      const ipcEvent = event as unknown as { channel?: string; args?: unknown[] };
      const channel = ipcEvent.channel;
      const payload = ipcEvent.args?.[0];
      if (channel === "axiom-devtools") {
        window.electronAPI?.toggleDevTools?.();
        return;
      }
      if (channel === "axiom-key" && payload && typeof payload === "object") {
        const k = payload as {
          key: string;
          ctrlKey: boolean;
          shiftKey: boolean;
          altKey: boolean;
        };
        window.dispatchEvent(
          new KeyboardEvent("keydown", { ...k, bubbles: true, cancelable: true }),
        );
      }
    };
    wv.addEventListener("did-stop-loading", onLoadStop);
    wv.addEventListener("did-fail-load", onDidFail);
    wv.addEventListener("ipc-message", onIpcMessage);
    return () => {
      wv.removeEventListener("did-stop-loading", onLoadStop);
      wv.removeEventListener("did-fail-load", onDidFail);
      wv.removeEventListener("ipc-message", onIpcMessage);
    };
  }, [fileUrl]);

  return (
    <div className="pdf-viewer-page">
      <header className="pdf-viewer-header">
        <div className="pdf-viewer-title">
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">picture_as_pdf</span>
          <span title={title}>{title}</span>
        </div>
        <div className="flex items-center gap-3 min-w-0 justify-end">
          <div className="pdf-viewer-path" title={pdfPath}>{pdfPath}</div>
          {onAskAi && (
            <button
              type="button"
              onClick={() => onAskAi(pdfPath, title)}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-on-primary font-label text-label-sm hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
            >
              <AxiomAiIcon size={15} className="shrink-0" />
              <span>Ask AI</span>
            </button>
          )}
        </div>
      </header>
      <div className="pdf-viewer-host">
        {error ? (
          <div className="pdf-viewer-error">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">warning</span>
            <p>{error}</p>
          </div>
        ) : (
          <webview
            ref={webviewRef}
            src={fileUrl}
            webpreferences="contextIsolation=yes,nodeIntegration=no,sandbox=yes"
            className="pdf-viewer-webview"
          />
        )}
        {loading && !error && (
          <div className="pdf-viewer-loading">
            <span className="tab-loading-ring" aria-hidden="true" />
            <p>Opening PDF…</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default PdfViewer;
