import { useMemo, useState } from "react";
import { BookOpen, ChevronDown, ChevronRight, MessageSquare, Search } from "lucide-react";
import { ScrollReveal } from "./ScrollReveal";

interface HelpCentreViewProps {
  onAskAssistant: (prompt: string) => void;
}

interface HelpTopic {
  id: string;
  title: string;
  summary: string;
  details: string[];
  assistantPrompt: string;
}

const HELP_TOPICS: HelpTopic[] = [
  {
    id: "getting-started",
    title: "Getting Started",
    summary: "How BriefReady organizes raw client messages into quote-verified briefs.",
    details: [
      "BriefReady acts as an evidence-backed requirement auditor between ambiguous client inquiries and development handoff.",
      "Every analysis walks through three stages: (1) Paste Client Message or Upload File, (2) Verify Quotes & Gaps in the Scope Audit panel, and (3) Edit the Structured Brief, Deliverables Checklist, and Client Questions before exporting PDF or DOCX.",
    ],
    assistantPrompt: "How do I get started with BriefReady?",
  },
  {
    id: "analyze-request",
    title: "How to analyze a client request",
    summary: "Pasting raw text, picking templates, or uploading .txt, .md, .docx, and .pdf files.",
    details: [
      "Paste any email, WhatsApp thread, Slack message, or meeting summary (20 to 6,000 characters) into Step 1, or drag and drop a .txt, .md, .docx, or .pdf document.",
      "Use Clear or Reset anytime, or try the E-commerce Store, Architecture Website, and Salon Booking System templates to inspect sample audits.",
      "After clicking Analyze Request, switch between Edit Text and Quote View to inspect inline highlights anchored to the exact original sentences.",
    ],
    assistantPrompt: "Where do I paste the client's request and what file formats work?",
  },
  {
    id: "explicit-requirements",
    title: "Understanding explicit requirements",
    summary: "Why Confirmed requirements always require an exact client quote.",
    details: [
      "An Explicit Requirement appears under Green 'Confirmed' status only when the client stated a concrete feature, constraint, page count, deadline, budget, or deliverable verbatim in the message.",
      "Click any requirement row in Step 2 to expand its supporting verbatim client quote and highlight that exact span in Step 1.",
    ],
    assistantPrompt: "Why wasn't a requirement marked Confirmed?",
  },
  {
    id: "ambiguities",
    title: "Understanding ambiguities",
    summary: "Why subjective adjectives like 'modern', 'quickly', or 'simple' are flagged.",
    details: [
      "Phrases such as 'ASAP', 'quickly', 'modern', 'affordable', 'user-friendly', or 'like Amazon' cannot be estimated reliably without measurable boundaries.",
      "BriefReady marks these Yellow 'Needs clarification', explains the delivery risk, and generates concrete follow-up questions so assumptions never sneak into scope.",
    ],
    assistantPrompt: "Why are vague words like 'modern' or 'quickly' flagged as Unclear?",
  },
  {
    id: "missing-information",
    title: "Understanding missing information",
    summary: "How unmentioned timeline, budget, ownership, and acceptance rules are tracked.",
    details: [
      "Missing Information groups omitted essentials—such as target launch date, fixed budget ceiling, asset ownership, hosting, or definition of done—by requirement category.",
      "Each missing item explicitly notes that no supporting client quote exists so you never invent timelines or scope commitments on the client's behalf.",
    ],
    assistantPrompt: "What is the difference between Unclear and Missing information?",
  },
  {
    id: "editing-brief",
    title: "Editing a generated brief",
    summary: "Customizing Overview, Objectives, Scope, Deliverables Checklist, and Client Questions.",
    details: [
      "In Step 3, Tab A lets you refine Project Overview, Objectives, Functional and Non-Functional Requirements, Scope, Out-of-Scope exclusions, Technical Considerations, Assumptions, and Items To Be Confirmed.",
      "Unresolved fields remain clearly labeled 'To Be Confirmed' until you verify them with your client.",
      "In Tabs B and C, check off deliverables, add/edit/remove rows, edit client questions, mark resolved answers, and click Save Changes to persist updates to your account database.",
    ],
    assistantPrompt: "How do I edit the generated project brief, deliverables, and questions?",
  },
  {
    id: "exporting-docs",
    title: "Exporting project documentation",
    summary: "Downloading branded PDF and DOCX documents or copying structured summaries.",
    details: [
      "Use Download PDF or Download DOCX in Step 3 (or from History) to generate clean, BriefReady-branded documentation containing your latest edited brief sections, evidence quote tables, deliverables checklist, and open client questions.",
      "Use Copy Brief or Copy Questions to paste clean summaries directly into email or Slack.",
    ],
    assistantPrompt: "How does copying or exporting the project brief and questions work?",
  },
  {
    id: "using-assistant",
    title: "Using BriefReady Assistant",
    summary: "Getting documentation-grounded help and read-only guidance for your active brief.",
    details: [
      "Click the circular purple BriefReady Assistant button at the bottom-right corner anytime.",
      "The assistant answers workflow questions strictly from BriefReady's help documentation and can also explain ambiguities, missing decisions, and recommended questions in your currently open brief without altering any brief fields.",
    ],
    assistantPrompt: "What can BriefReady Assistant help me with and what rules does it follow?",
  },
];

