import { useState } from "react";
import {
  Check,
  CheckCircle2,
  CheckSquare,
  Copy,
  FileDown,
  FileText,
  ListChecks,
  Loader2,
  MessageSquareMore,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";
import type {
  BriefAnalysisResponse,
  EditableChecklistRow,
  EditableQuestionRow,
  PriorityLevel,
  RequirementCategory,
  WorkspaceState,
} from "../types/api";
import {
  formatBriefAsPlainText,
  formatQuestionsAsPlainText,
} from "../utils/workspaceState";

interface BriefOutputPanelProps {
  analysis: BriefAnalysisResponse | null;
  workspaceState: WorkspaceState | null;
  onChangeWorkspace: (next: WorkspaceState) => void;
  onResetWorkspace: () => void;
  onSaveWorkspace: () => Promise<void>;
  savingWorkspace: boolean;
  dirty: boolean;
  canPersist: boolean;
  onExportPdf: () => Promise<void>;
  onExportDocx: () => Promise<void>;
  exportingFormat: "pdf" | "docx" | null;
  onCopySuccess: (label: string) => void;
}

type OutputTab = "brief" | "checklist" | "questions";

const CATEGORIES: RequirementCategory[] = [
  "Scope & Deliverables",
  "Features & Functionality",
  "Design & UX",
  "Technical Constraints",
  "Timeline & Budget",
  "Ownership & Acceptance",
];

function isTbcValue(value: string): boolean {
  return value.toLowerCase().includes("to be confirmed");
}

function priorityStyle(priority: PriorityLevel): string {
  switch (priority) {
    case "High":
      return "border-rose-500/35 bg-rose-500/15 text-rose-200";
    case "Medium":
      return "border-amber-500/35 bg-amber-500/15 text-amber-200";
    case "Low":
      return "border-white/15 bg-white/[0.08] text-zinc-200";
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  }
}

interface EditableListSectionProps {
  label: string;
  items: string[];
  placeholder: string;
  addButtonLabel: string;
  tbcHighlight?: boolean;
  onChange: (next: string[]) => void;
}

function EditableListSection({
  label,
  items,
  placeholder,
  addButtonLabel,
  tbcHighlight = false,
  onChange,
}: EditableListSectionProps) {
  const [draft, setDraft] = useState("");

  const addItem = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    onChange([...items, trimmed]);
    setDraft("");
  };

  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#151515] p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-300">
          {label}
        </span>
        {tbcHighlight && (
          <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
            To Be Confirmed
          </span>
        )}
      </div>

      <div className="space-y-1.5">
        {items.map((val, idx) => (
          <div key={idx} className="flex items-center gap-1.5">
            <input
              type="text"
              value={val}
              onChange={(e) => {
                const copy = [...items];
                copy[idx] = e.target.value;
                onChange(copy);
              }}
              className="flex-1 rounded-lg border border-white/10 bg-[#0d0d0f] px-2.5 py-1.5 text-xs text-white focus:border-[#9478FF] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => onChange(items.filter((_, i) => i !== idx))}
              aria-label={`Remove item from ${label}`}
              className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-rose-500/10 hover:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>

      <div className="mt-2 flex items-center gap-1.5">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addItem();
            }
          }}
          placeholder={placeholder}
          className="flex-1 rounded-lg border border-dashed border-white/15 bg-[#0b0b0c] px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-[#9478FF] focus:outline-none"
        />
        <button
          type="button"
          onClick={addItem}
          className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#111111] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition hover:border-[#9478FF] hover:text-white"
        >
          <Plus className="h-3 w-3" />
          {addButtonLabel}
        </button>
      </div>
    </div>
  );
}

