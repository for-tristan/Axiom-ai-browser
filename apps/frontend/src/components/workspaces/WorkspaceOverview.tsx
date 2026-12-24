import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode, RefObject } from "react";
import { SiteFavicon } from "../common/SiteFavicon";
import { AxiomAiIcon } from "../common/AxiomAiIcon";
import { TrashBinIcon } from "../common/ToolbarIcons";
import { buildSearchUrl } from "../../hooks/useSearchEngine";
import type { SearchEngineId } from "../../hooks/useSearchEngine";
import { useWorkspaceFiles } from "../../hooks/useWorkspaceFiles";
import type { WorkspaceFileMeta } from "../../utils/workspaceFilesStorage";
import {
  exportResearchReportMarkdown,
  useWorkspaceResearch,
} from "../../hooks/useWorkspaceResearch";
import type {
  InternalPageId,
  Tab,
  TabFolder,
  Workspace,
} from "../../types/browser";
import type { ResearchReport, SavedClip } from "../../types/workspace";

type OmniSearchMode = "tabs" | "web" | "research";

export interface WorkspaceOverviewProps {
  activeWorkspace: Workspace;
  workspaceTabs: Tab[];
  folders: TabFolder[];
  query: string;
  onQueryChange: (q: string) => void;
  homeSearchInputRef: RefObject<HTMLInputElement | null>;
  isDark: boolean;
  onAskAI: (prompt: string) => void;
  onOpenUrl?: (url: string) => void;
  onAddTab?: () => void;
  onSplitTab?: (tabId: number) => void;
  onSelectTab: (tabId: number) => void;
  onCloseTab: (tabId: number) => void;
  onTogglePinTab: (tabId: number) => void;
  onEditWorkspace: (ws: Workspace) => void;
  onSummarizeWorkspace: () => void;
  onExportSnapshot?: () => void;
  onImportSnapshot?: (file: File) => void;
  workspaces?: Workspace[];
  tabCountByWorkspace?: Record<string, number>;
  onSelectWorkspace?: (id: string) => void;
  onCreateWorkspace?: () => void;
  onMoveTabToWorkspace?: (tabId: number, workspaceId: string) => void;
  onMoveTabToFolder?: (tabId: number, folderId: string | undefined) => void;
  embeddedSidebar?: ReactNode;
  reports?: ResearchReport[];
  clips?: SavedClip[];
  onRunDeepResearch?: (query: string) => void;
  onDeleteReport?: (reportId: string) => void;
  onExportReport?: (report: ResearchReport) => void;
  onDeleteClip?: (clipId: string) => void;
  searchEngineId?: SearchEngineId;
  onOpenWorkspacePdf?: (name: string, blob: Blob, askAi?: boolean) => void;
}

const INTERNAL_PAGE_INFO: Record<
  InternalPageId,
  { icon: string; label: string; description: string }
> = {
  settings: {
    icon: "settings",
    label: "Settings",
    description: "Browser preferences & appearance",
  },
  history: {
    icon: "history",
    label: "History",
    description: "Previously visited pages",
  },
  bookmarks: {
    icon: "bookmarks",
    label: "Bookmarks",
    description: "Saved sites & folders",
  },
  downloads: {
    icon: "download",
    label: "Downloads",
    description: "Downloaded files",
  },
  workspaces: {
    icon: "grid_view",
    label: "Workspaces",
    description: "Workspace hub & open tabs",
  },
  pdf: {
    icon: "picture_as_pdf",
    label: "PDF",
    description: "In-app PDF document",
  },
};

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function getTabUrl(tab: Tab): string {
  return tab.url || tab.initialUrl || "";
}

function getTabTitle(tab: Tab): string {
  const trimmed = tab.title.trim();
  if (trimmed) return trimmed;
  if (tab.internalPage) return INTERNAL_PAGE_INFO[tab.internalPage].label;
  const url = getTabUrl(tab);
  return url ? hostnameOf(url) : "Untitled tab";
}

function getTabSubtitle(tab: Tab): string {
  if (tab.internalPage === "pdf") {
    const fileName = tab.pdfPath?.replace(/^.*[\\/]/, "").trim();
    return fileName || INTERNAL_PAGE_INFO.pdf.description;
  }
  if (tab.internalPage) {
    return INTERNAL_PAGE_INFO[tab.internalPage].description;
  }
  const raw = getTabUrl(tab);
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.replace(/^www\./, "");
    const path = parsed.pathname && parsed.pathname !== "/" ? parsed.pathname.replace(/\/$/, "") : "";
    return `${host}${path}`;
  } catch {
    return raw;
  }
}

function CardPreviewWireframe({ variant, color }: { variant: number; color: string }) {
  const accentSoft = `${color}1c`;
  const accentLine = `${color}3d`;

  if (variant === 1) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-3 bottom-2.5 flex flex-col gap-1.5"
      >
        <div className="grid grid-cols-3 gap-1.5">
          <div
            className="h-6 rounded-sm border border-outline-subtle/40"
            style={{ backgroundColor: accentSoft }}
          />
          <div className="h-6 rounded-sm bg-on-surface/[0.045] border border-outline-subtle/40" />
          <div className="h-6 rounded-sm bg-on-surface/[0.045] border border-outline-subtle/40" />
        </div>
        <div className="flex items-center gap-1.5">
          <div
            className="h-1.5 w-10 rounded-full"
            style={{ backgroundColor: accentLine }}
          />
          <div className="h-1.5 flex-1 rounded-full bg-on-surface/[0.06]" />
        </div>
      </div>
    );
  }

  if (variant === 2) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-3 bottom-2.5 flex items-end gap-2"
      >
        <div className="w-8 flex flex-col gap-1 pb-0.5">
          <div className="h-1.5 w-full rounded-full bg-on-surface/[0.08]" />
          <div className="h-1.5 w-5/6 rounded-full bg-on-surface/[0.05]" />
          <div className="h-1.5 w-4/6 rounded-full bg-on-surface/[0.05]" />
        </div>
        <div
          className="flex-1 h-8 rounded-sm border border-outline-subtle/40 p-1.5 flex items-end gap-1"
          style={{ backgroundColor: `${color}0f` }}
        >
          <div className="w-2 h-2.5 rounded-sm bg-on-surface/[0.08]" />
          <div
            className="w-2 h-4 rounded-sm"
            style={{ backgroundColor: accentLine }}
          />
          <div className="w-2 h-3 rounded-sm bg-on-surface/[0.08]" />
          <div
            className="w-2 h-5 rounded-sm"
            style={{ backgroundColor: `${color}52` }}
          />
          <div className="w-2 h-3.5 rounded-sm bg-on-surface/[0.08]" />
          <div className="flex-1" />
        </div>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-3 bottom-2.5 flex items-end gap-2.5"
    >
      <div className="flex-1 flex flex-col gap-1.5 pb-0.5">
        <div
          className="h-1.5 w-14 rounded-full"
          style={{ backgroundColor: accentLine }}
        />
        <div className="h-1.5 w-full rounded-full bg-on-surface/[0.07]" />
        <div className="h-1.5 w-4/5 rounded-full bg-on-surface/[0.05]" />
      </div>
      <div
        className="w-12 h-8 rounded-sm border border-outline-subtle/40 shrink-0"
        style={{ backgroundColor: accentSoft }}
      />
    </div>
  );
}

function formatRelativeTime(timestamp: number): string {
  const diffMs = Math.max(0, Date.now() - timestamp);
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function isUrlLike(value: string): boolean {
  return /^(https?:\/\/)?(localhost|[\w-]+(\.[\w-]+)+)(:\d+)?([/?#]\S*)?$/i.test(
    value,
  );
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={index}
          className="px-1.5 py-0.5 rounded bg-surface-container-high border border-outline-subtle/70 font-mono text-[12px] text-on-surface"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={index} className="font-semibold text-on-surface">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={index}>{part}</span>;
  });
}

