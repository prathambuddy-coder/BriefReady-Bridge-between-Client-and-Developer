import type {
  BriefAnalysisResponse,
  EditableChecklistRow,
  EditableQuestionRow,
  HelpBriefContext,
  WorkspaceState,
} from "../types/api";

export function buildWorkspaceStateFromAnalysis(
  analysis: BriefAnalysisResponse,
  savedState?: WorkspaceState | null
): WorkspaceState {
  if (savedState && savedState.project_title) {
    return {
      ...savedState,
      functional_requirements: [...(savedState.functional_requirements ?? [])],
      non_functional_requirements: [...(savedState.non_functional_requirements ?? [])],
      out_of_scope_items: [...(savedState.out_of_scope_items ?? [])],
      assumptions: [...(savedState.assumptions ?? [])],
      to_be_confirmed_items: [...(savedState.to_be_confirmed_items ?? [])],
      checklist: (savedState.checklist ?? []).map((row) => ({ ...row })),
      questions: (savedState.questions ?? []).map((q) => ({ ...q })),
    };
  }

  const functionalReqs = analysis.confirmed_items
    .filter(
      (item) =>
        item.category === "Scope & Deliverables" ||
        item.category === "Features & Functionality" ||
        item.category === "Design & UX"
    )
    .map((item) => item.statement);

  const nonFunctionalReqs = analysis.confirmed_items
    .filter(
      (item) =>
        item.category === "Technical Constraints" ||
        item.category === "Timeline & Budget" ||
        item.category === "Ownership & Acceptance"
    )
    .map((item) => item.statement);

  const scopeItems = analysis.confirmed_items
    .filter((item) => item.category === "Scope & Deliverables")
    .map((item) => item.statement);

  const techItems = analysis.confirmed_items
    .filter((item) => item.category === "Technical Constraints")
    .map((item) => item.statement);

  const objectiveItems =
    scopeItems.length > 0
      ? scopeItems.join("; ")
      : analysis.draft_brief.project_goal || "To Be Confirmed";

  const assumptionsList: string[] = [
    ...analysis.warnings,
    ...analysis.unclear_items.map(
      (u) => `To Be Confirmed — do not treat ambiguous phrase "${u.vague_phrase}" as settled scope.`
    ),
  ];

  const tbcItems = Array.from(
    new Set([
      ...analysis.draft_brief.unresolved_fields.map((f) => `${f} (To Be Confirmed)`),
      ...analysis.missing_items.map(
        (m) => `[${m.category}] ${m.missing_decision} (To Be Confirmed)`
      ),
    ])
  );

  const checklist: EditableChecklistRow[] = analysis.deliverables_checklist.map((item) => ({
    id: item.id,
    title: item.title,
    status: item.status,
    source_ref: item.source_ref,
    checked: false,
  }));

  const questions: EditableQuestionRow[] = analysis.prioritized_questions.map((q) => {
    const relatedUnclear = analysis.unclear_items.find((u) => u.category === q.category);
    const relatedMissing = analysis.missing_items.find((m) => m.category === q.category);
    const relatedLabel = relatedUnclear
      ? `Unclear phrase: "${relatedUnclear.vague_phrase}"`
      : relatedMissing
      ? `Missing decision: ${relatedMissing.missing_decision}`
      : undefined;

    return {
      id: q.id,
      priority: q.priority,
      category: q.category,
      question: q.question,
      reason: q.reason,
      related_to: relatedLabel ?? null,
      resolved: false,
    };
  });

  return {
    project_title: analysis.draft_brief.project_goal || "Untitled Client Brief",
    project_overview: analysis.draft_brief.project_goal || "To Be Confirmed",
    project_objectives: objectiveItems,
    functional_requirements:
      functionalReqs.length > 0
        ? functionalReqs
        : analysis.draft_brief.confirmed_requirements.length > 0
        ? [...analysis.draft_brief.confirmed_requirements]
        : ["To Be Confirmed — no verified functional requirements yet."],
    non_functional_requirements:
      nonFunctionalReqs.length > 0
        ? nonFunctionalReqs
        : ["To Be Confirmed — performance, constraint, and acceptance details missing."],
    project_scope:
      scopeItems.length > 0
        ? scopeItems.join("\n")
        : analysis.draft_brief.confirmed_requirements.join("\n") || "To Be Confirmed",
    out_of_scope_items: [
      "To Be Confirmed — explicit exclusions should be verified with the client before sign-off.",
    ],
    technical_considerations:
      techItems.length > 0
        ? techItems.join("\n")
        : analysis.draft_brief.budget_and_constraints || "To Be Confirmed",
    assumptions:
      assumptionsList.length > 0
        ? assumptionsList
        : ["To Be Confirmed — unverified assumptions have not been accepted."],
    to_be_confirmed_items:
      tbcItems.length > 0 ? tbcItems : ["No unresolved items logged."],
    target_timeline: analysis.draft_brief.target_timeline || "To Be Confirmed",
    budget_and_constraints: analysis.draft_brief.budget_and_constraints || "To Be Confirmed",
    content_ownership: analysis.draft_brief.content_ownership || "To Be Confirmed",
    definition_of_done: analysis.draft_brief.definition_of_done || "To Be Confirmed",
    checklist,
    questions,
  };
}

