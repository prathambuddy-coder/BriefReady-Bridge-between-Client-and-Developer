import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FilePlus2,
  FolderOpen,
  HelpCircle,
  Sparkles,
} from "lucide-react";
import type { AnalysisHistoryEntry, UserHistoryResponse, UserPublic } from "../types/api";

interface DashboardOverviewProps {
  user: UserPublic;
  history: UserHistoryResponse | null;
  historyLoading: boolean;
  onCreateNewBrief: () => void;
  onOpenBrief: (entry: AnalysisHistoryEntry) => void;
  onViewHistory: () => void;
}

function statusPillClass(status: AnalysisHistoryEntry["analysis_status"]): string {
  switch (status) {
    case "Completed":
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-300";
    case "Needs Clarification":
      return "border-amber-500/30 bg-amber-500/10 text-amber-300";
    case "Incomplete":
      return "border-rose-500/30 bg-rose-500/10 text-rose-300";
  }
}

export default function DashboardOverview({
  user,
  history,
  historyLoading,
  onCreateNewBrief,
  onOpenBrief,
  onViewHistory,
}: DashboardOverviewProps) {
  const firstName = user.full_name.trim().split(/\s+/)[0] || user.full_name;
  const recentItems = (history?.items ?? []).slice(0, 3);
  const showSkeleton = historyLoading && !history;

  const stats = [
    {
      label: "Total Briefs Created",
      value: history?.analysis_count ?? 0,
      hint: "Account-scoped audits",
      icon: FolderOpen,
      tone: "text-[#c8b9ff] bg-[#9478FF]/15 border-[#9478FF]/30",
    },
    {
      label: "Completed Analyses",
      value: history?.completed_analyses ?? 0,
      hint: "All clarifications settled",
      icon: CheckCircle2,
      tone: "text-emerald-300 bg-emerald-500/10 border-emerald-500/30",
    },
    {
      label: "Pending Clarifications",
      value: history?.pending_clarifications ?? 0,
      hint: "Unresolved client questions",
      icon: HelpCircle,
      tone: "text-amber-300 bg-amber-500/10 border-amber-500/30",
    },
    {
      label: "Recently Updated",
      value: history?.recently_updated_count ?? 0,
      hint: "Modified in the last 7 days",
      icon: Clock,
      tone: "text-zinc-200 bg-white/[0.06] border-white/15",
    },
  ];

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-white/[0.08] bg-gradient-to-br from-[#151515]/88 via-[#111111]/86 to-[#13101d]/88 p-5 backdrop-blur-md sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="max-w-2xl space-y-1.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#9478FF]/30 bg-[#9478FF]/10 px-3 py-1 text-[11px] font-medium text-[#d2c5ff]">
              <Sparkles className="h-3.5 w-3.5 text-[#9478FF]" />
              Evidence-Based Requirements Workspace
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-white sm:text-2xl">
              Welcome back, {firstName}
            </h1>
            <p className="text-xs leading-relaxed text-zinc-400 sm:text-sm">
              BriefReady turns ambiguous client emails and messages into quote-verified requirements,
              honest gap audits, interactive deliverables, and clear client clarification briefs—never
              guessing unconfirmed scope.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {recentItems.length > 0 && (
              <button
                type="button"
                onClick={onViewHistory}
                className="inline-flex items-center gap-2 rounded-xl border border-white/12 bg-[#151515] px-4 py-2.5 text-xs font-medium text-zinc-200 transition hover:border-white/25 hover:bg-white/[0.06]"
              >
                View History
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onCreateNewBrief}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-black shadow-lg shadow-white/5 transition hover:bg-zinc-200 active:scale-[0.98]"
            >
              <FilePlus2 className="h-4 w-4" />
              Create New Brief
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map(({ label, value, hint, icon: Icon, tone }) => (
            <div
              key={label}
              className="rounded-xl border border-white/[0.07] bg-[#0b0b0c]/85 p-3.5 transition hover:border-white/15"
            >
              {showSkeleton ? (
                <div className="animate-pulse space-y-2">
                  <div className="h-3 w-28 rounded bg-white/10" />
                  <div className="h-6 w-12 rounded bg-white/10" />
                  <div className="h-2.5 w-32 rounded bg-white/5" />
                </div>
              ) : (
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-medium text-zinc-400">{label}</p>
                    <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight text-white">
                      {value}
                    </p>
                    <p className="mt-0.5 text-[10px] text-zinc-500">{hint}</p>
                  </div>
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${tone}`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>

        {recentItems.length > 0 && (
          <div className="mt-4 border-t border-white/[0.07] pt-4">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Recent Briefs
              </p>
              <button
                type="button"
                onClick={onViewHistory}
                className="text-[11px] font-medium text-[#c8b9ff] transition hover:text-white"
              >
                View full history →
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
              {recentItems.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => onOpenBrief(entry)}
                  className="group flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#151515]/80 p-3.5 text-left transition hover:border-[#9478FF]/45 hover:bg-[#191722]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="line-clamp-1 text-xs font-semibold text-white group-hover:text-[#e3daff]">
                      {entry.project_goal || entry.request_preview}
                    </p>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusPillClass(
                        entry.analysis_status
                      )}`}
                    >
                      {entry.analysis_status}
                    </span>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between text-[10px] text-zinc-500">
                    <span>
                      {entry.identified_requirements_count} reqs · {entry.unresolved_questions_count} open
                    </span>
                    <span className="tabular-nums text-zinc-400">
                      {entry.completeness_percentage}% complete
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
