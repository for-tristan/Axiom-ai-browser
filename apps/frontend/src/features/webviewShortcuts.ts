/**
 * Tab and browser shortcuts inside the page.
 *
 * A webview is a separate guest process, so key presses that happen while
 * the page has focus never reach the browser UI's own keydown listener.
 * This script is injected into every webview and forwards browser-level
 * shortcuts through a console message, which App.tsx turns back into
 * a keydown event on the window.
 */
const SHORTCUT_PREFIX = "AXIOM_KEY:";

const KEY_CASE_MAP: Record<string, string> = {
  tab: "Tab",
  f5: "F5",
  arrowleft: "ArrowLeft",
  arrowright: "ArrowRight",
  escape: "Escape",
  delete: "Delete",
  backspace: "Backspace",
};

const VALID_CTRL_KEYS = new Set([
  "t", "w", "d", "l", "h", "b", "j", ",", "r", "tab",
  "n", "p", "f", "k", "\\", "=", "+", "-", "_", "0", "delete", "backspace",
  "1", "2", "3", "4", "5", "6", "7", "8", "9",
]);

/** Decode the message emitted by WEBVIEW_SHORTCUTS_SCRIPT. */
export function parseShortcutMessage(
  message: string,
): { key: string; ctrlKey: boolean; shiftKey: boolean; altKey: boolean } | null {
  const index = message.indexOf(SHORTCUT_PREFIX);
  if (index === -1) return null;

  const payload = message.slice(index + SHORTCUT_PREFIX.length);
  if (payload.length < 4 || payload.length > 16) return null;

  const ctrlKey = payload[0] === "1";
  const shiftKey = payload[1] === "1";
  const altKey = payload[2] === "1";
  const rawKey = payload.slice(3);

  const isAllowed =
    (ctrlKey && VALID_CTRL_KEYS.has(rawKey)) ||
    (!ctrlKey && !altKey && (rawKey === "f5" || rawKey === "escape")) ||
    (!ctrlKey && altKey && (rawKey === "arrowleft" || rawKey === "arrowright"));

  if (!isAllowed) return null;

  return {
    key: KEY_CASE_MAP[rawKey] ?? rawKey,
    ctrlKey,
    shiftKey,
    altKey,
  };
}

export const WEBVIEW_SHORTCUTS_SCRIPT = `
(function () {
  if (window.__axiomKeys) return;
  window.__axiomKeys = true;
  document.addEventListener('keydown', function (event) {
    var mod = event.ctrlKey || event.metaKey;
    var key = event.key.toLowerCase();
    var ctrl = mod ? '1' : '0';
    var shift = event.shiftKey ? '1' : '0';
    var alt = event.altKey ? '1' : '0';

    if (mod && !event.altKey) {
      var handledCtrl =
        key === 't' || key === 'w' || key === 'l' || key === 'h' ||
        key === 'b' || key === 'j' || key === ',' || key === 'r' ||
        key === 'tab' || key === 'd' || key === 'n' || key === 'p' ||
        key === 'f' || key === 'k' || key === '\\\\' || key === '=' || key === '+' ||
        key === '-' || key === '_' || key === '0' ||
        ((key === 'delete' || key === 'backspace') && event.shiftKey) ||
        /^[1-9]$/.test(key);
      if (!handledCtrl) return;
      event.preventDefault();
      event.stopPropagation();
      console.log('AXIOM_KEY:' + ctrl + shift + alt + key);
      return;
    }

    if (!mod && !event.altKey && (key === 'f5' || key === 'escape')) {
      if (key === 'f5') {
        event.preventDefault();
        event.stopPropagation();
      }
      console.log('AXIOM_KEY:' + ctrl + shift + alt + key);
      return;
    }

    if (!mod && event.altKey && (key === 'arrowleft' || key === 'arrowright')) {
      event.preventDefault();
      event.stopPropagation();
      console.log('AXIOM_KEY:' + ctrl + shift + alt + key);
    }
  }, true);
})();
`;
