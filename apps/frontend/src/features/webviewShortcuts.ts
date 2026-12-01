/**
 * Tab shortcuts inside the page.
 *
 * A webview is a separate guest process, so key presses that happen while
 * the page has focus never reach the browser UI's own keydown listener.
 * This script is injected into every webview and forwards the tab-related
 * Ctrl/Cmd combos through a console message, which App.tsx turns back into
 * a keydown event on the window.
 */
const SHORTCUT_PREFIX = "AXIOM_KEY:";

/** Decode the message emitted by WEBVIEW_SHORTCUTS_SCRIPT. */
export function parseShortcutMessage(
  message: string,
): { key: string; shiftKey: boolean } | null {
  const index = message.indexOf(SHORTCUT_PREFIX);
  if (index === -1) return null;

  const payload = message.slice(index + SHORTCUT_PREFIX.length);
  if (payload.length < 2 || payload.length > 5) return null;
  const key = payload.slice(1);
  const valid =
    ["t", "w", "d", "l", "h", "b", "j", ",", "r", "tab"].includes(key) || /^[1-9]$/.test(key);
  if (!valid) return null;

  return { key: key === "tab" ? "Tab" : key, shiftKey: payload[0] === "1" };
}

export const WEBVIEW_SHORTCUTS_SCRIPT = `
(function () {
  if (window.__axiomKeys) return;
  window.__axiomKeys = true;
  document.addEventListener('keydown', function (event) {
    var mod = event.ctrlKey || event.metaKey;
    if (!mod || event.altKey) return;
    var key = event.key.toLowerCase();
    var shift = event.shiftKey ? '1' : '0';
    // 'd' is only a browser shortcut with Shift (duplicate tab); plain
    // Ctrl+D is left to the page.
    var handled = key === 't' || key === 'w' || key === 'l' || key === 'h' ||
      key === 'b' || key === 'j' || key === ',' || key === 'r' || key === 'tab' ||
      (key === 'd' && event.shiftKey) || /^[1-9]$/.test(key);
    if (!handled) return;
    event.preventDefault();
    event.stopPropagation();
    console.log('AXIOM_KEY:' + shift + key);
  }, true);
})();
`;
