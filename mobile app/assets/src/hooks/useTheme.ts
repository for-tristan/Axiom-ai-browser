import { useEffect, useRef, useState } from "react";

const BG_KEY = "axiom-bg";
const BG_DARK_KEY = "axiom-bg-dark";
// "light" | "dark" | "system". When "system", we follow the OS preference
// and re-evaluate whenever it changes.
const THEME_MODE_KEY = "axiom-theme-mode";

export type ThemeMode = "light" | "dark" | "system";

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
  const [bgImage, setBgImage] = useState<string>(() => localStorage.getItem(BG_KEY) ?? "");
  const [bgIsDark, setBgIsDark] = useState(() => localStorage.getItem(BG_DARK_KEY) === "1");
  const [themeMode, setThemeMode] = useState<ThemeMode>(
    () => (localStorage.getItem(THEME_MODE_KEY) as ThemeMode) || "system",
  );
  // Whether the OS is in dark mode right now (for "system" mode).
  const [systemDark, setSystemDark] = useState(
    () => typeof window !== "undefined" && window.matchMedia
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false,
  );
  const bgScanRef = useRef(0);

  const isDark = themeMode === "dark" || (themeMode === "system" && systemDark);

  // The tab bar color depends only on the effective light/dark mode.
  // Light = grayish white, dark = grayish black (not pure black/white, so
  // the tab strip still reads as a surface against the page).
  const tabBarColor = isDark ? "#1f2024" : "#d3d6db";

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
    // Surface/chrome tokens are derived from --tab-bar-bg in base.css.
  }, [isDark, tabBarColor]);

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

  const setCustomBg = (dataUrl: string) => {
    const scanId = ++bgScanRef.current;
    setBgImage(dataUrl);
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
    setBgIsDark(false);
    localStorage.removeItem(BG_KEY);
    localStorage.removeItem(BG_DARK_KEY);
  };

  return {
    // Theme mode (light / dark / system) — drives everything.
    themeMode,
    setThemeMode: changeThemeMode,
    isDark,
    // Tab bar color depends only on light/dark — no site-adaptive override.
    tabBarColor,
    // Custom wallpaper (separate from the color-scheme removal).
    bgImage,
    bgIsDark,
    setCustomBg,
    resetBackground,
  };
}
