import { useCallback, useEffect, useState } from "react";
import type { ResearchReport, SavedClip } from "../types/workspace";
import { isSummaryRedundantWithBody } from "../components/workspaces/workspaceReportUtils";

const STORAGE_KEY = "axiom-workspace-research-v1";

interface WorkspaceResearchState {
  reports: ResearchReport[];
  clips: SavedClip[];
}

const EMPTY_STATE: WorkspaceResearchState = {
  reports: [],
  clips: [],
};

function createId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function loadState(): WorkspaceResearchState {
  if (typeof window === "undefined") return EMPTY_STATE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_STATE;
    const parsed = JSON.parse(raw) as Partial<WorkspaceResearchState> | null;
    if (!parsed || typeof parsed !== "object") return EMPTY_STATE;
    return {
      reports: Array.isArray(parsed.reports) ? parsed.reports : [],
      clips: Array.isArray(parsed.clips) ? parsed.clips : [],
    };
  } catch {
    return EMPTY_STATE;
  }
}

function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "research-report";
}

export function exportResearchReportMarkdown(report: ResearchReport): void {
  if (typeof document === "undefined" || typeof URL === "undefined") return;

  const lines: string[] = [
    `# ${report.title}`,
    "",
    `> Updated: ${new Date(report.updatedAt).toLocaleString()}`,
    "",
  ];

  if (
    report.summary.trim() &&
    !isSummaryRedundantWithBody(report.summary, report.markdown || "")
  ) {
    lines.push("## Executive Summary", "", report.summary.trim(), "");
  }

  if (report.markdown.trim()) {
    lines.push(report.markdown.trim(), "");
  }

  if (report.sources.length > 0) {
    lines.push("## Sources", "");
    report.sources.forEach((source, index) => {
      lines.push(`${index + 1}. [${source.title || source.url}](${source.url})`);
    });
    lines.push("");
  }

  const blob = new Blob([lines.join("\n")], {
    type: "text/markdown;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${slugify(report.title)}.md`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export type AddReportInput = Omit<ResearchReport, "id" | "updatedAt"> & {
  id?: string;
  updatedAt?: number;
};

export type AddClipInput = Omit<SavedClip, "id" | "createdAt"> & {
  id?: string;
  createdAt?: number;
};

export function useWorkspaceResearch() {
  const [state, setState] = useState<WorkspaceResearchState>(() => loadState());

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota / storage availability errors
    }
  }, [state]);

  const getWorkspaceReports = useCallback(
    (workspaceId: string): ResearchReport[] =>
      state.reports
        .filter((report) => report.workspaceId === workspaceId)
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [state.reports],
  );

  const getWorkspaceClips = useCallback(
    (workspaceId: string): SavedClip[] =>
      state.clips
        .filter((clip) => clip.workspaceId === workspaceId)
        .sort((a, b) => b.createdAt - a.createdAt),
    [state.clips],
  );

  const addReport = useCallback((input: AddReportInput): ResearchReport => {
    const nextReport: ResearchReport = {
      ...input,
      id: input.id ?? createId("report"),
      updatedAt: input.updatedAt ?? Date.now(),
    };
    setState((prev) => ({
      ...prev,
      reports: [nextReport, ...prev.reports.filter((item) => item.id !== nextReport.id)],
    }));
    return nextReport;
  }, []);

  const deleteReport = useCallback((reportId: string): void => {
    setState((prev) => ({
      ...prev,
      reports: prev.reports.filter((report) => report.id !== reportId),
    }));
  }, []);

  const renameReport = useCallback((reportId: string, newTitle: string): void => {
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    setState((prev) => ({
      ...prev,
      reports: prev.reports.map((report) =>
        report.id === reportId
          ? { ...report, title: trimmed, updatedAt: Date.now() }
          : report,
      ),
    }));
  }, []);

  const exportReportMarkdown = useCallback((report: ResearchReport): void => {
    exportResearchReportMarkdown(report);
  }, []);

  const addClip = useCallback((input: AddClipInput): SavedClip => {
    const nextClip: SavedClip = {
      ...input,
      id: input.id ?? createId("clip"),
      createdAt: input.createdAt ?? Date.now(),
    };
    setState((prev) => ({
      ...prev,
      clips: [nextClip, ...prev.clips.filter((item) => item.id !== nextClip.id)],
    }));
    return nextClip;
  }, []);

  const deleteClip = useCallback((clipId: string): void => {
    setState((prev) => ({
      ...prev,
      clips: prev.clips.filter((clip) => clip.id !== clipId),
    }));
  }, []);

  const deleteWorkspaceResearch = useCallback((workspaceId: string): void => {
    setState((prev) => {
      const next: WorkspaceResearchState = {
        reports: prev.reports.filter((report) => report.workspaceId !== workspaceId),
        clips: prev.clips.filter((clip) => clip.workspaceId !== workspaceId),
      };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota / storage availability errors
      }
      return next;
    });
  }, []);

  return {
    reports: state.reports,
    clips: state.clips,
    getWorkspaceReports,
    getWorkspaceClips,
    addReport,
    renameReport,
    deleteReport,
    exportReportMarkdown,
    addClip,
    deleteClip,
    deleteWorkspaceResearch,
  };
}