export default function HelpCentreView({ onAskAssistant }: HelpCentreViewProps) {
  const [search, setSearch] = useState("");
  const [openTopicIds, setOpenTopicIds] = useState<Record<string, boolean>>({
    "getting-started": true,
    "analyze-request": true,
  });

  const filteredTopics = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return HELP_TOPICS;
    return HELP_TOPICS.filter(
      (topic) =>
        topic.title.toLowerCase().includes(q) ||
        topic.summary.toLowerCase().includes(q) ||
        topic.details.some((d) => d.toLowerCase().includes(q))
    );
  }, [search]);

  const toggleTopic = (id: string) => {
    setOpenTopicIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <section className="mx-auto max-w-4xl space-y-5">
      <div className="rounded-2xl border border-white/[0.08] bg-[#111111]/86 p-6 backdrop-blur-md">
        <div className="inline-flex items-center gap-2 text-xs font-medium text-[#c8b9ff]">
          <BookOpen className="h-4 w-4 text-[#9478FF]" />
          <span>Documentation &amp; Guides</span>
        </div>
        <h1 className="mt-1 text-xl font-semibold text-white">Help Centre</h1>
        <p className="mt-1 text-xs leading-relaxed text-zinc-400">
          Learn how BriefReady audits requests, separates explicit facts from assumptions, and builds evidence-backed client documentation.
        </p>

        <div className="relative mt-4 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search help topics..."
            className="w-full rounded-xl border border-white/10 bg-[#151515] py-2 pl-9 pr-3 text-xs text-white placeholder:text-zinc-500 focus:border-[#9478FF] focus:outline-none"
          />
        </div>
      </div>

      <div className="space-y-2.5">
        {filteredTopics.map((topic, idx) => {
          const isOpen = openTopicIds[topic.id] ?? Boolean(search.trim());
          return (
            <ScrollReveal key={topic.id} delay={Math.min(idx * 0.04, 0.2)} yOffset={20}>
              <article className="rounded-2xl border border-white/[0.08] bg-[#111111]/86 backdrop-blur-md transition hover:border-white/15">
                <button
                  type="button"
                  onClick={() => toggleTopic(topic.id)}
                  className="flex w-full items-start justify-between gap-4 p-4 text-left sm:p-5"
                >
                  <div>
                    <h2 className="text-sm font-semibold text-white">{topic.title}</h2>
                    <p className="mt-1 text-xs text-zinc-400">{topic.summary}</p>
                  </div>
                  {isOpen ? (
                    <ChevronDown className="mt-1 h-4 w-4 shrink-0 text-zinc-400" />
                  ) : (
                    <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-zinc-400" />
                  )}
                </button>

                {isOpen && (
                  <div className="border-t border-white/[0.07] px-4 py-4 sm:px-5">
                    <ul className="space-y-2 text-xs leading-relaxed text-zinc-300">
                      {topic.details.map((paragraph, pIdx) => (
                        <li key={pIdx} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#9478FF]" />
                          <span>{paragraph}</span>
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={() => onAskAssistant(topic.assistantPrompt)}
                      className="mt-3.5 inline-flex items-center gap-1.5 rounded-xl border border-[#9478FF]/40 bg-[#9478FF]/12 px-3 py-1.5 text-[11px] font-semibold text-[#dfd6ff] transition hover:bg-[#9478FF]/22"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Ask BriefReady Assistant
                    </button>
                  </div>
                )}
              </article>
            </ScrollReveal>
          );
        })}

        {filteredTopics.length === 0 && (
          <div className="rounded-2xl border border-dashed border-white/12 bg-[#111111] p-10 text-center text-xs text-zinc-400">
            No Help Centre guides matched &ldquo;{search}&rdquo;. Try asking BriefReady Assistant at the bottom right!
          </div>
        )}
      </div>
    </section>
  );
}
