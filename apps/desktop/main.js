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

// ── Create window ───────────────────────────────────────────────────────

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

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null
    }
  })

  return win
}

// ── IPC handlers ────────────────────────────────────────────────────────

function getTargetWindow() {
  return BrowserWindow.getFocusedWindow() || mainWindow
}

ipcMain.on('window-minimize', () => {
  getTargetWindow()?.minimize()
})

ipcMain.on('window-maximize', () => {
  const win = getTargetWindow()
  if (!win) return

  if (win.isMaximized()) win.unmaximize()
  else win.maximize()
})

ipcMain.on('window-close', () => {
  getTargetWindow()?.close()
})

// Toggle DevTools
ipcMain.on('toggle-devtools', () => {
  const win = getTargetWindow()
  if (!win) return

  if (win.webContents.isDevToolsOpened()) {
    win.webContents.closeDevTools()
  } else {
    win.webContents.openDevTools({ mode: 'detach' })
  }
})

// ── Downloads ───────────────────────────────────────────────────────────

let nextDownloadId = 1

const activeDownloads = new Map()
const downloadHistory = new Map()

const MAX_DOWNLOAD_HISTORY = 200

function sendToRenderer(channel, payload) {
  const win = getTargetWindow()

  if (win && !win.isDestroyed()) {
    win.webContents.send(channel, payload)
  }
}

function saveDownloadHistory(id, data) {
  downloadHistory.set(id, data)

  // Keep the history map from growing indefinitely.
  while (downloadHistory.size > MAX_DOWNLOAD_HISTORY) {
    const oldestId = downloadHistory.keys().next().value
    downloadHistory.delete(oldestId)
  }
}

function setupDownloads() {
  session.defaultSession.on('will-download', (_event, item) => {
    const id = nextDownloadId++
    const fileName = item.getFilename()
    const url = item.getURL()

    let lastBytes = 0
    let lastTime = Date.now()
    let speed = 0

    saveDownloadHistory(id, {
      url,
      fileName,
      savePath: undefined,
    })

    function sendProgress(state) {
      const receivedBytes = item.getReceivedBytes()
      const totalBytes = item.getTotalBytes()
      const currentTime = Date.now()
      const elapsed = (currentTime - lastTime) / 1000

      if (elapsed > 0) {
        const currentSpeed =
          (receivedBytes - lastBytes) / elapsed

        speed = Math.max(0, currentSpeed)
      }

      lastBytes = receivedBytes
      lastTime = currentTime

      const remainingBytes = Math.max(
        0,
        totalBytes - receivedBytes
      )

      const timeRemaining =
        speed > 0 && totalBytes > 0
          ? remainingBytes / speed
          : undefined

      sendToRenderer('download-update', {
        id,
        state,
        fileName,
        receivedBytes,
        totalBytes,
        speed,
        timeRemaining,
        url,
        mimeType: item.getMimeType(),
        savePath: item.getSavePath() || undefined,
      })
    }

    const defaultPath = path.join(
      app.getPath('downloads'),
      fileName
    )

    const owner = getTargetWindow()

    const saveDialog = owner
      ? dialog.showSaveDialog(owner, {
          title: 'Save Download',
          defaultPath,
        })
      : dialog.showSaveDialog({
          title: 'Save Download',
          defaultPath,
        })

    saveDialog
      .then((result) => {
        if (result.canceled || !result.filePath) {
          item.cancel()
          return
        }

        item.setSavePath(result.filePath)

        saveDownloadHistory(id, {
          url,
          fileName,
          savePath: result.filePath,
        })

        activeDownloads.set(id, {
          item,
          fileName,
        })

        lastBytes = item.getReceivedBytes()
        lastTime = Date.now()
        speed = 0

        sendProgress('progressing')
      })
      .catch((error) => {
        console.error('Download save dialog error:', error)
        item.cancel()
      })

    item.on('updated', (_event, state) => {
      if (!activeDownloads.has(id)) return

      if (state === 'progressing') {
        sendProgress(
          item.isPaused() ? 'paused' : 'progressing'
        )
      } else if (state === 'interrupted') {
        sendProgress('interrupted')
      }
    })

    item.once('done', (_event, state) => {
      activeDownloads.delete(id)

      const finalState =
        state === 'completed'
          ? 'completed'
          : state === 'cancelled'
            ? 'cancelled'
            : 'interrupted'

      const history = downloadHistory.get(id)

      saveDownloadHistory(id, {
        ...history,
        url,
        fileName,
        savePath: item.getSavePath() || history?.savePath,
      })

      sendProgress(finalState)
    })
  })
}

// Open downloaded file
ipcMain.handle('downloads:open', async (_event, filePath) => {
  if (!filePath) return false

  const error = await shell.openPath(filePath)

  if (error) {
    console.error('Open downloaded file failed:', error)
    return false
  }

  return true
})

// Reveal downloaded file
ipcMain.handle('downloads:show-in-folder', (_event, filePath) => {
  if (!filePath) return false

  shell.showItemInFolder(filePath)
  return true
})

// Pause / Resume
ipcMain.on('downloads:pause', (_event, id) => {
  const download = activeDownloads.get(Number(id))

  if (!download) {
    console.error('Download not found:', id)
    return
  }

  const item = download.item

  try {
    if (item.isPaused()) {
      item.resume()
    } else {
      item.pause()
    }

    // Reset speed sampling to avoid incorrect speed calculations.
    download.lastBytes = item.getReceivedBytes()
    download.lastTime = Date.now()

    sendToRenderer('download-update', {
      id: Number(id),
      state: item.isPaused() ? 'paused' : 'progressing',
      fileName: download.fileName,
      receivedBytes: item.getReceivedBytes(),
      totalBytes: item.getTotalBytes(),
      url: item.getURL(),
      mimeType: item.getMimeType(),
      savePath: item.getSavePath() || undefined,
    })
  } catch (error) {
    console.error('Pause/resume failed:', error)
  }
})

// Cancel
ipcMain.on('downloads:cancel', (_event, id) => {
  const download = activeDownloads.get(Number(id))

  if (!download) {
    console.error('Download not found:', id)
    return
  }

  try {
    download.item.cancel()
  } catch (error) {
    console.error('Cancel download failed:', error)
  }
})

// Retry
ipcMain.handle('downloads:retry', async (_event, id, url) => {
  if (
    typeof url !== 'string' ||
    !/^https?:\/\//i.test(url)
  ) {
    console.error('Retry failed: invalid download URL', id);
    return false;
  }

  const win = getTargetWindow();

  if (!win || win.isDestroyed()) {
    return false;
  }

  try {
    win.webContents.downloadURL(url);
    console.log('Retry started:', id, url);
    return true;
  } catch (error) {
    console.error('Retry download failed:', error);
    return false;
  }
});

// ── Theme handling ──────────────────────────────────────────────────────

ipcMain.on('theme-changed', (_event, payload) => {
  const isDark = typeof payload === 'boolean'
    ? payload
    : payload?.isDark

  const tabBarColor =
    typeof payload === 'object' && payload?.tabBarColor
      ? payload.tabBarColor
      : (isDark ? '#0e121a' : '#dce4f7')

  nativeTheme.themeSource = isDark ? 'dark' : 'light'

  console.log(
    'Axiom theme:',
    nativeTheme.themeSource,
    nativeTheme.shouldUseDarkColors
  )

  try {
    const win = getTargetWindow()

    if (win && typeof win.setTitleBarOverlay === 'function') {
      win.setTitleBarOverlay({
        color: tabBarColor,
        symbolColor: isDark ? '#cbd5e1' : '#4a5568',
        height: 32,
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