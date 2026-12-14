/**
 * useChatHistory — ChatGPT-style conversation persistence hook.
 *
 * Talks to the backend persistence API (`/conversations` and `/notes`)
 * so chat history survives across app restarts and can be browsed in a
 * history sidebar, just like ChatGPT's left rail.
 *
 * The hook owns:
 *   - the list of saved conversations (loaded once on open, refreshed
 *     after create/delete),
 *   - the active conversation id + a helper to start a new chat,
 *   - `persistMessage(...)` — called by AIChat after each user/assistant
 *     turn so the backend holds the full transcript. The first user
 *     message also sets the conversation title (auto-derived, ChatGPT
 *     style).
 *   - `saveAsNote(...)` — turn an assistant answer into a saved note.
 *
 * All calls are best-effort: a failed persist does NOT block the chat or
 * throw into the UI. Chat still works fully offline; persistence is an
 * enhancement. Errors are surfaced via `lastError` for optional display.
 */
import { useCallback, useEffect, useState } from "react";

const API_URL = "http://localhost:8000";

export interface ConversationSummary {
  id: string;
  title: string;
  created_at: number;
  updated_at: number;
}

export interface StoredMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  mode?: string | null;
  page_url?: string | null;
  page_title?: string | null;
  doc_id?: string | null;
  citations: { number: number; title: string; url: string }[];
  created_at: number;
  ordinal: number;
}

export interface ConversationDetail extends ConversationSummary {
  messages: StoredMessage[];
}

interface UseChatHistoryResult {
  /** All saved conversations, newest-updated first. Empty until loaded. */
  conversations: ConversationSummary[];
  /** The active conversation id, or null for a fresh unsaved chat. */
  activeConversationId: string | null;
  /** True while the conversation list is loading. */
  loading: boolean;
  /** Last persistence error, if any (cleared on next success). */
  lastError: string | null;
  /** Start a brand-new chat (clears activeConversationId). */
  startNewChat: () => void;
  /** Open an existing conversation by id (loads its messages). */
  openConversation: (id: string) => Promise<ConversationDetail | null>;
  /** Delete a conversation; refreshes the list. */
  deleteConversation: (id: string) => Promise<void>;
  /**
   * Persist a message to the active conversation. If no active
   * conversation exists yet, creates one first (and auto-titles it from
   * the first user message). Returns the conversation id used.
   */
  persistMessage: (msg: {
    role: "user" | "assistant";
    content: string;
    mode?: string;
    page_url?: string;
    page_title?: string;
    doc_id?: string;
    citations?: { number: number; title: string; url: string }[];
  }) => Promise<string | null>;
  /** Save an assistant answer as a note. Returns the note id or null. */
  saveAsNote: (args: {
    title: string;
    body: string;
    source_url?: string;
    source_title?: string;
  }) => Promise<string | null>;
  /** Rename the active conversation. */
  renameActive: (title: string) => Promise<void>;
}

/** Truncate a title from a user message (ChatGPT-style first-line title). */
function deriveTitle(text: string): string {
  const clean = text.trim().replace(/\s+/g, " ");
  if (!clean) return "New chat";
  return clean.length > 48 ? clean.slice(0, 48) + "…" : clean;
}

export function useChatHistory(isOpen: boolean): UseChatHistoryResult {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);

  // Load the conversation list when the panel opens. Reloading on every
  // open is cheap (a single GET) and keeps the list fresh if the user
  // created chats from another window.
  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/conversations`);
      if (!res.ok) throw new Error(`list failed: ${res.status}`);
      const data = (await res.json()) as ConversationSummary[];
      setConversations(data);
      setLastError(null);
    } catch (e) {
      setLastError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) void refresh();
  }, [isOpen, refresh]);

  const startNewChat = useCallback(() => {
    setActiveConversationId(null);
  }, []);

  const openConversation = useCallback(async (id: string): Promise<ConversationDetail | null> => {
    try {
      const res = await fetch(`${API_URL}/conversations/${id}`);
      if (!res.ok) throw new Error(`open failed: ${res.status}`);
      const detail = (await res.json()) as ConversationDetail;
      setActiveConversationId(id);
      setLastError(null);
      return detail;
    } catch (e) {
      setLastError(e instanceof Error ? e.message : String(e));
      return null;
    }
  }, []);

  const deleteConversation = useCallback(async (id: string): Promise<void> => {
    try {
      const res = await fetch(`${API_URL}/conversations/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(`delete failed: ${res.status}`);
      if (activeConversationId === id) setActiveConversationId(null);
      await refresh();
      setLastError(null);
    } catch (e) {
      setLastError(e instanceof Error ? e.message : String(e));
    }
  }, [activeConversationId, refresh]);

  const persistMessage = useCallback<UseChatHistoryResult["persistMessage"]>(
    async (msg) => {
      try {
        let convoId = activeConversationId;
        // Lazily create a conversation on the first persisted message.
        if (!convoId) {
          const title = msg.role === "user" ? deriveTitle(msg.content) : "New chat";
          const cres = await fetch(`${API_URL}/conversations`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title }),
          });
          if (!cres.ok) throw new Error(`create convo failed: ${cres.status}`);
          const cdata = (await cres.json()) as ConversationSummary;
          convoId = cdata.id;
          setActiveConversationId(convoId);
          // Prepend to the sidebar list immediately for responsiveness.
          setConversations((prev) => [cdata, ...prev]);
        }
        const mres = await fetch(`${API_URL}/conversations/${convoId}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            role: msg.role,
            content: msg.content,
            mode: msg.mode ?? null,
            page_url: msg.page_url ?? null,
            page_title: msg.page_title ?? null,
            doc_id: msg.doc_id ?? null,
            citations: msg.citations ?? null,
          }),
        });
        if (!mres.ok) throw new Error(`persist message failed: ${mres.status}`);
        setLastError(null);
        return convoId;
      } catch (e) {
        setLastError(e instanceof Error ? e.message : String(e));
        return null;
      }
    },
    [activeConversationId],
  );

  const saveAsNote = useCallback<UseChatHistoryResult["saveAsNote"]>(async (args) => {
    try {
      const res = await fetch(`${API_URL}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(args),
      });
      if (!res.ok) throw new Error(`save note failed: ${res.status}`);
      const data = (await res.json()) as { id: string };
      setLastError(null);
      return data.id;
    } catch (e) {
      setLastError(e instanceof Error ? e.message : String(e));
      return null;
    }
  }, []);

  const renameActive = useCallback(async (title: string): Promise<void> => {
    if (!activeConversationId) return;
    try {
      const res = await fetch(`${API_URL}/conversations/${activeConversationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      if (!res.ok) throw new Error(`rename failed: ${res.status}`);
      setConversations((prev) =>
        prev.map((c) => (c.id === activeConversationId ? { ...c, title } : c)),
      );
      setLastError(null);
    } catch (e) {
      setLastError(e instanceof Error ? e.message : String(e));
    }
  }, [activeConversationId]);

  return {
    conversations,
    activeConversationId,
    loading,
    lastError,
    startNewChat,
    openConversation,
    deleteConversation,
    persistMessage,
    saveAsNote,
    renameActive,
  };
}
