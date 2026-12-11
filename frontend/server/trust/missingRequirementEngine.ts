import {
  DEFAULT_PROJECT_CHECKLIST,
  WEB_APP_TYPE_SIGNALS,
  WEBSITE_TYPE_SIGNALS,
} from './config/projectChecklists.config.ts';
import { areQuestionsSimilar } from './textUtils.ts';
import type {
  ChecklistItemRule,
  MissingRequirementFinding,
  ProjectType,
  QuestionInput,
  RequirementInput,
} from './types.ts';

function normalizeProjectTypeAlias(raw: string): ProjectType | null {
  const cleaned = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (cleaned === 'website' || cleaned === 'site' || cleaned === 'marketing_site') {
    return 'website';
  }
  if (
    cleaned === 'web_app' ||
    cleaned === 'webapp' ||
    cleaned === 'web_application' ||
    cleaned === 'application' ||
    cleaned === 'saas'
  ) {
    return 'web_app';
  }
  return null;
}

function countPatternMatches(text: string, patterns: string[]): number {
  let count = 0;
  for (const pattern of patterns) {
    if (new RegExp(pattern, 'i').test(text)) {
      count += 1;
    }
  }
  return count;
}

function findMatchingSignals(text: string, patterns: string[]): string[] {
  const matches: string[] = [];
  for (const pattern of patterns) {
    const found = text.match(new RegExp(pattern, 'i'));
    if (found?.[0]) {
      matches.push(found[0].trim());
    }
  }
  return matches;
}

/**
 * Resolves explicit project type or infers between `website` and `web_app` from the request.
 */
export function resolveProjectType(
  requestText: string,
  explicitProjectType?: string,
  requirements: RequirementInput[] = []
): { projectType: ProjectType; source: 'explicit' | 'inferred' } {
  if (explicitProjectType && explicitProjectType.trim() && explicitProjectType.trim().toLowerCase() !== 'auto') {
    const normalized = normalizeProjectTypeAlias(explicitProjectType);
    if (normalized) {
      return { projectType: normalized, source: 'explicit' };
    }
  }

  const combinedText = [requestText, ...requirements.map((r) => r.text)].join('\n');
  const webAppScore = countPatternMatches(combinedText, WEB_APP_TYPE_SIGNALS);
  const websiteScore = countPatternMatches(combinedText, WEBSITE_TYPE_SIGNALS);

  if (webAppScore >= 2 && webAppScore > websiteScore) {
    return { projectType: 'web_app', source: 'inferred' };
  }

  if (webAppScore >= 1 && websiteScore === 0) {
    return { projectType: 'web_app', source: 'inferred' };
  }

  return { projectType: 'website', source: 'inferred' };
}

function isRuleRelevant(
  rule: ChecklistItemRule,
  projectType: ProjectType,
  combinedText: string,
  requirements: RequirementInput[]
): boolean {
  if (!rule.projectTypes.includes(projectType)) {
    return false;
  }

  const isConditionalForType =
    !rule.mandatory &&
    (!rule.conditionalForProjectTypes || rule.conditionalForProjectTypes.includes(projectType));

  if (!isConditionalForType || !rule.relevanceSignals || rule.relevanceSignals.length === 0) {
    return true;
  }

  const hasTextSignal = countPatternMatches(combinedText, rule.relevanceSignals) > 0;
  const hasCategoryMatch = requirements.some((req) => {
    const cat = (req.category ?? '').toLowerCase();
    return rule.requirementCategories.some((rc) => cat.includes(rc));
  });

  return hasTextSignal || hasCategoryMatch;
}

