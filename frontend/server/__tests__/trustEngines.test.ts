import { describe, expect, it } from 'vitest';
import { BAKERY_SAMPLE_TEXT, STUDIO_SAMPLE_TEXT, createBakerySampleAnalysis } from '../../src/data/samples.ts';
import { detectContradictions } from '../trust/contradictionEngine.ts';
import { detectMissingRequirements, resolveProjectType } from '../trust/missingRequirementEngine.ts';
import { runTrustAnalysis } from '../trust/trustOrchestrator.ts';
import { detectVagueTerms } from '../trust/vagueTermEngine.ts';
import type { ChecklistItemRule, VagueTermRule } from '../trust/types.ts';

describe('Module 1 — Vague-Term Detection Engine', () => {
  it('detects exact vague terms in realistic client requests with verified source offsets', () => {
    const findings = detectVagueTerms(BAKERY_SAMPLE_TEXT);

    const terms = findings.map((f) => f.term.toLowerCase());
    expect(terms).toContain('modern');
    expect(terms).toContain('quickly');
    expect(terms).toContain('budget is limited');

    for (const finding of findings) {
      expect(BAKERY_SAMPLE_TEXT.slice(finding.start, finding.end)).toBe(finding.source_quote);
      expect(finding.source_quote.toLowerCase()).toContain(finding.term.toLowerCase());
      expect(finding.reason.length).toBeGreaterThan(10);
      expect(finding.suggested_question.endsWith('?')).toBe(true);
      expect(['high', 'medium', 'low']).toContain(finding.severity);
    }
  });

  it('matches case-insensitively and preserves exact original casing in term and quote', () => {
    const request = 'We need a MODERN, User-Friendly portal built QUICKLY on an AFFORDABLE budget.';
    const findings = detectVagueTerms(request);

    const byCategory = new Map(findings.map((f) => [f.term, f]));
    expect(byCategory.has('MODERN')).toBe(true);
    expect(byCategory.has('User-Friendly')).toBe(true);
    expect(byCategory.has('QUICKLY')).toBe(true);
    expect(byCategory.has('AFFORDABLE')).toBe(true);

    for (const finding of findings) {
      expect(request.slice(finding.start, finding.end)).toBe(finding.source_quote);
    }
  });

  it('avoids false positives on non-ambiguous domain phrases and word boundaries', () => {
    const technicalRequest =
      'Build a portal for a fast food chain focused on clean energy audits for licensed professionals. ' +
      'Support modern browsers, Simple Storage Service backups, and scalable capacity for 10,000 concurrent users by 2026-11-15.';

    const findings = detectVagueTerms(technicalRequest);
    expect(findings).toEqual([]);
  });

  it('supports adding custom dictionary rules without modifying engine logic', () => {
    const customRules: VagueTermRule[] = [
      {
        id: 'vt_custom_wow',
        term: 'wow factor',
        phrases: ['wow factor'],
        category: 'design_subjectivity',
        reason: '"Wow factor" does not specify concrete visual or interactive features.',
        suggested_question: 'Which interactive elements or animations would create the impression you want?',
        severity: 'medium',
      },
    ];

    const text = 'Our flagship landing page needs real wow factor for investors.';
    const findings = detectVagueTerms(text, customRules);

    expect(findings).toHaveLength(1);
    expect(findings[0].term).toBe('wow factor');
    expect(text.slice(findings[0].start, findings[0].end)).toBe(findings[0].source_quote);
  });
});

