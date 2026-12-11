import type { BriefSectionStatus, ProjectBrief } from '../types/brief';

const STATUS_STYLE: Record<BriefSectionStatus, string> = {
  Confirmed: 'bg-emerald-50 text-emerald-800 border-emerald-300/80',
  'Partly confirmed': 'bg-amber-50 text-amber-900 border-amber-300/80',
  'To be confirmed': 'bg-rose-50 text-rose-800 border-rose-300/80',
};

interface ProjectBriefPanelProps {
  brief: ProjectBrief;
  onEditSectionContent: (index: number, content: string) => void;
}

export function ProjectBriefPanel({ brief, onEditSectionContent }: ProjectBriefPanelProps) {
  return (
    <section className="rose-glass rounded-2xl p-5 sm:p-6" aria-labelledby="project-brief-heading">
      <div className="pb-4 mb-4 border-b border-[#CFA6B8]/40">
        <span className="text-xs font-semibold text-[#7A636E]">Project brief</span>
        <h2 id="project-brief-heading" className="text-lg font-semibold text-[#2A1C23] mt-0.5">
          {brief.title}
        </h2>
        <p className="text-sm text-[#5E4853] mt-1 leading-relaxed">{brief.summary}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {brief.sections.map((section, index) => (
          <article key={section.heading} className="rose-card rounded-xl p-4 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#2A1C23]">{section.heading}</h3>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${STATUS_STYLE[section.status]}`}
              >
                {section.status}
              </span>
            </div>

            <textarea
              value={section.content}
              rows={3}
              onChange={(e) => onEditSectionContent(index, e.target.value)}
              aria-label={`Edit ${section.heading}`}
              className="w-full text-sm text-[#2A1C23] leading-relaxed bg-transparent rounded-lg p-1.5 -mx-1.5 resize-y focus:bg-[#FBF6F8] focus:outline-none focus:ring-1 focus:ring-[#7C3A58]/50 transition-colors"
            />

            {section.to_confirm.length > 0 && (
              <div className="pt-2 border-t border-[#F3DCE6]">
                <span className="text-xs font-semibold text-[#7C3A58]">To confirm</span>
                <ul className="mt-1 list-disc pl-4 text-xs text-[#5E4853] space-y-0.5">
                  {section.to_confirm.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
