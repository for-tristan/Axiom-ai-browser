import { useState } from "react";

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
}

type ReaderTheme = "dark" | "light" | "sepia";

const MIN_FONT_SIZE = 15;
const MAX_FONT_SIZE = 24;
const DEFAULT_FONT_SIZE = 18;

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
  if (typeof document === "undefined") return "dark";
  return document.documentElement.classList.contains("theme-dark")
    ? "dark"
    : "light";
}

export function ReadingModeOverlay({
  article,
  onClose,
  onSummarize,
}: ReadingModeOverlayProps) {
  const [theme, setTheme] = useState<ReaderTheme>(getInitialTheme);
  const [fontSize, setFontSize] = useState<number>(DEFAULT_FONT_SIZE);

  if (!article) return null;

  const styles = THEME_STYLES[theme];

  const decreaseFont = () =>
    setFontSize((prev) => Math.max(MIN_FONT_SIZE, prev - 1));
  const increaseFont = () =>
    setFontSize((prev) => Math.min(MAX_FONT_SIZE, prev + 1));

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
            className="tactile-press flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-primary text-white hover:opacity-90 transition-opacity cursor-pointer"
          >
            <span className="material-symbols-outlined text-[15px] leading-none">
              auto_awesome
            </span>
            <span>Summarize with AI</span>
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto">
        <article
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

          <div className="space-y-5">
            {article.blocks.map((block, index) => {
              switch (block.type) {
                case "h2":
                  return (
                    <h2
                      key={index}
                      className="text-[1.35em] font-semibold leading-[1.35] pt-4"
                    >
                      {block.text}
                    </h2>
                  );
                case "h3":
                  return (
                    <h3
                      key={index}
                      className="text-[1.15em] font-semibold leading-[1.4] pt-2"
                    >
                      {block.text}
                    </h3>
                  );
                case "blockquote":
                  return (
                    <blockquote
                      key={index}
                      className={`border-l-2 pl-4 italic my-5 ${styles.blockquote}`}
                    >
                      {block.text}
                    </blockquote>
                  );
                case "pre":
                  return (
                    <pre
                      key={index}
                      className={`font-mono text-[0.82em] leading-relaxed p-4 rounded-xl overflow-x-auto my-5 ${styles.pre}`}
                    >
                      <code>{block.text}</code>
                    </pre>
                  );
                case "li":
                  return (
                    <li key={index} className="ml-5 list-disc pl-1">
                      {block.text}
                    </li>
                  );
                case "p":
                default:
                  return <p key={index}>{block.text}</p>;
              }
            })}
          </div>
        </article>
      </div>
    </div>
  );
}
