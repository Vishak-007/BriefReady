import type React from 'react';
import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { BriefAnalysis, RequirementLabel } from '../types/brief';
import { getVerifiedQuote } from '../utils/briefUtils';
import { CustomSelect, type SelectOption } from './CustomSelect';

const REQUIREMENT_OPTIONS: SelectOption<RequirementLabel>[] = [
  { value: 'confirmed', label: 'Confirmed', tone: 'confirmed' },
  { value: 'unclear', label: 'Unclear', tone: 'unclear' },
  { value: 'missing', label: 'Missing', tone: 'missing' },
];

interface PointsViewProps {
  analysis: BriefAnalysis;
  currentLabel: RequirementLabel;
  activePointId: string | null;
  onCardClick: (pointId: string) => void;
  onChangeLabel: (pointId: string, nextLabel: RequirementLabel) => void;
  onEditText: (pointId: string, text: string) => void;
  onDeletePoint: (pointId: string) => void;
  onAddPoint: (label: RequirementLabel, category: string, text: string) => void;
}

const SECTION_DESCRIPTIONS: Record<RequirementLabel, string> = {
  confirmed: 'Explicit facts stated directly by the client. Verified quotes stay read-only.',
  unclear: 'Subjective or ambiguous wording that needs specific boundaries before work starts.',
  missing: 'Critical decisions not yet mentioned by the client.',
};

