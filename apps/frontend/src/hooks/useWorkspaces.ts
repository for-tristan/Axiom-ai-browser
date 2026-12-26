import { useEffect, useRef, useState } from "react";
import type { TabFolder, Workspace } from "../types/browser";

const WORKSPACES_KEY = "axiom-workspaces-v1";
const ACTIVE_WORKSPACE_KEY = "axiom-active-workspace-v1";
const FOLDERS_KEY = "axiom-workspace-folders-v1";

export const WORKSPACE_ICONS = [
  "person",
  "work",
  "science",
  "code",
  "palette",
  "school",
  "public",
  "rocket_launch",
] as const;

export const WORKSPACE_COLORS = [
  "#C2562F", // Terracotta
  "#8C8275", // Warm Stone
  "#6E7B58", // Olive
  "#B8863B", // Ochre
  "#5C7080", // Slate
  "#5A5550", // Ink
] as const;

export const WORKSPACE_COLOR_LABELS: Record<string, string> = {
  "#C2562F": "Terracotta",
  "#8C8275": "Warm Stone",
  "#6E7B58": "Olive",
  "#B8863B": "Ochre",
  "#5C7080": "Slate",
  "#5A5550": "Ink",
};

const DEFAULT_WORKSPACES: Workspace[] = [
  { id: "ws-personal", name: "Personal", icon: "person", color: "#C2562F", createdAt: 1 },
  { id: "ws-work", name: "Work", icon: "work", color: "#5C7080", createdAt: 2 },
  { id: "ws-research", name: "Research", icon: "science", color: "#6E7B58", createdAt: 3 },
  { id: "ws-design", name: "Design", icon: "palette", color: "#B8863B", createdAt: 4 },
];

function loadFolders(): TabFolder[] {
  try {
    const raw = localStorage.getItem(FOLDERS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is TabFolder => {
      if (!item || typeof item !== "object") return false;
      const f = item as Partial<TabFolder>;
      return (
        typeof f.id === "string" &&
        typeof f.workspaceId === "string" &&
        typeof f.name === "string"
      );
    }).map((f) => ({
      id: f.id,
      workspaceId: f.workspaceId,
      name: f.name,
      ...(typeof f.collapsed === "boolean" ? { collapsed: f.collapsed } : {}),
      createdAt: typeof f.createdAt === "number" ? f.createdAt : Date.now(),
    }));
  } catch {
    return [];
  }
}

function migrateWorkspaceColor(ws: Workspace): Workspace {
  const normalized = ws.color.trim().toUpperCase();
  const exact = WORKSPACE_COLORS.find((c) => c.toUpperCase() === normalized);
  if (exact) {
    return ws.color === exact ? ws : { ...ws, color: exact };
  }

  if (ws.id === "ws-personal") {
    return { ...ws, color: "#C2562F" };
  }

  const hexMatch = normalized.match(/^#?([0-9A-F]{6})$/);
  if (!hexMatch) {
    return { ...ws, color: "#8C8275" };
  }

  const hex = hexMatch[1];
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);

  // Map legacy rainbow/neon colors to the nearest curated Terracotta-compatible tone.
  if (r > 180 && g > 130 && b < 110) return { ...ws, color: "#B8863B" }; // Ochre
  if (r > g && r > b && r - b > 60) return { ...ws, color: "#C2562F" }; // Terracotta
  if (g > r && g >= b) return { ...ws, color: "#6E7B58" }; // Olive
  if (b >= r && b >= g) return { ...ws, color: "#5C7080" }; // Slate
  return { ...ws, color: "#8C8275" }; // Warm Stone
}

function loadWorkspaces(): Workspace[] {
  try {
    const raw = localStorage.getItem(WORKSPACES_KEY);
    if (!raw) return DEFAULT_WORKSPACES;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_WORKSPACES;
    const valid = parsed.filter((item): item is Workspace => {
      if (!item || typeof item !== "object") return false;
      const ws = item as Partial<Workspace>;
      return (
        typeof ws.id === "string" &&
        typeof ws.name === "string" &&
        typeof ws.icon === "string" &&
        typeof ws.color === "string"
      );
    }).map((ws) =>
      migrateWorkspaceColor({
        ...ws,
        ...(typeof ws.isolatedSession === "boolean" ? { isolatedSession: ws.isolatedSession } : {}),
      }),
    );
    return valid.length > 0 ? valid : DEFAULT_WORKSPACES;
  } catch {
    return DEFAULT_WORKSPACES;
  }
}

