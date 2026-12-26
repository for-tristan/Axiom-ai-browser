import { useEffect, useRef, useState } from "react";
import {
  clearWallpaperDataUrl,
  loadWallpaperDataUrl,
  saveWallpaperDataUrl,
} from "../utils/wallpaperStorage";

const BG_KEY = "axiom-bg";
const BG_DARK_KEY = "axiom-bg-dark";

function scanWallpaperBrightnessHelper(dataUrl: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 32;
        canvas.height = 32;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(false);
        ctx.drawImage(img, 0, 0, 32, 32);
        const { data } = ctx.getImageData(0, 0, 32, 32);
        let luminance = 0;
        let pixels = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 8) continue;
          luminance += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
          pixels += 1;
        }
        resolve(pixels > 0 && luminance / pixels < 128);
      } catch {
        resolve(false);
      }
    };
    img.onerror = () => resolve(false);
    img.src = dataUrl;
  });
}
// "light" | "dark" | "system". When "system", we follow the OS preference
// and re-evaluate whenever it changes.
const THEME_MODE_KEY = "axiom-theme-mode";
const BRAND_ACCENT_KEY = "axiom-brand-accent";
const UI_FONT_KEY = "axiom-ui-font";
const UI_DENSITY_KEY = "axiom-ui-density";

export type ThemeMode = "light" | "dark" | "system";
export type BrandAccentId = "terracotta" | "violet" | "cobalt" | "jade" | "ember";
export type UiFontId = "jakarta" | "dm-sans" | "plex" | "inter" | "system";
export type UiDensity = "comfortable" | "compact";

export interface UiFontPreset {
  id: UiFontId;
  label: string;
  description: string;
  stack: string;
  sample: string;
}

export const UI_FONTS: Record<UiFontId, UiFontPreset> = {
  jakarta: {
    id: "jakarta",
    label: "Plus Jakarta Sans",
    description: "Warm, geometric, crisp — closest to modern flagship apps.",
    stack: '"Plus Jakarta Sans", "Inter", system-ui, sans-serif',
    sample: "Clarity & speed · 142 tabs organized",
  },
  "dm-sans": {
    id: "dm-sans",
    label: "DM Sans",
    description: "Clean, calm, slightly rounded humanist proportions.",
    stack: '"DM Sans", "Inter", system-ui, sans-serif',
    sample: "Good afternoon · Focus mode ready",
  },
  plex: {
    id: "plex",
    label: "IBM Plex Sans",
    description: "Sharp, engineered legibility inspired by precision instruments.",
    stack: '"IBM Plex Sans", "Inter", system-ui, sans-serif',
    sample: "Axiom Browser · 0.42ms render time",
  },
  inter: {
    id: "inter",
    label: "Inter",
    description: "Neutral high-density UI typeface used across developer tools.",
    stack: '"Inter", system-ui, sans-serif',
    sample: "Workspace Hub · Research Papers",
  },
  system: {
    id: "system",
    label: "System UI",
    description: "Follows your OS default font (Segoe UI / SF Pro).",
    stack: 'system-ui, -apple-system, "Segoe UI", sans-serif',
    sample: "Matches your operating system chrome",
  },
};

const VALID_UI_FONTS = new Set<UiFontId>(["jakarta", "dm-sans", "plex", "inter", "system"]);

export interface BrandAccentPreset {
  id: BrandAccentId;
  label: string;
  shortLabel: string;
  light: string;
  dark: string;
  softLight: string;
  softDark: string;
  swatch: string;
}