function evaluateChecklistRule(
  rule: ChecklistItemRule,
  requestText: string,
  requirements: RequirementInput[]
): { status: 'specified' | 'partial' | 'missing'; matchedSignals: string[] } {
  const confirmedReqTexts = requirements
    .filter((r) => !r.label || r.label === 'confirmed')
    .map((r) => r.text);
  const unclearReqTexts = requirements
    .filter((r) => r.label === 'unclear')
    .map((r) => r.text);

  const corpusForSpecified = [requestText, ...confirmedReqTexts].join('\n');
  const corpusForPartial = [requestText, ...confirmedReqTexts, ...unclearReqTexts].join('\n');

  const specifiedHits = findMatchingSignals(corpusForSpecified, rule.specifiedPatterns);
  if (specifiedHits.length > 0) {
    return { status: 'specified', matchedSignals: specifiedHits };
  }

  // Check if an already-confirmed requirement explicitly belongs to this rule's category
  const confirmedByCategory = requirements.filter((req) => {
    if (req.label !== 'confirmed') return false;
    const cat = (req.category ?? '').toLowerCase();
    return rule.requirementCategories.some((rc) => cat.includes(rc));
  });

  if (confirmedByCategory.length > 0) {
    // A confirmed requirement exists in this category; check if it's only partial (e.g. single page named)
    const partialHits = findMatchingSignals(corpusForPartial, rule.partialPatterns);
    if (rule.item === 'pages_and_features' && confirmedByCategory.length < 3) {
      return {
        status: 'partial',
        matchedSignals: confirmedByCategory.map((r) => r.text),
      };
    }
    if (partialHits.length === 0) {
      return {
        status: 'specified',
        matchedSignals: confirmedByCategory.map((r) => r.text),
      };
    }
  }

  const partialHits = findMatchingSignals(corpusForPartial, rule.partialPatterns);
  if (partialHits.length > 0) {
    return { status: 'partial', matchedSignals: partialHits };
  }

  const unclearByCategory = requirements.filter((req) => {
    if (req.label !== 'unclear') return false;
    const cat = (req.category ?? '').toLowerCase();
    return rule.requirementCategories.some((rc) => cat.includes(rc));
  });
  if (unclearByCategory.length > 0) {
    return {
      status: 'partial',
      matchedSignals: unclearByCategory.map((r) => r.text),
    };
  }

  return { status: 'missing', matchedSignals: [] };
}

/**
 * Module 2 — Missing Requirement & Completeness Engine.
 * Evaluates the original request and extracted requirements against configurable
 * project-type checklists, distinguishes irrelevant items from genuinely missing ones,
 * and avoids duplicating clarification questions already generated by AI analysis.
 */
export function detectMissingRequirements(params: {
  requestText: string;
  projectType: ProjectType;
  requirements?: RequirementInput[];
  existingQuestions?: QuestionInput[];
  checklist?: ChecklistItemRule[];
}): { findings: MissingRequirementFinding[]; dedupedQuestionsCount: number } {
  const {
    requestText,
    projectType,
    requirements = [],
    existingQuestions = [],
    checklist = DEFAULT_PROJECT_CHECKLIST,
  } = params;

  const combinedText = [requestText, ...requirements.map((r) => r.text)].join('\n');
  const findings: MissingRequirementFinding[] = [];
  let dedupedQuestionsCount = 0;

  for (const rule of checklist) {
    if (!isRuleRelevant(rule, projectType, combinedText, requirements)) {
      continue;
    }

    const evaluation = evaluateChecklistRule(rule, requestText, requirements);
    if (evaluation.status === 'specified') {
      continue;
    }

    const duplicateExists = existingQuestions.some((q) =>
      areQuestionsSimilar(q.text, rule.suggested_question)
    );
    if (duplicateExists) {
      dedupedQuestionsCount += 1;
    }

    findings.push({
      id: `mr_${findings.length + 1}`,
      item: rule.item,
      category: rule.category,
      status: evaluation.status,
      importance: rule.importance,
      reason: evaluation.status === 'partial' ? rule.reasonPartial : rule.reasonMissing,
      suggested_question: duplicateExists ? null : rule.suggested_question,
      ...(duplicateExists ? { already_asked_by_ai: true } : {}),
      ...(evaluation.matchedSignals.length > 0 ? { matched_signals: evaluation.matchedSignals } : {}),
    });
  }

  return { findings, dedupedQuestionsCount };
}

