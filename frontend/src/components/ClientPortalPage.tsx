import type React from 'react';
import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  MessageSquare,
  Send,
  Star,
} from 'lucide-react';
import {
  fetchPortalSession,
  postPortalMessage,
  submitClientPortalResponse,
  type PortalSessionDto,
} from '../services/portalApi';

interface ClientPortalPageProps {
  portalId: string;
  onExitToDeveloper?: () => void;
  onSessionUpdated?: (session: PortalSessionDto) => void;
}

export function ClientPortalPage({
  portalId,
  onExitToDeveloper,
  onSessionUpdated,
}: ClientPortalPageProps) {
  const [session, setSession] = useState<PortalSessionDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [clientName, setClientName] = useState('Client');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [confirmedDeliverables, setConfirmedDeliverables] = useState<Record<string, boolean>>({});
  const [confirmedPoints, setConfirmedPoints] = useState<Record<string, boolean>>({});
  const [ratingScore, setRatingScore] = useState<number>(5);
  const [ratingFeedback, setRatingFeedback] = useState('');
  const [confirmBrief, setConfirmBrief] = useState(true);
  const [chatInput, setChatInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sendingChat, setSendingChat] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchPortalSession(portalId)
      .then((loaded) => {
        if (cancelled) return;
        setSession(loaded);
        const initialAnswers: Record<string, string> = {};
        for (const q of loaded.questions) {
          if (q.clientAnswer) initialAnswers[q.id] = q.clientAnswer;
        }
        setAnswers(initialAnswers);

        const initialDelivs: Record<string, boolean> = {};
        for (const d of loaded.checklist) {
          if (d.clientConfirmed) initialDelivs[d.id] = true;
        }
        setConfirmedDeliverables(initialDelivs);

        if (loaded.clientRating) {
          setRatingScore(loaded.clientRating.score);
          setRatingFeedback(loaded.clientRating.feedback);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load client portal.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [portalId]);

  const handleSubmitAll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || submitting) return;
    setSubmitting(true);
    setStatusNotice(null);

    try {
      const answerPayload = Object.entries(answers)
        .filter(([, text]) => text.trim().length > 0)
        .map(([questionId, answer]) => ({ questionId, answer: answer.trim() }));

      const confirmedDeliverableIds = Object.entries(confirmedDeliverables)
        .filter(([, checked]) => checked)
        .map(([id]) => id);

      const confirmedPointIds = Object.entries(confirmedPoints)
        .filter(([, checked]) => checked)
        .map(([id]) => id);

      const { session: updated } = await submitClientPortalResponse(session.id, {
        clientName: clientName.trim() || 'Client',
        answers: answerPayload,
        confirmedDeliverableIds,
        confirmedPointIds,
        rating: {
          score: ratingScore,
          feedback: ratingFeedback.trim(),
        },
        confirmBrief,
      });

      setSession(updated);
      onSessionUpdated?.(updated);
      setStatusNotice('Your answers, rating, and confirmations were sent to the developer.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit response.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !chatInput.trim() || sendingChat) return;
    setSendingChat(true);
    try {
      const { session: updated } = await postPortalMessage(session.id, {
        sender: 'client',
        senderName: clientName.trim() || 'Client',
        text: chatInput.trim(),
      });
      setSession(updated);
      onSessionUpdated?.(updated);
      setChatInput('');
    } finally {
      setSendingChat(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto py-16 text-center text-sm text-[#5E4853] flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-[#7C3A58]" aria-hidden="true" />
        Loading Client Clarification Portal…
      </div>
    );
  }

  if (error || !session) {
    return (
      <div className="max-w-xl mx-auto py-12 rose-glass rounded-2xl p-8 text-center">
        <h1 className="text-xl font-semibold text-[#2A1C23]">Portal unavailable</h1>
        <p className="text-sm text-[#5E4853] mt-2">{error || 'Portal link is invalid or expired.'}</p>
        {onExitToDeveloper && (
          <button
            type="button"
            onClick={onExitToDeveloper}
            className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-[#7C3A58] hover:bg-[#642B45] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Return to Developer Workspace
          </button>
        )}
      </div>
    );
  }

  const openGaps = session.points.filter((pt) => pt.label !== 'confirmed');

  return (
    <div className="max-w-5xl mx-auto flex flex-col gap-5 pb-12">
      <div className="rose-glass rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[#7C3A58]">
            Client Review &amp; Clarification Portal
          </p>
          <h1 className="text-2xl font-semibold text-[#2A1C23] mt-0.5">{session.title}</h1>
          <p className="text-xs text-[#5E4853] mt-1">
            Review your original request and the developer’s structured report, answer open doubts,
            rate accuracy, and confirm deliverables.
          </p>
        </div>

        {onExitToDeveloper && (
          <button
            type="button"
            onClick={onExitToDeveloper}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/90 hover:bg-[#F3DCE6]/70 text-[#2A1C23] border border-[#CFA6B8]/70 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#7C3A58]" aria-hidden="true" />
            Back to Developer View
          </button>
        )}
      </div>

      {/* Original Message + Report Snapshot */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="rose-glass rounded-2xl p-5">
          <h2 className="text-base font-semibold text-[#2A1C23] mb-2">Your Original Message</h2>
          <p className="text-sm text-[#2A1C23] leading-relaxed bg-white/85 rounded-xl p-3.5 border border-[#CFA6B8]/50 whitespace-pre-wrap">
            {session.request_text}
          </p>
        </section>

        <section className="rose-glass rounded-2xl p-5">
          <h2 className="text-base font-semibold text-[#2A1C23] mb-2">
            Developer Brief Summary ({session.points.length} items)
          </h2>
          <div className="flex flex-col gap-2 max-h-52 overflow-y-auto rose-scroll pr-1">
            {session.points.map((pt) => (
              <div
                key={pt.id}
                className="p-2.5 rounded-xl bg-white/85 border border-[#CFA6B8]/45 text-xs"
              >
                <span className="font-semibold text-[#7C3A58] uppercase">{pt.label}</span> ·{' '}
                <span className="font-semibold text-[#2A1C23]">{pt.category}:</span>{' '}
                <span className="text-[#5E4853]">{pt.text}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <form onSubmit={handleSubmitAll} className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        <div className="lg:col-span-2 flex flex-col gap-5">
          {/* Clarification Questions */}
          <section className="rose-glass rounded-2xl p-5">
            <h2 className="text-lg font-semibold text-[#2A1C23] mb-1">
              Questions from Your Developer ({session.questions.length})
            </h2>
            <p className="text-xs text-[#5E4853] mb-4">
              Provide clear answers so development can proceed without guesswork.
            </p>

            <div className="flex flex-col gap-3">
              {session.questions.map((q, idx) => (
                <div
                  key={q.id}
                  className="p-3.5 rounded-xl bg-white/85 border border-[#CFA6B8]/55 flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#2A1C23]">
                      {idx + 1}. {q.text}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#F3DCE6] text-[#4A1D32] shrink-0">
                      {q.author === 'developer' ? 'Developer doubt' : `${q.priority} priority`}
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    value={answers[q.id] ?? ''}
                    onChange={(e) =>
                      setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                    }
                    placeholder="Type your clarification here…"
                    className="w-full p-2.5 rounded-lg bg-[#FDF9FB] border border-[#CFA6B8]/60 text-xs text-[#2A1C23] focus:outline-none focus:border-[#7C3A58]"
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Confirm Deliverables & Open Items */}
          <section className="rose-glass rounded-2xl p-5 flex flex-col gap-4">
            <div>
              <h2 className="text-lg font-semibold text-[#2A1C23]">
                Confirm Scope &amp; Deliverables
              </h2>
              <p className="text-xs text-[#5E4853]">
                Tick each deliverable and clarified item you confirm for this project.
              </p>
            </div>

            {session.checklist.length > 0 && (
              <div className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold text-[#5E4853] uppercase font-sans">
                  Deliverables
                </h3>
                {session.checklist.map((item) => (
                  <label
                    key={item.id}
                    className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/85 border border-[#CFA6B8]/45 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(confirmedDeliverables[item.id])}
                      onChange={(e) =>
                        setConfirmedDeliverables((prev) => ({
                          ...prev,
                          [item.id]: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 rounded accent-[#7C3A58] cursor-pointer"
                    />
                    <span className="text-[#2A1C23] font-medium">{item.text}</span>
                  </label>
                ))}
              </div>
            )}

            {openGaps.length > 0 && (
              <div className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold text-[#5E4853] uppercase font-sans">
                  Unclear / Missing Items to Confirm
                </h3>
                {openGaps.map((pt) => (
                  <label
                    key={pt.id}
                    className="flex items-start gap-2.5 p-2.5 rounded-xl bg-white/85 border border-[#CFA6B8]/45 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(confirmedPoints[pt.id])}
                      onChange={(e) =>
                        setConfirmedPoints((prev) => ({ ...prev, [pt.id]: e.target.checked }))
                      }
                      className="mt-0.5 w-4 h-4 rounded accent-[#7C3A58] cursor-pointer"
                    />
                    <span className="text-[#2A1C23]">
                      <strong>{pt.category}:</strong> {pt.text}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Client Rating + Two-Way Chat */}
        <div className="flex flex-col gap-5">
          <section className="rose-glass rounded-2xl p-5 flex flex-col gap-3">
            <h2 className="text-base font-semibold text-[#2A1C23]">
              Rate Report &amp; Brief Accuracy
            </h2>

            <div>
              <label htmlFor="client-name-input" className="block text-xs font-semibold text-[#2A1C23] mb-1">
                Your Name
              </label>
              <input
                id="client-name-input"
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-xs bg-white/90 border border-[#CFA6B8]/70 text-[#2A1C23]"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-[#2A1C23] mb-1.5">
                How well does this brief match your request?
              </span>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRatingScore(star)}
                    aria-label={`Rate ${star} out of 5`}
                    className="p-1 rounded-lg hover:bg-[#F3DCE6] cursor-pointer"
                  >
                    <Star
                      className={`w-6 h-6 ${
                        star <= ratingScore
                          ? 'fill-[#7C3A58] text-[#7C3A58]'
                          : 'text-[#CFA6B8]'
                      }`}
                    />
                  </button>
                ))}
                <span className="ml-1 font-mono-num text-xs font-semibold text-[#2A1C23]">
                  {ratingScore}/5
                </span>
              </div>
            </div>

            <textarea
              rows={2}
              value={ratingFeedback}
              onChange={(e) => setRatingFeedback(e.target.value)}
              placeholder="Optional feedback on the brief or report…"
              className="w-full p-2.5 rounded-xl bg-white/90 border border-[#CFA6B8]/70 text-xs text-[#2A1C23]"
            />

            <label className="flex items-center gap-2 text-xs text-[#2A1C23] cursor-pointer">
              <input
                type="checkbox"
                checked={confirmBrief}
                onChange={(e) => setConfirmBrief(e.target.checked)}
                className="w-4 h-4 rounded accent-[#7C3A58]"
              />
              <span>I confirm these requirements and answers</span>
            </label>

            {statusNotice && (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{statusNotice}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-[#7C3A58] hover:bg-[#642B45] cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Sending…' : 'Send Answers, Rating & Confirmation'}
            </button>
          </section>

          <section className="rose-glass rounded-2xl p-5 flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#7C3A58]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[#2A1C23]">Messages with Developer</h2>
            </div>

            <div className="max-h-56 overflow-y-auto rose-scroll flex flex-col gap-2 p-2.5 rounded-xl bg-white/80 border border-[#CFA6B8]/50">
              {session.messages.length === 0 ? (
                <p className="text-xs text-[#7A636E] text-center py-4">No messages yet.</p>
              ) : (
                session.messages.map((msg) => {
                  const isClient = msg.sender === 'client';
                  return (
                    <div
                      key={msg.id}
                      className={`max-w-[85%] rounded-xl px-3 py-2 text-xs ${
                        isClient
                          ? 'self-end bg-[#7C3A58] text-white'
                          : 'self-start bg-[#F3DCE6] text-[#2A1C23]'
                      }`}
                    >
                      <p className="text-[10px] font-semibold opacity-80 mb-0.5">
                        {msg.senderName}
                      </p>
                      <p>{msg.text}</p>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSendChat(e);
                  }
                }}
                placeholder="Send a message to the developer…"
                className="flex-1 px-3 py-2 rounded-xl text-xs bg-white/90 border border-[#CFA6B8]/70 text-[#2A1C23]"
              />
              <button
                type="button"
                disabled={sendingChat || !chatInput.trim()}
                onClick={(e) => void handleSendChat(e)}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold text-white bg-[#7C3A58] hover:bg-[#642B45] cursor-pointer disabled:opacity-45"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </section>
        </div>
      </form>
    </div>
  );
}

