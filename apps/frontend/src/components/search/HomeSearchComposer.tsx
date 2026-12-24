import { useEffect, useRef, useState } from "react";
import type { FormEvent, RefObject } from "react";
import { SEARCH_ENGINES, type SearchEngineId } from "../../hooks/useSearchEngine";
import { AxiomAiIcon } from "../common/AxiomAiIcon";

type ComposerMode = "search" | "ai";

const COMPOSER_MODE_KEY = "axiom-home-composer-mode";

interface HomeSearchComposerProps {
  query: string;
  onQueryChange: (value: string) => void;
  inputRef: RefObject<HTMLInputElement | null>;
  searchEngineId: SearchEngineId;
  onSearchEngineChange?: (id: SearchEngineId) => void;
  isDark: boolean;
  onSearch: (query: string) => void;
  onAskAI: (prompt: string) => void;
}

export function HomeSearchComposer({
  query,
  onQueryChange,
  inputRef,
  searchEngineId,
  onSearchEngineChange,
  isDark,
  onSearch,
  onAskAI,
}: HomeSearchComposerProps) {
  const [mode, setMode] = useState<ComposerMode>("search");
  const [engineMenuOpen, setEngineMenuOpen] = useState(false);

  const frameRef = useRef<HTMLDivElement>(null);
  const engineMenuRef = useRef<HTMLDivElement>(null);

  const hasQuery = query.trim().length > 0;
  const activeEngine = SEARCH_ENGINES[searchEngineId] ?? SEARCH_ENGINES.google;
  const engineList = Object.values(SEARCH_ENGINES);

  useEffect(() => {
    try {
      sessionStorage.setItem(COMPOSER_MODE_KEY, mode);
    } catch {
      /* ignore */
    }
  }, [mode]);

  useEffect(() => {
    if (!engineMenuOpen) return;
    function onPointerDown(e: MouseEvent) {
      if (engineMenuRef.current && !engineMenuRef.current.contains(e.target as Node)) {
        setEngineMenuOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setEngineMenuOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [engineMenuOpen]);

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    const el = frameRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - rect.left}px`);
    el.style.setProperty("--my", `${e.clientY - rect.top}px`);
    el.style.setProperty("--spot-opacity", "1");
  }

  function handleMouseLeave() {
    frameRef.current?.style.setProperty("--spot-opacity", "0");
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    if (mode === "ai") {
      onAskAI(trimmed);
    } else {
      onSearch(trimmed);
    }
  }

  return (
    <section aria-label="AI Search" className="search-group relative w-full flex flex-col items-center">
      <div
        aria-hidden="true"
        className="ambient-spotlight pointer-events-none absolute -inset-x-24 -inset-y-16 rounded-full"
      />
      <div
        ref={frameRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className="composer-frame relative z-10 w-full"
      >
        <form
          role="search"
          onSubmit={handleSubmit}
          className={`${isDark ? "composer-shell" : "composer-shell-light"} w-full flex flex-col px-gutter-xl pt-gutter-lg pb-gutter-md gap-gutter-md`}
        >
          {/* Top input row */}
          <div className="flex items-center gap-gutter-md">
            {mode === "ai" ? (
              <AxiomAiIcon size={20} className="text-primary shrink-0" />
            ) : (
              <span
                className="material-symbols-outlined text-[21px] shrink-0 text-on-surface-variant transition-colors duration-150"
                aria-hidden="true"
              >
                search
              </span>
            )}
            <input
              ref={inputRef}
              type="search"
              aria-label={mode === "ai" ? "Ask Axiom AI anything" : `Search ${activeEngine.name} or enter a URL`}
              placeholder={mode === "ai" ? "Ask Axiom AI anything..." : `Search ${activeEngine.name} or enter a URL...`}
              autoComplete="off"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              className="w-full bg-transparent border-0 p-0 font-body text-body-lg text-on-surface placeholder:text-on-surface-variant focus:ring-0 focus:outline-none"
            />
            {hasQuery && (
              <button
                type="button"
                onClick={() => {
                  onQueryChange("");
                  inputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="w-6 h-6 rounded-full inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors shrink-0"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">close</span>
              </button>
            )}
          </div>

          {/* Bottom toolbar row */}
          <div className="flex items-center justify-between gap-gutter-md pt-gutter-sm border-t border-outline-subtle/50">
            <div className="flex items-center gap-gutter-sm flex-wrap">
              {/* Segmented mode switcher */}
              <div
                role="tablist"
                aria-label="Composer mode"
                className="inline-flex items-center p-0.5 rounded-lg bg-surface-container/80 border border-outline-subtle/70"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "search"}
                  onClick={() => {
                    setMode("search");
                    inputRef.current?.focus();
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-label text-label-sm transition-colors duration-150 ${
                    mode === "search"
                      ? "bg-surface-container-high text-on-surface shadow-sm"
                      : "text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">travel_explore</span>
                  Search
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "ai"}
                  onClick={() => {
                    setMode("ai");
                    inputRef.current?.focus();
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-label text-label-sm transition-colors duration-150 ${
                    mode === "ai"
                      ? "bg-primary/20 text-primary border border-primary/30"
                      : "text-on-surface-variant hover:text-on-surface border border-transparent"
                  }`}
                >
                  <AxiomAiIcon size={14} className="shrink-0" />
                  Ask AI
                </button>
              </div>

              {/* Inline search engine selector (only in Search mode) */}
              {mode === "search" && onSearchEngineChange && (
                <div ref={engineMenuRef} className="relative">
                  <button
                    type="button"
                    aria-haspopup="listbox"
                    aria-expanded={engineMenuOpen}
                    aria-label={`Search engine: ${activeEngine.name}`}
                    onClick={() => setEngineMenuOpen((open) => !open)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-surface-container/80 border border-outline-subtle/70 font-label text-label-sm text-on-surface-variant hover:text-on-surface hover:border-outline-focus/50 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                  >
                    <span>{activeEngine.name}</span>
                    <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                      expand_more
                    </span>
                  </button>
                  {engineMenuOpen && (
                    <div
                      role="listbox"
                      aria-label="Choose search engine"
                      className="absolute left-0 top-full mt-1.5 min-w-[144px] py-1 rounded-lg bg-surface-container border border-outline-subtle shadow-lg z-30"
                    >
                      {engineList.map((engine) => {
                        const selected = engine.id === activeEngine.id;
                        return (
                          <button
                            key={engine.id}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            onClick={() => {
                              onSearchEngineChange(engine.id);
                              setEngineMenuOpen(false);
                              inputRef.current?.focus();
                            }}
                            className={`w-full px-3 py-1.5 text-left font-label text-label-sm flex items-center justify-between gap-2 transition-colors ${
                              selected
                                ? "bg-primary/15 text-primary"
                                : "text-on-surface hover:bg-surface-container-high"
                            }`}
                          >
                            <span>{engine.name}</span>
                            {selected && (
                              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                                check
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-gutter-sm">
              <button
                type="submit"
                aria-label={mode === "ai" ? "Ask Axiom AI" : "Submit search"}
                disabled={!hasQuery}
                className={`inline-flex items-center justify-center w-9 h-9 rounded-full shrink-0 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                  hasQuery
                    ? "bg-primary text-on-primary hover:bg-primary-70 hover:scale-105 active:scale-95 shadow-[0_0_20px_-4px_rgb(var(--c-primary)/0.65)]"
                    : "bg-surface-container-high text-on-surface-variant/60 cursor-default"
                }`}
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_upward</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </section>
  );
}
