import { useEffect, useRef, useState } from "react";
import { AlertCircle, BookOpen, MessageSquare, Send, ShieldCheck, X } from "lucide-react";
import { askHelp } from "../api/client";
import type { HelpBriefContext } from "../types/api";
import Orb from "./Orb";

const HELP_ORB_COLORS = ["#9c43fe", "#4cc2e9", "#101499"];

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  grounded?: boolean;
  sources?: string[];
  isError?: boolean;
}

const STARTER_QUESTIONS = [
  "Where do I paste the client's request?",
  "What is the difference between Unclear and Missing?",
  "Why wasn't a detail marked Confirmed?",
  "What should I ask the client for this brief?",
  "How do I export a PDF or DOCX brief?",
];

interface HelpWidgetProps {
  currentView?: string;
  briefContext?: HelpBriefContext;
  externalPrompt?: { id: number; text: string } | null;
  onHelpAnswered?: () => void;
}

export default function HelpWidget({
  currentView = "dashboard",
  briefContext,
  externalPrompt,
  onHelpAnswered,
}: HelpWidgetProps) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [serviceError, setServiceError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Hi! I'm BriefReady Assistant. Ask me how any workflow step works, or ask what needs clarification in your currently open brief.",
      grounded: true,
      sources: [],
    },
  ]);

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const lastTriggerRef = useRef<number | null>(null);

  useEffect(() => {
    if (open) {
      listEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, loading, open]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const submitQuestion = async (rawQuestion: string) => {
    const trimmed = rawQuestion.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setQuestion("");
    setServiceError(null);
    setLoading(true);

    try {
      const res = await askHelp(trimmed, currentView, briefContext);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: res.answer,
          grounded: res.grounded,
          sources: res.sources,
        },
      ]);
      onHelpAnswered?.();
    } catch (err) {
      const detail =
        err instanceof Error
          ? err.message
          : "BriefReady Assistant is currently unavailable. Please verify your connection and try again.";
      setServiceError(detail);
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          text: detail,
          grounded: false,
          sources: [],
          isError: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!externalPrompt || externalPrompt.id === lastTriggerRef.current) return;
    lastTriggerRef.current = externalPrompt.id;
    setOpen(true);
    void submitQuestion(externalPrompt.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalPrompt]);

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end">
      {open && (
        <div
          role="dialog"
          aria-label="BriefReady Assistant"
          className="mb-3 flex h-[500px] max-h-[78vh] w-[calc(100vw-2.5rem)] flex-col overflow-hidden rounded-2xl border border-[#9478FF]/40 bg-[#111111] shadow-2xl shadow-black/80 transition-all duration-200 sm:w-[400px]"
        >
          {/* Header */}
          <div className="flex items-start justify-between border-b border-white/[0.08] bg-[#151515] px-4 py-3.5 text-white">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#9478FF]/20 text-[#c8b9ff]">
                  <MessageSquare className="h-3.5 w-3.5" />
                </span>
                <span>BriefReady Assistant</span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-zinc-400">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3 text-[#9478FF]" />
                  Doc-grounded
                </span>
                {briefContext && (
                  <span className="rounded-full border border-[#9478FF]/30 bg-[#9478FF]/10 px-2 py-0.5 text-[9px] font-medium text-[#d2c5ff]">
                    Active brief readable (read-only)
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close BriefReady Assistant"
              className="rounded-lg p-1 text-zinc-400 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {serviceError && (
            <div className="flex items-center gap-2 border-b border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-[11px] text-rose-200">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
              <span className="truncate">{serviceError}</span>
            </div>
          )}

          {/* Starter Chips */}
          <div className="border-b border-white/[0.08] bg-[#0c0c0e] px-3 py-2">
            <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
              Quick Questions
            </div>
            <div className="flex flex-wrap gap-1.5">
              {STARTER_QUESTIONS.slice(0, 4).map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={loading}
                  onClick={() => void submitQuestion(q)}
                  className="rounded-lg border border-white/10 bg-[#151515] px-2 py-1 text-left text-[11px] text-zinc-200 transition hover:border-[#9478FF]/60 hover:bg-[#9478FF]/15 hover:text-white disabled:opacity-45"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-2.5 overflow-y-auto bg-[#0b0b0c] p-3.5">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    msg.role === "user"
                      ? "rounded-br-sm bg-[#9478FF] font-medium text-black"
                      : msg.isError
                      ? "rounded-bl-sm border border-rose-500/35 bg-rose-500/10 text-rose-200"
                      : msg.grounded === false
                      ? "rounded-bl-sm border border-amber-500/35 bg-amber-500/10 text-amber-100"
                      : "rounded-bl-sm border border-white/[0.08] bg-[#151515] text-zinc-100"
                  }`}
                >
                  <p className="whitespace-pre-wrap">{msg.text}</p>
                  {msg.role === "assistant" && msg.sources && msg.sources.length > 0 && (
                    <div className="mt-2 space-y-0.5 border-t border-white/10 pt-1.5">
                      <div className="flex items-center gap-1 text-[10px] font-semibold text-[#b8a4ff]">
                        <BookOpen className="h-3 w-3" />
                        <span>Sources:</span>
                      </div>
                      {msg.sources.map((src) => (
                        <div key={src} className="truncate text-[10px] text-zinc-400" title={src}>
                          • {src.replace(/^\d+-/, "").replace(".md", "")}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {loading && (
              <div
                role="status"
                aria-label="BriefReady Assistant is thinking"
                className="flex flex-col items-center justify-center py-2"
              >
                <div className="h-24 w-24 shrink-0">
                  <Orb
                    colors={HELP_ORB_COLORS}
                    backgroundColor="#0b0b0c"
                    size={0.95}
                    speed={1.3}
                    hoverIntensity={1}
                    trail={1}
                    rotateOnHover
                    followCursor
                  />
                </div>
                <span className="mt-1 text-[10px] text-zinc-400">
                  Searching docs &amp; composing answer...
                </span>
              </div>
            )}
            <div ref={listEndRef} />
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitQuestion(question);
            }}
            className="flex items-center gap-2 border-t border-white/[0.08] bg-[#151515] p-3"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={500}
              placeholder="Ask about BriefReady or this brief..."
              className="flex-1 rounded-xl border border-white/10 bg-[#0b0b0c] px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-[#9478FF] focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || question.trim().length === 0}
              aria-label="Send message to BriefReady Assistant"
              className="inline-flex items-center justify-center rounded-xl bg-[#9478FF] p-2.5 text-black transition hover:bg-[#a992ff] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Floating Circular Purple Button */}
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={open ? "Close BriefReady Assistant" : "Open BriefReady Assistant"}
        title="BriefReady Assistant"
        className="flex h-14 w-14 items-center justify-center rounded-full border border-[#c8b9ff]/40 bg-[#9478FF] text-black shadow-[0_8px_30px_rgba(148,120,255,0.45)] transition hover:scale-105 hover:bg-[#a992ff] active:scale-95"
      >
        {open ? <X className="h-5 w-5" /> : <MessageSquare className="h-5 w-5" />}
      </button>
    </div>
  );
}
