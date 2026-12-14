import { Type, type GoogleGenAI } from '@google/genai';
import type { AiContradictionCandidate, AiContradictionProvider } from './types.ts';

const CONTRADICTION_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    contradictions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          type: { type: Type.STRING, enum: ['direct_contradiction', 'potential_conflict'] },
          requirement_a: { type: Type.STRING },
          requirement_b: { type: Type.STRING },
          severity: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
          explanation: { type: Type.STRING },
          suggested_question: { type: Type.STRING },
        },
        required: [
          'type',
          'requirement_a',
          'requirement_b',
          'severity',
          'explanation',
          'suggested_question',
        ],
      },
    },
  },
  required: ['contradictions'],
};

const CONTRADICTION_SYSTEM_INSTRUCTION = `You are a disciplined software scoping analyst reviewing project requirements together.
Detect ONLY genuine direct contradictions or technical incompatibilities between requirements.
Rules:
- Do NOT flag requirements that can reasonably coexist.
- Distinguish "direct_contradiction" from "potential_conflict".
- Never pick one requirement over another; always phrase "suggested_question" neutrally.
- Quote or reference both sides in "requirement_a" and "requirement_b".
- Return an empty array if no conflicts exist.`;

const CONTRADICTION_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash',
  'gemini-3.6-flash',
];

/**
 * Creates a single-batch AI contradiction provider backed by Gemini.
 * Batches all requirements into one call to avoid per-item AI overhead.
 */
export function createGeminiContradictionProvider(
  getClient: () => GoogleGenAI
): AiContradictionProvider {
  return async ({ requestText, requirements }): Promise<AiContradictionCandidate[]> => {
    const ai = getClient();
    const formattedReqs = requirements.map((req, idx) => `${idx + 1}. ${req}`).join('\n');
    let lastError: unknown = null;

    for (const model of CONTRADICTION_MODELS) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: `Original request:\n${requestText}\n\nExtracted statements:\n${formattedReqs}`,
          config: {
            systemInstruction: CONTRADICTION_SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            responseSchema: CONTRADICTION_SCHEMA,
          },
        });

        const text = (response.text ?? '').trim();
        if (!text) return [];
        const parsed = JSON.parse(text) as { contradictions?: AiContradictionCandidate[] };
        return Array.isArray(parsed.contradictions) ? parsed.contradictions : [];
      } catch (error) {
        lastError = error;
      }
    }

    throw lastError ?? new Error('AI contradiction provider unavailable.');
  };
}

