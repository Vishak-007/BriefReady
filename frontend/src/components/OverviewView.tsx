import { ArrowRight, CheckCircle2, FileDown, Send, Star } from 'lucide-react';
import type { BriefAnalysis, QuestionPriority, WorkspaceView } from '../types/brief';
import {
  formatQuestionPriority,
  getPrioritizedQuestions,
  getReadinessBlockers,
  getVerifiedQuote,
} from '../utils/briefUtils';
import { TrustInsightsPanel } from './TrustInsightsPanel';
import { ProjectBriefPanel } from './ProjectBriefPanel';

interface OverviewViewProps {
  analysis: BriefAnalysis;
  liveScore: number;
  isRunningTrust: boolean;
  onSelectView: (view: WorkspaceView) => void;
  onToggleDeliverable: (id: string, done: boolean) => void;
  onDownloadPdf: () => void;
  onRefreshTrust: () => void;
  onAddQuestionFromTrust: (text: string, priority: QuestionPriority) => void;
  onEditBriefSection: (index: number, content: string) => void;
}

export function OverviewView({
  analysis,
  liveScore,
  isRunningTrust,
  onSelectView,
  onToggleDeliverable,
  onDownloadPdf,
  onRefreshTrust,
  onAddQuestionFromTrust,
  onEditBriefSection,
}: OverviewViewProps) {
  const confirmed = analysis.points.filter((p) => p.label === 'confirmed');
  const unclear = analysis.points.filter((p) => p.label === 'unclear');
  const missing = analysis.points.filter((p) => p.label === 'missing');

  const requirementTotal = analysis.points.length;
  const clarificationTotal = unclear.length + missing.length;
  const completedDeliverables = analysis.checklist.filter((c) => c.done).length;
  const totalDeliverables = analysis.checklist.length;

  const topQuestions = getPrioritizedQuestions(analysis.questions).slice(0, 3);
  const blockers = getReadinessBlockers(analysis);
  const isPdfUnlocked = liveScore === 100;

  return (
    <div className="flex flex-col gap-4">
      {/* Readiness & Requirements PDF Banner */}
      <section
        className={`rounded-2xl p-5 border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          isPdfUnlocked
            ? 'bg-emerald-50/85 border-emerald-300/80'
            : 'rose-glass border-[#CFA6B8]/60'
        }`}
        aria-label="Readiness and PDF export status"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#7C3A58]">
            {isPdfUnlocked ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                <span className="text-emerald-800">Brief verified · Readiness 100/100</span>
              </>
            ) : (
              <span>Readiness progress · {liveScore}/100</span>
            )}
          </div>
          <p className="mt-1 text-sm text-[#2A1C23]">
            {isPdfUnlocked
              ? 'All requirements are confirmed and every client question is resolved. Your final Requirements PDF is ready to export.'
              : `Resolve ${blockers.unclearCount} unclear, ${blockers.missingCount} missing, and ${blockers.openQuestionsCount} open question${
                  blockers.openQuestionsCount === 1 ? '' : 's'
                } to unlock the verified Requirements PDF.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onSelectView('portal')}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-white/90 hover:bg-[#F3DCE6]/70 text-[#2A1C23] border border-[#CFA6B8]/70 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5 text-[#7C3A58]" aria-hidden="true" />
            Client Portal
            {analysis.clientRating && (
              <span className="inline-flex items-center gap-0.5 text-[#7C3A58]">
                · <Star className="w-3 h-3 fill-[#7C3A58]" aria-hidden="true" />
                {analysis.clientRating.score}/5
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onDownloadPdf}
            disabled={!isPdfUnlocked}
            className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-all ${
              isPdfUnlocked
                ? 'bg-[#7C3A58] hover:bg-[#642B45] text-white shadow-[0_6px_18px_rgba(124,58,88,0.25)] cursor-pointer'
                : 'bg-[#F3DCE6]/75 text-[#7A636E] border border-[#CFA6B8]/60 cursor-not-allowed'
            }`}
          >
            <FileDown className="w-4 h-4 shrink-0" aria-hidden="true" />
            {isPdfUnlocked ? 'Download Requirements PDF' : 'Requirements PDF at 100'}
          </button>
        </div>
      </section>

      {/* 3 Metric Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <button
          type="button"
          onClick={() => onSelectView('confirmed')}
          className="group rose-card rounded-2xl p-5 min-h-[164px] flex flex-col items-start text-left cursor-pointer"
        >
          <span className="text-xs font-semibold text-[#7A636E]">Requirements</span>
          <strong className="font-mono-num text-3xl font-semibold text-[#2A1C23] mt-1">
            {requirementTotal}
          </strong>
          <span className="text-xs text-[#5E4853] mt-1.5">
            {confirmed.length} Confirmed · {unclear.length} Unclear · {missing.length} Missing
          </span>
          <div className="w-full h-1.5 rounded-full overflow-hidden flex gap-0.5 mt-3 bg-[#F3DCE6]">
            {confirmed.length > 0 && (
              <span
                className="metric-segment bg-emerald-500 rounded-full"
                style={{ flexGrow: confirmed.length }}
              />
            )}
            {unclear.length > 0 && (
              <span
                className="metric-segment bg-amber-500 rounded-full"
                style={{ flexGrow: unclear.length }}
              />
            )}
            {missing.length > 0 && (
              <span
                className="metric-segment bg-rose-500 rounded-full"
                style={{ flexGrow: missing.length }}
              />
            )}
          </div>
          <span className="mt-auto pt-4 self-end inline-flex items-center gap-1 text-xs font-semibold text-[#7C3A58] opacity-75 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all duration-200">
            View confirmed <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSelectView(unclear.length > 0 ? 'unclear' : 'missing')}
          className="group rose-card rounded-2xl p-5 min-h-[164px] flex flex-col items-start text-left cursor-pointer"
        >
          <span className="text-xs font-semibold text-[#7A636E]">Need clarification</span>
          <strong className="font-mono-num text-3xl font-semibold text-[#2A1C23] mt-1">
            {clarificationTotal}
          </strong>
          <span className="text-xs text-[#5E4853] mt-1.5">
            {unclear.length} Unclear · {missing.length} Missing to resolve
          </span>
          <div className="w-full h-1.5 rounded-full overflow-hidden flex gap-0.5 mt-3 bg-[#F3DCE6]">
            {unclear.length > 0 && (
              <span className="metric-segment bg-amber-500 rounded-full" style={{ flexGrow: unclear.length }} />
            )}
            {missing.length > 0 && (
              <span className="metric-segment bg-rose-500 rounded-full" style={{ flexGrow: missing.length }} />
            )}
          </div>
          <span className="mt-auto pt-4 self-end inline-flex items-center gap-1 text-xs font-semibold text-[#7C3A58] opacity-75 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all duration-200">
            Review gaps <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSelectView('deliverables')}
          className="group rose-card rounded-2xl p-5 min-h-[164px] flex flex-col items-start text-left cursor-pointer"
        >
          <span className="text-xs font-semibold text-[#7A636E]">Deliverables</span>
          <strong className="font-mono-num text-3xl font-semibold text-[#2A1C23] mt-1">
            {totalDeliverables}
          </strong>
          <span className="text-xs text-[#5E4853] mt-1.5">
            {completedDeliverables} of {totalDeliverables} completed
          </span>
          <div className="w-full h-1.5 rounded-full overflow-hidden flex gap-0.5 mt-3 bg-[#F3DCE6]">
            {completedDeliverables > 0 && (
              <span
                className="metric-segment bg-emerald-500 rounded-full"
                style={{ flexGrow: completedDeliverables }}
              />
            )}
            {totalDeliverables - completedDeliverables > 0 && (
              <span
                className="metric-segment bg-[#CFA6B8]"
                style={{ flexGrow: totalDeliverables - completedDeliverables }}
              />
            )}
          </div>
          <span className="mt-auto pt-4 self-end inline-flex items-center gap-1 text-xs font-semibold text-[#7C3A58] opacity-75 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all duration-200">
            Open checklist <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
        </button>
      </div>

      {analysis.brief && (
        <ProjectBriefPanel brief={analysis.brief} onEditSectionContent={onEditBriefSection} />
      )}

      {/* Top Priority Questions */}
      <section className="rose-glass rounded-2xl p-5 sm:p-6" aria-labelledby="top-questions-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 mb-4 border-b border-[#CFA6B8]/40">
          <h2 id="top-questions-heading" className="text-lg font-semibold text-[#2A1C23]">
            Top priority questions
          </h2>
          <span className="text-xs text-[#7A636E]">Select a card to manage all questions</span>
        </div>

        {topQuestions.length === 0 ? (
          <div className="p-6 rounded-xl border border-dashed border-[#CFA6B8] text-center text-sm text-[#7A636E]">
            No client questions generated for this brief.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {topQuestions.map(({ question }) => (
              <button
                key={question.id}
                type="button"
                onClick={() => onSelectView('questions')}
                className="group rose-card rounded-xl p-4 min-h-[144px] flex flex-col items-start justify-between gap-3 text-left cursor-pointer"
              >
                <div className="text-xs text-[#7A636E] font-medium">
                  <span className={question.priority === 'high' ? 'text-[#7C3A58] font-semibold' : ''}>
                    {formatQuestionPriority(question.priority)}
                  </span>
                  <span aria-hidden="true"> · </span>
                  <span>{question.status.replace(/_/g, ' ')}</span>
                </div>
                <p className="text-sm font-medium text-[#2A1C23] leading-snug">
                  {question.text}
                </p>
                <span className="text-xs font-semibold text-[#7C3A58] opacity-80 group-hover:opacity-100 transition-opacity">
                  View client questions
                </span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Confirmed Facts + Deliverables Snapshot */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="rose-glass rounded-2xl p-5" aria-labelledby="confirmed-snapshot-heading">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <p className="text-xs text-[#7A636E]">Scope snapshot</p>
              <h2 id="confirmed-snapshot-heading" className="text-base font-semibold text-[#2A1C23]">
                Confirmed facts
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onSelectView('confirmed')}
              className="text-xs font-semibold text-[#7C3A58] hover:text-[#4A1D32] cursor-pointer whitespace-nowrap"
            >
              View all →
            </button>
          </div>

          {confirmed.length === 0 ? (
            <div className="p-5 rounded-xl border border-dashed border-[#CFA6B8] text-center text-xs text-[#7A636E]">
              No confirmed facts yet.
            </div>
          ) : (
            <div className="flex flex-col gap-2.5 max-h-64 overflow-y-auto rose-scroll pr-1">
              {confirmed.map((point) => {
                const verifiedQuote = getVerifiedQuote(analysis.request_text, point);
                return (
                  <article
                    key={point.id}
                    className="p-3 rounded-xl bg-white/80 border border-[#CFA6B8]/40"
                  >
                    <p className="text-[11px] font-medium text-[#7A636E]">{point.category}</p>
                    <p className="text-sm font-medium text-[#2A1C23] mt-0.5">{point.text}</p>
                    {verifiedQuote && (
                      <p className="mt-1.5 text-xs italic text-[#5E4853]">
                        “{verifiedQuote}”
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section
          className="rose-glass rounded-2xl p-5"
          aria-labelledby="deliverables-snapshot-heading"
        >
          <div className="flex items-start justify-between gap-3 mb-2">
            <div>
              <p className="text-xs text-[#7A636E]">Checklist</p>
              <h2
                id="deliverables-snapshot-heading"
                className="text-base font-semibold text-[#2A1C23]"
              >
                Deliverables progress
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onSelectView('deliverables')}
              className="text-xs font-semibold text-[#7C3A58] hover:text-[#4A1D32] cursor-pointer whitespace-nowrap"
            >
              Open checklist →
            </button>
          </div>

          <p className="font-mono-num text-xs text-[#5E4853] mb-3">
            {completedDeliverables} of {totalDeliverables} completed
          </p>

          {analysis.checklist.length === 0 ? (
            <div className="p-5 rounded-xl border border-dashed border-[#CFA6B8] text-center text-xs text-[#7A636E]">
              No deliverables in the checklist yet.
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto rose-scroll pr-1">
              {analysis.checklist.map((item) => (
                <label
                  key={item.id}
                  className="flex items-start gap-2.5 p-2 rounded-lg hover:bg-white/75 transition-colors cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={item.done}
                    onChange={(e) => onToggleDeliverable(item.id, e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded accent-[#7C3A58] cursor-pointer"
                  />
                  <span
                    className={`text-sm leading-snug ${
                      item.done ? 'line-through text-[#8F707F]' : 'text-[#2A1C23]'
                    }`}
                  >
                    {item.text}
                  </span>
                </label>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Trust & Rules Engine Diagnostics */}
      <TrustInsightsPanel
        trust={analysis.trust}
        isRunningTrust={isRunningTrust}
        onRefreshTrust={onRefreshTrust}
        onAddQuestionFromTrust={onAddQuestionFromTrust}
      />
    </div>
  );
}