export function formatBriefAsPlainText(
  ws: WorkspaceState,
  completeness: { percentage: number; settled: number; total: number }
): string {
  const today = new Date().toISOString().slice(0, 10);
  return [
    `BRIEFREADY — EVIDENCE-BACKED PROJECT BRIEF`,
    `Generated: ${today}`,
    `Project Title: ${ws.project_title}`,
    `Completeness Score: ${completeness.percentage}% (${completeness.settled}/${completeness.total} categories settled)`,
    ``,
    `1. PROJECT OVERVIEW`,
    ws.project_overview || "To Be Confirmed",
    ``,
    `2. PROJECT OBJECTIVES`,
    ws.project_objectives || "To Be Confirmed",
    ``,
    `3. FUNCTIONAL REQUIREMENTS (CONFIRMED)`,
    ...(ws.functional_requirements.length
      ? ws.functional_requirements.map((item) => `- ${item}`)
      : ["- To Be Confirmed"]),
    ``,
    `4. NON-FUNCTIONAL REQUIREMENTS & CONSTRAINTS`,
    ...(ws.non_functional_requirements.length
      ? ws.non_functional_requirements.map((item) => `- ${item}`)
      : ["- To Be Confirmed"]),
    ``,
    `5. PROJECT SCOPE`,
    ws.project_scope || "To Be Confirmed",
    ``,
    `6. OUT-OF-SCOPE ITEMS`,
    ...(ws.out_of_scope_items.length
      ? ws.out_of_scope_items.map((item) => `- ${item}`)
      : ["- To Be Confirmed"]),
    ``,
    `7. TECHNICAL CONSIDERATIONS`,
    ws.technical_considerations || "To Be Confirmed",
    ``,
    `8. DELIVERY CONSTRAINTS & OWNERSHIP`,
    `- Target Timeline: ${ws.target_timeline || "To Be Confirmed"}`,
    `- Budget & Constraints: ${ws.budget_and_constraints || "To Be Confirmed"}`,
    `- Content Ownership: ${ws.content_ownership || "To Be Confirmed"}`,
    `- Definition of Done: ${ws.definition_of_done || "To Be Confirmed"}`,
    ``,
    `9. UNCONFIRMED ASSUMPTIONS & GUARDRAILS`,
    ...(ws.assumptions.length ? ws.assumptions.map((a) => `- ${a}`) : ["- None"]),
    ``,
    `10. ITEMS TO BE CONFIRMED`,
    ...(ws.to_be_confirmed_items.length
      ? ws.to_be_confirmed_items.map((t) => `- ${t}`)
      : ["- None"]),
    ``,
    `11. DELIVERABLES CHECKLIST`,
    ...(ws.checklist.length
      ? ws.checklist.map((c) => `- [${c.checked ? "x" : " "}] ${c.title} (${c.status})`)
      : ["- To Be Confirmed"]),
    ``,
    `12. CLIENT CLARIFICATION QUESTIONS`,
    ...(ws.questions.length
      ? ws.questions.map(
          (q, idx) =>
            `${idx + 1}. [${q.priority}]${q.resolved ? " [Resolved]" : ""} ${q.question}\n   Reason: ${q.reason}`
        )
      : ["No open questions."]),
  ].join("\n");
}

export function formatQuestionsAsPlainText(
  questions: EditableQuestionRow[],
  projectTitle: string
): string {
  const openQuestions = questions.filter((q) => !q.resolved);
  const targetList = openQuestions.length > 0 ? openQuestions : questions;
  return [
    `Hi,`,
    ``,
    `Thank you for sharing the details for "${projectTitle}". Before locking scope and timelines, could you clarify these points?`,
    ``,
    ...targetList.map(
      (q, i) =>
        `${i + 1}. [${q.priority} Priority] ${q.question}${q.related_to ? ` (${q.related_to})` : ""}`
    ),
    ``,
    `Once confirmed, I will update the project brief and deliverables checklist accordingly.`,
  ].join("\n");
}

export function buildHelpBriefContext(
  analysis: BriefAnalysisResponse | null,
  workspace: WorkspaceState | null
): HelpBriefContext | undefined {
  if (!analysis) return undefined;
  return {
    project_goal: workspace?.project_title || analysis.draft_brief.project_goal,
    settled_dimensions: analysis.completeness_summary.settled_dimensions,
    total_dimensions: analysis.completeness_summary.total_dimensions,
    completeness_percentage: analysis.completeness_summary.percentage,
    confirmed_statements: analysis.confirmed_items.slice(0, 6).map((c) => c.statement),
    unclear_phrases: analysis.unclear_items
      .slice(0, 6)
      .map((u) => `"${u.vague_phrase}": ${u.ambiguity_reason}`),
    missing_decisions: analysis.missing_items
      .slice(0, 6)
      .map((m) => `[${m.category}] ${m.missing_decision}`),
    pending_questions: (workspace?.questions ?? analysis.prioritized_questions)
      .slice(0, 6)
      .map((q) => `[${q.priority}] ${q.question}`),
  };
}
