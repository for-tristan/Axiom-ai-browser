import { useEffect, useRef, useState } from "react";
import type { FormEvent, RefObject } from "react";
import { SEARCH_ENGINES, type SearchEngineId } from "../../hooks/useSearchEngine";

type ComposerMode = "search" | "ai";

const COMPOSER_MODE_KEY = "axiom-home-composer-mode";
const ENGINE_IDS = Object.keys(SEARCH_ENGINES) as SearchEngineId[];

interface HomeSearchComposerProps {
  query: string;
  onQueryChange: (value: string) => void;
  inputRef: RefObject<HTMLInputElement | null>;
  searchEngineId: SearchEngineId;
  onSearchEngineChange: (id: SearchEngineId) => void;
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
  const [mode, setMode] = useState<ComposerMode>(() => {
    try {
      return sessionStorage.getItem(COMPOSER_MODE_KEY) === "ai" ? "ai" : "search";
    } catch {
      return "search";
    }
  });
  const [engineMenuOpen, setEngineMenuOpen] = useState(false);

  const frameRef = useRef<HTMLDivElement>(null);
  const engineMenuRef = useRef<HTMLDivElement>(null);

  const hasQuery = query.trim().length > 0;
  const activeEngine = SEARCH_ENGINES[searchEngineId] ?? SEARCH_ENGINES.google;

  useEffect(() => {
    try {
      sessionStorage.setItem(COMPOSER_MODE_KEY, mode);
    } catch {
      /* ignore */
    }
  }, [mode]);

  useEffect(() => {
    if (!engineMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (engineMenuRef.current && !engineMenuRef.current.contains(e.target as Node)) {
        setEngineMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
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
            <span
              className={`material-symbols-outlined text-[21px] shrink-0 transition-colors duration-150 ${
                mode === "ai" ? "text-primary" : "text-on-surface-variant"
              }`}
              aria-hidden="true"
            >
              {mode === "ai" ? "auto_awesome" : "search"}
            </span>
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
                    setEngineMenuOpen(false);
                    inputRef.current?.focus();
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-label text-label-sm transition-colors duration-150 ${
                    mode === "ai"
                      ? "bg-primary/20 text-primary border border-primary/30"
                      : "text-on-surface-variant hover:text-on-surface border border-transparent"
                  }`}
                >
                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">auto_awesome</span>
                  Ask AI
                </button>
              </div>

              {/* Search engine selector */}
              {mode === "search" && (
                <div ref={engineMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setEngineMenuOpen((v) => !v)}
                    aria-haspopup="listbox"
                    aria-expanded={engineMenuOpen}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container/60 hover:bg-surface-container-high border border-outline-subtle/60 font-label text-label-sm text-on-surface-variant hover:text-on-surface transition-colors"
                  >
                    <span>{activeEngine.name}</span>
                    <span className="material-symbols-outlined text-[14px]" aria-hidden="true">expand_more</span>
                  </button>

                  {engineMenuOpen && (
                    <div
                      role="listbox"
                      aria-label="Search engine"
                      className="aether-menu-panel absolute left-0 top-full mt-1.5 z-30 !w-40 rounded-lg p-1 flex flex-col gap-0.5"
                    >
                      {ENGINE_IDS.map((id) => {
                        const eng = SEARCH_ENGINES[id];
                        const selected = id === searchEngineId;
                        return (
                          <button
                            key={id}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            onClick={() => {
                              onSearchEngineChange(id);
                              setEngineMenuOpen(false);
                              inputRef.current?.focus();
                            }}
                            className={`aether-menu-item w-full px-2.5 py-1.5 rounded-md text-left font-label text-label-sm flex items-center justify-between ${
                              selected ? "aether-menu-item-highlighted text-primary" : "text-on-surface-variant"
                            }`}
                          >
                            <span>{eng.name}</span>
                            {selected && (
                              <span className="material-symbols-outlined text-[14px] text-primary" aria-hidden="true">check</span>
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
                    ? "bg-primary text-on-primary hover:bg-primary-70 hover:scale-105 active:scale-95 shadow-[0_0_20px_-4px_rgba(139,124,255,0.65)]"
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
