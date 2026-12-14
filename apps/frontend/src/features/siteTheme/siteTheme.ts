import type { CSSProperties } from "react";

/**
 * Site-adaptive chrome colors.
 *
 * The active webview reports the page's dominant background color (or its
 * <meta name="theme-color">) through a console message. This module parses
 * that message and turns the raw color into the CSS variables used by the
 * tab strip, navigation bar and address bar, so the browser chrome blends
 * with whatever site is open (e.g. YouTube in dark mode).
 */
export interface SiteTheme {
  r: number;
  g: number;
  b: number;
  isDark: boolean;
  /** "background" = sampled from the page, "theme-color" = meta tag. */
  source: "background" | "theme-color";
}

const SITE_THEME_PREFIX = "AXIOM_SITE_THEME:";

/** Parse the console message emitted by SITE_THEME_SCRIPT. */
export function parseSiteThemeMessage(message: string): SiteTheme | null {
  const index = message.indexOf(SITE_THEME_PREFIX);
  if (index === -1) return null;

  try {
    const data = JSON.parse(message.slice(index + SITE_THEME_PREFIX.length)) as {
      r?: unknown;
      g?: unknown;
      b?: unknown;
      isDark?: unknown;
      source?: unknown;
    };
    if (
      typeof data.r !== "number" ||
      typeof data.g !== "number" ||
      typeof data.b !== "number"
    ) {
      return null;
    }
    return {
      r: clamp(data.r),
      g: clamp(data.g),
      b: clamp(data.b),
      isDark: Boolean(data.isDark),
      source: data.source === "theme-color" ? "theme-color" : "background",
    };
  } catch {
    return null;
  }
}

/**
 * Solid hex string for a site's chrome background.
 * Hex is used because Electron's `setTitleBarOverlay({ color })` expects a
 * hex color and silently ignores `rgb()` strings.
 */
export function chromeColor(theme: SiteTheme): string {
  return toCss(theme);
}

/** Hex string matching the tab strip (`--chrome-strip`), used for the native
 *  window controls so they blend into the strip instead of the toolbar. */
export function chromeStripColor(theme: SiteTheme): string {
  const base = { r: theme.r, g: theme.g, b: theme.b };
  const towards = theme.isDark
    ? { r: 255, g: 255, b: 255 }
    : { r: 0, g: 0, b: 0 };
  return toCss(mix(base, towards, theme.isDark ? 0.1 : 0.06));
}

/**
 * Build the CSS custom properties applied to `.browser-window` while a site
 * theme is active. Chrome-specific variables drive the tab strip, navigation
 * bar and address bar; the --ai-* variables let the assistant panel follow
 * the same light/dark surface. Everything else (modals, home page) keeps the
 * user's chosen app theme.
 */
export function siteThemeStyle(theme: SiteTheme): CSSProperties {
  const base = { r: theme.r, g: theme.g, b: theme.b };
  // Light pages get slightly gray surfaces; dark pages get slightly lighter
  // surfaces (like Chrome's dark theme).
  const towards = theme.isDark
    ? { r: 255, g: 255, b: 255 }
    : { r: 0, g: 0, b: 0 };

  const vars: Record<string, string> = {
    "--chrome-bg": toCss(base),
    "--chrome-strip": toCss(mix(base, towards, theme.isDark ? 0.1 : 0.06)),
    "--chrome-surface": toCss(mix(base, towards, theme.isDark ? 0.14 : 0.05)),
    "--chrome-hover": toCss(mix(base, towards, theme.isDark ? 0.2 : 0.1)),
    "--chrome-border": theme.isDark
      ? "rgba(255, 255, 255, 0.1)"
      : "rgba(0, 0, 0, 0.1)",
    "--chrome-fg": theme.isDark ? "#f1f3f4" : "#202124",
    "--chrome-muted": theme.isDark
      ? "rgba(241, 243, 244, 0.65)"
      : "rgba(32, 33, 36, 0.6)",
    // Assistant panel: same light/dark decision as the tab strip, built from
    // the page's own color so the chat feels part of the current site.
    // The accent color is intentionally left alone — it stays the user's.
    "--ai-bg": rgba(mix(base, towards, theme.isDark ? 0.06 : 0.03), 0.94),
    "--ai-surface": rgba(mix(base, towards, theme.isDark ? 0.14 : 0.04), 0.98),
    "--ai-subtle": theme.isDark ? "rgba(255, 255, 255, 0.05)" : "rgba(15, 23, 42, 0.03)",
    "--ai-hover": theme.isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(15, 23, 42, 0.06)",
    "--ai-border": theme.isDark ? "rgba(255, 255, 255, 0.1)" : "rgba(15, 23, 42, 0.1)",
    "--ai-fg": theme.isDark ? "#f1f3f4" : "#202124",
    "--ai-muted": theme.isDark
      ? "rgba(241, 243, 244, 0.68)"
      : "rgba(32, 33, 36, 0.62)",
    "--ai-shadow": theme.isDark
      ? "0 10px 35px rgba(0, 0, 0, 0.5)"
      : "0 10px 35px rgba(0, 0, 0, 0.06)",
  };

  return vars as CSSProperties;
}

