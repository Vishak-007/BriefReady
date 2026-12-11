import { DEFAULT_CONTRADICTION_RULES } from './config/contradictions.config.ts';
import { areQuestionsSimilar, splitIntoStatements } from './textUtils.ts';
import type {
  AiContradictionProvider,
  ContradictionFinding,
  ContradictionRule,
  RequirementInput,
} from './types.ts';

interface StatementEntry {
  text: string;
  quote: string | null;
}

function collectStatements(requestText: string, requirements: RequirementInput[]): StatementEntry[] {
  const entries: StatementEntry[] = [];
  const seen = new Set<string>();

  for (const req of requirements) {
    const trimmed = req.text.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({
      text: trimmed,
      quote: req.quote && req.quote.trim() ? req.quote.trim() : trimmed,
    });
  }

  for (const span of splitIntoStatements(requestText)) {
    const key = span.text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({
      text: span.text,
      quote: span.text,
    });
  }

  return entries;
}

function findMatchingStatement(
  statements: StatementEntry[],
  patterns: string[]
): StatementEntry | null {
  for (const entry of statements) {
    for (const pattern of patterns) {
      if (new RegExp(pattern, 'i').test(entry.text)) {
        return entry;
      }
    }
  }
  return null;
}

function isCompatibleReconciliationPresent(
  combinedText: string,
  rule: ContradictionRule
): boolean {
  if (!rule.compatibleIfPatterns || rule.compatibleIfPatterns.length === 0) {
    return false;
  }
  return rule.compatibleIfPatterns.some((pattern) =>
    new RegExp(pattern, 'i').test(combinedText)
  );
}

/**
 * Module 3 — Requirement Consistency & Contradiction Engine.
 * Evaluates extracted requirements and source clauses together (never in isolation)
 * using deterministic rules plus an optional single-batch AI contradiction provider
 * with graceful fallback if the AI provider is unavailable or fails.
 */
export async function detectContradictions(params: {
  requestText: string;
  requirements?: RequirementInput[];
  rules?: ContradictionRule[];
  aiContradictionProvider?: AiContradictionProvider | null;
  timeoutMs?: number;
}): Promise<{
  findings: ContradictionFinding[];
  aiUsed: boolean;
  aiFallbackUsed: boolean;
}> {
  const {
    requestText,
    requirements = [],
    rules = DEFAULT_CONTRADICTION_RULES,
    aiContradictionProvider = null,
    timeoutMs = 8000,
  } = params;

  const statements = collectStatements(requestText, requirements);
  if (statements.length < 2 && requirements.length < 2) {
    // Still check if a single compound sentence contains two conflicting clauses
    const commaClauses = requestText
      .split(/\s*(?:,|but|however|while|and)\s+/i)
      .map((s) => s.trim())
      .filter(Boolean);
    if (commaClauses.length < 2) {
      return { findings: [], aiUsed: false, aiFallbackUsed: false };
    }
    for (const clause of commaClauses) {
      if (!statements.some((s) => s.text.toLowerCase() === clause.toLowerCase())) {
        statements.push({ text: clause, quote: clause });
      }
    }
  }

  // Also include comma/conjunction subclauses when two conflicting ideas share one sentence
  const expandedStatements: StatementEntry[] = [...statements];
  for (const entry of statements) {
    const subclauses = entry.text
      .split(/\s*(?:,|;|\bbut\b|\bhowever\b|\bwhile\b|\byet\b)\s+/i)
      .map((part) => part.trim())
      .filter((part) => part.length >= 6);
    if (subclauses.length > 1) {
      for (const sub of subclauses) {
        if (!expandedStatements.some((s) => s.text.toLowerCase() === sub.toLowerCase())) {
          expandedStatements.push({ text: sub, quote: sub });
        }
      }
    }
  }

  const combinedCorpus = expandedStatements.map((s) => s.text).join('\n');
  const findings: ContradictionFinding[] = [];

  for (const rule of rules) {
    if (isCompatibleReconciliationPresent(combinedCorpus, rule)) {
      continue;
    }

    const matchA = findMatchingStatement(expandedStatements, rule.sideAPatterns);
    if (!matchA) continue;

    // Prefer finding Side B in a distinct statement, or fallback to full expanded statements
    const remainingStatements = expandedStatements.filter(
      (s) => s.text.toLowerCase() !== matchA.text.toLowerCase()
    );
    const matchB =
      findMatchingStatement(remainingStatements, rule.sideBPatterns) ??
      findMatchingStatement(expandedStatements, rule.sideBPatterns);

    if (!matchB) continue;

    findings.push({
      id: `ct_${findings.length + 1}`,
      type: rule.type,
      requirement_a: matchA.text,
      requirement_b: matchB.text,
      source_quote_a: matchA.quote,
      source_quote_b: matchB.quote,
      severity: rule.severity,
      explanation: rule.explanation,
      suggested_question: rule.suggested_question,
      detection_source: 'rule',
    });
  }

  let aiUsed = false;
  let aiFallbackUsed = false;

  if (aiContradictionProvider && expandedStatements.length >= 2) {
    try {
      const requirementLines = expandedStatements.slice(0, 30).map((s) => s.text);
      const aiPromise = aiContradictionProvider({
        requestText,
        requirements: requirementLines,
      });

      const candidates = await Promise.race([
        aiPromise,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('AI contradiction check timed out.')), timeoutMs)
        ),
      ]);

      aiUsed = true;

      if (Array.isArray(candidates)) {
        for (const candidate of candidates.slice(0, 10)) {
          if (
            !candidate ||
            typeof candidate.requirement_a !== 'string' ||
            typeof candidate.requirement_b !== 'string' ||
            typeof candidate.explanation !== 'string' ||
            typeof candidate.suggested_question !== 'string'
          ) {
            continue;
          }

          const duplicate = findings.some((existing) =>
            areQuestionsSimilar(existing.suggested_question, candidate.suggested_question)
          );
          if (duplicate) continue;

          findings.push({
            id: `ct_${findings.length + 1}`,
            type:
              candidate.type === 'direct_contradiction'
                ? 'direct_contradiction'
                : 'potential_conflict',
            requirement_a: candidate.requirement_a.trim(),
            requirement_b: candidate.requirement_b.trim(),
            source_quote_a: candidate.requirement_a.trim(),
            source_quote_b: candidate.requirement_b.trim(),
            severity:
              candidate.severity === 'high' ||
              candidate.severity === 'medium' ||
              candidate.severity === 'low'
                ? candidate.severity
                : 'medium',
            explanation: candidate.explanation.trim(),
            suggested_question: candidate.suggested_question.trim(),
            detection_source: 'ai',
          });
        }
      }
    } catch {
      // Graceful fallback: preserve all deterministic rule-based findings
      aiFallbackUsed = true;
    }
  }

  return { findings, aiUsed, aiFallbackUsed };
}

