import { describe, expect, it } from 'vitest';
import { createBakerySampleAnalysis } from '../data/samples';
import {
  buildClientClarificationMarkdown,
  buildSourceHighlightSegments,
  computeReadinessScore,
  formatFullBriefText,
  formatProjectBriefMarkdown,
  formatQuestionsForClient,
  getReadinessBlockers,
  getVerifiedQuote,
  isQuestionResolved,
} from '../utils/briefUtils';

describe('BriefReady core utilities', () => {
  it('joins questions into one numbered client message, with options but without freelancer notes', () => {
    const message = formatQuestionsForClient([
      {
        id: 'q1',
        point_id: null,
        text: 'Roughly what budget do you have in mind?',
        priority: 'high',
        status: 'pending',
        options: ['Under ₹20k', '₹20k–50k'],
        why_it_matters: 'Budget sets the scope.',
      },
      { id: 'q2', point_id: null, text: 'Who will write the website text?', priority: 'medium', status: 'pending' },
    ]);

    expect(message).toBe(
      '1. Roughly what budget do you have in mind?\n   Options: Under ₹20k / ₹20k–50k\n\n2. Who will write the website text?'
    );
    expect(message).not.toContain('Budget sets the scope.');
  });

  it('verifies exact substring quotes and rejects mismatched offsets', () => {
    const sample = createBakerySampleAnalysis();
    const first = sample.points[0];
    expect(getVerifiedQuote(sample.request_text, first)).toBe(
      'website for my bakery in Coimbatore'
    );

    const tampered = { ...first, start: 0, end: 5 };
    expect(getVerifiedQuote(sample.request_text, tampered)).toBeNull();
  });

  it('builds non-overlapping source highlight segments cleanly', () => {
    const sample = createBakerySampleAnalysis();
    const { segments, coverageCounts } = buildSourceHighlightSegments(
      sample.request_text,
      sample.points
    );

    const reconstructed = segments.map((s) => s.text).join('');
    expect(reconstructed).toBe(sample.request_text);
    expect(coverageCounts.confirmed).toBe(3);
    expect(coverageCounts.unclear).toBe(3);
    expect(coverageCounts.missing).toBe(0);
  });

  it('updates live readiness score and hits 100 when all points are confirmed and questions resolved', () => {
    const sample = createBakerySampleAnalysis();
    expect(computeReadinessScore(sample, false)).toBe(42);

    const fullyResolved = {
      ...sample,
      points: sample.points.map((pt) => ({ ...pt, label: 'confirmed' as const })),
      questions: sample.questions.map((q) => ({ ...q, status: 'answered' as const })),
    };

    expect(computeReadinessScore(fullyResolved, true)).toBe(100);
  });

  it('formats full brief plain text with verified quotes and checklist', () => {
    const sample = createBakerySampleAnalysis();
    const text = formatFullBriefText(sample, 42);
    expect(text).toContain('COIMBATORE BAKERY WEBSITE — PROJECT BRIEF (Readiness Score: 42/100)');
    expect(text).toContain('CONFIRMED REQUIREMENTS:');
    expect(text).toContain('DELIVERABLES CHECKLIST:');
    expect(text).toContain('CLIENT CLARIFICATION QUESTIONS:');
  });

  it('formats project brief markdown, client clarification markdown, blockers, and question resolution status', () => {
    expect(isQuestionResolved('answered')).toBe(true);
    expect(isQuestionResolved('approved')).toBe(true);
    expect(isQuestionResolved('pending')).toBe(false);
    expect(isQuestionResolved('needs_review')).toBe(false);
    expect(isQuestionResolved('follow_up_required')).toBe(false);

    const sample = createBakerySampleAnalysis();
    const blockers = getReadinessBlockers(sample);
    expect(blockers.unclearCount).toBe(3);
    expect(blockers.missingCount).toBe(4);
    expect(blockers.openQuestionsCount).toBe(sample.questions.length);

    const md = formatProjectBriefMarkdown({
      title: 'Bakery Brief',
      summary: 'Coimbatore bakery site.',
      sections: [
        {
          heading: 'Project overview',
          status: 'Partly confirmed',
          content: 'Bakery website.',
          to_confirm: ['Goal'],
        },
      ],
    });
    expect(md).toContain('**Bakery Brief**');
    expect(md).toContain('### Project overview — Partly confirmed');
    expect(md).toContain('- Goal');

    const clarification = buildClientClarificationMarkdown(sample, 42, [sample.questions[0].id]);
    expect(clarification).toContain('**Readiness score:** 42/100');
    expect(clarification).toContain(sample.questions[0].text);
  });
});
