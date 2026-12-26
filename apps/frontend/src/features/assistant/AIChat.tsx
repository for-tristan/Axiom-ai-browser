import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog";
import { AxiomAiIcon } from "../../components/common/AxiomAiIcon";
import { AxiomMascot } from "../../components/common/AxiomMascot";
import { renderMarkdown } from "./markdown";
import "./AIChat.css";

interface ChatCitation {
  number: number;
  title: string;
  url: string;
  page?: number;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  rawPrompt?: string;
  attachedTabsSnapshot?: WorkspaceTabRef[];
  time: string;
  citations?: ChatCitation[];
  complete?: boolean;
  isDeepResearch?: boolean;
  savedAsReport?: boolean;
  isError?: boolean;
  pinned?: boolean;
}

interface ChatThread {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

interface WorkspaceThreadState {
  activeThreadId: string;
  threads: ChatThread[];
}

type ThreadsStore = Record<string, WorkspaceThreadState>;

export interface PendingAiRequest {
  id: number;
  prompt: string;
  useWorkspaceContext?: boolean;
  isDeepResearch?: boolean;
  usePageContext?: boolean;
}

export interface WorkspaceTabRef {
  id: string;
  title: string;
  url: string;
}

export interface ResearchReportPayload {
  title: string;
  summary: string;
  markdown: string;
  sources: { title: string; url: string }[];
}

interface AIChatProps {
  isOpen: boolean;
  onClose: () => void;
  onOpen: () => void;
  activeUrl?: string;
  activeTitle?: string;
  isSplitView?: boolean;
  isWorkspacesPage?: boolean;
  workspaceId?: string;
  workspaceName?: string;
  workspaceColor?: string;
  workspaceIcon?: string;
  workspaceWebTabCount?: number;
  getPageContent?: () => Promise<string>;
  getWorkspaceContent?: () => Promise<string>;
  pendingPrompt?: { id: number; text: string } | null;
  onPendingPromptConsumed?: () => void;
  pendingAiRequest?: PendingAiRequest | null;
  workspaceTabs?: WorkspaceTabRef[];
  onExtractTabContent?: (tabId: string) => Promise<string>;
  onSaveResearchReport?: (report: ResearchReportPayload) => void;
  onSaveWorkspaceNote?: (quote: string, sourceTitle: string, sourceUrl: string) => void;
  onOpenUrl?: (url: string, background?: boolean) => void;
  initialPdfPath?: string | null;
  onInitialPdfConsumed?: () => void;
}

type NoteItem = {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  sourceUrl?: string;
  sourceTitle?: string;
  saved: boolean;
  generating?: boolean;
  error?: string;
};

type ContextScope = "chat" | "page" | "workspace" | "web";

interface SlashCommandItem {
  id: string;
  command: string;
  label: string;
  description: string;
  icon: string;
  action: "prompt" | "research" | "notes";
  promptTemplate?: string;
}

const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: "tldr",
    command: "/tldr",
    label: "TL;DR Summary",
    description: "Concise TL;DR summary",
    icon: "short_text",
    action: "prompt",
    promptTemplate: "Give me a concise TL;DR summary with key bullet points.",
  },
  {
    id: "compare",
    command: "/compare",
    label: "Compare Sources",
    description: "Compare open tabs / sources",
    icon: "compare_arrows",
    action: "prompt",
    promptTemplate: "Compare and contrast the open tabs and sources, highlighting key similarities and differences.",
  },
  {
    id: "eli5",
    command: "/eli5",
    label: "Explain Simply",
    description: "Explain simply",
    icon: "lightbulb",
    action: "prompt",
    promptTemplate: "Explain this simply as if I am new to the topic.",
  },
  {
    id: "translate",
    command: "/translate",
    label: "Translate",
    description: "Translate to Arabic / English",
    icon: "translate",
    action: "prompt",
    promptTemplate: "Translate the following content cleanly between Arabic and English: ",
  },
  {
    id: "research",
    command: "/research",
    label: "Deep Research",
    description: "Run Deep Research",
    icon: "travel_explore",
    action: "research",
    promptTemplate: "Write a structured research report with clear markdown sections (## Introduction, ## Key Findings, ## Analysis, ## Conclusion) and numbered citations on: ",
  },
  {
    id: "notes",
    command: "/notes",
    label: "Page Note",
    description: "Generate page note",
    icon: "edit_note",
    action: "notes",
  },
];

const DEFAULT_API_URL = "http://localhost:8000";
const BACKEND_URL_STORAGE_KEY = "axiom-ai-backend-url";
const OFFLINE_ERROR_MESSAGE =
  "AI Assistant couldn't reach the backend server. Check that your AI service is running and try again.";

function readBackendUrl(): string {
  try {
    const raw = window.localStorage.getItem(BACKEND_URL_STORAGE_KEY)?.trim();
    if (raw && /^https?:\/\//i.test(raw)) {
      return raw.replace(/\/+$/, "");
    }
  } catch {
    // Ignore storage access errors and fall back to default URL
  }
  return DEFAULT_API_URL;
}
const MAX_TEXTAREA_HEIGHT = 140;
const THREADS_STORAGE_KEY = "axiom-ai-threads-v1";
const MAX_THREADS_PER_WORKSPACE = 15;
const MAX_MESSAGES_PER_THREAD = 50;

function createEmptyThread(): ChatThread {
  const now = Date.now();
  return {
    id: `thr-${now}-${Math.random().toString(36).slice(2, 7)}`,
    title: "New chat",
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

function autoTitleFromPrompt(text: string): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return "New chat";
  return normalized.length > 36 ? `${normalized.slice(0, 35).trimEnd()}…` : normalized;
}

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function sanitizeThreads(threads: ChatThread[], activeThreadId: string): WorkspaceThreadState {
  const capped = [...threads]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_THREADS_PER_WORKSPACE)
    .map((t) => ({
      ...t,
      messages: t.messages.slice(-MAX_MESSAGES_PER_THREAD),
    }));

  if (capped.length === 0) {
    const fresh = createEmptyThread();
    return { activeThreadId: fresh.id, threads: [fresh] };
  }

  const nextActiveId = capped.some((t) => t.id === activeThreadId) ? activeThreadId : capped[0].id;
  return { activeThreadId: nextActiveId, threads: capped };
}

