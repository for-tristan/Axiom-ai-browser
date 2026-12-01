import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { DragEvent as ReactDragEvent } from 'react';
import type { Tab } from '../../types/browser';

interface TabBarProps {
  tabs: Tab[];
  activeTabId: number;
  draggedTabId: number | null;
  dragOverTabId: number | null;
  onSelectTab: (id: number) => void;
  onCloseTab: (event: MouseEvent, id: number) => void;
  onAddTab: () => void;
  onTabDragStart: (event: ReactDragEvent<HTMLDivElement>, id: number) => void;
  onTabDrop: (event: ReactDragEvent<HTMLDivElement>, targetId: number) => void;
  setDragOverTabId: (id: number | null) => void;
  setDraggedTabId: (id: number | null) => void;
  setTabs: React.Dispatch<React.SetStateAction<Tab[]>>;
  /** Context-menu actions. */
  onCloseTabById: (id: number) => void;
  onCloseOthers: (id: number) => void;
  onCloseTabsToRight: (id: number) => void;
  onDuplicateTab: (id: number) => void;
}

interface ContextMenuState {
  id: number;
  x: number;
  y: number;
}

type ContextMenuItem =
  | { kind: 'separator' }
  | { kind: 'item'; label: string; hint?: string; disabled: boolean; action: () => void };

/** Which Ctrl+<number> jumps to the tab at this position (8+ = Ctrl+9 for the last). */
function tabShortcut(index: number, total: number): string {
  const isLast = index === total - 1;
  return index >= 8 || isLast ? 'Ctrl+9' : `Ctrl+${index + 1}`;
}

