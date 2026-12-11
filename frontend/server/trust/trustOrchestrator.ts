import { detectContradictions } from './contradictionEngine.ts';
import { detectMissingRequirements, resolveProjectType } from './missingRequirementEngine.ts';
import { areQuestionsSimilar } from './textUtils.ts';
import type {
  AiContradictionProvider,
  ChecklistItemRule,
  ContradictionRule,
  QuestionInput,
  RequirementInput,
  TrustAnalysisInput,
  TrustAnalysisResult,
  VagueTermRule,
} from './types.ts';
import { detectVagueTerms } from './vagueTermEngine.ts';

export const TRUST_ENGINE_VERSION = '1.0.0';

function normalizeRequirements(
  raw: Array<RequirementInput | string> | undefined
): RequirementInput[] {
  if (!Array.isArray(raw)) return [];
  const normalized: RequirementInput[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const text = item.trim();
      if (text) normalized.push({ text });
    } else if (item && typeof item === 'object' && typeof item.text === 'string') {
      const text = item.text.trim();
      if (text) {
        normalized.push({
          id: item.id,
          category: item.category,
          text,
          label: item.label,
          quote: item.quote ?? null,
          start: item.start ?? null,
          end: item.end ?? null,
        });
      }
    }
  }
  return normalized;
}

function normalizeQuestions(
  raw: Array<QuestionInput | string> | undefined
): QuestionInput[] {
  if (!Array.isArray(raw)) return [];
  const normalized: QuestionInput[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const text = item.trim();
      if (text) normalized.push({ text });
    } else if (item && typeof item === 'object' && typeof item.text === 'string') {
      const text = item.text.trim();
      if (text) {
        normalized.push({
          id: item.id,
          point_id: item.point_id ?? null,
          text,
          priority: item.priority,
          status: item.status,
        });
      }
    }
  }
  return normalized;
}

export interface TrustOrchestratorOptions {
  aiContradictionProvider?: AiContradictionProvider | null;
  vagueTermRules?: VagueTermRule[];
  projectChecklist?: ChecklistItemRule[];
  contradictionRules?: ContradictionRule[];
  aiTimeoutMs?: number;
}

/**
 * Common orchestration service uniting:
 * 1. Vague-Term Detection Engine
 * 2. Missing Requirement & Completeness Engine
 * 3. Requirement Consistency & Contradiction Engine
 *
 * Reuses existing AI analysis outputs (requirements, questions, checklist) without
 * repeating extraction or issuing per-item AI calls.
 */
export async function runTrustAnalysis(
  input: TrustAnalysisInput,
  options: TrustOrchestratorOptions = {}
): Promise<TrustAnalysisResult> {
  const requestText = input.requestText.trim();
  const requirements = normalizeRequirements(input.requirements);
  const existingQuestions = normalizeQuestions(input.questions);

  const { projectType, source: projectTypeSource } = resolveProjectType(
    requestText,
    input.projectType,
    requirements
  );

  // 1. Deterministic Vague-Term Detection
  const vagueTerms = detectVagueTerms(requestText, options.vagueTermRules);

  // Combine AI questions with vague-term questions so Module 2 does not duplicate either
  const allPriorQuestions: QuestionInput[] = [
    ...existingQuestions,
    ...vagueTerms.map((vt) => ({ text: vt.suggested_question })),
  ];

  // 2. Deterministic Missing Requirement & Completeness Check
  const { findings: missingRequirements, dedupedQuestionsCount: missingDeduped } =
    detectMissingRequirements({
      requestText,
      projectType,
      requirements,
      existingQuestions: allPriorQuestions,
      checklist: options.projectChecklist,
    });

  // 3. Consistency & Contradiction Check (rule-based + optional single-batch AI)
  const useAiProvider = Boolean(input.useAiContradictions && options.aiContradictionProvider);
  const { findings: rawContradictions, aiUsed, aiFallbackUsed } = await detectContradictions({
    requestText,
    requirements,
    rules: options.contradictionRules,
    aiContradictionProvider: useAiProvider ? options.aiContradictionProvider : null,
    timeoutMs: options.aiTimeoutMs,
  });

  // Track if contradiction questions overlap with existing AI questions
  let contradictionDeduped = 0;
  const contradictions = rawContradictions.map((finding) => {
    const alreadyAsked = existingQuestions.some((q) =>
      areQuestionsSimilar(q.text, finding.suggested_question)
    );
    if (alreadyAsked) contradictionDeduped += 1;
    return finding;
  });

  const missingOnlyCount = missingRequirements.filter((m) => m.status === 'missing').length;
  const partialCount = missingRequirements.filter((m) => m.status === 'partial').length;
  const directConflictCount = contradictions.filter(
    (c) => c.type === 'direct_contradiction'
  ).length;
  const potentialConflictCount = contradictions.filter(
    (c) => c.type === 'potential_conflict'
  ).length;

  return {
    projectType,
    projectTypeSource,
    vagueTerms,
    missingRequirements,
    contradictions,
    summary: {
      vagueCount: vagueTerms.length,
      missingCount: missingOnlyCount,
      partialCount,
      conflictCount: contradictions.length,
      directConflictCount,
      potentialConflictCount,
    },
    meta: {
      ruleEngineVersion: TRUST_ENGINE_VERSION,
      aiContradictionCheckUsed: aiUsed,
      aiFallbackUsed,
      dedupedQuestionsCount: missingDeduped + contradictionDeduped,
    },
  };
}

