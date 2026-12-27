import { useMemo, useState } from "react";
import {
  ArrowUpDown,
  Bot,
  FileDown,
  FilePlus2,
  History as HistoryIcon,
  Search,
  Trash2,
} from "lucide-react";
import type {
  AnalysisHistoryEntry,
  AnalysisStatusLabel,
  UserHistoryResponse,
} from "../types/api";

interface HistoryViewProps {
  history: UserHistoryResponse | null;
  loading: boolean;
  activeHistoryId: number | null;
  exportingEntryId: number | null;
  onOpenBrief: (entry: AnalysisHistoryEntry) => void;
  onExportBrief: (entry: AnalysisHistoryEntry, format: "pdf" | "docx") => Promise<void>;
  onRequestDeleteEntry: (entry: AnalysisHistoryEntry) => void;
  onRequestClearAll: () => void;
  onCreateNewBrief: () => void;
}

type StatusFilter = "All" | AnalysisStatusLabel;
type SortKey = "updated_desc" | "created_desc" | "created_asc" | "completeness_desc";

function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

function statusPillClass(status: AnalysisStatusLabel): string {
  switch (status) {
    case "Completed":
      return "border-emerald-500/35 bg-emerald-500/10 text-emerald-300";
    case "Needs Clarification":
      return "border-amber-500/35 bg-amber-500/10 text-amber-300";
    case "Incomplete":
      return "border-rose-500/35 bg-rose-500/10 text-rose-300";
  }
}