function loadThreadsStore(): ThreadsStore {
  try {
    const raw = window.localStorage.getItem(THREADS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};

    const result: ThreadsStore = {};
    for (const [wsId, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      const entry = value as { activeThreadId?: unknown; threads?: unknown };
      if (!Array.isArray(entry.threads)) continue;

      const validThreads: ChatThread[] = [];
      for (const item of entry.threads) {
        if (!item || typeof item !== "object") continue;
        const t = item as Partial<ChatThread>;
        if (typeof t.id !== "string" || !Array.isArray(t.messages)) continue;
        const cleanedMessages = t.messages
          .filter(
            (m): m is ChatMessage =>
              Boolean(m) &&
              typeof m === "object" &&
              typeof (m as ChatMessage).id === "string" &&
              ((m as ChatMessage).role === "user" || (m as ChatMessage).role === "assistant") &&
              typeof (m as ChatMessage).text === "string",
          )
          .slice(-MAX_MESSAGES_PER_THREAD)
          .map((m) => (m.complete === false ? { ...m, complete: true } : m));

        validThreads.push({
          id: t.id,
          title: typeof t.title === "string" && t.title.trim() ? t.title : "New chat",
          createdAt: typeof t.createdAt === "number" ? t.createdAt : Date.now(),
          updatedAt: typeof t.updatedAt === "number" ? t.updatedAt : Date.now(),
          messages: cleanedMessages,
        });
      }

      if (validThreads.length > 0) {
        const activeId = typeof entry.activeThreadId === "string" ? entry.activeThreadId : validThreads[0].id;
        result[wsId] = sanitizeThreads(validThreads, activeId);
      }
    }
    return result;
  } catch {
    return {};
  }
}

function saveThreadsStore(store: ThreadsStore): void {
  try {
    const trimmed: ThreadsStore = {};
    for (const [wsId, state] of Object.entries(store)) {
      if (!state.threads.length) continue;
      trimmed[wsId] = sanitizeThreads(state.threads, state.activeThreadId);
    }
    window.localStorage.setItem(THREADS_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore quota or serialization errors gracefully
  }
}

function extractSummary(markdown: string): string {
  const cleaned = markdown
    .split(/\n{2,}/)
    .map((block) =>
      block
        .replace(/^#{1,6}\s+.*$/gm, "")
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
        .replace(/\*\*([^*]+)\*\*/g, "$1")
        .replace(/__([^_]+)__/g, "$1")
        .replace(/\*([^*]+)\*/g, "$1")
        .replace(/`([^`]+)`/g, "$1")
        .replace(/^[>*\-\s]+/, "")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .find((block) => block.length > 0);
  if (!cleaned) return "AI Research Report";
  return cleaned.length > 220 ? `${cleaned.slice(0, 217)}…` : cleaned;
}

const GENERIC_REPORT_PROMPT_RE =
  /^(?:summarize|summary|key takeaways|give me|explain this|what is this page|list the main|tl;?dr|deep research|analyze this)\b/i;

const GENERIC_SECTION_HEADING_RE =
  /^(?:summary|overview|abstract|introduction|key takeaways|conclusion|follow-up(?:\s+\d+)?|further analysis|additional findings|section\s+\d+|part\s+\d+|details|notes|references|sources)$/i;

const INTERNAL_PAGE_TITLE_RE =
  /^(?:workspaces|new tab|axiom|settings|bookmarks|history|downloads)$/i;

function isGenericReportPrompt(text: string): boolean {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  if (lower === "new chat") return true;
  if (GENERIC_REPORT_PROMPT_RE.test(trimmed)) return true;
  return false;
}

function cleanSourceTitleForHeadline(raw: string): string {
  return raw
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(
      /\s*(?:[-–—|]\s*(?:Google\s+Search|بحث\s+Google|Google\s+بحث|بحث\s+جوجل|Google|Bing|DuckDuckGo|Wikipedia|ويكيبيديا|YouTube|Reddit))\s*$/i,
      "",
    )
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .trim();
}

function truncateHeadline(text: string, maxLen = 78): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(" ");
  if (lastSpace > Math.floor(maxLen * 0.5)) {
    return sliced.slice(0, lastSpace).replace(/[,:;.\-–—\s]+$/, "");
  }
  return sliced.replace(/[,:;.\-–—\s]+$/, "");
}

function deriveReportTitle(opts: {
  markdown: string;
  userPrompt?: string;
  threadTitle?: string;
  sources?: Array<{ title?: string; url: string }>;
  pageTitle?: string;
}): string {
  // 1. First meaningful # / ## heading in the markdown
  for (const rawLine of opts.markdown.split(/\r?\n/)) {
    const match = rawLine.trim().match(/^#{1,2}\s+(.+)$/);
    if (!match) continue;
    const heading = match[1]
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/^\d+(?:\.\d+)*[.)]?\s+/, "")
      .replace(/\s+/g, " ")
      .trim();
    if (
      heading &&
      !GENERIC_SECTION_HEADING_RE.test(heading) &&
      !isGenericReportPrompt(heading)
    ) {
      return truncateHeadline(heading);
    }
  }

  // 2. Non-generic user prompt
  if (opts.userPrompt && !isGenericReportPrompt(opts.userPrompt)) {
    return truncateHeadline(opts.userPrompt);
  }

  // 3. Non-generic, non-truncated thread title
  if (
    opts.threadTitle &&
    !isGenericReportPrompt(opts.threadTitle) &&
    !/(?:\.{3}|…)\s*$/.test(opts.threadTitle.trim())
  ) {
    return truncateHeadline(opts.threadTitle);
  }

  // 4. Clean source title or active page title
  const candidateTitles = [
    ...(opts.sources ?? []).map((s) => s.title || ""),
    opts.pageTitle || "",
  ];
  for (const raw of candidateTitles) {
    if (!raw || /^https?:\/\//i.test(raw.trim())) continue;
    const cleaned = cleanSourceTitleForHeadline(raw);
    if (
      cleaned &&
      !isGenericReportPrompt(cleaned) &&
      !INTERNAL_PAGE_TITLE_RE.test(cleaned)
    ) {
      return truncateHeadline(cleaned);
    }
  }

  // 5. Topic extracted from the first sentence of markdown
  const firstPara = opts.markdown
    .split(/\n{2,}/)
    .map((b) => b.replace(/^#{1,6}\s+.*$/gm, "").trim())
    .find((b) => b.length > 0);
  if (firstPara) {
    const cleanedPara = firstPara
      .replace(/\[\d+\]/g, "")
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(
        /^(?:this page is a google search results page for|this page summarizes(?: information about)?|this article (?:is about|discusses|explains|covers)?)\s+/i,
        "",
      )
      .replace(/^["'“”‘’]+/, "")
      .replace(/\s+/g, " ")
      .trim();
    const firstClause = cleanedPara
      .split(/(?<=[.!?])\s+|[,;]\s+(?=(?:a|an|the|which|is|was|are)\b)/i)[0]
      ?.replace(/["'“”‘’.!?]+$/, "")
      .trim();
    if (firstClause && firstClause.length > 2) {
      return truncateHeadline(firstClause, 68);
    }
  }

  // 6. Final fallback
  return "Research Report";
}

const REPORT_ERROR_TEXT_RE =
  /^(?:AI Assistant couldn['’]?t reach the backend server\.|Unable to reach the AI backend\.|Request failed:\s)/i;

function isErrorOrEmptyReportMessage(msg: ChatMessage): boolean {
  if (!msg.text || !msg.text.trim()) return true;
  if (msg.isError) return true;
  if (msg.text.trim() === OFFLINE_ERROR_MESSAGE) return true;
  return REPORT_ERROR_TEXT_RE.test(msg.text.trim());
}

export function AIChat({
  isOpen,
  onClose,
  activeUrl,
  activeTitle,
  isSplitView = false,
  isWorkspacesPage = false,
  workspaceId = "default",
  workspaceName,
  workspaceColor,
  workspaceIcon,
  workspaceWebTabCount = 0,
  getPageContent,
  getWorkspaceContent,
  pendingPrompt,
  onPendingPromptConsumed,
  pendingAiRequest,
  workspaceTabs = [],
  onExtractTabContent,
  onSaveResearchReport,
  onSaveWorkspaceNote,
  onOpenUrl,
  initialPdfPath,
  onInitialPdfConsumed,
}: AIChatProps) {
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const pdfScrollRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);

  const pdfInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const threadMenuRef = useRef<HTMLDivElement>(null);

  // Active request / typewriter refs for clean cancellation (no leaked timers)
  const typeIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const requestTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortedByUserRef = useRef(false);

  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [apiUrl, setApiUrl] = useState<string>(() => readBackendUrl());

  useEffect(() => {
    const syncBackendUrl = () => {
      setApiUrl(readBackendUrl());
    };
    window.addEventListener("axiom-ai-backend-url-changed", syncBackendUrl);
    return () => {
      window.removeEventListener("axiom-ai-backend-url-changed", syncBackendUrl);
    };
  }, []);

  const [threadsStore, setThreadsStore] = useState<ThreadsStore>(() => loadThreadsStore());
  const [isThreadMenuOpen, setIsThreadMenuOpen] = useState(false);

  const workspaceThreadState = useMemo<WorkspaceThreadState>(() => {
    const existing = threadsStore[workspaceId];
    if (existing && existing.threads.length > 0) {
      const hasActive = existing.threads.some((t) => t.id === existing.activeThreadId);
      return hasActive
        ? existing
        : { activeThreadId: existing.threads[0].id, threads: existing.threads };
    }
    return { activeThreadId: "", threads: [] };
  }, [threadsStore, workspaceId]);

  const activeThread = useMemo<ChatThread | null>(
    () =>
      workspaceThreadState.threads.find((t) => t.id === workspaceThreadState.activeThreadId) ??
      null,
    [workspaceThreadState],
  );

  const messages = useMemo<ChatMessage[]>(() => activeThread?.messages ?? [], [activeThread]);

  const sortedWorkspaceThreads = useMemo(
    () => [...workspaceThreadState.threads].sort((a, b) => b.updatedAt - a.updatedAt),
    [workspaceThreadState.threads],
  );

  const [pdfMessages, setPdfMessages] = useState<ChatMessage[]>([]);

  const lastChatMessage = messages[messages.length - 1];
  const lastPdfMessage = pdfMessages[pdfMessages.length - 1];
  const isStreaming = Boolean(
    messages.some((m) => m.role === "assistant" && m.complete === false) ||
      (lastChatMessage && lastChatMessage.role === "assistant" && lastChatMessage.complete === false) ||
      pdfMessages.some((m) => m.role === "assistant" && m.complete === false) ||
      (lastPdfMessage && lastPdfMessage.role === "assistant" && lastPdfMessage.complete === false),
  );

  const setMessagesForWorkspace = useCallback(
    (
      targetWsId: string,
      updater: (prev: ChatMessage[]) => ChatMessage[],
      opts?: { threadId?: string; autoTitleFrom?: string },
    ) => {
      setThreadsStore((prev) => {
        const now = Date.now();
        const existing = prev[targetWsId];
        const currentThreads = existing?.threads ?? [];

        if (currentThreads.length === 0) {
          const fresh = createEmptyThread();
          if (opts?.threadId) fresh.id = opts.threadId;
          const nextMessages = updater([]).slice(-MAX_MESSAGES_PER_THREAD);
          fresh.messages = nextMessages;
          fresh.updatedAt = now;
          if (opts?.autoTitleFrom) {
            fresh.title = autoTitleFromPrompt(opts.autoTitleFrom);
          }
          return {
            ...prev,
            [targetWsId]: { activeThreadId: fresh.id, threads: [fresh] },
          };
        }

        const targetThreadId =
          opts?.threadId && currentThreads.some((t) => t.id === opts.threadId)
            ? opts.threadId
            : existing?.activeThreadId && currentThreads.some((t) => t.id === existing.activeThreadId)
              ? existing.activeThreadId
              : currentThreads[0].id;

        const nextThreads = currentThreads.map((t) => {
          if (t.id !== targetThreadId) return t;
          const nextMessages = updater(t.messages).slice(-MAX_MESSAGES_PER_THREAD);
          const shouldAutoTitle =
            Boolean(opts?.autoTitleFrom) && (t.messages.length === 0 || t.title === "New chat");
          return {
            ...t,
            title: shouldAutoTitle && opts?.autoTitleFrom ? autoTitleFromPrompt(opts.autoTitleFrom) : t.title,
            updatedAt: now,
            messages: nextMessages,
          };
        });

        return {
          ...prev,
          [targetWsId]: sanitizeThreads(nextThreads, existing?.activeThreadId || targetThreadId),
        };
      });
    },
    [],
  );

  // Persist AI threads to localStorage (debounced while streaming)
  useEffect(() => {
    const delay = isStreaming ? 500 : 120;
    const timer = setTimeout(() => {
      saveThreadsStore(threadsStore);
    }, delay);
    return () => clearTimeout(timer);
  }, [threadsStore, isStreaming]);

  const [sidebarWidth, setSidebarWidth] = useState(360);
  const [chatMode, setChatMode] = useState<"web" | "ai">("ai");
  const [contextScope, setContextScope] = useState<ContextScope>("page");
  const [isContextMenuOpen, setIsContextMenuOpen] = useState(false);
  const autoSwitchedWorkspaceRef = useRef(false);
  const prevOnWorkspacesRef = useRef(false);

  // Auto-switch AI context to Workspace Tabs when navigating to axiom://workspaces
  useEffect(() => {
    const onWorkspaces = isWorkspacesPage || activeUrl === "axiom://workspaces";
    const wasOnWorkspaces = prevOnWorkspacesRef.current;
    prevOnWorkspacesRef.current = onWorkspaces;

    if (onWorkspaces === wasOnWorkspaces) return;

    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      if (onWorkspaces) {
        setChatMode("ai");
        setContextScope("workspace");
        autoSwitchedWorkspaceRef.current = true;
      } else if (autoSwitchedWorkspaceRef.current) {
        setChatMode("ai");
        setContextScope(
          activeUrl && !activeUrl.startsWith("axiom://") ? "page" : "chat",
        );
        autoSwitchedWorkspaceRef.current = false;
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isWorkspacesPage, activeUrl]);
  const [isDragging, setIsDragging] = useState(false);
  const isResizing = useRef(false);
  const resizeHandleRef = useRef<HTMLDivElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const rafIdRef = useRef<number | null>(null);
  const pendingWidthRef = useRef<number>(0);

  const [activePanel, setActivePanel] = useState<"chat" | "notes" | "pdf">("chat");
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [noteToDeleteId, setNoteToDeleteId] = useState<string | null>(null);
  const [confirmClearChatOpen, setConfirmClearChatOpen] = useState(false);
  const [threadToDelete, setThreadToDelete] = useState<{ id: string; title: string } | null>(null);
  const [threadSearchQuery, setThreadSearchQuery] = useState("");
  const [showPinnedOnly, setShowPinnedOnly] = useState(false);
  const [exportedThreadId, setExportedThreadId] = useState<string | null>(null);

  const pinnedMessageCount = useMemo(
    () => messages.filter((m) => m.pinned).length,
    [messages],
  );

  const filteredWorkspaceThreads = useMemo(() => {
    const q = threadSearchQuery.trim().toLowerCase();
    if (!q) return sortedWorkspaceThreads;
    return sortedWorkspaceThreads.filter(
      (t) =>
        (t.title || "").toLowerCase().includes(q) ||
        t.messages.some((m) => m.text.toLowerCase().includes(q)),
    );
  }, [sortedWorkspaceThreads, threadSearchQuery]);

  const handleTogglePinMessage = (messageId: string) => {
    setMessagesForWorkspace(workspaceId, (prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, pinned: !m.pinned } : m)),
    );
  };

  const handleExportThreadAsReport = () => {
    const validAssistant = messages.filter((m) => m.role === "assistant" && !isErrorOrEmptyReportMessage(m));
    if (validAssistant.length === 0) return;

    let markdown: string;
    if (validAssistant.length === 1 && /^##\s+/m.test(validAssistant[0].text)) {
      markdown = validAssistant[0].text.trim();
    } else {
      const blocks: string[] = [];
      const usedHeadings = new Set<string>();
      let sectionIndex = 0;
      let pendingHeading = "";
      for (const m of messages) {
        if (m.role === "user") {
          const clean = m.text.replace(/\s+/g, " ").trim();
          pendingHeading = truncateHeadline(clean, 72);
        } else if (!isErrorOrEmptyReportMessage(m)) {
          const body = m.text.trim();
          if (/^##\s+/m.test(body)) {
            blocks.push(body);
          } else if (validAssistant.length > 1) {
            const normalized = pendingHeading.toLowerCase();
            let heading = pendingHeading;
            if (!heading || isGenericReportPrompt(heading) || usedHeadings.has(normalized)) {
              const rawSourceTitle = m.citations?.[0]?.title || "";
              const cleanSource = /^https?:\/\//i.test(rawSourceTitle.trim())
                ? ""
                : cleanSourceTitleForHeadline(rawSourceTitle);
              if (
                cleanSource &&
                !INTERNAL_PAGE_TITLE_RE.test(cleanSource) &&
                !usedHeadings.has(cleanSource.toLowerCase())
              ) {
                heading = truncateHeadline(cleanSource, 72);
              } else {
                heading =
                  sectionIndex === 0
                    ? "Overview"
                    : sectionIndex === 1
                      ? "Further Analysis"
                      : `Section ${sectionIndex + 1}`;
              }
            }
            usedHeadings.add(heading.toLowerCase());
            blocks.push(`## ${heading}\n\n${body}`);
          } else {
            blocks.push(body);
          }
          sectionIndex += 1;
          pendingHeading = "";
        }
      }
      markdown = blocks.join("\n\n");
    }

    const rawAssistantMarkdown = validAssistant.map((m) => m.text.trim()).join("\n\n");
    const summary = extractSummary(validAssistant[0].text);
    const uniqueSources = new Map<string, { title: string; url: string }>();
    for (const m of validAssistant) {
      for (const c of m.citations ?? []) {
        if (c.url && !uniqueSources.has(c.url)) {
          uniqueSources.set(c.url, { title: c.title || c.url, url: c.url });
        }
      }
    }
    const sources = Array.from(uniqueSources.values());
    const title = deriveReportTitle({
      markdown: rawAssistantMarkdown,
      threadTitle: activeThread?.title,
      sources,
      pageTitle: activeTitle,
    });
    if (onSaveResearchReport) {
      onSaveResearchReport({
        title,
        summary,
        markdown,
        sources,
      });
    } else {
      const blob = new Blob([`# ${title}\n\n${markdown}\n`], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "research-paper"}.md`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    const id = activeThread?.id ?? "current";
    setExportedThreadId(id);
    window.setTimeout(() => setExportedThreadId((prev) => (prev === id ? null : prev)), 1800);
  };

  const [pdfFileName, setPdfFileName] = useState("");
  const [pdfDocId, setPdfDocId] = useState("");
  const [pdfStatus, setPdfStatus] = useState("");
  const [pdfUploading, setPdfUploading] = useState(false);
  const [isPdfDragOver, setIsPdfDragOver] = useState(false);

  // @tab mention chips + floating popover state
  const [attachedTabs, setAttachedTabs] = useState<WorkspaceTabRef[]>([]);
  const [popoverMode, setPopoverMode] = useState<"none" | "mention" | "slash">("none");
  const [popoverQuery, setPopoverQuery] = useState("");
  const [popoverIndex, setPopoverIndex] = useState(0);
  const pendingDeepResearchRef = useRef(false);

  // Message hover action feedback states
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [savedNoteMessageIds, setSavedNoteMessageIds] = useState<Record<string, boolean>>({});
  const [savingNoteMessageId, setSavingNoteMessageId] = useState<string | null>(null);
  const lastConsumedAiRequestIdRef = useRef<number | null>(null);
  const lastInitialPdfPathRef = useRef<string | null>(null);
  const uploadPdfFileRef = useRef<((file: File) => Promise<void>) | null>(null);

  // Stop any in-flight request or typewriter interval cleanly
  const stopActiveGeneration = useCallback((markIncompleteDone = true) => {
    abortedByUserRef.current = true;
    if (requestTimeoutRef.current != null) {
      clearTimeout(requestTimeoutRef.current);
      requestTimeoutRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (typeIntervalRef.current != null) {
      clearInterval(typeIntervalRef.current);
      typeIntervalRef.current = null;
    }
    setIsTyping(false);

    if (markIncompleteDone) {
      setThreadsStore((prev) => {
        let changed = false;
        const next: ThreadsStore = {};
        for (const [wsKey, state] of Object.entries(prev)) {
          let wsChanged = false;
          const nextThreads = state.threads.map((t) => {
            if (t.messages.some((m) => m.complete === false)) {
              wsChanged = true;
              return {
                ...t,
                messages: t.messages.map((m) => (m.complete === false ? { ...m, complete: true } : m)),
              };
            }
            return t;
          });
          if (wsChanged) {
            changed = true;
            next[wsKey] = { ...state, threads: nextThreads };
          } else {
            next[wsKey] = state;
          }
        }
        return changed ? next : prev;
      });
      setPdfMessages((prev) =>
        prev.some((m) => m.complete === false)
          ? prev.map((m) => (m.complete === false ? { ...m, complete: true } : m))
          : prev,
      );
    }
  }, []);

  // Cleanup timers and requests on unmount
  useEffect(() => {
    return () => {
      stopActiveGeneration(false);
    };
  }, [stopActiveGeneration]);

  // Keyboard focus safety: mark <aside> inert while closed
  useEffect(() => {
    const el = sidebarRef.current;
    if (!el) return;
    if (!isOpen) {
      el.inert = true;
    } else {
      el.inert = false;
    }
  }, [isOpen]);

  // Close context selector menu on outside click
  useEffect(() => {
    if (!isContextMenuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as Node)) {
        setIsContextMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [isContextMenuOpen]);

  // Close thread switcher dropdown on outside click / Escape
  useEffect(() => {
    if (!isThreadMenuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (threadMenuRef.current && !threadMenuRef.current.contains(e.target as Node)) {
        setIsThreadMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsThreadMenuOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isThreadMenuOpen]);

  const handleLinkClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>, href?: string) => {
      if (onOpenUrl && href && /^https?:\/\//i.test(href)) {
        e.preventDefault();
        onOpenUrl(href, e.ctrlKey || e.metaKey);
      }
    },
    [onOpenUrl],
  );

  // Auto-grow textarea composer up to MAX_TEXTAREA_HEIGHT
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT);
    el.style.height = `${nextHeight}px`;
  }, [input, activePanel, isOpen]);

  // Handle initialPdfPath prop when provided — auto-read & index via Electron API
  useEffect(() => {
    if (!initialPdfPath) {
      lastInitialPdfPathRef.current = null;
      return;
    }
    if (initialPdfPath === lastInitialPdfPathRef.current) return;
    lastInitialPdfPathRef.current = initialPdfPath;
    const baseName = initialPdfPath.split(/[\\/]/).pop() || initialPdfPath;
    let cancelled = false;

    queueMicrotask(() => {
      if (cancelled) return;
      setActivePanel("pdf");
      setPdfFileName(baseName);
      setPdfDocId("");
      setPdfStatus("Reading PDF…");

      const reader = window.electronAPI?.readPdfBytes;
      if (!reader) {
        setPdfStatus("Could not load this PDF automatically. Select or drop the file to index it.");
        onInitialPdfConsumed?.();
        return;
      }

      void reader(initialPdfPath)
        .then((bytes) => {
          if (cancelled) return;
          const file = new File([bytes], baseName, { type: "application/pdf" });
          if (uploadPdfFileRef.current) {
            return uploadPdfFileRef.current(file);
          }
        })
        .catch(() => {
          if (cancelled) return;
          setPdfStatus("Could not read this PDF automatically. Select or drop the file to index it.");
        })
        .finally(() => {
          if (!cancelled) {
            onInitialPdfConsumed?.();
          }
        });
    });

    return () => {
      cancelled = true;
    };
  }, [initialPdfPath, onInitialPdfConsumed]);

  // Load saved notes when Notes panel opens
  useEffect(() => {
    if (activePanel !== "notes") return;
    let cancelled = false;
    (async () => {
      setNotesLoading(true);
      try {
        const res = await fetch(`${apiUrl}/notes`);
        if (!res.ok) return;
        type BackendNote = {
          id: string;
          title: string;
          body: string;
          created_at: number;
          source_url?: string;
          source_title?: string;
        };
        const data: NoteItem[] = ((await res.json()) as BackendNote[]).map((n) => ({
          id: n.id,
          title: n.title,
          body: n.body,
          createdAt: new Date(n.created_at * 1000).toLocaleString(),
          sourceUrl: n.source_url,
          sourceTitle: n.source_title,
          saved: true,
        }));
        if (!cancelled) {
          setNotes((prev) => {
            const unsaved = prev.filter((p) => !p.saved);
            return [...unsaved, ...data];
          });
        }
      } catch {
        // network error — silently leave the list as-is
      } finally {
        if (!cancelled) setNotesLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activePanel, apiUrl]);

  const handleGenerateNotes = useCallback(async () => {
    let pageContent: string | null = null;
    if (activeUrl && getPageContent) {
      try {
        const raw = await getPageContent();
        if (raw && raw.trim().length > 50) {
          pageContent = raw.length > 20000 ? raw.substring(0, 20000) : raw;
        }
      } catch {
        pageContent = null;
      }
    }

    if (!pageContent && !activeUrl) {
      const placeholderId = `gen-${Date.now()}`;
      setNotes((prev) => [
        {
          id: placeholderId,
          title: "No page open",
          body: "",
          createdAt: new Date().toLocaleTimeString(),
          saved: false,
          error: "Open a web page first, then ask the AI to take notes of it.",
        },
        ...prev,
      ]);
      setSelectedNoteId(placeholderId);
      return;
    }

    const tempId = `gen-${Date.now()}`;
    const pageTitle = activeTitle || activeUrl || "Current page";
    setNotes((prev) => [
      {
        id: tempId,
        title: `Notes: ${pageTitle}`,
        body: "",
        createdAt: new Date().toLocaleTimeString(),
        saved: false,
        generating: true,
        sourceUrl: activeUrl,
        sourceTitle: activeTitle,
      },
      ...prev,
    ]);
    setSelectedNoteId(tempId);

    try {
      const res = await fetch(`${apiUrl}/notes/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          page_url: activeUrl || null,
          page_title: activeTitle || null,
          page_content: pageContent,
          save: true,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `Server error ${res.status}`);
      }

      const data: { notes: string; title: string; saved_note_id?: string } = await res.json();
      const finalId = data.saved_note_id || tempId;
      setNotes((prev) =>
        prev.map((n) =>
          n.id === tempId
            ? {
                ...n,
                generating: false,
                body: data.notes,
                title: data.title ? `Notes: ${data.title}` : n.title,
                saved: !!data.saved_note_id,
                id: finalId,
              }
            : n,
        ),
      );
      setSelectedNoteId(finalId);
    } catch (err) {
      const msg =
        err instanceof TypeError && err.message.includes("fetch")
          ? OFFLINE_ERROR_MESSAGE
          : `Error: ${err instanceof Error ? err.message : String(err)}`;
      setNotes((prev) =>
        prev.map((n) => (n.id === tempId ? { ...n, generating: false, error: msg } : n)),
      );
    }
  }, [activeTitle, activeUrl, apiUrl, getPageContent]);

  const handleDownloadNoteMd = (id: string) => {
    const note = notes.find((n) => n.id === id);
    if (!note || note.generating || note.error) return;
    const md = `# ${note.title.replace(/^Notes:\s*/, "")}\n\n${
      note.sourceUrl ? `> Source: [${note.sourceTitle || note.sourceUrl}](${note.sourceUrl})\n>\n` : ""
    }> Saved: ${note.createdAt}\n\n${note.body}\n`;
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const safe =
      (note.title || "note").replace(/[^\w\-.]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "note";
    a.download = `${safe}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDeleteNote = async (id: string) => {
    const note = notes.find((n) => n.id === id);
    if (note?.saved) {
      try {
        await fetch(`${apiUrl}/notes/${id}`, { method: "DELETE" });
      } catch {
        // ignore — remove locally regardless
      }
    }
    setNotes((prev) => {
      const remaining = prev.filter((n) => n.id !== id);
      setSelectedNoteId((cur) => {
        if (cur !== id) return cur;
        return remaining.length ? remaining[0].id : null;
      });
      return remaining;
    });
  };

  const uploadPdfFile = async (file: File) => {
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      setPdfStatus("Please drop a valid .pdf file.");
      return;
    }

    setPdfDocId("");
    setPdfFileName(file.name);
    setPdfStatus("Uploading and indexing…");
    setPdfUploading(true);

    try {
      const form = new FormData();
      form.append("file", file, file.name);

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 120000);
      const response = await fetch(`${apiUrl}/pdf/upload`, {
        method: "POST",
        body: form,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.detail || `Upload failed (${response.status})`);
      }

      const data = await response.json();
      setPdfDocId(data.doc_id);
      setPdfStatus(`Indexed ${data.page_count} pages · ready to ask`);
    } catch (err) {
      let msg: string;
      if (err instanceof DOMException && err.name === "AbortError") {
        msg = "Upload timed out. Please try a smaller PDF.";
      } else if (err instanceof TypeError && err.message.includes("fetch")) {
        msg = OFFLINE_ERROR_MESSAGE;
      } else {
        msg = err instanceof Error ? err.message : String(err);
      }
      setPdfStatus(`Upload failed: ${msg}`);
      setPdfFileName("");
      setPdfDocId("");
    } finally {
      setPdfUploading(false);
    }
  };
  useEffect(() => {
    uploadPdfFileRef.current = uploadPdfFile;
  });

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input immediately so re-selecting the exact same PDF always triggers onChange.
    e.target.value = "";
    if (!file) return;
    await uploadPdfFile(file);
  };

  const handlePdfDragEnter = (e: React.DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    if (!isPdfDragOver) setIsPdfDragOver(true);
  };

  const handlePdfDragOver = (e: React.DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
    if (!isPdfDragOver) setIsPdfDragOver(true);
  };

  const handlePdfDragLeave = (e: React.DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsPdfDragOver(false);
  };

  const handlePdfDrop = (e: React.DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsPdfDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void uploadPdfFile(file);
    }
  };

  const handleClearPdf = () => {
    stopActiveGeneration();
    lastInitialPdfPathRef.current = null;
    setPdfFileName("");
    setPdfDocId("");
    setPdfStatus("");
    setPdfUploading(false);
    setPdfMessages([]);
    if (pdfInputRef.current) {
      pdfInputRef.current.value = "";
    }
  };

  const handleClearChat = () => {
    stopActiveGeneration();
    setMessagesForWorkspace(workspaceId, () => []);
    setThreadsStore((prev) => {
      const existing = prev[workspaceId];
      if (!existing || existing.threads.length === 0) return prev;
      return {
        ...prev,
        [workspaceId]: {
          ...existing,
          threads: existing.threads.map((t) =>
            t.id === existing.activeThreadId
              ? { ...t, title: "New chat", updatedAt: Date.now(), messages: [] }
              : t,
          ),
        },
      };
    });
    setAttachedTabs([]);
    pendingDeepResearchRef.current = false;
  };

  const handleNewThread = () => {
    stopActiveGeneration();
    const fresh = createEmptyThread();
    setThreadsStore((prev) => {
      const existing = prev[workspaceId]?.threads ?? [];
      return {
        ...prev,
        [workspaceId]: sanitizeThreads([fresh, ...existing], fresh.id),
      };
    });
    setAttachedTabs([]);
    setPopoverMode("none");
    setPopoverQuery("");
    setPopoverIndex(0);
    pendingDeepResearchRef.current = false;
    setIsThreadMenuOpen(false);
    isNearBottomRef.current = true;
  };

  const handleSelectThread = (threadId: string) => {
    if (threadId === workspaceThreadState.activeThreadId) {
      setIsThreadMenuOpen(false);
      return;
    }
    stopActiveGeneration();
    setThreadsStore((prev) => {
      const existing = prev[workspaceId];
      if (!existing) return prev;
      return {
        ...prev,
        [workspaceId]: {
          ...existing,
          activeThreadId: threadId,
        },
      };
    });
    setAttachedTabs([]);
    setIsThreadMenuOpen(false);
    isNearBottomRef.current = true;
  };

  const handleDeleteThread = (threadId: string) => {
    if (threadId === workspaceThreadState.activeThreadId) {
      stopActiveGeneration();
    }
    setThreadsStore((prev) => {
      const existing = prev[workspaceId];
      if (!existing) return prev;
      const remaining = existing.threads.filter((t) => t.id !== threadId);
      if (remaining.length === 0) {
        const fresh = createEmptyThread();
        return {
          ...prev,
          [workspaceId]: { activeThreadId: fresh.id, threads: [fresh] },
        };
      }
      const nextActiveId =
        existing.activeThreadId === threadId ? remaining[0].id : existing.activeThreadId;
      return {
        ...prev,
        [workspaceId]: sanitizeThreads(remaining, nextActiveId),
      };
    });
  };

  const handleClearPdfChat = () => {
    stopActiveGeneration();
    setPdfMessages([]);
  };

  // Fixed context routing badge: accurately reflects all 4 modes
  const effectiveContextScope: ContextScope = chatMode === "web" ? "web" : contextScope;
  const contextBadgeLabel =
    activePanel === "pdf"
      ? "PDF"
      : effectiveContextScope === "web"
        ? "Web Search"
        : effectiveContextScope === "workspace"
          ? "Workspace Tabs"
          : effectiveContextScope === "chat"
            ? "AI Chat"
            : isSplitView
              ? "Split · 2 panes"
              : "Current Page";

  const contextBadgeIcon =
    activePanel === "pdf"
      ? "picture_as_pdf"
      : effectiveContextScope === "web"
        ? "public"
        : effectiveContextScope === "workspace"
          ? "workspaces"
          : effectiveContextScope === "chat"
            ? "axiom"
            : "description";

  // Smart auto-scroll: only scroll when user is near the bottom
  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom < 80;
  }, []);

  useEffect(() => {
    if (!isNearBottomRef.current) return;
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, pdfMessages, isTyping, activePanel]);

  // Drag-to-resize using Pointer Events API
  const onPointerMove = (e: PointerEvent) => {
    if (!isResizing.current) return;
    const newWidth = Math.max(280, Math.min(600, window.innerWidth - e.clientX));
    pendingWidthRef.current = newWidth;
    if (rafIdRef.current == null) {
      rafIdRef.current = requestAnimationFrame(() => {
        rafIdRef.current = null;
        if (!isResizing.current) return;
        if (sidebarRef.current) {
          sidebarRef.current.style.width = `${pendingWidthRef.current}px`;
        }
      });
    }
  };
  const onPointerUp = (e: PointerEvent) => {
    isResizing.current = false;
    if (rafIdRef.current != null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    setIsDragging(false);
    setSidebarWidth(pendingWidthRef.current);
    const handle = resizeHandleRef.current;
    if (handle) {
      handle.removeEventListener("pointermove", onPointerMove);
      handle.removeEventListener("pointerup", onPointerUp);
      handle.removeEventListener("pointercancel", onPointerUp);
      try {
        handle.releasePointerCapture(e.pointerId);
      } catch {
        /* already released */
      }
    }
  };

  useEffect(() => {
    if (!isDragging) return;
    const { style } = document.body;
    style.cursor = "col-resize";
    style.userSelect = "none";
    return () => {
      style.cursor = "";
      style.userSelect = "";
    };
  }, [isDragging]);

  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    isResizing.current = true;
    setIsDragging(true);
    const handle = resizeHandleRef.current;
    if (handle) {
      handle.setPointerCapture(e.pointerId);
      handle.addEventListener("pointermove", onPointerMove);
      handle.addEventListener("pointerup", onPointerUp);
      handle.addEventListener("pointercancel", onPointerUp);
    }
  };

  // Filtered @tab mentions and / slash commands
  const filteredMentionTabs = useMemo(() => {
    const q = popoverQuery.trim().toLowerCase();
    return workspaceTabs.filter(
      (t) =>
        !attachedTabs.some((a) => a.id === t.id) &&
        (!q || t.title.toLowerCase().includes(q) || t.url.toLowerCase().includes(q)),
    );
  }, [workspaceTabs, attachedTabs, popoverQuery]);

  const filteredSlashCommands = useMemo(() => {
    const q = popoverQuery.trim().toLowerCase();
    return SLASH_COMMANDS.filter(
      (cmd) =>
        !q ||
        cmd.command.toLowerCase().includes(q) ||
        cmd.label.toLowerCase().includes(q) ||
        cmd.description.toLowerCase().includes(q),
    );
  }, [popoverQuery]);

  const updatePopoverFromInput = (value: string) => {
    // Slash command at start of composer
    if (value.startsWith("/") && !/\s/.test(value)) {
      setPopoverMode("slash");
      setPopoverQuery(value.slice(1));
      setPopoverIndex(0);
      return;
    }

    // Inline @mention token at end of composer
    const mentionMatch = /(?:^|\s)@([^\s@]*)$/.exec(value);
    if (mentionMatch) {
      setPopoverMode("mention");
      setPopoverQuery(mentionMatch[1] ?? "");
      setPopoverIndex(0);
      return;
    }

    if (popoverMode !== "none") {
      setPopoverMode("none");
      setPopoverQuery("");
      setPopoverIndex(0);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    setInput(value);
    updatePopoverFromInput(value);
  };

  const selectMentionTab = (tab: WorkspaceTabRef) => {
    setAttachedTabs((prev) => (prev.some((t) => t.id === tab.id) ? prev : [...prev, tab]));
    setInput((prev) => prev.replace(/(?:^|\s)@([^\s@]*)$/, (match) => (match.startsWith(" ") ? " " : "")));
    setPopoverMode("none");
    setPopoverQuery("");
    setPopoverIndex(0);
    textareaRef.current?.focus();
  };

  const removeAttachedTab = (tabId: string) => {
    setAttachedTabs((prev) => prev.filter((t) => t.id !== tabId));
  };

  const selectSlashCommand = (cmd: SlashCommandItem) => {
    setPopoverMode("none");
    setPopoverQuery("");
    setPopoverIndex(0);

    if (cmd.action === "notes") {
      setInput("");
      setActivePanel("notes");
      void handleGenerateNotes();
      return;
    }

    if (cmd.action === "research") {
      pendingDeepResearchRef.current = true;
      setInput(cmd.promptTemplate ?? "");
      textareaRef.current?.focus();
      return;
    }

    setInput(cmd.promptTemplate ?? "");
    textareaRef.current?.focus();
  };

  const openMentionTrigger = () => {
    if (popoverMode === "mention") {
      setPopoverMode("none");
      return;
    }
    setInput((prev) => {
      if (/(?:^|\s)@$/.test(prev)) return prev;
      return prev.length === 0 || /\s$/.test(prev) ? `${prev}@` : `${prev} @`;
    });
    setPopoverMode("mention");
    setPopoverQuery("");
    setPopoverIndex(0);
    textareaRef.current?.focus();
  };

  const openSlashTrigger = () => {
    if (popoverMode === "slash") {
      setPopoverMode("none");
      return;
    }
    setInput((prev) => (prev.startsWith("/") ? prev : `/${prev}`));
    setPopoverMode("slash");
    setPopoverQuery("");
    setPopoverIndex(0);
    textareaRef.current?.focus();
  };

  const handleSaveReport = useCallback(
    (msg: ChatMessage, userPrompt: string, isPdf: boolean) => {
      if (!onSaveResearchReport || isErrorOrEmptyReportMessage(msg)) return;
      const sources = (msg.citations ?? [])
        .filter((c) => Boolean(c.url))
        .map((c) => ({ title: c.title || c.url, url: c.url }));
      const title = deriveReportTitle({
        markdown: msg.text,
        userPrompt,
        sources,
        pageTitle: activeTitle,
      });

      onSaveResearchReport({
        title,
        summary: extractSummary(msg.text),
        markdown: msg.text,
        sources,
      });

      const markSaved = (prev: ChatMessage[]) =>
        prev.map((m) => (m.id === msg.id ? { ...m, savedAsReport: true } : m));
      if (isPdf) {
        setPdfMessages(markSaved);
      } else {
        setMessagesForWorkspace(workspaceId, markSaved);
      }
    },
    [activeTitle, onSaveResearchReport, setMessagesForWorkspace, workspaceId],
  );

  const handleSendMessage = async (
    textToSend?: string,
    options?: {
      useWorkspaceContext?: boolean;
      isDeepResearch?: boolean;
      usePageContext?: boolean;
      forcePanel?: "chat" | "pdf";
      regenerateTargetId?: string;
      overrideAttachedTabs?: WorkspaceTabRef[];
    },
  ) => {
    const text = (textToSend ?? input).trim();
    if (!text || pdfUploading) return;

    // Cancel any previous in-flight request or typewriter before starting new one
    stopActiveGeneration(true);
    abortedByUserRef.current = false;
    isNearBottomRef.current = true;

    const targetWsId = workspaceId;
    const isRegenerating = Boolean(options?.regenerateTargetId);
    const regenerateTargetId = options?.regenerateTargetId;
    const isDeepResearch = Boolean(options?.isDeepResearch || pendingDeepResearchRef.current);
    pendingDeepResearchRef.current = false;

    const tabsToExtract = options?.overrideAttachedTabs
      ? [...options.overrideAttachedTabs]
      : [...attachedTabs];
    const hasAttachedTabs = tabsToExtract.length > 0;
    const forcePageContext = options?.usePageContext === true;
    const explicitWebMode =
      chatMode === "web" && !options?.useWorkspaceContext && !forcePageContext && !isDeepResearch;
    const useWorkspaceContext = Boolean(
      (options?.useWorkspaceContext ||
        (!explicitWebMode && !forcePageContext && contextScope === "workspace")) &&
        getWorkspaceContent,
    );

    const targetPanel = options?.forcePanel ?? activePanel;
    const isPdfMode =
      !useWorkspaceContext && !isDeepResearch && targetPanel === "pdf" && !!pdfDocId;

    // Lock the thread id for the duration of this request so switching threads won't corrupt another thread
    let targetThreadId = workspaceThreadState.activeThreadId;
    if (!isPdfMode && !targetThreadId) {
      const fresh = createEmptyThread();
      targetThreadId = fresh.id;
      setThreadsStore((prev) => {
        const existing = prev[targetWsId]?.threads ?? [];
        if (existing.length > 0) {
          targetThreadId = prev[targetWsId].activeThreadId || existing[0].id;
          return prev;
        }
        return {
          ...prev,
          [targetWsId]: { activeThreadId: fresh.id, threads: [fresh] },
        };
      });
    }

    const setThread = isPdfMode
      ? setPdfMessages
      : (updater: (prev: ChatMessage[]) => ChatMessage[], autoTitleFrom?: string) =>
          setMessagesForWorkspace(targetWsId, updater, {
            threadId: targetThreadId || undefined,
            autoTitleFrom,
          });

    const displayText = hasAttachedTabs
      ? `${tabsToExtract.map((t) => `@${t.title}`).join(" ")} ${text}`
      : text;

    if (isRegenerating && regenerateTargetId) {
      setThread((prev) =>
        prev.map((m) =>
          m.id === regenerateTargetId
            ? {
                ...m,
                text: "",
                citations: [],
                complete: false,
                savedAsReport: false,
                isError: false,
                time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
              }
            : m,
        ),
      );
    } else {
      const userMsg: ChatMessage = {
        id: `usr-${Date.now()}`,
        role: "user",
        text: displayText,
        rawPrompt: text,
        ...(hasAttachedTabs
          ? {
              attachedTabsSnapshot: tabsToExtract.map((t) => ({
                id: t.id,
                title: t.title,
                url: t.url,
              })),
            }
          : {}),
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };
      setThread((prev) => [...prev, userMsg], text);
      if (textToSend === undefined) {
        setInput("");
      }
      setAttachedTabs([]);
    }

    setPopoverMode("none");
    setPopoverQuery("");
    setPopoverIndex(0);
    setIsTyping(true);

    // Context routing:
    // - Web Search mode NEVER forces isPageMode = true even when an active tab is open!
    // - Only include page/workspace context in Page/Workspace mode or when @tab mentions are attached.
    let pageContent: string | null = null;
    const wantsCurrentPage = forcePageContext
      ? Boolean(activeUrl && getPageContent)
      : !explicitWebMode && !useWorkspaceContext && contextScope === "page" && !!(activeUrl && getPageContent);
    const isPageMode = !explicitWebMode && (useWorkspaceContext || wantsCurrentPage || hasAttachedTabs);

    const contextSections: string[] = [];

    if (useWorkspaceContext && getWorkspaceContent) {
      try {
        const raw = await getWorkspaceContent();
        if (raw && raw.trim().length > 50) {
          contextSections.push(raw.length > 15000 ? raw.substring(0, 15000) : raw);
        }
      } catch {
        // ignore extraction failure
      }
    } else if (wantsCurrentPage && getPageContent) {
      try {
        const raw = await getPageContent();
        if (raw && raw.trim().length > 50) {
          contextSections.push(raw.length > 8000 ? raw.substring(0, 8000) : raw);
        }
      } catch {
        // ignore extraction failure
      }
    }

    if (hasAttachedTabs && onExtractTabContent) {
      for (const tab of tabsToExtract) {
        try {
          const extracted = await onExtractTabContent(tab.id);
          if (extracted && extracted.trim().length > 0) {
            const clipped = extracted.length > 6000 ? extracted.substring(0, 6000) : extracted;
            contextSections.push(`--- Mentioned Tab: ${tab.title} (${tab.url}) ---\n${clipped}`);
          }
        } catch {
          // ignore individual tab extraction error
        }
      }
    }

    if (contextSections.length > 0) {
      pageContent = contextSections.join("\n\n");
    }

    const requestMode = isPdfMode
      ? "pdf"
      : explicitWebMode
        ? "web"
        : isPageMode && pageContent
          ? "page"
          : chatMode;

    try {
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const timeoutId = setTimeout(() => controller.abort(), 120000);
      requestTimeoutRef.current = timeoutId;

      const questionForBackend = isDeepResearch && !isPdfMode
        ? `${text}\n\nFormat as a concise, well-structured research report in Markdown: start with a clear "# <Topic Title>" headline (no generic titles like "Summary"), followed by brief "##" sections with key findings and bullet points. Avoid filler or meta-commentary about search result pages.`
        : text;

      const response = isPdfMode
        ? await fetch(`${apiUrl}/pdf/${pdfDocId}/ask`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ question: text, k: 5 }),
            signal: controller.signal,
          })
        : await fetch(`${apiUrl}/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              question: questionForBackend,
              page_url: explicitWebMode || useWorkspaceContext ? null : activeUrl || null,
              page_title: useWorkspaceContext
                ? `${workspaceName || "Active"} Workspace (${workspaceWebTabCount} tabs)`
                : explicitWebMode
                  ? null
                  : activeTitle || (pdfFileName && isPdfMode ? `PDF: ${pdfFileName}` : null),
              page_content: pageContent,
              mode: requestMode,
            }),
            signal: controller.signal,
          });

      clearTimeout(timeoutId);
      requestTimeoutRef.current = null;
      abortControllerRef.current = null;

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.detail || `Server error ${response.status}`);
      }

      const data = await response.json();
      const fullText = data.answer || "I couldn't find an answer to that.";
      const citations: ChatCitation[] = (data.citations || []).map(
        (c: { number: number; title: string; url?: string; page?: number }) => ({
          number: c.number,
          title: c.title,
          url: c.url ?? "",
          page: c.page,
        }),
      );

      const botMsgId = isRegenerating && regenerateTargetId ? regenerateTargetId : `bot-${Date.now()}`;
      const botTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      if (isRegenerating && regenerateTargetId) {
        setThread((prev) =>
          prev.map((m) =>
            m.id === regenerateTargetId
              ? {
                  ...m,
                  text: "",
                  time: botTime,
                  citations,
                  complete: false,
                  isDeepResearch,
                  savedAsReport: false,
                }
              : m,
          ),
        );
      } else {
        const botMsg: ChatMessage = {
          id: botMsgId,
          role: "assistant",
          text: "",
          time: botTime,
          citations,
          complete: false,
          isDeepResearch,
        };
        setThread((prev) => [...prev, botMsg]);
      }
      setIsTyping(false);

      const canAutoSaveReport =
        isDeepResearch &&
        Boolean(onSaveResearchReport) &&
        !isErrorOrEmptyReportMessage({
          id: botMsgId,
          role: "assistant",
          text: fullText,
          time: botTime,
          isDeepResearch,
        });

      const charsPerFrame = Math.max(1, Math.ceil(fullText.length / 150));
      let charIndex = 0;
      const typeInterval = setInterval(() => {
        charIndex = Math.min(charIndex + charsPerFrame, fullText.length);
        const partial = fullText.substring(0, charIndex);
        const isComplete = charIndex >= fullText.length;

        setThread((prev) =>
          prev.map((m) =>
            m.id === botMsgId
              ? {
                  ...m,
                  text: partial,
                  complete: isComplete,
                  savedAsReport: isComplete && canAutoSaveReport
                    ? true
                    : m.savedAsReport,
                }
              : m,
          ),
        );

        if (isComplete) {
          clearInterval(typeInterval);
          if (typeIntervalRef.current === typeInterval) {
            typeIntervalRef.current = null;
          }
          if (canAutoSaveReport && onSaveResearchReport) {
            const sources = citations
              .filter((c) => Boolean(c.url))
              .map((c) => ({ title: c.title || c.url, url: c.url }));
            onSaveResearchReport({
              title: deriveReportTitle({
                markdown: fullText,
                userPrompt: text,
                sources,
                pageTitle: activeTitle,
              }),
              summary: extractSummary(fullText),
              markdown: fullText,
              sources,
            });
          }
        }
      }, 16);

      typeIntervalRef.current = typeInterval;
    } catch (err) {
      if (requestTimeoutRef.current != null) {
        clearTimeout(requestTimeoutRef.current);
        requestTimeoutRef.current = null;
      }
      abortControllerRef.current = null;

      // Do not append an error bubble when the user clicked Stop
      if (abortedByUserRef.current) {
        setIsTyping(false);
        return;
      }

      let errMsg: string;
      if (err instanceof DOMException && err.name === "AbortError") {
        errMsg = "The request timed out (the AI took too long to respond). Please try again.";
      } else if (err instanceof TypeError && err.message.includes("fetch")) {
        errMsg = OFFLINE_ERROR_MESSAGE;
      } else {
        errMsg = `Error: ${err instanceof Error ? err.message : String(err)}`;
      }

      const errTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      if (isRegenerating && regenerateTargetId) {
        setThread((prev) =>
          prev.map((m) =>
            m.id === regenerateTargetId
              ? {
                  ...m,
                  text: errMsg,
                  time: errTime,
                  citations: [],
                  complete: true,
                  isError: true,
                }
              : m,
          ),
        );
      } else {
        const botMsg: ChatMessage = {
          id: `bot-err-${Date.now()}`,
          role: "assistant",
          text: errMsg,
          time: errTime,
          complete: true,
          isError: true,
        };
        setThread((prev) => [...prev, botMsg]);
      }
      setIsTyping(false);
    }
  };

  const sendMessageRef = useRef(handleSendMessage);
  useEffect(() => {
    sendMessageRef.current = handleSendMessage;
  });

  // Legacy pendingPrompt support
  useEffect(() => {
    if (!pendingPrompt?.text) return;
    const text = pendingPrompt.text;
    queueMicrotask(() => {
      setActivePanel("chat");
      void sendMessageRef.current(text, { forcePanel: "chat" });
      onPendingPromptConsumed?.();
    });
  }, [pendingPrompt, onPendingPromptConsumed]);

  // New pendingAiRequest support (triggered by id change)
  useEffect(() => {
    if (!pendingAiRequest || pendingAiRequest.id === lastConsumedAiRequestIdRef.current) return;
    lastConsumedAiRequestIdRef.current = pendingAiRequest.id;
    const { prompt, useWorkspaceContext, isDeepResearch, usePageContext } = pendingAiRequest;
    queueMicrotask(() => {
      setActivePanel("chat");
      void sendMessageRef.current(prompt, {
        useWorkspaceContext,
        isDeepResearch,
        usePageContext,
        forcePanel: "chat",
      });
      onPendingPromptConsumed?.();
    });
  }, [pendingAiRequest, onPendingPromptConsumed]);

  // Message hover actions: Copy, Regenerate, Save as Note
  const handleCopyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.text);
      setCopiedMessageId(msg.id);
      setTimeout(() => {
        setCopiedMessageId((cur) => (cur === msg.id ? null : cur));
      }, 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleRegenerateMessage = (thread: ChatMessage[], index: number, isPdf: boolean) => {
    const targetMsg = thread[index];
    if (!targetMsg || targetMsg.role !== "assistant") return;

    let userMsg: ChatMessage | undefined;
    for (let i = index - 1; i >= 0; i--) {
      if (thread[i].role === "user") {
        userMsg = thread[i];
        break;
      }
    }
    if (!userMsg) return;
    const promptText = (userMsg.rawPrompt ?? userMsg.text).trim();
    if (!promptText) return;

    void handleSendMessage(promptText, {
      forcePanel: isPdf ? "pdf" : "chat",
      regenerateTargetId: targetMsg.id,
      isDeepResearch: targetMsg.isDeepResearch,
      overrideAttachedTabs: userMsg.attachedTabsSnapshot ?? [],
    });
  };

  const handleSaveMessageAsNote = async (msg: ChatMessage, precedingPrompt: string) => {
    if (savingNoteMessageId === msg.id || savedNoteMessageIds[msg.id]) return;
    setSavingNoteMessageId(msg.id);
    const citations = (msg.citations ?? []).map((c) => ({
      title: c.title,
      url: c.url,
    }));
    const title = deriveReportTitle({
      markdown: msg.text,
      userPrompt: precedingPrompt,
      sources: citations,
      pageTitle: activeTitle,
    });
    const primarySourceTitle = cleanSourceTitleForHeadline(
      msg.citations?.[0]?.title || "",
    );
    const noteSourceTitle =
      primarySourceTitle && !INTERNAL_PAGE_TITLE_RE.test(primarySourceTitle)
        ? primarySourceTitle
        : title;
    const noteSourceUrl =
      msg.citations?.[0]?.url ||
      (activeUrl && !activeUrl.startsWith("axiom://") ? activeUrl : "");

    if (onSaveWorkspaceNote && msg.text.trim()) {
      onSaveWorkspaceNote(msg.text.trim(), noteSourceTitle, noteSourceUrl);
    }

    try {
      const res = await fetch(`${apiUrl}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          body: msg.text,
          source_url: activeUrl || null,
          source_title: activeTitle || null,
        }),
      });

      if (res.ok) {
        const created = (await res.json()) as {
          id?: string;
          title?: string;
          body?: string;
          created_at?: number;
        };
        const nowId = `local-${msg.id}`;
        const newNote: NoteItem = {
          id: created.id || nowId,
          title: created.title || title,
          body: created.body || msg.text,
          createdAt: created.created_at
            ? new Date(created.created_at * 1000).toLocaleString()
            : new Date().toLocaleString(),
          sourceUrl: activeUrl,
          sourceTitle: activeTitle,
          saved: true,
        };
        setNotes((prev) => [newNote, ...prev]);
      } else {
        // Graceful local fallback if endpoint rejects or isn't present
        const localNote: NoteItem = {
          id: `local-${msg.id}`,
          title,
          body: msg.text,
          createdAt: new Date().toLocaleString(),
          sourceUrl: activeUrl,
          sourceTitle: activeTitle,
          saved: false,
        };
        setNotes((prev) => [localNote, ...prev]);
      }
      setSavedNoteMessageIds((prev) => ({ ...prev, [msg.id]: true }));
    } catch {
      const localNote: NoteItem = {
        id: `local-${msg.id}`,
        title,
        body: msg.text,
        createdAt: new Date().toLocaleString(),
        sourceUrl: activeUrl,
        sourceTitle: activeTitle,
        saved: false,
      };
      setNotes((prev) => [localNote, ...prev]);
      setSavedNoteMessageIds((prev) => ({ ...prev, [msg.id]: true }));
    } finally {
      setSavingNoteMessageId(null);
    }
  };

  // Keyboard navigation for textarea & floating popovers
  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (popoverMode === "mention") {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (filteredMentionTabs.length > 0) {
          setPopoverIndex((i) => (i + 1) % filteredMentionTabs.length);
        }
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        if (filteredMentionTabs.length > 0) {
          setPopoverIndex((i) => (i - 1 + filteredMentionTabs.length) % filteredMentionTabs.length);
        }
        return;
      }
      if ((e.key === "Enter" || e.key === "Tab") && filteredMentionTabs.length > 0) {
        e.preventDefault();
        selectMentionTab(filteredMentionTabs[Math.min(popoverIndex, filteredMentionTabs.length - 1)]);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setPopoverMode("none");
        return;
      }
    }

    if (popoverMode === "slash") {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (filteredSlashCommands.length > 0) {
          setPopoverIndex((i) => (i + 1) % filteredSlashCommands.length);
        }
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        if (filteredSlashCommands.length > 0) {
          setPopoverIndex((i) => (i - 1 + filteredSlashCommands.length) % filteredSlashCommands.length);
        }
        return;
      }
      if ((e.key === "Enter" || e.key === "Tab") && filteredSlashCommands.length > 0) {
        e.preventDefault();
        selectSlashCommand(
          filteredSlashCommands[Math.min(popoverIndex, filteredSlashCommands.length - 1)],
        );
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        setPopoverMode("none");
        return;
      }
    }

    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (!isTyping && !isStreaming && input.trim()) {
        void handleSendMessage();
      }
    }
  };

  const renderMessageList = (thread: ChatMessage[], isPdf: boolean) => (
    <>
      {thread.map((m, idx) => {
        if (!isPdf && showPinnedOnly && pinnedMessageCount > 0 && !m.pinned) {
          return null;
        }
        const isAssistant = m.role === "assistant";
        const isComplete = m.complete !== false;
        let precedingPrompt = "";
        if (isAssistant) {
          for (let i = idx - 1; i >= 0; i--) {
            if (thread[i].role === "user") {
              precedingPrompt = thread[i].text;
              break;
            }
          }
        }
        const isCopied = copiedMessageId === m.id;
        const isSavedNote = Boolean(savedNoteMessageIds[m.id]);
        const isSavingNote = savingNoteMessageId === m.id;

        return (
          <div key={m.id} className={`ai-message-row ${m.role}`}>
            {isAssistant && (
              <div className="ai-bot-avatar-sm">
                <AxiomAiIcon size={22} />
              </div>
            )}
            <div className={isAssistant ? "ai-message-col" : undefined}>
              <div className="ai-message-bubble">
                {isAssistant && m.savedAsReport && (
                  <div className="ai-research-badge">
                    <span className="material-symbols-outlined" aria-hidden="true">
                      bookmark_added
                    </span>
                    <span>Saved to Research Reports</span>
                  </div>
                )}
                <div className={`ai-message-text ${m.complete ? "complete" : ""}`}>
                  {isAssistant ? renderMarkdown(m.text, onOpenUrl) : m.text}
                </div>
                {m.citations && m.citations.length > 0 && (
                  <div className="ai-citations">
                    <div className="ai-citations-label">Sources:</div>
                    {m.citations.map((c) =>
                      c.page != null && !c.url ? (
                        <span
                          key={c.number}
                          className="ai-citation-link"
                          title={`${c.title} · page ${c.page}`}
                        >
                          <span className="ai-citation-num">[{c.number}]</span> {c.title} · p. {c.page}
                        </span>
                      ) : (
                        <a
                          key={c.number}
                          href={c.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ai-citation-link"
                          title={c.url}
                          onClick={(e) => handleLinkClick(e, c.url)}
                        >
                          <span className="ai-citation-num">[{c.number}]</span> {c.title}
                        </a>
                      ),
                    )}
                  </div>
                )}
                <span className="ai-message-time">{m.time}</span>
              </div>

              {isAssistant && isComplete && m.text.trim().length > 0 && (
                <div
                  className={`ai-message-actions ${
                    m.isError || isCopied || isSavedNote || m.savedAsReport ? "has-feedback" : ""
                  }`}
                >
                  {m.isError ? (
                    <button
                      type="button"
                      className="ai-msg-action-btn is-retry"
                      onClick={() => handleRegenerateMessage(thread, idx, isPdf)}
                      disabled={isTyping || isStreaming}
                      title="Retry request"
                    >
                      <span className="material-symbols-outlined" aria-hidden="true">
                        refresh
                      </span>
                      <span>Retry</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={`ai-msg-action-btn ${isCopied ? "is-done" : ""}`}
                        onClick={() => void handleCopyMessage(m)}
                        title="Copy response"
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          {isCopied ? "check" : "content_copy"}
                        </span>
                        <span>{isCopied ? "Copied" : "Copy"}</span>
                      </button>
                      {!isPdf && (
                        <button
                          type="button"
                          className={`ai-msg-action-btn ${m.pinned ? "is-done" : ""}`}
                          onClick={() => handleTogglePinMessage(m.id)}
                          title={m.pinned ? "Unpin message" : "Pin message"}
                        >
                          <span className="material-symbols-outlined" aria-hidden="true">
                            keep
                          </span>
                          <span>{m.pinned ? "Pinned" : "Pin"}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="ai-msg-action-btn"
                        onClick={() => handleRegenerateMessage(thread, idx, isPdf)}
                        disabled={isTyping || isStreaming}
                        title="Regenerate response"
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          refresh
                        </span>
                        <span>Regenerate</span>
                      </button>
                      <button
                        type="button"
                        className={`ai-msg-action-btn ${isSavedNote ? "is-done" : ""}`}
                        onClick={() => void handleSaveMessageAsNote(m, precedingPrompt)}
                        disabled={isSavingNote || isSavedNote}
                        title="Save as Note"
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          {isSavedNote ? "bookmark_added" : "note_add"}
                        </span>
                        <span>{isSavedNote ? "Saved" : isSavingNote ? "Saving…" : "Save as Note"}</span>
                      </button>
                      {m.isDeepResearch &&
                        onSaveResearchReport &&
                        !m.savedAsReport &&
                        isComplete &&
                        !isErrorOrEmptyReportMessage(m) && (
                        <button
                          type="button"
                          className="ai-msg-action-btn"
                          onClick={() => handleSaveReport(m, precedingPrompt, isPdf)}
                          title="Save as Research Report"
                        >
                          <span className="material-symbols-outlined" aria-hidden="true">
                            lab_research
                          </span>
                          <span>Save Report</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </>
  );

  const canTakeNotes = Boolean(
    activeUrl && !/^axiom:\/\//i.test(activeUrl) && activeUrl !== "about:blank",
  );
  const notePendingDelete = noteToDeleteId ? notes.find((n) => n.id === noteToDeleteId) : null;

  return (
    <>
      <aside
        ref={sidebarRef}
        className={`ai-sidebar ${isOpen ? "" : "closed"} ${isDragging ? "dragging" : ""}`}
        aria-hidden={!isOpen}
        style={isOpen ? { width: `${sidebarWidth}px` } : undefined}
      >
        {isOpen && (
          <div
            ref={resizeHandleRef}
            className="ai-sidebar-resize-handle"
            onPointerDown={startResize}
            title="Drag to resize"
          />
        )}
        <div className="ai-sidebar-inner">
          <div className="ai-sidebar-header">
            <div className="ai-header">
              <div className="ai-title-wrap flex items-center gap-2.5">
                <AxiomMascot size={24} thinking={isTyping || isStreaming} />
                <div className="ai-title-meta">
                  <div className="ai-title">Axiom AI</div>
                  <div className="ai-subtitle" title={activeTitle || activeUrl || pdfFileName || ""}>
                    {isSplitView
                      ? "Reading both split panes"
                      : activePanel === "pdf" && pdfFileName
                        ? pdfFileName
                        : activeTitle || activeUrl || ""}
                  </div>
                </div>
              </div>

              <div className="ai-header-controls">
                {activePanel === "chat" && messages.length > 0 && (
                  <>
                    <button
                      className="ai-ctrl-btn"
                      title={exportedThreadId === (activeThread?.id ?? "current") ? "Exported as Report" : "Export thread as Report"}
                      type="button"
                      onClick={handleExportThreadAsReport}
                    >
                      <span className="material-symbols-outlined" aria-hidden="true">
                        {exportedThreadId === (activeThread?.id ?? "current") ? "check" : "article"}
                      </span>
                    </button>
                    <button
                      className="ai-ctrl-btn"
                      title="Clear chat"
                      type="button"
                      onClick={() => setConfirmClearChatOpen(true)}
                    >
                      <span className="material-symbols-outlined" aria-hidden="true">
                        restart_alt
                      </span>
                    </button>
                  </>
                )}
                <button
                  className="ai-ctrl-btn"
                  title="Close AI Assistant"
                  type="button"
                  onClick={onClose}
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    close
                  </span>
                </button>
              </div>
            </div>
            {workspaceName && (
              <div
                className="ai-context-pill inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-surface-container-low border border-outline-subtle/80 text-[11px] font-label text-on-surface-variant self-start max-w-full"
                title={`Context: ${workspaceName} Workspace`}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: workspaceColor || "rgb(var(--c-primary))" }}
                  aria-hidden="true"
                />
                <span className="truncate">Context: {workspaceName} Workspace</span>
              </div>
            )}
          </div>

          <div className="ai-mode-toggle" role="tablist" aria-label="Assistant sections">
            <button
              className={`ai-mode-btn ${activePanel === "chat" ? "active" : ""}`}
              onClick={() => {
                setActivePanel("chat");
                setChatMode("ai");
              }}
              type="button"
            >
              Chat
            </button>
            <button
              className={`ai-mode-btn ai-notes-toggle-btn ${activePanel === "notes" ? "active" : ""}`}
              onClick={() => setActivePanel("notes")}
              type="button"
            >
              Notes
            </button>
            <button
              className={`ai-mode-btn ${activePanel === "pdf" ? "active" : ""}`}
              onClick={() => setActivePanel("pdf")}
              type="button"
            >
              PDF
            </button>
          </div>

          {activePanel === "chat" && (
            <div className="ai-thread-bar" ref={threadMenuRef}>
              <button
                type="button"
                className="ai-thread-trigger"
                onClick={() => setIsThreadMenuOpen((prev) => !prev)}
                aria-haspopup="listbox"
                aria-expanded={isThreadMenuOpen}
                title={activeThread?.title || "New chat"}
              >
                <span className="material-symbols-outlined ai-thread-trigger-icon" aria-hidden="true">
                  chat_bubble_outline
                </span>
                <span className="ai-thread-trigger-title">
                  {activeThread?.title || "New chat"}
                </span>
                <span className="material-symbols-outlined ai-thread-trigger-caret" aria-hidden="true">
                  {isThreadMenuOpen ? "expand_less" : "expand_more"}
                </span>
              </button>

              {pinnedMessageCount > 0 && (
                <button
                  type="button"
                  className={`ai-thread-new-btn ${showPinnedOnly ? "!bg-primary/20 !text-primary" : ""}`}
                  onClick={() => setShowPinnedOnly((prev) => !prev)}
                  title={showPinnedOnly ? "Show all messages" : `Show ${pinnedMessageCount} pinned`}
                  aria-pressed={showPinnedOnly}
                  aria-label="Filter pinned messages"
                >
                  <span className="material-symbols-outlined" aria-hidden="true">
                    keep
                  </span>
                </button>
              )}

              <button
                type="button"
                className="ai-thread-new-btn"
                onClick={handleNewThread}
                title="New chat"
                aria-label="New chat"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  add
                </span>
              </button>

              {isThreadMenuOpen && (
                <div className="ai-thread-dropdown" role="listbox" aria-label="Workspace chat threads">
                  <div className="ai-thread-dropdown-header">
                    <span>Threads</span>
                    <span className="ai-thread-count">
                      {filteredWorkspaceThreads.length}
                    </span>
                  </div>
                  <div style={{ padding: "6px 8px", borderBottom: "1px solid var(--ai-border)" }}>
                    <input
                      type="text"
                      value={threadSearchQuery}
                      onChange={(e) => setThreadSearchQuery(e.target.value)}
                      placeholder="Search threads…"
                      aria-label="Search chat threads"
                      style={{
                        width: "100%",
                        height: "28px",
                        padding: "0 10px",
                        borderRadius: "8px",
                        border: "1px solid var(--ai-border)",
                        background: "var(--ai-subtle)",
                        color: "var(--ai-fg)",
                        fontSize: "12px",
                        outline: "none",
                      }}
                    />
                  </div>
                  <div className="ai-thread-dropdown-list">
                    {filteredWorkspaceThreads.length === 0 ? (
                      <div className="ai-thread-dropdown-empty">
                        {threadSearchQuery.trim() ? "No matching threads" : "No saved threads yet"}
                      </div>
                    ) : (
                      filteredWorkspaceThreads.map((t) => {
                        const isActive = t.id === workspaceThreadState.activeThreadId;
                        return (
                          <div
                            key={t.id}
                            className={`ai-thread-item ${isActive ? "active" : ""}`}
                            role="option"
                            aria-selected={isActive}
                          >
                            <button
                              type="button"
                              className="ai-thread-item-btn"
                              onClick={() => handleSelectThread(t.id)}
                            >
                              <span className="ai-thread-item-title">{t.title || "New chat"}</span>
                              <span className="ai-thread-item-time">
                                {formatRelativeTime(t.updatedAt)}
                              </span>
                            </button>
                            <button
                              type="button"
                              className="ai-thread-item-delete"
                              onClick={(e) => {
                                e.stopPropagation();
                                setIsThreadMenuOpen(false);
                                setThreadToDelete({
                                  id: t.id,
                                  title: t.title || "New chat",
                                });
                              }}
                              title="Delete thread"
                              aria-label={`Delete thread ${t.title || "New chat"}`}
                            >
                              <span className="material-symbols-outlined" aria-hidden="true">
                                delete
                              </span>
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <div
            ref={scrollContainerRef}
            className="ai-content-body"
            onScroll={handleScroll}
          >
            {activePanel === "notes" ? (
              <div className="ai-notes-page">
                <div className="ai-notes-toolbar">
                  <div className="ai-notes-toolbar-context">
                    <span className="material-symbols-outlined" aria-hidden="true">
                      explore
                    </span>
                    {canTakeNotes ? (
                      <div className="ai-notes-toolbar-page">
                        <strong title={activeUrl}>{activeTitle || activeUrl}</strong>
                      </div>
                    ) : (
                      <span className="ai-notes-toolbar-nopage">
                        Open a web page, then let the AI take notes of it.
                      </span>
                    )}
                  </div>
                  <div className="ai-notes-toolbar-actions">
                    <button
                      type="button"
                      className="ai-notes-gen-btn ai-notes-gen-save"
                      onClick={() => void handleGenerateNotes()}
                      disabled={!canTakeNotes || isTyping}
                      title={
                        canTakeNotes
                          ? "Generate notes from the current page (saved automatically)"
                          : "Open a web page to take notes"
                      }
                    >
                      <AxiomAiIcon size={15} className="shrink-0" />{" "}
                      Take notes of this page
                    </button>
                  </div>
                </div>

                <div className="ai-notes-split">
                  <aside className="ai-notes-rail">
                    {notes.length === 0 ? (
                      <div className="ai-notes-rail-empty">
                        {notesLoading ? "Loading saved notes…" : "No notes yet."}
                      </div>
                    ) : (
                      <ul className="ai-notes-rail-list">
                        {notes.map((note) => (
                          <li
                            key={note.id}
                            className={`ai-notes-rail-item ${selectedNoteId === note.id ? "active" : ""}`}
                          >
                            <button
                              type="button"
                              className="ai-notes-rail-card"
                              onClick={() => setSelectedNoteId(note.id)}
                            >
                              <span className="ai-notes-rail-title">
                                {note.generating && (
                                  <span
                                    className="material-symbols-outlined is-spinning"
                                    aria-hidden="true"
                                  >
                                    progress_activity
                                  </span>
                                )}
                                {note.error && (
                                  <span className="material-symbols-outlined" aria-hidden="true">
                                    error
                                  </span>
                                )}{" "}
                                {note.title}
                              </span>
                              {note.sourceTitle && (
                                <span className="ai-notes-rail-source">{note.sourceTitle}</span>
                              )}
                              <span className="ai-notes-rail-meta">
                                {note.createdAt}
                                {!note.saved && !note.error && " · unsaved"}
                                {note.saved && " · saved"}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </aside>

                  <section className="ai-notes-reader">
                    {(() => {
                      const note = notes.find((n) => n.id === selectedNoteId);
                      if (!note) {
                        return (
                          <div className="ai-notes-reader-empty">
                            <span className="material-symbols-outlined" aria-hidden="true">
                              edit_note
                            </span>
                            <h3>AI Notes</h3>
                            <p>Take notes of the page you’re on, or pick a saved note from the left.</p>
                          </div>
                        );
                      }
                      return (
                        <article className="ai-notes-reader-article">
                          <header className="ai-notes-reader-head">
                            <h2>{note.title}</h2>
                            <div className="ai-notes-reader-sub">
                              {note.sourceUrl && (
                                <a
                                  className="ai-notes-reader-source"
                                  href={note.sourceUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  title={note.sourceUrl}
                                  onClick={(e) => handleLinkClick(e, note.sourceUrl)}
                                >
                                  <span className="material-symbols-outlined" aria-hidden="true">
                                    link
                                  </span>{" "}
                                  {note.sourceTitle || note.sourceUrl}
                                </a>
                              )}
                              <span className="ai-notes-reader-time">{note.createdAt}</span>
                            </div>
                            <div className="ai-notes-reader-actions">
                              <button
                                type="button"
                                className="ai-notes-reader-btn ai-notes-reader-download"
                                onClick={() => handleDownloadNoteMd(note.id)}
                                disabled={note.generating || !!note.error || !note.body}
                                title="Download this note as a Markdown file"
                              >
                                <span className="material-symbols-outlined" aria-hidden="true">
                                  download
                                </span>{" "}
                                Save
                              </button>
                              <button
                                type="button"
                                className="ai-notes-reader-btn ai-notes-reader-delete"
                                onClick={() => setNoteToDeleteId(note.id)}
                              >
                                <span className="material-symbols-outlined" aria-hidden="true">
                                  delete
                                </span>{" "}
                                Delete
                              </button>
                            </div>
                          </header>

                          {note.generating ? (
                            <div className="ai-notes-reader-loading">
                              <span
                                className="material-symbols-outlined is-spinning"
                                aria-hidden="true"
                              >
                                progress_activity
                              </span>
                              <p>Generating notes…</p>
                            </div>
                          ) : note.error ? (
                            <div className="ai-notes-reader-error">{note.error}</div>
                          ) : (
                            <div className="ai-notes-reader-body">
                              {renderMarkdown(note.body, onOpenUrl)}
                            </div>
                          )}
                        </article>
                      );
                    })()}
                  </section>
                </div>
              </div>
            ) : activePanel === "pdf" ? (
              <div
                ref={pdfScrollRef}
                className="ai-pdf-page"
                onScroll={handleScroll}
              >
                <input
                  ref={pdfInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => void handlePdfUpload(e)}
                  aria-hidden="true"
                  tabIndex={-1}
                  style={{
                    position: "absolute",
                    width: 1,
                    height: 1,
                    padding: 0,
                    margin: -1,
                    border: 0,
                    opacity: 0,
                    pointerEvents: "none",
                  }}
                />

                {!pdfFileName ? (
                  <div className="ai-pdf-empty-wrap">
                    <button
                      type="button"
                      className={`ai-pdf-dropzone ${isPdfDragOver ? "is-drag-over" : ""}`}
                      onClick={() => pdfInputRef.current?.click()}
                      onDragEnter={handlePdfDragEnter}
                      onDragOver={handlePdfDragOver}
                      onDragLeave={handlePdfDragLeave}
                      onDrop={handlePdfDrop}
                    >
                      <div className="ai-pdf-dropzone-icon">
                        <span className="material-symbols-outlined" aria-hidden="true">
                          picture_as_pdf
                        </span>
                      </div>
                      <h3>{isPdfDragOver ? "Drop PDF to upload" : "Upload a PDF"}</h3>
                      <p>Drop a PDF here or click to choose one, then ask questions about it.</p>
                      <span className="ai-pdf-dropzone-hint">PDF · up to 25 MB</span>
                    </button>
                    {pdfStatus && (
                      <div
                        className={`ai-pdf-status-banner ${
                          /^(Upload failed|Please drop)/i.test(pdfStatus) ? "is-error" : "is-info"
                        }`}
                        role={/^(Upload failed|Please drop)/i.test(pdfStatus) ? "alert" : "status"}
                      >
                        <span
                          className="material-symbols-outlined ai-pdf-status-icon"
                          aria-hidden="true"
                        >
                          {/^(Upload failed|Please drop)/i.test(pdfStatus) ? "error" : "info"}
                        </span>
                        <span className="ai-pdf-status-text">{pdfStatus}</span>
                        <button
                          type="button"
                          className="ai-pdf-status-dismiss"
                          onClick={() => setPdfStatus("")}
                          aria-label="Dismiss status message"
                          title="Dismiss"
                        >
                          <span className="material-symbols-outlined" aria-hidden="true">
                            close
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="ai-pdf-loaded">
                    <div className="ai-pdf-file-card">
                      <div className="ai-pdf-file-icon">
                        <span className="material-symbols-outlined" aria-hidden="true">
                          picture_as_pdf
                        </span>
                      </div>
                      <div className="ai-pdf-file-info">
                        <strong title={pdfFileName}>{pdfFileName}</strong>
                        <span
                          className={`ai-pdf-file-status ${
                            pdfUploading ? "is-busy" : pdfDocId ? "is-ready" : "is-busy"
                          }`}
                        >
                          {pdfUploading ? (
                            <>
                              <span
                                className="material-symbols-outlined is-spinning"
                                aria-hidden="true"
                              >
                                progress_activity
                              </span>{" "}
                              {pdfStatus || "Uploading…"}
                            </>
                          ) : pdfDocId ? (
                            <>
                              <span className="material-symbols-outlined" aria-hidden="true">
                                check_circle
                              </span>{" "}
                              {pdfStatus || "Ready — ask away"}
                            </>
                          ) : (
                            <>
                              <span className="material-symbols-outlined" aria-hidden="true">
                                warning
                              </span>{" "}
                              {pdfStatus || "Select file to upload"}
                            </>
                          )}
                        </span>
                      </div>
                      <div className="ai-pdf-file-actions">
                        <button
                          type="button"
                          className="ai-pdf-chip ai-pdf-chip-ghost"
                          onClick={() => pdfInputRef.current?.click()}
                          title="Choose a different PDF"
                        >
                          <span className="material-symbols-outlined" aria-hidden="true">
                            refresh
                          </span>{" "}
                          Change
                        </button>
                        <button
                          type="button"
                          className="ai-pdf-chip ai-pdf-chip-danger"
                          onClick={handleClearPdf}
                          title="Remove this PDF"
                        >
                          <span className="material-symbols-outlined" aria-hidden="true">
                            delete
                          </span>{" "}
                          Remove
                        </button>
                      </div>
                    </div>

                    <div className="ai-pdf-suggestions">
                      <span className="ai-pdf-suggestions-label">Try asking</span>
                      <button
                        type="button"
                        className="ai-pdf-chip ai-pdf-chip-solid"
                        onClick={() => void handleSendMessage(`Summarize ${pdfFileName}`)}
                        disabled={pdfUploading || !pdfDocId}
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          description
                        </span>{" "}
                        Summarize this PDF
                      </button>
                      <button
                        type="button"
                        className="ai-pdf-chip ai-pdf-chip-solid"
                        onClick={() =>
                          void handleSendMessage(`What are the key points of ${pdfFileName}?`)
                        }
                        disabled={pdfUploading || !pdfDocId}
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          checklist
                        </span>{" "}
                        Key points
                      </button>
                      <button
                        type="button"
                        className="ai-pdf-chip ai-pdf-chip-solid"
                        onClick={() =>
                          void handleSendMessage(`Give me a brief overview of ${pdfFileName}`)
                        }
                        disabled={pdfUploading || !pdfDocId}
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          info
                        </span>{" "}
                        Quick overview
                      </button>
                    </div>

                    <p className="ai-pdf-hint">
                      <span className="material-symbols-outlined" aria-hidden="true">
                        lightbulb
                      </span>
                      Your questions about the PDF go in the chat box below.
                    </p>

                    {pdfMessages.length > 0 && (
                      <div className="ai-pdf-thread">
                        <div className="ai-pdf-thread-header">
                          <span className="ai-pdf-thread-label">PDF Conversation</span>
                          <button
                            type="button"
                            className="ai-pdf-clear-chat-btn"
                            onClick={handleClearPdfChat}
                          >
                            <span className="material-symbols-outlined" aria-hidden="true">
                              delete_sweep
                            </span>
                            <span>Clear PDF chat</span>
                          </button>
                        </div>

                        {renderMessageList(pdfMessages, true)}

                        {isTyping && (
                          <div className="ai-message-row assistant">
                            <div className="ai-bot-avatar-sm">
                              <AxiomAiIcon size={22} />
                            </div>
                            <div className="ai-message-bubble ai-typing-bubble">
                              <span className="typing-dot"></span>
                              <span className="typing-dot"></span>
                              <span className="typing-dot"></span>
                            </div>
                          </div>
                        )}
                        <div ref={messagesEndRef} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : messages.length === 0 ? (
              <div className="ai-welcome-box ai-welcome-center">
                <AxiomMascot size={40} className="mb-3 mx-auto" />
                {workspaceName && (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container-low border border-outline-subtle/70 mb-2">
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: workspaceColor || "rgb(var(--c-primary))" }}
                      aria-hidden="true"
                    />
                    {workspaceIcon && (
                      <span
                        className="material-symbols-outlined text-[13px] shrink-0"
                        style={{ color: workspaceColor || undefined }}
                        aria-hidden="true"
                      >
                        {workspaceIcon}
                      </span>
                    )}
                    <span className="font-label text-[11px] text-on-surface-variant">
                      {workspaceName}
                    </span>
                  </div>
                )}
                <h3>How can I help?</h3>
                <p>
                  {isSplitView
                    ? "Both split panes are in context. Ask to compare, synthesize, or inspect details."
                    : activeUrl
                      ? "This page is in context. Ask a question or pick a quick action below."
                      : "Ask a question, summarize pages, or work with your PDFs and notes."}
                </p>

                <div className="ai-suggestions">
                  {isSplitView ? (
                    <>
                      <button
                        type="button"
                        className="ai-suggestion-chip"
                        onClick={() =>
                          void handleSendMessage(
                            "Compare the two open pages side by side, highlighting key similarities and differences.",
                          )
                        }
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          compare_arrows
                        </span>
                        <span>Compare both panes</span>
                      </button>
                      <button
                        type="button"
                        className="ai-suggestion-chip"
                        onClick={() =>
                          void handleSendMessage(
                            "Synthesize the key takeaways from both open pages.",
                          )
                        }
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          summarize
                        </span>
                        <span>Synthesize key takeaways</span>
                      </button>
                      <button
                        type="button"
                        className="ai-suggestion-chip"
                        onClick={() =>
                          void handleSendMessage(
                            "Check if there are any contradictions or differences in details between both pages.",
                          )
                        }
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          fact_check
                        </span>
                        <span>Find differences in details</span>
                      </button>
                    </>
                  ) : activeUrl ? (
                    <>
                      <button
                        type="button"
                        className="ai-suggestion-chip"
                        onClick={() =>
                          void handleSendMessage(
                            "Summarize the main points of this page concisely.",
                          )
                        }
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          summarize
                        </span>
                        <span>Summarize this page</span>
                      </button>
                      <button
                        type="button"
                        className="ai-suggestion-chip"
                        onClick={() =>
                          void handleSendMessage(
                            "List the key takeaways and action items from this page.",
                          )
                        }
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          checklist
                        </span>
                        <span>Extract key takeaways</span>
                      </button>
                      <button
                        type="button"
                        className="ai-suggestion-chip"
                        onClick={() =>
                          void handleSendMessage(
                            "Explain the main topic of this page in simple terms.",
                          )
                        }
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          lightbulb
                        </span>
                        <span>Explain simply</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="ai-suggestion-chip"
                        onClick={() => setInput("Explain in simple terms: ")}
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          lightbulb
                        </span>
                        <span>Explain a concept simply</span>
                      </button>
                      <button
                        type="button"
                        className="ai-suggestion-chip"
                        onClick={() => setInput("Help me draft ")}
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          edit_note
                        </span>
                        <span>Help me draft something</span>
                      </button>
                    </>
                  )}
                  {workspaceWebTabCount >= 2 && getWorkspaceContent && (
                    <>
                      <button
                        type="button"
                        className="ai-suggestion-chip"
                        onClick={() =>
                          void handleSendMessage(
                            "Summarize all open tabs in this workspace concisely, grouping key themes and takeaways.",
                            { useWorkspaceContext: true },
                          )
                        }
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          workspaces
                        </span>
                        <span>
                          Summarize {workspaceName || "workspace"} ({workspaceWebTabCount} tabs)
                        </span>
                      </button>
                      <button
                        type="button"
                        className="ai-suggestion-chip"
                        onClick={() =>
                          void handleSendMessage(
                            "Compare and contrast the main points across the open tabs in this workspace.",
                            { useWorkspaceContext: true },
                          )
                        }
                      >
                        <span className="material-symbols-outlined" aria-hidden="true">
                          compare
                        </span>
                        <span>Compare workspace tabs</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="ai-messages-list">
                {renderMessageList(messages, false)}

                {isTyping && (
                  <div className="ai-message-row assistant">
                    <div className="ai-bot-avatar-sm">
                      <AxiomAiIcon size={22} />
                    </div>
                    <div className="ai-message-bubble ai-typing-bubble">
                      <span className="typing-dot"></span>
                      <span className="typing-dot"></span>
                      <span className="typing-dot"></span>
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>

          {activePanel !== "notes" && (
            <>
              {activePanel === "chat" &&
                messages.length > 0 &&
                ((workspaceWebTabCount >= 2 && getWorkspaceContent) || activeUrl) && (
                  <div className="ai-docked-chips" role="group" aria-label="Quick actions">
                    {workspaceWebTabCount >= 2 && getWorkspaceContent ? (
                      <>
                        <button
                          type="button"
                          className="ai-docked-chip tactile-press"
                          disabled={isTyping || isStreaming || pdfUploading}
                          onClick={() =>
                            void handleSendMessage(
                              "Summarize all open tabs in this workspace concisely, grouping key themes and takeaways.",
                              { useWorkspaceContext: true },
                            )
                          }
                        >
                          <span className="material-symbols-outlined" aria-hidden="true">
                            workspaces
                          </span>
                          <span>Summarize workspace</span>
                        </button>
                        <button
                          type="button"
                          className="ai-docked-chip tactile-press"
                          disabled={isTyping || isStreaming || pdfUploading}
                          onClick={() =>
                            void handleSendMessage(
                              "Compare and contrast the main points across the open tabs in this workspace.",
                              { useWorkspaceContext: true },
                            )
                          }
                        >
                          <span className="material-symbols-outlined" aria-hidden="true">
                            compare_arrows
                          </span>
                          <span>Compare open tabs</span>
                        </button>
                      </>
                    ) : activeUrl ? (
                      <>
                        <button
                          type="button"
                          className="ai-docked-chip tactile-press"
                          disabled={isTyping || isStreaming || pdfUploading}
                          onClick={() =>
                            void handleSendMessage(
                              "Summarize the main points of this page concisely.",
                            )
                          }
                        >
                          <span className="material-symbols-outlined" aria-hidden="true">
                            summarize
                          </span>
                          <span>Summarize page</span>
                        </button>
                        <button
                          type="button"
                          className="ai-docked-chip tactile-press"
                          disabled={isTyping || isStreaming || pdfUploading}
                          onClick={() =>
                            void handleSendMessage(
                              "List the key takeaways and action items from this page.",
                            )
                          }
                        >
                          <span className="material-symbols-outlined" aria-hidden="true">
                            checklist
                          </span>
                          <span>Key takeaways</span>
                        </button>
                      </>
                    ) : null}
                  </div>
                )}

              <div className="ai-composer-shell">
                {/* Floating @tab Mentions popover */}
                {popoverMode === "mention" && (
                  <div className="ai-popover" role="listbox" aria-label="Mention open tab">
                    <div className="ai-popover-header">Open tabs</div>
                    <div className="ai-popover-list">
                      {filteredMentionTabs.length === 0 ? (
                        <div className="ai-popover-empty">
                          {workspaceTabs.length === 0
                            ? "No open tabs available to mention."
                            : "No matching tabs."}
                        </div>
                      ) : (
                        filteredMentionTabs.map((tab, i) => (
                          <button
                            key={tab.id}
                            type="button"
                            role="option"
                            aria-selected={i === popoverIndex}
                            className={`ai-popover-item ${i === popoverIndex ? "active" : ""}`}
                            onMouseEnter={() => setPopoverIndex(i)}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              selectMentionTab(tab);
                            }}
                          >
                            <span className="material-symbols-outlined" aria-hidden="true">
                              tab
                            </span>
                            <div className="ai-popover-item-meta">
                              <span className="ai-popover-item-title">{tab.title || tab.url}</span>
                              <span className="ai-popover-item-sub">{tab.url}</span>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {/* Floating / Slash Commands popover */}
                {popoverMode === "slash" && (
                  <div className="ai-popover" role="listbox" aria-label="Slash commands">
                    <div className="ai-popover-header">Commands</div>
                    <div className="ai-popover-list">
                      {filteredSlashCommands.length === 0 ? (
                        <div className="ai-popover-empty">No matching commands.</div>
                      ) : (
                        filteredSlashCommands.map((cmd, i) => (
                          <button
                            key={cmd.id}
                            type="button"
                            role="option"
                            aria-selected={i === popoverIndex}
                            className={`ai-popover-item ${i === popoverIndex ? "active" : ""}`}
                            onMouseEnter={() => setPopoverIndex(i)}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              selectSlashCommand(cmd);
                            }}
                          >
                            <span className="material-symbols-outlined" aria-hidden="true">
                              {cmd.icon}
                            </span>
                            <div className="ai-popover-item-meta">
                              <span className="ai-popover-item-title">{cmd.command}</span>
                              <span className="ai-popover-item-sub">{cmd.description}</span>
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {/* Removable attached @Tab context chips */}
                {attachedTabs.length > 0 && (
                  <div className="ai-attached-chips" aria-label="Attached tab context">
                    {attachedTabs.map((tab) => (
                      <span key={tab.id} className="ai-attached-chip" title={tab.url}>
                        <span className="ai-attached-chip-label">@{tab.title || tab.url}</span>
                        <button
                          type="button"
                          className="ai-attached-chip-remove"
                          onClick={() => removeAttachedTab(tab.id)}
                          aria-label={`Remove ${tab.title || tab.url}`}
                        >
                          <span className="material-symbols-outlined" aria-hidden="true">
                            close
                          </span>
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div className="ai-input-area">
                  <textarea
                    ref={textareaRef}
                    rows={1}
                    className="ai-input-field ai-input-textarea"
                    placeholder={
                      activePanel === "pdf"
                        ? pdfDocId
                          ? "Ask a question about this PDF…"
                          : "Upload a PDF to ask questions…"
                        : chatMode === "web"
                          ? "Search the web…"
                          : `Ask about ${workspaceName ? `${workspaceName} workspace` : "anything"}… (@ tabs, / commands)`
                    }
                    value={input}
                    onChange={handleInputChange}
                    onKeyDown={handleTextareaKeyDown}
                  />

                  <div className="ai-input-actions">
                    <div className="ai-tools-left">
                      {/* Interactive Context Selector Pill */}
                      <div className="ai-context-selector-wrap" ref={contextMenuRef}>
                        <button
                          type="button"
                          className="ai-context-selector-btn"
                          onClick={() => {
                            if (activePanel === "pdf") return;
                            setIsContextMenuOpen((prev) => !prev);
                          }}
                          aria-haspopup="menu"
                          aria-expanded={isContextMenuOpen}
                          title="Choose AI context"
                        >
                          {contextBadgeIcon === "axiom" ? (
                            <AxiomAiIcon size={14} className="shrink-0" />
                          ) : (
                            <span className="material-symbols-outlined" aria-hidden="true">
                              {contextBadgeIcon}
                            </span>
                          )}
                          <span>{contextBadgeLabel}</span>
                          {activePanel !== "pdf" && (
                            <span className="material-symbols-outlined" aria-hidden="true">
                              expand_less
                            </span>
                          )}
                        </button>

                        {isContextMenuOpen && activePanel !== "pdf" && (
                          <div className="ai-context-menu" role="menu">
                            <button
                              type="button"
                              role="menuitem"
                              className={`ai-context-menu-item ${
                                effectiveContextScope === "chat" ? "active" : ""
                              }`}
                              onClick={() => {
                                autoSwitchedWorkspaceRef.current = false;
                                setChatMode("ai");
                                setContextScope("chat");
                                setIsContextMenuOpen(false);
                              }}
                            >
                              <AxiomAiIcon size={15} className="shrink-0" />
                              <span>AI Chat</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className={`ai-context-menu-item ${
                                effectiveContextScope === "page" ? "active" : ""
                              }`}
                              onClick={() => {
                                autoSwitchedWorkspaceRef.current = false;
                                setChatMode("ai");
                                setContextScope("page");
                                setIsContextMenuOpen(false);
                              }}
                            >
                              <span className="material-symbols-outlined" aria-hidden="true">
                                description
                              </span>
                              <span>Current Page</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className={`ai-context-menu-item ${
                                effectiveContextScope === "workspace" ? "active" : ""
                              }`}
                              onClick={() => {
                                autoSwitchedWorkspaceRef.current = false;
                                setChatMode("ai");
                                setContextScope("workspace");
                                setIsContextMenuOpen(false);
                              }}
                            >
                              <span className="material-symbols-outlined" aria-hidden="true">
                                workspaces
                              </span>
                              <span>Workspace Tabs</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className={`ai-context-menu-item ${
                                effectiveContextScope === "web" ? "active" : ""
                              }`}
                              onClick={() => {
                                autoSwitchedWorkspaceRef.current = false;
                                setChatMode("web");
                                setContextScope("web");
                                setIsContextMenuOpen(false);
                              }}
                            >
                              <span className="material-symbols-outlined" aria-hidden="true">
                                public
                              </span>
                              <span>Web Search</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="ai-tools-right">
                      {activePanel === "chat" && (
                        <>
                          <button
                            type="button"
                            className="ai-composer-icon-btn"
                            onClick={openMentionTrigger}
                            title="Mention an open tab"
                            aria-label="Mention an open tab"
                          >
                            @
                          </button>
                          <button
                            type="button"
                            className="ai-composer-icon-btn"
                            onClick={openSlashTrigger}
                            title="Insert slash command"
                            aria-label="Insert slash command"
                          >
                            /
                          </button>
                        </>
                      )}

                      {isTyping || isStreaming ? (
                        <button
                          type="button"
                          className="ai-stop-btn"
                          onClick={() => stopActiveGeneration(true)}
                          title="Stop generating"
                        >
                          <span className="material-symbols-outlined" aria-hidden="true">
                            stop_circle
                          </span>
                          <span>Stop</span>
                        </button>
                      ) : (
                        <button
                          className={`ai-send-btn ${input.trim() ? "can-send" : ""}`}
                          type="button"
                          title="Send message"
                          onClick={() => void handleSendMessage()}
                          disabled={!input.trim() || pdfUploading}
                        >
                          <span className="material-symbols-outlined" aria-hidden="true">
                            arrow_upward
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </aside>

      <ConfirmDialog
        isOpen={noteToDeleteId !== null}
        title="Delete note?"
        description={
          notePendingDelete
            ? `This will permanently remove "${notePendingDelete.title}".`
            : "This action cannot be undone."
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        onCancel={() => setNoteToDeleteId(null)}
        onConfirm={() => {
          const id = noteToDeleteId;
          setNoteToDeleteId(null);
          if (id) {
            void handleDeleteNote(id);
          }
        }}
      />

      <ConfirmDialog
        isOpen={confirmClearChatOpen}
        title="Clear chat?"
        description="This will remove all messages in the current conversation. This action cannot be undone."
        confirmLabel="Clear"
        cancelLabel="Cancel"
        destructive
        onCancel={() => setConfirmClearChatOpen(false)}
        onConfirm={() => {
          setConfirmClearChatOpen(false);
          handleClearChat();
        }}
      />

      <ConfirmDialog
        isOpen={threadToDelete !== null}
        title="Delete thread?"
        description={
          threadToDelete
            ? `This will permanently delete "${threadToDelete.title}" and all its messages.`
            : "This action cannot be undone."
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        destructive
        onCancel={() => setThreadToDelete(null)}
        onConfirm={() => {
          const target = threadToDelete;
          setThreadToDelete(null);
          if (target) {
            handleDeleteThread(target.id);
          }
        }}
      />
    </>
  );
}

export default AIChat;
