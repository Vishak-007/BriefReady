import type React from 'react';
import { useState } from 'react';
import { CheckCheck, Copy, Download, Plus } from 'lucide-react';
import type { ClientQuestion, QuestionPriority, QuestionStatus } from '../types/brief';
import { getPrioritizedQuestions } from '../utils/briefUtils';
import { CheckCheck, Copy, Download } from 'lucide-react';
import type { ClientQuestion, QuestionStatus } from '../types/brief';
import { formatQuestionPriority, getPrioritizedQuestions } from '../utils/briefUtils';
import { CustomSelect, type SelectOption } from './CustomSelect';

const QUESTION_STATUS_OPTIONS: SelectOption<QuestionStatus>[] = [
  { value: 'pending', label: 'Pending', tone: 'pending' },
  { value: 'answered', label: 'Answered', tone: 'answered' },
  { value: 'needs_review', label: 'Needs review', tone: 'needs-review' },
  { value: 'follow_up_required', label: 'Follow-up required', tone: 'follow-up' },
  { value: 'approved', label: 'Approved', tone: 'approved' },
];

interface QuestionsViewProps {
  questions: ClientQuestion[];
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: () => void;
  onChangeStatus: (id: string, status: QuestionStatus) => void;
  onEditText: (id: string, text: string) => void;
  onAddDeveloperQuestion: (text: string, priority: QuestionPriority) => void;
  onCopySelected: () => void;
  onCopyAll: () => void;
  onDownloadMarkdown: () => void;
}

