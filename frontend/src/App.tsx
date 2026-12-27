import { useCallback, useEffect, useRef, useState } from "react";
import { MotionConfig } from "motion/react";
import {
  analyzeRequest,
  AuthExpiredError,
  clearAuthToken,
  clearUserHistory,
  deleteHistoryEntry,
  downloadBriefExport,
  fetchCurrentUser,
  fetchUserHistory,
  getAuthToken,
  logoutAccount,
  saveBriefWorkspace,
} from "./api/client";
import AuthPage from "./components/AuthPage";
import BriefOutputPanel from "./components/BriefOutputPanel";
import ConfirmModal from "./components/ConfirmModal";
import DashboardNavbar, { type AppSection } from "./components/DashboardNavbar";
import DashboardOverview from "./components/DashboardOverview";
import HelpCentreView from "./components/HelpCentreView";
import HelpWidget from "./components/HelpWidget";
import LandingPage from "./components/LandingPage";
import MyBriefsView from "./components/MyBriefsView";
import RequestPanel, { SAMPLE_PRESETS } from "./components/RequestPanel";
import ReviewPanel from "./components/ReviewPanel";
import { DashboardAuroraBackdrop, ScrollReveal } from "./components/ScrollReveal";
import SettingsView from "./components/SettingsView";
import ToastContainer, { type ToastKind, type ToastMessage } from "./components/ToastContainer";
import WorkflowStepper, { type WorkflowStepNumber } from "./components/WorkflowStepper";
import type {
  AnalysisHistoryEntry,
  BriefAnalysisResponse,
  ExportBriefRequest,
  UserHistoryResponse,
  UserPublic,
  WorkspaceState,
} from "./types/api";
import {
  buildHelpBriefContext,
  buildWorkspaceStateFromAnalysis,
} from "./utils/workspaceState";

type DeleteTarget =
  | { type: "single"; entry: AnalysisHistoryEntry }
  | { type: "all" }
  | null;

