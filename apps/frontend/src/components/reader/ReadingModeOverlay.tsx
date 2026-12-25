import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AxiomAiIcon } from "../common/AxiomAiIcon";

export interface ReaderBlock {
  type: "h2" | "h3" | "p" | "blockquote" | "pre" | "li";
  text: string;
}

export interface ReaderArticle {
  title: string;
  siteName?: string;
  byline?: string;
  url: string;
  blocks: ReaderBlock[];
}

export interface ReadingModeOverlayProps {
  article: ReaderArticle | null;
  onClose: () => void;
  onSummarize: () => void;
  onSaveClip?: (quote: string, title: string, url: string) => void;
  onAskSelection?: (text: string) => void;
}

type ReaderTheme = "dark" | "light" | "sepia";

const MIN_FONT_SIZE = 15;
const MAX_FONT_SIZE = 24;
const DEFAULT_FONT_SIZE = 18;
const READER_THEME_STORAGE_KEY = "axiom-reader-theme";
const READER_FONT_SIZE_STORAGE_KEY = "axiom-reader-font-size";

const THEME_STYLES: Record<
  ReaderTheme,
  {
    container: string;
    toolbar: string;
    muted: string;
    border: string;
    blockquote: string;
    pre: string;
    pillActive: string;
    pillIdle: string;
  }
> = {
  dark: {
    container: "bg-[#121316] text-[#e6e7ea]",
    toolbar: "bg-[#121316]/90 border-white/10 text-[#e6e7ea]",
    muted: "text-[#9ca3af]",
    border: "border-white/10",
    blockquote: "border-white/25 text-[#c9cdd4]",
    pre: "bg-white/5 border border-white/10 text-[#e6e7ea]",
    pillActive: "bg-white/15 text-white",
    pillIdle: "text-[#9ca3af] hover:bg-white/10 hover:text-[#e6e7ea]",
  },
  light: {
    container: "bg-[#fafaf8] text-[#1f2328]",
    toolbar: "bg-[#fafaf8]/90 border-black/10 text-[#1f2328]",
    muted: "text-[#5c6470]",
    border: "border-black/10",
    blockquote: "border-black/25 text-[#3e444c]",
    pre: "bg-black/[0.04] border border-black/10 text-[#1f2328]",
    pillActive: "bg-black/10 text-[#111315]",
    pillIdle: "text-[#5c6470] hover:bg-black/5 hover:text-[#1f2328]",
  },
  sepia: {
    container: "bg-[#f4ecd8] text-[#3b3126]",
    toolbar: "bg-[#f4ecd8]/90 border-[#3b3126]/15 text-[#3b3126]",
    muted: "text-[#6f5e4b]",
    border: "border-[#3b3126]/15",
    blockquote: "border-[#8c7355]/50 text-[#524334]",
    pre: "bg-[#3b3126]/[0.06] border border-[#3b3126]/15 text-[#3b3126]",
    pillActive: "bg-[#3b3126]/15 text-[#2a2219]",
    pillIdle: "text-[#6f5e4b] hover:bg-[#3b3126]/10 hover:text-[#3b3126]",
  },
};

function getInitialTheme(): ReaderTheme {
  try {
    const stored = window.localStorage.getItem(READER_THEME_STORAGE_KEY);
    if (stored === "dark" || stored === "light" || stored === "sepia") {
      return stored;
    }
  } catch {
    // Ignore storage access errors
  }
  if (typeof document === "undefined") return "dark";
  return document.documentElement.classList.contains("theme-dark")
    ? "dark"
    : "light";
}

function getInitialFontSize(): number {
  try {
    const raw = window.localStorage.getItem(READER_FONT_SIZE_STORAGE_KEY);
    if (raw != null) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) {
        return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(parsed)));
      }
    }
  } catch {
    // Ignore storage access errors
  }
  return DEFAULT_FONT_SIZE;
}