function clamp(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function mix(
  color: { r: number; g: number; b: number },
  towards: { r: number; g: number; b: number },
  amount: number,
): { r: number; g: number; b: number } {
  return {
    r: clamp(color.r + (towards.r - color.r) * amount),
    g: clamp(color.g + (towards.g - color.g) * amount),
    b: clamp(color.b + (towards.b - color.b) * amount),
  };
}

function toCss(color: { r: number; g: number; b: number }): string {
  const hex = (value: number) => clamp(value).toString(16).padStart(2, "0");
  return `#${hex(color.r)}${hex(color.g)}${hex(color.b)}`;
}

/** Translucent variant used for the assistant's glassy surfaces. */
function rgba(color: { r: number; g: number; b: number }, alpha: number): string {
  return `rgba(${clamp(color.r)}, ${clamp(color.g)}, ${clamp(color.b)}, ${alpha})`;
}

/**
 * Script injected into every webview via executeJavaScript.
 *
 * It samples the page background (walking body → html → meta theme-color),
 * computes its luminance, and reports the result through console.log. A
 * MutationObserver keeps it in sync when a site toggles dark mode (YouTube
 * sets the `dark` attribute on <html>) or changes its theme-color meta tag.
 */
export const SITE_THEME_SCRIPT = `
(function () {
  var PREFIX = 'AXIOM_SITE_THEME:';
  var last = '';

  function parseColor(input) {
    if (!input) return null;
    input = String(input).trim();
    var m = input.match(/^rgba?\\(([^)]+)\\)$/i);
    if (m) {
      var p = m[1].split(/[,\\s\\/]+/).filter(Boolean);
      if (p.length < 3) return null;
      var r = parseFloat(p[0]);
      var g = parseFloat(p[1]);
      var b = parseFloat(p[2]);
      var a = p.length > 3 ? parseFloat(p[3]) : 1;
      if ([r, g, b, a].some(function (v) { return isNaN(v); })) return null;
      return { r: r, g: g, b: b, a: a };
    }
    if (input.charAt(0) === '#') {
      var hex = input.slice(1);
      if (hex.length === 3) {
        hex = hex.split('').map(function (c) { return c + c; }).join('');
      }
      var alpha = 1;
      if (hex.length === 8) {
        alpha = parseInt(hex.slice(6, 8), 16) / 255;
        hex = hex.slice(0, 6);
      }
      if (hex.length !== 6) return null;
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: alpha
      };
    }
    return null;
  }

  // Fallback parser for named / hsl / modern colors (canvas normalizes them).
  function parseAnyColor(input) {
    var direct = parseColor(input);
    if (direct) return direct;
    if (!input) return null;
    try {
      var canvas = document.createElement('canvas');
      var ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#010203';
      ctx.fillStyle = input;
      return parseColor(ctx.fillStyle);
    } catch (e) {
      return null;
    }
  }

  function overWhite(color) {
    var a = color.a;
    return {
      r: Math.round(color.r * a + 255 * (1 - a)),
      g: Math.round(color.g * a + 255 * (1 - a)),
      b: Math.round(color.b * a + 255 * (1 - a))
    };
  }

  function luminance(color) {
    function channel(v) {
      v = v / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    }
    return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
  }

  function readColor(el) {
    if (!el) return null;
    var raw = getComputedStyle(el).backgroundColor;
    var parsed = parseColor(raw);
    if (!parsed || parsed.a <= 0.01) return null;
    return parsed.a >= 0.99 ? parsed : overWhite(parsed);
  }

  function sample() {
    var bodyColor = readColor(document.body);
    var htmlColor = readColor(document.documentElement);
    var bg = bodyColor || htmlColor;
    var source = 'background';

    if (!bg) {
      var meta = document.querySelector('meta[name="theme-color"]');
      var metaColor = meta ? parseAnyColor(meta.getAttribute('content')) : null;
      if (metaColor) {
        bg = overWhite(metaColor);
        source = 'theme-color';
      } else {
        bg = { r: 255, g: 255, b: 255 };
      }
    }

    var payload = {
      r: Math.round(bg.r),
      g: Math.round(bg.g),
      b: Math.round(bg.b),
      isDark: luminance(bg) < 0.45,
      source: source
    };
    var key = JSON.stringify(payload);
    if (key === last) return;
    last = key;
    console.log(PREFIX + key);
  }

  var timer = null;
  function schedule() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(sample, 120);
  }

  if (window.__axiomThemeObserver) {
    try { window.__axiomThemeObserver.disconnect(); } catch (e) {}
  }

  sample();
  // Re-sample on a tight ramp: the first read at dom-ready usually runs
  // before stylesheets finish, so the early retries catch the real color
  // fast (CSS typically lands within ~200-600ms). The later ones cover
  // slow sites and JS-driven themes.
  [80, 200, 400, 700, 1100, 1600, 2600].forEach(function (delay) {
    setTimeout(sample, delay);
  });
  // Stylesheet/img completion is not an attribute change, so the observer
  // below misses it — sample explicitly once the page finished loading.
  window.addEventListener('load', schedule);

  var observer = new MutationObserver(schedule);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class', 'style', 'dark', 'data-theme', 'data-color-mode', 'data-dark']
  });
  if (document.body) {
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ['class', 'style', 'dark', 'data-theme', 'data-color-mode', 'data-dark']
    });
  }
  if (document.head) {
    observer.observe(document.head, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['content', 'name', 'media']
    });
  }
  window.__axiomThemeObserver = observer;

  var darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  if (darkQuery && darkQuery.addEventListener) {
    darkQuery.addEventListener('change', schedule);
  }
})();
`;
