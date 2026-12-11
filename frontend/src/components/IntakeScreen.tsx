import { ArrowRight, FileText, FolderOpen, Loader2, RotateCcw } from 'lucide-react';
import { BAKERY_SAMPLE_TEXT, STUDIO_SAMPLE_TEXT } from '../data/samples';
import type { SavedBriefSummary } from '../types/brief';

interface IntakeScreenProps {
  requestText: string;
  onChangeText: (value: string) => void;
  onAnalyse: () => void;
  onOpenInstantDemo: () => void;
  isAnalysing: boolean;
  error: string | null;
  savedBriefs: SavedBriefSummary[];
  onLoadSavedBrief: (summary: SavedBriefSummary) => void;
  isSignedIn: boolean;
}

export function IntakeScreen({
  requestText,
  onChangeText,
  onAnalyse,
  onOpenInstantDemo,
  isAnalysing,
  error,
  savedBriefs,
  onLoadSavedBrief,
  isSignedIn,
}: IntakeScreenProps) {
  const canAnalyse = requestText.trim().length > 0 && !isAnalysing;

  return (
    <div className="max-w-3xl mx-auto pt-8 pb-16 sm:pt-12">
      <section
        className="rose-glass rounded-2xl p-6 sm:p-10"
        aria-labelledby="intake-heading"
      >
        <p className="text-xs font-semibold tracking-wide text-[#7C3A58] mb-2">
          Step 1 · Client Request Intake
        </p>
        <h1
          id="intake-heading"
          className="text-3xl sm:text-4xl font-semibold text-[#2A1C23] mb-3 [text-wrap:balance]"
        >
          Turn raw client messages into verified briefs
        </h1>
        <p className="text-sm sm:text-base text-[#5E4853] leading-relaxed mb-7 max-w-2xl">
          Separate confirmed facts from unclear wording and missing decisions—grounded in exact
          source quotes so you never invent scope.
        </p>

        <div className="mb-2 flex items-center justify-between gap-4">
          <label
            htmlFor="client-request-textarea"
            className="text-xs font-semibold text-[#2A1C23]"
          >
            Client message (email, chat transcript, or discovery notes)
          </label>
          <span className="font-mono-num text-xs text-[#7A636E]">
            {requestText.length.toLocaleString()} / 12,000
          </span>
        </div>

        <textarea
          id="client-request-textarea"
          value={requestText}
          onChange={(e) => onChangeText(e.target.value)}
          maxLength={12000}
          rows={6}
          placeholder="Paste the client's project request here..."
          className="w-full min-h-[172px] p-4 rounded-xl bg-white/90 border border-[#CFA6B8]/70 text-[15px] leading-relaxed text-[#2A1C23] placeholder:text-[#9A7E8B] resize-y focus:outline-none focus:border-[#7C3A58] focus:ring-3 focus:ring-[#E8C4D4]/70 transition-all"
        />

        {error && (
          <div
            role="alert"
            className="mt-4 px-4 py-3 rounded-xl bg-rose-50/90 border border-rose-200 text-rose-900 text-sm flex flex-wrap items-center justify-between gap-3"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={onAnalyse}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-rose-200 text-rose-900 hover:bg-rose-100/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Retry
            </button>
          </div>
        )}

        <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isAnalysing}
              onClick={() => onChangeText(BAKERY_SAMPLE_TEXT)}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#F3DCE6]/70 hover:bg-[#E8C4D4]/75 text-[#4A1D32] border border-[#CFA6B8]/55 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              Try bakery example
            </button>
            <button
              type="button"
              disabled={isAnalysing}
              onClick={() => onChangeText(STUDIO_SAMPLE_TEXT)}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/80 hover:bg-[#F3DCE6]/55 text-[#5E4853] border border-[#CFA6B8]/55 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              Try studio example
            </button>
            <button
              type="button"
              disabled={isAnalysing}
              onClick={onOpenInstantDemo}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#7C3A58] hover:text-[#4A1D32] underline underline-offset-4 decoration-[#CFA6B8] hover:decoration-[#7C3A58] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              Open sample workspace
            </button>
          </div>

          <button
            type="button"
            onClick={onAnalyse}
            disabled={!canAnalyse}
            className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl text-sm font-semibold text-white bg-[#7C3A58] hover:bg-[#642B45] shadow-[0_6px_18px_rgba(124,58,88,0.24)] transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7C3A58]"
          >
            {isAnalysing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                Analysing request…
              </>
            ) : (
              <>
                Analyse request
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </>
            )}
          </button>
        </div>

        <div className="mt-8 pt-6 border-t border-[#CFA6B8]/35 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-[#5E4853]">
          <div>
            <p className="font-semibold text-[#2A1C23] mb-0.5">Verified source quotes</p>
            <p className="leading-relaxed">
              Every confirmed or unclear point maps to an exact substring in the pasted message.
            </p>
          </div>
          <div>
            <p className="font-semibold text-[#2A1C23] mb-0.5">Live readiness tracking</p>
            <p className="leading-relaxed">
              Edit items inline and resolve client questions to drive brief readiness to 100/100.
            </p>
          </div>
          <div>
            <p className="font-semibold text-[#2A1C23] mb-0.5">Client-ready PDF export</p>
            <p className="leading-relaxed">
              Unlock a structured Requirements PDF with tables and quotes once readiness reaches 100.
            </p>
          </div>
        </div>
      </section>

      {isSignedIn && savedBriefs.length > 0 && (
        <section
          className="mt-6 rose-glass rounded-2xl p-6"
          aria-labelledby="recent-briefs-heading"
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-[#7C3A58]" aria-hidden="true" />
              <h2 id="recent-briefs-heading" className="text-base font-semibold text-[#2A1C23]">
                Your saved briefs
              </h2>
            </div>
            <span className="font-mono-num text-xs text-[#7A636E]">
              {savedBriefs.length} saved
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {savedBriefs.slice(0, 4).map((brief) => (
              <button
                key={brief.id}
                type="button"
                onClick={() => onLoadSavedBrief(brief)}
                className="rose-card rounded-xl p-4 text-left flex items-start justify-between gap-3 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-[#2A1C23] truncate">
                    <FileText className="w-3.5 h-3.5 text-[#7C3A58] shrink-0" aria-hidden="true" />
                    <span className="truncate">{brief.title}</span>
                  </div>
                  <p className="mt-1 text-xs text-[#7A636E]">
                    Updated {brief.updatedAtLabel}
                  </p>
                </div>
                <span className="font-mono-num text-xs font-semibold text-[#7C3A58] whitespace-nowrap shrink-0">
                  {brief.readinessScore}/100
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