export function ReadingModeOverlay({
  article,
  onClose,
  onSummarize,
  onSaveClip,
  onAskSelection,
}: ReadingModeOverlayProps) {
  const [theme, setTheme] = useState<ReaderTheme>(getInitialTheme);
  const [fontSize, setFontSize] = useState<number>(getInitialFontSize);
  const articleRef = useRef<HTMLElement>(null);
  const selectionBarRef = useRef<HTMLDivElement>(null);
  const [readerSelection, setReaderSelection] = useState<{
    text: string;
    x: number;
    y: number;
  } | null>(null);
  const [copiedClip, setCopiedClip] = useState(false);

  const captureReaderSelection = () => {
    const sel = window.getSelection();
    const rawText = sel?.toString().trim() ?? "";
    if (!sel || sel.rangeCount === 0 || rawText.length < 3) {
      setReaderSelection(null);
      return;
    }
    const anchor = sel.anchorNode;
    if (anchor && articleRef.current && !articleRef.current.contains(anchor)) {
      setReaderSelection(null);
      return;
    }
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setReaderSelection(null);
      return;
    }
    setReaderSelection({
      text: rawText,
      x: Math.max(120, Math.min(rect.left + rect.width / 2, window.innerWidth - 120)),
      y: Math.max(56, rect.top - 10),
    });
  };

  useEffect(() => {
    if (!readerSelection) return;
    const onPointerDown = (e: MouseEvent) => {
      if (selectionBarRef.current?.contains(e.target as Node)) return;
      setReaderSelection(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setReaderSelection(null);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [readerSelection]);

  useEffect(() => {
    try {
      window.localStorage.setItem(READER_THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage access errors
    }
  }, [theme]);

  useEffect(() => {
    try {
      window.localStorage.setItem(READER_FONT_SIZE_STORAGE_KEY, String(fontSize));
    } catch {
      // Ignore storage access errors
    }
  }, [fontSize]);

  useEffect(() => {
    if (!article) return;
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
  }, [article, onClose]);

  if (!article) return null;

  const styles = THEME_STYLES[theme];

  const decreaseFont = () =>
    setFontSize((prev) => Math.max(MIN_FONT_SIZE, prev - 1));
  const increaseFont = () =>
    setFontSize((prev) => Math.min(MAX_FONT_SIZE, prev + 1));

  const renderedBlocks: ReactNode[] = [];
  let listItems: ReactNode[] = [];

  const flushList = (keySuffix: number | string) => {
    if (listItems.length === 0) return;
    renderedBlocks.push(
      <ul key={`ul-${keySuffix}`} className="list-disc pl-5 space-y-2">
        {listItems}
      </ul>
    );
    listItems = [];
  };

  article.blocks.forEach((block, index) => {
    if (block.type === "li") {
      listItems.push(
        <li key={index} className="pl-1">
          {block.text}
        </li>
      );
      return;
    }

    flushList(index);

    switch (block.type) {
      case "h2":
        renderedBlocks.push(
          <h2
            key={index}
            className="text-[1.35em] font-semibold leading-[1.35] pt-4"
          >
            {block.text}
          </h2>
        );
        break;
      case "h3":
        renderedBlocks.push(
          <h3
            key={index}
            className="text-[1.15em] font-semibold leading-[1.4] pt-2"
          >
            {block.text}
          </h3>
        );
        break;
      case "blockquote":
        renderedBlocks.push(
          <blockquote
            key={index}
            className={`border-l-2 pl-4 italic my-5 ${styles.blockquote}`}
          >
            {block.text}
          </blockquote>
        );
        break;
      case "pre":
        renderedBlocks.push(
          <pre
            key={index}
            className={`font-mono text-[0.82em] leading-relaxed p-4 rounded-xl overflow-x-auto my-5 ${styles.pre}`}
          >
            <code>{block.text}</code>
          </pre>
        );
        break;
      case "p":
      default:
        renderedBlocks.push(<p key={index}>{block.text}</p>);
        break;
    }
  });
  flushList("end");

  return (
    <div
      role="region"
      aria-label="Reading Mode"
      className={`absolute inset-0 z-20 flex flex-col overflow-hidden transition-colors duration-200 ${styles.container}`}
    >
      <header
        className={`flex items-center justify-between gap-4 px-5 py-2.5 border-b backdrop-blur-md shrink-0 ${styles.toolbar}`}
      >
        <button
          type="button"
          onClick={onClose}
          className={`tactile-press flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${styles.pillIdle}`}
        >
          <span className="material-symbols-outlined text-[16px] leading-none">
            arrow_back
          </span>
          <span>Exit Reading Mode</span>
        </button>

        <div className="flex items-center gap-3">
          <div
            role="group"
            aria-label="Reader theme"
            className={`flex items-center gap-0.5 p-0.5 rounded-lg border ${styles.border}`}
          >
            {(["dark", "light", "sepia"] as ReaderTheme[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTheme(t)}
                className={`tactile-press px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer ${
                  theme === t ? styles.pillActive : styles.pillIdle
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="Font size"
            className={`flex items-center gap-0.5 p-0.5 rounded-lg border ${styles.border}`}
          >
            <button
              type="button"
              onClick={decreaseFont}
              disabled={fontSize <= MIN_FONT_SIZE}
              aria-label="Decrease font size"
              className={`tactile-press px-2 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${styles.pillIdle}`}
            >
              A-
            </button>
            <button
              type="button"
              onClick={increaseFont}
              disabled={fontSize >= MAX_FONT_SIZE}
              aria-label="Increase font size"
              className={`tactile-press px-2 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${styles.pillIdle}`}
            >
              A+
            </button>
          </div>

          <button
            type="button"
            onClick={onSummarize}
            className="tactile-press flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-primary text-on-primary hover:opacity-90 transition-opacity cursor-pointer"
          >
            <AxiomAiIcon size={15} className="shrink-0" />
            <span>Summarize with AI</span>
          </button>
        </div>
      </header>

      <div
        className="flex-1 overflow-y-auto"
        onScroll={() => {
          if (readerSelection) setReaderSelection(null);
        }}
      >
        <article
          ref={articleRef}
          onMouseUp={() => window.setTimeout(captureReaderSelection, 10)}
          onKeyUp={() => window.setTimeout(captureReaderSelection, 10)}
          className="max-w-2xl mx-auto px-6 py-10 leading-[1.8]"
          style={{ fontSize: `${fontSize}px` }}
        >
          <div className={`mb-8 pb-6 border-b ${styles.border}`}>
            {article.siteName && (
              <p
                className={`text-xs font-semibold uppercase tracking-wider mb-2.5 ${styles.muted}`}
              >
                {article.siteName}
              </p>
            )}
            <h1 className="text-[1.75em] font-bold leading-[1.25] tracking-tight">
              {article.title}
            </h1>
            {article.byline && (
              <p className={`text-sm mt-3 ${styles.muted}`}>{article.byline}</p>
            )}
          </div>

          <div className="space-y-5">{renderedBlocks}</div>
        </article>
      </div>

      {readerSelection && (
        <div
          ref={selectionBarRef}
          role="toolbar"
          aria-label="Reader selection actions"
          style={{
            left: `${readerSelection.x}px`,
            top: `${readerSelection.y}px`,
            transform: "translate(-50%, -100%)",
          }}
          className="fixed z-50 flex items-center gap-0.5 px-1.5 py-1 rounded-full bg-surface-container/95 backdrop-blur-xl border border-outline-subtle shadow-[0_14px_34px_-8px_rgba(0,0,0,0.55)]"
        >
          {onSaveClip && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onSaveClip(readerSelection.text, article.title, article.url);
                window.getSelection()?.removeAllRanges();
                setReaderSelection(null);
              }}
              className="tactile-press flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium text-on-surface hover:bg-surface-container-high whitespace-nowrap transition-colors"
            >
              <span className="material-symbols-outlined text-[14px] text-primary" aria-hidden="true">
                bookmark_add
              </span>
              <span>Save Clip</span>
            </button>
          )}
          {onAskSelection && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onAskSelection(readerSelection.text);
                window.getSelection()?.removeAllRanges();
                setReaderSelection(null);
              }}
              className="tactile-press flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium text-primary hover:bg-surface-container-high whitespace-nowrap transition-colors"
            >
              <AxiomAiIcon size={14} className="shrink-0" />
              <span>Ask AI</span>
            </button>
          )}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              void navigator.clipboard?.writeText(readerSelection.text).then(() => {
                setCopiedClip(true);
                window.setTimeout(() => setCopiedClip(false), 1200);
              });
              window.getSelection()?.removeAllRanges();
              setReaderSelection(null);
            }}
            className="tactile-press flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium text-on-surface hover:bg-surface-container-high whitespace-nowrap transition-colors"
          >
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
              {copiedClip ? "check" : "content_copy"}
            </span>
            <span>Copy</span>
          </button>
        </div>
      )}
    </div>
  );
}