export const BRAND_ACCENTS: Record<BrandAccentId, BrandAccentPreset> = {
  terracotta: {
    id: "terracotta",
    label: "Axiom Terracotta",
    shortLabel: "Terracotta",
    light: "180 74 38",
    dark: "194 86 47",
    softLight: "250 236 230",
    softDark: "56 32 24",
    swatch: "#C2562F",
  },
  violet: {
    id: "violet",
    label: "Axiom Violet",
    shortLabel: "Violet",
    light: "109 92 246",
    dark: "139 124 255",
    softLight: "237 233 254",
    softDark: "45 40 78",
    swatch: "#8B7CFF",
  },
  cobalt: {
    id: "cobalt",
    label: "Precision Cobalt",
    shortLabel: "Cobalt",
    light: "37 99 235",
    dark: "96 165 250",
    softLight: "219 234 254",
    softDark: "23 37 64",
    swatch: "#3B82F6",
  },
  jade: {
    id: "jade",
    label: "Mineral Jade",
    shortLabel: "Jade",
    light: "15 118 110",
    dark: "45 212 191",
    softLight: "204 251 241",
    softDark: "17 48 45",
    swatch: "#14B8A6",
  },
  ember: {
    id: "ember",
    label: "Solar Ember",
    shortLabel: "Ember",
    light: "217 119 6",
    dark: "245 158 11",
    softLight: "254 243 199",
    softDark: "56 38 14",
    swatch: "#F59E0B",
  },
};

const VALID_BRAND_ACCENTS = new Set<BrandAccentId>(["terracotta", "violet", "cobalt", "jade", "ember"]);

/**
 * Plain light/dark theme. Color schemes (the old gradient swatches: Ocean,
 * Mint, Sunset, …) have been removed entirely — the browser is now either a
 * neutral light or a neutral dark, with no gradients or color shifts.
 *
 * The tab bar and the native window controls follow ONLY this light/dark
 * state (a grayish white for light, a grayish black for dark), never the
 * active web page's color. Custom wallpaper is still supported as a
 * separate concern.
 */