function ReportMarkdownBody({ markdown }: { markdown: string }) {
  const blocks = useMemo(() => markdown.split(/\r?\n/), [markdown]);

  return (
    <div className="flex flex-col gap-2.5 text-[13.5px] leading-6 text-on-surface/90">
      {blocks.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) {
          return <div key={idx} className="h-1" aria-hidden="true" />;
        }
        if (line.startsWith("### ")) {
          return (
            <h4
              key={idx}
              className="font-title text-[14px] font-semibold tracking-[-0.01em] text-on-surface pt-2"
            >
              {renderInlineMarkdown(line.slice(4))}
            </h4>
          );
        }
        if (line.startsWith("## ")) {
          return (
            <h3
              key={idx}
              className="font-title text-[15.5px] font-semibold tracking-[-0.01em] text-on-surface pt-3"
            >
              {renderInlineMarkdown(line.slice(3))}
            </h3>
          );
        }
        if (line.startsWith("# ")) {
          return (
            <h2
              key={idx}
              className="font-title text-[17px] font-semibold tracking-[-0.015em] text-on-surface pt-2"
            >
              {renderInlineMarkdown(line.slice(2))}
            </h2>
          );
        }
        if (line.startsWith("> ")) {
          return (
            <blockquote
              key={idx}
              className="pl-3.5 border-l-2 border-primary/50 text-on-surface-variant italic"
            >
              {renderInlineMarkdown(line.slice(2))}
            </blockquote>
          );
        }
        if (/^[-*]\s+/.test(line)) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span
                className="mt-[9px] w-1.5 h-1.5 rounded-full bg-primary/70 shrink-0"
                aria-hidden="true"
              />
              <span className="flex-1 min-w-0">
                {renderInlineMarkdown(line.replace(/^[-*]\s+/, ""))}
              </span>
            </div>
          );
        }
        return (
          <p key={idx} className="text-on-surface/90">
            {renderInlineMarkdown(line)}
          </p>
        );
      })}
    </div>
  );
}

const OMNI_MODES: Array<{
  id: OmniSearchMode;
  label: string;
  icon: string;
  placeholder: string;
}> = [
  {
    id: "tabs",
    label: "Ask Tabs",
    icon: "tab_search",
    placeholder: "Search tabs or ask Axiom AI...",
  },
  {
    id: "web",
    label: "Web",
    icon: "travel_explore",
    placeholder: "Search the web or enter a URL...",
  },
  {
    id: "research",
    label: "Deep Research",
    icon: "axiom-ai",
    placeholder: "Enter a topic for deep multi-source research...",
  },
];

