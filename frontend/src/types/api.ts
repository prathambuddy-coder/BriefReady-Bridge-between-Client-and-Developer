export type RequirementCategory =
  | "Scope & Deliverables"
  | "Features & Functionality"
  | "Design & UX"
  | "Technical Constraints"
  | "Timeline & Budget"
  | "Ownership & Acceptance";

export type PriorityLevel = "High" | "Medium" | "Low";

export interface TextSpan {
  start: number;
  end: number;
}

export interface ConfirmedItem {
  id: string;
  category: RequirementCategory;
  statement: string;
  exact_quote: string;
  span: TextSpan | null;
}

export interface UnclearItem {
  id: string;
  category: RequirementCategory;
  vague_phrase: string;
  ambiguity_reason: string;
  suggested_question: string;
  span: TextSpan | null;
}

export interface MissingItem {
  id: string;
  category: RequirementCategory;
  missing_decision: string;
  priority: PriorityLevel;
  suggested_question: string;
  quote: null;
}

export interface DimensionStatus {
  dimension: RequirementCategory;
  confirmed_count: number;
  unclear_count: number;
  missing_count: number;
  status: "Settled" | "Needs Clarification" | "Missing";
}

export interface CompletenessSummary {
  settled_dimensions: number;
  total_dimensions: number;
  percentage: number;
  note: string;
  dimensions: DimensionStatus[];
}

export interface DraftBrief {
  project_goal: string;
  confirmed_requirements: string[];
  target_timeline: string;
  budget_and_constraints: string;
  content_ownership: string;
  definition_of_done: string;
  unresolved_fields: string[];
}

export interface DeliverableItem {
  id: string;
  title: string;
  status: "Confirmed" | "To be confirmed";
  source_ref: string;
}

export interface ClientQuestion {
  id: string;
  priority: PriorityLevel;
  category: RequirementCategory;
  question: string;
  reason: string;
}

export interface BriefAnalysisResponse {
  mode: "phase1_stub" | "ollama_live" | "cloud_api";
  model_used: string;
  original_request: string;
  confirmed_items: ConfirmedItem[];
  unclear_items: UnclearItem[];
  missing_items: MissingItem[];
  completeness_summary: CompletenessSummary;
  draft_brief: DraftBrief;
  deliverables_checklist: DeliverableItem[];
  prioritized_questions: ClientQuestion[];
  warnings: string[];
  history_id?: number | null;
}

export interface HelpBriefContext {
  project_goal?: string | null;
  settled_dimensions: number;
  total_dimensions: number;
  completeness_percentage: number;
  confirmed_statements: string[];
  unclear_phrases: string[];
  missing_decisions: string[];
  pending_questions: string[];
}

export interface HelpResponse {
  mode: "phase1_stub" | "rag_live";
  answer: string;
  grounded: boolean;
  model_used?: string | null;
  sources: string[];
  refusal_reason: string | null;
}

export interface HealthResponse {
  status: "ok";
  service: string;
  version: string;
  llm_mode: "local_ollama" | "adaption_api";
  ollama_base_url: string;
  ollama_model: string;
  rag_ollama_model: string;
  ollama_reachable: boolean;
  available_models: string[];
}

export type AccountRole = "Freelancer" | "Small Team / Agency" | "Project Coordinator";

export interface UserPublic {
  id: number;
  full_name: string;
  email: string;
  role: string;
  created_at: string;
}

export interface RegisterResponse {
  user: UserPublic;
  message: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: "bearer";
  user: UserPublic;
}

export type AnalysisStatusLabel = "Completed" | "Needs Clarification" | "Incomplete";

export interface EditableChecklistRow {
  id: string;
  title: string;
  status: "Confirmed" | "To be confirmed";
  source_ref: string;
  checked: boolean;
}

export interface EditableQuestionRow {
  id: string;
  priority: PriorityLevel;
  category: RequirementCategory;
  question: string;
  reason: string;
  related_to?: string | null;
  resolved: boolean;
}

export interface WorkspaceState {
  project_title: string;
  project_overview: string;
  project_objectives: string;
  functional_requirements: string[];
  non_functional_requirements: string[];
  project_scope: string;
  out_of_scope_items: string[];
  technical_considerations: string;
  assumptions: string[];
  to_be_confirmed_items: string[];
  target_timeline: string;
  budget_and_constraints: string;
  content_ownership: string;
  definition_of_done: string;
  checklist: EditableChecklistRow[];
  questions: EditableQuestionRow[];
}

export interface AnalysisHistoryEntry {
  id: number;
  request_preview: string;
  project_goal: string;
  request_text: string;
  confirmed_count: number;
  unclear_count: number;
  missing_count: number;
  completeness_percentage: number;
  analysis_status: AnalysisStatusLabel;
  identified_requirements_count: number;
  unresolved_questions_count: number;
  created_at: string;
  updated_at: string;
  analysis: BriefAnalysisResponse;
  workspace_state?: WorkspaceState | null;
}

export interface HelpHistoryEntry {
  id: number;
  question: string;
  answer: string;
  grounded: boolean;
  sources: string[];
  created_at: string;
}

export interface UserHistoryResponse {
  total_queries: number;
  analysis_count: number;
  help_count: number;
  completed_analyses: number;
  pending_clarifications: number;
  recently_updated_count: number;
  items: AnalysisHistoryEntry[];
  help_items: HelpHistoryEntry[];
}

export interface DeleteHistoryResponse {
  deleted_count: number;
  message: string;
}

export interface DocumentExtractResponse {
  filename: string;
  extracted_text: string;
  char_count: number;
  truncated: boolean;
  warning: string | null;
}

export interface ExportBriefRequest {
  project_title: string;
  completeness_percentage: number;
  settled_dimensions: number;
  total_dimensions: number;
  workspace_state: WorkspaceState;
  confirmed_items: ConfirmedItem[];
  unclear_items: UnclearItem[];
  missing_items: MissingItem[];
  warnings: string[];
}