function loadActiveWorkspaceId(workspaces: Workspace[]): string {
  try {
    const saved = localStorage.getItem(ACTIVE_WORKSPACE_KEY);
    if (saved && workspaces.some((ws) => ws.id === saved)) return saved;
  } catch {
    // ignore storage errors
  }
  return workspaces[0]?.id ?? DEFAULT_WORKSPACES[0].id;
}

export function useWorkspaces() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>(loadWorkspaces);
  const workspacesRef = useRef<Workspace[]>(workspaces);
  useEffect(() => {
    workspacesRef.current = workspaces;
  }, [workspaces]);
  const [activeWorkspaceId, setActiveWorkspaceIdState] = useState<string>(() =>
    loadActiveWorkspaceId(loadWorkspaces()),
  );
  const [folders, setFolders] = useState<TabFolder[]>(loadFolders);

  useEffect(() => {
    try {
      localStorage.setItem(WORKSPACES_KEY, JSON.stringify(workspaces));
    } catch {
      // ignore storage errors
    }
  }, [workspaces]);

  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_WORKSPACE_KEY, activeWorkspaceId);
    } catch {
      // ignore storage errors
    }
  }, [activeWorkspaceId]);

  useEffect(() => {
    try {
      localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));
    } catch {
      // ignore storage errors
    }
  }, [folders]);

  const activeWorkspace =
    workspaces.find((ws) => ws.id === activeWorkspaceId) ?? workspaces[0];

  function setActiveWorkspaceId(id: string) {
    if (workspacesRef.current.some((ws) => ws.id === id)) {
      setActiveWorkspaceIdState(id);
    }
  }

  function createWorkspace(
    name: string,
    icon: string,
    color: string,
    isolatedSession = false,
  ): Workspace {
    const ws: Workspace = {
      id: `ws-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim(),
      icon,
      color,
      createdAt: Date.now(),
      isolatedSession,
    };
    workspacesRef.current = [...workspacesRef.current, ws];
    setWorkspaces((prev) => [...prev, ws]);
    return ws;
  }

  function updateWorkspace(
    id: string,
    updates: Partial<Pick<Workspace, "name" | "icon" | "color" | "isolatedSession">>,
  ) {
    setWorkspaces((prev) =>
      prev.map((ws) =>
        ws.id === id
          ? {
              ...ws,
              ...updates,
              name: updates.name !== undefined ? updates.name.trim() : ws.name,
            }
          : ws,
      ),
    );
  }

  function deleteWorkspace(id: string): string | null {
    if (workspaces.length <= 1) return null;
    const remaining = workspaces.filter((ws) => ws.id !== id);
    if (remaining.length === workspaces.length) return null;
    const fallbackId = remaining[0].id;
    setWorkspaces(remaining);
    setFolders((prev) =>
      prev.map((f) => (f.workspaceId === id ? { ...f, workspaceId: fallbackId } : f)),
    );
    if (activeWorkspaceId === id) {
      setActiveWorkspaceIdState(fallbackId);
    }
    return fallbackId;
  }

  function createFolder(workspaceId: string, name: string): TabFolder {
    const trimmed = name.trim() || "Untitled folder";
    const folder: TabFolder = {
      id: `fld-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      workspaceId,
      name: trimmed,
      collapsed: false,
      createdAt: Date.now(),
    };
    setFolders((prev) => [...prev, folder]);
    return folder;
  }

  function renameFolder(folderId: string, name: string) {
    const trimmed = name.trim();
    if (!trimmed) return;
    setFolders((prev) =>
      prev.map((f) => (f.id === folderId ? { ...f, name: trimmed } : f)),
    );
  }

  function deleteFolder(folderId: string) {
    setFolders((prev) => prev.filter((f) => f.id !== folderId));
  }

  function toggleFolderCollapsed(folderId: string) {
    setFolders((prev) =>
      prev.map((f) => (f.id === folderId ? { ...f, collapsed: !f.collapsed } : f)),
    );
  }

  return {
    workspaces,
    activeWorkspaceId,
    activeWorkspace,
    setActiveWorkspaceId,
    createWorkspace,
    updateWorkspace,
    deleteWorkspace,
    folders,
    createFolder,
    renameFolder,
    deleteFolder,
    toggleFolderCollapsed,
  };
}
