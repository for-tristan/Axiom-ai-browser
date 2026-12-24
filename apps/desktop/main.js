const { app, BrowserWindow, Menu, ipcMain, session, shell, dialog, net, nativeTheme, webContents } = require('electron')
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
        { role: 'toggleDevTools' },
        { type: 'separator' },
        {
          label: 'Actual Size',
          accelerator: 'CommandOrControl+0',
          click: () => getTargetWindow()?.webContents.send('webview-zoom', 'reset'),
        },
        {
          label: 'Zoom In',
          accelerator: 'CommandOrControl+=',
          click: () => getTargetWindow()?.webContents.send('webview-zoom', 'in'),
        },
        {
          label: 'Zoom Out',
          accelerator: 'CommandOrControl+-',
          click: () => getTargetWindow()?.webContents.send('webview-zoom', 'out'),
        },
        { type: 'separator' },
        {
          label: 'Command Palette',
          accelerator: 'CommandOrControl+Shift+P',
          click: () => getTargetWindow()?.webContents.send('toggle-command-palette'),
        },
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

function createWindow({ incognito = false } = {}) {
  // Initial background follows the OS dark-mode preference so there's no white
  // flash on cold start for dark-mode users. The renderer pushes the exact
  // colors once loaded.
  const systemDark = nativeTheme.shouldUseDarkColors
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
    // Fully frameless: the renderer's TabBar owns the minimize/maximize/close
    // controls (wired through preload IPC) and the drag region
    // (-webkit-app-region: drag on the chrome). No native title bar / overlay →
    // no mismatched control-strip background, and the custom chrome is
    // canonical on every platform. Frameless windows stay resizable.
    frame: false,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      preload: path.join(__dirname, 'preload.js'),
      devTools: true,
      // An incognito window uses a throwaway in-memory session (temp: prefix)
      // so cookies/cache/storage are dropped when the window closes.
      ...(incognito ? { partition: 'temp:incognito' } : {}),
    },
  })

  win.once('ready-to-show', () => win.show())
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null
  })

  win.webContents.on('will-attach-webview', (_event, webPreferences) => {
    webPreferences.nodeIntegration = false
    webPreferences.contextIsolation = true
    webPreferences.sandbox = true
    webPreferences.preload = path.join(__dirname, 'webview-preload.js')
    if (incognito) webPreferences.partition = 'temp:incognito'
  })

  // Show the window if the Vite dev server isn't up yet, so users see the
  // retry screen instead of a blank white frame.
  win.webContents.on('did-fail-load', (_e, _code, description, url, isMainFrame) => {
    if (!isMainFrame || !url.startsWith(DEV_URL)) return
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

  win.loadURL(incognito ? `${DEV_URL}?incognito=1` : DEV_URL)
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

function getSenderWindow(event) {
  return (event?.sender && BrowserWindow.fromWebContents(event.sender)) || getTargetWindow()
}

ipcMain.on('window-minimize', (event) => getSenderWindow(event)?.minimize())
ipcMain.on('window-maximize', (event) => {
  const w = getSenderWindow(event)
  if (!w) return
  if (w.isMaximized()) w.unmaximize()
  else w.maximize()
})
ipcMain.on('window-close', (event) => getSenderWindow(event)?.close())

// Control center → window actions. New Window opens another browser window;
// New Incognito Window opens one on a throwaway in-memory session. Both reuse
// createWindow() so the chrome/preload/drag region are identical.
ipcMain.on('window-new', () => createWindow())
ipcMain.on('window-new-incognito', () => createWindow({ incognito: true }))

// Control center → Clear Browsing Data. Clears network cache, cookies and
// service workers for the default session and all tracked sessions. The
// renderer separately clears its own localStorage-backed history/downloads
// lists. localStorage is intentionally NOT cleared here — it holds the app's
// bookmarks/history/settings.
ipcMain.handle('clear-browsing-data', async () => {
  try {
    const sessions = [session.defaultSession, ...trackedSessions]
    await Promise.all(sessions.map(async (sess) => {
      await sess.clearCache()
      await sess.clearStorageData({
        storages: ['cookies', 'serviceworkers', 'cachestorage', 'shadercache'],
      })
    }))
    return true
  } catch (err) {
    console.error('clear-browsing-data failed:', err)
    return false
  }
})

ipcMain.handle('workspace:clear-session', async (_e, workspaceId) => {
  if (!workspaceId || typeof workspaceId !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(workspaceId)) return false
  try {
    const sess = session.fromPartition(`persist:ws-${workspaceId}`)
    await sess.clearCache()
    await sess.clearStorageData({
      storages: ['cookies', 'serviceworkers', 'cachestorage', 'shadercache', 'localstorage', 'indexdb'],
    })
    return true
  } catch {
    return false
  }
})

// Settings → Privacy: toggle the Do Not Track header (+ Sec-GPC) on every
// outgoing request for the default session and all tracked sessions. Removing
// the handler restores the browser default (no DNT header).
let dntEnabled = false
const trackedSessions = new Set()
const downloadAttachedSessions = new WeakSet()
const allowedPdfPaths = new Set()
const tempPdfDirs = new Set()
const MAX_ALLOWED_PDFS = 200
const MAX_DROPPED_PDF_BYTES = 150 * 1024 * 1024

function getAllowedPdfsFile() {
  return path.join(app.getPath('userData'), 'allowed-pdfs.json')
}

function loadAllowedPdfPaths() {
  try {
    const fs = require('fs')
    const raw = fs.readFileSync(getAllowedPdfsFile(), 'utf8')
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      for (const p of parsed.slice(-MAX_ALLOWED_PDFS)) {
        if (typeof p === 'string') allowedPdfPaths.add(path.resolve(p))
      }
    }
  } catch { /* file may not exist yet */ }
}

function saveAllowedPdfPaths() {
  try {
    const fs = require('fs')
    const list = Array.from(allowedPdfPaths).slice(-MAX_ALLOWED_PDFS)
    fs.writeFileSync(getAllowedPdfsFile(), JSON.stringify(list), 'utf8')
  } catch { /* ignore persistence errors */ }
}

function allowPdfPath(filePath) {
  const resolved = path.resolve(filePath)
  allowedPdfPaths.delete(resolved)
  allowedPdfPaths.add(resolved)
  while (allowedPdfPaths.size > MAX_ALLOWED_PDFS) {
    const oldest = allowedPdfPaths.values().next().value
    allowedPdfPaths.delete(oldest)
  }
  saveAllowedPdfPaths()
}

function applyDntToSession(sess, enabled) {
  if (enabled) {
    sess.webRequest.onBeforeSendHeaders((details, cb) => {
      const headers = { ...(details.requestHeaders || {}), DNT: '1', 'Sec-GPC': '1' }
      cb({ requestHeaders: headers })
    })
  } else {
    sess.webRequest.onBeforeSendHeaders(null)
  }
}
ipcMain.on('set-dnt', (_e, enabled) => {
  dntEnabled = Boolean(enabled)
  try {
    applyDntToSession(session.defaultSession, dntEnabled)
    for (const sess of trackedSessions) {
      applyDntToSession(sess, dntEnabled)
    }
  } catch (err) {
    console.warn('set-dnt failed:', err)
  }
})

// Settings → Downloads: toggle the save dialog. When off, downloads save
// straight to the OS Downloads folder.
ipcMain.on('set-always-ask-downloads', (_e, enabled) => {
  alwaysAskDownloads = enabled !== false
})

// Settings → Downloads: open the OS Downloads folder in the file manager.
ipcMain.handle('open-downloads-folder', () => {
  shell.openPath(app.getPath('downloads'))
})

// Toggle DevTools — called from the preload's keyboard listener (F12 / Ctrl+Shift+I)
ipcMain.on('toggle-devtools', (event) => {
  const w = getSenderWindow(event)
  if (!w) return
  if (w.webContents.isDevToolsOpened()) {
    w.webContents.closeDevTools()
  } else {
    w.webContents.openDevTools({ mode: 'detach' })
  }
})

// ── Webview Context Menu, Image Actions & Thumbnail Capture ─────────────
ipcMain.on('webview:inspect', (event, { webContentsId, x, y }) => {
  try {
    const wc = webContents.fromId(webContentsId)
    if (wc && !wc.isDestroyed() && wc.hostWebContents && wc.hostWebContents.id === event.sender.id) {
      wc.inspectElement(Math.round(x), Math.round(y))
    }
  } catch { /* ignore */ }
})

ipcMain.on('webview:copy-image', (event, { webContentsId, x, y }) => {
  try {
    const wc = webContents.fromId(webContentsId)
    if (wc && !wc.isDestroyed() && wc.hostWebContents && wc.hostWebContents.id === event.sender.id) {
      wc.copyImageAt(Math.round(x), Math.round(y))
    }
  } catch { /* ignore */ }
})

ipcMain.on('webview:save-image', (event, { webContentsId, url }) => {
  try {
    if (typeof url !== 'string' || !/^(https?:|data:image\/)/i.test(url)) return
    const wc = webContents.fromId(webContentsId)
    if (wc && !wc.isDestroyed() && wc.hostWebContents && wc.hostWebContents.id === event.sender.id) {
      wc.downloadURL(url)
    }
  } catch { /* ignore */ }
})

ipcMain.handle('webview:capture-thumbnail', async (event, webContentsId) => {
  try {
    const wc = webContents.fromId(webContentsId)
    if (!wc || wc.isDestroyed() || !wc.hostWebContents || wc.hostWebContents.id !== event.sender.id) return null
    const img = await wc.capturePage()
    if (img.isEmpty()) return null
    const resized = img.resize({ width: 420 })
    return 'data:image/jpeg;base64,' + resized.toJPEG(72).toString('base64')
  } catch {
    return null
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
/** @type {Map<string, { item: Electron.DownloadItem, fileName: string }>} */
const activeDownloads = new Map()
// Settings → Downloads: when false, downloads save straight to the OS
// Downloads folder without a save dialog. Flipped from the renderer via IPC.
let alwaysAskDownloads = true

function sendToWindow(win, channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
}

function sendToRenderer(channel, payload) {
  sendToWindow(getTargetWindow(), channel, payload)
}

// Register the will-download listener on a session (idempotent via WeakSet).
function attachDownloadsToSession(sess) {
  if (!sess || downloadAttachedSessions.has(sess)) return
  downloadAttachedSessions.add(sess)

  // Prompt the user for a save location, then let the download proceed.
  // If the user cancels the dialog, the download is cancelled.
  sess.on('will-download', (_event, item) => {
    const id = `${Date.now()}-${nextDownloadId++}`
    const fileName = path.basename(item.getFilename())
    const totalBytes = item.getTotalBytes()

    // Default save path: OS Downloads folder / filename. The user can
    // change it via the save dialog below.
    const defaultPath = path.join(app.getPath('downloads'), fileName)

    // Show a save dialog so the user can pick where to put the file.
    // If they cancel, we cancel the download entirely.
    // "Always ask where to save" (default on) shows the save dialog; when off,
    // the file saves straight to the OS Downloads folder without prompting.
    const beginDownload = (savePath) => {
      item.setSavePath(savePath)
      activeDownloads.set(id, { item, fileName })
      sendToRenderer('download-update', {
        id, state: 'progressing', fileName, savePath,
        receivedBytes: 0, totalBytes, url: item.getURL(),
        mimeType: item.getMimeType(),
        isPaused: false,
      })
    }
    if (alwaysAskDownloads) {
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
        beginDownload(result.filePath)
      }).catch((err) => {
        console.error('Download save dialog error:', err)
        item.cancel()
      })
    } else {
      beginDownload(defaultPath)
    }

    // Progress updates — fired continuously as bytes arrive.
    item.on('updated', (_e, state) => {
      if (state === 'progressing') {
        sendToRenderer('download-update', {
          id, state: 'progressing', fileName,
          receivedBytes: item.getReceivedBytes(),
          totalBytes: item.getTotalBytes(),
          isPaused: item.isPaused(),
        })
      } else if (state === 'interrupted') {
        sendToRenderer('download-update', {
          id, state: 'interrupted', fileName,
          receivedBytes: item.getReceivedBytes(),
          totalBytes: item.getTotalBytes(),
          isPaused: item.isPaused(),
        })
      }
    })

    // Done (completed or cancelled).
    item.once('done', (_e, state) => {
      activeDownloads.delete(id)
      if (state === 'completed') {
        const savedPath = item.getSavePath()
        if (savedPath && /\.pdf$/i.test(savedPath)) {
          allowPdfPath(savedPath)
        }
        sendToRenderer('download-update', {
          id, state: 'completed', fileName,
          savePath: savedPath,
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

function setupDownloads() {
  attachDownloadsToSession(session.defaultSession)
}

// Open a downloaded file in the OS default app.
ipcMain.handle('downloads:open', (_e, filePath) => {
  if (typeof filePath === 'string' && filePath) shell.openPath(filePath)
})

// Reveal a downloaded file in the OS file manager (Finder/Explorer).
ipcMain.handle('downloads:show-in-folder', (_e, filePath) => {
  if (typeof filePath === 'string' && filePath) shell.showItemInFolder(filePath)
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
  const resolved = path.resolve(filePath)
  if (!allowedPdfPaths.has(resolved)) {
    throw new Error('Access denied: PDF path is not allowlisted.')
  }
  const fs = require('fs/promises')
  const buf = await fs.readFile(resolved)
  return buf
})

// Save bytes from a drag-and-dropped PDF to a temp file and return the path,
// so the renderer can open the dropped PDF in an in-app tab just like a
// downloaded PDF. `bytes` is a Uint8Array/Buffer-like from the renderer's
// File.arrayBuffer(); `name` is the original file name (sanitized).
ipcMain.handle('pdf:save-dropped', async (_e, name, bytes) => {
  const fs = require('fs/promises')
  const os = require('os')
  const data = Buffer.from(bytes)
  if (data.byteLength > MAX_DROPPED_PDF_BYTES) {
    throw new Error('Dropped PDF exceeds the 150 MB size limit.')
  }
  let safe = (typeof name === 'string' && name) ? name.replace(/[\\/]+/g, '_') : 'dropped.pdf'
  if (!/\.pdf$/i.test(safe)) safe = safe + '.pdf'
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'axiom-pdf-'))
  tempPdfDirs.add(dir)
  const filePath = path.join(dir, safe)
  await fs.writeFile(filePath, data)
  allowPdfPath(filePath)
  return filePath
})

// Pause/resume/cancel an active download.
ipcMain.on('downloads:pause', (_e, id) => {
  const d = activeDownloads.get(id)
  if (!d) return
  if (d.item.isPaused()) d.item.resume()
  else d.item.pause()
  sendToRenderer('download-update', {
    id,
    state: 'progressing',
    fileName: d.fileName,
    receivedBytes: d.item.getReceivedBytes(),
    totalBytes: d.item.getTotalBytes(),
    isPaused: d.item.isPaused(),
  })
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
ipcMain.on('theme-changed', (event, payload) => {
  // Backwards-compat: the old payload was a bare boolean (isDark).
  const isDark = typeof payload === 'boolean' ? payload : payload?.isDark
  const tabBarColor = typeof payload === 'object' && payload?.tabBarColor
    ? payload.tabBarColor
    : (isDark ? '#1f2024' : '#d3d6db')

  try {
    const w = getSenderWindow(event)
    if (w && !w.isDestroyed()) {
      w.setBackgroundColor(tabBarColor)
    }
  } catch (err) {
    console.warn('Failed to update window background color:', err)
  }
})

// ── App lifecycle ──────────────────────────────────────────────────────
app.whenReady().then(() => {
  app.on('session-created', (sess) => {
    trackedSessions.add(sess)
    attachDownloadsToSession(sess)
    if (dntEnabled) applyDntToSession(sess, true)
  })

  app.on('web-contents-created', (_event, contents) => {
    if (contents.getType() !== 'webview') return
    contents.setWindowOpenHandler(({ url, disposition }) => {
      if (/^https?:\/\//i.test(url)) {
        const hostWin = (contents.hostWebContents && BrowserWindow.fromWebContents(contents.hostWebContents)) || getTargetWindow()
        sendToWindow(hostWin, 'webview-open-url', {
          url,
          background: disposition === 'background-tab',
        })
      }
      return { action: 'deny' }
    })
    contents.on('context-menu', (event, params) => {
      event.preventDefault()
      const hostWin = (contents.hostWebContents && BrowserWindow.fromWebContents(contents.hostWebContents)) || getTargetWindow()
      sendToWindow(hostWin, 'webview-context-menu', {
        webContentsId: contents.id,
        x: params.x,
        y: params.y,
        linkURL: params.linkURL || '',
        srcURL: params.srcURL || '',
        mediaType: params.mediaType || 'none',
        selectionText: params.selectionText || '',
        isEditable: Boolean(params.isEditable),
        pageURL: params.pageURL || '',
      })
    })
    contents.on('audio-state-changed', (event) => {
      const audible = typeof event?.audible === 'boolean'
        ? event.audible
        : contents.isCurrentlyAudible()
      const hostWin = (contents.hostWebContents && BrowserWindow.fromWebContents(contents.hostWebContents)) || getTargetWindow()
      sendToWindow(hostWin, 'webview-audio-state', {
        webContentsId: contents.id,
        audible: Boolean(audible),
      })
    })
  })

  installMenu()
  loadAllowedPdfPaths()
  setupDownloads()
  createWindow()

  // macOS: re-create a window when the dock icon is clicked and there are
  // no open windows. Without this the app stays running with no UI.
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  const fs = require('fs')
  for (const dir of tempPdfDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true })
    } catch { /* ignore cleanup errors */ }
  }
  tempPdfDirs.clear()
})

app.on('window-all-closed', () => {
  // On macOS apps stay alive until explicitly quit; everywhere else quit.
  if (process.platform !== 'darwin') app.quit()
})
