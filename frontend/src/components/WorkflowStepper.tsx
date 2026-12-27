import { Check, FileText, ListChecks, ShieldCheck } from "lucide-react";

export type WorkflowStepNumber = 1 | 2 | 3;

interface WorkflowStepperProps {
  currentStep: WorkflowStepNumber;
  hasAnalysis: boolean;
  analyzing: boolean;
  hasResolvedAllQuestions: boolean;
  onSelectStep?: (step: WorkflowStepNumber) => void;
}

const STEPS: Array<{
  step: WorkflowStepNumber;
  title: string;
  subtitle: string;
  icon: typeof FileText;
}> = [
  {
    step: 1,
    title: "Paste Client Message",
    subtitle: "Raw request text or uploaded brief",
    icon: FileText,
  },
  {
    step: 2,
    title: "Verify Quotes & Gaps",
    subtitle: "Explicit, ambiguous, missing, coverage",
    icon: ShieldCheck,
  },
  {
    step: 3,
    title: "Edit & Send Questions",
    subtitle: "Structured brief, checklist & exports",
    icon: ListChecks,
  },
];

export default function WorkflowStepper({
  currentStep,
  hasAnalysis,
  analyzing,
  hasResolvedAllQuestions,
  onSelectStep,
}: WorkflowStepperProps) {
  const resolveStatus = (step: WorkflowStepNumber): "completed" | "active" | "pending" => {
    if (analyzing) {
      if (step === 1) return "completed";
      if (step === 2) return "active";
      return "pending";
    }
    if (!hasAnalysis) {
      return step === 1 ? "active" : "pending";
    }
    if (step === 1) return currentStep === 1 ? "active" : "completed";
    if (step === 2) return currentStep === 2 ? "active" : "completed";
    return hasResolvedAllQuestions && currentStep !== 3 ? "completed" : currentStep === 3 ? "active" : "completed";
  };

  return (
    <section
      aria-label="Brief analysis workflow stages"
      className="rounded-2xl border border-white/[0.08] bg-[#111111]/86 px-4 py-3.5 backdrop-blur-md sm:px-6"
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3 md:gap-0">
        {STEPS.map(({ step, title, subtitle, icon: Icon }, idx) => {
          const status = resolveStatus(step);
          const isCompleted = status === "completed";
          const isActive = status === "active";

          const lineActive =
            idx < STEPS.length - 1 &&
            (hasAnalysis || (analyzing && step === 1));

          return (
            <div key={step} className="relative flex items-center">
              <button
                type="button"
                onClick={() => onSelectStep?.(step)}
                className={`group flex w-full items-center gap-3.5 rounded-xl border px-3.5 py-2.5 text-left transition ${
                  isActive
                    ? "border-[#9478FF]/45 bg-[#9478FF]/12 shadow-[0_0_24px_rgba(148,120,255,0.14)]"
                    : isCompleted
                    ? "border-emerald-500/25 bg-emerald-500/[0.06] hover:border-emerald-500/40"
                    : "border-white/[0.06] bg-[#151515]/60 opacity-75 hover:opacity-100"
                }`}
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${
                    isActive
                      ? "border-[#9478FF]/60 bg-[#9478FF] text-black"
                      : isCompleted
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                      : "border-white/10 bg-[#111111] text-zinc-400"
                  }`}
                >
                  {isCompleted ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider ${
                        isActive
                          ? "text-[#c8b9ff]"
                          : isCompleted
                          ? "text-emerald-300"
                          : "text-zinc-500"
                      }`}
                    >
                      Step {step}
                    </span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${
                        isActive
                          ? "bg-[#9478FF]/20 text-[#dcd0ff]"
                          : isCompleted
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-white/5 text-zinc-500"
                      }`}
                    >
                      {isActive ? (analyzing && step === 2 ? "Auditing" : "Active") : isCompleted ? "Done" : "Pending"}
                    </span>
                  </div>
                  <p className="truncate text-xs font-semibold text-white">{title}</p>
                  <p className="truncate text-[11px] text-zinc-400">{subtitle}</p>
                </div>
              </button>

              {idx < STEPS.length - 1 && (
                <div className="hidden w-8 shrink-0 items-center justify-center md:flex">
                  <div
                    className={`h-[2px] w-full rounded-full transition-colors ${
                      lineActive ? "bg-gradient-to-r from-emerald-500/60 to-[#9478FF]/70" : "bg-white/10"
                    }`}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
