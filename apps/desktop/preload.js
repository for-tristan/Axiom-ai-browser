const { contextBridge, ipcRenderer } = require('electron');

const ALLOWED_ON_CHANNELS = new Set([
  'webview-zoom',
  'toggle-command-palette',
  'webview-context-menu',
  'webview-audio-state',
  'webview-open-url',
  'download-update',
  'window-maximized-changed',
  'webview-crashed',
]);

const ALLOWED_SEND_CHANNELS = new Set([
  'theme-changed',
]);

contextBridge.exposeInMainWorld('electronAPI', {
  // ── Window controls ────────────────────────────────────────────────
  minimize: () => ipcRenderer.send('window-minimize'),
  maximize: () => ipcRenderer.send('window-maximize'),
  close: () => ipcRenderer.send('window-close'),
  // Control center → window actions
  newWindow: () => ipcRenderer.send('window-new'),
  newIncognitoWindow: () => ipcRenderer.send('window-new-incognito'),
  // Control center → Clear Browsing Data (cache + cookies + service workers)
  clearBrowsingData: () => ipcRenderer.invoke('clear-browsing-data'),
  // Workspace → clear isolated partition cache + storage
  clearWorkspaceSession: (workspaceId) => ipcRenderer.invoke('workspace:clear-session', workspaceId),
  // Settings → Privacy: toggle Do Not Track header on outgoing requests
  setDnt: (enabled) => ipcRenderer.send('set-dnt', enabled),
  // Settings → Downloads: toggle the save dialog
  setAlwaysAskDownloads: (enabled) => ipcRenderer.send('set-always-ask-downloads', enabled),
  // Settings → Downloads: open the OS Downloads folder
  openDownloadsFolder: () => ipcRenderer.invoke('open-downloads-folder'),

  // ── Allowlisted generic IPC (on/send) ──────────────────────────────
  on: (channel, callback) => {
    if (!ALLOWED_ON_CHANNELS.has(channel)) return () => {};
    const subscription = (_event, ...args) => callback(...args);
    ipcRenderer.on(channel, subscription);
    return () => ipcRenderer.removeListener(channel, subscription);
  },
  send: (channel, data) => {
    if (!ALLOWED_SEND_CHANNELS.has(channel)) return;
    ipcRenderer.send(channel, data);
  },

  // ── DevTools ───────────────────────────────────────────────────────
  toggleDevTools: (target) => ipcRenderer.send('toggle-devtools', target),

  // ── Webview actions & thumbnails ───────────────────────────────────
  inspectWebviewElement: (webContentsId, x, y) => ipcRenderer.send('webview:inspect', { webContentsId, x, y }),
  copyWebviewImageAt: (webContentsId, x, y) => ipcRenderer.send('webview:copy-image', { webContentsId, x, y }),
  saveWebviewImage: (webContentsId, url) => ipcRenderer.send('webview:save-image', { webContentsId, url }),
  setWebviewAudioMuted: (webContentsId, muted) => ipcRenderer.send('webview:set-audio-muted', { webContentsId, muted }),
  captureWebviewThumbnail: (webContentsId) => ipcRenderer.invoke('webview:capture-thumbnail', webContentsId),

  // ── Address bar autocomplete ───────────────────────────────────────
  getSearchSuggestions: (query) => ipcRenderer.invoke('search-suggestions', query),

  // ── Downloads ──────────────────────────────────────────────────────
  onDownloadUpdate: (callback) => {
    const subscription = (_event, payload) => callback(payload);
    ipcRenderer.on('download-update', subscription);
    return () => ipcRenderer.removeListener('download-update', subscription);
  },
  openFile: (filePath) => ipcRenderer.invoke('downloads:open', filePath),
  showInFolder: (filePath) => ipcRenderer.invoke('downloads:show-in-folder', filePath),
  pauseDownload: (id) => ipcRenderer.send('downloads:pause', id),
  cancelDownload: (id) => ipcRenderer.send('downloads:cancel', id),

  // ── In-app PDF viewing ──────────────────────────────────────────────
  // Read a local PDF file's bytes so the renderer can render it in-app and
  // send the bytes to the backend for text extraction ( getPageContent for
  // PDF tabs). Returns an ArrayBuffer.
  readPdfBytes: (filePath) => ipcRenderer.invoke('pdf:read-bytes', filePath),
  // Save bytes dropped onto the window (drag-and-drop) to a temp file and
  // return its absolute path, so the renderer can open the dropped PDF in an
  // in-app tab (file:// webview) the same way it opens a downloaded PDF.
  saveDroppedPdf: (name, bytes) => ipcRenderer.invoke('pdf:save-dropped', name, bytes),
  // Open mailto: / tel: links via OS handler (UX review #13).
  openExternalUrl: (url) => ipcRenderer.invoke('open-external-url', url),
});

// Keyboard shortcut for DevTools — listen at the window level so it
// works even when focus is inside a webview. This runs in the renderer
// process (the preload script), so it can intercept keys before the page.
window.addEventListener('keydown', (e) => {
  const ctrlOrCmd = e.ctrlKey || e.metaKey;
  const key = (e.key || '').toLowerCase();
  // Ctrl/Cmd+Alt+Shift+I → Host shell DevTools
  if (ctrlOrCmd && e.altKey && e.shiftKey && key === 'i') {
    e.preventDefault();
    e.stopPropagation();
    ipcRenderer.send('toggle-devtools', 'host');
    return;
  }
  // F12 or Ctrl/Cmd+Shift+I → Active guest webview DevTools (fallback to host)
  if (e.key === 'F12' || (ctrlOrCmd && !e.altKey && e.shiftKey && key === 'i')) {
    e.preventDefault();
    e.stopPropagation();
    ipcRenderer.send('toggle-devtools');
  }
}, true); // useCapture=true so we catch it before the page
