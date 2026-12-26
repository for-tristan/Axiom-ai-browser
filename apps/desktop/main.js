const { app, BrowserWindow, Menu, ipcMain, session, shell, dialog, net, nativeTheme, webContents } = require('electron')
const path = require('path')

const DEV_URL = 'http://localhost:5173'
const DIST_INDEX = path.join(__dirname, '..', 'frontend', 'dist', 'index.html')
const USE_DIST = app.isPackaged || process.env.AXIOM_USE_DIST === '1'

/** @type {Set<BrowserWindow>} */
const openWindows = new Set()
/** @type {WeakMap<BrowserWindow, string>} */
const windowPartitions = new WeakMap()
/** @type {Map<string, number>} */
const incognitoPartitionCounts = new Map()
let nextIncognitoId = 1

const WINDOW_STATE_DEFAULTS = { width: 1280, height: 800, isMaximized: false }
let windowStateSaveTimer = null

function getWindowStateFile() {
  return path.join(app.getPath('userData'), 'window-state.json')
}

function loadWindowState() {
  try {
    const fs = require('fs')
    const raw = fs.readFileSync(getWindowStateFile(), 'utf8')
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return { ...WINDOW_STATE_DEFAULTS }
    const width = Number.isFinite(parsed.width) && parsed.width >= 900 ? Math.round(parsed.width) : 1280
    const height = Number.isFinite(parsed.height) && parsed.height >= 600 ? Math.round(parsed.height) : 800
    const state = { width, height, isMaximized: Boolean(parsed.isMaximized) }
    if (Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
      state.x = Math.round(parsed.x)
      state.y = Math.round(parsed.y)
    }
    return state
  } catch {
    return { ...WINDOW_STATE_DEFAULTS }
  }
}

function saveWindowStateNow(win) {
  if (!win || win.isDestroyed() || isIncognitoWindow(win)) return
  try {
    const fs = require('fs')
    const isMaximized = win.isMaximized()
    const bounds = isMaximized || win.isMinimized() ? win.getNormalBounds() : win.getBounds()
    const payload = {
      x: Math.round(bounds.x),
      y: Math.round(bounds.y),
      width: Math.max(900, Math.round(bounds.width)),
      height: Math.max(600, Math.round(bounds.height)),
      isMaximized,
    }
    fs.writeFileSync(getWindowStateFile(), JSON.stringify(payload), 'utf8')
  } catch { /* ignore persistence errors */ }
}

function scheduleSaveWindowState(win) {
  if (!win || win.isDestroyed() || isIncognitoWindow(win)) return
  if (windowStateSaveTimer) clearTimeout(windowStateSaveTimer)
  windowStateSaveTimer = setTimeout(() => {
    windowStateSaveTimer = null
    saveWindowStateNow(win)
  }, 300)
}

