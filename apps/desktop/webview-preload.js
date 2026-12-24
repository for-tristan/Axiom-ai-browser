const { ipcRenderer } = require('electron')

;(() => {
  if (window.__axiomWebviewPreload) return
  window.__axiomWebviewPreload = true

  function sendToHost(channel, payload) {
    try {
      if (payload === undefined) ipcRenderer.sendToHost(channel)
      else ipcRenderer.sendToHost(channel, payload)
    } catch {
      // Never throw inside guest pages.
    }
  }

  function clearSelection() {
    if (selectionTimer !== null) {
      clearTimeout(selectionTimer)
      selectionTimer = null
    }
    sendToHost('axiom-selection-clear')
  }

  function isEditableTarget(target) {
    if (!target || typeof target !== 'object') return false
    const tag = target.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
    if (target.isContentEditable) return true
    if (typeof target.closest === 'function') {
      return Boolean(target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]'))
    }
    return false
  }

  const EDITABLE_CTRL_PROTECTED = new Set([
    'b', 'k', 'd', 'p', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'delete', 'backspace',
  ])

  const CTRL_KEYS = new Set([
    't', 'w', 'l', 'h', 'b', 'j', ',', 'r', 'tab', 'd', 'n', 'p', 'f', 'k',
    '\\', '=', '+', '-', '_', '0',
    '1', '2', '3', '4', '5', '6', '7', '8', '9',
  ])

  const ONE_SHOT_KEYS = new Set(['t', 'w', 'n', 'p', 'k', 'd'])

  const CANONICAL_KEYS = {
    tab: 'Tab',
    f5: 'F5',
    arrowleft: 'ArrowLeft',
    arrowright: 'ArrowRight',
    escape: 'Escape',
    delete: 'Delete',
    backspace: 'Backspace',
  }

  window.addEventListener('keydown', (event) => {
    const rawKey = typeof event.key === 'string' ? event.key : ''
    const lower = rawKey.toLowerCase()
    const key = CANONICAL_KEYS[lower] || rawKey
    const ctrlOrCmd = Boolean(event.ctrlKey || event.metaKey)
    const shiftKey = Boolean(event.shiftKey)
    const altKey = Boolean(event.altKey)

    let handled = false
    let shouldPrevent = true

    const editable = isEditableTarget(event.target)

    // Forward DevTools shortcuts (F12 or Ctrl/Cmd+Shift+I) to the host.
    if ((!ctrlOrCmd && !altKey && !shiftKey && lower === 'f12') ||
        (ctrlOrCmd && shiftKey && !altKey && lower === 'i')) {
      if (event.repeat) return
      event.preventDefault()
      event.stopPropagation()
      sendToHost('axiom-devtools')
      return
    }

    if (ctrlOrCmd && !altKey) {
      if (editable && EDITABLE_CTRL_PROTECTED.has(lower)) {
        return
      }
      if (CTRL_KEYS.has(lower)) {
        if (event.repeat && ONE_SHOT_KEYS.has(lower)) {
          event.preventDefault()
          event.stopPropagation()
          return
        }
        handled = true
      } else if ((lower === 'delete' || lower === 'backspace') && shiftKey) {
        handled = true
      }
    } else if (!ctrlOrCmd && !altKey) {
      if (lower === 'f5') {
        handled = true
      } else if (lower === 'escape') {
        handled = true
        shouldPrevent = false
        clearSelection()
      }
    } else if (altKey && !ctrlOrCmd) {
      if (lower === 'arrowleft' || lower === 'arrowright' || lower === 'z') {
        handled = true
      }
    }

    if (!handled) return

    if (shouldPrevent) {
      event.preventDefault()
      event.stopPropagation()
    }

    sendToHost('axiom-key', {
      key,
      ctrlKey: ctrlOrCmd,
      shiftKey,
      altKey,
    })
  }, true)

  // ── Text Selection Forwarding ──────────────────────────────────────────
  let selectionTimer = null

  function emitSelection() {
    selectionTimer = null
    try {
      const sel = window.getSelection()
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return
      const text = sel.toString().trim()
      if (text.length < 3 || text.length > 1200) return
      const range = sel.getRangeAt(0)
      const rect = range.getBoundingClientRect()
      if (!rect || (rect.width === 0 && rect.height === 0)) return
      sendToHost('axiom-selection', {
        text,
        x: Math.round(rect.left + rect.width / 2),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      })
    } catch {
      // Ignore selection API errors in edge-case documents.
    }
  }

  function scheduleSelectionEmit() {
    if (selectionTimer !== null) clearTimeout(selectionTimer)
    selectionTimer = setTimeout(emitSelection, 140)
  }

  window.addEventListener('mouseup', scheduleSelectionEmit, true)
  window.addEventListener('keyup', scheduleSelectionEmit, true)
  window.addEventListener('mousedown', clearSelection, true)
  window.addEventListener('scroll', clearSelection, true)
  let blurTimer = null
  window.addEventListener('blur', () => {
    if (blurTimer !== null) clearTimeout(blurTimer)
    blurTimer = setTimeout(() => {
      blurTimer = null
      clearSelection()
    }, 120)
  })
  window.addEventListener('focus', () => {
    if (blurTimer !== null) {
      clearTimeout(blurTimer)
      blurTimer = null
    }
  })

  document.addEventListener('selectionchange', () => {
    try {
      const sel = window.getSelection()
      if (!sel || sel.isCollapsed) {
        clearSelection()
      }
    } catch {
      clearSelection()
    }
  })
})()
