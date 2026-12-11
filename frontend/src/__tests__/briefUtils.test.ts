import { describe, expect, it } from 'vitest';
import { createBakerySampleAnalysis } from '../data/samples';
import {
  buildSourceHighlightSegments,
  computeReadinessScore,
  formatFullBriefText,
  getVerifiedQuote,
} from '../utils/briefUtils';

describe('BriefReady core utilities', () => {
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
});
