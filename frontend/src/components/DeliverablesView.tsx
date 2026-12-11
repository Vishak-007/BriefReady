import type React from 'react';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { DeliverableItem } from '../types/brief';

interface DeliverablesViewProps {
  checklist: DeliverableItem[];
  onToggleDone: (id: string, done: boolean) => void;
  onEditText: (id: string, text: string) => void;
  onDelete: (id: string) => void;
  onAdd: (text: string) => void;
}

export function DeliverablesView({
  checklist,
  onToggleDone,
  onEditText,
  onDelete,
  onAdd,
}: DeliverablesViewProps) {
  const [newText, setNewText] = useState('');

  const completedCount = checklist.filter((c) => c.done).length;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = newText.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setNewText('');
  };

  return (
    <section
      className="rose-glass rounded-2xl p-5 sm:p-6"
      aria-labelledby="deliverables-view-heading"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 mb-5 border-b border-[#CFA6B8]/40">
        <div>
          <h2 id="deliverables-view-heading" className="text-xl font-semibold text-[#2A1C23]">
            Deliverables Checklist
          </h2>
          <p className="text-xs text-[#5E4853] mt-0.5">
            Track confirmed deliverables grounded in the client’s request.
          </p>
        </div>
        <span className="font-mono-num text-xs text-[#7A636E]">
          {completedCount} of {checklist.length} completed
        </span>
      </div>

      {checklist.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-[#CFA6B8] text-center text-sm text-[#7A636E] mb-6">
          No confirmed deliverables yet. Add one below.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mb-6">
          {checklist.map((item) => (
            <article
              key={item.id}
              className="group rose-card rounded-2xl p-4 min-h-[172px] flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={item.done}
                    onChange={(e) => onToggleDone(item.id, e.target.checked)}
                    aria-label={`Mark ${item.text} complete`}
                    className="w-4 h-4 rounded accent-[#7C3A58] cursor-pointer"
                  />
                  <span className="text-xs font-semibold text-[#7A636E]">Deliverable</span>
                </label>

                <button
                  type="button"
                  onClick={() => onDelete(item.id)}
                  aria-label={`Remove deliverable ${item.text}`}
                  title="Remove deliverable"
                  className="p-1.5 rounded-lg text-[#8F707F] opacity-50 group-hover:opacity-100 focus-visible:opacity-100 hover:opacity-100 hover:text-rose-800 hover:bg-rose-50 transition-all cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              <textarea
                value={item.text}
                rows={2}
                onChange={(e) => onEditText(item.id, e.target.value)}
                aria-label="Edit deliverable description"
                className={`w-full text-sm font-medium leading-relaxed bg-transparent rounded-lg p-1.5 -mx-1.5 resize-none focus:bg-[#FBF6F8] focus:outline-none focus:ring-1 focus:ring-[#7C3A58]/50 transition-colors ${
                  item.done ? 'line-through text-[#8F707F]' : 'text-[#2A1C23]'
                }`}
              />

              <div className="pt-2 border-t border-[#F3DCE6] flex items-center justify-between text-xs">
                <span className={item.done ? 'font-semibold text-emerald-800' : 'text-[#7A636E]'}>
                  {item.done ? 'Complete' : 'To do'}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        aria-label="Add deliverable item"
        className="pt-4 border-t border-[#CFA6B8]/40 flex flex-wrap items-center gap-2.5"
      >
        <input
          type="text"
          value={newText}
          onChange={(e) => setNewText(e.target.value)}
          placeholder="Add a confirmed deliverable…"
          maxLength={250}
          required
          className="flex-1 min-w-[220px] px-3.5 py-2 rounded-xl text-xs bg-white/90 border border-[#CFA6B8]/70 text-[#2A1C23] placeholder:text-[#9A7E8B] focus:outline-none focus:border-[#7C3A58]"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#F3DCE6] hover:bg-[#E8C4D4] text-[#4A1D32] border border-[#CFA6B8]/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          Add deliverable
        </button>
      </form>
    </section>
  );
}