export const TabBar: React.FC<TabBarProps> = ({
  tabs,
  activeTabId,
  draggedTabId,
  dragOverTabId,
  onSelectTab,
  onCloseTab,
  onAddTab,
  onTabDragStart,
  onTabDrop,
  setDragOverTabId,
  setDraggedTabId,
  setTabs,
  onCloseTabById,
  onCloseOthers,
  onCloseTabsToRight,
  onDuplicateTab,
}) => {
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const [highlighted, setHighlighted] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);

  const menuIndex = menu ? tabs.findIndex((tab) => tab.id === menu.id) : -1;
  const singleTab = tabs.length === 1;

  function closeMenu() {
    setMenu(null);
    setHighlighted(0);
  }

  // Keep the menu inside the window when it opens near the right/bottom edge.
  useLayoutEffect(() => {
    const element = menuRef.current;
    if (!menu || !element) return;
    const { width, height } = element.getBoundingClientRect();
    const left = Math.max(8, Math.min(menu.x, window.innerWidth - width - 8));
    const top = menu.y + height > window.innerHeight - 8
      ? Math.max(8, menu.y - height)
      : menu.y;
    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
  }, [menu]);

  // Dismiss on outside click, Escape, window blur and resize.
  useEffect(() => {
    if (!menu) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) closeMenu();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.stopPropagation(); closeMenu(); }
    };
    const onBlur = () => closeMenu();
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', onBlur);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', onBlur);
    };
  }, [menu]);

  const items: ContextMenuItem[] = menu
    ? [
        {
          kind: 'item',
          label: 'Duplicate tab',
          hint: 'Ctrl+Shift+D',
          disabled: false,
          action: () => onDuplicateTab(menu.id),
        },
        { kind: 'separator' },
        {
          kind: 'item',
          label: 'Close tab',
          hint: 'Ctrl+W',
          disabled: singleTab,
          action: () => onCloseTabById(menu.id),
        },
        {
          kind: 'item',
          label: 'Close other tabs',
          disabled: singleTab,
          action: () => onCloseOthers(menu.id),
        },
        {
          kind: 'item',
          label: 'Close tabs to the right',
          disabled: menuIndex < 0 || menuIndex >= tabs.length - 1,
          action: () => onCloseTabsToRight(menu.id),
        },
      ]
    : [];

  function handleMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const enabled = items
      .map((item, index) => (item.kind === 'item' && !item.disabled ? index : -1))
      .filter((index) => index >= 0);
    if (enabled.length === 0) return;
    const position = enabled.indexOf(highlighted);

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next = position < 0 ? 0 : (position + step + enabled.length) % enabled.length;
      setHighlighted(enabled[next]);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      const item = items[highlighted];
      if (item?.kind === 'item' && !item.disabled) {
        event.preventDefault();
        item.action();
      }
    }
  }

  return (
    <header className="top-tab-bar">
      <div className="tabs-container">
        {tabs.map((tab, index) => (
          <div
            key={tab.id}
            className={`tab-item ${tab.id === activeTabId ? "active" : ""} ${draggedTabId === tab.id ? "dragging" : ""} ${dragOverTabId === tab.id && draggedTabId !== tab.id ? "drag-over" : ""} ${tab.closing ? "closing" : ""}`}
            onClick={() => onSelectTab(tab.id)}
            onContextMenu={(event) => {
              event.preventDefault();
              if (tab.closing) return;
              setHighlighted(0);
              setMenu({ id: tab.id, x: event.clientX, y: event.clientY });
            }}
            draggable
            onDragStart={(event) => onTabDragStart(event, tab.id)}
            onDragOver={(event) => {
              event.preventDefault();
              setDragOverTabId(tab.id);
            }}
            onDrop={(event) => onTabDrop(event, tab.id)}
            onDragEnd={() => {
              setDraggedTabId(null);
              setDragOverTabId(null);
            }}
            onMouseDown={(event) => {
              if (event.button === 1) event.preventDefault();
            }}
            onAuxClick={(event) => {
              if (event.button === 1) {
                event.preventDefault();
                onCloseTab(event as unknown as MouseEvent, tab.id);
              }
            }}
            role="tab"
            aria-selected={tab.id === activeTabId}
            aria-haspopup="menu"
            tabIndex={0}
            title={`${tab.title}\n${tabShortcut(index, tabs.length)}`}
          >
            {tab.loading ? (
              <span className="tab-spinner" aria-hidden="true"></span>
            ) : tab.favicon ? (
              <img
                className="tab-favicon"
                src={tab.favicon}
                alt=""
                onError={() =>
                  setTabs((currentTabs) =>
                    currentTabs.map((currentTab) =>
                      currentTab.id === tab.id
                        ? { ...currentTab, favicon: undefined }
                        : currentTab,
                    ),
                  )
                }
              />
            ) : (
              <i className="fa-solid fa-globe tab-icon"></i>
            )}
            <span className="tab-title">{tab.title}</span>
            <button
              className="close-tab-btn"
              onClick={(e) => onCloseTab(e, tab.id)}
              title="Close tab (Ctrl+W)"
              aria-label={`Close ${tab.title}`}
              disabled={tabs.length === 1}
            >
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>
        ))}
        <button
          className="add-tab-btn"
          onClick={onAddTab}
          title="New tab (Ctrl+T)"
          aria-label="New tab"
        >
          <i className="fa-solid fa-plus"></i>
        </button>
      </div>

      {menu && items.length > 0 && (
        <div
          ref={menuRef}
          className="tab-context-menu"
          role="menu"
          aria-label="Tab options"
          style={{ left: menu.x, top: menu.y }}
          onKeyDown={handleMenuKeyDown}
        >
          {items.map((item, index) =>
            item.kind === 'separator' ? (
              <div key={`sep-${index}`} className="tab-context-menu-separator" role="separator" />
            ) : (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                className={`tab-context-menu-item ${index === highlighted ? "is-highlighted" : ""}`}
                aria-disabled={item.disabled}
                disabled={item.disabled}
                autoFocus={index === highlighted}
                onMouseEnter={() => setHighlighted(index)}
                onClick={() => {
                  closeMenu();
                  item.action();
                }}
              >
                <span>{item.label}</span>
                {item.hint && <span className="tab-context-menu-hint">{item.hint}</span>}
              </button>
            ),
          )}
        </div>
      )}
    </header>
  );
};
