import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  HelpCircle,
  Quote,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type { BriefAnalysisResponse, DimensionStatus, MissingItem } from "../types/api";

interface ReviewPanelProps {
  analysis: BriefAnalysisResponse | null;
  analyzing: boolean;
  activeHighlightId: string | null;
  onSelectHighlight: (itemId: string | null) => void;
}

type AuditSectionKey = "explicit" | "ambiguous" | "missing" | "assumptions" | "coverage";

function coverageBadge(dim: DimensionStatus): {
  label: string;
  badgeClass: string;
  dotClass: string;
} {
  const totalTouched = dim.confirmed_count + dim.unclear_count + dim.missing_count;
  if (totalTouched === 0) {
    return {
      label: "Not specified",
      badgeClass: "border-white/15 bg-white/[0.05] text-zinc-400",
      dotClass: "bg-zinc-500",
    };
  }
  switch (dim.status) {
    case "Settled":
      return {
        label: "Confirmed",
        badgeClass: "border-emerald-500/35 bg-emerald-500/10 text-emerald-300",
        dotClass: "bg-emerald-400",
      };
    case "Needs Clarification":
      return {
        label: "Needs clarification",
        badgeClass: "border-amber-500/35 bg-amber-500/10 text-amber-300",
        dotClass: "bg-amber-400",
      };
    case "Missing":
      return {
        label: "Missing information",
        badgeClass: "border-rose-500/35 bg-rose-500/10 text-rose-300",
        dotClass: "bg-rose-400",
      };
  }
}