export default function BriefOutputPanel({
  analysis,
  workspaceState,
  onChangeWorkspace,
  onResetWorkspace,
  onSaveWorkspace,
  savingWorkspace,
  dirty,
  canPersist,
  onExportPdf,
  onExportDocx,
  exportingFormat,
  onCopySuccess,
}: BriefOutputPanelProps) {
  const [activeTab, setActiveTab] = useState<OutputTab>("brief");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [newDeliverableTitle, setNewDeliverableTitle] = useState("");
  const [newQuestionText, setNewQuestionText] = useState("");
  const [newQuestionReason, setNewQuestionReason] = useState("");
  const [newQuestionPriority, setNewQuestionPriority] = useState<PriorityLevel>("High");
  const [newQuestionCategory, setNewQuestionCategory] = useState<RequirementCategory>(
    "Scope & Deliverables"
  );

  if (!analysis || !workspaceState) {
    return (
      <section className="flex h-full min-w-0 flex-col rounded-2xl border border-white/[0.08] bg-[#111111]/86 p-5 shadow-2xl backdrop-blur-md">
        <div className="flex items-center gap-2">
          <span className="rounded-md border border-[#9478FF]/30 bg-[#9478FF]/15 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#B8A4FF]">
            Step 3
          </span>
          <h2 className="text-sm font-semibold text-white">
            Project Brief, Deliverables &amp; Questions
          </h2>
        </div>
        <p className="mt-1 text-xs text-zinc-400">
          Structured project brief, interactive deliverables checklist, client questions, and branded PDF/DOCX exports.
        </p>
        <div className="mt-4 flex min-h-[320px] flex-1 items-center justify-center rounded-xl border border-dashed border-white/12 bg-[#0b0b0c] p-6 text-center text-xs text-zinc-400">
          <span>
            Analyze a request to edit your structured <strong className="text-white">Project Brief</strong>, manage{" "}
            <strong className="text-white">Deliverables</strong>, resolve{" "}
            <strong className="text-white">Client Questions</strong>, and download branded PDF or DOCX documents.
          </span>
        </div>
      </section>
    );
  }

  const updateField = <K extends keyof WorkspaceState>(key: K, value: WorkspaceState[K]) => {
    onChangeWorkspace({ ...workspaceState, [key]: value });
  };

  const completedChecklist = workspaceState.checklist.filter((c) => c.checked).length;
  const totalChecklist = workspaceState.checklist.length;
  const checklistPct =
    totalChecklist > 0 ? Math.round((completedChecklist / totalChecklist) * 100) : 0;

  const openQuestionsCount = workspaceState.questions.filter((q) => !q.resolved).length;
  const resolvedQuestionsCount = workspaceState.questions.length - openQuestionsCount;

  const handleCopy = async (key: string, text: string, label: string) => {
    const ok = await copyText(text);
    if (ok) {
      setCopiedKey(key);
      onCopySuccess(label);
      window.setTimeout(() => setCopiedKey(null), 1800);
    }
  };

  const addDeliverable = () => {
    const trimmed = newDeliverableTitle.trim();
    if (!trimmed) return;
    const nextRow: EditableChecklistRow = {
      id: `del-custom-${Date.now()}`,
      title: trimmed,
      status: "To be confirmed",
      source_ref: "Added in workspace",
      checked: false,
    };
    updateField("checklist", [...workspaceState.checklist, nextRow]);
    setNewDeliverableTitle("");
  };

  const addQuestion = () => {
    const trimmed = newQuestionText.trim();
    if (!trimmed) return;
    const nextQ: EditableQuestionRow = {
      id: `q-custom-${Date.now()}`,
      priority: newQuestionPriority,
      category: newQuestionCategory,
      question: trimmed,
      reason:
        newQuestionReason.trim() ||
        "Added manually during scope review before signing off deliverables.",
      related_to: null,
      resolved: false,
    };
    updateField("questions", [...workspaceState.questions, nextQ]);
    setNewQuestionText("");
    setNewQuestionReason("");
  };

  return (
    <section className="flex h-full min-w-0 flex-col rounded-2xl border border-white/[0.08] bg-[#111111]/86 p-5 shadow-2xl backdrop-blur-md">
      {/* Header + Save / Reset */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded-md border border-[#9478FF]/30 bg-[#9478FF]/15 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#B8A4FF]">
            Step 3
          </span>
          <h2 className="text-sm font-semibold text-white">
            Brief, Deliverables &amp; Questions
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {canPersist && (
            <button
              type="button"
              disabled={savingWorkspace || !dirty}
              onClick={() => void onSaveWorkspace()}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                dirty
                  ? "border-[#9478FF] bg-[#9478FF] text-black hover:bg-[#a992ff]"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
              }`}
            >
              {savingWorkspace ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : dirty ? (
                <Save className="h-3.5 w-3.5" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              {savingWorkspace ? "Saving..." : dirty ? "Save Changes" : "Saved"}
            </button>
          )}
          <button
            type="button"
            onClick={onResetWorkspace}
            title="Reset workspace edits to original AI audit"
            className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-[#151515] px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 transition hover:border-white/25 hover:text-white"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
        </div>
      </div>

      {/* Export Action Strip */}
      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.08] bg-[#151515] p-2.5">
        <button
          type="button"
          disabled={exportingFormat !== null}
          onClick={() => void onExportPdf()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-[11px] font-semibold text-black transition hover:bg-zinc-200 disabled:opacity-50"
        >
          {exportingFormat === "pdf" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <FileDown className="h-3.5 w-3.5" />
          )}
          Download PDF
        </button>

        <button
          type="button"
          disabled={exportingFormat !== null}
          onClick={() => void onExportDocx()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#9478FF]/45 bg-[#9478FF]/15 px-3 py-1.5 text-[11px] font-semibold text-[#e2d9ff] transition hover:bg-[#9478FF]/25 disabled:opacity-50"
        >
          {exportingFormat === "docx" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <FileDown className="h-3.5 w-3.5" />
          )}
          Download DOCX
        </button>

        <button
          type="button"
          onClick={() =>
            void handleCopy(
              "brief",
              formatBriefAsPlainText(workspaceState, {
                percentage: analysis.completeness_summary.percentage,
                settled: analysis.completeness_summary.settled_dimensions,
                total: analysis.completeness_summary.total_dimensions,
              }),
              "Project brief copied to clipboard"
            )
          }
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#111111] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition hover:border-white/25 hover:text-white"
        >
          {copiedKey === "brief" ? (
            <Check className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
          {copiedKey === "brief" ? "Copied" : "Copy Brief"}
        </button>

        <button
          type="button"
          onClick={() =>
            void handleCopy(
              "questions",
              formatQuestionsAsPlainText(
                workspaceState.questions,
                workspaceState.project_title
              ),
              "Client questions copied to clipboard"
            )
          }
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#111111] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition hover:border-white/25 hover:text-white"
        >
          {copiedKey === "questions" ? (
            <Check className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
          {copiedKey === "questions" ? "Copied" : "Copy Questions"}
        </button>
      </div>

      {/* 3 Internal Tabs */}
      <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-xl border border-white/[0.08] bg-[#0b0b0c] p-1">
        {(
          [
            { id: "brief", label: "Project Brief", icon: FileText },
            {
              id: "checklist",
              label: `Deliverables (${completedChecklist}/${totalChecklist})`,
              icon: ListChecks,
            },
            {
              id: "questions",
              label: `Questions (${openQuestionsCount})`,
              icon: MessageSquareMore,
            },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[11px] font-semibold transition ${
                active
                  ? "bg-[#9478FF] text-black shadow-sm"
                  : "text-zinc-400 hover:bg-white/[0.05] hover:text-white"
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB A: STRUCTURED PROJECT BRIEF */}
      {activeTab === "brief" && (
        <div className="mt-3.5 max-h-[540px] space-y-3 overflow-y-auto pr-1">
          <div className="rounded-xl border border-white/[0.08] bg-[#151515] p-3">
            <label className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
              Project Title
            </label>
            <input
              type="text"
              value={workspaceState.project_title}
              onChange={(e) => updateField("project_title", e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#0d0d0f] px-3 py-2 text-xs font-semibold text-white focus:border-[#9478FF] focus:outline-none"
            />
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#151515] p-3">
            <label className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
              1. Project Overview
            </label>
            <textarea
              rows={2}
              value={workspaceState.project_overview}
              onChange={(e) => updateField("project_overview", e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#0d0d0f] px-3 py-2 text-xs leading-relaxed text-white focus:border-[#9478FF] focus:outline-none"
            />
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#151515] p-3">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                2. Project Objectives
              </label>
              {isTbcValue(workspaceState.project_objectives) && (
                <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                  To Be Confirmed
                </span>
              )}
            </div>
            <textarea
              rows={2}
              value={workspaceState.project_objectives}
              onChange={(e) => updateField("project_objectives", e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#0d0d0f] px-3 py-2 text-xs leading-relaxed text-white focus:border-[#9478FF] focus:outline-none"
            />
          </div>

          <EditableListSection
            label="3. Functional Requirements"
            items={workspaceState.functional_requirements}
            placeholder="Add verified functional requirement..."
            addButtonLabel="Add Req"
            onChange={(next) => updateField("functional_requirements", next)}
          />

          <EditableListSection
            label="4. Non-Functional Requirements"
            items={workspaceState.non_functional_requirements}
            placeholder="Add non-functional requirement or constraint..."
            addButtonLabel="Add Req"
            onChange={(next) => updateField("non_functional_requirements", next)}
          />

          <div className="rounded-xl border border-white/[0.08] bg-[#151515] p-3">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                5. Project Scope
              </label>
              {isTbcValue(workspaceState.project_scope) && (
                <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                  To Be Confirmed
                </span>
              )}
            </div>
            <textarea
              rows={2}
              value={workspaceState.project_scope}
              onChange={(e) => updateField("project_scope", e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#0d0d0f] px-3 py-2 text-xs leading-relaxed text-white focus:border-[#9478FF] focus:outline-none"
            />
          </div>

          <EditableListSection
            label="6. Out-of-Scope Items"
            items={workspaceState.out_of_scope_items}
            placeholder="Add explicit exclusion agreed with client..."
            addButtonLabel="Add Item"
            onChange={(next) => updateField("out_of_scope_items", next)}
          />

          <div className="rounded-xl border border-white/[0.08] bg-[#151515] p-3">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                7. Technical Considerations
              </label>
              {isTbcValue(workspaceState.technical_considerations) && (
                <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                  To Be Confirmed
                </span>
              )}
            </div>
            <textarea
              rows={2}
              value={workspaceState.technical_considerations}
              onChange={(e) => updateField("technical_considerations", e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#0d0d0f] px-3 py-2 text-xs leading-relaxed text-white focus:border-[#9478FF] focus:outline-none"
            />
          </div>

          {/* Constraints Grid */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {(
              [
                ["target_timeline", "Target Timeline"],
                ["budget_and_constraints", "Budget & Constraints"],
                ["content_ownership", "Content Ownership"],
                ["definition_of_done", "Definition of Done"],
              ] as const
            ).map(([fieldKey, label]) => {
              const val = workspaceState[fieldKey];
              const unresolved = isTbcValue(val);
              return (
                <div
                  key={fieldKey}
                  className="rounded-xl border border-white/[0.08] bg-[#151515] p-3"
                >
                  <div className="mb-1 flex items-center justify-between gap-1.5">
                    <span className="text-[11px] font-semibold text-zinc-300">{label}</span>
                    {unresolved && (
                      <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-amber-300">
                        To Be Confirmed
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={val}
                    onChange={(e) => updateField(fieldKey, e.target.value)}
                    className={`w-full rounded-lg border bg-[#0d0d0f] px-2.5 py-1.5 text-xs focus:border-[#9478FF] focus:outline-none ${
                      unresolved
                        ? "border-amber-500/30 text-amber-200"
                        : "border-white/10 text-white"
                    }`}
                  />
                </div>
              );
            })}
          </div>

          <EditableListSection
            label="8. Assumptions (Never Auto-Confirmed)"
            items={workspaceState.assumptions}
            placeholder="Note an unverified assumption..."
            addButtonLabel="Add Note"
            onChange={(next) => updateField("assumptions", next)}
          />

          <EditableListSection
            label="9. Items To Be Confirmed"
            items={workspaceState.to_be_confirmed_items}
            placeholder="Add open decision needing client confirmation..."
            addButtonLabel="Add TBC"
            tbcHighlight
            onChange={(next) => updateField("to_be_confirmed_items", next)}
          />
        </div>
      )}

      {/* TAB B: DELIVERABLES CHECKLIST */}
      {activeTab === "checklist" && (
        <div className="mt-3.5 max-h-[540px] space-y-3 overflow-y-auto pr-1">
          <div className="rounded-xl border border-white/[0.08] bg-[#151515] p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-white">Deliverables Progress</span>
              <span className="font-bold tabular-nums text-[#c8b9ff]">
                {completedChecklist} / {totalChecklist} completed ({checklistPct}%)
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#9478FF] to-emerald-400 transition-all duration-300"
                style={{ width: `${checklistPct}%` }}
              />
            </div>
          </div>

          <div className="space-y-2">
            {workspaceState.checklist.length === 0 ? (
              <p className="rounded-xl border border-dashed border-white/12 p-4 text-center text-xs text-zinc-500">
                No deliverables listed yet. Add one below.
              </p>
            ) : (
              workspaceState.checklist.map((row) => (
                <div
                  key={row.id}
                  className="flex items-start gap-2.5 rounded-xl border border-white/[0.08] bg-[#151515] p-3"
                >
                  <button
                    type="button"
                    aria-label={`Toggle deliverable ${row.title}`}
                    onClick={() =>
                      updateField(
                        "checklist",
                        workspaceState.checklist.map((item) =>
                          item.id === row.id ? { ...item, checked: !item.checked } : item
                        )
                      )
                    }
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                      row.checked
                        ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                        : "border-white/25 bg-[#0b0b0c] text-transparent hover:border-[#9478FF]"
                    }`}
                  >
                    <CheckSquare className="h-3.5 w-3.5" />
                  </button>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <input
                      type="text"
                      value={row.title}
                      onChange={(e) =>
                        updateField(
                          "checklist",
                          workspaceState.checklist.map((item) =>
                            item.id === row.id ? { ...item, title: e.target.value } : item
                          )
                        )
                      }
                      className={`w-full rounded-lg border border-white/10 bg-[#0d0d0f] px-2.5 py-1 text-xs font-medium focus:border-[#9478FF] focus:outline-none ${
                        row.checked ? "text-zinc-400 line-through" : "text-white"
                      }`}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                      <span className="truncate text-zinc-500">Source: {row.source_ref}</span>
                      <button
                        type="button"
                        onClick={() =>
                          updateField(
                            "checklist",
                            workspaceState.checklist.map((item) =>
                              item.id === row.id
                                ? {
                                    ...item,
                                    status:
                                      item.status === "Confirmed"
                                        ? "To be confirmed"
                                        : "Confirmed",
                                  }
                                : item
                            )
                          )
                        }
                        className={`rounded-full border px-2 py-0.5 font-semibold transition ${
                          row.status === "Confirmed"
                            ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                            : "border-amber-500/35 bg-amber-500/10 text-amber-300"
                        }`}
                      >
                        {row.status}
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    aria-label="Delete deliverable"
                    onClick={() =>
                      updateField(
                        "checklist",
                        workspaceState.checklist.filter((item) => item.id !== row.id)
                      )
                    }
                    className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-rose-500/10 hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-dashed border-white/15 bg-[#0b0b0c] p-2.5">
            <input
              type="text"
              value={newDeliverableTitle}
              onChange={(e) => setNewDeliverableTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addDeliverable();
                }
              }}
              placeholder="Add custom deliverable (e.g., Responsive mobile breakpoints QA)..."
              className="flex-1 rounded-lg border border-white/10 bg-[#151515] px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-[#9478FF] focus:outline-none"
            />
            <button
              type="button"
              onClick={addDeliverable}
              className="inline-flex items-center gap-1 rounded-lg bg-[#9478FF] px-3 py-1.5 text-xs font-semibold text-black hover:bg-[#a992ff]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>
        </div>
      )}

      {/* TAB C: CLIENT QUESTIONS */}
      {activeTab === "questions" && (
        <div className="mt-3.5 max-h-[540px] space-y-3 overflow-y-auto pr-1">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#151515] px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-white">Clarification Queue</span>
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                {openQuestionsCount} open
              </span>
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                {resolvedQuestionsCount} resolved
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                void handleCopy(
                  "questions-tab",
                  formatQuestionsAsPlainText(
                    workspaceState.questions,
                    workspaceState.project_title
                  ),
                  "Open client questions copied"
                )
              }
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#c8b9ff] hover:text-white"
            >
              <Copy className="h-3 w-3" />
              Copy All Open
            </button>
          </div>

          <div className="space-y-2.5">
            {workspaceState.questions.map((q) => (
              <div
                key={q.id}
                className={`rounded-xl border p-3 transition ${
                  q.resolved
                    ? "border-emerald-500/25 bg-emerald-500/[0.04] opacity-80"
                    : "border-white/[0.08] bg-[#151515]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      aria-label="Question priority"
                      value={q.priority}
                      onChange={(e) =>
                        updateField(
                          "questions",
                          workspaceState.questions.map((item) =>
                            item.id === q.id
                              ? { ...item, priority: e.target.value as PriorityLevel }
                              : item
                          )
                        )
                      }
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold focus:outline-none ${priorityStyle(
                        q.priority
                      )}`}
                    >
                      <option value="High" className="bg-[#151515] text-white">
                        High
                      </option>
                      <option value="Medium" className="bg-[#151515] text-white">
                        Medium
                      </option>
                      <option value="Low" className="bg-[#151515] text-white">
                        Low
                      </option>
                    </select>
                    <span className="rounded-md border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[10px] text-zinc-300">
                      {q.category}
                    </span>
                    {q.related_to && (
                      <span className="rounded-md border border-[#9478FF]/25 bg-[#9478FF]/10 px-2 py-0.5 text-[10px] text-[#d2c5ff]">
                        {q.related_to}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        updateField(
                          "questions",
                          workspaceState.questions.map((item) =>
                            item.id === q.id ? { ...item, resolved: !item.resolved } : item
                          )
                        )
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-semibold transition ${
                        q.resolved
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                          : "border-white/12 bg-[#0d0d0f] text-zinc-300 hover:border-emerald-400/50 hover:text-emerald-200"
                      }`}
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      {q.resolved ? "Resolved" : "Mark Resolved"}
                    </button>
                    <button
                      type="button"
                      aria-label="Copy single question"
                      onClick={() =>
                        void handleCopy(
                          `q-${q.id}`,
                          q.question,
                          "Question copied to clipboard"
                        )
                      }
                      className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
                    >
                      {copiedKey === `q-${q.id}` ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label="Delete question"
                      onClick={() =>
                        updateField(
                          "questions",
                          workspaceState.questions.filter((item) => item.id !== q.id)
                        )
                      }
                      className="rounded-lg p-1.5 text-zinc-500 transition hover:bg-rose-500/10 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <textarea
                  rows={2}
                  value={q.question}
                  onChange={(e) =>
                    updateField(
                      "questions",
                      workspaceState.questions.map((item) =>
                        item.id === q.id ? { ...item, question: e.target.value } : item
                      )
                    )
                  }
                  className={`mt-2 w-full rounded-lg border border-white/10 bg-[#0d0d0f] px-2.5 py-1.5 text-xs leading-relaxed focus:border-[#9478FF] focus:outline-none ${
                    q.resolved ? "text-zinc-400 line-through" : "text-white"
                  }`}
                />
                <input
                  type="text"
                  value={q.reason}
                  onChange={(e) =>
                    updateField(
                      "questions",
                      workspaceState.questions.map((item) =>
                        item.id === q.id ? { ...item, reason: e.target.value } : item
                      )
                    )
                  }
                  placeholder="Reason for asking..."
                  className="mt-1.5 w-full rounded-lg border border-white/5 bg-[#0b0b0c] px-2.5 py-1 text-[11px] text-zinc-400 focus:border-[#9478FF] focus:outline-none"
                />
              </div>
            ))}
          </div>

          {/* Add Custom Question */}
          <div className="space-y-2 rounded-xl border border-dashed border-white/15 bg-[#0b0b0c] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-zinc-300">
                Add Custom Question
              </span>
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="New question priority"
                  value={newQuestionPriority}
                  onChange={(e) => setNewQuestionPriority(e.target.value as PriorityLevel)}
                  className="rounded-lg border border-white/12 bg-[#151515] px-2 py-1 text-[11px] text-white"
                >
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
                <select
                  aria-label="New question category"
                  value={newQuestionCategory}
                  onChange={(e) =>
                    setNewQuestionCategory(e.target.value as RequirementCategory)
                  }
                  className="rounded-lg border border-white/12 bg-[#151515] px-2 py-1 text-[11px] text-white"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <input
              type="text"
              value={newQuestionText}
              onChange={(e) => setNewQuestionText(e.target.value)}
              placeholder="Write a clear clarification question for your client..."
              className="w-full rounded-lg border border-white/10 bg-[#151515] px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-[#9478FF] focus:outline-none"
            />
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newQuestionReason}
                onChange={(e) => setNewQuestionReason(e.target.value)}
                placeholder="Reason this decision blocks development..."
                className="flex-1 rounded-lg border border-white/10 bg-[#151515] px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-[#9478FF] focus:outline-none"
              />
              <button
                type="button"
                onClick={addQuestion}
                className="inline-flex items-center gap-1 rounded-lg bg-[#9478FF] px-3 py-1.5 text-xs font-semibold text-black hover:bg-[#a992ff]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
