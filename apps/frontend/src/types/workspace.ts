export type { Workspace, TabFolder } from "./browser";

export interface ResearchReportSource {
  id: string;
  title: string;
  url: string;
  domain?: string;
}

export interface ResearchReport {
  id: string;
  workspaceId: string;
  title: string;
  summary: string;
  markdown: string;
  sources: ResearchReportSource[];
  updatedAt: number;
}

export interface SavedClip {
  id: string;
  workspaceId: string;
  quote: string;
  sourceTitle: string;
  sourceUrl: string;
  createdAt: number;
}
