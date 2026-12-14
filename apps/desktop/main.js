const {
  app,
  BrowserWindow,
  Menu,
  ipcMain,
  session,
  shell,
  dialog,
  net,
  nativeTheme,
} = require('electron')

const path = require('path')

const DEV_URL = 'http://localhost:5173'

/** @type {BrowserWindow | null} */
let mainWindow = null

// ── Application menu ────────────────────────────────────────────────────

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
        ...(isMac
          ? [{ type: 'separator' }, { role: 'front' }]
          : [{ role: 'close' }]),
      ],
    },
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

// ── Window ──────────────────────────────────────────────────────────────

function createWindow() {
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

  win.webContents.on(
    'did-fail-load',
    (_e, _code, description, url) => {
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

      win.loadURL(
        `data:text/html;charset=utf-8,${encodeURIComponent(errorHtml)}`
      )
    }
  )

  win.loadURL(DEV_URL)
  mainWindow = win

  return win
}

// ── IPC helpers ─────────────────────────────────────────────────────────

function getTargetWindow() {
  return BrowserWindow.getFocusedWindow() || mainWindow
}

ipcMain.on('window-minimize', () => {
  getTargetWindow()?.minimize()
})

ipcMain.on('window-maximize', () => {
  const w = getTargetWindow()
  if (!w) return

  if (w.isMaximized()) {
    w.unmaximize()
  } else {
    w.maximize()
  }
})

ipcMain.on('window-close', () => {
  getTargetWindow()?.close()
})

// ── DevTools ────────────────────────────────────────────────────────────

ipcMain.on('toggle-devtools', () => {
  const w = getTargetWindow()
  if (!w) return

  if (w.webContents.isDevToolsOpened()) {
    w.webContents.closeDevTools()
  } else {
    w.webContents.openDevTools({ mode: 'detach' })
  }
})

// ── Downloads ────────────────────────────────────────────────────────────

let nextDownloadId = 1

/** @type {Map<number, { item: Electron.DownloadItem, fileName: string }>} */
const activeDownloads = new Map()

function sendToRenderer(channel, payload) {
  const w = getTargetWindow()

  if (w && !w.isDestroyed()) {
    w.webContents.send(channel, payload)
  }
}

function setupDownloads() {
  session.defaultSession.on('will-download', async (_event, item) => {
    const id = nextDownloadId++
    const fileName = item.getFilename()
    const url = item.getURL()
    const mimeType = item.getMimeType()
    const totalBytes = item.getTotalBytes()

    try {
      const defaultPath = path.join(
        app.getPath('downloads'),
        fileName
      )

      const result = await dialog.showSaveDialog(getTargetWindow(), {
        title: 'Save Download',
        defaultPath,
      })

      if (result.canceled || !result.filePath) {
        item.cancel()

        sendToRenderer('download-update', {
          id,
          state: 'cancelled',
          fileName,
          receivedBytes: 0,
          totalBytes,
          url,
          mimeType,
        })

        return
      }

      item.setSavePath(result.filePath)

      activeDownloads.set(id, {
        item,
        fileName,
      })

      sendToRenderer('download-update', {
        id,
        state: 'progressing',
        fileName,
        savePath: result.filePath,
        receivedBytes: item.getReceivedBytes(),
        totalBytes: item.getTotalBytes(),
        url,
        mimeType,
      })
    } catch (error) {
      console.error('Download setup failed:', error)

      item.cancel()

      sendToRenderer('download-update', {
        id,
        state: 'interrupted',
        fileName,
        receivedBytes: item.getReceivedBytes(),
        totalBytes: item.getTotalBytes(),
        url,
        mimeType,
      })

      return
    }

    item.on('updated', (_event, state) => {
      const receivedBytes = item.getReceivedBytes()
      const currentTotalBytes = item.getTotalBytes()

      if (state === 'progressing') {
        sendToRenderer('download-update', {
          id,
          state: item.isPaused() ? 'paused' : 'progressing',
          fileName,
          savePath: item.getSavePath(),
          receivedBytes,
          totalBytes: currentTotalBytes,
          url: item.getURL(),
          mimeType: item.getMimeType(),
        })
      } else if (state === 'interrupted') {
        activeDownloads.delete(id)

        sendToRenderer('download-update', {
          id,
          state: 'interrupted',
          fileName,
          receivedBytes,
          totalBytes: currentTotalBytes,
          url: item.getURL(),
          mimeType: item.getMimeType(),
        })
      }
    })

    item.once('done', (_event, state) => {
      activeDownloads.delete(id)

      sendToRenderer('download-update', {
        id,
        state:
          state === 'completed'
            ? 'completed'
            : state === 'cancelled'
              ? 'cancelled'
              : 'interrupted',
        fileName,
        savePath: item.getSavePath(),
        receivedBytes: item.getReceivedBytes(),
        totalBytes: item.getTotalBytes(),
        url: item.getURL(),
        mimeType: item.getMimeType(),
      })
    })
  })
}