export default function HistoryView({
  history,
  loading,
  activeHistoryId,
  exportingEntryId,
  onOpenBrief,
  onExportBrief,
  onRequestDeleteEntry,
  onRequestClearAll,
  onCreateNewBrief,
}: HistoryViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");
  const [sortBy, setSortBy] = useState<SortKey>("updated_desc");
  const [historySubtab, setHistorySubtab] = useState<"analyses" | "assistant">("analyses");

  const filteredItems = useMemo(() => {
    const items = [...(history?.items ?? [])];
    const query = searchQuery.trim().toLowerCase();

    const filtered = items.filter((item) => {
      if (statusFilter !== "All" && item.analysis_status !== statusFilter) {
        return false;
      }
      if (!query) return true;
      const title = (item.workspace_state?.project_title || item.project_goal || "").toLowerCase();
      return (
        title.includes(query) ||
        item.request_preview.toLowerCase().includes(query) ||
        item.request_text.toLowerCase().includes(query)
      );
    });

    filtered.sort((a, b) => {
      switch (sortBy) {
        case "updated_desc":
          return b.updated_at.localeCompare(a.updated_at);
        case "created_desc":
          return b.created_at.localeCompare(a.created_at);
        case "created_asc":
          return a.created_at.localeCompare(b.created_at);
        case "completeness_desc":
          return b.completeness_percentage - a.completeness_percentage;
      }
    });

    return filtered;
  }, [history?.items, searchQuery, statusFilter, sortBy]);

  const showSkeleton = loading && !history;

  return (
    <section className="space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#111111]/86 p-5 backdrop-blur-md sm:flex-row sm:items-center sm:p-6">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-medium text-[#c8b9ff]">
            <HistoryIcon className="h-4 w-4 text-[#9478FF]" />
            <span>Account Audit History</span>
          </div>
          <h1 className="mt-1 text-xl font-semibold text-white">
            History &amp; Assistant Logs
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            Account-scoped briefs saved privately to your profile. Open any brief to continue editing or export branded documentation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(history?.items.length ?? 0) > 0 && (
            <button
              type="button"
              onClick={onRequestClearAll}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear All History
            </button>
          )}
          <button
            type="button"
            onClick={onCreateNewBrief}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-semibold text-black transition hover:bg-zinc-200"
          >
            <FilePlus2 className="h-4 w-4" />
            Create New Brief
          </button>
        </div>
      </div>

      <div className="inline-flex rounded-xl border border-white/[0.08] bg-[#111111] p-1">
        <button
          type="button"
          onClick={() => setHistorySubtab("analyses")}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            historySubtab === "analyses"
              ? "bg-[#9478FF] text-black"
              : "text-zinc-400 hover:text-white"
          }`}
        >
          Brief Audits ({history?.analysis_count ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setHistorySubtab("assistant")}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
            historySubtab === "assistant"
              ? "bg-[#9478FF] text-black"
              : "text-zinc-400 hover:text-white"
          }`}
        >
          Assistant Queries ({history?.help_count ?? 0})
        </button>
      </div>

      {historySubtab === "assistant" ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#111111]/86 p-5 backdrop-blur-md">
          {!history?.help_items.length ? (
            <div className="py-12 text-center text-xs text-zinc-400">
              No BriefReady Assistant questions logged for this account yet.
            </div>
          ) : (
            <div className="space-y-3">
              {history.help_items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-white/[0.08] bg-[#151515] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                      <Bot className="h-3.5 w-3.5 text-[#b8a4ff]" />
                      {item.question}
                    </span>
                    <span className="text-[11px] text-zinc-500">
                      {formatShortDate(item.created_at)}
                    </span>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-zinc-300">
                    {item.answer}
                  </p>
                  {item.sources.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {item.sources.map((src) => (
                        <span
                          key={src}
                          className="rounded-md border border-[#9478FF]/25 bg-[#9478FF]/10 px-2 py-0.5 text-[10px] text-[#d2c5ff]"
                        >
                          {src.replace(/^\d+-/, "").replace(".md", "")}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-white/[0.08] bg-[#111111]/86 p-5 backdrop-blur-md">
          {/* Search, Filter, Sort Controls */}
          <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search briefs by title or client wording..."
                className="w-full rounded-xl border border-white/10 bg-[#151515] py-2 pl-9 pr-3 text-xs text-white placeholder:text-zinc-500 focus:border-[#9478FF] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-[#151515] p-1">
                {(["All", "Completed", "Needs Clarification", "Incomplete"] as StatusFilter[]).map(
                  (status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setStatusFilter(status)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                        statusFilter === status
                          ? "bg-[#9478FF]/20 text-white border border-[#9478FF]/40"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      {status}
                    </button>
                  )
                )}
              </div>

              <div className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#151515] px-2.5 py-1.5">
                <ArrowUpDown className="h-3.5 w-3.5 text-zinc-400" />
                <select
                  aria-label="Sort briefs"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortKey)}
                  className="bg-transparent text-xs text-white focus:outline-none"
                >
                  <option value="updated_desc" className="bg-[#151515]">
                    Last Modified (Newest)
                  </option>
                  <option value="created_desc" className="bg-[#151515]">
                    Created Date (Newest)
                  </option>
                  <option value="created_asc" className="bg-[#151515]">
                    Created Date (Oldest)
                  </option>
                  <option value="completeness_desc" className="bg-[#151515]">
                    Completeness %
                  </option>
                </select>
              </div>
            </div>
          </div>

          {/* Content */}
          {showSkeleton ? (
            <div className="space-y-2.5">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="h-16 animate-pulse rounded-xl border border-white/[0.06] bg-[#151515]"
                />
              ))}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/12 bg-[#0b0b0c] px-6 py-12 text-center">
              <p className="text-sm font-semibold text-white">
                {history?.items.length
                  ? "No briefs match your current search or filter"
                  : "No saved briefs yet"}
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                {history?.items.length
                  ? "Try clearing your search text or selecting All statuses."
                  : "Analyze your first client message to store briefs, deliverables, and follow-up questions here."}
              </p>
              <button
                type="button"
                onClick={onCreateNewBrief}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#9478FF] px-4 py-2 text-xs font-semibold text-black hover:bg-[#a992ff]"
              >
                <FilePlus2 className="h-4 w-4" />
                Start New Brief
              </button>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      <th className="py-3 pr-4">Project Name</th>
                      <th className="px-3 py-3">Created</th>
                      <th className="px-3 py-3">Last Modified</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="px-3 py-3 text-right">Requirements</th>
                      <th className="px-3 py-3 text-right">Open Questions</th>
                      <th className="py-3 pl-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {filteredItems.map((entry) => {
                      const title =
                        entry.workspace_state?.project_title ||
                        entry.project_goal ||
                        entry.request_preview;
                      const isActive = activeHistoryId === entry.id;
                      const isExporting = exportingEntryId === entry.id;

                      return (
                        <tr
                          key={entry.id}
                          className={`transition hover:bg-white/[0.03] ${
                            isActive ? "bg-[#9478FF]/[0.06]" : ""
                          }`}
                        >
                          <td className="max-w-[260px] py-3.5 pr-4">
                            <p className="truncate font-semibold text-white">{title}</p>
                            <p className="mt-0.5 truncate text-[11px] text-zinc-500">
                              {entry.completeness_percentage}% complete
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3.5 text-zinc-400">
                            {formatShortDate(entry.created_at)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3.5 text-zinc-400">
                            {formatShortDate(entry.updated_at)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3.5">
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${statusPillClass(
                                entry.analysis_status
                              )}`}
                            >
                              {entry.analysis_status}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3.5 text-right tabular-nums text-zinc-200">
                            {entry.identified_requirements_count}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3.5 text-right tabular-nums text-amber-300">
                            {entry.unresolved_questions_count}
                          </td>
                          <td className="whitespace-nowrap py-3.5 pl-4 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => onOpenBrief(entry)}
                                className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-black transition hover:bg-zinc-200"
                              >
                                {isActive ? "Continue Editing" : "Open Brief"}
                              </button>
                              <button
                                type="button"
                                disabled={isExporting}
                                onClick={() => void onExportBrief(entry, "pdf")}
                                title="Download PDF"
                                className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-[#151515] px-2 py-1 text-[11px] text-zinc-200 transition hover:border-[#9478FF] hover:text-white disabled:opacity-50"
                              >
                                <FileDown className="h-3 w-3" />
                                PDF
                              </button>
                              <button
                                type="button"
                                disabled={isExporting}
                                onClick={() => void onExportBrief(entry, "docx")}
                                title="Download DOCX"
                                className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-[#151515] px-2 py-1 text-[11px] text-zinc-200 transition hover:border-[#9478FF] hover:text-white disabled:opacity-50"
                              >
                                <FileDown className="h-3 w-3" />
                                DOCX
                              </button>
                              <button
                                type="button"
                                onClick={() => onRequestDeleteEntry(entry)}
                                aria-label={`Delete brief ${title}`}
                                className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-rose-500/10 hover:text-rose-300"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile / Tablet Card Grid */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:hidden">
                {filteredItems.map((entry) => {
                  const title =
                    entry.workspace_state?.project_title ||
                    entry.project_goal ||
                    entry.request_preview;
                  return (
                    <article
                      key={entry.id}
                      className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#151515] p-4"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-semibold text-white">{title}</h3>
                          <span
                            className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusPillClass(
                              entry.analysis_status
                            )}`}
                          >
                            {entry.analysis_status}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-zinc-400">
                          {entry.request_preview}
                        </p>
                        <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg bg-[#0d0d0f] p-2.5 text-[11px] text-zinc-400">
                          <span>Created: {formatShortDate(entry.created_at)}</span>
                          <span>Updated: {formatShortDate(entry.updated_at)}</span>
                          <span>{entry.identified_requirements_count} requirements</span>
                          <span className="text-amber-300">
                            {entry.unresolved_questions_count} unresolved questions
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenBrief(entry)}
                          className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-black"
                        >
                          Open &amp; Edit
                        </button>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void onExportBrief(entry, "pdf")}
                            className="rounded-lg border border-white/12 px-2.5 py-1.5 text-[11px] text-zinc-200"
                          >
                            PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => void onExportBrief(entry, "docx")}
                            className="rounded-lg border border-white/12 px-2.5 py-1.5 text-[11px] text-zinc-200"
                          >
                            DOCX
                          </button>
                          <button
                            type="button"
                            onClick={() => onRequestDeleteEntry(entry)}
                            aria-label="Delete brief"
                            className="rounded-lg border border-rose-500/30 p-1.5 text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
