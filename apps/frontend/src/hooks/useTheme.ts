import { useEffect, useState } from "react";

const BG_KEY = "axiom-bg";
const MODE_KEY = "axiom-theme-mode"; // "light" | "dark"

export function useTheme() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem(MODE_KEY);
    if (saved === "dark") return true;
    if (saved === "light") return false;
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  });

  const [bgImage, setBgImage] = useState<string>(() => localStorage.getItem(BG_KEY) ?? "");

  useEffect(() => {
    const mode = isDark ? "dark" : "light";
    localStorage.setItem(MODE_KEY, mode);
    document.documentElement.classList.toggle("theme-dark", isDark);
    document.body.classList.toggle("theme-dark", isDark);
  }, [isDark]);

  useEffect(() => {
    const root = document.documentElement;
    const tabBarBg = isDark ? "#141923" : "#dce4f7";
    const accent = isDark ? "#8b72ff" : "#7c5cfc";
    root.style.setProperty("--tab-bar-bg", tabBarBg);
    root.style.setProperty("--accent-glow", accent);
    root.style.setProperty("--accent-purple", accent);
    root.style.setProperty(
      "--accent-light",
      isDark ? "rgba(139, 114, 255, 0.18)" : "rgba(124, 92, 252, 0.15)"
    );
  }, [isDark]);

  useEffect(() => {
    window.electronAPI?.send?.("theme-changed", {
      isDark,
      tabBarColor: isDark ? "#141923" : "#dce4f7",
    });
  }, [isDark]);

  const previewBackground = bgImage
    ? `url(${bgImage})`
    : isDark
      ? "linear-gradient(180deg, #111622 0%, #171f30 60%, #1d263b 100%)"
      : "linear-gradient(180deg, #dce4f7 0%, #e2e8f8 40%, #e0d7f3 70%, #d8cdf0 100%)";

  const setCustomBg = (dataUrl: string) => {
    setBgImage(dataUrl);
    localStorage.setItem(BG_KEY, dataUrl);
  };

  const resetBackground = () => {
    setBgImage("");
    localStorage.removeItem(BG_KEY);
  };

  return {
    isDark,
    setIsDark,
    toggleDarkMode: () => setIsDark((prev) => !prev),
    bgImage,
    previewBackground,
    setCustomBg,
    resetBackground,
  };
}