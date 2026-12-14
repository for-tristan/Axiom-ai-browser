const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
  // ── Window controls ────────────────────────────────────────────────
  minimize: () => ipcRenderer.send('window-minimize'),
  maximize: () => ipcRenderer.send('window-maximize'),
  close: () => ipcRenderer.send('window-close'),

  // ── Generic IPC ────────────────────────────────────────────────────
  on: (channel, callback) => {
    const subscription = (_event, ...args) => callback(...args)

    ipcRenderer.on(channel, subscription)

    return () => {
      ipcRenderer.removeListener(channel, subscription)
    }
  },

  send: (channel, data) => ipcRenderer.send(channel, data),
  invoke: (channel, data) => ipcRenderer.invoke(channel, data),

  // ── DevTools ───────────────────────────────────────────────────────
  toggleDevTools: () => ipcRenderer.send('toggle-devtools'),

  // ── Address bar autocomplete ───────────────────────────────────────
  getSearchSuggestions: (query) =>
    ipcRenderer.invoke('search-suggestions', query),

  // ── Downloads ──────────────────────────────────────────────────────
  onDownloadUpdate: (callback) => {
    const subscription = (_event, payload) => callback(payload)

    ipcRenderer.on('download-update', subscription)

    return () => {
      ipcRenderer.removeListener('download-update', subscription)
    }
  },

  openFile: (filePath) =>
    ipcRenderer.invoke('downloads:open', filePath),

  showInFolder: (filePath) =>
    ipcRenderer.invoke('downloads:show-in-folder', filePath),

  pauseDownload: (id) =>
    ipcRenderer.send('downloads:pause', id),

  cancelDownload: (id) =>
    ipcRenderer.send('downloads:cancel', id),

  retryDownload: (id, url) =>
    ipcRenderer.invoke('downloads:retry', { id, url }),

  // ── In-app PDF viewing ──────────────────────────────────────────────
  readPdfBytes: (filePath) =>
    ipcRenderer.invoke('pdf:read-bytes', filePath),

  saveDroppedPdf: (name, bytes) =>
    ipcRenderer.invoke('pdf:save-dropped', name, bytes),
})

// ── DevTools keyboard shortcut ─────────────────────────────────────────

window.addEventListener(
  'keydown',
  (e) => {
    if (
      e.key === 'F12' ||
      (e.ctrlKey &&
        e.shiftKey &&
        (e.key === 'I' || e.key === 'i'))
    ) {
      e.preventDefault()
      e.stopPropagation()
      ipcRenderer.send('toggle-devtools')
    }
  },
  true
)