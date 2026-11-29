const {
  app,
  BrowserWindow,
  Menu,
  ipcMain,
  session,
  shell,
  dialog,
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

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: '#dce4f7',
    autoHideMenuBar: true,
    title: 'Axiom',
    titleBarStyle: 'hidden',

    titleBarOverlay: {
      color: '#e4e9f7',
      symbolColor: '#4a5568',
      height: 32,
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

// ── IPC handlers ────────────────────────────────────────────────────────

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

// Toggle DevTools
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
  session.defaultSession.on('will-download', (_event, item) => {
    const id = nextDownloadId++
    const fileName = item.getFilename()
    const totalBytes = item.getTotalBytes()

    const defaultPath = path.join(app.getPath('downloads'), fileName)

    dialog.showSaveDialog(getTargetWindow(), {
      title: 'Save Download',
      defaultPath,
    }).then((result) => {
      if (result.canceled || !result.filePath) {
        item.cancel()

        sendToRenderer('download-update', {
          id,
          state: 'cancelled',
          fileName,
          receivedBytes: 0,
          totalBytes,
        })

        return
      }

      item.setSavePath(result.filePath)

      activeDownloads.set(id, { item, fileName })

      sendToRenderer('download-update', {
        id,
        state: 'progressing',
        fileName,
        savePath: result.filePath,
        receivedBytes: 0,
        totalBytes,
        url: item.getURL(),
        mimeType: item.getMimeType(),
      })
    }).catch((err) => {
      console.error('Download save dialog error:', err)
      item.cancel()
    })

    item.on('updated', (_e, state) => {
      if (state === 'progressing') {
        sendToRenderer('download-update', {
          id,
          state: 'progressing',
          fileName,
          receivedBytes: item.getReceivedBytes(),
          totalBytes: item.getTotalBytes(),
        })
      } else if (state === 'interrupted') {
        sendToRenderer('download-update', {
          id,
          state: 'interrupted',
          fileName,
          receivedBytes: item.getReceivedBytes(),
          totalBytes: item.getTotalBytes(),
        })
      }
    })

    item.once('done', (_e, state) => {
      activeDownloads.delete(id)

      if (state === 'completed') {
        sendToRenderer('download-update', {
          id,
          state: 'completed',
          fileName,
          savePath: item.getSavePath(),
          receivedBytes: item.getReceivedBytes(),
          totalBytes: item.getTotalBytes(),
          url: item.getURL(),
          mimeType: item.getMimeType(),
        })
      } else {
        sendToRenderer('download-update', {
          id,
          state: state === 'cancelled' ? 'cancelled' : 'interrupted',
          fileName,
          receivedBytes: item.getReceivedBytes(),
          totalBytes: item.getTotalBytes(),
        })
      }
    })
  })
}

// Open downloaded file
ipcMain.handle('downloads:open', (_e, filePath) => {
  if (filePath) shell.openPath(filePath)
})

// Reveal downloaded file
ipcMain.handle('downloads:show-in-folder', (_e, filePath) => {
  if (filePath) shell.showItemInFolder(filePath)
})

// Pause / resume / cancel downloads
ipcMain.on('downloads:pause', (_e, id) => {
  const d = activeDownloads.get(id)

  if (d && d.item.isPaused()) {
    d.item.resume()
  } else if (d) {
    d.item.pause()
  }
})

ipcMain.on('downloads:cancel', (_e, id) => {
  const d = activeDownloads.get(id)
  if (d) d.item.cancel()
})

// ── Theme handling ──────────────────────────────────────────────────────
// Receives { isDark, tabBarColor } from the renderer.

ipcMain.on('theme-changed', (_e, payload) => {
  const isDark = typeof payload === 'boolean'
    ? payload
    : payload?.isDark

  const tabBarColor =
    typeof payload === 'object' && payload?.tabBarColor
      ? payload.tabBarColor
      : (isDark ? '#0e121a' : '#dce4f7')

  // Tell Chromium and embedded webviews which color scheme is active.
  // Websites that support prefers-color-scheme can now use their dark theme.
  nativeTheme.themeSource = isDark ? 'dark' : 'light'
  console.log('Axiom theme:', nativeTheme.themeSource, nativeTheme.shouldUseDarkColors)

  try {
    const w = getTargetWindow()

    if (w && typeof w.setTitleBarOverlay === 'function') {
      w.setTitleBarOverlay({
        color: tabBarColor,
        symbolColor: isDark ? '#cbd5e1' : '#4a5568',
        height: 32,
      })
    }
  } catch (err) {
    console.warn('Failed to update titleBarOverlay:', err)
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