export default function App() {
  const [user, setUser] = useState<UserPublic | null>(null);
  const [checkingSession, setCheckingSession] = useState<boolean>(() =>
    Boolean(getAuthToken())
  );
  const [unauthView, setUnauthView] = useState<"landing" | "auth">("landing");
  const [authInitialMode, setAuthInitialMode] = useState<"login" | "register">("login");

  const [activeSection, setActiveSection] = useState<AppSection>("dashboard");
  const [workflowStep, setWorkflowStep] = useState<WorkflowStepNumber>(1);

  const [history, setHistory] = useState<UserHistoryResponse | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [activeHistoryId, setActiveHistoryId] = useState<number | null>(null);

  const [requestText, setRequestText] = useState(SAMPLE_PRESETS[0].text);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<BriefAnalysisResponse | null>(null);
  const [workspaceState, setWorkspaceState] = useState<WorkspaceState | null>(null);
  const [workspaceDirty, setWorkspaceDirty] = useState(false);
  const [savingWorkspace, setSavingWorkspace] = useState(false);

  const [exportingFormat, setExportingFormat] = useState<"pdf" | "docx" | null>(null);
  const [exportingEntryId, setExportingEntryId] = useState<number | null>(null);

  const [isEditingInput, setIsEditingInput] = useState(true);
  const [activeHighlightId, setActiveHighlightId] = useState<string | null>(null);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [assistantPrompt, setAssistantPrompt] = useState<{
    id: number;
    text: string;
  } | null>(null);

  const step1Ref = useRef<HTMLDivElement | null>(null);
  const step2Ref = useRef<HTMLDivElement | null>(null);
  const step3Ref = useRef<HTMLDivElement | null>(null);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (
      kind: ToastKind,
      title: string,
      description?: string,
      autoDismissMs = 4000
    ): string => {
      const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, kind, title, description }]);
      if (kind !== "progress" && autoDismissMs > 0) {
        window.setTimeout(() => dismissToast(id), autoDismissMs);
      }
      return id;
    },
    [dismissToast]
  );

  const resetWorkspaceDraft = useCallback(() => {
    setAnalysis(null);
    setWorkspaceState(null);
    setWorkspaceDirty(false);
    setAnalyzeError(null);
    setActiveHighlightId(null);
    setActiveHistoryId(null);
    setIsEditingInput(true);
    setWorkflowStep(1);
  }, []);

  const handleSessionExpired = useCallback(() => {
    clearAuthToken();
    setUser(null);
    setUnauthView("landing");
    setHistory(null);
    setRequestText(SAMPLE_PRESETS[0].text);
    resetWorkspaceDraft();
    setActiveSection("dashboard");
  }, [resetWorkspaceDraft]);

  const refreshHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const data = await fetchUserHistory();
      setHistory(data);
    } catch (err) {
      if (err instanceof AuthExpiredError) {
        handleSessionExpired();
      }
    } finally {
      setHistoryLoading(false);
    }
  }, [handleSessionExpired]);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setCheckingSession(false);
      return;
    }

    let cancelled = false;
    fetchCurrentUser()
      .then((profile) => {
        if (!cancelled) setUser(profile);
      })
      .catch(() => {
        clearAuthToken();
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setCheckingSession(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setHistory(null);
      setActiveHistoryId(null);
      return;
    }
    void refreshHistory();
  }, [user, refreshHistory]);

  const handleAuthenticated = (loggedInUser: UserPublic) => {
    resetWorkspaceDraft();
    setRequestText(SAMPLE_PRESETS[0].text);
    setActiveSection("dashboard");
    setUser(loggedInUser);
  };

  const handleSignOut = async () => {
    await logoutAccount();
    setUser(null);
    setUnauthView("landing");
    setHistory(null);
    resetWorkspaceDraft();
    setRequestText(SAMPLE_PRESETS[0].text);
    setActiveSection("dashboard");
  };

  const handleCreateNewBrief = () => {
    resetWorkspaceDraft();
    setRequestText("");
    setActiveSection("dashboard");
    window.setTimeout(() => {
      step1Ref.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 60);
  };

  const handleSelectStep = (step: WorkflowStepNumber) => {
    setWorkflowStep(step);
    const targetRef = step === 1 ? step1Ref : step === 2 ? step2Ref : step3Ref;
    targetRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const handleAnalyze = async () => {
    if (analyzing) return;
    setAnalyzing(true);
    setAnalyzeError(null);
    setActiveHighlightId(null);
    setWorkflowStep(2);

    try {
      const analysisData = await analyzeRequest(requestText);
      const initialWorkspace = buildWorkspaceStateFromAnalysis(analysisData);
      setAnalysis(analysisData);
      setWorkspaceState(initialWorkspace);
      setWorkspaceDirty(false);
      setIsEditingInput(false);
      setActiveHistoryId(analysisData.history_id ?? null);
      setWorkflowStep(3);
      pushToast(
        "success",
        "Brief audit complete",
        `${analysisData.confirmed_items.length} explicit · ${analysisData.unclear_items.length} ambiguous · ${analysisData.missing_items.length} missing`
      );
      await refreshHistory();
    } catch (err) {
      if (err instanceof AuthExpiredError) {
        handleSessionExpired();
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : "Unable to analyze the request right now. Please try again.";
      setAnalyzeError(message);
      setWorkflowStep(1);
      pushToast("error", "Analysis failed", message);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleOpenBriefEntry = (entry: AnalysisHistoryEntry) => {
    const resolvedState = buildWorkspaceStateFromAnalysis(
      entry.analysis,
      entry.workspace_state
    );
    setRequestText(entry.request_text);
    setAnalysis(entry.analysis);
    setWorkspaceState(resolvedState);
    setWorkspaceDirty(false);
    setActiveHistoryId(entry.id);
    setAnalyzeError(null);
    setActiveHighlightId(null);
    setIsEditingInput(false);
    setWorkflowStep(3);
    setActiveSection("dashboard");
    pushToast(
      "info",
      "Brief loaded",
      resolvedState.project_title || entry.project_goal || "Ready to continue editing."
    );
  };

  const handleSaveWorkspace = async () => {
    if (!activeHistoryId || !workspaceState || savingWorkspace) return;
    setSavingWorkspace(true);
    try {
      const updated = await saveBriefWorkspace(activeHistoryId, workspaceState);
      setWorkspaceDirty(false);
      setHistory((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((row) => (row.id === updated.id ? updated : row)),
            }
          : prev
      );
      await refreshHistory();
      pushToast("success", "Changes saved", "Brief, deliverables, and questions synced to your account.");
    } catch (err) {
      if (err instanceof AuthExpiredError) {
        handleSessionExpired();
        return;
      }
      pushToast(
        "error",
        "Could not save changes",
        err instanceof Error ? err.message : "Please try again."
      );
    } finally {
      setSavingWorkspace(false);
    }
  };

  const runExport = async (
    format: "pdf" | "docx",
    payload: ExportBriefRequest,
    entryIdForSpinner?: number
  ) => {
    if (entryIdForSpinner !== undefined) {
      setExportingEntryId(entryIdForSpinner);
    } else {
      setExportingFormat(format);
    }
    const progressToastId = pushToast(
      "progress",
      `Generating ${format.toUpperCase()} document...`,
      `Preparing "${payload.project_title}" with evidence tables.`
    );
    try {
      const downloadedName = await downloadBriefExport(format, payload);
      dismissToast(progressToastId);
      pushToast("success", `${format.toUpperCase()} exported`, `Downloaded ${downloadedName}`);
    } catch (err) {
      dismissToast(progressToastId);
      if (err instanceof AuthExpiredError) {
        handleSessionExpired();
        return;
      }
      pushToast(
        "error",
        "Export failed",
        err instanceof Error ? err.message : `Could not generate ${format.toUpperCase()} file.`
      );
    } finally {
      setExportingFormat(null);
      setExportingEntryId(null);
    }
  };

  const handleExportActiveWorkspace = async (format: "pdf" | "docx") => {
    if (!analysis || !workspaceState) return;
    await runExport(format, {
      project_title: workspaceState.project_title || analysis.draft_brief.project_goal || "BriefReady Project Brief",
      completeness_percentage: analysis.completeness_summary.percentage,
      settled_dimensions: analysis.completeness_summary.settled_dimensions,
      total_dimensions: analysis.completeness_summary.total_dimensions,
      workspace_state: workspaceState,
      confirmed_items: analysis.confirmed_items,
      unclear_items: analysis.unclear_items,
      missing_items: analysis.missing_items,
      warnings: analysis.warnings,
    });
  };

  const handleExportSavedEntry = async (
    entry: AnalysisHistoryEntry,
    format: "pdf" | "docx"
  ) => {
    const resolvedState = buildWorkspaceStateFromAnalysis(
      entry.analysis,
      entry.workspace_state
    );
    await runExport(
      format,
      {
        project_title: resolvedState.project_title || entry.project_goal || "BriefReady Project Brief",
        completeness_percentage: entry.analysis.completeness_summary.percentage,
        settled_dimensions: entry.analysis.completeness_summary.settled_dimensions,
        total_dimensions: entry.analysis.completeness_summary.total_dimensions,
        workspace_state: resolvedState,
        confirmed_items: entry.analysis.confirmed_items,
        unclear_items: entry.analysis.unclear_items,
        missing_items: entry.analysis.missing_items,
        warnings: entry.analysis.warnings,
      },
      entry.id
    );
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleteBusy) return;
    setDeleteBusy(true);
    try {
      if (deleteTarget.type === "single") {
        await deleteHistoryEntry(deleteTarget.entry.id);
        if (activeHistoryId === deleteTarget.entry.id) {
          resetWorkspaceDraft();
        }
        pushToast("success", "Brief removed", "Deleted from your saved workspace.");
      } else {
        await clearUserHistory();
        resetWorkspaceDraft();
        pushToast("success", "History cleared", "All saved briefs and logs were removed.");
      }
      setDeleteTarget(null);
      await refreshHistory();
    } catch (err) {
      if (err instanceof AuthExpiredError) {
        handleSessionExpired();
        return;
      }
      pushToast(
        "error",
        "Delete failed",
        err instanceof Error ? err.message : "Unable to remove history entry."
      );
    } finally {
      setDeleteBusy(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#080808] p-6">
        <div className="flex items-center gap-3 text-sm font-medium text-zinc-300">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-[#9478FF] border-t-transparent" />
          <span>Verifying your session...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    if (unauthView === "landing") {
      return (
        <LandingPage
          onOpenAuth={(mode) => {
            setAuthInitialMode(mode);
            setUnauthView("auth");
          }}
        />
      );
    }
    return (
      <AuthPage
        key={authInitialMode}
        initialMode={authInitialMode}
        onBack={() => setUnauthView("landing")}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const allQuestionsResolved = Boolean(
    workspaceState &&
      workspaceState.questions.length > 0 &&
      workspaceState.questions.every((q) => q.resolved)
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative flex min-h-screen flex-col bg-[#080808] text-white">
        <DashboardAuroraBackdrop />

        <DashboardNavbar
          user={user}
          activeSection={activeSection}
          onSelectSection={setActiveSection}
          onCreateNewBrief={handleCreateNewBrief}
          onLogout={handleSignOut}
        />

        <main className="relative z-10 mx-auto w-full max-w-[1440px] flex-1 space-y-5 px-4 py-6 sm:px-6 lg:px-8">
          {activeSection === "dashboard" && (
            <>
              <ScrollReveal delay={0.02} yOffset={20}>
                <DashboardOverview
                  user={user}
                  history={history}
                  historyLoading={historyLoading}
                  onCreateNewBrief={handleCreateNewBrief}
                  onOpenBrief={handleOpenBriefEntry}
                  onViewHistory={() => setActiveSection("history")}
                />
              </ScrollReveal>

              <ScrollReveal delay={0.08} yOffset={22}>
                <WorkflowStepper
                  currentStep={workflowStep}
                  hasAnalysis={Boolean(analysis)}
                  analyzing={analyzing}
                  hasResolvedAllQuestions={allQuestionsResolved}
                  onSelectStep={handleSelectStep}
                />
              </ScrollReveal>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3">
                <ScrollReveal delay={0.06} yOffset={28} className="min-w-0">
                  <div ref={step1Ref} className="h-full min-w-0">
                    <RequestPanel
                      requestText={requestText}
                      onChangeText={(val) => {
                        setRequestText(val);
                        setWorkflowStep(1);
                      }}
                      onAnalyze={handleAnalyze}
                      analyzing={analyzing}
                      analyzeError={analyzeError}
                      analysis={analysis}
                      isEditingInput={isEditingInput}
                      onToggleEditInput={setIsEditingInput}
                      activeHighlightId={activeHighlightId}
                      onSelectHighlight={setActiveHighlightId}
                      onFileExtracted={(filename, warning) =>
                        pushToast(
                          "success",
                          `Extracted ${filename}`,
                          warning || "Document text loaded into Step 1 editor."
                        )
                      }
                      onFileError={(msg) => pushToast("error", "File upload failed", msg)}
                    />
                  </div>
                </ScrollReveal>

                <ScrollReveal delay={0.14} yOffset={28} className="min-w-0">
                  <div ref={step2Ref} className="h-full min-w-0">
                    <ReviewPanel
                      analysis={analysis}
                      analyzing={analyzing}
                      activeHighlightId={activeHighlightId}
                      onSelectHighlight={(itemId) => {
                        setActiveHighlightId(itemId);
                        if (itemId) setIsEditingInput(false);
                        setWorkflowStep(2);
                      }}
                    />
                  </div>
                </ScrollReveal>

                <ScrollReveal delay={0.22} yOffset={28} className="min-w-0 lg:col-span-2 xl:col-span-1">
                  <div ref={step3Ref} className="h-full min-w-0">
                    <BriefOutputPanel
                      analysis={analysis}
                      workspaceState={workspaceState}
                      onChangeWorkspace={(next) => {
                        setWorkspaceState(next);
                        setWorkspaceDirty(true);
                        setWorkflowStep(3);
                      }}
                      onResetWorkspace={() => {
                        if (!analysis) return;
                        setWorkspaceState(buildWorkspaceStateFromAnalysis(analysis));
                        setWorkspaceDirty(true);
                        pushToast("info", "Workspace reset", "Restored original audit values.");
                      }}
                      onSaveWorkspace={handleSaveWorkspace}
                      savingWorkspace={savingWorkspace}
                      dirty={workspaceDirty}
                      canPersist={activeHistoryId !== null}
                      onExportPdf={() => handleExportActiveWorkspace("pdf")}
                      onExportDocx={() => handleExportActiveWorkspace("docx")}
                      exportingFormat={exportingFormat}
                      onCopySuccess={(label) => pushToast("success", "Copied", label)}
                    />
                  </div>
                </ScrollReveal>
              </div>
            </>
          )}

          {activeSection === "history" && (
            <ScrollReveal delay={0.04} yOffset={24}>
              <MyBriefsView
                history={history}
                loading={historyLoading}
                activeHistoryId={activeHistoryId}
                exportingEntryId={exportingEntryId}
                onOpenBrief={handleOpenBriefEntry}
                onExportBrief={handleExportSavedEntry}
                onRequestDeleteEntry={(entry) => setDeleteTarget({ type: "single", entry })}
                onRequestClearAll={() => setDeleteTarget({ type: "all" })}
                onCreateNewBrief={handleCreateNewBrief}
              />
            </ScrollReveal>
          )}

          {activeSection === "help" && (
            <ScrollReveal delay={0.04} yOffset={24}>
              <HelpCentreView
                onAskAssistant={(prompt) =>
                  setAssistantPrompt({ id: Date.now(), text: prompt })
                }
              />
            </ScrollReveal>
          )}

          {activeSection === "settings" && (
            <ScrollReveal delay={0.04} yOffset={24}>
              <SettingsView
                user={user}
                history={history}
                onUserUpdated={(updated) => setUser(updated)}
                onSuccessToast={(title, description) =>
                  pushToast("success", title, description)
                }
                onErrorToast={(title, description) =>
                  pushToast("error", title, description)
                }
              />
            </ScrollReveal>
          )}
        </main>

        <HelpWidget
          currentView={activeSection}
          briefContext={buildHelpBriefContext(analysis, workspaceState)}
          externalPrompt={assistantPrompt}
          onHelpAnswered={() => void refreshHistory()}
        />

        <ConfirmModal
          open={deleteTarget !== null}
          busy={deleteBusy}
          title={
            deleteTarget?.type === "all"
              ? "Clear all saved history?"
              : "Delete saved brief?"
          }
          description={
            deleteTarget?.type === "all"
              ? "This permanently deletes every saved brief, edited workspace, and assistant log from your account."
              : `Are you sure you want to delete "${
                  deleteTarget?.entry.workspace_state?.project_title ||
                  deleteTarget?.entry.project_goal ||
                  deleteTarget?.entry.request_preview ||
                  "this brief"
                }"? This action cannot be undone.`
          }
          confirmLabel={deleteTarget?.type === "all" ? "Clear Everything" : "Delete Brief"}
          onCancel={() => {
            if (!deleteBusy) setDeleteTarget(null);
          }}
          onConfirm={() => void handleConfirmDelete()}
        />

        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>
    </MotionConfig>
  );
}
