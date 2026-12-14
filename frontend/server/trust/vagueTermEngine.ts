import { DEFAULT_VAGUE_TERM_RULES } from './config/vagueTerms.config.ts';
import { escapeRegExp, extractClauseAroundSpan } from './textUtils.ts';
import type { VagueTermFinding, VagueTermRule } from './types.ts';

interface CandidateHit {
  rule: VagueTermRule;
  matchedTerm: string;
  matchStart: number;
  matchEnd: number;
}

function buildPhraseRegex(phrase: string): RegExp {
  const escaped = escapeRegExp(phrase.trim()).replace(/\s+/g, '\\s+');
  const startsWithWord = /^[a-z0-9]/i.test(phrase.trim());
  const endsWithWord = /[a-z0-9]$/i.test(phrase.trim());
  const prefix = startsWithWord ? '\\b' : '(?:^|\\s|[,;(])';
  const suffix = endsWithWord ? '\\b' : '(?=$|\\s|[.,;:!?)])';
  return new RegExp(`${prefix}(${escaped})${suffix}`, 'gi');
}

function isExcludedByPhraseContext(
  sourceLower: string,
  matchStart: number,
  matchEnd: number,
  rule: VagueTermRule
): boolean {
  if (rule.excludePhrases && rule.excludePhrases.length > 0) {
    const windowStart = Math.max(0, matchStart - 32);
    const windowEnd = Math.min(sourceLower.length, matchEnd + 32);
    const localWindow = sourceLower.slice(windowStart, windowEnd);

    for (const excluded of rule.excludePhrases) {
      const excludedLower = excluded.toLowerCase();
      let idx = localWindow.indexOf(excludedLower);
      while (idx !== -1) {
        const absStart = windowStart + idx;
        const absEnd = absStart + excludedLower.length;
        // Overlap check ensures the match actually sits inside the excluded phrase
        if (matchStart >= absStart && matchEnd <= absEnd) {
          return true;
        }
        idx = localWindow.indexOf(excludedLower, idx + 1);
      }
    }
  }

  if (rule.suppressIfContextHas && rule.suppressIfContextHas.length > 0) {
    const windowStart = Math.max(0, matchStart - 75);
    const windowEnd = Math.min(sourceLower.length, matchEnd + 75);
    const contextSlice = sourceLower.slice(windowStart, windowEnd);
    if (rule.suppressIfContextHas.some((token) => contextSlice.includes(token.toLowerCase()))) {
      return true;
    }
  }

  return false;
}

/**
 * Module 1 — Vague-Term Detection Engine.
 * Detects subjective, ambiguous, or non-measurable phrases using a configurable
 * rule dictionary with word boundaries, case-insensitive matching, false-positive
 * context filtering, and exact character offsets.
 */
export function detectVagueTerms(
  requestText: string,
  rules: VagueTermRule[] = DEFAULT_VAGUE_TERM_RULES
): VagueTermFinding[] {
  if (!requestText || !requestText.trim()) {
    return [];
  }

  const sourceLower = requestText.toLowerCase();
  const candidates: CandidateHit[] = [];

  for (const rule of rules) {
    // Longer phrases first so e.g. "limited budget" takes precedence over shorter hits
    const sortedPhrases = [...rule.phrases].sort((a, b) => b.length - a.length);

    for (const phrase of sortedPhrases) {
      if (!phrase.trim()) continue;
      const regex = buildPhraseRegex(phrase);
      let match: RegExpExecArray | null;

      while ((match = regex.exec(requestText)) !== null) {
        const captured = match[1] ?? match[0];
        const offsetInMatch = match[0].indexOf(captured);
        const matchStart = match.index + Math.max(0, offsetInMatch);
        const matchEnd = matchStart + captured.length;

        if (isExcludedByPhraseContext(sourceLower, matchStart, matchEnd, rule)) {
          continue;
        }

        candidates.push({
          rule,
          matchedTerm: requestText.slice(matchStart, matchEnd),
          matchStart,
          matchEnd,
        });
      }
    }
  }

  // Sort by earliest position, then longest match first so overlapping spans resolve cleanly
  candidates.sort(
    (a, b) =>
      a.matchStart - b.matchStart ||
      (b.matchEnd - b.matchStart) - (a.matchEnd - a.matchStart)
  );

  const accepted: CandidateHit[] = [];
  for (const hit of candidates) {
    const overlapsAccepted = accepted.some(
      (prev) => hit.matchStart < prev.matchEnd && hit.matchEnd > prev.matchStart
    );
    if (!overlapsAccepted) {
      accepted.push(hit);
    }
  }

  const seenRuleIds = new Set<string>();
  const findings: VagueTermFinding[] = [];

  for (const hit of accepted) {
    // Keep one crisp finding per rule per request unless needed; avoids noisy repetition
    if (seenRuleIds.has(hit.rule.id)) {
      continue;
    }
    seenRuleIds.add(hit.rule.id);

    const clause = extractClauseAroundSpan(requestText, hit.matchStart, hit.matchEnd);
    findings.push({
      id: `vt_${findings.length + 1}`,
      term: hit.matchedTerm,
      category: hit.rule.category,
      source_quote: clause.text,
      start: clause.start,
      end: clause.end,
      reason: hit.rule.reason,
      suggested_question: hit.rule.suggested_question,
      severity: hit.rule.severity,
    });
  }

  return findings;
}

