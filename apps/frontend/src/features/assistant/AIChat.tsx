
import { useEffect, useRef, useState } from "react";
import { renderMarkdown } from "./markdown";
import { useChatHistory } from "./useChatHistory";
import "./AIChat.css";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  time: string;
  citations?: { number: number; title: string; url: string }[];
  complete?: boolean;
  /** True after this assistant answer was saved as a note. */
  saved?: boolean;
}

interface AIChatProps {
  isOpen: boolean;
  onClose: () => void;
  onOpen: () => void;
  activeUrl?: string;
  activeTitle?: string;
  getPageContent?: () => Promise<string>;
}

type NoteItem = {
  id: string;
  text: string;
  createdAt: string;
};

const API_URL = "http://localhost:8000";

export function AIChat({ isOpen, onClose, onOpen, activeUrl, activeTitle, getPageContent }: AIChatProps) {
  const fabRef = useRef<HTMLButtonElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const eyeLeftRef = useRef<HTMLSpanElement>(null);
  const eyeRightRef = useRef<HTMLSpanElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sidebarWidth, setSidebarWidth] = useState(360);
  const [chatMode, setChatMode] = useState<"web" | "ai">("ai");
  const isResizing = useRef(false);

  const [activePanel, setActivePanel] = useState<"chat" | "notes" | "pdf">("chat");
  const [noteInput, setNoteInput] = useState("");
  const [notes, setNotes] = useState<NoteItem[]>(() => {
    try {
      const saved = localStorage.getItem("axiom_ai_notes");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [pdfFileName, setPdfFileName] = useState("");
  const [pdfText, setPdfText] = useState("");
  const [pdfStatus, setPdfStatus] = useState("");

  useEffect(() => {
    try {
      localStorage.setItem("axiom_ai_notes", JSON.stringify(notes));
    } catch {
      // ignore storage errors
    }
  }, [notes]);

  const handleAddNote = () => {
    const trimmed = noteInput.trim();
    if (!trimmed) return;
    const newNote: NoteItem = {
      id: `${Date.now()}`,
      text: trimmed,
      createdAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };
    setNotes((prev) => [newNote, ...prev]);
    setNoteInput("");
  };

  const handleDeleteNote = (id: string) => {
    setNotes((prev) => prev.filter((note) => note.id !== id));
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setPdfFileName(file.name);
    setPdfStatus("Reading file...");

    try {
      const rawText = await file.text();
      const cleaned = rawText
        .replace(/[^\x20-\x7E\u0600-\u06FF\s]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      setPdfText(cleaned ? cleaned.slice(0, 12000) : "");
      setPdfStatus(cleaned ? "PDF attached and ready" : "PDF attached");
    } catch {
      setPdfText("");
      setPdfStatus("Could not read file text locally");
    }
  };

  const handleClearPdf = () => {
    setPdfFileName("");
    setPdfText("");
    setPdfStatus("");
    if (pdfInputRef.current) {
      pdfInputRef.current.value = "";
    }
  };

  const contextBadgeLabel = pdfFileName
    ? "PDF chat"
    : activePanel === "pdf"
      ? "PDF chat"
      : activeUrl
        ? "Page chat"
        : "AI chat";

  useEffect(() => {
    if (isOpen) return;

    const track = (x: number, y: number) => {
      const fab = fabRef.current;
      const head = headRef.current;
      if (!fab || !head) return;

      const rect = fab.getBoundingClientRect();
      const dx = x - (rect.left + rect.width / 2);
      const dy = y - (rect.top + rect.height / 2);
      const distance = Math.hypot(dx, dy) || 1;
      const ux = dx / distance;
      const uy = dy / distance;
      const amount = Math.min(1, distance / 320);

      head.style.transform = `perspective(200px) rotateY(${ux * amount * 24}deg) rotateX(${-uy * amount * 20}deg)`;
      const eyeOffset = `${ux * 3.5}px, ${uy * 2.8}px`;
      if (eyeLeftRef.current) eyeLeftRef.current.style.transform = `translate(${eyeOffset})`;
      if (eyeRightRef.current) eyeRightRef.current.style.transform = `translate(${eyeOffset})`;
    };

    const onMouseMove = (e: MouseEvent) => track(e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (t) track(t.clientX, t.clientY);
    };

    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("touchmove", onTouchMove, { passive: true });
    return () => {
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("touchmove", onTouchMove);
    };
  }, [isOpen]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isTyping]);

  useEffect(() => {
    if (!isOpen) return;
    const onMouseMove = (e: MouseEvent) => {
      if (!isResizing.current) return;
      const newWidth = window.innerWidth - e.clientX;
      setSidebarWidth(Math.max(280, Math.min(600, newWidth)));
    };
    const onMouseUp = () => {
      isResizing.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
    return () => {
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
    };
  }, [isOpen]);

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    isResizing.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  };

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend ?? input).trim();
    if (!text || isTyping) return;

    const userMsg: ChatMessage = {
      id: `usr-${Date.now()}`,
      role: "user",
      text,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setActivePanel("chat");
    setIsTyping(true);

    let pageContent: string | null = null;
    // isPageMode was declared above (used by the persistMessage call).

    if (isPageMode) {
      try {
        const raw = await getPageContent();
        if (raw && raw.trim().length > 50) {
          pageContent = raw.length > 8000 ? raw.substring(0, 8000) : raw;
        }
      } catch {
        pageContent = null;
      }
    }

    if (pdfText) {
      const pdfBlock = `\n\n[PDF: ${pdfFileName || "document.pdf"}]\n${pdfText}`;
      pageContent = pageContent ? `${pageContent}${pdfBlock}` : pdfBlock;
    }

    try {
      const response = await fetch(`${API_URL}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: text,
          page_url: activeUrl || null,
          page_title: activeTitle || (pdfFileName ? `PDF: ${pdfFileName}` : null),
          page_content: pageContent,
          mode: isPageMode ? "page" : chatMode,
        }),
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.detail || `Server error ${response.status}`);
      }

      const data = await response.json();

      const fullText = data.answer || "I couldn't find an answer to that.";
      const botMsg: ChatMessage = {
        id: `bot-${Date.now()}`,
        role: "assistant",
        text: fullText,
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        citations: data.citations || [],
      };

      setMessages((prev) => [...prev, { ...botMsg, text: "", complete: false }]);
      setIsTyping(false);

      const charsPerFrame = Math.max(1, Math.ceil(fullText.length / 150));
      let charIndex = 0;
      const typeInterval = setInterval(() => {
        charIndex = Math.min(charIndex + charsPerFrame, fullText.length);
        const partial = fullText.substring(0, charIndex);
        const isComplete = charIndex >= fullText.length;
        setMessages((prev) =>
          prev.map((m) => (m.id === botMsg.id ? { ...m, text: partial, complete: isComplete } : m)),
        );
        if (isComplete) {
          clearInterval(typeInterval);
          // Persist the completed assistant answer to the conversation.
          void history.persistMessage({
            role: "assistant",
            content: fullText,
            mode: isPageMode ? "page" : chatMode,
            page_url: activeUrl || undefined,
            page_title: activeTitle || undefined,
            citations: data.citations || undefined,
          });
        }
      }, 16);
    } catch (err) {
      const errMsg =
        err instanceof TypeError && err.message.includes("fetch")
          ? "Cannot connect to the AI backend. Make sure it's running:\n\n    cd backend/api\n    uvicorn main:app --port 8000"
          : `Error: ${err instanceof Error ? err.message : String(err)}`;

      const botMsg: ChatMessage = {
        id: `bot-err-${Date.now()}`,
        role: "assistant",
        text: errMsg,
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };

      setMessages((prev) => [...prev, botMsg]);
    } finally {
      setIsTyping(false);
    }
  };

  /** Open a saved conversation and load its messages into the chat view. */
  const handleOpenConversation = async (id: string) => {
    const detail = await history.openConversation(id);
    if (!detail) return;
    setMessages(
      detail.messages.map((m) => ({
        id: m.id,
        role: m.role,
        text: m.content,
        time: new Date(m.created_at * 1000).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
        citations: m.citations ?? undefined,
        complete: true,
        saved: true,
      })),
    );
    setShowHistory(false);
  };

  /** Save an assistant answer as a note; flip the message's saved flag. */
  const handleSaveAsNote = async (msgId: string, text: string) => {
    const noteId = await history.saveAsNote({
      title: text.split("\n")[0].slice(0, 80) || "Saved answer",
      body: text,
      source_url: activeUrl,
      source_title: activeTitle,
    });
    if (noteId) {
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, saved: true } : m)),
      );
    }
  };

  return (
    <>
      {!isOpen && (
        <button
          ref={fabRef}
          className="ai-mascot-fab"
          onClick={onOpen}
          type="button"
          aria-label="Open Axiom AI Copilot"
          title="Open Axiom AI Copilot"
        >
          <div className="ai-mascot-figure">
            <div className="ai-bot-antenna">
              <span className="antenna-stem"></span>
              <span className="antenna-beacon"></span>
            </div>

            <div className="ai-bot-head" ref={headRef}>
              <span className="bot-ear bot-ear-left"></span>
              <span className="bot-ear bot-ear-right"></span>

              <div className="bot-visor">
                <div className="visor-reflection"></div>
                <div className="bot-eyes-wrapper">
                  <span className="bot-eye bot-eye-left" ref={eyeLeftRef}>
                    <i className="eye-pupil"></i>
                  </span>
                  <span className="bot-eye bot-eye-right" ref={eyeRightRef}>
                    <i className="eye-pupil"></i>
                  </span>
                </div>
                <div className="bot-mouth"></div>
              </div>
            </div>
          </div>
        </button>
      )}

      <aside
        className={`ai-sidebar ${isOpen ? "" : "closed"}`}
        aria-hidden={!isOpen}
        style={isOpen ? { width: `${sidebarWidth}px` } : undefined}
      >
        {isOpen && (
          <div
            className="ai-sidebar-resize-handle"
            onMouseDown={startResize}
            title="Drag to resize"
          />
        )}
        <div className="ai-sidebar-inner">
          <div className="ai-header">
            <div className="ai-title-wrap">
              <div className="ai-title-meta">
                <div className="ai-title">AI Assistant</div>
                <div className="ai-subtitle">
                  {activeUrl ? "Page context active" : pdfFileName ? pdfFileName : ""}
                </div>
              </div>
            </div>

            <div className="ai-header-controls">
              <button
                className="ai-ctrl-btn"
                title="New chat"
                type="button"
                onClick={() => {
                  setMessages([]);
                  history.startNewChat();
                  setShowHistory(false);
                }}
              >
                <i className="fa-solid fa-pen-to-square"></i>
              </button>
              <button
                className={`ai-ctrl-btn ${showHistory ? "active" : ""}`}
                title="Chat history"
                type="button"
                onClick={() => setShowHistory((s) => !s)}
              >
                <i className="fa-solid fa-clock-rotate-left"></i>
              </button>
              {messages.length > 0 && (
                <button
                  className="ai-ctrl-btn"
                  title="Clear chat"
                  type="button"
                  onClick={() => setMessages([])}
                >
                  <i className="fa-solid fa-rotate-left"></i>
                </button>
              )}
              <button
                className="ai-ctrl-btn"
                title="Close AI Assistant"
                type="button"
                onClick={onClose}
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>
          </div>

          <div className="ai-content-body">
            {!activeUrl && (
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
                  onClick={() => setActivePanel((prev) => (prev === "notes" ? "chat" : "notes"))}
                  type="button"
                >
                  Notes
                </button>
                <button
                  className={`ai-mode-btn ${activePanel === "pdf" ? "active" : ""}`}
                  onClick={() => setActivePanel((prev) => (prev === "pdf" ? "chat" : "pdf"))}
                  type="button"
                >
                  PDF
                </button>
              </div>
            )}

            {messages.length === 0 ? (
              <div className="ai-welcome-box">
                <div className="ai-sparkle-icon">
                  <i className="fa-solid fa-sparkles"></i>
                </div>
                <h3>How can I help you today?</h3>
                <p>Ask a question, get information, write, summarize, or work with your PDFs and notes.</p>

                {activeTitle && (
                  <div className="ai-active-tab-card">
                    <i className="fa-solid fa-compass"></i>
                    <div>
                      <span>Current Page:</span>
                      <strong>{activeTitle}</strong>
                    </div>
                  </div>
                )}

                {activePanel === "notes" ? (
                  <div className="ai-notes-box">
                    <div className="ai-notes-header">
                      <span>Notes ({notes.length})</span>
                      <button type="button" onClick={() => setActivePanel("chat")}>
                        Close
                      </button>
                    </div>

                    <div className="ai-notes-form">
                      <input
                        type="text"
                        value={noteInput}
                        onChange={(e) => setNoteInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleAddNote();
                          }
                        }}
                        placeholder="Write a note..."
                      />
                      <button type="button" onClick={handleAddNote}>
                        Save
                      </button>
                    </div>

                    <ul className="ai-notes-list">
                      {notes.length === 0 ? (
                        <li className="ai-notes-empty">No notes saved yet.</li>
                      ) : (
                        notes.map((note) => (
                          <li key={note.id} className="ai-notes-item">
                            <div>
                              <p>{note.text}</p>
                              <small>{note.createdAt}</small>
                            </div>
                            <button type="button" onClick={() => handleDeleteNote(note.id)}>
                              Delete
                            </button>
                          </li>
                        ))
                      )}
                    </ul>
                  </div>
                ) : activePanel === "pdf" ? (
                  <div className="ai-pdf-card">
                    <input
                      ref={pdfInputRef}
                      type="file"
                      accept="application/pdf,.pdf"
                      onChange={handlePdfUpload}
                      style={{ display: "none" }}
                    />
                    <button
                      type="button"
                      className="ai-pdf-upload-btn"
                      onClick={() => pdfInputRef.current?.click()}
                    >
                      {pdfFileName ? "Change PDF" : "Upload PDF"}
                    </button>

                    {pdfFileName && (
                      <div className="ai-pdf-meta">
                        <strong>{pdfFileName}</strong>
                        {pdfStatus ? ` — ${pdfStatus}` : ""}
                      </div>
                    )}

                    {pdfFileName && (
                      <div className="ai-suggestions">
                        <button
                          type="button"
                          className="ai-suggestion-chip"
                          onClick={() => handleSendMessage(`Summarize ${pdfFileName}`)}
                        >
                          Summarize this PDF
                        </button>
                        <button
                          type="button"
                          className="ai-suggestion-chip"
                          onClick={handleClearPdf}
                        >
                          Remove PDF
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="ai-suggestions">
                    {activeUrl && (
                      <button
                        type="button"
                        className="ai-suggestion-chip"
                        onClick={() => handleSendMessage("Summarize this page")}
                      >
                        <i className="fa-regular fa-file-lines"></i> Summarize this page
                      </button>
                    )}
                    {!activeUrl && (
                      <>
                        <button
                          type="button"
                          className="ai-suggestion-chip"
                          onClick={() => handleSendMessage("Help me write something")}
                        >
                          <i className="fa-solid fa-pen"></i> Help me write something
                        </button>
                        <button
                          type="button"
                          className="ai-suggestion-chip"
                          onClick={() => handleSendMessage("Explain this topic")}
                        >
                          <i className="fa-regular fa-lightbulb"></i> Explain this topic
                        </button>
                        <button
                          type="button"
                          className="ai-suggestion-chip"
                          onClick={() => {
                            setChatMode("web");
                            void handleSendMessage("Find information online");
                          }}
                        >
                          <i className="fa-solid fa-magnifying-glass"></i> Find information online
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="ai-messages-list">
                {messages.map((m) => (
                  <div key={m.id} className={`ai-message-row ${m.role}`}>
                    {m.role === "assistant" && (
                      <div className="ai-bot-avatar-sm">
                        <i className="fa-solid fa-robot"></i>
                      </div>
                    )}
                    <div className="ai-message-bubble">
                      <div className={`ai-message-text ${m.complete ? "complete" : ""}`}>
                        {m.role === "assistant" ? renderMarkdown(m.text) : m.text}
                      </div>
                      {m.citations && m.citations.length > 0 && (
                        <div className="ai-citations">
                          <div className="ai-citations-label">Sources:</div>
                          {m.citations.map((c) => (
                            <a
                              key={c.number}
                              href={c.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="ai-citation-link"
                              title={c.url}
                            >
                              <span className="ai-citation-num">[{c.number}]</span> {c.title}
                            </a>
                          ))}
                        </div>
                      )}
                      <div className="ai-message-footer">
                        <span className="ai-message-time">{m.time}</span>
                        {m.role === "assistant" && m.complete && m.text && (
                          <button
                            className={`ai-msg-action ${m.saved ? "saved" : ""}`}
                            title={m.saved ? "Saved as note" : "Save as note"}
                            type="button"
                            disabled={m.saved}
                            onClick={() => void handleSaveAsNote(m.id, m.text)}
                          >
                            <i className={m.saved ? "fa-solid fa-bookmark" : "fa-regular fa-bookmark"}></i>
                            <span>{m.saved ? "Saved" : "Save"}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}

                {isTyping && (
                  <div className="ai-message-row assistant">
                    <div className="ai-bot-avatar-sm">
                      <i className="fa-solid fa-robot"></i>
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

          <div
            className="ai-input-area"
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "10px",
              padding: "10px 12px",
              borderRadius: "16px",
              backgroundColor: "#ffffff",
              border: "1px solid rgba(15, 23, 42, 0.14)",
              boxShadow: "0 4px 14px rgba(15, 23, 42, 0.05)",
              flexShrink: 0,
            }}
          >
            <input
              type="text"
              placeholder={
                activeUrl
                  ? "Ask a question..."
                  : chatMode === "web"
                    ? "Search the web..."
                    : "Ask a question..."
              }
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSendMessage();
                }
              }}
              style={{
                width: "100%",
                border: "none",
                outline: "none",
                background: "transparent",
                fontSize: "13px",
                padding: "2px 0",
              }}
            />

            <div
              className="ai-input-actions"
              style={{
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "8px",
                width: "100%",
              }}
            >
              <div
                className="ai-tools-left"
                style={{
                  display: "flex",
                  flexDirection: "row",
                  alignItems: "center",
                  gap: "8px",
                }}
              >
                <span
                  className="ai-model-pill"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    fontSize: "11px",
                    fontWeight: 600,
                    padding: "4px 9px",
                    borderRadius: "8px",
                    backgroundColor: "rgba(124, 92, 252, 0.12)",
                    color: "#7c5cfc",
                    whiteSpace: "nowrap",
                  }}
                >
                  {contextBadgeLabel}
                </span>
                <button
                  type="button"
                  className={`ai-bottom-web-search-btn ${chatMode === "web" ? "active" : ""}`}
                  onClick={() => setChatMode((prev) => (prev === "web" ? "ai" : "web"))}
                  title="Toggle Web search"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                    padding: "4px 10px",
                    borderRadius: "8px",
                    fontSize: "11px",
                    fontWeight: 600,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                    border: chatMode === "web" ? "1px solid #7c5cfc" : "1px solid rgba(15, 23, 42, 0.12)",
                    backgroundColor: chatMode === "web" ? "#7c5cfc" : "#f8fafc",
                    color: chatMode === "web" ? "#ffffff" : "#475569",
                  }}
                >
                  <i className="fa-solid fa-globe"></i> Web search
                </button>
              </div>
              <button
                className={`ai-send-btn ${input.trim() ? "can-send" : ""}`}
                type="button"
                title="Send message"
                onClick={() => void handleSendMessage()}
                disabled={!input.trim() || isTyping}
                style={{
                  display: "grid",
                  placeItems: "center",
                  width: "30px",
                  height: "30px",
                  borderRadius: "50%",
                  border: "none",
                  flexShrink: 0,
                  cursor: input.trim() && !isTyping ? "pointer" : "default",
                  backgroundColor: input.trim() ? "#7c5cfc" : "#e2e8f0",
                  color: input.trim() ? "#ffffff" : "#94a3b8",
                }}
              >
                <i className="fa-solid fa-arrow-up"></i>
              </button>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

export default AIChat;