export function WorkspaceOverview({
  activeWorkspace,
  workspaceTabs,
  folders,
  query,
  onQueryChange,
  homeSearchInputRef,
  isDark,
  onAskAI,
  onOpenUrl,
  onAddTab,
  onSplitTab,
  onSelectTab,
  onCloseTab,
  onTogglePinTab,
  onEditWorkspace,
  onSummarizeWorkspace,
  onExportSnapshot,
  onImportSnapshot,
  workspaces,
  tabCountByWorkspace,
  onSelectWorkspace,
  onCreateWorkspace,
  onMoveTabToWorkspace,
  onMoveTabToFolder,
  embeddedSidebar,
  reports,
  clips,
  onRunDeepResearch,
  onDeleteReport,
  onExportReport,
  onDeleteClip,
  searchEngineId,
  onOpenWorkspacePdf,
}: WorkspaceOverviewProps) {
  const [activeFilter, setActiveFilter] = useState<string>("all");
  const [searchMode, setSearchMode] = useState<OmniSearchMode>("tabs");
  const [activeReport, setActiveReport] = useState<ResearchReport | null>(null);
  const [openMenuTabId, setOpenMenuTabId] = useState<number | null>(null);
  const openMenuRef = useRef<HTMLDivElement | null>(null);
  const snapshotInputRef = useRef<HTMLInputElement | null>(null);
  const fileUploadInputRef = useRef<HTMLInputElement | null>(null);
  const [isFilesDragOver, setIsFilesDragOver] = useState(false);
  const [lightboxState, setLightboxState] = useState<{
    meta: WorkspaceFileMeta;
    objectUrl: string;
  } | null>(null);

  const {
    files: workspaceFiles,
    error: filesError,
    clearError: clearFilesError,
    addFiles: addWorkspaceFiles,
    removeFile: removeWorkspaceFile,
    getFileRecord: getWorkspaceFileRecord,
  } = useWorkspaceFiles(activeWorkspace.id);

  const filteredWorkspaceFiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return workspaceFiles;
    return workspaceFiles.filter((f) => f.name.toLowerCase().includes(q));
  }, [workspaceFiles, query]);

  useEffect(() => {
    if (!lightboxState) return;
    const urlToRevoke = lightboxState.objectUrl;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setLightboxState(null);
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      URL.revokeObjectURL(urlToRevoke);
    };
  }, [lightboxState]);

  function formatFileSize(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
    const units = ["B", "KB", "MB", "GB"];
    let value = bytes;
    let idx = 0;
    while (value >= 1024 && idx < units.length - 1) {
      value /= 1024;
      idx += 1;
    }
    return `${value < 10 && idx > 0 ? value.toFixed(1) : Math.round(value)} ${units[idx]}`;
  }

  function fileKindIcon(file: WorkspaceFileMeta): string {
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (file.kind === "pdf") return "picture_as_pdf";
    if (file.kind === "image") return "image";
    if (["mp4", "webm", "mov", "mkv", "avi"].includes(ext) || file.mimeType.startsWith("video/")) return "movie";
    if (["mp3", "wav", "ogg", "m4a", "flac"].includes(ext) || file.mimeType.startsWith("audio/")) return "audio_file";
    if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return "folder_zip";
    if (["js", "ts", "tsx", "jsx", "py", "html", "css", "json", "xml", "yml", "yaml"].includes(ext)) return "code";
    if (file.kind === "document") return "description";
    return "insert_drive_file";
  }

  async function triggerFileDownload(file: WorkspaceFileMeta) {
    const rec = await getWorkspaceFileRecord(file.id);
    if (!rec) return;
    const url = URL.createObjectURL(rec.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handleOpenWorkspaceFile(file: WorkspaceFileMeta, askAi = false) {
    const rec = await getWorkspaceFileRecord(file.id);
    if (!rec) return;
    if (file.kind === "image") {
      const objectUrl = URL.createObjectURL(rec.blob);
      setLightboxState({ meta: file, objectUrl });
      return;
    }
    if (file.kind === "pdf" && onOpenWorkspacePdf) {
      onOpenWorkspacePdf(file.name, rec.blob, askAi);
      return;
    }
    const url = URL.createObjectURL(rec.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const researchStore = useWorkspaceResearch();
  const workspaceReports = useMemo(
    () => reports ?? researchStore.getWorkspaceReports(activeWorkspace.id),
    [reports, researchStore, activeWorkspace.id],
  );
  const workspaceClips = useMemo(
    () => clips ?? researchStore.getWorkspaceClips(activeWorkspace.id),
    [clips, researchStore, activeWorkspace.id],
  );

  useEffect(() => {
    if (!activeReport) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setActiveReport(null);
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [activeReport]);

  const currentActiveReport = useMemo(() => {
    if (!activeReport) return null;
    return workspaceReports.find((r) => r.id === activeReport.id) ?? null;
  }, [activeReport, workspaceReports]);

  useEffect(() => {
    if (openMenuTabId === null) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!openMenuRef.current?.contains(event.target as Node)) {
        setOpenMenuTabId(null);
      }
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpenMenuTabId(null);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [openMenuTabId]);

  const activeTabs = useMemo(
    () => workspaceTabs.filter((t) => !t.closing),
    [workspaceTabs],
  );

  const openContentTabs = useMemo(
    () =>
      activeTabs.filter(
        (t) =>
          t.internalPage !== "workspaces" &&
          Boolean(t.initialUrl || t.internalPage),
      ),
    [activeTabs],
  );

  const pinnedTabCount = useMemo(
    () => openContentTabs.filter((t) => Boolean(t.pinned)).length,
    [openContentTabs],
  );

  const webTabCount = useMemo(
    () => activeTabs.filter((t) => Boolean(t.initialUrl && !t.internalPage)).length,
    [activeTabs],
  );

  const workspaceFolders = useMemo(
    () => folders.filter((f) => f.workspaceId === activeWorkspace.id),
    [folders, activeWorkspace.id],
  );

  const folderById = useMemo(() => {
    const map = new Map<string, TabFolder>();
    for (const folder of workspaceFolders) {
      map.set(folder.id, folder);
    }
    return map;
  }, [workspaceFolders]);

  const folderTabCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tab of openContentTabs) {
      if (tab.folderId) {
        counts.set(tab.folderId, (counts.get(tab.folderId) ?? 0) + 1);
      }
    }
    return counts;
  }, [openContentTabs]);

  const hasFilterPills = pinnedTabCount > 0 || workspaceFolders.length > 0;

  const effectiveFilter = useMemo(() => {
    if (activeFilter === "all") return "all";
    if (activeFilter === "pinned") return pinnedTabCount > 0 ? "pinned" : "all";
    return folderById.has(activeFilter) ? activeFilter : "all";
  }, [activeFilter, pinnedTabCount, folderById]);

  const filteredTabs = useMemo(() => {
    const byFolder =
      effectiveFilter === "all"
        ? openContentTabs
        : effectiveFilter === "pinned"
          ? openContentTabs.filter((t) => Boolean(t.pinned))
          : openContentTabs.filter((t) => t.folderId === effectiveFilter);
    const q = query.trim().toLowerCase();
    if (!q) return byFolder;
    return byFolder.filter(
      (t) =>
        (t.title || "").toLowerCase().includes(q) ||
        (t.url || t.initialUrl || "").toLowerCase().includes(q),
    );
  }, [effectiveFilter, openContentTabs, query]);

  function openExternalLink(url: string) {
    if (onOpenUrl) {
      onOpenUrl(url);
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }

  function focusDeepResearchInput() {
    setSearchMode("research");
    window.requestAnimationFrame(() => {
      homeSearchInputRef.current?.focus();
    });
  }

  function handleDeleteReport(reportId: string) {
    if (onDeleteReport) {
      onDeleteReport(reportId);
    } else {
      researchStore.deleteReport(reportId);
    }
    setActiveReport((prev) => (prev?.id === reportId ? null : prev));
  }

  function handleExportReport(report: ResearchReport) {
    if (onExportReport) {
      onExportReport(report);
    } else {
      exportResearchReportMarkdown(report);
    }
  }

  function handleDeleteClip(clipId: string) {
    if (onDeleteClip) {
      onDeleteClip(clipId);
    } else {
      researchStore.deleteClip(clipId);
    }
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    if (searchMode === "research") {
      if (onRunDeepResearch) {
        onRunDeepResearch(trimmed);
      } else {
        onAskAI(trimmed);
      }
      onQueryChange("");
      return;
    }

    if (searchMode === "web") {
      if (onOpenUrl) {
        if (isUrlLike(trimmed)) {
          onOpenUrl(trimmed);
        } else {
          onOpenUrl(buildSearchUrl(searchEngineId ?? "google", trimmed));
        }
      } else {
        onAskAI(trimmed);
      }
      onQueryChange("");
      return;
    }

    if (filteredTabs.length > 0) {
      onSelectTab(filteredTabs[0].id);
      onQueryChange("");
      return;
    }
    if (onOpenUrl && isUrlLike(trimmed)) {
      onOpenUrl(trimmed);
      onQueryChange("");
      return;
    }
    onAskAI(trimmed);
    onQueryChange("");
  }

  const activeOmniMode = OMNI_MODES.find((mode) => mode.id === searchMode) ?? OMNI_MODES[0];

  function handleCardKeyDown(e: KeyboardEvent<HTMLDivElement>, tabId: number) {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelectTab(tabId);
    }
  }

  return (
    <div className="flex-1 flex min-h-0 w-full bg-surface overflow-hidden">
      {embeddedSidebar}
      <main className="flex-1 min-w-0 flex flex-col min-h-0 bg-surface overflow-hidden">
      {/* Top Workspace Header Bar */}
      <header className="w-full px-6 py-3 border-b border-outline-subtle/60 flex items-center justify-between gap-4 shrink-0 bg-surface">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{
              backgroundColor: activeWorkspace.color,
              boxShadow: `0 0 10px ${activeWorkspace.color}66`,
            }}
            aria-hidden="true"
          />
          <span className="font-title text-[14px] leading-5 font-medium tracking-[-0.01em] text-on-surface truncate">
            {activeWorkspace.name} Workspace
          </span>
          <span className="font-body text-body-sm text-on-surface-variant tabular-nums shrink-0">
            ·{" "}
            {openContentTabs.length === 0
              ? "0 open tabs"
              : `${activeTabs.length} ${activeTabs.length === 1 ? "tab" : "tabs"}`}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            title="Workspace state is saved locally"
            className="inline-flex items-center gap-1.5 bg-surface-container-low border border-outline-subtle/70 rounded-full px-2.5 py-0.5 text-[11px] font-label text-on-surface-variant"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${isDark ? "bg-emerald-400" : "bg-emerald-600"}`}
              aria-hidden="true"
            />
            Saved locally
          </span>

          {activeWorkspace.isolatedSession && (
            <span
              title="Separate cookies and logins for this workspace"
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-surface-container-low border border-outline-subtle/70 text-[11px] font-label text-on-surface-variant"
            >
              <span className="material-symbols-outlined text-[13px] text-primary" aria-hidden="true">shield_person</span>
              Isolated
            </span>
          )}

          {webTabCount >= 2 && (
            <button
              type="button"
              onClick={onSummarizeWorkspace}
              className="tactile-press inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container border border-outline-subtle/70 hover:border-outline-focus/40 font-label text-[12px] text-on-surface-variant hover:text-on-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
            >
              <AxiomAiIcon size={14} className="text-primary shrink-0" />
              <span>Summarize</span>
            </button>
          )}

          {onExportSnapshot && (
            <button
              type="button"
              onClick={onExportSnapshot}
              title="Export snapshot"
              aria-label="Export snapshot"
              className="tactile-press w-7 h-7 rounded-lg inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high border border-transparent hover:border-outline-subtle/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                download
              </span>
            </button>
          )}

          {onImportSnapshot && (
            <>
              <input
                ref={snapshotInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onImportSnapshot(file);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => snapshotInputRef.current?.click()}
                title="Import snapshot"
                aria-label="Import snapshot"
                className="tactile-press w-7 h-7 rounded-lg inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high border border-transparent hover:border-outline-subtle/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  upload_file
                </span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onEditWorkspace(activeWorkspace)}
            title="Edit workspace"
            aria-label="Edit workspace"
            className="tactile-press w-7 h-7 rounded-lg inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high border border-transparent hover:border-outline-subtle/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              tune
            </span>
          </button>
        </div>
      </header>

      {/* Top Workspace Switcher Strip (shown only when no embedded sidebar is rendered) */}
      {!embeddedSidebar && workspaces && workspaces.length > 0 && (
        <nav
          aria-label="Workspace switcher"
          className="w-full px-6 py-2 border-b border-outline-subtle/50 bg-surface-container-low/40 flex items-center gap-2 overflow-x-auto shrink-0"
        >
          {workspaces.map((ws) => {
            const isActive = ws.id === activeWorkspace.id;
            const count =
              tabCountByWorkspace?.[ws.id] ?? (isActive ? activeTabs.length : 0);

            return (
              <button
                key={ws.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => onSelectWorkspace?.(ws.id)}
                style={
                  isActive
                    ? {
                        backgroundColor: `${ws.color}1c`,
                        borderColor: `${ws.color}66`,
                      }
                    : undefined
                }
                className={`tactile-press inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-label text-[12px] whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                  isActive
                    ? "text-on-surface font-medium"
                    : "bg-surface-container-low border-outline-subtle/70 text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: ws.color }}
                  aria-hidden="true"
                />
                <span
                  className="material-symbols-outlined text-[14px] shrink-0"
                  style={isActive ? { color: ws.color } : undefined}
                  aria-hidden="true"
                >
                  {ws.icon}
                </span>
                <span>{ws.name}</span>
                <span className="text-[11px] opacity-75 tabular-nums">{count}</span>
                {ws.isolatedSession && (
                  <span
                    className="material-symbols-outlined text-[13px] text-primary shrink-0"
                    title="Isolated session"
                    aria-hidden="true"
                  >
                    shield_person
                  </span>
                )}
              </button>
            );
          })}

          {onCreateWorkspace && (
            <button
              type="button"
              onClick={onCreateWorkspace}
              className="tactile-press inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-dashed border-outline-subtle/80 hover:border-outline-focus/50 bg-transparent hover:bg-surface-container font-label text-[12px] text-on-surface-variant hover:text-on-surface whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
            >
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                add
              </span>
              <span>New</span>
            </button>
          )}
        </nav>
      )}

      {/* Scrollable Workspace Overview Canvas */}
      <div className="ws-view-fade flex-1 overflow-y-auto px-6 py-8 flex flex-col items-center relative">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[340px]"
          style={{
            background: `radial-gradient(640px 260px at 50% 0%, ${activeWorkspace.color}14, transparent 72%)`,
          }}
        />

        <div className="relative z-10 w-full max-w-4xl flex flex-col gap-8">
          {/* Upgraded Omni-Search Bar with Mode Chips */}
          <section aria-label="Workspace omni-search" className="w-full max-w-2xl mx-auto flex flex-col items-center gap-2.5">
            <form
              role="search"
              onSubmit={handleSearchSubmit}
              className="w-full flex items-center gap-2.5 h-12 px-4 rounded-2xl bg-surface-container-low/95 hover:bg-surface-container border border-outline-subtle focus-within:border-outline-focus focus-within:ring-2 focus-within:ring-outline-focus/20 transition-all shadow-[0_8px_24px_-14px_rgba(15,23,42,0.22)]"
            >
              <span
                className={`material-symbols-outlined text-[18px] shrink-0 transition-colors ${
                  searchMode === "research" ? "text-primary" : "text-on-surface-variant"
                }`}
                aria-hidden="true"
              >
                {activeOmniMode.icon}
              </span>
              <input
                ref={homeSearchInputRef}
                type="text"
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                placeholder={activeOmniMode.placeholder}
                aria-label={activeOmniMode.placeholder}
                className="flex-1 min-w-0 bg-transparent border-0 p-0 font-body text-[14px] text-on-surface placeholder:text-on-surface-variant focus:ring-0 focus:outline-none"
              />
              {query.trim() && (
                <button
                  type="button"
                  onClick={() => onQueryChange("")}
                  aria-label="Clear search"
                  className="w-6 h-6 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors shrink-0"
                >
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">close</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const trimmed = query.trim();
                  if (searchMode === "research") {
                    if (trimmed) {
                      if (onRunDeepResearch) {
                        onRunDeepResearch(trimmed);
                      } else {
                        onAskAI(trimmed);
                      }
                      onQueryChange("");
                    } else {
                      focusDeepResearchInput();
                    }
                    return;
                  }
                  if (searchMode === "web" && trimmed && onOpenUrl) {
                    onOpenUrl(
                      isUrlLike(trimmed)
                        ? trimmed
                        : buildSearchUrl(searchEngineId ?? "google", trimmed),
                    );
                    onQueryChange("");
                    return;
                  }
                  onAskAI(
                    trimmed ||
                      `Summarize the key topics and main points across all open tabs in the ${activeWorkspace.name} workspace.`,
                  );
                  if (trimmed) onQueryChange("");
                }}
                title={
                  searchMode === "research"
                    ? "Run Deep Research"
                    : searchMode === "web"
                      ? "Search the Web"
                      : "Ask Axiom AI"
                }
                aria-label={
                  searchMode === "research"
                    ? "Run Deep Research"
                    : searchMode === "web"
                      ? "Search the Web"
                      : "Ask Axiom AI"
                }
                className="tactile-press w-8 h-8 rounded-xl inline-flex items-center justify-center text-primary bg-primary/10 hover:bg-primary/20 border border-primary/20 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
              >
                {searchMode === "research" ? (
                  <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                    arrow_forward
                  </span>
                ) : (
                  <AxiomAiIcon size={17} className="shrink-0" />
                )}
              </button>
            </form>

            <div
              role="group"
              aria-label="Search mode"
              className="flex items-center justify-center gap-1.5 flex-wrap"
            >
              {OMNI_MODES.map((mode) => {
                const isSelected = searchMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      setSearchMode(mode.id);
                      homeSearchInputRef.current?.focus();
                    }}
                    className={`tactile-press inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-label text-[11.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                      isSelected
                        ? "bg-primary/12 border-primary/40 text-on-surface font-medium"
                        : "bg-surface-container-low border-outline-subtle text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
                    }`}
                  >
                    {mode.icon === "axiom-ai" ? (
                      <AxiomAiIcon
                        size={14}
                        className={`shrink-0 ${isSelected ? "text-primary" : "text-on-surface-variant"}`}
                      />
                    ) : (
                      <span
                        className={`material-symbols-outlined text-[13px] ${
                          isSelected ? "text-primary" : "text-on-surface-variant"
                        }`}
                        aria-hidden="true"
                      >
                        {mode.icon}
                      </span>
                    )}
                    <span>{mode.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Research Reports Bento Section */}
          <section aria-labelledby="research-reports-heading" className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3 flex-wrap px-1">
              <div className="flex items-center gap-2">
                <AxiomAiIcon size={16} className="text-primary shrink-0" />
                <h2
                  id="research-reports-heading"
                  className="font-label text-label-md text-neutral-90"
                >
                  Research Reports
                </h2>
                <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-surface-container-low border border-outline-subtle/70 font-label text-[11px] text-on-surface-variant tabular-nums">
                  {workspaceReports.length}
                </span>
              </div>

              {workspaceReports.length > 0 && (
                <button
                  type="button"
                  onClick={focusDeepResearchInput}
                  className="tactile-press inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container border border-outline-subtle hover:border-primary/40 font-label text-[11.5px] text-on-surface-variant hover:text-on-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                >
                  <span className="material-symbols-outlined text-[14px] text-primary" aria-hidden="true">
                    add
                  </span>
                  <span>New Deep Research</span>
                </button>
              )}
            </div>

            {workspaceReports.length === 0 ? (
              <div className="rounded-xl bg-surface-container-low/75 border border-dashed border-outline-subtle px-6 py-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                    <AxiomAiIcon size={20} className="text-primary shrink-0" />
                  </div>
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <h3 className="font-title text-[13.5px] font-medium text-on-surface">
                      No research reports saved yet
                    </h3>
                    <p className="font-body text-body-sm text-on-surface-variant">
                      Run a multi-source Deep Research synthesis to save structured reports in this workspace.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={focusDeepResearchInput}
                  className="tactile-press shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/15 hover:bg-primary/25 border border-primary/30 hover:border-primary/50 font-label text-[12px] text-on-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                >
                  <span className="material-symbols-outlined text-[15px] text-primary" aria-hidden="true">
                    add
                  </span>
                  <span>New Deep Research</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {workspaceReports.map((report) => (
                  <article
                    key={report.id}
                    className="group rounded-xl bg-surface-container-low/90 hover:bg-surface-container border border-outline-subtle hover:border-outline-focus/45 p-4 flex flex-col gap-3 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/12 border border-primary/25 font-label text-[10.5px] font-medium text-primary shrink-0">
                        <AxiomAiIcon size={12} className="shrink-0" />
                        Deep Research
                      </span>

                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-label text-[11px] text-on-surface-variant truncate tabular-nums">
                          {report.sources.length} {report.sources.length === 1 ? "source" : "sources"} · {formatRelativeTime(report.updatedAt)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteReport(report.id)}
                          aria-label={`Delete report ${report.title}`}
                          title="Delete report"
                          className="w-6 h-6 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-red-500 hover:bg-surface-container-high opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                        >
                          <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                            delete
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                      <h3 className="font-title text-[14.5px] leading-5 font-medium tracking-[-0.01em] text-on-surface truncate">
                        {report.title}
                      </h3>
                      <p className="font-body text-body-sm text-on-surface-variant line-clamp-2">
                        {report.summary || "No executive summary available."}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 pt-1 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setActiveReport(report)}
                        className="tactile-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container border border-outline-subtle hover:border-primary/40 hover:bg-surface-container-high font-label text-[12px] text-on-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                      >
                        <span className="material-symbols-outlined text-[14px] text-primary" aria-hidden="true">
                          menu_book
                        </span>
                        <span>Read Report</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleExportReport(report)}
                        className="tactile-press inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-transparent hover:bg-surface-container-high border border-outline-subtle/80 font-label text-[12px] text-on-surface-variant hover:text-on-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                      >
                        <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                          download
                        </span>
                        <span>Export MD</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          {/* Open Tabs Visual Cards Grid */}
          {openContentTabs.length === 0 ? (
            <section aria-label="Workspace ready" className="w-full">
              <div className="rounded-xl bg-surface-container-low/70 border border-outline-subtle/70 px-6 py-8 flex flex-col items-center justify-center text-center gap-3">
                <div
                  className="w-11 h-11 rounded-full flex items-center justify-center border border-outline-subtle/60"
                  style={{
                    backgroundColor: `${activeWorkspace.color}18`,
                    color: activeWorkspace.color,
                  }}
                >
                  <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                    {activeWorkspace.icon}
                  </span>
                </div>
                <div className="flex flex-col gap-1 max-w-md">
                  <h2 className="font-title text-[14px] leading-5 font-medium tracking-[-0.01em] text-on-surface">
                    Your {activeWorkspace.name} workspace is ready
                  </h2>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    Search above or open a site to see live tab previews here
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
                  <button
                    type="button"
                    onClick={() => onAddTab?.()}
                    className="tactile-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high border border-outline-subtle/80 hover:border-outline-focus/40 font-label text-[12px] text-on-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                  >
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                      add
                    </span>
                    <span>New Tab</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onAskAI(`Help me plan my ${activeWorkspace.name} workspace.`)
                    }
                    className="tactile-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/15 hover:bg-primary/25 border border-primary/30 hover:border-primary/50 font-label text-[12px] text-on-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                  >
                    <AxiomAiIcon size={15} className="text-primary shrink-0" />
                    <span>Ask Axiom AI</span>
                  </button>
                </div>
              </div>
            </section>
          ) : (
            <section aria-labelledby="open-tabs-heading" className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3 flex-wrap px-1">
                <div className="flex items-center gap-2">
                  <h2
                    id="open-tabs-heading"
                    className="font-label text-label-md text-neutral-90"
                  >
                    Open Tabs
                  </h2>
                  <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-surface-container-low border border-outline-subtle/70 font-label text-[11px] text-on-surface-variant tabular-nums">
                    {filteredTabs.length}
                  </span>
                </div>

                {hasFilterPills && (
                  <div
                    role="group"
                    aria-label="Filter open tabs"
                    className="flex items-center gap-1.5 flex-wrap"
                  >
                    <button
                      type="button"
                      aria-pressed={effectiveFilter === "all"}
                      onClick={() => setActiveFilter("all")}
                      style={
                        effectiveFilter === "all"
                          ? {
                              backgroundColor: `${activeWorkspace.color}1c`,
                              borderColor: `${activeWorkspace.color}66`,
                            }
                          : undefined
                      }
                      className={`tactile-press inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border font-label text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                        effectiveFilter === "all"
                          ? "text-on-surface font-medium"
                          : "bg-surface-container-low border-outline-subtle/70 text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
                      }`}
                    >
                      <span>All</span>
                      <span className="opacity-70 tabular-nums">{openContentTabs.length}</span>
                    </button>

                    {pinnedTabCount > 0 && (
                      <button
                        type="button"
                        aria-pressed={effectiveFilter === "pinned"}
                        onClick={() => setActiveFilter("pinned")}
                        style={
                          effectiveFilter === "pinned"
                            ? {
                                backgroundColor: `${activeWorkspace.color}1c`,
                                borderColor: `${activeWorkspace.color}66`,
                              }
                            : undefined
                        }
                        className={`tactile-press inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border font-label text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                          effectiveFilter === "pinned"
                            ? "text-on-surface font-medium"
                            : "bg-surface-container-low border-outline-subtle/70 text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
                        }`}
                      >
                        <span
                          className="material-symbols-outlined text-[12px]"
                          style={
                            effectiveFilter === "pinned"
                              ? { color: activeWorkspace.color }
                              : undefined
                          }
                          aria-hidden="true"
                        >
                          keep
                        </span>
                        <span>Pinned</span>
                        <span className="opacity-70 tabular-nums">{pinnedTabCount}</span>
                      </button>
                    )}

                    {workspaceFolders.map((folder) => {
                      const isActive = effectiveFilter === folder.id;
                      const count = folderTabCounts.get(folder.id) ?? 0;

                      return (
                        <button
                          key={folder.id}
                          type="button"
                          aria-pressed={isActive}
                          onClick={() => setActiveFilter(folder.id)}
                          style={
                            isActive
                              ? {
                                  backgroundColor: `${activeWorkspace.color}1c`,
                                  borderColor: `${activeWorkspace.color}66`,
                                }
                              : undefined
                          }
                          className={`tactile-press inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border font-label text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                            isActive
                              ? "text-on-surface font-medium"
                              : "bg-surface-container-low border-outline-subtle/70 text-on-surface-variant hover:text-on-surface hover:bg-surface-container"
                          }`}
                        >
                          <span
                            className="material-symbols-outlined text-[12px]"
                            style={isActive ? { color: activeWorkspace.color } : undefined}
                            aria-hidden="true"
                          >
                            folder
                          </span>
                          <span>{folder.name}</span>
                          <span className="opacity-70 tabular-nums">{count}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {filteredTabs.length === 0 ? (
                <div className="rounded-xl bg-surface-container-low/60 border border-outline-subtle/60 px-6 py-8 text-center">
                  <p className="font-body text-body-sm text-on-surface-variant">
                    No open tabs match this filter.
                  </p>
                </div>
              ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {filteredTabs.map((tab, idx) => {
                  const tabTitle = getTabTitle(tab);
                  const tabUrl = getTabUrl(tab);
                  const tabSubtitle = getTabSubtitle(tab);
                  const folder = tab.folderId ? folderById.get(tab.folderId) : undefined;
                  const internalInfo = tab.internalPage
                    ? INTERNAL_PAGE_INFO[tab.internalPage]
                    : undefined;
                  const pillLabel = folder
                    ? folder.name
                    : tab.pinned
                      ? "Pinned"
                      : internalInfo
                        ? internalInfo.label
                        : hostnameOf(tabUrl);

                  return (
                    <div
                      key={tab.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectTab(tab.id)}
                      onKeyDown={(e) => handleCardKeyDown(e, tab.id)}
                      style={{ animationDelay: `${Math.min(idx * 40, 240)}ms` }}
                      className="ws-card-enter tactile-press group relative rounded-xl bg-surface-container-low/85 hover:bg-surface-container border border-outline-subtle/80 hover:border-outline-focus/45 p-3.5 flex flex-col gap-3 text-left cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                    >
                      {/* Visual Preview Box */}
                      <div className="h-28 w-full rounded-lg bg-surface border border-outline-subtle/60 relative overflow-hidden p-3 flex flex-col justify-between">
                        {tab.thumbnail ? (
                          <>
                            <img
                              src={tab.thumbnail}
                              alt=""
                              className="absolute inset-0 w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
                            />
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/20"
                            />
                          </>
                        ) : (
                          <>
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-x-0 top-0 h-10"
                              style={{
                                background: `linear-gradient(180deg, ${activeWorkspace.color}14 0%, transparent 100%)`,
                              }}
                            />

                            <CardPreviewWireframe
                              variant={tab.id % 3}
                              color={activeWorkspace.color}
                            />
                          </>
                        )}

                        <div className="relative z-10 flex items-start justify-between gap-2">
                          <span className="w-7 h-7 rounded-md bg-surface-container border border-outline-subtle flex items-center justify-center shrink-0">
                            {tab.loading ? (
                              <span
                                className="material-symbols-outlined text-[15px] text-primary is-spinning"
                                aria-hidden="true"
                              >
                                progress_activity
                              </span>
                            ) : internalInfo ? (
                              <span
                                className="material-symbols-outlined text-[15px]"
                                style={{ color: activeWorkspace.color }}
                                aria-hidden="true"
                              >
                                {internalInfo.icon}
                              </span>
                            ) : (
                              <SiteFavicon
                                url={tabUrl}
                                favicon={tab.favicon}
                                className="w-4 h-4 rounded-sm object-contain"
                                iconClassName="text-[15px] text-on-surface-variant"
                              />
                            )}
                          </span>

                          <div className="flex items-center gap-1 shrink-0">
                            {onSplitTab && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSplitTab(tab.id);
                                }}
                                aria-label={`Open ${tabTitle} in split view`}
                                title="Open in Split View"
                                className="w-6 h-6 rounded-md inline-flex items-center justify-center border border-outline-subtle/70 bg-surface-container/90 backdrop-blur-sm text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                              >
                                <span
                                  className="material-symbols-outlined text-[13px]"
                                  aria-hidden="true"
                                >
                                  vertical_split
                                </span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onTogglePinTab(tab.id);
                              }}
                              aria-label={tab.pinned ? `Unpin ${tabTitle}` : `Pin ${tabTitle}`}
                              aria-pressed={Boolean(tab.pinned)}
                              title={tab.pinned ? "Unpin tab" : "Pin tab"}
                              className={`w-6 h-6 rounded-md inline-flex items-center justify-center border border-outline-subtle/70 bg-surface-container/90 backdrop-blur-sm text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                                tab.pinned
                                  ? "opacity-90"
                                  : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
                              }`}
                              style={
                                tab.pinned
                                  ? {
                                      color: activeWorkspace.color,
                                      borderColor: `${activeWorkspace.color}55`,
                                    }
                                  : undefined
                              }
                            >
                              <span
                                className="material-symbols-outlined text-[13px]"
                                aria-hidden="true"
                              >
                                keep
                              </span>
                            </button>

                            {(onMoveTabToFolder || onMoveTabToWorkspace) && (
                              <div
                                ref={openMenuTabId === tab.id ? openMenuRef : undefined}
                                className="relative"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  aria-label={`More actions for ${tabTitle}`}
                                  aria-haspopup="menu"
                                  aria-expanded={openMenuTabId === tab.id}
                                  title="More actions"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenMenuTabId((prev) => (prev === tab.id ? null : tab.id));
                                  }}
                                  className={`w-6 h-6 rounded-md inline-flex items-center justify-center border border-outline-subtle/70 bg-surface-container/90 backdrop-blur-sm text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus ${
                                    openMenuTabId === tab.id
                                      ? "opacity-100"
                                      : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
                                  }`}
                                >
                                  <span
                                    className="material-symbols-outlined text-[13px]"
                                    aria-hidden="true"
                                  >
                                    more_horiz
                                  </span>
                                </button>

                                {openMenuTabId === tab.id && (
                                  <div
                                    role="menu"
                                    className="aether-menu-panel absolute right-0 top-full mt-1 z-30 min-w-[180px] rounded-lg bg-surface-container border border-outline-subtle shadow-[0_14px_34px_-10px_rgba(0,0,0,0.65)] py-1 flex flex-col"
                                  >
                                    {onMoveTabToFolder &&
                                      (workspaceFolders.length > 0 || tab.folderId) && (
                                        <>
                                          <div className="px-2.5 py-1 font-label text-[10px] uppercase tracking-wider text-on-surface-variant/80">
                                            Move to Folder
                                          </div>
                                          {workspaceFolders
                                            .filter((f) => f.id !== tab.folderId)
                                            .map((f) => (
                                              <button
                                                key={f.id}
                                                type="button"
                                                role="menuitem"
                                                onClick={() => {
                                                  onMoveTabToFolder(tab.id, f.id);
                                                  setOpenMenuTabId(null);
                                                }}
                                                className="w-full px-2.5 py-1.5 flex items-center gap-2 text-left font-label text-[12px] text-on-surface hover:bg-surface-container-high transition-colors"
                                              >
                                                <span
                                                  className="material-symbols-outlined text-[14px] text-on-surface-variant shrink-0"
                                                  aria-hidden="true"
                                                >
                                                  folder
                                                </span>
                                                <span className="truncate">{f.name}</span>
                                              </button>
                                            ))}
                                          {tab.folderId && (
                                            <button
                                              type="button"
                                              role="menuitem"
                                              onClick={() => {
                                                onMoveTabToFolder(tab.id, undefined);
                                                setOpenMenuTabId(null);
                                              }}
                                              className="w-full px-2.5 py-1.5 flex items-center gap-2 text-left font-label text-[12px] text-on-surface hover:bg-surface-container-high transition-colors"
                                            >
                                              <span
                                                className="material-symbols-outlined text-[14px] text-on-surface-variant shrink-0"
                                                aria-hidden="true"
                                              >
                                                folder_off
                                              </span>
                                              <span>Remove from folder</span>
                                            </button>
                                          )}
                                        </>
                                      )}

                                    {onMoveTabToWorkspace &&
                                      (workspaces ?? []).some((ws) => ws.id !== activeWorkspace.id) && (
                                        <>
                                          {onMoveTabToFolder &&
                                            (workspaceFolders.length > 0 || tab.folderId) && (
                                              <div className="my-1 h-px bg-outline-subtle/60" />
                                            )}
                                          <div className="px-2.5 py-1 font-label text-[10px] uppercase tracking-wider text-on-surface-variant/80">
                                            Move to Workspace
                                          </div>
                                          {(workspaces ?? [])
                                            .filter((ws) => ws.id !== activeWorkspace.id)
                                            .map((ws) => (
                                              <button
                                                key={ws.id}
                                                type="button"
                                                role="menuitem"
                                                onClick={() => {
                                                  onMoveTabToWorkspace(tab.id, ws.id);
                                                  setOpenMenuTabId(null);
                                                }}
                                                className="w-full px-2.5 py-1.5 flex items-center gap-2 text-left font-label text-[12px] text-on-surface hover:bg-surface-container-high transition-colors"
                                              >
                                                <span
                                                  className="material-symbols-outlined text-[14px] shrink-0"
                                                  style={{ color: ws.color }}
                                                  aria-hidden="true"
                                                >
                                                  {ws.icon}
                                                </span>
                                                <span className="truncate">{ws.name}</span>
                                              </button>
                                            ))}
                                        </>
                                      )}
                                  </div>
                                )}
                              </div>
                            )}

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onCloseTab(tab.id);
                              }}
                              aria-label={`Close ${tabTitle}`}
                              title="Close tab"
                              className="w-6 h-6 rounded-md inline-flex items-center justify-center border border-outline-subtle/70 bg-surface-container/90 backdrop-blur-sm text-on-surface-variant hover:text-red-600 dark:hover:text-red-400 hover:bg-surface-container-high opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                            >
                              <span
                                className="material-symbols-outlined text-[13px]"
                                aria-hidden="true"
                              >
                                close
                              </span>
                            </button>
                          </div>
                        </div>

                        {tab.loading && (
                          <div
                            aria-hidden="true"
                            className="absolute inset-x-0 bottom-0 h-[2px] bg-transparent overflow-hidden"
                          >
                            <div className="loading-sweep-bar h-full w-2/5" />
                          </div>
                        )}
                      </div>

                      {/* Card Meta */}
                      <div className="flex flex-col gap-1.5 min-w-0">
                        <h3 className="font-title text-[13.5px] leading-5 font-medium tracking-[-0.01em] text-on-surface truncate">
                          {tabTitle}
                        </h3>

                        <div className="flex items-center flex-wrap gap-1.5 min-w-0">
                          <span className="inline-flex max-w-full items-center gap-1 px-2 py-0.5 rounded-md bg-surface-container-high border border-outline-subtle/60 font-label text-[11px] text-on-surface-variant">
                            {folder ? (
                              <span
                                className="material-symbols-outlined text-[12px] shrink-0"
                                style={{ color: activeWorkspace.color }}
                                aria-hidden="true"
                              >
                                folder
                              </span>
                            ) : tab.pinned ? (
                              <span
                                className="material-symbols-outlined text-[12px] shrink-0"
                                style={{ color: activeWorkspace.color }}
                                aria-hidden="true"
                              >
                                keep
                              </span>
                            ) : null}
                            <span className="truncate">{pillLabel}</span>
                          </span>

                          {(tab.audible || tab.muted) && (
                            <span
                              title={tab.muted ? "Muted" : "Playing audio"}
                              className="inline-flex items-center justify-center px-1.5 py-0.5 rounded-md bg-surface-container-high border border-outline-subtle/60 text-on-surface-variant shrink-0"
                            >
                              <span
                                className="material-symbols-outlined text-[12px]"
                                aria-hidden="true"
                              >
                                {tab.muted ? "volume_off" : "volume_up"}
                              </span>
                            </span>
                          )}

                          {tab.sleeping && (
                            <span
                              title="Tab is sleeping to save memory"
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-surface-container-high border border-outline-subtle/60 font-label text-[11px] text-on-surface-variant shrink-0"
                            >
                              <span
                                className="material-symbols-outlined text-[12px]"
                                aria-hidden="true"
                              >
                                bedtime
                              </span>
                              <span>Sleeping</span>
                            </span>
                          )}
                        </div>

                        {tabSubtitle && (
                          <p className="font-body text-body-sm text-on-surface-variant truncate">
                            {tabSubtitle}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              )}
            </section>
          )}

          {/* Files & Media Section (IndexedDB per workspace) */}
          <section
            aria-labelledby="workspace-files-heading"
            onDragOver={(e) => {
              if (!e.dataTransfer?.types?.includes("Files")) return;
              e.preventDefault();
              e.stopPropagation();
              if (!isFilesDragOver) setIsFilesDragOver(true);
            }}
            onDragLeave={(e) => {
              if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
              setIsFilesDragOver(false);
            }}
            onDrop={(e) => {
              const dropped = e.dataTransfer?.files;
              if (!dropped || dropped.length === 0) return;
              e.preventDefault();
              e.stopPropagation();
              setIsFilesDragOver(false);
              void addWorkspaceFiles(dropped);
            }}
            className={`flex flex-col gap-3 rounded-2xl transition-colors ${
              isFilesDragOver ? "ring-2 ring-dashed ring-primary bg-primary/5 p-2 -m-2" : ""
            }`}
          >
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2 min-w-0">
                <span className="material-symbols-outlined text-[15px] text-on-surface-variant" aria-hidden="true">
                  folder_open
                </span>
                <h2
                  id="workspace-files-heading"
                  className="font-label text-label-md text-neutral-90"
                >
                  Files &amp; Media
                </h2>
                <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-surface-container-low border border-outline-subtle/70 font-label text-[11px] text-on-surface-variant tabular-nums">
                  {filteredWorkspaceFiles.length}
                </span>
              </div>

              <input
                ref={fileUploadInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  const list = e.target.files;
                  if (list && list.length > 0) {
                    void addWorkspaceFiles(list);
                  }
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => fileUploadInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container-low hover:bg-surface-container-high border border-outline-subtle font-label text-label-sm text-on-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  add
                </span>
                Add Files
              </button>
            </div>

            {filesError && (
              <div
                role="alert"
                className="rounded-xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 flex items-center justify-between gap-3 text-red-600 dark:text-red-400 font-body text-[12.5px]"
              >
                <span className="min-w-0">{filesError}</span>
                <button
                  type="button"
                  onClick={clearFilesError}
                  aria-label="Dismiss file error"
                  className="w-6 h-6 rounded-md inline-flex items-center justify-center hover:bg-red-500/15 shrink-0"
                >
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">close</span>
                </button>
              </div>
            )}

            {filteredWorkspaceFiles.length === 0 ? (
              <button
                type="button"
                onClick={() => fileUploadInputRef.current?.click()}
                className={`w-full rounded-xl border border-dashed px-4 py-5 flex items-center justify-between gap-3 text-left transition-colors ${
                  isFilesDragOver
                    ? "border-primary bg-primary/10 text-on-surface"
                    : "border-outline-subtle bg-surface-container-low/60 hover:bg-surface-container-low text-on-surface-variant"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="material-symbols-outlined text-[20px] text-primary shrink-0" aria-hidden="true">
                    upload_file
                  </span>
                  <p className="font-body text-body-sm">
                    Drop images, PDFs, or any files here to keep them in this workspace.
                  </p>
                </div>
                <span className="shrink-0 font-label text-label-sm text-primary">
                  + Add Files
                </span>
              </button>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {filteredWorkspaceFiles.map((file) => {
                  const isImage = file.kind === "image";
                  const isPdf = file.kind === "pdf";
                  return (
                    <article
                      key={file.id}
                      onClick={() => void handleOpenWorkspaceFile(file, false)}
                      className="group rounded-xl bg-surface-container-low/90 hover:bg-surface-container border border-outline-subtle overflow-hidden flex flex-col cursor-pointer transition-colors"
                    >
                      {isImage && file.thumbnailDataUrl ? (
                        <div className="h-32 w-full bg-surface-container-high overflow-hidden">
                          <img
                            src={file.thumbnailDataUrl}
                            alt={file.name}
                            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200 motion-reduce:transition-none"
                          />
                        </div>
                      ) : (
                        <div
                          className={`h-24 w-full flex items-center justify-center ${
                            isPdf
                              ? "bg-red-500/10 text-red-600 dark:text-red-400"
                              : "bg-surface-container-high/60 text-on-surface-variant"
                          }`}
                        >
                          <span className="material-symbols-outlined text-[32px]" aria-hidden="true">
                            {fileKindIcon(file)}
                          </span>
                        </div>
                      )}

                      <div className="p-3 flex flex-col gap-2 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p
                              className="font-label text-[12.5px] text-on-surface truncate"
                              title={file.name}
                            >
                              {file.name}
                            </p>
                            <p className="font-body text-[11px] text-on-surface-variant tabular-nums">
                              {formatFileSize(file.size)} · {new Date(file.addedAt).toLocaleDateString()}
                            </p>
                          </div>
                        </div>

                        <div
                          className="mt-auto flex items-center justify-between gap-1.5 pt-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {isPdf && onOpenWorkspacePdf ? (
                            <button
                              type="button"
                              onClick={() => void handleOpenWorkspaceFile(file, true)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-primary/15 hover:bg-primary/25 text-primary font-label text-[11px] transition-colors"
                            >
                              <AxiomAiIcon size={12} className="shrink-0" />
                              Ask AI
                            </button>
                          ) : (
                            <span />
                          )}
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              title="Download file"
                              aria-label={`Download ${file.name}`}
                              onClick={() => void triggerFileDownload(file)}
                              className="w-7 h-7 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                            >
                              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                                download
                              </span>
                            </button>
                            <button
                              type="button"
                              title="Remove from workspace"
                              aria-label={`Remove ${file.name}`}
                              onClick={() => void removeWorkspaceFile(file.id)}
                              className="w-7 h-7 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-red-600 dark:hover:text-red-400 hover:bg-surface-container-high transition-colors"
                            >
                              <TrashBinIcon size={14} />
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Saved Clips Horizontal Strip */}
          <section aria-labelledby="saved-clips-heading" className="flex flex-col gap-3 pb-4">
            <div className="flex items-center gap-2 px-1">
              <span className="material-symbols-outlined text-[15px] text-on-surface-variant" aria-hidden="true">
                format_quote
              </span>
              <h2
                id="saved-clips-heading"
                className="font-label text-label-md text-neutral-90"
              >
                Saved Clips
              </h2>
              <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-surface-container-low border border-outline-subtle/70 font-label text-[11px] text-on-surface-variant tabular-nums">
                {workspaceClips.length}
              </span>
            </div>

            {workspaceClips.length === 0 ? (
              <div className="rounded-xl bg-surface-container-low/60 border border-outline-subtle/70 px-4 py-3 flex items-center gap-2.5 text-on-surface-variant">
                <span className="material-symbols-outlined text-[16px] shrink-0" aria-hidden="true">
                  bookmark_add
                </span>
                <p className="font-body text-body-sm">
                  No saved clips yet — highlight excerpts from pages to keep them handy in this workspace.
                </p>
              </div>
            ) : (
              <div className="flex items-stretch gap-3 overflow-x-auto pb-1">
                {workspaceClips.map((clip) => {
                  const domain = hostnameOf(clip.sourceUrl);
                  return (
                    <article
                      key={clip.id}
                      className="group w-[264px] shrink-0 rounded-xl bg-surface-container-low/90 hover:bg-surface-container border border-outline-subtle p-3.5 flex flex-col justify-between gap-3 transition-colors"
                    >
                      <blockquote className="font-body text-[12.5px] leading-5 text-on-surface/90 line-clamp-3">
                        &ldquo;{clip.quote}&rdquo;
                      </blockquote>

                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => openExternalLink(clip.sourceUrl)}
                          title={clip.sourceTitle || clip.sourceUrl}
                          className="inline-flex items-center gap-1.5 max-w-full px-2 py-0.5 rounded-md bg-surface-container-high border border-outline-subtle/70 font-label text-[11px] text-on-surface-variant hover:text-on-surface transition-colors min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                        >
                          <SiteFavicon
                            url={clip.sourceUrl}
                            className="w-3.5 h-3.5 rounded-sm object-contain shrink-0"
                            iconClassName="text-[12px] text-on-surface-variant"
                          />
                          <span className="truncate">{domain}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteClip(clip.id)}
                          aria-label={`Delete clip from ${clip.sourceTitle || domain}`}
                          title="Delete clip"
                          className="w-6 h-6 rounded-md inline-flex items-center justify-center text-on-surface-variant hover:text-red-500 hover:bg-surface-container-high opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                        >
                          <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                            close
                          </span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Accessible In-Page Research Report Reader Modal */}
      {currentActiveReport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/50 backdrop-blur-[2px]"
          onClick={() => setActiveReport(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-reader-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[85vh] rounded-2xl bg-surface-container border border-outline-subtle shadow-[0_24px_64px_-20px_rgba(15,23,42,0.5)] flex flex-col overflow-hidden"
          >
            <header className="px-6 py-4 border-b border-outline-subtle flex items-start justify-between gap-4 shrink-0 bg-surface-container-low/70">
              <div className="flex flex-col gap-1.5 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/12 border border-primary/25 font-label text-[10.5px] font-medium text-primary">
                    <AxiomAiIcon size={12} className="shrink-0" />
                    Deep Research
                  </span>
                  <span className="font-label text-[11px] text-on-surface-variant tabular-nums">
                    {currentActiveReport.sources.length} {currentActiveReport.sources.length === 1 ? "source" : "sources"} · Updated {formatRelativeTime(currentActiveReport.updatedAt)}
                  </span>
                </div>
                <h2
                  id="report-reader-title"
                  className="font-title text-[18px] leading-6 font-semibold tracking-[-0.015em] text-on-surface"
                >
                  {currentActiveReport.title}
                </h2>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleExportReport(currentActiveReport)}
                  className="tactile-press inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high border border-outline-subtle font-label text-[12px] text-on-surface transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                >
                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                    download
                  </span>
                  <span>Export MD</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveReport(null)}
                  aria-label="Close report reader"
                  className="tactile-press w-8 h-8 rounded-lg inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high border border-transparent hover:border-outline-subtle transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    close
                  </span>
                </button>
              </div>
            </header>

            <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-5">
              {currentActiveReport.summary && (
                <div className="rounded-xl bg-surface-container-low border border-outline-subtle px-4 py-3.5">
                  <div className="font-label text-[11px] uppercase tracking-wider text-primary mb-1">
                    Executive Summary
                  </div>
                  <p className="font-body text-[13.5px] leading-6 text-on-surface/90">
                    {currentActiveReport.summary}
                  </p>
                </div>
              )}

              {currentActiveReport.markdown && (
                <ReportMarkdownBody markdown={currentActiveReport.markdown} />
              )}

              {currentActiveReport.sources.length > 0 && (
                <section aria-labelledby="report-sources-heading" className="pt-4 border-t border-outline-subtle flex flex-col gap-2.5">
                  <h3
                    id="report-sources-heading"
                    className="font-label text-[11.5px] uppercase tracking-wider text-on-surface-variant"
                  >
                    Sources ({currentActiveReport.sources.length})
                  </h3>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {currentActiveReport.sources.map((source) => {
                      const domain = source.domain || hostnameOf(source.url);
                      return (
                        <li key={source.id}>
                          <button
                            type="button"
                            onClick={() => openExternalLink(source.url)}
                            className="w-full text-left rounded-lg bg-surface-container-low hover:bg-surface-container-high border border-outline-subtle px-3 py-2 flex items-center gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                          >
                            <SiteFavicon
                              url={source.url}
                              className="w-4 h-4 rounded-sm object-contain shrink-0"
                              iconClassName="text-[14px] text-on-surface-variant"
                            />
                            <div className="flex flex-col min-w-0 flex-1">
                              <span className="font-label text-[12px] text-on-surface truncate">
                                {source.title || domain}
                              </span>
                              <span className="font-body text-[11px] text-on-surface-variant truncate">
                                {domain}
                              </span>
                            </div>
                            <span
                              className="material-symbols-outlined text-[14px] text-on-surface-variant shrink-0"
                              aria-hidden="true"
                            >
                              open_in_new
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}
            </div>
          </div>
        </div>
      )}
      {lightboxState && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxState.meta.name}
          onClick={() => setLightboxState(null)}
          className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-center justify-center p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-[90vw] max-h-[88vh] rounded-2xl bg-surface-container border border-outline-subtle shadow-2xl overflow-hidden flex flex-col"
          >
            <div className="px-4 py-2.5 border-b border-outline-subtle flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="font-label text-label-md text-on-surface truncate">
                  {lightboxState.meta.name}
                </p>
                <p className="font-body text-[11px] text-on-surface-variant tabular-nums">
                  {formatFileSize(lightboxState.meta.size)}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => void triggerFileDownload(lightboxState.meta)}
                  title="Download image"
                  aria-label="Download image"
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">download</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void removeWorkspaceFile(lightboxState.meta.id);
                    setLightboxState(null);
                  }}
                  title="Remove from workspace"
                  aria-label="Remove from workspace"
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-on-surface-variant hover:text-red-600 dark:hover:text-red-400 hover:bg-surface-container-high transition-colors"
                >
                  <TrashBinIcon size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxState(null)}
                  title="Close preview"
                  aria-label="Close preview"
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
                </button>
              </div>
            </div>
            <div className="p-4 flex items-center justify-center overflow-auto bg-black/20">
              <img
                src={lightboxState.objectUrl}
                alt={lightboxState.meta.name}
                className="max-w-full max-h-[72vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
      </main>
    </div>
  );
}
