

import { useEffect, useRef, useState } from "react";
import { renderMarkdown } from "./markdown";
import "./AIChat.css";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  time: string;
  citations?: { number: number; title: string; url: string }[];
  complete?: boolean;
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

  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sidebarWidth, setSidebarWidth] = useState(360);
  const [chatMode, setChatMode] = useState<"web" | "ai">("ai");
  const isResizing = useRef(false);

  const [activePanel, setActivePanel] = useState<"chat" | "notes">("chat");
  const [noteInput, setNoteInput] = useState("");
  const [notes, setNotes] = useState<NoteItem[]>(() => {
    try {
      const saved = localStorage.getItem("axiom_ai_notes");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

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
    setIsTyping(true);

    let pageContent: string | null = null;
    const isPageMode = !!(activeUrl && getPageContent);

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

    try {
      const response = await fetch(`${API_URL}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: text,
          page_url: activeUrl || null,
          page_title: activeTitle || null,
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
                <div className="ai-title">Axiom AI Copilot</div>
                <div className="ai-subtitle">
                  {activeUrl ? "Page context active" : ""}
                </div>
              </div>
            </div>

            <div className="ai-header-controls">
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
            {messages.length === 0 ? (
              <div className="ai-welcome-box">
                <div className="ai-sparkle-icon">
                  <i className="fa-solid fa-wand-magic-sparkles"></i>
                </div>
                <h3>How can I help you?</h3>

                {activeTitle && (
                  <div className="ai-active-tab-card">
                    <i className="fa-solid fa-compass"></i>
                    <div>
                      <span>Current Page:</span>
                      <strong>{activeTitle}</strong>
                    </div>
                  </div>
                )}

                {!activeUrl && (
                  <div className="ai-mode-toggle">
                    <button
                      className={`ai-mode-btn ${activePanel === "chat" && chatMode === "ai" ? "active" : ""}`}
                      onClick={() => {
                        setActivePanel("chat");
                        setChatMode("ai");
                      }}
                      type="button"
                    >
                      <i className="fa-solid fa-robot"></i> AI Chat
                    </button>
                    <button
                      className={`ai-mode-btn ${activePanel === "chat" && chatMode === "web" ? "active" : ""}`}
                      onClick={() => {
                        setActivePanel("chat");
                        setChatMode("web");
                      }}
                      type="button"
                    >
                      <i className="fa-solid fa-globe"></i> Web Search
                    </button>
                    <button
                      className={`ai-mode-btn ai-notes-toggle-btn ${activePanel === "notes" ? "active" : ""}`}
                      onClick={() => setActivePanel((prev) => (prev === "notes" ? "chat" : "notes"))}
                      type="button"
                    >
                      <i className="fa-regular fa-note-sticky"></i> Notes ({notes.length})
                    </button>
                  </div>
                )}

                {activePanel === "notes" ? (
                  <div className="ai-notes-box">
                    <div className="ai-notes-header">
                      <span>Quick Notes</span>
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
                ) : (
                  <div className="ai-suggestions">
                    {activeUrl && (
                      <button
                        className="ai-suggestion-chip"
                        onClick={() => handleSendMessage("Summarize this page for me")}
                      >
                        <i className="fa-regular fa-file-lines"></i> Summarize this page
                      </button>
                    )}
                    {activeUrl && (
                      <button
                        className="ai-suggestion-chip"
                        onClick={() => handleSendMessage("Explain the key concepts on this page")}
                      >
                        <i className="fa-regular fa-lightbulb"></i> Explain this page
                      </button>
                    )}
                    {!activeUrl && chatMode === "ai" && (
                      <button
                        className="ai-suggestion-chip"
                        onClick={() => handleSendMessage("Hello! What can you do?")}
                      >
                        <i className="fa-regular fa-comment"></i> Start a conversation
                      </button>
                    )}
                    {!activeUrl && chatMode === "web" && (
                      <button
                        className="ai-suggestion-chip"
                        onClick={() => handleSendMessage("What is the capital of France?")}
                      >
                        <i className="fa-solid fa-magnifying-glass"></i> Try a web search
                      </button>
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
                        {m.role === "assistant" ? (
                          renderMarkdown(m.text)
                        ) : (
                          m.text
                        )}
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
                              <span className="ai-citation-num">[{c.number}]</span>{" "}
                              {c.title}
                            </a>
                          ))}
                        </div>
                      )}
                      <span className="ai-message-time">{m.time}</span>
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
                      <span className="typing-dot"></span>cd
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>

          <div className="ai-input-area">
            <input
              type="text"
              placeholder={
                activeUrl
                  ? "Ask about this page..."
                  : chatMode === "ai"
                    ? "Ask me anything..."
                    : "Search the web..."
              }
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSendMessage();
                }
              }}
            />

            <div className="ai-input-actions">
              <div className="ai-tools-left">
                <span className="ai-model-pill">
                  {activeUrl ? "Page" : activePanel === "notes" ? "Notes" : chatMode === "ai" ? "AI Chat" : "Web Search"}
                </span>
              </div>
              <button
                className={`ai-send-btn ${input.trim() ? "can-send" : ""}`}
                type="button"
                title="Send message"
                onClick={() => void handleSendMessage()}
                disabled={!input.trim() || isTyping}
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