describe('Module 2 — Missing Requirement & Completeness Engine', () => {
  it('identifies missing and partially specified checklist items for website requests', () => {
    const sample = createBakerySampleAnalysis();
    const { projectType } = resolveProjectType(BAKERY_SAMPLE_TEXT);
    expect(projectType).toBe('website');

    const { findings } = detectMissingRequirements({
      requestText: BAKERY_SAMPLE_TEXT,
      projectType,
      requirements: sample.points,
    });

    const byItem = new Map(findings.map((f) => [f.item, f]));
    expect(byItem.get('delivery_deadline')?.status).toBe('partial');
    expect(byItem.get('budget')?.status).toBe('partial');
    expect(byItem.get('hosting_and_deployment')?.status).toBe('missing');
    expect(byItem.get('acceptance_criteria')?.status).toBe('missing');
  });

  it('distinguishes irrelevant checklist items from genuinely missing ones', () => {
    const brochureSiteRequest =
      'We are an architecture firm and need a 5 page company site (Home, About, Projects, Team, Contact page) ' +
      'to generate leads for corporate clients. Target launch is within 6 weeks with a budget of $8,000. ' +
      'We will provide all copy and photos, host on Vercel, and sign off after browser UAT.';

    const { projectType } = resolveProjectType(brochureSiteRequest);
    expect(projectType).toBe('website');

    const { findings } = detectMissingRequirements({
      requestText: brochureSiteRequest,
      projectType,
    });

    const items = findings.map((f) => f.item);
    // Brochure site has no forms/payments/accounts/APIs, so integrations and auth_and_roles are not relevant
    expect(items).not.toContain('integrations');
    expect(items).not.toContain('authentication_and_roles');
    // Budget, deadline, hosting, acceptance criteria, deliverables were specified
    expect(items).not.toContain('budget');
    expect(items).not.toContain('delivery_deadline');
    expect(items).not.toContain('hosting_and_deployment');
    expect(items).not.toContain('acceptance_criteria');
  });

  it('evaluates web_app-specific checklist items when relevant and supports custom checklists', () => {
    const webAppRequest =
      'We need a SaaS inventory dashboard web app with user login and role-based permissions.';
    const { projectType } = resolveProjectType(webAppRequest);
    expect(projectType).toBe('web_app');

    const { findings } = detectMissingRequirements({
      requestText: webAppRequest,
      projectType,
    });

    const authFinding = findings.find((f) => f.item === 'authentication_and_roles');
    expect(authFinding).toBeDefined();
    expect(authFinding?.status).toBe('partial');

    const customChecklist: ChecklistItemRule[] = [
      {
        item: 'accessibility_compliance',
        category: 'Accessibility',
        importance: 'high',
        mandatory: true,
        projectTypes: ['web_app'],
        requirementCategories: ['accessibility'],
        specifiedPatterns: ['\\bwcag\\s+2\\.[012]\\b'],
        partialPatterns: ['\\baccessible\\b'],
        reasonMissing: 'Accessibility compliance level is not stated.',
        reasonPartial: 'Accessibility is mentioned without a WCAG target level.',
        suggested_question: 'Do you require WCAG 2.1 AA compliance?',
      },
    ];

    const customResult = detectMissingRequirements({
      requestText: webAppRequest,
      projectType: 'web_app',
      checklist: customChecklist,
    });
    expect(customResult.findings).toHaveLength(1);
    expect(customResult.findings[0].item).toBe('accessibility_compliance');
    expect(customResult.findings[0].status).toBe('missing');
  });

  it('avoids duplicating clarification questions already generated by AI analysis', () => {
    const sample = createBakerySampleAnalysis();
    const { findings, dedupedQuestionsCount } = detectMissingRequirements({
      requestText: sample.request_text,
      projectType: 'website',
      requirements: sample.points,
      existingQuestions: sample.questions,
    });

    expect(dedupedQuestionsCount).toBeGreaterThan(0);

    // Bakery sample already asks about deadline, budget, hosting, and sign-off
    const deadlineFinding = findings.find((f) => f.item === 'delivery_deadline');
    expect(deadlineFinding).toBeDefined();
    expect(deadlineFinding?.suggested_question).toBeNull();
    expect(deadlineFinding?.already_asked_by_ai).toBe(true);
  });
});

