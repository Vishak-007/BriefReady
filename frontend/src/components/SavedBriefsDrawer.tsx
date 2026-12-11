import { useEffect } from 'react';
import { FileText, Loader2, Trash2, X } from 'lucide-react';
import type { SavedBriefSummary } from '../types/brief';

interface SavedBriefsDrawerProps {
  open: boolean;
  briefs: SavedBriefSummary[];
  activeBriefId?: string;
  loading: boolean;
  onClose: () => void;
  onSelect: (brief: SavedBriefSummary) => void;
  onDelete: (briefId: string) => void;
}

export function SavedBriefsDrawer({
  open,
  briefs,
  activeBriefId,
  loading,
  onClose,
  onSelect,
  onDelete,
}: SavedBriefsDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop-enter fixed inset-0 z-50 flex justify-end bg-[#2A1C23]/30 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="saved-briefs-drawer-title"
      onClick={onClose}
    >
      <div
        className="drawer-panel-enter w-full max-w-md h-full bg-[#FDF9FB] border-l border-[#CFA6B8]/70 shadow-2xl p-6 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-4 border-b border-[#CFA6B8]/45">
          <div>
            <h2 id="saved-briefs-drawer-title" className="text-lg font-semibold text-[#2A1C23]">
              Saved briefs
            </h2>
            <p className="text-xs text-[#7A636E]">Synced to your account</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close saved briefs"
            className="p-1.5 rounded-lg text-[#7A636E] hover:bg-[#F3DCE6] hover:text-[#2A1C23] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto rose-scroll py-4 flex flex-col gap-3">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-[#7A636E]">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              Loading briefs…
            </div>
          ) : briefs.length === 0 ? (
            <div className="p-8 rounded-xl border border-dashed border-[#CFA6B8] text-center text-sm text-[#7A636E]">
              No saved briefs yet. Save an active brief from the workspace toolbar to access it
              later across sessions.
            </div>
          ) : (
            briefs.map((brief) => {
              const isCurrent = brief.id === activeBriefId;
              return (
                <div
                  key={brief.id}
                  className={`rose-card rounded-xl p-4 border flex items-start justify-between gap-3 ${
                    isCurrent
                      ? 'bg-[#F3DCE6]/70 border-[#7C3A58]/50'
                      : 'bg-white border-[#CFA6B8]/55 hover:border-[#7C3A58]/40'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(brief);
                      onClose();
                    }}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#2A1C23]">
                      <FileText className="w-4 h-4 text-[#7C3A58] shrink-0" aria-hidden="true" />
                      <span className="truncate">{brief.title}</span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2 text-xs text-[#7A636E]">
                      <span className="font-mono-num font-semibold text-[#7C3A58]">
                        Readiness {brief.readinessScore}/100
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{brief.updatedAtLabel}</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onDelete(brief.id)}
                    aria-label={`Delete saved brief ${brief.title}`}
                    title="Delete brief"
                    className="p-1.5 rounded-lg text-[#8F707F] hover:text-rose-800 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