function isIncognitoWindow(win) {
  return Boolean(win && windowPartitions.has(win))
}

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
          // Accelerator handled in renderer (useKeyboardShortcuts + webview-preload forwarding)
          // to prevent double-firing when focus is in the host renderer.
          click: () => getTargetWindow()?.webContents.send('webview-zoom', 'reset'),
        },
        {
          label: 'Zoom In',
          click: () => getTargetWindow()?.webContents.send('webview-zoom', 'in'),
        },
        {
          label: 'Zoom Out',
          click: () => getTargetWindow()?.webContents.send('webview-zoom', 'out'),
        },
        { type: 'separator' },
        {
          label: 'Command Palette',
          // Accelerator handled in renderer (Ctrl+K / Ctrl+Shift+P) to avoid double-toggling.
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
  const isFirstNonIncognito = !incognito && Array.from(openWindows).every((w) => isIncognitoWindow(w))
  const savedState = isFirstNonIncognito ? loadWindowState() : WINDOW_STATE_DEFAULTS
  const incognitoPartition = incognito ? `temp:incognito-${nextIncognitoId++}` : null

  const win = new BrowserWindow({
    width: savedState.width,
    height: savedState.height,
    ...(savedState.x !== undefined && savedState.y !== undefined ? { x: savedState.x, y: savedState.y } : {}),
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
      // Each incognito window gets a unique throwaway in-memory session
      // (temp:incognito-<id>) so cookies/cache/storage are isolated and dropped
      // when the last window using it closes.
      ...(incognitoPartition ? { partition: incognitoPartition } : {}),
    },
  })

  openWindows.add(win)
  if (incognitoPartition) {
    windowPartitions.set(win, incognitoPartition)
    incognitoPartitionCounts.set(incognitoPartition, (incognitoPartitionCounts.get(incognitoPartition) || 0) + 1)
  }

  win.once('ready-to-show', () => {
    if (isFirstNonIncognito && savedState.isMaximized) win.maximize()
    win.show()
  })

  win.on('maximize', () => {
    sendToWindow(win, 'window-maximized-changed', true)
    scheduleSaveWindowState(win)
  })
  win.on('unmaximize', () => {
    sendToWindow(win, 'window-maximized-changed', false)
    scheduleSaveWindowState(win)
  })
  win.on('resize', () => scheduleSaveWindowState(win))
  win.on('move', () => scheduleSaveWindowState(win))
  win.on('close', () => {
    if (windowStateSaveTimer) {
      clearTimeout(windowStateSaveTimer)
      windowStateSaveTimer = null
    }
    saveWindowStateNow(win)
  })

  win.on('closed', () => {
    openWindows.delete(win)
    if (incognitoPartition) {
      const remaining = (incognitoPartitionCounts.get(incognitoPartition) || 1) - 1
      if (remaining <= 0) {
        incognitoPartitionCounts.delete(incognitoPartition)
        try {
          const incSess = session.fromPartition(incognitoPartition)
          trackedSessions.delete(incSess)
          incSess.clearCache().catch(() => {})
          incSess.clearStorageData().catch(() => {})
        } catch { /* ignore cleanup errors */ }
      } else {
        incognitoPartitionCounts.set(incognitoPartition, remaining)
      }
    }
  })

  // Guard the privileged React host shell from accidental navigation (e.g.
  // drag-dropping non-PDF files like .html or .png onto the window).
  win.webContents.on('will-navigate', (event, targetUrl) => {
    try {
      if (USE_DIST) {
        if (!targetUrl.startsWith('file://')) event.preventDefault()
      } else if (new URL(targetUrl).origin !== new URL(DEV_URL).origin) {
        event.preventDefault()
      }
    } catch {
      event.preventDefault()
    }
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?:|mailto:|tel:)/i.test(url)) {
      shell.openExternal(url).catch(() => {})
    }
    return { action: 'deny' }
  })

  win.webContents.on('will-attach-webview', (_event, webPreferences) => {
    webPreferences.nodeIntegration = false
    webPreferences.contextIsolation = true
    webPreferences.sandbox = true
    webPreferences.preload = path.join(__dirname, 'webview-preload.js')
    if (incognitoPartition) webPreferences.partition = incognitoPartition
  })

  if (USE_DIST) {
    win.loadFile(DIST_INDEX, incognito ? { query: { incognito: '1' } } : undefined)
  } else {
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
  }
  return win
}

// ── IPC handlers (registered once, not per-window) ─────────────────────
// Registering inside createWindow() leaks a new handler on every window
// creation and breaks multi-window use. These act on the focused window
// (or first live open window as fallback).

function getTargetWindow() {
  const focused = BrowserWindow.getFocusedWindow()
  if (focused && !focused.isDestroyed() && openWindows.has(focused)) return focused
  for (const w of openWindows) {
    if (!w.isDestroyed()) return w
  }
  return null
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
// outgoing request for the default session and all tracked sessions. A single
// handler is registered per session and reads the mutable `dntEnabled` flag so
// toggling off never clears unrelated `onBeforeSendHeaders` listeners.
let dntEnabled = false
const trackedSessions = new Set()
const dntAttachedSessions = new WeakSet()
const downloadAttachedSessions = new WeakSet()
const permissionAttachedSessions = new WeakSet()
const permissionCache = new WeakMap()
const allowedPdfPaths = new Set()
const incognitoAllowedPdfPaths = new Set()
const tempPdfDirs = new Set()
const MAX_ALLOWED_PDFS = 200
const MAX_DROPPED_PDF_BYTES = 150 * 1024 * 1024

const SILENT_DENY_PERMISSIONS = new Set([
  'geolocation',
  'notifications',
])

const PROMPT_PERMISSIONS = new Set([
  'media',
  'midi',
  'midiSysex',
  'usb',
  'hid',
  'serial',
  'clipboard-read',
  'pointerLock',
])

const savedPermissions = new Map()
const pendingPermissionPrompts = new Map()

function getPermissionsFile() {
  return path.join(app.getPath('userData'), 'permissions.json')
}

function loadSavedPermissions() {
  try {
    const fs = require('fs')
    const raw = fs.readFileSync(getPermissionsFile(), 'utf8')
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object') {
      for (const [key, value] of Object.entries(parsed)) {
        if (typeof value === 'boolean') savedPermissions.set(key, value)
      }
    }
  } catch { /* file may not exist yet */ }
}

