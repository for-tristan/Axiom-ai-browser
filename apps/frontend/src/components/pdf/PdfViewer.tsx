import { useEffect, useRef, useState } from "react";
import "./PdfViewer.css";

interface PdfViewerProps {
  /** Absolute local path of the PDF file to render. */
  pdfPath: string;
  /** Title shown in the viewer header (usually the file name). */
  title: string;
}

/**
 * In-app PDF viewer. Renders the PDF with Chromium's built-in PDF viewer
 * (PDFium) inside an isolated <webview src="file://...">, so a PDF opened
 * from drag-and-drop or the Downloads list shows in its own browser tab
 * instead of a separate OS window. The <webview> is the same primitive the
 * browser uses for web pages, so it gets the same security defaults
 * (contextIsolation, no node integration, sandboxed).
 */
export function PdfViewer({ pdfPath, title }: PdfViewerProps) {
  const webviewRef = useRef<ElectronWebviewElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // file:// URL of the PDF. encodeURIComponent on each segment keeps spaces,
  // '#', '?', and other special chars in the path from breaking the URL while
  // preserving Windows drive letters (e.g. "C:").
  const fileUrl = `file://${pdfPath
    .replace(/\\/g, "/")
    .split("/")
    .map((seg) => (/^[a-zA-Z]:$/.test(seg) ? seg : encodeURIComponent(seg)))
    .join("/")}`;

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
    wv.addEventListener("did-stop-loading", onLoadStop);
    wv.addEventListener("did-fail-load", onDidFail);
    return () => {
      wv.removeEventListener("did-stop-loading", onLoadStop);
      wv.removeEventListener("did-fail-load", onDidFail);
    };
  }, [fileUrl]);

  return (
    <div className="pdf-viewer-page">
      <header className="pdf-viewer-header">
        <div className="pdf-viewer-title">
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">picture_as_pdf</span>
          <span title={title}>{title}</span>
        </div>
        <div className="pdf-viewer-path" title={pdfPath}>{pdfPath}</div>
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
