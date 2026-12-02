const { app, BrowserWindow, Menu, ipcMain, session, shell, dialog, net, nativeTheme } = require('electron')
const path = require('path')

const DEV_URL = 'http://localhost:5173'

/** @type {BrowserWindow | null} */
let mainWindow = null

// ── Application menu ────────────────────────────────────────────────────
// A minimal menu keeps the app usable on macOS (where apps always have a
// menu bar) without exposing every Electron dev command. DevTools still
// reachable via F12 / right-click → Inspect, and via the View menu.
function installMenu() {
  const isMac = process.platform === 'darwin'
  const template = [
    ...(isMac
      ? [{
          label: app.name,
          submenu: [
            { role: 'about' },
            { type: 'separator' },
            { role: 'services' },
            { type: 'separator' },
            { role: 'hide' },
            { role: 'hideOthers' },
            { role: 'unhide' },
            { type: 'separator' },
            { role: 'quit' },
          ],
        }]
      : []),
    {
      label: 'File',
      submenu: [
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { type: 'separator' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        ...(isMac ? [{ type: 'separator' }, { role: 'front' }] : [{ role: 'close' }]),
      ],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function createWindow() {
  // Initial chrome colors follow the OS dark-mode preference so there's no
  // white flash on cold start for dark-mode users (the renderer defaults to
  // "system" mode and will push the exact colors once loaded). Tab bar:
  // grayish white (light) / grayish black (dark) — no gradients.
  const systemDark = nativeTheme.shouldUseDarkColors
  const initialTabBar = systemDark ? '#1f2024' : '#d3d6db'
  const initialBg = systemDark ? '#15171a' : '#edeff3'
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: initialBg,
    autoHideMenuBar: true,
    title: 'Axiom',
    titleBarStyle: 'hidden',
    // titleBarOverlay draws the native minimize/maximize/close buttons on
    // Windows. The height matches the tab strip (40px) so the controls align
    // with the tabs. The renderer pushes the light/dark tab bar color
    // through the `theme-changed` IPC so the controls match the strip.
    titleBarOverlay: {
      color: initialTabBar,
      symbolColor: systemDark ? '#cbd5e1' : '#4a5568',
      height: 40,
    },
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      preload: path.join(__dirname, 'preload.js'),
      devTools: true,
    },
  })

  win.once('ready-to-show', () => win.show())

  // Show the window if the Vite dev server isn't up yet, so users see the
  // retry screen instead of a blank white frame.
  win.webContents.on('did-fail-load', (_e, _code, description, url) => {
    if (!url.startsWith(DEV_URL)) return
    console.error('Failed to load', url, description)
    const errorHtml = `
      <body style="margin:0;background:#dce4f7;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#4a5568;text-align:center;padding:24px;">
        <div style="background:#fff;border-radius:16px;padding:40px;box-shadow:0 10px 40px rgba(0,0,0,.08);max-width:420px;">
          <div style="font-size:42px;margin-bottom:8px;">🔌</div>
          <h2 style="margin:0 0 8px;font-size:20px;color:#1a202c;">Can't reach the frontend</h2>
          <p style="margin:0 0 20px;font-size:14px;line-height:1.5;">Make sure the Vite dev server is running at <code style="background:#f1f5f9;padding:2px 6px;border-radius:4px;">${DEV_URL}</code>.</p>
          <p style="margin:0 0 20px;font-size:13px;color:#718096;">Run <code style="background:#f1f5f9;padding:2px 6px;border-radius:4px;">npm run dev</code> in <code style="background:#f1f5f9;padding:2px 6px;border-radius:4px;">apps/desktop</code>.</p>
          <button onclick="location.href='${DEV_URL}'" style="padding:10px 22px;border-radius:10px;border:none;background:#7c5cfc;color:#fff;cursor:pointer;font-size:14px;font-weight:600;">Retry</button>
        </div>
      </body>
    `
    win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(errorHtml)}`)
  })

  win.loadURL(DEV_URL)
  mainWindow = win
  return win
}

// ── IPC handlers (registered once, not per-window) ─────────────────────
// Registering inside createWindow() leaks a new handler on every window
// creation and breaks multi-window use. These act on the focused window
// (or mainWindow as fallback), which is the correct behavior for a
// single-window browser app.

function getTargetWindow() {
  return BrowserWindow.getFocusedWindow() || mainWindow
}

ipcMain.on('window-minimize', () => getTargetWindow()?.minimize())
ipcMain.on('window-maximize', () => {
  const w = getTargetWindow()
  if (!w) return
  if (w.isMaximized()) w.unmaximize()
  else w.maximize()
})
ipcMain.on('window-close', () => getTargetWindow()?.close())

// Toggle DevTools — called from the preload's keyboard listener (F12 / Ctrl+Shift+I)
ipcMain.on('toggle-devtools', () => {
  const w = getTargetWindow()
  if (!w) return
  if (w.webContents.isDevToolsOpened()) {
    w.webContents.closeDevTools()
  } else {
    w.webContents.openDevTools({ mode: 'detach' })
  }
})

// ── Downloads ───────────────────────────────────────────────────────────
// Every download in the default session is intercepted here. We assign
// each a unique id, track its progress, and forward updates to the
// renderer via 'download-update' IPC events. The renderer's
// useDownloads hook listens and updates the UI in real time.
//
// Files are saved to the OS "Downloads" folder by default (the user can
// cancel the save dialog to abort). Completed downloads are also
// persisted by the renderer in localStorage so they survive restarts.
//
// IMPORTANT: session.defaultSession is only available AFTER app.whenReady(),
// so the listener is registered in setupDownloads() which is called from
// the whenReady callback below. Registering it at module-load time throws
// "Session can only be received when app is ready".

let nextDownloadId = 1
/** @type {Map<number, { item: Electron.DownloadItem, fileName: string }>} */
const activeDownloads = new Map()

function sendToRenderer(channel, payload) {
  const w = getTargetWindow()
  if (w && !w.isDestroyed()) w.webContents.send(channel, payload)
}

// Register the will-download listener. Must be called after app is ready.
function setupDownloads() {
  // Prompt the user for a save location, then let the download proceed.
  // If the user cancels the dialog, the download is cancelled.
  session.defaultSession.on('will-download', (_event, item) => {
    const id = nextDownloadId++
    const fileName = item.getFilename()
    const totalBytes = item.getTotalBytes()

    // Default save path: OS Downloads folder / filename. The user can
    // change it via the save dialog below.
    const defaultPath = path.join(app.getPath('downloads'), fileName)

    // Show a save dialog so the user can pick where to put the file.
    // If they cancel, we cancel the download entirely.
    dialog.showSaveDialog(getTargetWindow(), {
      title: 'Save Download',
      defaultPath,
    }).then((result) => {
      if (result.canceled || !result.filePath) {
        item.cancel()
        sendToRenderer('download-update', {
          id, state: 'cancelled', fileName, receivedBytes: 0, totalBytes,
        })
        return
      }
      item.setSavePath(result.filePath)
      activeDownloads.set(id, { item, fileName })

      sendToRenderer('download-update', {
        id, state: 'progressing', fileName, savePath: result.filePath,
        receivedBytes: 0, totalBytes, url: item.getURL(),
        mimeType: item.getMimeType(),
      })
    }).catch((err) => {
      console.error('Download save dialog error:', err)
      item.cancel()
    })

    // Progress updates — fired continuously as bytes arrive.
    item.on('updated', (_e, state) => {
      if (state === 'progressing') {
        sendToRenderer('download-update', {
          id, state: 'progressing', fileName,
          receivedBytes: item.getReceivedBytes(),
          totalBytes: item.getTotalBytes(),
        })
      } else if (state === 'interrupted') {
        sendToRenderer('download-update', {
          id, state: 'interrupted', fileName,
          receivedBytes: item.getReceivedBytes(),
          totalBytes: item.getTotalBytes(),
        })
      }
    })

    // Done (completed or cancelled).
    item.once('done', (_e, state) => {
      activeDownloads.delete(id)
      if (state === 'completed') {
        sendToRenderer('download-update', {
          id, state: 'completed', fileName,
          savePath: item.getSavePath(),
          receivedBytes: item.getReceivedBytes(),
          totalBytes: item.getTotalBytes(),
          url: item.getURL(),
          mimeType: item.getMimeType(),
        })
      } else {
        sendToRenderer('download-update', {
          id, state: state === 'cancelled' ? 'cancelled' : 'interrupted',
          fileName, receivedBytes: item.getReceivedBytes(),
          totalBytes: item.getTotalBytes(),
        })
      }
    })
  })
}

// Open a downloaded file in the OS default app.
ipcMain.handle('downloads:open', (_e, filePath) => {
  if (filePath) shell.openPath(filePath)
})

// Reveal a downloaded file in the OS file manager (Finder/Explorer).
ipcMain.handle('downloads:show-in-folder', (_e, filePath) => {
  if (filePath) shell.showItemInFolder(filePath)
})

// Read a local PDF file's bytes for in-app viewing + AI text extraction.
// The renderer opens a PDF in an in-app tab (file:// webview) and needs the
// raw bytes to send to the backend /pdf/text endpoint so the AI can read the
// PDF like a normal page. Returns a Buffer the renderer turns into an
// ArrayBuffer; rejects on missing/unreadable files.
ipcMain.handle('pdf:read-bytes', async (_e, filePath) => {
  if (!filePath || typeof filePath !== 'string') {
    throw new Error('No file path provided.')
  }
  const fs = require('fs/promises')
  // Guard against path traversal / non-pdf extensions is not needed here:
  // the path comes from the user's own drop or download and is opened in-app.
  const buf = await fs.readFile(filePath)
  return buf
})

// Save bytes from a drag-and-dropped PDF to a temp file and return the path,
// so the renderer can open the dropped PDF in an in-app tab just like a
// downloaded PDF. `bytes` is a Uint8Array/Buffer-like from the renderer's
// File.arrayBuffer(); `name` is the original file name (sanitized).
ipcMain.handle('pdf:save-dropped', async (_e, name, bytes) => {
  const fs = require('fs/promises')
  const os = require('os')
  const safe = (typeof name === 'string' && name) ? name.replace(/[\\/]+/g, '_') : 'dropped.pdf'
  if (!/\.pdf$/i.test(safe)) safe = safe + '.pdf'
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'axiom-pdf-'))
  const filePath = path.join(dir, safe)
  const data = Buffer.from(bytes)
  await fs.writeFile(filePath, data)
  return filePath
})

// Pause/resume/cancel an active download.
ipcMain.on('downloads:pause', (_e, id) => {
  const d = activeDownloads.get(id)
  if (d && d.item.isPaused()) d.item.resume()
  else if (d) d.item.pause()
})
ipcMain.on('downloads:cancel', (_e, id) => {
  const d = activeDownloads.get(id)
  if (d) d.item.cancel()
})

// Live search autocomplete for the address bar. This runs in the main
// process because renderers are CORS-restricted, and fails soft: offline or
// on any error it returns an empty list so local suggestions keep working.
// Resolves to [{ text, url? }]; `url` is set only for NAVIGATION rows.
// The UI has no language setting of its own, so suggestions follow the
// OS language ("ar-EG" -> "ar") instead of always being English.
function suggestionLanguage() {
  const locale = app.getLocale().split(/[-_]/)[0].toLowerCase()
  return /^[a-z]{2,3}$/.test(locale) ? locale : 'en'
}

ipcMain.handle('search-suggestions', async (_e, rawQuery) => {
  const query = typeof rawQuery === 'string' ? rawQuery.trim().slice(0, 120) : ''
  if (query.length < 2) return []
  const suggestLanguage = suggestionLanguage()

  try {
    // client=chrome also returns a per-item "google:suggesttype", so a row
    // can be marked NAVIGATION (open it as an address instead of searching).
    // Google puts spelling corrections ("facebok" -> "facebook") first in
    // the list, so the order here is kept as returned.
    const url =
      'https://suggestqueries.google.com/complete/search' +
      `?client=chrome&hl=${suggestLanguage}&oe=utf-8&q=${encodeURIComponent(query)}`
    const response = await net.fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(3500),
    })
    if (!response.ok) return []

    const data = await response.json()
    const items = Array.isArray(data) && Array.isArray(data[1]) ? data[1] : []
    const metadata = Array.isArray(data) ? data[4] : null
    const types = metadata && Array.isArray(metadata['google:suggesttype'])
      ? metadata['google:suggesttype']
      : []

    const suggestions = []
    for (let i = 0; i < items.length && suggestions.length < 6; i++) {
      const text = typeof items[i] === 'string' ? items[i].trim() : ''
      if (!text || text.length > 120) continue
      suggestions.push(types[i] === 'NAVIGATION' ? { text, url: text } : { text })
    }
    return suggestions
  } catch {
    return []
  }
})

// The renderer sends { isDark, tabBarColor } whenever the theme changes
// (mode toggle OR a specific theme pick). We use tabBarColor for the
// overlay background so the native window controls always match the
// tab bar. symbolColor is picked for contrast against that background.
ipcMain.on('theme-changed', (_e, payload) => {
  // Backwards-compat: the old payload was a bare boolean (isDark).
  const isDark = typeof payload === 'boolean' ? payload : payload?.isDark
  const tabBarColor = typeof payload === 'object' && payload?.tabBarColor
    ? payload.tabBarColor
    : (isDark ? '#1f2024' : '#d3d6db')

  try {
    const w = getTargetWindow()
    if (w && typeof w.setTitleBarOverlay === 'function') {
      w.setTitleBarOverlay({
        color: tabBarColor,
        symbolColor: isDark ? '#cbd5e1' : '#4a5568',
        height: 40,
      })
    }
  } catch (err) {
    console.warn('Failed to update titleBarOverlay:', err)
  }
})

// ── App lifecycle ──────────────────────────────────────────────────────
app.whenReady().then(() => {
  installMenu()
  setupDownloads()
  createWindow()

  // macOS: re-create a window when the dock icon is clicked and there are
  // no open windows. Without this the app stays running with no UI.
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  // On macOS apps stay alive until explicitly quit; everywhere else quit.
  if (process.platform !== 'darwin') app.quit()
})