export function PointsView({
  analysis,
  currentLabel,
  activePointId,
  onCardClick,
  onChangeLabel,
  onEditText,
  onDeletePoint,
  onAddPoint,
}: PointsViewProps) {
  const [newLabel, setNewLabel] = useState<RequirementLabel>(currentLabel);
  const [newCategory, setNewCategory] = useState('');
  const [newText, setNewText] = useState('');

  useEffect(() => {
    setNewLabel(currentLabel);
  }, [currentLabel]);

  const items = analysis.points.filter((pt) => pt.label === currentLabel);
  const headingTitle = `${currentLabel.charAt(0).toUpperCase() + currentLabel.slice(1)} Requirements`;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedText = newText.trim();
    if (!trimmedText) return;
    onAddPoint(newLabel, newCategory.trim() || 'General', trimmedText);
    setNewCategory('');
    setNewText('');
  };

  return (
    <section className="rose-glass rounded-2xl p-5 sm:p-6" aria-labelledby="points-section-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 mb-5 border-b border-[#CFA6B8]/40">
        <div>
          <h2 id="points-section-heading" className="text-xl font-semibold text-[#2A1C23]">
            {headingTitle}
          </h2>
          <p className="text-xs text-[#5E4853] mt-0.5">{SECTION_DESCRIPTIONS[currentLabel]}</p>
        </div>
        <span className="font-mono-num text-xs text-[#7A636E]">
          {items.length} item{items.length === 1 ? '' : 's'}
        </span>
      </div>

      {items.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-[#CFA6B8] text-center text-sm text-[#7A636E] mb-6">
          No {currentLabel} requirements right now. Add one below or move items from another tab.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mb-6">
          {items.map((pt) => {
            const verifiedQuote = getVerifiedQuote(analysis.request_text, pt);
            const isHighlighted = activePointId === pt.id;
            const hoverBg =
              pt.label === 'confirmed'
                ? 'hover:bg-emerald-50/45 hover:border-emerald-300/70'
                : pt.label === 'unclear'
                  ? 'hover:bg-amber-50/50 hover:border-amber-300/70'
                  : 'hover:bg-rose-50/50 hover:border-rose-300/70';

            return (
              <article
                key={pt.id}
                id={`point-card-${pt.id}`}
                onClick={(e) => {
                  const target = e.target as HTMLElement;
                  if (target.closest('button, textarea, input, [role="combobox"], [role="option"]')) {
                    return;
                  }
                  onCardClick(pt.id);
                }}
                className={`group rose-card rounded-2xl p-4 min-h-[192px] flex flex-col justify-between gap-3 cursor-pointer ${hoverBg} ${
                  isHighlighted
                    ? 'point-focus-pulse ring-2 ring-[#7C3A58] bg-white shadow-[0_12px_28px_rgba(124,58,88,0.14)]'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span className="text-xs font-semibold text-[#7A636E] truncate">
                    {pt.category}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <CustomSelect
                      value={pt.label}
                      options={REQUIREMENT_OPTIONS}
                      ariaLabel={`Change status for ${pt.text}`}
                      onChange={(nextLabel) => onChangeLabel(pt.id, nextLabel)}
                    />
                    <button
                      type="button"
                      onClick={() => onDeletePoint(pt.id)}
                      aria-label={`Delete requirement ${pt.text}`}
                      title="Delete requirement"
                      className="p-1.5 rounded-lg text-[#8F707F] opacity-50 group-hover:opacity-100 focus-visible:opacity-100 hover:opacity-100 hover:text-rose-800 hover:bg-rose-50 transition-all cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <textarea
                  value={pt.text}
                  rows={3}
                  onChange={(e) => onEditText(pt.id, e.target.value)}
                  aria-label="Edit requirement description"
                  className="w-full text-sm font-medium text-[#2A1C23] leading-relaxed bg-transparent rounded-lg p-1.5 -mx-1.5 resize-none focus:bg-[#FBF6F8] focus:outline-none focus:ring-1 focus:ring-[#7C3A58]/50 transition-colors"
                />

                <div className="pt-2 border-t border-[#F3DCE6] min-h-[28px] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    {verifiedQuote ? (
                      <p className="text-xs italic text-[#5E4853] leading-relaxed">
                        Quote: “{verifiedQuote}”
                      </p>
                    ) : pt.userAdded ? (
                      <span className="text-xs font-medium text-[#7C3A58]">Added by you</span>
                    ) : (
                      <span className="text-xs text-[#8F707F]">No direct source quote</span>
                    )}
                  </div>

                  {pt.label !== 'confirmed' && (
                    <label
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#7C3A58] shrink-0 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={false}
                        onChange={() => onChangeLabel(pt.id, 'confirmed')}
                        aria-label={`Confirm ${pt.text}`}
                        className="w-3.5 h-3.5 rounded accent-[#7C3A58] cursor-pointer"
                      />
                      Confirm
                    </label>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Inline Add Requirement Bar */}
      <form
        onSubmit={handleSubmit}
        aria-label="Add new requirement"
        className="pt-4 border-t border-[#CFA6B8]/40 flex flex-wrap items-center gap-2.5"
      >
        <CustomSelect
          value={newLabel}
          options={REQUIREMENT_OPTIONS}
          ariaLabel="New requirement status"
          onChange={setNewLabel}
        />
        <input
          type="text"
          value={newCategory}
          onChange={(e) => setNewCategory(e.target.value)}
          placeholder="Category (e.g., Content)"
          maxLength={60}
          className="w-40 sm:w-44 px-3 py-2 rounded-xl text-xs bg-white/90 border border-[#CFA6B8]/70 text-[#2A1C23] placeholder:text-[#9A7E8B] focus:outline-none focus:border-[#7C3A58]"
        />
        <input
          type="text"
          value={newText}
          onChange={(e) => setNewText(e.target.value)}
          placeholder="Add a requirement or missing decision…"
          maxLength={400}
          required
          className="flex-1 min-w-[200px] px-3 py-2 rounded-xl text-xs bg-white/90 border border-[#CFA6B8]/70 text-[#2A1C23] placeholder:text-[#9A7E8B] focus:outline-none focus:border-[#7C3A58]"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#F3DCE6] hover:bg-[#E8C4D4] text-[#4A1D32] border border-[#CFA6B8]/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          Add point
        </button>
      </form>
    </section>
  );
}
