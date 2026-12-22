import { useState } from "react";
import type { DragEvent as ReactDragEvent, MouseEvent } from "react";
import type { Tab, Workspace } from "../../types/browser";
import { SiteFavicon } from "../common/SiteFavicon";
import { WorkspaceSwitcher } from "../workspaces/WorkspaceSwitcher";

interface VerticalTabBarProps {
  tabs: Tab[];
  activeTabId: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSwitchToTopTabs: () => void;
  splitTabIds?: Set<number>;
  workspaces: Workspace[];
  activeWorkspace: Workspace;
  tabCountByWorkspace: Record<string, number>;
  onSelectWorkspace: (id: string) => void;
  onCreateWorkspace: () => void;
  onEditWorkspace: (workspace: Workspace) => void;
  onDeleteWorkspace: (workspace: Workspace) => void;
  onDropTabToWorkspace?: (tabId: number, workspaceId: string) => void;
  onSelectTab: (id: number) => void;
  onCloseTab: (event: MouseEvent, id: number) => void;
  onAddTab: () => void;
  draggedTabId: number | null;
  dragOverTabId: number | null;
  onTabDragStart: (event: ReactDragEvent<HTMLDivElement>, id: number) => void;
  onTabDrop: (event: ReactDragEvent<HTMLDivElement>, targetId: number) => void;
  setDragOverTabId: (id: number | null) => void;
  setDraggedTabId: (id: number | null) => void;
}

