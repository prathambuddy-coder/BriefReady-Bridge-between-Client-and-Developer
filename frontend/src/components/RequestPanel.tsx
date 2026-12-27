import { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Edit3,
  Eraser,
  Eye,
  FileUp,
  Loader2,
  Lock,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { extractDocumentText } from "../api/client";
import type { BriefAnalysisResponse } from "../types/api";
import { buildHighlightSegments } from "../utils/highlights";

export interface SamplePreset {
  id: string;
  label: string;
  text: string;
}

export const SAMPLE_PRESETS: SamplePreset[] = [
  {
    id: "ecommerce",
    label: "E-commerce Store",
    text: "Build a modern e-commerce website for my clothing brand quickly. It should have products and online payment. I will provide the logo.",
  },
  {
    id: "studio",
    label: "Architecture Website",
    text: "Build a 5-page portfolio website for my architecture studio in React by May 15, 2026 with a $1,500 budget. I will supply all project photos and text. Done means deployed on Vercel with mobile responsiveness verified.",
  },
  {
    id: "salon",
    label: "Salon Booking System",
    text: "Create a simple booking website for my salon ASAP with calendar scheduling. I'll send photos.",
  },
];

interface RequestPanelProps {
  requestText: string;
  onChangeText: (val: string) => void;
  onAnalyze: () => void;
  analyzing: boolean;
  analyzeError: string | null;
  analysis: BriefAnalysisResponse | null;
  isEditingInput: boolean;
  onToggleEditInput: (editing: boolean) => void;
  activeHighlightId: string | null;
  onSelectHighlight: (itemId: string | null) => void;
  onFileExtracted?: (filename: string, warning: string | null) => void;
  onFileError?: (message: string) => void;
}

export default function RequestPanel({
  requestText,
  onChangeText,
  onAnalyze,
  analyzing,
  analyzeError,
  analysis,
  isEditingInput,
  onToggleEditInput,
  activeHighlightId,
  onSelectHighlight,
  onFileExtracted,
  onFileError,
}: RequestPanelProps) {
  const [dragging, setDragging] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadedFilename, setUploadedFilename] = useState<string | null>(null);
  const [uploadWarning, setUploadWarning] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const charCount = requestText.trim().length;
  const tooShort = charCount < 20;
  const tooLong = charCount > 6000;

  const segments = useMemo(() => {
    if (!analysis) return [];
    return buildHighlightSegments(
      analysis.original_request,
      analysis.confirmed_items,
      analysis.unclear_items
    );
  }, [analysis]);

  const showAnnotatedView = Boolean(
    analysis && !isEditingInput && analysis.original_request === requestText
  );

  const handleFileUpload = async (file: File | undefined) => {
    if (!file || uploadingFile || analyzing) return;
    setUploadingFile(true);
    setUploadError(null);
    setUploadWarning(null);
    try {
      const res = await extractDocumentText(file);
      onChangeText(res.extracted_text);
      onToggleEditInput(true);
      onSelectHighlight(null);
      setUploadedFilename(res.filename);
      setUploadWarning(res.warning);
      onFileExtracted?.(res.filename, res.warning);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Could not read that file. Supported formats: .txt, .md, .docx, .pdf.";
      setUploadError(msg);
      onFileError?.(msg);
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  return (
    <section className="flex h-full min-w-0 flex-col rounded-2xl border border-white/[0.08] bg-[#111111]/86 p-5 shadow-2xl backdrop-blur-md">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="rounded-md border border-[#9478FF]/30 bg-[#9478FF]/15 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#B8A4FF]">
              Step 1
            </span>
            <h2 className="text-sm font-semibold text-white">Client Request</h2>
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Paste a client message or drop a project brief file for evidence-backed auditing.
          </p>
        </div>

        {analysis && (
          <button
            type="button"
            onClick={() => onToggleEditInput(showAnnotatedView)}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/12 bg-[#151515] px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-[#9478FF] hover:text-[#B8A4FF]"
          >
            {showAnnotatedView ? (
              <>
                <Edit3 className="h-3.5 w-3.5" />
                Edit Text
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" />
                Quote View
              </>
            )}
          </button>
        )}
      </div>

      {/* Templates + Clear/Reset Controls */}
      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-0.5 text-[11px] font-medium text-zinc-500">Templates:</span>
          {SAMPLE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              disabled={analyzing || uploadingFile}
              onClick={() => {
                onChangeText(preset.text);
                onToggleEditInput(true);
                onSelectHighlight(null);
                setUploadedFilename(null);
                setUploadWarning(null);
                setUploadError(null);
              }}
              className="rounded-lg border border-white/10 bg-[#151515] px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition hover:border-[#9478FF]/60 hover:bg-[#9478FF]/15 hover:text-white disabled:opacity-50"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={analyzing || uploadingFile || !requestText}
            onClick={() => {
              onChangeText("");
              onToggleEditInput(true);
              onSelectHighlight(null);
              setUploadedFilename(null);
              setUploadWarning(null);
              setUploadError(null);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#151515] px-2 py-1 text-[11px] text-zinc-400 transition hover:border-white/25 hover:text-white disabled:opacity-40"
          >
            <Eraser className="h-3 w-3" />
            Clear
          </button>
          <button
            type="button"
            disabled={analyzing || uploadingFile}
            onClick={() => {
              onChangeText(SAMPLE_PRESETS[0].text);
              onToggleEditInput(true);
              onSelectHighlight(null);
              setUploadedFilename(null);
              setUploadWarning(null);
              setUploadError(null);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#151515] px-2 py-1 text-[11px] text-zinc-400 transition hover:border-white/25 hover:text-white disabled:opacity-40"
          >
            <RotateCcw className="h-3 w-3" />
            Reset
          </button>
        </div>
      </div>

      {/* Drag & Drop File Upload Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!analyzing && !uploadingFile) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const dropped = e.dataTransfer.files?.[0];
          void handleFileUpload(dropped);
        }}
        className={`mt-3 rounded-xl border border-dashed px-3.5 py-2.5 transition ${
          dragging
            ? "border-[#9478FF] bg-[#9478FF]/12"
            : "border-white/12 bg-[#151515]/60 hover:border-white/25"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".txt,.md,.docx,.pdf"
          className="hidden"
          onChange={(e) => void handleFileUpload(e.target.files?.[0])}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            {uploadingFile ? (
              <Loader2 className="h-4 w-4 animate-spin text-[#9478FF]" />
            ) : (
              <FileUp className="h-4 w-4 text-[#b8a4ff]" />
            )}
            <div className="text-[11px]">
              <p className="font-medium text-zinc-200">
                {uploadingFile
                  ? "Extracting document text..."
                  : uploadedFilename
                  ? `Loaded: ${uploadedFilename}`
                  : "Drag & drop a project document here"}
              </p>
              <p className="text-[10px] text-zinc-500">
                Supports .txt, .md, .docx, and .pdf up to 5 MB
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={uploadingFile || analyzing}
            onClick={() => fileInputRef.current?.click()}
            className="rounded-lg border border-white/15 bg-[#111111] px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-[#9478FF] hover:text-white disabled:opacity-45"
          >
            Browse File
          </button>
        </div>
      </div>

      {uploadWarning && (
        <div className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200">
          {uploadWarning}
        </div>
      )}
      {uploadError && (
        <div className="mt-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-[11px] text-rose-200">
          {uploadError}
        </div>
      )}

      {/* Editor or Quote-Highlighted Verbatim View */}
      <div className="mt-3 flex flex-1 flex-col">
        {showAnnotatedView ? (
          <div className="min-h-[220px] flex-1 rounded-xl border border-white/12 bg-[#0b0b0c] p-3.5 text-sm leading-relaxed text-zinc-100">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2 text-[11px] text-zinc-400">
              <span>Verbatim quote highlights from original message</span>
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm border border-emerald-400/60 bg-emerald-500/35" />
                  Confirmed
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm border border-amber-400/60 bg-amber-400/35" />
                  Ambiguous
                </span>
              </div>
            </div>
            <p className="whitespace-pre-wrap break-words text-[13px] leading-6">
              {segments.map((seg) => {
                if (seg.kind === "plain") {
                  return <span key={seg.key}>{seg.text}</span>;
                }
                const isSelected = activeHighlightId !== null && seg.itemId === activeHighlightId;
                const cls =
                  seg.kind === "confirmed"
                    ? isSelected
                      ? "bg-emerald-500/35 text-white ring-2 ring-emerald-400 rounded px-1"
                      : "bg-emerald-500/18 text-emerald-100 border-b border-emerald-400/70 rounded-xs px-0.5 cursor-pointer hover:bg-emerald-500/28"
                    : isSelected
                    ? "bg-amber-400/35 text-white ring-2 ring-amber-400 rounded px-1"
                    : "bg-amber-400/18 text-amber-100 border-b border-amber-400/70 rounded-xs px-0.5 cursor-pointer hover:bg-amber-400/28";

                return (
                  <mark
                    key={seg.key}
                    onClick={() => onSelectHighlight(isSelected ? null : seg.itemId)}
                    title={
                      seg.kind === "confirmed"
                        ? "Confirmed requirement quote (click to inspect)"
                        : "Flagged ambiguous phrase (click to inspect)"
                    }
                    className={cls}
                  >
                    {seg.text}
                  </mark>
                );
              })}
            </p>
          </div>
        ) : (
          <textarea
            value={requestText}
            onChange={(e) => {
              onChangeText(e.target.value);
              if (activeHighlightId) onSelectHighlight(null);
            }}
            rows={9}
            maxLength={6500}
            aria-label="Client request text"
            placeholder="Paste the raw client email, Slack thread, WhatsApp inquiry, or RFP notes here..."
            className="min-h-[220px] w-full flex-1 resize-y rounded-xl border border-white/12 bg-[#151515] p-3.5 text-sm leading-relaxed text-white placeholder:text-zinc-500 outline-2 outline-transparent outline-offset-1 focus-visible:border-[#9478FF] focus-visible:outline-[#9478FF]"
          />
        )}

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span
            className={
              tooLong
                ? "font-medium text-rose-400"
                : tooShort
                ? "text-zinc-500"
                : "text-emerald-300"
            }
          >
            {charCount.toLocaleString()} / 6,000 chars
            {tooShort ? " (min 20 characters required)" : ""}
            {tooLong ? " (exceeds 6,000 character limit)" : ""}
          </span>

          <span className="inline-flex items-center gap-1 text-[10px] text-zinc-400">
            <Lock className="h-3 w-3 text-[#b8a4ff]" />
            Original client wording preserved for evidence-based verification
          </span>
        </div>
      </div>

      {analyzeError && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <div>
            <p className="font-semibold">Analysis could not complete</p>
            <p className="mt-0.5 text-[11px] text-rose-200/90">{analyzeError}</p>
          </div>
        </div>
      )}

      {analysis && analysis.warnings.length > 0 && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div className="space-y-0.5 text-[11px]">
            <div className="font-semibold">Verification Safeguard Active</div>
            {analysis.warnings.map((w, i) => (
              <p key={i} className="text-amber-100/90">
                {w}
              </p>
            ))}
          </div>
        </div>
      )}

      <button
        type="button"
        disabled={analyzing || uploadingFile || tooShort || tooLong}
        onClick={onAnalyze}
        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#9478FF] px-4 py-3 text-sm font-semibold text-black shadow-lg shadow-[#9478FF]/20 transition hover:bg-[#a992ff] active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-[#9478FF]/35 disabled:text-black/60"
      >
        {analyzing ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Analyzing Client Request...
          </>
        ) : (
          <>
            <Sparkles className="h-4 w-4" />
            Analyze Request
          </>
        )}
      </button>
    </section>
  );
}
