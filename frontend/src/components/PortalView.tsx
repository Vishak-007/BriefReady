import type React from 'react';
import { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  FileDown,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Star,
} from 'lucide-react';
import type {
  BriefAnalysis,
  QuestionPriority,
  QuestionStatus,
  RequirementLabel,
} from '../types/brief';
import { isQuestionResolved } from '../utils/briefUtils';

interface PortalViewProps {
  analysis: BriefAnalysis;
  liveScore: number;
  isSyncingPortal: boolean;
  onSyncPortal: () => Promise<string | null>;
  onRefreshFromPortal: () => Promise<void>;
  onOpenClientPreview: () => Promise<void>;
  onPostDeveloperQuestion: (
    text: string,
    priority: QuestionPriority,
    pointId: string | null
  ) => Promise<void>;
  onSendDeveloperMessage: (text: string) => Promise<void>;
  onChangePointLabel: (pointId: string, nextLabel: RequirementLabel) => void;
  onChangeQuestionStatus: (id: string, status: QuestionStatus) => void;
  onToggleDeliverable: (id: string, done: boolean) => void;
  onDownloadPdf: () => void;
  onCopyLink: (url: string) => void;
}

export function PortalView({
  analysis,
  liveScore,
  isSyncingPortal,
  onSyncPortal,
  onRefreshFromPortal,
  onOpenClientPreview,
  onPostDeveloperQuestion,
  onSendDeveloperMessage,
  onChangePointLabel,
  onChangeQuestionStatus,
  onToggleDeliverable,
  onDownloadPdf,
  onCopyLink,
}: PortalViewProps) {
  const [questionText, setQuestionText] = useState('');
  const [questionPriority, setQuestionPriority] = useState<QuestionPriority>('high');
  const [linkedPointId, setLinkedPointId] = useState<string>('');
  const [messageText, setMessageText] = useState('');
  const [isPostingQuestion, setIsPostingQuestion] = useState(false);
  const [isSendingMessage, setIsSendingMessage] = useState(false);

  const portalUrl = analysis.portalId
    ? `${window.location.origin}/?portal=${analysis.portalId}`
    : null;

  const openPoints = analysis.points.filter((pt) => pt.label !== 'confirmed');
  const openQuestions = analysis.questions.filter((q) => !isQuestionResolved(q.status));
  const messages = analysis.messages ?? [];
  const isPdfReady = liveScore === 100;

  const handleQuestionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = questionText.trim();
    if (!trimmed || isPostingQuestion) return;
    setIsPostingQuestion(true);
    try {
      await onPostDeveloperQuestion(trimmed, questionPriority, linkedPointId || null);
      setQuestionText('');
      setLinkedPointId('');
    } finally {
      setIsPostingQuestion(false);
    }
  };

  const handleMessageSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = messageText.trim();
    if (!trimmed || isSendingMessage) return;
    setIsSendingMessage(true);
    try {
      await onSendDeveloperMessage(trimmed);
      setMessageText('');
    } finally {
      setIsSendingMessage(false);
    }
  };

  const handleCopyPortalLink = async () => {
    if (portalUrl) {
      onCopyLink(portalUrl);
      return;
    }
    const id = await onSyncPortal();
    if (id) {
      onCopyLink(`${window.location.origin}/?portal=${id}`);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Shareable Portal Header & Client Rating Status */}
      <section className="rose-glass rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#CFA6B8]/40">
          <div>
            <h2 className="text-xl font-semibold text-[#2A1C23]">
              Developer ↔ Client Clarification Portal
            </h2>
            <p className="text-xs text-[#5E4853] mt-0.5">
              Post developer doubts, share the live portal with your client for answers &amp; rating,
              tick off missing/unclear items, and export the final PDF at 100/100.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void onSyncPortal()}
              disabled={isSyncingPortal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/90 hover:bg-[#F3DCE6]/70 text-[#2A1C23] border border-[#CFA6B8]/70 transition-colors cursor-pointer disabled:opacity-50"
            >
              {isSyncingPortal ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#7C3A58]" aria-hidden="true" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5 text-[#7C3A58]" aria-hidden="true" />
              )}
              {analysis.portalId ? 'Sync portal' : 'Publish client portal'}
            </button>

            {analysis.portalId && (
              <button
                type="button"
                onClick={() => void onRefreshFromPortal()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white/90 hover:bg-[#F3DCE6]/70 text-[#2A1C23] border border-[#CFA6B8]/70 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#7C3A58]" aria-hidden="true" />
                Check replies
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleCopyPortalLink()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#F3DCE6]/85 hover:bg-[#E8C4D4] text-[#4A1D32] border border-[#CFA6B8]/70 transition-colors cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              Copy client link
            </button>

            <button
              type="button"
              onClick={() => void onOpenClientPreview()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-[#7C3A58] hover:bg-[#642B45] transition-colors cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              Open Client View
            </button>
          </div>
        </div>

        {/* Client Rating & Confirmation Banner */}
        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-xl p-3.5 bg-white/85 border border-[#CFA6B8]/50 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#7A636E]">
                Client Clarity Rating
              </p>
              {analysis.clientRating ? (
                <div className="mt-1">
                  <div className="flex items-center gap-1 text-[#7C3A58]">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        className={`w-4 h-4 ${
                          star <= analysis.clientRating!.score
                            ? 'fill-[#7C3A58] text-[#7C3A58]'
                            : 'text-[#CFA6B8]'
                        }`}
                        aria-hidden="true"
                      />
                    ))}
                    <span className="ml-1.5 font-mono-num text-xs font-semibold text-[#2A1C23]">
                      {analysis.clientRating.score}/5
                    </span>
                  </div>
                  {analysis.clientRating.feedback && (
                    <p className="text-xs text-[#5E4853] mt-1">
                      “{analysis.clientRating.feedback}”
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-[#5E4853] mt-1">
                  Awaiting client rating on the report &amp; original request.
                </p>
              )}
            </div>
          </div>

          <div className="rounded-xl p-3.5 bg-white/85 border border-[#CFA6B8]/50 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#7A636E]">
                Client Confirmation &amp; PDF Gate
              </p>
              <p className="text-xs text-[#2A1C23] mt-1 font-medium">
                {analysis.clientConfirmedAt
                  ? `Client confirmed on ${new Date(analysis.clientConfirmedAt).toLocaleString()}`
                  : 'Client confirmation pending'}
              </p>
              <p className="text-xs text-[#5E4853] mt-0.5">
                Readiness: <strong className="font-mono-num">{liveScore}/100</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={onDownloadPdf}
              disabled={!isPdfReady}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 ${
                isPdfReady
                  ? 'bg-[#7C3A58] hover:bg-[#642B45] text-white cursor-pointer'
                  : 'bg-[#F3DCE6]/70 text-[#7A636E] border border-[#CFA6B8]/60 cursor-not-allowed'
              }`}
            >
              <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
              {isPdfReady ? 'Download PDF' : 'Need 100/100'}
            </button>
          </div>
        </div>
      </section>

      {/* Two-Column Developer Tools: Post Question + Two-Way Messages */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Post Developer Question */}
        <section className="rose-glass rounded-2xl p-5 flex flex-col gap-4">
          <div>
            <h3 className="text-base font-semibold text-[#2A1C23]">
              Post Developer Doubt / Clarification Question
            </h3>
            <p className="text-xs text-[#5E4853] mt-0.5">
              Ask the client explicit questions on unclear wording, missing specs, or deliverables.
            </p>
          </div>

          <form onSubmit={handleQuestionSubmit} className="flex flex-col gap-3">
            <textarea
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              rows={3}
              maxLength={600}
              required
              placeholder="e.g., Should the bakery contact form send inquiries to WhatsApp, email, or a CRM?"
              className="w-full p-3 rounded-xl bg-white/90 border border-[#CFA6B8]/70 text-sm text-[#2A1C23] placeholder:text-[#9A7E8B] resize-y focus:outline-none focus:border-[#7C3A58]"
            />

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={questionPriority}
                onChange={(e) => setQuestionPriority(e.target.value as QuestionPriority)}
                aria-label="Question priority"
                className="px-3 py-2 rounded-xl text-xs font-semibold bg-white/90 border border-[#CFA6B8]/70 text-[#2A1C23] focus:outline-none focus:border-[#7C3A58]"
              >
                <option value="high">High priority</option>
                <option value="medium">Medium priority</option>
                <option value="low">Low priority</option>
              </select>

              <select
                value={linkedPointId}
                onChange={(e) => setLinkedPointId(e.target.value)}
                aria-label="Link to requirement"
                className="flex-1 min-w-[160px] px-3 py-2 rounded-xl text-xs bg-white/90 border border-[#CFA6B8]/70 text-[#2A1C23] focus:outline-none focus:border-[#7C3A58]"
              >
                <option value="">General question (unlinked)</option>
                {analysis.points.map((pt) => (
                  <option key={pt.id} value={pt.id}>
                    [{pt.label}] {pt.category}: {pt.text.slice(0, 48)}
                  </option>
                ))}
              </select>

              <button
                type="submit"
                disabled={isPostingQuestion || !questionText.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-[#7C3A58] hover:bg-[#642B45] transition-colors cursor-pointer disabled:opacity-45"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                {isPostingQuestion ? 'Posting…' : 'Post to Client'}
              </button>
            </div>
          </form>

          {/* Quick Tick-Offs for Unclear/Missing Requirements, Questions & Deliverables */}
          <div className="pt-3 border-t border-[#CFA6B8]/40 flex flex-col gap-3">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-[#5E4853] font-sans">
              Quick Confirmation Tick-Offs
            </h4>

            {openPoints.length === 0 && openQuestions.length === 0 ? (
              <div className="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                All unclear/missing requirements and client questions are resolved!
              </div>
            ) : (
              <div className="flex flex-col gap-2 max-h-64 overflow-y-auto rose-scroll pr-1">
                {openPoints.map((pt) => (
                  <label
                    key={pt.id}
                    className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white/85 border border-[#CFA6B8]/50 hover:border-[#7C3A58]/50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={false}
                      onChange={() => onChangePointLabel(pt.id, 'confirmed')}
                      className="mt-0.5 w-4 h-4 rounded accent-[#7C3A58] cursor-pointer"
                    />
                    <div className="min-w-0">
                      <span className="text-[11px] font-semibold uppercase text-[#7C3A58]">
                        {pt.label} · {pt.category}
                      </span>
                      <p className="text-xs text-[#2A1C23]">{pt.text}</p>
                    </div>
                  </label>
                ))}

                {openQuestions.map((q) => (
                  <label
                    key={q.id}
                    className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white/85 border border-[#CFA6B8]/50 hover:border-[#7C3A58]/50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={false}
                      onChange={() => onChangeQuestionStatus(q.id, 'approved')}
                      className="mt-0.5 w-4 h-4 rounded accent-[#7C3A58] cursor-pointer"
                    />
                    <div className="min-w-0">
                      <span className="text-[11px] font-semibold uppercase text-[#5E4853]">
                        {q.author === 'developer' ? 'Developer question' : 'Clarification'} · {q.status.replace(/_/g, ' ')}
                      </span>
                      <p className="text-xs text-[#2A1C23]">{q.text}</p>
                      {q.clientAnswer && (
                        <p className="text-xs text-emerald-900 bg-emerald-50/80 rounded px-2 py-1 mt-1">
                          Client reply: “{q.clientAnswer}”
                        </p>
                      )}
                    </div>
                  </label>
                ))}
              </div>
            )}

            {analysis.checklist.length > 0 && (
              <div className="pt-2 border-t border-[#F3DCE6] flex flex-col gap-1.5">
                <span className="text-[11px] font-semibold text-[#7A636E]">
                  Deliverables ({analysis.checklist.filter((c) => c.done).length}/
                  {analysis.checklist.length} done)
                </span>
                {analysis.checklist.map((item) => (
                  <label
                    key={item.id}
                    className="flex items-center justify-between gap-2 p-1.5 rounded-lg hover:bg-white/75 cursor-pointer text-xs"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={item.done}
                        onChange={(e) => onToggleDeliverable(item.id, e.target.checked)}
                        className="w-4 h-4 rounded accent-[#7C3A58] cursor-pointer"
                      />
                      <span className={item.done ? 'line-through text-[#8F707F]' : 'text-[#2A1C23]'}>
                        {item.text}
                      </span>
                    </span>
                    {item.clientConfirmed && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 shrink-0">
                        Client confirmed
                      </span>
                    )}
                  </label>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Two-Way Developer <-> Client Thread */}
        <section className="rose-glass rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#7C3A58]" aria-hidden="true" />
              <h3 className="text-base font-semibold text-[#2A1C23]">
                Developer ↔ Client Messages
              </h3>
            </div>
            <p className="text-xs text-[#5E4853] mt-0.5">
              Direct communication log shared with the client portal.
            </p>
          </div>

          <div className="flex-1 min-h-[240px] max-h-[380px] overflow-y-auto rose-scroll flex flex-col gap-2.5 p-3 rounded-xl bg-white/75 border border-[#CFA6B8]/50">
            {messages.length === 0 ? (
              <div className="m-auto text-center text-xs text-[#7A636E] px-4">
                No messages yet. Post a developer question or send an update below to start the
                client thread.
              </div>
            ) : (
              messages.map((msg) => {
                const isDev = msg.sender === 'developer';
                return (
                  <div
                    key={msg.id}
                    className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      isDev
                        ? 'self-end bg-[#7C3A58] text-white'
                        : 'self-start bg-[#F3DCE6] text-[#2A1C23] border border-[#CFA6B8]/60'
                    }`}
                  >
                    <div
                      className={`flex items-center justify-between gap-3 text-[10px] mb-1 ${
                        isDev ? 'text-[#F3DCE6]' : 'text-[#5E4853]'
                      }`}
                    >
                      <span className="font-semibold">{msg.senderName}</span>
                      <span>{new Date(msg.createdAt).toLocaleTimeString()}</span>
                    </div>
                    <p className="whitespace-pre-wrap">{msg.text}</p>
                  </div>
                );
              })
            )}
          </div>

          <form onSubmit={handleMessageSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              placeholder="Write a clarification message to the client…"
              maxLength={2000}
              className="flex-1 px-3.5 py-2.5 rounded-xl text-xs bg-white/90 border border-[#CFA6B8]/70 text-[#2A1C23] placeholder:text-[#9A7E8B] focus:outline-none focus:border-[#7C3A58]"
            />
            <button
              type="submit"
              disabled={isSendingMessage || !messageText.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-[#7C3A58] hover:bg-[#642B45] transition-colors cursor-pointer disabled:opacity-45"
            >
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
              Send
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}

