import type {
  BriefAnalysis,
  BriefPoint,
  ClientQuestion,
  ProjectBrief,
  QuestionPriority,
  RequirementLabel,
} from '../types/brief';

const PRIORITY_RANK: Record<QuestionPriority, number> = {
  high: 1,
  medium: 2,
  low: 3,
};

export interface VerifiedSegment {
  type: 'text' | 'highlight';
  text: string;
  point?: BriefPoint;
}

export function getVerifiedQuote(requestText: string, point: BriefPoint): string | null {
  if (
    typeof point.quote !== 'string' ||
    typeof point.start !== 'number' ||
    typeof point.end !== 'number' ||
    point.start < 0 ||
    point.end <= point.start ||
    point.end > requestText.length
  ) {
    return null;
  }
  return requestText.slice(point.start, point.end) === point.quote ? point.quote : null;
}

export function buildSourceHighlightSegments(
  requestText: string,
  points: BriefPoint[]
): {
  segments: VerifiedSegment[];
  coverageCounts: Record<RequirementLabel, number>;
} {
  const validSpans = points
    .filter((point) => getVerifiedQuote(requestText, point) !== null)
    .sort((a, b) => (a.start ?? 0) - (b.start ?? 0) || (b.end ?? 0) - (a.end ?? 0));

  const segments: VerifiedSegment[] = [];
  const coverageCounts: Record<RequirementLabel, number> = {
    confirmed: 0,
    unclear: 0,
    missing: 0,
  };

  let cursor = 0;

  for (const pt of validSpans) {
    const start = pt.start as number;
    const end = pt.end as number;
    if (start < cursor) {
      continue;
    }
    if (start > cursor) {
      segments.push({ type: 'text', text: requestText.slice(cursor, start) });
    }
    segments.push({
      type: 'highlight',
      text: requestText.slice(start, end),
      point: pt,
    });
    coverageCounts[pt.label] += 1;
    cursor = end;
  }

  if (cursor < requestText.length) {
    segments.push({ type: 'text', text: requestText.slice(cursor) });
  }

  return { segments, coverageCounts };
}

export function getPrioritizedQuestions(
  questions: ClientQuestion[]
): Array<{ question: ClientQuestion; index: number }> {
  return questions
    .map((question, index) => ({ question, index }))
    .sort((a, b) => PRIORITY_RANK[a.question.priority] - PRIORITY_RANK[b.question.priority]);
}

const PRIORITY_LABEL: Record<QuestionPriority, string> = {
  high: 'Critical',
  medium: 'Important',
  low: 'Nice to have',
};

export function formatQuestionPriority(priority: QuestionPriority): string {
  return PRIORITY_LABEL[priority] ?? priority;
}

/**
 * Joins questions into one numbered message the freelancer can paste to the client.
 * Answer options go on an indented line under their question; "why it matters" is freelancer-only and left out.
 */
export function formatQuestionsForClient(questions: ClientQuestion[]): string {
  return questions
    .map((question, idx) => {
      const line = `${idx + 1}. ${question.text.trim()}`;
      const options = (question.options ?? []).filter((o) => o.trim());
      return options.length ? `${line}\n   Options: ${options.join(' / ')}` : line;
    })
    .join('\n\n');
}

export function isQuestionResolved(status: ClientQuestion['status']): boolean {
  return status === 'answered' || status === 'approved';
}

/**
 * Computes a live readiness score (0-100) from the current brief state.
 * Hits 100 when every requirement is confirmed (0 unclear, 0 missing)
 * and every client question is answered or approved.
 */
export function computeReadinessScore(analysis: BriefAnalysis, hasEdits: boolean): number {
  const totalPoints = analysis.points.length;
  const confirmedCount = analysis.points.filter((p) => p.label === 'confirmed').length;
  const unclearCount = analysis.points.filter((p) => p.label === 'unclear').length;
  const missingCount = analysis.points.filter((p) => p.label === 'missing').length;

  const totalQuestions = analysis.questions.length;
  const resolvedQuestions = analysis.questions.filter((q) => isQuestionResolved(q.status)).length;
  const openQuestions = totalQuestions - resolvedQuestions;

  if (totalPoints > 0 && unclearCount === 0 && missingCount === 0 && openQuestions === 0) {
    return 100;
  }

  if (!hasEdits) {
    return Math.max(0, Math.min(100, Math.round(analysis.initial_readiness_score)));
  }

  const pointRatio = totalPoints > 0 ? confirmedCount / totalPoints : 0;
  const questionRatio = totalQuestions > 0 ? resolvedQuestions / totalQuestions : 1;
  const computed = Math.round(pointRatio * 70 + questionRatio * 30);

  return Math.max(0, Math.min(99, computed));
}

export function getReadinessBlockers(analysis: BriefAnalysis): {
  unclearCount: number;
  missingCount: number;
  openQuestionsCount: number;
} {
  return {
    unclearCount: analysis.points.filter((p) => p.label === 'unclear').length,
    missingCount: analysis.points.filter((p) => p.label === 'missing').length,
    openQuestionsCount: analysis.questions.filter((q) => !isQuestionResolved(q.status)).length,
  };
}

