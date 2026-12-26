import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AxiomAiIcon } from "../common/AxiomAiIcon";
import { ChromeIcon } from "../common/ChromeIcon";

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

type ReaderSurface = "auto" | "paper" | "sepia" | "graphite";
type ReaderWidth = "narrow" | "standard" | "wide";
type ReaderFont = "sans" | "serif";

const MIN_FONT_SIZE = 15;
const MAX_FONT_SIZE = 24;
const DEFAULT_FONT_SIZE = 18;

const READER_THEME_STORAGE_KEY = "axiom-reader-theme";
const READER_FONT_SIZE_STORAGE_KEY = "axiom-reader-font-size";
const READER_WIDTH_STORAGE_KEY = "axiom-reader-width";
const READER_FONT_FAMILY_STORAGE_KEY = "axiom-reader-font-family";

const WIDTH_CLASSES: Record<ReaderWidth, string> = {
  narrow: "max-w-[54ch]",
  standard: "max-w-[66ch]",
  wide: "max-w-[78ch]",
};

const WIDTH_OPTIONS: { id: ReaderWidth; label: string; title: string }[] = [
  { id: "narrow", label: "N", title: "Narrow width" },
  { id: "standard", label: "M", title: "Standard width" },
  { id: "wide", label: "W", title: "Wide width" },
];

const SURFACE_OPTIONS: { id: ReaderSurface; label: string; title: string }[] = [
  { id: "auto", label: "Auto", title: "Match app theme" },
  { id: "paper", label: "Paper", title: "Warm light paper" },
  { id: "sepia", label: "Sepia", title: "Warm sepia" },
  { id: "graphite", label: "Graphite", title: "Warm dark graphite" },
];

const SURFACE_STYLES: Record<
  ReaderSurface,
  {
    container: string;
    toolbar: string;
    muted: string;
    border: string;
    blockquote: string;
    pre: string;
    pillActive: string;
    pillIdle: string;
    groupBg: string;
  }
> = {
  auto: {
    container: "bg-surface text-on-surface",
    toolbar: "bg-surface/92 border-outline-subtle/70 text-on-surface",
    muted: "text-on-surface-variant",
    border: "border-outline-subtle/70",
    blockquote: "border-primary/45 text-on-surface-variant",
    pre: "bg-surface-container-low border border-outline-subtle/70 text-on-surface",
    pillActive: "bg-surface-container-high text-on-surface",
    pillIdle: "text-on-surface-variant hover:bg-surface-container-high/60 hover:text-on-surface",
    groupBg: "bg-surface-container-low/60",
  },
  paper: {
    container: "bg-[#F5F3EE] text-[#1A1816]",
    toolbar: "bg-[#F5F3EE]/92 border-[#1A1816]/10 text-[#1A1816]",
    muted: "text-[#69635D]",
    border: "border-[#1A1816]/10",
    blockquote: "border-[#B44A26]/55 text-[#4A443E]",
    pre: "bg-[#EAE6DD] border border-[#1A1816]/10 text-[#1A1816]",
    pillActive: "bg-[#1A1816]/10 text-[#1A1816]",
    pillIdle: "text-[#69635D] hover:bg-[#1A1816]/5 hover:text-[#1A1816]",
    groupBg: "bg-[#ECE8DF]/70",
  },
  sepia: {
    container: "bg-[#F4ECD8] text-[#3B3126]",
    toolbar: "bg-[#F4ECD8]/92 border-[#3B3126]/12 text-[#3B3126]",
    muted: "text-[#6F5E4B]",
    border: "border-[#3B3126]/12",
    blockquote: "border-[#8C7355]/60 text-[#524334]",
    pre: "bg-[#3B3126]/[0.06] border border-[#3B3126]/12 text-[#3B3126]",
    pillActive: "bg-[#3B3126]/12 text-[#2A2219]",
    pillIdle: "text-[#6F5E4B] hover:bg-[#3B3126]/[0.07] hover:text-[#3B3126]",
    groupBg: "bg-[#EAE0C8]/70",
  },
  graphite: {
    container: "bg-[#161514] text-[#F5F3EE]",
    toolbar: "bg-[#161514]/92 border-[#FFFAF5]/[0.08] text-[#F5F3EE]",
    muted: "text-[#9E9891]",
    border: "border-[#FFFAF5]/[0.08]",
    blockquote: "border-[#C2562F]/60 text-[#CCC6BE]",
    pre: "bg-[#22201E] border border-[#FFFAF5]/[0.08] text-[#F5F3EE]",
    pillActive: "bg-[#FFFAF5]/[0.12] text-[#F5F3EE]",
    pillIdle: "text-[#9E9891] hover:bg-[#FFFAF5]/[0.06] hover:text-[#F5F3EE]",
    groupBg: "bg-[#1E1C1A]/80",
  },
};

