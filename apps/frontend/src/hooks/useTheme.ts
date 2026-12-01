import { useEffect, useRef, useState } from "react";
import type { ColorTheme } from "../types/browser";

const BG_KEY = "axiom-bg";
const COLOR_KEY = "axiom-bg-color";
const BG_DARK_KEY = "axiom-bg-dark";

export const LIGHT_THEMES: ColorTheme[] = [
  { id: "", name: "Default Light", gradient: "linear-gradient(180deg, #dce4f7 0%, #e2e8f8 40%, #e0d7f3 70%, #d8cdf0 100%)", tabBarColor: "#dce4f7", accentColor: "#7c5cfc" },
  { id: "ocean", name: "Ocean", gradient: "linear-gradient(180deg, #d4e8fb 0%, #b9d6f4 55%, #a5c4ee 100%)", tabBarColor: "#d4e8fb", accentColor: "#3b82f6" },
  { id: "mint", name: "Mint", gradient: "linear-gradient(180deg, #dcf5ec 0%, #c3ebdb 55%, #aee0cb 100%)", tabBarColor: "#dcf5ec", accentColor: "#10b981" },
  { id: "sunset", name: "Sunset", gradient: "linear-gradient(180deg, #fde6d8 0%, #f9cfc4 55%, #f2b9c4 100%)", tabBarColor: "#fde6d8", accentColor: "#f97316" },
  { id: "lavender", name: "Lavender", gradient: "linear-gradient(180deg, #e6dcfa 0%, #d3c4f4 55%, #c0acee 100%)", tabBarColor: "#e6dcfa", accentColor: "#8b5cf6" },
  { id: "rose", name: "Rose", gradient: "linear-gradient(180deg, #fbe0ec 0%, #f6c8dc 55%, #efb0cb 100%)", tabBarColor: "#fbe0ec", accentColor: "#ec4899" },
  { id: "sand", name: "Sand", gradient: "linear-gradient(180deg, #f6ecd9 0%, #eddcbc 55%, #e2cb9f 100%)", tabBarColor: "#f6ecd9", accentColor: "#d97706" },
  { id: "slate", name: "Slate", gradient: "linear-gradient(180deg, #d9dee8 0%, #c2cad9 55%, #aab5ca 100%)", tabBarColor: "#d9dee8", accentColor: "#64748b" },
];

/** Kept for backwards-compat with any code that still imports it.
 *  Dark mode has been removed; this is now an alias for LIGHT_THEMES. */
export const DARK_THEMES = LIGHT_THEMES;
export const COLOR_THEMES = LIGHT_THEMES;

/**
 * Sample a user wallpaper so the home-screen text can pick a readable color
 * instead of drawing a card behind the greeting. Downscaling to 32x32 keeps
 * this cheap even for very large photos.
 */
function scanWallpaperBrightness(dataUrl: string): Promise<boolean> {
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

export function useTheme() {
  const [bgImage, setBgImage] = useState<string>(() => localStorage.getItem(BG_KEY) ?? "");
  const [bgColor, setBgColor] = useState<string>(() => localStorage.getItem(COLOR_KEY) ?? "");
  const [bgIsDark, setBgIsDark] = useState(() => localStorage.getItem(BG_DARK_KEY) === "1");
  const bgScanRef = useRef(0);

  const activeTheme = LIGHT_THEMES.find((t) => t.id === bgColor) ?? null;
  const resolvedTheme = activeTheme ?? LIGHT_THEMES[0];
  const tabBarColor = resolvedTheme.tabBarColor;
  const accentColor = resolvedTheme.accentColor;

  // Make sure no stale .theme-dark class lingers from a previous version
  // that had dark mode. Safe to run once on mount.
  useEffect(() => {
    document.documentElement.classList.remove("theme-dark");
    document.body.classList.remove("theme-dark");
    localStorage.removeItem("axiom-theme-mode");
  }, []);

  // Push the theme-derived colors into CSS variables on :root so every
  // CSS rule that references them updates instantly when the user
  // switches theme. --accent-purple and --accent-light are set here too
  // (derived from the theme's accentColor) so all the existing CSS that
  // uses var(--accent-purple) / var(--accent-light) becomes theme-dynamic
  // without needing to touch every rule. The surface variables are
  // derived from --tab-bar-bg via color-mix in the CSS files.
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--tab-bar-bg", tabBarColor);
    root.style.setProperty("--accent-glow", accentColor);
    root.style.setProperty("--accent-purple", accentColor);
    // --accent-light is a translucent version of the accent for soft fills.
    root.style.setProperty("--accent-light", hexToRgba(accentColor, 0.15));
  }, [tabBarColor, accentColor]);

  // The effective chrome color (app theme OR the active site's color) is
  // pushed to Electron by App.tsx, which owns both values.
  const defaultGradient = LIGHT_THEMES[0].gradient;
  const previewBackground = bgImage
    ? `url(${bgImage})`
    : LIGHT_THEMES.find((t) => t.id === bgColor)?.gradient ?? defaultGradient;

  const chooseColor = (id: string) => {
    bgScanRef.current += 1; // ignore a wallpaper scan still in flight
    setBgImage("");
    setBgColor(id);
    setBgIsDark(false);
    localStorage.removeItem(BG_KEY);
    localStorage.removeItem(BG_DARK_KEY);
    if (id) localStorage.setItem(COLOR_KEY, id);
    else localStorage.removeItem(COLOR_KEY);
  };

  const setCustomBg = (dataUrl: string) => {
    const scanId = ++bgScanRef.current;
    setBgImage(dataUrl);
    setBgColor("");
    localStorage.removeItem(COLOR_KEY);
    localStorage.setItem(BG_KEY, dataUrl);
    scanWallpaperBrightness(dataUrl).then((dark) => {
      if (scanId !== bgScanRef.current) return;
      setBgIsDark(dark);
      if (dark) localStorage.setItem(BG_DARK_KEY, "1");
      else localStorage.removeItem(BG_DARK_KEY);
    });
  };

  const resetBackground = () => {
    bgScanRef.current += 1;
    setBgImage("");
    setBgColor("");
    setBgIsDark(false);
    localStorage.removeItem(BG_KEY);
    localStorage.removeItem(COLOR_KEY);
    localStorage.removeItem(BG_DARK_KEY);
  };

  return {
    isDark: false,
    availableThemes: LIGHT_THEMES,
    bgImage,
    bgIsDark,
    bgColor,
    activeTheme,
    tabBarColor,
    accentColor,
    previewBackground,
    chooseColor,
    setCustomBg,
    resetBackground,
  };
}

/** Convert a #rrggbb hex color to an rgba() string with the given alpha.
 *  Used to derive --accent-light from the theme's accentColor. */
function hexToRgba(hex: string, alpha: number): string {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!m) return `rgba(124, 92, 252, ${alpha})`;
  const r = parseInt(m[1], 16);
  const g = parseInt(m[2], 16);
  const b = parseInt(m[3], 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