export function QuestionsView({
  questions,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  onChangeStatus,
  onEditText,
  onAddDeveloperQuestion,
  onCopySelected,
  onCopyAll,
  onDownloadMarkdown,
}: QuestionsViewProps) {
  const [newQuestionText, setNewQuestionText] = useState('');
  const [newPriority, setNewPriority] = useState<QuestionPriority>('high');

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newQuestionText.trim();
    if (!trimmed) return;
    onAddDeveloperQuestion(trimmed, newPriority);
    setNewQuestionText('');
  };
  const sorted = getPrioritizedQuestions(questions);
  const selectedSet = new Set(selectedIds);
  const selectedCount = questions.filter((q) => selectedSet.has(q.id)).length;
  const allSelected = questions.length > 0 && selectedCount === questions.length;

  return (
    <section
      className="rose-glass rounded-2xl p-5 sm:p-6"
      aria-labelledby="questions-view-heading"
    >
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pb-4 mb-5 border-b border-[#CFA6B8]/40">
        <div>
          <h2 id="questions-view-heading" className="text-xl font-semibold text-[#2A1C23]">
            Prioritized Client Questions
          </h2>
          <p className="text-xs text-[#5E4853] mt-0.5">
            Select questions to copy for your client email, or update statuses as answers arrive.
          </p>
        </div>

        <div
          role="group"
          aria-label="Client question actions"
          className="flex flex-wrap items-center gap-2"
        >
          <button
            type="button"
            disabled={questions.length === 0}
            onClick={onToggleSelectAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/90 hover:bg-[#F3DCE6]/70 text-[#2A1C23] border border-[#CFA6B8]/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
          >
            <CheckCheck className="w-3.5 h-3.5 text-[#7C3A58]" aria-hidden="true" />
            {allSelected ? 'Deselect all' : 'Select all'}
          </button>

          <span className="font-mono-num text-xs text-[#7A636E] px-1" aria-live="polite">
            {selectedCount > 0 ? `${selectedCount}/${questions.length} selected` : '0 selected'}
          </span>

          {selectedCount > 0 && (
            <button
              type="button"
              onClick={onCopySelected}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#7C3A58] hover:bg-[#642B45] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              Copy selected ({selectedCount})
            </button>
          )}

          <button
            type="button"
            disabled={questions.length === 0}
            onClick={onCopyAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/90 hover:bg-[#F3DCE6]/70 text-[#2A1C23] border border-[#CFA6B8]/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
          >
            <Copy className="w-3.5 h-3.5 text-[#7C3A58]" aria-hidden="true" />
            Copy all
          </button>

          <button
            type="button"
            onClick={onDownloadMarkdown}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#F3DCE6]/80 hover:bg-[#E8C4D4] text-[#4A1D32] border border-[#CFA6B8]/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Download brief (.md)
          </button>
        </div>
      </div>

      {sorted.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-[#CFA6B8] text-center text-sm text-[#7A636E]">
          No client questions were generated for this request.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {sorted.map(({ question: q }, idx) => {
            const isSelected = selectedSet.has(q.id);
            return (
              <article
                key={q.id}
                onClick={(e) => {
                  const target = e.target as HTMLElement;
                  if (target.closest('button, textarea, input, [role="combobox"], [role="option"]')) {
                    return;
                  }
                  onToggleSelect(q.id);
                }}
                className={`rose-card rounded-2xl p-4 min-h-[192px] flex flex-col justify-between gap-3 cursor-pointer ${
                  isSelected
                    ? 'ring-2 ring-[#7C3A58] bg-[#F3DCE6]/45 border-[#7C3A58]/50'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => onToggleSelect(q.id)}
                      aria-label={`Select question ${idx + 1}`}
                      className="w-4 h-4 rounded accent-[#7C3A58] cursor-pointer"
                    />
                    <span className="font-mono-num text-xs font-semibold text-[#7A636E]">
                      Question {idx + 1}
                    </span>
                  </label>

                  <CustomSelect
                    value={q.status}
                    options={QUESTION_STATUS_OPTIONS}
                    ariaLabel={`Status for question ${idx + 1}`}
                    onChange={(nextStatus) => onChangeStatus(q.id, nextStatus)}
                  />
                </div>

                <textarea
                  value={q.text}
                  rows={3}
                  onChange={(e) => onEditText(q.id, e.target.value)}
                  aria-label={`Edit question ${idx + 1}`}
                  className="w-full text-sm font-medium text-[#2A1C23] leading-relaxed bg-transparent rounded-lg p-1.5 -mx-1.5 resize-none focus:bg-[#FBF6F8] focus:outline-none focus:ring-1 focus:ring-[#7C3A58]/50 transition-colors"
                />

                {q.clientAnswer && (
                  <div className="px-2.5 py-2 rounded-lg bg-emerald-50/85 border border-emerald-200/80 text-xs text-emerald-950">
                    <span className="font-semibold">Client answer:</span> {q.clientAnswer}
                  </div>
                )}

                <div className="pt-2 border-t border-[#F3DCE6] flex items-center justify-between text-xs">
                {q.options && q.options.length > 0 && (
                  <ul aria-label={`Answer options for question ${idx + 1}`} className="flex flex-wrap gap-1.5">
                    {q.options.map((option) => (
                      <li
                        key={option}
                        className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#FBF6F8] text-[#5E4853] border border-[#CFA6B8]/60"
                      >
                        {option}
                      </li>
                    ))}
                  </ul>
                )}

                <div className="pt-2 border-t border-[#F3DCE6] flex flex-col gap-1 text-xs">
                  <span
                    className={`font-semibold ${
                      q.priority === 'high'
                        ? 'text-[#7C3A58]'
                        : q.priority === 'medium'
                          ? 'text-amber-900'
                          : 'text-[#7A636E]'
                    }`}
                  >
                    {formatQuestionPriority(q.priority)}
                  </span>
                  {q.author === 'developer' && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#F3DCE6] text-[#4A1D32]">
                      Developer
                    </span>
                  {q.why_it_matters && (
                    <p className="text-[#7A636E] leading-snug">
                      <span className="sr-only">Why it matters (not sent to the client): </span>
                      {q.why_it_matters}
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <form
        onSubmit={handleAddSubmit}
        aria-label="Post developer clarification question"
        className="mt-6 pt-4 border-t border-[#CFA6B8]/40 flex flex-wrap items-center gap-2.5"
      >
        <select
          value={newPriority}
          onChange={(e) => setNewPriority(e.target.value as QuestionPriority)}
          aria-label="New question priority"
          className="px-3 py-2 rounded-xl text-xs font-semibold bg-white/90 border border-[#CFA6B8]/70 text-[#2A1C23] focus:outline-none focus:border-[#7C3A58]"
        >
          <option value="high">High priority</option>
          <option value="medium">Medium priority</option>
          <option value="low">Low priority</option>
        </select>
        <input
          type="text"
          value={newQuestionText}
          onChange={(e) => setNewQuestionText(e.target.value)}
          placeholder="Post a developer question or doubt for the client…"
          maxLength={500}
          required
          className="flex-1 min-w-[220px] px-3 py-2 rounded-xl text-xs bg-white/90 border border-[#CFA6B8]/70 text-[#2A1C23] placeholder:text-[#9A7E8B] focus:outline-none focus:border-[#7C3A58]"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#F3DCE6] hover:bg-[#E8C4D4] text-[#4A1D32] border border-[#CFA6B8]/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          Add developer question
        </button>
      </form>
    </section>
  );
}