function getInitialSurface(): ReaderSurface {
  try {
    const stored = window.localStorage.getItem(READER_THEME_STORAGE_KEY);
    if (stored === "auto" || stored === "paper" || stored === "sepia" || stored === "graphite") {
      return stored;
    }
    if (stored === "dark") return "graphite";
    if (stored === "light") return "paper";
  } catch {
    // Ignore storage access errors
  }
  return "auto";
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

function getInitialWidth(): ReaderWidth {
  try {
    const stored = window.localStorage.getItem(READER_WIDTH_STORAGE_KEY);
    if (stored === "narrow" || stored === "standard" || stored === "wide") {
      return stored;
    }
  } catch {
    // Ignore storage access errors
  }
  return "standard";
}

function getInitialFont(): ReaderFont {
  try {
    const stored = window.localStorage.getItem(READER_FONT_FAMILY_STORAGE_KEY);
    if (stored === "sans" || stored === "serif") {
      return stored;
    }
  } catch {
    // Ignore storage access errors
  }
  return "sans";
}

export function ReadingModeOverlay({
  article,
  onClose,
  onSummarize,
  onSaveClip,
  onAskSelection,
}: ReadingModeOverlayProps) {
  const [surface, setSurface] = useState<ReaderSurface>(getInitialSurface);
  const [fontSize, setFontSize] = useState<number>(getInitialFontSize);
  const [width, setWidth] = useState<ReaderWidth>(getInitialWidth);
  const [fontFamily, setFontFamily] = useState<ReaderFont>(getInitialFont);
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
      window.localStorage.setItem(READER_THEME_STORAGE_KEY, surface);
    } catch {
      // Ignore storage access errors
    }
  }, [surface]);

  useEffect(() => {
    try {
      window.localStorage.setItem(READER_FONT_SIZE_STORAGE_KEY, String(fontSize));
    } catch {
      // Ignore storage access errors
    }
  }, [fontSize]);

  useEffect(() => {
    try {
      window.localStorage.setItem(READER_WIDTH_STORAGE_KEY, width);
    } catch {
      // Ignore storage access errors
    }
  }, [width]);

  useEffect(() => {
    try {
      window.localStorage.setItem(READER_FONT_FAMILY_STORAGE_KEY, fontFamily);
    } catch {
      // Ignore storage access errors
    }
  }, [fontFamily]);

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

  const styles = SURFACE_STYLES[surface];

  const decreaseFont = () =>
    setFontSize((prev) => Math.max(MIN_FONT_SIZE, prev - 1));
  const increaseFont = () =>
    setFontSize((prev) => Math.min(MAX_FONT_SIZE, prev + 1));

  const renderedBlocks: ReactNode[] = [];
  let listItems: ReactNode[] = [];

  const flushList = (keySuffix: number | string) => {
    if (listItems.length === 0) return;
    renderedBlocks.push(
      <ul key={`ul-${keySuffix}`} className="list-disc pl-5 space-y-2.5">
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
            className="font-editorial text-[1.4em] font-medium leading-[1.3] tracking-[-0.015em] pt-5"
          >
            {block.text}
          </h2>
        );
        break;
      case "h3":
        renderedBlocks.push(
          <h3
            key={index}
            className="font-editorial text-[1.15em] font-medium leading-[1.35] pt-3"
          >
            {block.text}
          </h3>
        );
        break;
      case "blockquote":
        renderedBlocks.push(
          <blockquote
            key={index}
            className={`border-l-2 pl-5 italic my-6 ${styles.blockquote}`}
          >
            {block.text}
          </blockquote>
        );
        break;
      case "pre":
        renderedBlocks.push(
          <pre
            key={index}
            className={`font-mono text-[0.82em] leading-relaxed p-4 rounded-md overflow-x-auto my-6 ${styles.pre}`}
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
      className={`absolute inset-0 z-20 flex flex-col overflow-hidden [container-type:inline-size] transition-colors duration-150 ${styles.container}`}
    >
      <header
        className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b backdrop-blur-md shrink-0 ${styles.toolbar}`}
      >
        <button
          type="button"
          onClick={onClose}
          className={`tactile-press flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer shrink-0 ${styles.pillIdle}`}
        >
          <ChromeIcon name="arrow_back" size={14} />
          <span className="hidden @[480px]:inline">Exit Reading Mode</span>
          <span className="@[480px]:hidden">Exit</span>
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Surface tone */}
          <div
            role="group"
            aria-label="Reader surface tone"
            className={`flex items-center gap-0.5 p-0.5 rounded-md border ${styles.border} ${styles.groupBg}`}
          >
            {SURFACE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                title={opt.title}
                aria-pressed={surface === opt.id}
                onClick={() => setSurface(opt.id)}
                className={`tactile-press px-2 py-0.5 rounded-[5px] text-[11px] font-medium transition-colors duration-150 cursor-pointer ${
                  surface === opt.id ? styles.pillActive : styles.pillIdle
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Font family toggle */}
          <div
            role="group"
            aria-label="Reader typography"
            className={`flex items-center gap-0.5 p-0.5 rounded-md border ${styles.border} ${styles.groupBg}`}
          >
            <button
              type="button"
              title="Sans-serif body"
              aria-pressed={fontFamily === "sans"}
              onClick={() => setFontFamily("sans")}
              className={`tactile-press px-2 py-0.5 rounded-[5px] font-body text-[11px] font-medium transition-colors duration-150 cursor-pointer ${
                fontFamily === "sans" ? styles.pillActive : styles.pillIdle
              }`}
            >
              Sans
            </button>
            <button
              type="button"
              title="Serif body (Fraunces)"
              aria-pressed={fontFamily === "serif"}
              onClick={() => setFontFamily("serif")}
              className={`tactile-press px-2 py-0.5 rounded-[5px] font-editorial text-[11px] font-medium transition-colors duration-150 cursor-pointer ${
                fontFamily === "serif" ? styles.pillActive : styles.pillIdle
              }`}
            >
              Serif
            </button>
          </div>

          {/* Content width */}
          <div
            role="group"
            aria-label="Content width"
            className={`hidden @[560px]:flex items-center gap-0.5 p-0.5 rounded-md border ${styles.border} ${styles.groupBg}`}
          >
            {WIDTH_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                title={opt.title}
                aria-pressed={width === opt.id}
                onClick={() => setWidth(opt.id)}
                className={`tactile-press px-1.5 py-0.5 rounded-[5px] text-[11px] font-medium transition-colors duration-150 cursor-pointer ${
                  width === opt.id ? styles.pillActive : styles.pillIdle
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Font size step controls */}
          <div
            role="group"
            aria-label="Font size"
            className={`flex items-center gap-0.5 p-0.5 rounded-md border ${styles.border} ${styles.groupBg}`}
          >
            <button
              type="button"
              onClick={decreaseFont}
              disabled={fontSize <= MIN_FONT_SIZE}
              aria-label="Decrease font size"
              className={`tactile-press p-1 rounded-[5px] transition-colors duration-150 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${styles.pillIdle}`}
            >
              <ChromeIcon name="remove" size={13} />
            </button>
            <span
              className={`text-[11px] font-medium tabular-nums px-1 select-none ${styles.muted}`}
              aria-live="polite"
            >
              {fontSize}
            </span>
            <button
              type="button"
              onClick={increaseFont}
              disabled={fontSize >= MAX_FONT_SIZE}
              aria-label="Increase font size"
              className={`tactile-press p-1 rounded-[5px] transition-colors duration-150 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${styles.pillIdle}`}
            >
              <ChromeIcon name="add" size={13} />
            </button>
          </div>

          <button
            type="button"
            onClick={onSummarize}
            className="tactile-press flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-primary/12 text-primary border border-primary/25 hover:bg-primary/20 transition-colors duration-150 cursor-pointer shrink-0"
          >
            <AxiomAiIcon size={14} className="shrink-0" />
            <span className="hidden @[640px]:inline">Summarize</span>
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
          className={`${WIDTH_CLASSES[width]} ${
            fontFamily === "serif" ? "font-editorial" : "font-body"
          } mx-auto px-6 py-12 leading-[1.78]`}
          style={{ fontSize: `${fontSize}px` }}
        >
          <div className={`mb-9 pb-7 border-b ${styles.border}`}>
            {article.siteName && (
              <p
                className={`font-label text-[11px] font-medium uppercase tracking-[0.08em] mb-3 ${styles.muted}`}
              >
                {article.siteName}
              </p>
            )}
            <h1 className="font-editorial text-[2.1em] font-medium leading-[1.18] tracking-[-0.025em]">
              {article.title}
            </h1>
            {article.byline && (
              <p className={`font-body text-sm mt-3.5 ${styles.muted}`}>
                {article.byline}
              </p>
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
          className="fixed z-50 flex items-center gap-0.5 px-1.5 py-1 rounded-md bg-surface-container/95 backdrop-blur-xl border border-outline-subtle shadow-[0_12px_28px_-10px_rgba(0,0,0,0.45)]"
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
              className="tactile-press flex items-center gap-1.5 px-2.5 py-1 rounded-[5px] text-xs font-medium text-on-surface hover:bg-surface-container-high whitespace-nowrap transition-colors duration-150"
            >
              <ChromeIcon name="bookmark" size={13} className="text-primary" />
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
              className="tactile-press flex items-center gap-1.5 px-2.5 py-1 rounded-[5px] text-xs font-medium text-primary hover:bg-surface-container-high whitespace-nowrap transition-colors duration-150"
            >
              <AxiomAiIcon size={13} className="shrink-0" />
              <span>Ask Axiom</span>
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
            className="tactile-press flex items-center gap-1.5 px-2.5 py-1 rounded-[5px] text-xs font-medium text-on-surface hover:bg-surface-container-high whitespace-nowrap transition-colors duration-150"
          >
            <ChromeIcon name={copiedClip ? "check" : "filter_none"} size={13} />
            <span>Copy</span>
          </button>
        </div>
      )}
    </div>
  );
}