export function VerticalTabBar({
  tabs,
  activeTabId,
  collapsed,
  onToggleCollapse,
  onSwitchToTopTabs,
  splitTabIds,
  workspaces,
  activeWorkspace,
  tabCountByWorkspace,
  onSelectWorkspace,
  onCreateWorkspace,
  onEditWorkspace,
  onDeleteWorkspace,
  onDropTabToWorkspace,
  onSelectTab,
  onCloseTab,
  onAddTab,
  draggedTabId,
  dragOverTabId,
  onTabDragStart,
  onTabDrop,
  setDragOverTabId,
  setDraggedTabId,
}: VerticalTabBarProps) {
  const [dragOverWsId, setDragOverWsId] = useState<string | null>(null);
  const singleTab = tabs.length === 1;
  const pinnedTabs = tabs.filter((t) => t.pinned);
  const regularTabs = tabs.filter((t) => !t.pinned);

  function renderTabIcon(tab: Tab) {
    if (tab.loading) {
      return (
        <span className="material-symbols-outlined text-[15px] text-primary shrink-0 is-spinning" aria-hidden="true">
          progress_activity
        </span>
      );
    }
    if (tab.initialUrl || tab.url) {
      return (
        <SiteFavicon
          url={tab.url || tab.initialUrl || ""}
          favicon={tab.favicon}
          className="w-4 h-4 rounded-sm shrink-0 object-contain"
          iconClassName="text-[15px]"
        />
      );
    }
    return (
      <span className="material-symbols-outlined text-primary text-[15px] shrink-0" aria-hidden="true">
        auto_awesome
      </span>
    );
  }

  return (
    <aside
      aria-label="Vertical tabs"
      className={`relative shrink-0 bg-surface-container-low border-r border-outline-subtle/70 flex flex-col select-none transition-[width] duration-150 ${
        collapsed ? "w-[54px]" : "w-[228px]"
      }`}
      style={{
        backgroundImage: `linear-gradient(180deg, ${activeWorkspace.color}14 0%, transparent 120px)`,
      }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 bottom-0 left-0 w-[2px] opacity-80 transition-colors duration-300"
        style={{ backgroundColor: activeWorkspace.color }}
      />
      <div className={`flex items-center ${collapsed ? "flex-col gap-1.5 py-2" : "justify-between gap-1 px-2 py-2"} border-b border-outline-subtle/60`}>
        <button
          type="button"
          onClick={onToggleCollapse}
          title={collapsed ? "Expand tab sidebar" : "Collapse tab sidebar"}
          aria-label={collapsed ? "Expand tab sidebar" : "Collapse tab sidebar"}
          className="w-7 h-7 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors shrink-0"
        >
          <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
            {collapsed ? "left_panel_open" : "left_panel_close"}
          </span>
        </button>

        <WorkspaceSwitcher
          workspaces={workspaces}
          activeWorkspace={activeWorkspace}
          tabCountByWorkspace={tabCountByWorkspace}
          compact={collapsed}
          onSelectWorkspace={onSelectWorkspace}
          onCreateWorkspace={onCreateWorkspace}
          onEditWorkspace={onEditWorkspace}
          onDeleteWorkspace={onDeleteWorkspace}
        />

        {!collapsed && (
          <button
            type="button"
            onClick={onSwitchToTopTabs}
            title="Switch to top tabs"
            aria-label="Switch to top tabs"
            className="w-7 h-7 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors shrink-0"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">tab</span>
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-1.5 flex flex-col gap-1" role="tablist" aria-label="Open browser tabs">
        {pinnedTabs.length > 0 && (
          <>
            <div className={collapsed ? "flex flex-col gap-1" : "grid grid-cols-2 gap-1"}>
              {pinnedTabs.map((tab) => {
                const isActive = tab.id === activeTabId;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    title={tab.title}
                    onClick={() => onSelectTab(tab.id)}
                    className={`flex items-center ${
                      collapsed ? "justify-center px-0 py-1.5" : "gap-1.5 px-2 py-1.5"
                    } rounded-md border transition-colors min-w-0 ${
                      isActive
                        ? "bg-surface-container border-outline-subtle/90 text-on-surface"
                        : "bg-surface-container/40 border-outline-subtle/40 text-on-surface-variant hover:bg-surface-container/70 hover:text-on-surface"
                    }`}
                  >
                    {renderTabIcon(tab)}
                    {!collapsed && (
                      <span className="font-label text-[11px] truncate">{tab.title}</span>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="h-px bg-outline-subtle/50 my-1" />
          </>
        )}

        {regularTabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              tabIndex={0}
              title={collapsed ? tab.title : undefined}
              onClick={() => onSelectTab(tab.id)}
              draggable
              onDragStart={(e) => onTabDragStart(e, tab.id)}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverTabId(tab.id);
              }}
              onDrop={(e) => onTabDrop(e, tab.id)}
              onDragEnd={() => {
                setDraggedTabId(null);
                setDragOverTabId(null);
              }}
              onMouseDown={(e) => {
                if (e.button === 1) e.preventDefault();
              }}
              onAuxClick={(e) => {
                if (e.button === 1 && !singleTab) {
                  e.preventDefault();
                  onCloseTab(e as unknown as MouseEvent, tab.id);
                }
              }}
              className={`${tab.closing ? "tab-exit" : "tab-enter"} group flex items-center ${
                collapsed ? "justify-center px-0" : "gap-2 px-2.5"
              } py-1.5 rounded-md cursor-pointer transition-colors ${
                isActive
                  ? "bg-surface-container border border-outline-subtle/90 text-on-surface shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
                  : "text-on-surface-variant hover:bg-surface-container/60 hover:text-on-surface border border-transparent"
              } ${draggedTabId === tab.id ? "opacity-50" : ""} ${
                dragOverTabId === tab.id && draggedTabId !== tab.id ? "ring-2 ring-outline-focus/60" : ""
              }`}
            >
              {renderTabIcon(tab)}

              {!collapsed && (
                <>
                  <span className="font-label text-label-sm truncate flex-1">{tab.title}</span>
                  {splitTabIds?.has(tab.id) && (
                    <span className="material-symbols-outlined text-[12px] text-primary shrink-0" title="In Split View" aria-hidden="true">
                      vertical_split
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={singleTab}
                    onClick={(e) => onCloseTab(e, tab.id)}
                    aria-label={`Close ${tab.title}`}
                    className={`w-4 h-4 rounded-full inline-flex items-center justify-center text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface transition-opacity shrink-0 ${
                      singleTab ? "opacity-0 pointer-events-none" : "opacity-0 group-hover:opacity-100"
                    }`}
                  >
                    <span className="material-symbols-outlined text-[13px]" aria-hidden="true">close</span>
                  </button>
                </>
              )}
            </div>
          );
        })}
      </div>

      <div className="p-1.5 border-t border-outline-subtle/60 flex flex-col gap-1">
        <button
          type="button"
          onClick={onAddTab}
          title="New tab"
          aria-label="New tab"
          className={`w-full py-1.5 rounded-md inline-flex items-center ${
            collapsed ? "justify-center px-0" : "gap-2 px-2.5"
          } text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors font-label text-label-sm`}
        >
          <span className="material-symbols-outlined text-[17px] shrink-0" aria-hidden="true">add</span>
          {!collapsed && <span>New Tab</span>}
        </button>

        {!collapsed && (
          <div className="flex items-center gap-1 pt-1 border-t border-outline-subtle/40 overflow-x-auto">
            {workspaces.map((ws) => {
              const isActive = ws.id === activeWorkspace.id;
              const isDragOver = !isActive && dragOverWsId === ws.id;
              return (
                <button
                  key={ws.id}
                  type="button"
                  onClick={() => onSelectWorkspace(ws.id)}
                  onDragOver={(e) => {
                    if (isActive || !onDropTabToWorkspace) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (dragOverWsId !== ws.id) setDragOverWsId(ws.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverWsId === ws.id) setDragOverWsId(null);
                  }}
                  onDrop={(e) => {
                    if (isActive || !onDropTabToWorkspace) return;
                    e.preventDefault();
                    setDragOverWsId(null);
                    const sourceId = Number(e.dataTransfer.getData("text/plain"));
                    if (sourceId) onDropTabToWorkspace(sourceId, ws.id);
                  }}
                  title={ws.name}
                  aria-label={`Switch to ${ws.name} workspace`}
                  className={`relative w-7 h-7 rounded-md inline-flex items-center justify-center shrink-0 transition-all ${
                    isActive
                      ? "bg-surface-container-high text-on-surface"
                      : isDragOver
                        ? "scale-105 bg-surface-container text-on-surface"
                        : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                  }`}
                  style={
                    isActive
                      ? { color: ws.color }
                      : isDragOver
                        ? { boxShadow: `0 0 0 2px ${ws.color}`, color: ws.color }
                        : undefined
                  }
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    {ws.icon}
                  </span>
                  {isActive && (
                    <span
                      className="absolute bottom-0.5 w-1 h-1 rounded-full"
                      style={{ backgroundColor: ws.color }}
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={onCreateWorkspace}
              title="New workspace"
              aria-label="New workspace"
              className="w-7 h-7 rounded-md inline-flex items-center justify-center shrink-0 text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors ml-auto"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">add</span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