function savePermissions() {
  try {
    const fs = require('fs')
    fs.writeFileSync(getPermissionsFile(), JSON.stringify(Object.fromEntries(savedPermissions)), 'utf8')
  } catch { /* ignore persistence errors */ }
}

function attachPermissionsToSession(sess) {
  if (!sess || permissionAttachedSessions.has(sess)) return
  permissionAttachedSessions.add(sess)
  const isPersistent = typeof sess.isPersistent === 'function' ? sess.isPersistent() : true
  const cache = new Map()
  permissionCache.set(sess, cache)

  sess.setPermissionRequestHandler((wc, permission, callback, details) => {
    if (SILENT_DENY_PERMISSIONS.has(permission)) {
      callback(false)
      return
    }
    if (!PROMPT_PERMISSIONS.has(permission)) {
      callback(true)
      return
    }
    const rawUrl = (details && details.requestingUrl) || (wc && !wc.isDestroyed() ? wc.getURL() : '')
    let origin = ''
    try {
      const parsed = new URL(rawUrl)
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        origin = parsed.origin
      }
    } catch { /* invalid URL */ }
    if (!origin) {
      callback(false)
      return
    }
    const cacheKey = `${origin}|${permission}`
    if (cache.has(cacheKey)) {
      callback(cache.get(cacheKey))
      return
    }
    if (isPersistent && savedPermissions.has(cacheKey)) {
      const remembered = savedPermissions.get(cacheKey)
      cache.set(cacheKey, remembered)
      callback(remembered)
      return
    }

    const pendingKey = `${isPersistent ? 'persistent' : 'incognito'}|${cacheKey}`
    if (pendingPermissionPrompts.has(pendingKey)) {
      pendingPermissionPrompts.get(pendingKey).push(callback)
      return
    }
    const callbacks = [callback]
    pendingPermissionPrompts.set(pendingKey, callbacks)

    const resolveAll = (allowed) => {
      pendingPermissionPrompts.delete(pendingKey)
      for (const cb of callbacks) {
        try { cb(allowed) } catch { /* ignore */ }
      }
    }

    const hostWin = (wc && !wc.isDestroyed() && BrowserWindow.fromWebContents(wc.hostWebContents || wc)) || getTargetWindow()
    const options = {
      type: 'question',
      buttons: ['Block', 'Allow'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
      title: 'Permission Request',
      message: `${origin} wants to access "${permission}"`,
      detail: isPersistent
        ? 'Your choice will be remembered.'
        : 'Your choice will be remembered for this private session.',
    }
    const promptPromise = hostWin && !hostWin.isDestroyed()
      ? dialog.showMessageBox(hostWin, options)
      : dialog.showMessageBox(options)
    promptPromise
      .then((result) => {
        const allowed = result.response === 1
        cache.set(cacheKey, allowed)
        if (isPersistent) {
          savedPermissions.set(cacheKey, allowed)
          savePermissions()
        }
        resolveAll(allowed)
      })
      .catch(() => {
        resolveAll(false)
      })
  })
}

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

function allowPdfPath(filePath, { persist = true } = {}) {
  const resolved = path.resolve(filePath)
  if (!persist) {
    incognitoAllowedPdfPaths.add(resolved)
    return
  }
  allowedPdfPaths.delete(resolved)
  allowedPdfPaths.add(resolved)
  while (allowedPdfPaths.size > MAX_ALLOWED_PDFS) {
    const oldest = allowedPdfPaths.values().next().value
    allowedPdfPaths.delete(oldest)
  }
  saveAllowedPdfPaths()
}