describe('Module 3 — Requirement Consistency & Contradiction Engine', () => {
  it('detects potential conflicts across requirements analyzed together', async () => {
    const request =
      'The warehouse app must work completely offline for field staff. ' +
      'At the same time, stock updates must be real-time updates from other devices.';

    const result = await detectContradictions({ requestText: request });

    expect(result.findings).toHaveLength(1);
    const conflict = result.findings[0];
    expect(conflict.type).toBe('potential_conflict');
    expect(conflict.severity).toBe('medium');
    expect(conflict.requirement_a.toLowerCase()).toContain('offline');
    expect(conflict.requirement_b.toLowerCase()).toContain('real-time');
    expect(conflict.source_quote_a).toBeTruthy();
    expect(conflict.source_quote_b).toBeTruthy();
    expect(conflict.suggested_question.endsWith('?')).toBe(true);
  });

  it('detects direct contradictions such as no authentication vs user accounts', async () => {
    const result = await detectContradictions({
      requestText: 'Visitors use the portal with no login required anywhere.',
      requirements: [
        { text: 'No login required anywhere on the platform' },
        { text: 'Each client gets personalized dashboards and role-based access permissions' },
      ],
    });

    expect(result.findings.some((f) => f.type === 'direct_contradiction')).toBe(true);
  });

  it('does not flag compatible requirements that can reasonably coexist', async () => {
    const compatibleStudio = await detectContradictions({
      requestText: STUDIO_SAMPLE_TEXT,
    });
    expect(compatibleStudio.findings).toEqual([]);

    const compatibleOfflineSync = await detectContradictions({
      requestText:
        'The field app works offline locally and syncs when back online with real-time updates when connected.',
    });
    expect(compatibleOfflineSync.findings).toEqual([]);
  });

  it('falls back gracefully to rule-based findings if the AI contradiction provider fails', async () => {
    const request =
      'The app must work completely offline. Stock updates must provide real-time updates from other devices.';

    const failingProvider = async () => {
      throw new Error('Upstream Gemini 503 Service Unavailable');
    };

    const result = await detectContradictions({
      requestText: request,
      aiContradictionProvider: failingProvider,
    });

    expect(result.aiFallbackUsed).toBe(true);
    expect(result.aiUsed).toBe(false);
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].detection_source).toBe('rule');
  });

  it('combines single-batch AI contradiction detection when provider succeeds', async () => {
    let callCount = 0;
    const mockBatchProvider = async () => {
      callCount += 1;
      return [
        {
          type: 'potential_conflict' as const,
          requirement_a: 'Keep total site page weight under 100KB',
          requirement_b: 'Embed auto-playing 4K background video on every page',
          severity: 'high' as const,
          explanation: 'Auto-playing 4K video far exceeds a 100KB page budget.',
          suggested_question: 'Should we prioritize the 100KB speed budget or replace video with lightweight imagery?',
        },
      ];
    };

    const result = await detectContradictions({
      requestText:
        'Keep total site page weight under 100KB. Embed auto-playing 4K background video on every page.',
      aiContradictionProvider: mockBatchProvider,
    });

    expect(callCount).toBe(1);
    expect(result.aiUsed).toBe(true);
    expect(result.aiFallbackUsed).toBe(false);
    expect(result.findings.some((f) => f.detection_source === 'ai')).toBe(true);
  });
});

describe('Trust Orchestrator Integration', () => {
  it('orchestrates all three modules and summarizes counts cleanly', async () => {
    const sample = createBakerySampleAnalysis();
    const trust = await runTrustAnalysis({
      requestText: sample.request_text,
      requirements: sample.points,
      questions: sample.questions,
      checklist: sample.checklist,
    });

    expect(trust.projectType).toBe('website');
    expect(trust.summary.vagueCount).toBe(trust.vagueTerms.length);
    expect(trust.summary.missingCount + trust.summary.partialCount).toBe(
      trust.missingRequirements.length
    );
    expect(trust.summary.conflictCount).toBe(trust.contradictions.length);
    expect(trust.meta.dedupedQuestionsCount).toBeGreaterThan(0);
  });
});

