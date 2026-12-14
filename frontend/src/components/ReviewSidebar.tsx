import type React from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  HelpCircle,
  LayoutGrid,
  ListChecks,
  MessageSquareMore,
  Send,
} from 'lucide-react';
import type { BriefAnalysis, RequirementLabel, WorkspaceView } from '../types/brief';
import { buildSourceHighlightSegments } from '../utils/briefUtils';

interface ReviewSidebarProps {
  analysis: BriefAnalysis;
  activeView: WorkspaceView;
  activePointId: string | null;
  onSelectView: (view: WorkspaceView) => void;
  onHighlightClick: (pointId: string, label: RequirementLabel) => void;
  onCopyClientQuestions: () => void;
  /** Sections to leave out of the navigation, e.g. the Client Portal in a temporary workspace. */
  hiddenViews?: WorkspaceView[];
}

const NAV_ITEMS: Array<{
  view: WorkspaceView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { view: 'overview', label: 'Overview', icon: LayoutGrid },
  { view: 'confirmed', label: 'Confirmed', icon: Check },
  { view: 'unclear', label: 'Unclear', icon: AlertCircle },
  { view: 'missing', label: 'Missing', icon: HelpCircle },
  { view: 'deliverables', label: 'Deliverables', icon: ListChecks },
  { view: 'questions', label: 'Client Questions', icon: MessageSquareMore },
  { view: 'portal', label: 'Client Portal', icon: Send },
];

export function ReviewSidebar({
  analysis,
  activeView,
  activePointId,
  onSelectView,
  onHighlightClick,
  onCopyClientQuestions,
  hiddenViews,
}: ReviewSidebarProps) {
  const navItems = hiddenViews?.length
    ? NAV_ITEMS.filter((item) => !hiddenViews.includes(item.view))
    : NAV_ITEMS;

  const { segments, coverageCounts } = buildSourceHighlightSegments(
    analysis.request_text,
    analysis.points
  );

  const counts: Record<WorkspaceView, number> = {
    overview: analysis.points.length,
    confirmed: analysis.points.filter((p) => p.label === 'confirmed').length,
    unclear: analysis.points.filter((p) => p.label === 'unclear').length,
    missing: analysis.points.filter((p) => p.label === 'missing').length,
    deliverables: analysis.checklist.length,
    questions: analysis.questions.length,
    portal: analysis.messages?.length ?? 0,
  };

  const handleNavKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const currentIndex = navItems.findIndex((item) => item.view === activeView);
    let nextIndex = currentIndex;
    if (event.key === 'ArrowDown') nextIndex = (currentIndex + 1) % navItems.length;
    else if (event.key === 'ArrowUp')
      nextIndex = (currentIndex - 1 + navItems.length) % navItems.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = navItems.length - 1;
    else return;

    event.preventDefault();
    onSelectView(navItems[nextIndex].view);
  };

  return (
    <aside
      className="flex flex-col gap-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto rose-scroll min-w-0"
      aria-label="Review navigation and source message"
    >
      <nav
        role="tablist"
        aria-orientation="vertical"
        aria-label="Workspace sections"
        onKeyDown={handleNavKeyDown}
        className="rose-glass rounded-2xl p-2 flex flex-col gap-1"
      >
        {navItems.map(({ view, label, icon: Icon }) => {
          const isActive = activeView === view;
          return (
            <button
              key={view}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelectView(view)}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-sm transition-all whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7C3A58] ${
                isActive
                  ? 'bg-[#E8C4D4]/70 text-[#2A1C23] font-semibold shadow-[0_2px_8px_rgba(124,58,88,0.08)]'
                  : 'text-[#5E4853] font-medium hover:bg-[#F3DCE6]/55 hover:text-[#2A1C23]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#7C3A58]' : 'text-[#8F707F]'}`}
                  aria-hidden="true"
                />
                <span className="truncate">{label}</span>
              </span>
              <span
                className={`font-mono-num text-xs min-w-[1.5rem] text-right ${
                  isActive ? 'text-[#7C3A58] font-semibold' : 'text-[#7A636E]'
                }`}
              >
                {counts[view]}
              </span>
            </button>
          );
        })}
      </nav>

      <section
        className="rose-glass rounded-2xl p-5"
        aria-labelledby="source-message-heading"
      >
        <div className="flex items-baseline justify-between gap-2 pb-3 mb-3.5 border-b border-[#CFA6B8]/40">
          <h2 id="source-message-heading" className="text-base font-semibold text-[#2A1C23]">
            Original Client Message
          </h2>
          <span className="text-[11px] text-[#7A636E] whitespace-nowrap">
            Click highlight to jump
          </span>
        </div>

        <div className="bg-white/90 border border-[#CFA6B8]/55 rounded-xl p-4 max-h-56 overflow-y-auto rose-scroll text-[14.5px] leading-[1.78] text-[#2A1C23] whitespace-pre-wrap break-words">
          {segments.map((segment, idx) => {
            if (segment.type === 'text' || !segment.point) {
              return <span key={`txt-${idx}`}>{segment.text}</span>;
            }
            const pt = segment.point;
            const isActive = activePointId === pt.id;
            const toneClass =
              pt.label === 'confirmed'
                ? 'quote-hl-confirmed'
                : pt.label === 'unclear'
                  ? 'quote-hl-unclear'
                  : 'quote-hl-missing';

            return (
              <span
                key={`hl-${pt.id}-${idx}`}
                data-point-id={pt.id}
                role="button"
                tabIndex={0}
                aria-label={`Jump to ${pt.label} requirement: ${pt.text}`}
                onClick={() => onHighlightClick(pt.id, pt.label)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onHighlightClick(pt.id, pt.label);
                  }
                }}
                className={`quote-hl ${toneClass} ${isActive ? 'quote-hl-active' : ''}`}
              >
                {segment.text}
              </span>
            );
          })}
        </div>

        <p className="mt-2.5 text-[11.5px] text-[#7A636E] leading-relaxed">
          Highlights reflect exact substrings verified against the pasted request.
        </p>

        <div className="mt-4 pt-4 border-t border-[#CFA6B8]/35">
          <div className="flex items-baseline justify-between mb-2.5">
            <h3 className="text-xs font-semibold text-[#2A1C23] font-sans">Quote coverage</h3>
            <span className="text-[11px] text-[#7A636E]">Matched in source</span>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { key: 'confirmed', label: 'Confirmed', dot: 'bg-emerald-500', bg: 'bg-emerald-50/80 border-emerald-200/80 text-emerald-950' },
                { key: 'unclear', label: 'Unclear', dot: 'bg-amber-500', bg: 'bg-amber-50/85 border-amber-200/80 text-amber-950' },
                { key: 'missing', label: 'Missing', dot: 'bg-rose-500', bg: 'bg-rose-50/80 border-rose-200/80 text-rose-950' },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => onSelectView(item.key)}
                className={`flex items-center justify-between gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-all duration-200 hover:-translate-y-0.5 ${item.bg}`}
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${item.dot}`} aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="font-mono-num">{coverageCounts[item.key]}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onCopyClientQuestions}
            className="mt-3 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white/90 hover:bg-[#F3DCE6]/70 text-[#2A1C23] border border-[#CFA6B8]/70 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5 text-[#7C3A58]" aria-hidden="true" />
            Copy client questions
          </button>
        </div>
      </section>
    </aside>
  );
}