function attachDntToSession(sess) {
  if (!sess || dntAttachedSessions.has(sess)) return
  dntAttachedSessions.add(sess)
  sess.webRequest.onBeforeSendHeaders((details, cb) => {
    if (!dntEnabled) {
      cb({ requestHeaders: details.requestHeaders })
      return
    }
    const headers = { ...(details.requestHeaders || {}), DNT: '1', 'Sec-GPC': '1' }
    cb({ requestHeaders: headers })
  })
}

ipcMain.on('set-dnt', (_e, enabled) => {
  dntEnabled = Boolean(enabled)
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

// Toggle DevTools — called from the preload's keyboard listener:
// - F12 / Ctrl(Cmd)+Shift+I inspects the active guest webview (fallback to host)
// - Ctrl(Cmd)+Alt+Shift+I passes target === 'host' to toggle host shell DevTools
ipcMain.on('toggle-devtools', (event, target) => {
  const w = getSenderWindow(event)
  if (!w || w.isDestroyed()) return
  if (target === 'host') {
    if (w.webContents.isDevToolsOpened()) w.webContents.closeDevTools()
    else w.webContents.openDevTools({ mode: 'detach' })
    return
  }
  let guestWc = null
  const focusedWc = webContents.getFocusedWebContents()
  if (
    focusedWc &&
    !focusedWc.isDestroyed() &&
    focusedWc.getType() === 'webview' &&
    focusedWc.hostWebContents &&
    focusedWc.hostWebContents.id === w.webContents.id
  ) {
    guestWc = focusedWc
  } else if (typeof target === 'number') {
    const candidate = webContents.fromId(target)
    if (
      candidate &&
      !candidate.isDestroyed() &&
      candidate.getType() === 'webview' &&
      candidate.hostWebContents &&
      candidate.hostWebContents.id === w.webContents.id
    ) {
      guestWc = candidate
    }
  } else {
    guestWc = webContents.getAllWebContents().find(
      (wc) =>
        !wc.isDestroyed() &&
        wc.getType() === 'webview' &&
        wc.hostWebContents &&
        wc.hostWebContents.id === w.webContents.id &&
        wc.isDevToolsOpened()
    ) || null
  }
  const devTarget = guestWc || w.webContents
  if (devTarget.isDevToolsOpened()) devTarget.closeDevTools()
  else devTarget.openDevTools({ mode: 'detach' })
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

ipcMain.on('webview:set-audio-muted', (event, payload) => {
  try {
    const webContentsId = payload?.webContentsId
    if (typeof webContentsId !== 'number') return
    const wc = webContents.fromId(webContentsId)
    if (
      wc &&
      !wc.isDestroyed() &&
      wc.getType() === 'webview' &&
      wc.hostWebContents &&
      wc.hostWebContents.id === event.sender.id
    ) {
      wc.setAudioMuted(Boolean(payload.muted))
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
/** @type {Map<string, { item: Electron.DownloadItem, fileName: string, targetWin: BrowserWindow | null, lastEmitTime: number, lastReceivedBytes: number, speedBytesPerSec: number }>} */
const activeDownloads = new Map()
// Settings → Downloads: when false, downloads save straight to the OS
// Downloads folder without a save dialog. Flipped from the renderer via IPC.
let alwaysAskDownloads = true

const DOWNLOAD_THROTTLE_MS = 150

function sendToWindow(win, channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
}

function sendToRenderer(channel, payload) {
  sendToWindow(getTargetWindow(), channel, payload)
}

function sanitizeDownloadFileName(rawName) {
  const base = path.basename(String(rawName || 'download'))
  const cleaned = base.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/^\.+/, '').trim()
  return cleaned || 'download'
}

function getUniqueSavePath(dir, fileName) {
  const fs = require('fs')
  const ext = path.extname(fileName)
  const stem = fileName.slice(0, fileName.length - ext.length) || 'download'
  let candidate = path.join(dir, fileName)
  let counter = 1
  while (fs.existsSync(candidate) && counter < 10000) {
    candidate = path.join(dir, `${stem} (${counter})${ext}`)
    counter++
  }
  return candidate
}

function updateWindowProgressBar(win) {
  if (!win || win.isDestroyed()) return
  let received = 0
  let total = 0
  let activeCount = 0
  let hasIndeterminate = false
  for (const d of activeDownloads.values()) {
    if (d.targetWin !== win || d.item.isPaused()) continue
    activeCount++
    const t = d.item.getTotalBytes()
    const r = d.item.getReceivedBytes()
    if (t > 0) {
      total += t
      received += Math.min(r, t)
    } else {
      hasIndeterminate = true
    }
  }
  if (activeCount === 0) {
    win.setProgressBar(-1)
  } else if (total > 0 && !hasIndeterminate) {
    win.setProgressBar(Math.min(1, Math.max(0, received / total)))
  } else {
    win.setProgressBar(2)
  }
}

// Register the will-download listener on a session (idempotent via WeakSet).
function attachDownloadsToSession(sess) {
  if (!sess || downloadAttachedSessions.has(sess)) return
  downloadAttachedSessions.add(sess)

  // Prompt the user for a save location, then let the download proceed.
  // If the user cancels the dialog, the download is cancelled.
  sess.on('will-download', (_event, item, wc) => {
    let targetWin = null
    if (wc && !wc.isDestroyed()) {
      targetWin = BrowserWindow.fromWebContents(wc.hostWebContents || wc)
    }
    if (!targetWin || targetWin.isDestroyed()) targetWin = getTargetWindow()

    const isIncognito = isIncognitoWindow(targetWin)
    const id = `${Date.now()}-${nextDownloadId++}`
    const fileName = sanitizeDownloadFileName(item.getFilename())
    const totalBytes = item.getTotalBytes()
    const downloadsDir = app.getPath('downloads')

    // Default save path: OS Downloads folder / sanitized filename.
    const defaultPath = path.join(downloadsDir, fileName)
    const emit = (payload) => {
      const win = (targetWin && !targetWin.isDestroyed()) ? targetWin : getTargetWindow()
      sendToWindow(win, 'download-update', payload)
    }

    const beginDownload = (savePath) => {
      if (savePath) item.setSavePath(savePath)
      const now = Date.now()
      activeDownloads.set(id, {
        item,
        fileName,
        targetWin,
        lastEmitTime: now,
        lastReceivedBytes: 0,
        speedBytesPerSec: 0,
      })
      emit({
        id, state: 'progressing', fileName, savePath,
        receivedBytes: 0, totalBytes, url: item.getURL(),
        mimeType: item.getMimeType(),
        isPaused: false,
        speedBytesPerSec: 0,
        etaSeconds: null,
      })
      updateWindowProgressBar(targetWin)
    }

    if (alwaysAskDownloads) {
      // Use Electron's built-in Save As dialog (single prompt) instead of
      // calling dialog.showSaveDialog() asynchronously alongside it.
      item.setSaveDialogOptions({
        title: 'Save Download',
        defaultPath,
      })
      beginDownload(undefined)
    } else {
      beginDownload(getUniqueSavePath(downloadsDir, fileName))
    }

    // Progress updates — throttled (~150ms) with smoothed speed + ETA.
    item.on('updated', (_e, state) => {
      const record = activeDownloads.get(id)
      const receivedBytes = item.getReceivedBytes()
      const currentTotal = item.getTotalBytes()
      const resolvedPath = item.getSavePath() || undefined
      const resolvedName = resolvedPath ? path.basename(resolvedPath) : fileName
      if (record && resolvedName !== record.fileName) {
        record.fileName = resolvedName
      }
      if (state === 'progressing') {
        const now = Date.now()
        if (record && now - record.lastEmitTime < DOWNLOAD_THROTTLE_MS) return
        let speedBytesPerSec = 0
        let etaSeconds = null
        if (record) {
          const elapsedSec = (now - record.lastEmitTime) / 1000
          const deltaBytes = receivedBytes - record.lastReceivedBytes
          if (elapsedSec > 0 && deltaBytes >= 0) {
            const instantSpeed = deltaBytes / elapsedSec
            record.speedBytesPerSec = record.speedBytesPerSec > 0
              ? record.speedBytesPerSec * 0.6 + instantSpeed * 0.4
              : instantSpeed
          }
          record.lastEmitTime = now
          record.lastReceivedBytes = receivedBytes
          speedBytesPerSec = Math.round(record.speedBytesPerSec)
          const remaining = currentTotal > 0 ? Math.max(0, currentTotal - receivedBytes) : 0
          etaSeconds = speedBytesPerSec > 0 && remaining > 0
            ? Math.ceil(remaining / speedBytesPerSec)
            : null
        }
        emit({
          id, state: 'progressing', fileName: resolvedName,
          savePath: resolvedPath,
          receivedBytes,
          totalBytes: currentTotal,
          isPaused: item.isPaused(),
          speedBytesPerSec,
          etaSeconds,
        })
        updateWindowProgressBar(targetWin)
      } else if (state === 'interrupted') {
        emit({
          id, state: 'interrupted', fileName: resolvedName,
          savePath: resolvedPath,
          receivedBytes,
          totalBytes: currentTotal,
          isPaused: item.isPaused(),
          speedBytesPerSec: 0,
          etaSeconds: null,
        })
        updateWindowProgressBar(targetWin)
      }
    })

    // Done (completed or cancelled).
    item.once('done', (_e, state) => {
      activeDownloads.delete(id)
      updateWindowProgressBar(targetWin)
      const resolvedPath = item.getSavePath() || undefined
      const resolvedName = resolvedPath ? path.basename(resolvedPath) : fileName
      if (state === 'completed') {
        if (resolvedPath && /\.pdf$/i.test(resolvedPath)) {
          allowPdfPath(resolvedPath, { persist: !isIncognito })
        }
        emit({
          id, state: 'completed', fileName: resolvedName,
          savePath: resolvedPath,
          receivedBytes: item.getReceivedBytes(),
          totalBytes: item.getTotalBytes(),
          url: item.getURL(),
          mimeType: item.getMimeType(),
          speedBytesPerSec: 0,
          etaSeconds: 0,
        })
      } else {
        emit({
          id, state: state === 'cancelled' ? 'cancelled' : 'interrupted',
          fileName: resolvedName, receivedBytes: item.getReceivedBytes(),
          totalBytes: item.getTotalBytes(),
          speedBytesPerSec: 0,
          etaSeconds: null,
        })
      }
    })
  })
}

function setupDownloads() {
  attachDownloadsToSession(session.defaultSession)
}

// Open a downloaded file in the OS default app.
ipcMain.handle('downloads:open', async (_e, filePath) => {
  if (typeof filePath !== 'string' || !filePath) {
    return { ok: false, error: 'No file path provided.' }
  }
  const fs = require('fs')
  const resolved = path.resolve(filePath)
  if (!fs.existsSync(resolved)) {
    return { ok: false, error: 'File no longer exists on disk.' }
  }
  try {
    const err = await shell.openPath(resolved)
    if (err) {
      shell.showItemInFolder(resolved)
      return { ok: false, error: err }
    }
    return { ok: true }
  } catch (e) {
    shell.showItemInFolder(resolved)
    return { ok: false, error: String(e?.message || e) }
  }
})

// Reveal a downloaded file in the OS file manager (Finder/Explorer).
ipcMain.handle('downloads:show-in-folder', (_e, filePath) => {
  if (typeof filePath === 'string' && filePath) shell.showItemInFolder(filePath)
})

// Safely route mailto: / tel: links to the OS default handler (UX review #13).
ipcMain.handle('open-external-url', (_e, url) => {
  if (typeof url === 'string' && /^(mailto|tel):/i.test(url)) {
    return shell.openExternal(url).then(() => true).catch(() => false)
  }
  return false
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
  if (!allowedPdfPaths.has(resolved) && !incognitoAllowedPdfPaths.has(resolved)) {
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
  const senderWin = getSenderWindow(_e)
  allowPdfPath(filePath, { persist: !isIncognitoWindow(senderWin) })
  return filePath
})

// Pause/resume/cancel an active download.
ipcMain.on('downloads:pause', (_e, id) => {
  const d = activeDownloads.get(id)
  if (!d) return
  if (d.item.isPaused()) d.item.resume()
  else d.item.pause()
  const win = (d.targetWin && !d.targetWin.isDestroyed()) ? d.targetWin : getTargetWindow()
  sendToWindow(win, 'download-update', {
    id,
    state: 'progressing',
    fileName: d.fileName,
    receivedBytes: d.item.getReceivedBytes(),
    totalBytes: d.item.getTotalBytes(),
    isPaused: d.item.isPaused(),
  })
  updateWindowProgressBar(win)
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
const gotSingleInstanceLock = app.requestSingleInstanceLock()

if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const win = getTargetWindow()
    if (win) {
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    } else if (app.isReady()) {
      createWindow()
    }
  })

  app.whenReady().then(() => {
    attachDntToSession(session.defaultSession)
    attachPermissionsToSession(session.defaultSession)

    app.on('session-created', (sess) => {
      trackedSessions.add(sess)
      attachDownloadsToSession(sess)
      attachPermissionsToSession(sess)
      attachDntToSession(sess)
    })

    app.on('web-contents-created', (_event, contents) => {
      if (contents.getType() !== 'webview') return
      contents.setWindowOpenHandler(({ url, disposition, features }) => {
        const hostWin = (contents.hostWebContents && BrowserWindow.fromWebContents(contents.hostWebContents)) || getTargetWindow()
        // Route mailto:/tel: links to the OS handler safely.
        if (/^(mailto|tel):/i.test(url)) {
          shell.openExternal(url).catch(() => {})
          return { action: 'deny' }
        }
        const isHttp = /^https?:\/\//i.test(url)
        if (!isHttp) return { action: 'deny' }

        const hasPopupSize = typeof features === 'string' && /\b(width|height)\s*=/i.test(features)
        let isAuthOrCheckout = false
        try {
          const u = new URL(url)
          const host = u.hostname.toLowerCase()
          const pathAndSearch = (u.pathname + u.search).toLowerCase()
          isAuthOrCheckout =
            /^(accounts\.google\.com|login\.microsoftonline\.com|login\.live\.com|appleid\.apple\.com|auth0\.com|.*\.auth0\.com|.*\.okta\.com|checkout\.stripe\.com|www\.paypal\.com)$/.test(host) ||
            /\/(oauth|oauth2|sso|signin|sign-in|login|auth|authorize|checkout)\b/.test(pathAndSearch)
        } catch { /* ignore invalid URL */ }

        if (disposition === 'new-window' || hasPopupSize || isAuthOrCheckout) {
          const parseDim = (name, fallback, min, max) => {
            if (typeof features !== 'string') return fallback
            const m = features.match(new RegExp(`\\b${name}\\s*=\\s*(\\d+)`, 'i'))
            if (!m) return fallback
            return Math.min(max, Math.max(min, Number(m[1])))
          }
          return {
            action: 'allow',
            overrideBrowserWindowOptions: {
              parent: hostWin && !hostWin.isDestroyed() ? hostWin : undefined,
              width: parseDim('width', 520, 320, 1280),
              height: parseDim('height', 680, 400, 960),
              minWidth: 320,
              minHeight: 400,
              autoHideMenuBar: true,
              webPreferences: {
                nodeIntegration: false,
                contextIsolation: true,
                sandbox: true,
                preload: undefined,
                session: contents.session,
              },
            },
          }
        }

        sendToWindow(hostWin, 'webview-open-url', {
          url,
          background: disposition === 'background-tab',
        })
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
      contents.on('render-process-gone', (_event, details) => {
        const hostWin = (contents.hostWebContents && BrowserWindow.fromWebContents(contents.hostWebContents)) || getTargetWindow()
        sendToWindow(hostWin, 'webview-crashed', {
          webContentsId: contents.id,
          reason: details?.reason || 'crashed',
          exitCode: details?.exitCode ?? -1,
        })
      })
      contents.on('unresponsive', () => {
        const hostWin = (contents.hostWebContents && BrowserWindow.fromWebContents(contents.hostWebContents)) || getTargetWindow()
        sendToWindow(hostWin, 'webview-crashed', {
          webContentsId: contents.id,
          reason: 'unresponsive',
          exitCode: -1,
        })
      })
    })

    installMenu()
    loadAllowedPdfPaths()
    loadSavedPermissions()
    setupDownloads()
    createWindow()

    // macOS: re-create a window when the dock icon is clicked and there are
    // no open windows. Without this the app stays running with no UI.
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
}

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