export function useTheme() {
  const [bgImage, setBgImage] = useState<string>("");
  const [bgIsDark, setBgIsDark] = useState(() => localStorage.getItem(BG_DARK_KEY) === "1");
  const [themeMode, setThemeMode] = useState<ThemeMode>(
    () => (localStorage.getItem(THEME_MODE_KEY) as ThemeMode) || "system",
  );
  const [brandAccentId, setBrandAccentIdState] = useState<BrandAccentId>(() => {
    const saved = localStorage.getItem(BRAND_ACCENT_KEY) as BrandAccentId | null;
    return saved && VALID_BRAND_ACCENTS.has(saved) ? saved : "terracotta";
  });
  const [uiFontId, setUiFontIdState] = useState<UiFontId>(() => {
    const saved = localStorage.getItem(UI_FONT_KEY) as UiFontId | null;
    return saved && VALID_UI_FONTS.has(saved) ? saved : "jakarta";
  });
  const [uiDensity, setUiDensityState] = useState<UiDensity>(() => {
    const saved = localStorage.getItem(UI_DENSITY_KEY);
    return saved === "compact" ? "compact" : "comfortable";
  });
  // Whether the OS is in dark mode right now (for "system" mode).
  const [systemDark, setSystemDark] = useState(
    () => typeof window !== "undefined" && window.matchMedia
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false,
  );
  const bgScanRef = useRef(0);

  const isDark = themeMode === "dark" || (themeMode === "system" && systemDark);

  // The tab bar color depends only on the effective light/dark mode.
  // Light = warm stone, dark = warm graphite.
  const tabBarColor = isDark ? "#1F1D1B" : "#E8E4DC";

  // Hydrate custom wallpaper from IndexedDB, migrating any legacy localStorage
  // base64 entry out to free quota.
  useEffect(() => {
    let cancelled = false;
    const scanId = bgScanRef.current;

    async function hydrateWallpaper() {
      let legacy: string | null;
      try {
        legacy = localStorage.getItem(BG_KEY);
      } catch {
        legacy = null;
      }

      if (legacy) {
        await saveWallpaperDataUrl(legacy);
        try {
          localStorage.removeItem(BG_KEY);
        } catch {
          // ignore
        }
        if (cancelled || scanId !== bgScanRef.current) return;
        setBgImage(legacy);
        const dark = await scanWallpaperBrightnessHelper(legacy);
        if (cancelled || scanId !== bgScanRef.current) return;
        setBgIsDark(dark);
        try {
          if (dark) localStorage.setItem(BG_DARK_KEY, "1");
          else localStorage.removeItem(BG_DARK_KEY);
        } catch {
          // ignore
        }
        return;
      }

      const stored = await loadWallpaperDataUrl();
      if (cancelled || scanId !== bgScanRef.current) return;
      if (stored) {
        setBgImage(stored);
      }
    }

    void hydrateWallpaper();
    return () => {
      cancelled = true;
    };
  }, []);

  // Listen for OS color-scheme changes while in "system" mode.
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Apply the theme to the document: toggle .theme-dark on <html> and push
  // the tab bar color into the CSS variable consumed by the tab strip / nav
  // bar. This is the single source of truth — nothing site-adaptive overrides
  // it.
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add("theme-dark");
    else root.classList.remove("theme-dark");
    root.style.setProperty("--tab-bar-bg", tabBarColor);
    const accent = BRAND_ACCENTS[brandAccentId] ?? BRAND_ACCENTS.terracotta;
    root.style.setProperty("--c-primary", isDark ? accent.dark : accent.light);
    root.style.setProperty("--c-on-primary", "255 255 255");
    root.style.setProperty("--c-accent-purple-soft", isDark ? accent.softDark : accent.softLight);
    const fontPreset = UI_FONTS[uiFontId] ?? UI_FONTS.jakarta;
    root.style.setProperty("--font-ui", fontPreset.stack);
    root.setAttribute("data-density", uiDensity);
    // Surface/chrome tokens are derived from --tab-bar-bg in base.css.
  }, [isDark, tabBarColor, brandAccentId, uiFontId, uiDensity]);

  const setBrandAccentId = (id: BrandAccentId) => {
    setBrandAccentIdState(id);
    if (id === "terracotta") localStorage.removeItem(BRAND_ACCENT_KEY);
    else localStorage.setItem(BRAND_ACCENT_KEY, id);
  };

  const setUiFontId = (id: UiFontId) => {
    setUiFontIdState(id);
    if (id === "jakarta") localStorage.removeItem(UI_FONT_KEY);
    else localStorage.setItem(UI_FONT_KEY, id);
  };

  const setUiDensity = (density: UiDensity) => {
    setUiDensityState(density);
    if (density === "comfortable") localStorage.removeItem(UI_DENSITY_KEY);
    else localStorage.setItem(UI_DENSITY_KEY, density);
  };

  // Persist the user's choice. "system" is the default and is stored so a
  // reload keeps following the OS.
  const changeThemeMode = (mode: ThemeMode) => {
    setThemeMode(mode);
    if (mode === "system") localStorage.removeItem(THEME_MODE_KEY);
    else localStorage.setItem(THEME_MODE_KEY, mode);
  };

  /**
   * Sample a user wallpaper so the home-screen text can pick a readable color.
   * Downscaling to 32x32 keeps this cheap even for very large photos.
   */
  function scanWallpaperBrightness(dataUrl: string): Promise<boolean> {
    return scanWallpaperBrightnessHelper(dataUrl);
  }

  const setCustomBg = (dataUrl: string) => {
    const scanId = ++bgScanRef.current;
    setBgImage(dataUrl);
    void saveWallpaperDataUrl(dataUrl);
    try {
      localStorage.removeItem(BG_KEY);
    } catch {
      // ignore
    }
    scanWallpaperBrightness(dataUrl).then((dark) => {
      if (scanId !== bgScanRef.current) return;
      setBgIsDark(dark);
      try {
        if (dark) localStorage.setItem(BG_DARK_KEY, "1");
        else localStorage.removeItem(BG_DARK_KEY);
      } catch {
        // ignore
      }
    });
  };

  const resetBackground = () => {
    bgScanRef.current += 1;
    setBgImage("");
    setBgIsDark(false);
    void clearWallpaperDataUrl();
    try {
      localStorage.removeItem(BG_KEY);
      localStorage.removeItem(BG_DARK_KEY);
    } catch {
      // ignore
    }
  };

  return {
    // Theme mode (light / dark / system) — drives everything.
    themeMode,
    setThemeMode: changeThemeMode,
    isDark,
    brandAccentId,
    setBrandAccentId,
    uiFontId,
    setUiFontId,
    uiDensity,
    setUiDensity,
    // Tab bar color depends only on light/dark — no site-adaptive override.
    tabBarColor,
    // Custom wallpaper (separate from the color-scheme removal).
    bgImage,
    bgIsDark,
    setCustomBg,
    resetBackground,
  };
}
