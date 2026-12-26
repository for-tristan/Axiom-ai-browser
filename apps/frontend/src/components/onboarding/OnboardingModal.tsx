import { useEffect, useId, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import {
  BRAND_ACCENTS,
  UI_FONTS,
  type BrandAccentId,
  type ThemeMode,
  type UiDensity,
  type UiFontId,
} from "../../hooks/useTheme";
import { AxiomAiIcon } from "../common/AxiomAiIcon";

export interface OnboardingModalProps {
  isOpen: boolean;
  onComplete: () => void;
  onClose?: () => void;
  themeMode: ThemeMode;
  onSetThemeMode: (mode: ThemeMode) => void;
  brandAccentId: BrandAccentId;
  onBrandAccentChange: (id: BrandAccentId) => void;
  uiFontId: UiFontId;
  onUiFontChange: (id: UiFontId) => void;
  uiDensity: UiDensity;
  onUiDensityChange: (density: UiDensity) => void;
  onImportBookmarksHtml: (htmlText: string) => number;
}

type NewTabStyle = "browser-home" | "command-bar";

const NEW_TAB_DEST_KEY = "axiom-new-tab-dest";

const STEP_META = [
  {
    title: "Theme & Accent",
    subtitle: "Choose how Axiom looks across light, dark, and brand highlights.",
  },
  {
    title: "Typography & Density",
    subtitle: "Pick your interface typeface and toolbar spacing.",
  },
  {
    title: "Workspace Setup",
    subtitle: "Choose your New Tab style and optionally import bookmarks.",
  },
] as const;

export function OnboardingModal({
  isOpen,
  onComplete,
  onClose,
  themeMode,
  onSetThemeMode,
  brandAccentId,
  onBrandAccentChange,
  uiFontId,
  onUiFontChange,
  uiDensity,
  onUiDensityChange,
  onImportBookmarksHtml,
}: OnboardingModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [newTabStyle, setNewTabStyle] = useState<NewTabStyle>(() => {
    try {
      return localStorage.getItem(NEW_TAB_DEST_KEY) === "command-bar"
        ? "command-bar"
        : "browser-home";
    } catch {
      return "browser-home";
    }
  });
  const [newTabStyleDirty, setNewTabStyleDirty] = useState(false);
  const [importedCount, setImportedCount] = useState<number | null>(null);
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);

  if (isOpen !== prevIsOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      setStep(1);
      setImportedCount(null);
      setNewTabStyleDirty(false);
      try {
        setNewTabStyle(
          localStorage.getItem(NEW_TAB_DEST_KEY) === "command-bar"
            ? "command-bar"
            : "browser-home",
        );
      } catch {
        setNewTabStyle("browser-home");
      }
    }
  }

  const titleId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDismiss = onClose ?? onComplete;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        handleDismiss();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [isOpen, handleDismiss]);

  if (!isOpen) return null;

  function selectNewTabStyle(style: NewTabStyle) {
    setNewTabStyle(style);
    setNewTabStyleDirty(true);
    try {
      localStorage.setItem(NEW_TAB_DEST_KEY, style);
      window.dispatchEvent(new Event("axiom-new-tab-dest-changed"));
    } catch {
      /* ignore storage errors */
    }
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const htmlText = await file.text();
      const count = onImportBookmarksHtml(htmlText);
      setImportedCount(count);
    } catch {
      setImportedCount(0);
    }
  }

  function handleFinish() {
    if (newTabStyleDirty) {
      try {
        localStorage.setItem(NEW_TAB_DEST_KEY, newTabStyle);
        window.dispatchEvent(new Event("axiom-new-tab-dest-changed"));
      } catch {
        /* ignore */
      }
    }
    onComplete();
  }

  const currentMeta = STEP_META[step - 1];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 transition-opacity duration-150"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          handleDismiss();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl bg-surface-container border border-outline-subtle shadow-[0_24px_64px_-12px_rgba(0,0,0,0.48)] overflow-hidden flex flex-col"
      >
        {/* Header & Progress */}
        <header className="px-6 pt-5 pb-4 border-b border-outline-subtle/70 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-accent-purple-soft flex items-center justify-center text-primary shrink-0">
                <AxiomAiIcon size={20} />
              </span>
              <div className="flex flex-col">
                <span className="font-label text-label-sm text-primary">
                  Welcome to Axiom · Step {step} of 3
                </span>
                <h2 id={titleId} className="font-headline text-headline-md text-on-surface">
                  {currentMeta.title}
                </h2>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDismiss}
              className="px-2.5 py-1 rounded-md font-label text-label-sm text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors duration-150"
            >
              Skip
            </button>
          </div>

          <p className="font-body text-body-sm text-on-surface-variant">
            {currentMeta.subtitle}
          </p>

          {/* 3-step Progress Indicator */}
          <div className="flex items-center gap-2" aria-label={`Step ${step} of 3`}>
            {([1, 2, 3] as const).map((idx) => {
              const active = idx === step;
              const done = idx < step;
              return (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Go to step ${idx}`}
                  onClick={() => setStep(idx)}
                  className={`h-1.5 flex-1 rounded-full transition-all duration-150 ${
                    active
                      ? "bg-primary"
                      : done
                        ? "bg-primary/50"
                        : "bg-surface-container-high"
                  }`}
                />
              );
            })}
          </div>
        </header>

        {/* Step Content */}
        <div className="px-6 py-5 flex flex-col gap-5 max-h-[65vh] overflow-y-auto">
          {step === 1 && (
            <>
              <div className="flex flex-col gap-2.5">
                <span className="font-label text-label-sm text-on-surface-variant">
                  Theme Mode
                </span>
                <div role="radiogroup" aria-label="Theme mode" className="grid grid-cols-3 gap-3">
                  {(
                    [
                      {
                        id: "system",
                        label: "System",
                        icon: "desktop_windows",
                        desc: "Follows OS",
                      },
                      {
                        id: "light",
                        label: "Light",
                        icon: "light_mode",
                        desc: "Crisp daylight",
                      },
                      {
                        id: "dark",
                        label: "Dark",
                        icon: "dark_mode",
                        desc: "Easy on eyes",
                      },
                    ] as const
                  ).map((opt) => {
                    const active = themeMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => onSetThemeMode(opt.id)}
                        className={`rounded-xl border p-3 text-left flex flex-col gap-2 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                          active
                            ? "border-primary bg-surface-container-low shadow-sm"
                            : "border-outline-subtle bg-surface/60 hover:border-primary/40 hover:bg-surface-container-low/60"
                        }`}
                      >
                        {/* Mini preview swatch */}
                        <div className="w-full h-10 rounded-lg border border-outline-subtle/70 overflow-hidden flex">
                          {opt.id === "system" ? (
                            <>
                              <div className="w-1/2 h-full bg-[#f7f8fa] p-1.5 flex flex-col gap-1">
                                <span className="w-5 h-1 rounded-full bg-[#14161c]/20" />
                                <span className="w-7 h-1 rounded-full bg-[#14161c]/10" />
                              </div>
                              <div className="w-1/2 h-full bg-[#111216] p-1.5 flex flex-col gap-1">
                                <span className="w-5 h-1 rounded-full bg-white/25" />
                                <span className="w-7 h-1 rounded-full bg-white/15" />
                              </div>
                            </>
                          ) : opt.id === "light" ? (
                            <div className="w-full h-full bg-[#f7f8fa] p-2 flex flex-col gap-1">
                              <span className="w-8 h-1.5 rounded-full bg-[#14161c]/20" />
                              <span className="w-12 h-1 rounded-full bg-[#14161c]/10" />
                            </div>
                          ) : (
                            <div className="w-full h-full bg-[#111216] p-2 flex flex-col gap-1">
                              <span className="w-8 h-1.5 rounded-full bg-white/25" />
                              <span className="w-12 h-1 rounded-full bg-white/15" />
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-1">
                          <span className="inline-flex items-center gap-1.5 font-title text-body-md font-medium text-on-surface">
                            <span
                              className="material-symbols-outlined text-[16px] text-primary"
                              aria-hidden="true"
                            >
                              {opt.icon}
                            </span>
                            {opt.label}
                          </span>
                        </div>
                        <span className="font-body text-body-sm text-on-surface-variant">
                          {opt.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-2.5">
                <span className="font-label text-label-sm text-on-surface-variant">
                  Accent Color
                </span>
                <div
                  role="radiogroup"
                  aria-label="Accent color"
                  className="grid grid-cols-2 sm:grid-cols-4 gap-2.5"
                >
                  {(Object.keys(BRAND_ACCENTS) as BrandAccentId[]).map((id) => {
                    const preset = BRAND_ACCENTS[id];
                    const active = brandAccentId === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => onBrandAccentChange(id)}
                        className={`inline-flex items-center gap-2 px-3 py-2.5 rounded-xl border font-label text-label-sm transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                          active
                            ? "bg-surface-container-low border-primary text-on-surface shadow-sm"
                            : "bg-surface/60 border-outline-subtle text-on-surface-variant hover:text-on-surface hover:border-primary/40"
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full shrink-0"
                          style={{ backgroundColor: preset.swatch }}
                          aria-hidden="true"
                        />
                        <span className="truncate">{preset.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="flex flex-col gap-2.5">
                <span className="font-label text-label-sm text-on-surface-variant">
                  Interface Font
                </span>
                <div
                  role="radiogroup"
                  aria-label="Interface font"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                >
                  {(Object.keys(UI_FONTS) as UiFontId[]).map((id) => {
                    const preset = UI_FONTS[id];
                    const active = uiFontId === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => onUiFontChange(id)}
                        style={{ fontFamily: preset.stack }}
                        className={`text-left rounded-xl border px-3.5 py-2.5 flex flex-col gap-0.5 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                          active
                            ? "bg-surface-container-low border-primary text-on-surface shadow-sm"
                            : "bg-surface/60 border-outline-subtle text-on-surface-variant hover:text-on-surface hover:border-primary/40"
                        }`}
                      >
                        <span className="text-[14px] font-semibold text-on-surface">
                          {preset.label}
                        </span>
                        <span className="text-[12px] text-on-surface/80 truncate w-full">
                          {preset.sample}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-2.5">
                <span className="font-label text-label-sm text-on-surface-variant">
                  Interface Density
                </span>
                <div
                  role="radiogroup"
                  aria-label="Interface density"
                  className="grid grid-cols-2 gap-3"
                >
                  {(
                    [
                      {
                        id: "comfortable",
                        label: "Comfortable",
                        desc: "Relaxed padding across tabs & navigation.",
                      },
                      {
                        id: "compact",
                        label: "Compact",
                        desc: "Tighter chrome for maximum page height.",
                      },
                    ] as const
                  ).map((opt) => {
                    const active = uiDensity === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => onUiDensityChange(opt.id)}
                        className={`text-left rounded-xl border px-3.5 py-3 flex flex-col gap-1 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                          active
                            ? "bg-surface-container-low border-primary text-on-surface shadow-sm"
                            : "bg-surface/60 border-outline-subtle text-on-surface-variant hover:text-on-surface hover:border-primary/40"
                        }`}
                      >
                        <span className="font-title text-body-md font-medium text-on-surface">
                          {opt.label}
                        </span>
                        <span className="font-body text-body-sm text-on-surface-variant">
                          {opt.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div className="flex flex-col gap-2.5">
                <span className="font-label text-label-sm text-on-surface-variant">
                  New Tab Style
                </span>
                <div
                  role="radiogroup"
                  aria-label="New tab style"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={newTabStyle === "browser-home"}
                    onClick={() => selectNewTabStyle("browser-home")}
                    className={`text-left rounded-xl border p-3.5 flex flex-col gap-2 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                      newTabStyle === "browser-home"
                        ? "bg-surface-container-low border-primary text-on-surface shadow-sm"
                        : "bg-surface/60 border-outline-subtle text-on-surface-variant hover:text-on-surface hover:border-primary/40"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="material-symbols-outlined text-[18px] text-primary"
                        aria-hidden="true"
                      >
                        home
                      </span>
                      <span className="font-title text-body-md font-medium text-on-surface">
                        Home
                      </span>
                    </div>
                    <span className="font-body text-body-sm text-on-surface-variant">
                      Warm greeting, search composer, pinned shortcuts, and recent sites.
                    </span>
                  </button>

                  <button
                    type="button"
                    role="radio"
                    aria-checked={newTabStyle === "command-bar"}
                    onClick={() => selectNewTabStyle("command-bar")}
                    className={`text-left rounded-xl border p-3.5 flex flex-col gap-2 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                      newTabStyle === "command-bar"
                        ? "bg-surface-container-low border-primary text-on-surface shadow-sm"
                        : "bg-surface/60 border-outline-subtle text-on-surface-variant hover:text-on-surface hover:border-primary/40"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="material-symbols-outlined text-[18px] text-primary"
                        aria-hidden="true"
                      >
                        terminal
                      </span>
                      <span className="font-title text-body-md font-medium text-on-surface">
                        Command Bar
                      </span>
                    </div>
                    <span className="font-body text-body-sm text-on-surface-variant">
                      Focused command launcher with instant tabs, bookmarks, and AI search.
                    </span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 pt-1">
                <span className="font-label text-label-sm text-on-surface-variant">
                  Bookmarks Migration
                </span>
                <div className="rounded-xl border border-outline-subtle bg-surface-container-low/60 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-col gap-0.5">
                    <span className="font-title text-body-md font-medium text-on-surface">
                      Bring your bookmarks
                    </span>
                    <span className="font-body text-body-sm text-on-surface-variant">
                      {importedCount !== null
                        ? `Imported ${importedCount} bookmarks`
                        : "Import a Netscape HTML file exported from Chrome, Arc, or Safari."}
                    </span>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".html,.htm,text/html"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-surface-container border border-outline-subtle hover:border-primary/50 font-label text-label-sm text-on-surface transition-colors duration-150"
                  >
                    <span className="material-symbols-outlined text-[16px] text-primary" aria-hidden="true">
                      upload_file
                    </span>
                    <span>Import Bookmarks (.html)</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <footer className="px-6 py-4 border-t border-outline-subtle/70 bg-surface-container-low/40 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {step > 1 && (
              <button
                type="button"
                onClick={() => setStep((prev) => (prev === 3 ? 2 : 1))}
                className="px-4 py-2 rounded-lg border border-outline-subtle bg-surface-container hover:bg-surface-container-high font-label text-label-sm text-on-surface transition-colors duration-150"
              >
                Back
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {step < 3 ? (
              <button
                type="button"
                onClick={() => setStep((prev) => (prev === 1 ? 2 : 3))}
                className="px-5 py-2 rounded-lg bg-primary text-on-primary font-label text-label-sm hover:opacity-90 transition-opacity duration-150"
              >
                Next
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinish}
                className="px-5 py-2 rounded-lg bg-primary text-on-primary font-label text-label-sm hover:opacity-90 transition-opacity duration-150"
              >
                Start Browsing
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}

export default OnboardingModal;