// Retry a direct HTTP/HTTPS download.
ipcMain.handle('downloads:retry', async (_event, { url } = {}) => {
  if (typeof url !== 'string' || !url.trim()) {
    throw new Error('A valid download URL is required.')
  }

  let parsedUrl

  try {
    parsedUrl = new URL(url)
  } catch {
    throw new Error('Invalid download URL.')
  }

  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    throw new Error('Only HTTP and HTTPS downloads are supported.')
  }

  try {
    session.defaultSession.downloadURL(parsedUrl.toString())
    return true
  } catch (error) {
    console.error('Retry download failed:', error)
    throw new Error('Could not start the download again.')
  }
})

// Open a downloaded file.
ipcMain.handle('downloads:open', (_event, filePath) => {
  if (filePath) {
    return shell.openPath(filePath)
  }
})

// Reveal a downloaded file in the file manager.
ipcMain.handle('downloads:show-in-folder', (_event, filePath) => {
  if (filePath) {
    shell.showItemInFolder(filePath)
  }
})

// Pause or resume a download.
ipcMain.on('downloads:pause', (_event, id) => {
  const download = activeDownloads.get(id)
  if (!download) return

  if (download.item.isPaused()) {
    download.item.resume()
  } else {
    download.item.pause()
  }
})

// Cancel a download.
ipcMain.on('downloads:cancel', (_event, id) => {
  const download = activeDownloads.get(id)
  if (download) {
    download.item.cancel()
  }
})

// ── PDF handlers ────────────────────────────────────────────────────────

ipcMain.handle('pdf:read-bytes', async (_event, filePath) => {
  if (!filePath || typeof filePath !== 'string') {
    throw new Error('No file path provided.')
  }

  const fs = require('fs/promises')
  const buf = await fs.readFile(filePath)

  return buf
})

ipcMain.handle('pdf:save-dropped', async (_event, name, bytes) => {
  const fs = require('fs/promises')
  const os = require('os')

  let safe =
    typeof name === 'string' && name
      ? name.replace(/[\\/]+/g, '_')
      : 'dropped.pdf'

  if (!/\.pdf$/i.test(safe)) {
    safe += '.pdf'
  }

  const dir = await fs.mkdtemp(
    path.join(os.tmpdir(), 'axiom-pdf-')
  )

  const filePath = path.join(dir, safe)
  const data = Buffer.from(bytes)

  await fs.writeFile(filePath, data)

  return filePath
})

// ── Search suggestions ──────────────────────────────────────────────────

function suggestionLanguage() {
  const locale = app.getLocale()
    .split(/[-_]/)[0]
    .toLowerCase()

  return /^[a-z]{2,3}$/.test(locale) ? locale : 'en'
}

ipcMain.handle('search-suggestions', async (_event, rawQuery) => {
  const query =
    typeof rawQuery === 'string'
      ? rawQuery.trim().slice(0, 120)
      : ''

  if (query.length < 2) return []

  const suggestLanguage = suggestionLanguage()

  try {
    const url =
      'https://suggestqueries.google.com/complete/search' +
      `?client=chrome&hl=${suggestLanguage}&oe=utf-8&q=${encodeURIComponent(query)}`

    const response = await net.fetch(url, {
      headers: {
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(3500),
    })

    if (!response.ok) return []

    const data = await response.json()

    const items =
      Array.isArray(data) && Array.isArray(data[1])
        ? data[1]
        : []

    const metadata = Array.isArray(data) ? data[4] : null

    const types =
      metadata && Array.isArray(metadata['google:suggesttype'])
        ? metadata['google:suggesttype']
        : []

    const suggestions = []

    for (let i = 0; i < items.length && suggestions.length < 6; i++) {
      const text =
        typeof items[i] === 'string'
          ? items[i].trim()
          : ''

      if (!text || text.length > 120) continue

      suggestions.push(
        types[i] === 'NAVIGATION'
          ? { text, url: text }
          : { text }
      )
    }

    return suggestions
  } catch {
    return []
  }
})

// ── Theme updates ───────────────────────────────────────────────────────

ipcMain.on('theme-changed', (_event, payload) => {
  const isDark =
    typeof payload === 'boolean'
      ? payload
      : payload?.isDark

  const tabBarColor =
    typeof payload === 'object' && payload?.tabBarColor
      ? payload.tabBarColor
      : isDark
        ? '#1f2024'
        : '#d3d6db'

  try {
    const w = getTargetWindow()

    if (w && typeof w.setTitleBarOverlay === 'function') {
      w.setTitleBarOverlay({
        color: tabBarColor,
        symbolColor: isDark ? '#cbd5e1' : '#4a5568',
        height: 40,
      })
    }
  } catch (error) {
    console.warn('Failed to update titleBarOverlay:', error)
  }
})

// ── App lifecycle ───────────────────────────────────────────────────────

app.whenReady().then(() => {
  installMenu()
  setupDownloads()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})