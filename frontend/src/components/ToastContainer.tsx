import { CheckCircle2, Info, Loader2, X, XCircle } from "lucide-react";

export type ToastKind = "success" | "error" | "info" | "progress";

export interface ToastMessage {
  id: string;
  kind: ToastKind;
  title: string;
  description?: string;
}

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export default function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed right-4 top-20 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5 sm:right-6"
    >
      {toasts.map((toast) => {
        const tone =
          toast.kind === "success"
            ? "border-emerald-500/35 bg-[#121815]/95 text-emerald-100"
            : toast.kind === "error"
            ? "border-rose-500/35 bg-[#191114]/95 text-rose-100"
            : toast.kind === "progress"
            ? "border-[#9478FF]/45 bg-[#14121d]/95 text-white"
            : "border-white/15 bg-[#151515]/95 text-zinc-100";

        return (
          <div
            key={toast.id}
            role="status"
            className={`flex items-start gap-3 rounded-xl border px-4 py-3 shadow-2xl shadow-black/60 backdrop-blur-xl transition-all duration-200 ${tone}`}
          >
            <span className="mt-0.5 shrink-0">
              {toast.kind === "success" && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
              {toast.kind === "error" && <XCircle className="h-4 w-4 text-rose-400" />}
              {toast.kind === "info" && <Info className="h-4 w-4 text-[#b8a4ff]" />}
              {toast.kind === "progress" && (
                <Loader2 className="h-4 w-4 animate-spin text-[#9478FF]" />
              )}
            </span>

            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold tracking-tight">{toast.title}</p>
              {toast.description && (
                <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-300/90">
                  {toast.description}
                </p>
              )}
            </div>

            {toast.kind !== "progress" && (
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                aria-label="Dismiss notification"
                className="rounded-lg p-1 text-zinc-400 transition hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