/** The written brief as markdown: summary, then each section with its status and open items. Empty if there is no brief. */
export function formatProjectBriefMarkdown(brief: ProjectBrief | undefined, headingLevel = 3): string {
  if (!brief || brief.sections.length === 0) return '';
  const hashes = '#'.repeat(headingLevel);
  const sections = brief.sections.map((section) => {
    const toConfirm = section.to_confirm.length
      ? `\n\n**To confirm:**\n${section.to_confirm.map((item) => `- ${item}`).join('\n')}`
      : '';
    return `${hashes} ${section.heading} — ${section.status}\n\n${section.content.trim()}${toConfirm}`;
  });
  return [`**${brief.title}**`, '', brief.summary, '', sections.join('\n\n')].join('\n');
}

export function formatFullBriefText(analysis: BriefAnalysis, liveScore: number): string {
  const formatGroup = (lbl: RequirementLabel, title: string) => {
    const list = analysis.points.filter((p) => p.label === lbl);
    if (!list.length) return `${title}:\n- None`;
    return (
      `${title}:\n` +
      list
        .map((p) => {
          const verified = getVerifiedQuote(analysis.request_text, p);
          return verified
            ? `- [${p.category}] ${p.text} (Quote: "${verified}")`
            : `- [${p.category}] ${p.text}`;
        })
        .join('\n')
    );
  };

  const checklistTxt = analysis.checklist.length
    ? analysis.checklist.map((c) => `- [${c.done ? 'x' : ' '}] ${c.text}`).join('\n')
    : '- None';

  const questionsTxt = getPrioritizedQuestions(analysis.questions)
    .map(
      ({ question }, i) =>
        `${i + 1}. (${formatQuestionPriority(question.priority).toUpperCase()}) ${question.text}` +
        `${question.options?.length ? ` (Options: ${question.options.join(' / ')})` : ''} [${question.status}]`
    )
    .join('\n');

  const briefText = formatProjectBriefMarkdown(analysis.brief);

  return [
    `${analysis.title.toUpperCase()} — PROJECT BRIEF (Readiness Score: ${liveScore}/100)`,
    '',
    ...(briefText ? ['PROJECT BRIEF:', briefText, ''] : []),
    formatGroup('confirmed', 'CONFIRMED REQUIREMENTS'),
    '',
    formatGroup('unclear', 'UNCLEAR WORDING (NEEDS CLARIFICATION)'),
    '',
    formatGroup('missing', 'MISSING DECISIONS'),
    '',
    'DELIVERABLES CHECKLIST:',
    checklistTxt,
    '',
    'CLIENT CLARIFICATION QUESTIONS:',
    questionsTxt || '- None',
  ].join('\n');
}

export function buildClientClarificationMarkdown(
  analysis: BriefAnalysis,
  liveScore: number,
  selectedQuestionIds: string[]
): string {
  const requestText = analysis.request_text.trim();
  const requestSummary = requestText
    ? requestText
        .split(/\r?\n/)
        .map((line) => `> ${line}`)
        .join('\n')
    : '_No original client request was provided._';

  const formatPoints = (label: RequirementLabel) => {
    const points = analysis.points.filter((point) => point.label === label);
    return points.length
      ? points.map((point) => `- **${point.category}:** ${point.text}`).join('\n')
      : '- None';
  };

  const checklist = analysis.checklist.length
    ? analysis.checklist.map((item) => `- [${item.done ? 'x' : ' '}] ${item.text}`).join('\n')
    : '- None';

  const selectedSet = new Set(selectedQuestionIds);
  const prioritized = getPrioritizedQuestions(analysis.questions);
  const selected = prioritized.filter(({ question }) => selectedSet.has(question.id));
  const questionsToInclude = selected.length ? selected : prioritized;

  const questions = questionsToInclude.length
    ? questionsToInclude
        .map(
          ({ question }, index) =>
            `${index + 1}. **[${formatQuestionPriority(question.priority).toUpperCase()}]** ${question.text}` +
            `${question.options?.length ? `\n\n   _Options: ${question.options.join(' / ')}_` : ''}` +
            `\n\n   [Client Answer]: ______________________________`
        )
        .join('\n\n')
    : '- None';

  return [
    `# BriefReady — ${analysis.title}`,
    '',
    '## Project summary (original client request)',
    requestSummary,
    '',
    ...(analysis.brief ? ['## Project brief', formatProjectBriefMarkdown(analysis.brief), ''] : []),
    '## Readiness',
    `**Readiness score:** ${liveScore}/100`,
    '',
    '## Confirmed requirements',
    formatPoints('confirmed'),
    '',
    '## Deliverables checklist',
    checklist,
    '',
    '## Unclear decisions requiring confirmation',
    formatPoints('unclear'),
    '',
    '## Missing decisions requiring confirmation',
    formatPoints('missing'),
    '',
    `## Client questions (${selected.length ? 'selected' : 'all prioritized'})`,
    questions,
  ].join('\n');
}