export default function ReviewPanel({
  analysis,
  analyzing,
  activeHighlightId,
  onSelectHighlight,
}: ReviewPanelProps) {
  const [openSections, setOpenSections] = useState<Record<AuditSectionKey, boolean>>({
    coverage: true,
    explicit: true,
    ambiguous: true,
    missing: true,
    assumptions: true,
  });
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});

  const toggleSection = (key: AuditSectionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleItem = (id: string) => {
    setExpandedItems((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const groupedMissing = useMemo(() => {
    if (!analysis) return [];
    const map = new Map<string, MissingItem[]>();
    for (const item of analysis.missing_items) {
      const group = map.get(item.category) ?? [];
      group.push(item);
      map.set(item.category, group);
    }
    return Array.from(map.entries());
  }, [analysis]);

  const unsupportedAssumptions = useMemo(() => {
    if (!analysis) return [];
    const rows: Array<{ id: string; title: string; reason: string; quote?: string }> = [];
    analysis.warnings.forEach((warning, idx) => {
      rows.push({
        id: `warn-${idx}`,
        title: warning,
        reason:
          "Excluded from confirmed scope because verbatim wording in the client message did not prove a concrete, measurable commitment.",
      });
    });
    analysis.unclear_items.forEach((item) => {
      rows.push({
        id: `assume-unclear-${item.id}`,
        title: `Do not assume fixed scope for "${item.vague_phrase}"`,
        reason: item.ambiguity_reason,
        quote: item.vague_phrase,
      });
    });
    return rows;
  }, [analysis]);

  if (analyzing) {
    return (
      <section className="flex h-full min-w-0 flex-col rounded-2xl border border-white/[0.08] bg-[#111111]/86 p-5 shadow-2xl backdrop-blur-md">
        <div className="flex items-center gap-2">
          <span className="rounded-md border border-[#9478FF]/30 bg-[#9478FF]/15 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#B8A4FF]">
            Step 2
          </span>
          <h2 className="text-sm font-semibold text-white">Scope Audit &amp; Completeness</h2>
        </div>
        <div className="flex min-h-[360px] flex-1 flex-col items-center justify-center p-8 text-center">
          <div className="mb-3 h-8 w-8 animate-spin rounded-full border-2 border-[#9478FF] border-t-transparent" />
          <p className="text-xs font-semibold text-white">Auditing client wording...</p>
          <p className="mt-1 max-w-xs text-[11px] leading-relaxed text-zinc-400">
            Verifying explicit quotes, flagging ambiguities, grouping missing decisions, and checking category coverage.
          </p>
        </div>
      </section>
    );
  }

  if (!analysis) {
    return (
      <section className="flex h-full min-w-0 flex-col rounded-2xl border border-white/[0.08] bg-[#111111]/86 p-5 shadow-2xl backdrop-blur-md">
        <div className="flex items-center gap-2">
          <span className="rounded-md border border-[#9478FF]/30 bg-[#9478FF]/15 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#B8A4FF]">
            Step 2
          </span>
          <h2 className="text-sm font-semibold text-white">Scope Audit &amp; Completeness</h2>
        </div>
        <p className="mt-1 text-xs text-zinc-400">
          Quote-verified breakdown separating explicit requirements from assumptions and gaps.
        </p>
        <div className="mt-4 flex min-h-[320px] flex-1 items-center justify-center rounded-xl border border-dashed border-white/12 bg-[#0b0b0c] p-6 text-center text-xs text-zinc-400">
          <span>
            Submit a client message in <strong className="text-white">Step 1</strong> to inspect
            explicit requirements, ambiguous phrases, missing details, unsupported assumptions, and category coverage.
          </span>
        </div>
      </section>
    );
  }

  const { completeness_summary, confirmed_items, unclear_items, missing_items } = analysis;

  return (
    <section className="flex h-full min-w-0 flex-col rounded-2xl border border-white/[0.08] bg-[#111111]/86 p-5 shadow-2xl backdrop-blur-md">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded-md border border-[#9478FF]/30 bg-[#9478FF]/15 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#B8A4FF]">
            Step 2
          </span>
          <h2 className="text-sm font-semibold text-white">Scope Audit &amp; Completeness</h2>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
          <ShieldCheck className="h-3 w-3" />
          Evidence-backed
        </span>
      </div>

      {/* Completeness Hero */}
      <div className="mt-3.5 rounded-xl border border-white/[0.08] bg-[#151515] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-white">Brief Completeness</span>
          <span className="text-xs font-bold tabular-nums text-[#c8b9ff]">
            {completeness_summary.settled_dimensions} / {completeness_summary.total_dimensions}{" "}
            settled ({completeness_summary.percentage}%)
          </span>
        </div>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#9478FF] to-emerald-400 transition-all duration-500"
            style={{ width: `${completeness_summary.percentage}%` }}
          />
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">{completeness_summary.note}</p>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.06] px-2.5 py-1.5 text-center">
            <div className="text-xs font-bold tabular-nums text-emerald-300">
              {confirmed_items.length}
            </div>
            <div className="text-[10px] text-emerald-200/80">Explicit</div>
          </div>
          <div className="rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-2.5 py-1.5 text-center">
            <div className="text-xs font-bold tabular-nums text-amber-300">
              {unclear_items.length}
            </div>
            <div className="text-[10px] text-amber-200/80">Ambiguous</div>
          </div>
          <div className="rounded-lg border border-rose-500/25 bg-rose-500/[0.06] px-2.5 py-1.5 text-center">
            <div className="text-xs font-bold tabular-nums text-rose-300">
              {missing_items.length}
            </div>
            <div className="text-[10px] text-rose-200/80">Missing</div>
          </div>
        </div>
      </div>

      {/* Interactive Expandable Sections A–E */}
      <div className="mt-3.5 max-h-[560px] space-y-2.5 overflow-y-auto pr-1">
        {/* A. Explicit Requirements */}
        <div className="rounded-xl border border-white/[0.08] bg-[#151515]">
          <button
            type="button"
            onClick={() => toggleSection("explicit")}
            className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left"
          >
            <span className="flex items-center gap-2 text-xs font-semibold text-white">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              A. Explicit Requirements
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                {confirmed_items.length}
              </span>
            </span>
            {openSections.explicit ? (
              <ChevronDown className="h-4 w-4 text-zinc-400" />
            ) : (
              <ChevronRight className="h-4 w-4 text-zinc-400" />
            )}
          </button>

          {openSections.explicit && (
            <div className="space-y-2 border-t border-white/[0.07] p-3">
              {confirmed_items.length === 0 ? (
                <p className="text-[11px] text-zinc-500">
                  No verified explicit requirements matched verbatim wording.
                </p>
              ) : (
                confirmed_items.map((item) => {
                  const isOpen = expandedItems[item.id] ?? true;
                  const highlighted = activeHighlightId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border transition ${
                        highlighted
                          ? "border-emerald-400/60 bg-emerald-500/10"
                          : "border-white/[0.08] bg-[#0e0e10]"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          toggleItem(item.id);
                          onSelectHighlight(highlighted ? null : item.id);
                        }}
                        className="flex w-full items-start justify-between gap-2 p-3 text-left"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-md border border-white/10 bg-white/[0.05] px-1.5 py-0.5 text-[10px] font-medium text-zinc-300">
                              {item.category}
                            </span>
                            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                              Confirmed
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs font-medium leading-relaxed text-white">
                            {item.statement}
                          </p>
                        </div>
                        {isOpen ? (
                          <ChevronDown className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400" />
                        ) : (
                          <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400" />
                        )}
                      </button>

                      {isOpen && (
                        <div className="border-t border-white/[0.06] px-3 py-2 text-[11px] text-zinc-300">
                          <div className="flex items-start gap-1.5">
                            <Quote className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                            <span>&ldquo;{item.exact_quote}&rdquo;</span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* B. Ambiguous Requirements */}
        <div className="rounded-xl border border-white/[0.08] bg-[#151515]">
          <button
            type="button"
            onClick={() => toggleSection("ambiguous")}
            className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left"
          >
            <span className="flex items-center gap-2 text-xs font-semibold text-white">
              <HelpCircle className="h-3.5 w-3.5 text-amber-400" />
              B. Ambiguous Requirements
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                {unclear_items.length}
              </span>
            </span>
            {openSections.ambiguous ? (
              <ChevronDown className="h-4 w-4 text-zinc-400" />
            ) : (
              <ChevronRight className="h-4 w-4 text-zinc-400" />
            )}
          </button>

          {openSections.ambiguous && (
            <div className="space-y-2 border-t border-white/[0.07] p-3">
              {unclear_items.length === 0 ? (
                <p className="text-[11px] text-zinc-500">
                  No vague or unmeasurable phrasing detected.
                </p>
              ) : (
                unclear_items.map((item) => {
                  const isOpen = expandedItems[item.id] ?? true;
                  const highlighted = activeHighlightId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border transition ${
                        highlighted
                          ? "border-amber-400/60 bg-amber-500/10"
                          : "border-white/[0.08] bg-[#0e0e10]"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          toggleItem(item.id);
                          onSelectHighlight(highlighted ? null : item.id);
                        }}
                        className="flex w-full items-start justify-between gap-2 p-3 text-left"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-md border border-white/10 bg-white/[0.05] px-1.5 py-0.5 text-[10px] font-medium text-zinc-300">
                              {item.category}
                            </span>
                            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                              Needs clarification
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs font-medium text-white">
                            Phrase: &ldquo;{item.vague_phrase}&rdquo;
                          </p>
                        </div>
                        {isOpen ? (
                          <ChevronDown className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400" />
                        ) : (
                          <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400" />
                        )}
                      </button>

                      {isOpen && (
                        <div className="space-y-1.5 border-t border-white/[0.06] px-3 py-2 text-[11px]">
                          <p className="text-zinc-300">
                            <strong className="text-amber-300">Why unclear:</strong>{" "}
                            {item.ambiguity_reason}
                          </p>
                          <p className="text-[#d2c5ff]">
                            <strong>Suggested question:</strong> {item.suggested_question}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* C. Missing Information (grouped by category) */}
        <div className="rounded-xl border border-white/[0.08] bg-[#151515]">
          <button
            type="button"
            onClick={() => toggleSection("missing")}
            className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left"
          >
            <span className="flex items-center gap-2 text-xs font-semibold text-white">
              <XCircle className="h-3.5 w-3.5 text-rose-400" />
              C. Missing Information
              <span className="rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-300">
                {missing_items.length}
              </span>
            </span>
            {openSections.missing ? (
              <ChevronDown className="h-4 w-4 text-zinc-400" />
            ) : (
              <ChevronRight className="h-4 w-4 text-zinc-400" />
            )}
          </button>

          {openSections.missing && (
            <div className="space-y-2.5 border-t border-white/[0.07] p-3">
              {groupedMissing.length === 0 ? (
                <p className="text-[11px] text-zinc-500">No missing decisions flagged.</p>
              ) : (
                groupedMissing.map(([category, items]) => (
                  <div
                    key={category}
                    className="rounded-xl border border-white/[0.07] bg-[#0e0e10] p-2.5"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-zinc-200">{category}</span>
                      <span className="rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-300">
                        {items.length} missing
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {items.map((item) => {
                        const isOpen = expandedItems[item.id] ?? false;
                        return (
                          <div
                            key={item.id}
                            className="rounded-lg border border-white/[0.06] bg-[#151515]/70"
                          >
                            <button
                              type="button"
                              onClick={() => toggleItem(item.id)}
                              className="flex w-full items-start justify-between gap-2 px-2.5 py-2 text-left"
                            >
                              <div className="min-w-0 flex-1">
                                <span className="text-xs font-medium text-white">
                                  {item.missing_decision}
                                </span>
                              </div>
                              <span className="shrink-0 rounded-full border border-rose-500/30 bg-rose-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-rose-300">
                                {item.priority}
                              </span>
                            </button>
                            {isOpen && (
                              <div className="border-t border-white/[0.06] px-2.5 py-2 text-[11px] text-zinc-300">
                                <p className="text-[#d2c5ff]">
                                  <strong>Ask client:</strong> {item.suggested_question}
                                </p>
                                <p className="mt-1 text-[10px] text-zinc-500">
                                  Supporting client quote: None provided in request message.
                                </p>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* D. Unsupported Assumptions */}
        <div className="rounded-xl border border-white/[0.08] bg-[#151515]">
          <button
            type="button"
            onClick={() => toggleSection("assumptions")}
            className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left"
          >
            <span className="flex items-center gap-2 text-xs font-semibold text-white">
              <ShieldAlert className="h-3.5 w-3.5 text-[#c8b9ff]" />
              D. Unsupported Assumptions
              <span className="rounded-full border border-[#9478FF]/30 bg-[#9478FF]/15 px-2 py-0.5 text-[10px] font-medium text-[#c8b9ff]">
                {unsupportedAssumptions.length}
              </span>
            </span>
            {openSections.assumptions ? (
              <ChevronDown className="h-4 w-4 text-zinc-400" />
            ) : (
              <ChevronRight className="h-4 w-4 text-zinc-400" />
            )}
          </button>

          {openSections.assumptions && (
            <div className="space-y-2 border-t border-white/[0.07] p-3">
              {unsupportedAssumptions.length === 0 ? (
                <p className="text-[11px] text-zinc-500">
                  No ungrounded statements or speculative inferences were detected.
                </p>
              ) : (
                unsupportedAssumptions.map((row) => (
                  <div
                    key={row.id}
                    className="rounded-xl border border-[#9478FF]/20 bg-[#0e0e10] p-3 text-[11px]"
                  >
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                      <div>
                        <p className="font-medium text-white">{row.title}</p>
                        <p className="mt-1 leading-relaxed text-zinc-400">{row.reason}</p>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* E. Category Coverage */}
        <div className="rounded-xl border border-white/[0.08] bg-[#151515]">
          <button
            type="button"
            onClick={() => toggleSection("coverage")}
            className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left"
          >
            <span className="flex items-center gap-2 text-xs font-semibold text-white">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              E. Category Coverage
            </span>
            {openSections.coverage ? (
              <ChevronDown className="h-4 w-4 text-zinc-400" />
            ) : (
              <ChevronRight className="h-4 w-4 text-zinc-400" />
            )}
          </button>

          {openSections.coverage && (
            <div className="space-y-2 border-t border-white/[0.07] p-3">
              {completeness_summary.dimensions.map((dim) => {
                const badge = coverageBadge(dim);
                return (
                  <div
                    key={dim.dimension}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-[#0e0e10] px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${badge.dotClass}`} />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-white">{dim.dimension}</p>
                        <p className="text-[10px] text-zinc-500">
                          {dim.confirmed_count} confirmed · {dim.unclear_count} unclear ·{" "}
                          {dim.missing_count} missing
                        </p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${badge.badgeClass}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
