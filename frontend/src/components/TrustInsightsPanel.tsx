import { AlertTriangle, CheckCircle2, HelpCircle, MessageSquarePlus, RefreshCw, ShieldAlert } from 'lucide-react';
import type { QuestionPriority, TrustAnalysisResult } from '../types/brief';

interface TrustInsightsPanelProps {
  trust: TrustAnalysisResult | null | undefined;
  isRunningTrust: boolean;
  onRefreshTrust: () => void;
  onAddQuestionFromTrust: (text: string, priority: QuestionPriority) => void;
}

export function TrustInsightsPanel({
  trust,
  isRunningTrust,
  onRefreshTrust,
  onAddQuestionFromTrust,
}: TrustInsightsPanelProps) {
  return (
    <section
      className="rose-glass rounded-2xl p-5 sm:p-6"
      aria-labelledby="trust-insights-heading"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-4 border-b border-[#CFA6B8]/40">
        <div>
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#7C3A58]" aria-hidden="true" />
            <h2 id="trust-insights-heading" className="text-lg font-semibold text-[#2A1C23]">
              Trust &amp; Rules Diagnostics
            </h2>
            {trust && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#F3DCE6] text-[#4A1D32]">
                {trust.projectType === 'web_app' ? 'Web App' : 'Website'}
              </span>
            )}
          </div>
          <p className="text-xs text-[#5E4853] mt-0.5">
            Automated checks for vague wording, missing checklist decisions, and conflicting requirements.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefreshTrust}
          disabled={isRunningTrust}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/90 hover:bg-[#F3DCE6]/70 text-[#2A1C23] border border-[#CFA6B8]/70 transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 text-[#7C3A58] ${isRunningTrust ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          {isRunningTrust ? 'Checking…' : 'Run Trust Check'}
        </button>
      </div>

      {!trust ? (
        <div className="p-5 rounded-xl border border-dashed border-[#CFA6B8] text-center text-xs text-[#7A636E]">
          Click <strong>Run Trust Check</strong> to inspect vague terms, checklist completeness, and conflicts.
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl p-3 bg-amber-50/75 border border-amber-200/75">
              <span className="text-[11px] font-semibold text-amber-950">Vague terms</span>
              <p className="font-mono-num text-xl font-semibold text-amber-950 mt-0.5">
                {trust.summary.vagueCount}
              </p>
            </div>
            <div className="rounded-xl p-3 bg-rose-50/75 border border-rose-200/75">
              <span className="text-[11px] font-semibold text-rose-900">Missing / partial</span>
              <p className="font-mono-num text-xl font-semibold text-rose-900 mt-0.5">
                {trust.summary.missingCount + trust.summary.partialCount}
              </p>
            </div>
            <div className="rounded-xl p-3 bg-[#F3DCE6]/75 border border-[#CFA6B8]/75">
              <span className="text-[11px] font-semibold text-[#4A1D32]">Conflicts</span>
              <p className="font-mono-num text-xl font-semibold text-[#4A1D32] mt-0.5">
                {trust.summary.conflictCount}
              </p>
            </div>
          </div>

          {trust.contradictions.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold text-[#4A1D32] uppercase tracking-wide font-sans">
                Detected Conflicts ({trust.contradictions.length})
              </h3>
              {trust.contradictions.map((conflict) => (
                <div
                  key={conflict.id}
                  className="p-3.5 rounded-xl bg-rose-50/85 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-900">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {conflict.type === 'direct_contradiction'
                          ? 'Direct contradiction'
                          : 'Potential conflict'}
                      </span>
                    </div>
                    <p className="text-xs text-[#2A1C23] mt-1">
                      <strong>A:</strong> “{conflict.requirement_a}” vs. <strong>B:</strong> “
                      {conflict.requirement_b}”
                    </p>
                    <p className="text-xs text-[#5E4853] mt-0.5">{conflict.explanation}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onAddQuestionFromTrust(conflict.suggested_question, conflict.severity)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-rose-100/70 text-rose-900 border border-rose-200 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
                    Ask client
                  </button>
                </div>
              ))}
            </div>
          )}

          {trust.vagueTerms.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold text-[#5E4853] uppercase tracking-wide font-sans">
                Vague Phrases ({trust.vagueTerms.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {trust.vagueTerms.slice(0, 6).map((vt) => (
                  <div
                    key={vt.id}
                    className="p-3 rounded-xl bg-white/85 border border-amber-200/80 flex flex-col justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-amber-950">
                          “{vt.term}”
                        </span>
                        <span className="text-[11px] font-medium text-[#7A636E]">
                          {vt.severity}
                        </span>
                      </div>
                      <p className="text-xs text-[#5E4853] mt-1">{vt.reason}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onAddQuestionFromTrust(vt.suggested_question, vt.severity)}
                      className="self-start inline-flex items-center gap-1 text-xs font-semibold text-[#7C3A58] hover:text-[#4A1D32] cursor-pointer"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
                      Post clarification question
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {trust.missingRequirements.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold text-[#5E4853] uppercase tracking-wide font-sans">
                Completeness Checklist Gaps ({trust.missingRequirements.length})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {trust.missingRequirements.slice(0, 6).map((mr) => (
                  <div
                    key={mr.id}
                    className="p-3 rounded-xl bg-white/85 border border-[#CFA6B8]/55 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#2A1C23]">
                        <HelpCircle className="w-3.5 h-3.5 text-[#7C3A58] shrink-0" aria-hidden="true" />
                        <span>{mr.category}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#F3DCE6] text-[#4A1D32]">
                          {mr.status}
                        </span>
                      </div>
                      <p className="text-xs text-[#5E4853] mt-1">{mr.reason}</p>
                    </div>
                    {mr.suggested_question ? (
                      <button
                        type="button"
                        onClick={() =>
                          onAddQuestionFromTrust(mr.suggested_question!, mr.importance)
                        }
                        className="text-xs font-semibold text-[#7C3A58] hover:text-[#4A1D32] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        + Ask
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-800 whitespace-nowrap shrink-0">
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        Covered
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

