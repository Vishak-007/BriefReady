import { Router } from 'express';
import type { GoogleGenAI } from '@google/genai';
import { runTrustAnalysis, type TrustOrchestratorOptions } from '../trust/trustOrchestrator.ts';
import type { AiContradictionProvider } from '../trust/types.ts';
import { formatAiErrorMessage, isPlainObject } from '../utils/validation.ts';
import {
  completeThreeStepAnalysis,
  locateExactSubstring,
  parseStrictJson,
  THREE_STEP_ANALYSIS_SCHEMA,
  THREE_STEP_SYSTEM_INSTRUCTION,
  type RawThreeStepAnalysisResponse,
} from './briefPipeline.ts';

export { locateExactSubstring };

interface RawPoint {
  id?: string;
  category?: string;
  text?: string;
  label?: string;
  quote?: string | null;
}

interface RawQuestion {
  id?: string;
  point_id?: string | null;
  text?: string;
  priority?: string;
}

interface RawChecklistItem {
  id?: string;
  text?: string;
}

interface RawAnalysisResponse {
  title?: string;
  readiness_score?: number;
  points?: RawPoint[];
  questions?: RawQuestion[];
  checklist?: RawChecklistItem[];
}

export const DEFAULT_ANALYSIS_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash',
  'gemini-3.6-flash',
  'gemini-3.8-flash',
  'gemini-3.7-flash',
];

function sanitizeLabel(label: string | undefined): 'confirmed' | 'unclear' | 'missing' {
  if (label === 'confirmed' || label === 'unclear' || label === 'missing') {
    return label;
  }
  return 'unclear';
}

function sanitizePriority(priority: string | undefined): 'high' | 'medium' | 'low' {
  if (priority === 'high' || priority === 'medium' || priority === 'low') {
    return priority;
  }
  return 'medium';
}

async function generateWithFallbackModels(params: {
  ai: GoogleGenAI;
  models: string[];
  contents: string;
  timeoutMs: number;
}): Promise<{ text: string; modelUsed: string }> {
  const { ai, models, contents, timeoutMs } = params;
  let lastError: unknown = null;

  for (const model of models) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const response = await Promise.race([
        ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction: THREE_STEP_SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            responseSchema: THREE_STEP_ANALYSIS_SCHEMA,
          },
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Analysis service timed out on ${model}. Please retry.`)),
            timeoutMs
          );
        }),
      ]);

      const responseText = (response.text ?? '').trim();
      if (!responseText) {
        lastError = new Error('Analysis service returned an empty response. Please retry.');
        continue;
      }

      return { text: responseText, modelUsed: model };
    } catch (error) {
      const status = (error as { status?: number } | null)?.status;
      if (status === 401 || status === 403) {
        throw error;
      }
      lastError = error;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  throw lastError ?? new Error('Could not reach the analysis service. Please try again.');
}

export interface AnalyseRouteDeps {
  resolveAiClient: () => GoogleGenAI;
  resolveContradictionProvider: () => AiContradictionProvider | null;
  analysisModels: string[];
  analysisTimeoutMs: number;
  trustOptions?: TrustOrchestratorOptions;
}

export function createAnalyseRouter(deps: AnalyseRouteDeps): Router {
  const router = Router();

  router.post('/', async (req, res) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }

    const rawText = typeof req.body.requestText === 'string' ? req.body.requestText.trim() : '';
    if (!rawText) {
      res.status(400).json({ error: 'Please paste a client project request before analysing.' });
      return;
    }
    if (rawText.length > 12000) {
      res.status(400).json({ error: 'Client message must be 12,000 characters or fewer.' });
      return;
    }

    const projectType = typeof req.body.projectType === 'string' ? req.body.projectType : undefined;

    try {
      const ai = deps.resolveAiClient();
      const { text: responseText, modelUsed } = await generateWithFallbackModels({
        ai,
        models: deps.analysisModels,
        contents: `Analyse this client project request:\n\n${rawText}`,
        timeoutMs: deps.analysisTimeoutMs,
      });

      const rawParsed = parseStrictJson(responseText);

      if (Array.isArray(rawParsed.fields)) {
        const threeStep = await completeThreeStepAnalysis({
          ai,
          model: modelUsed,
          rawText,
          parsed: rawParsed as RawThreeStepAnalysisResponse,
        });

        const trust = await runTrustAnalysis(
          {
            requestText: rawText,
            projectType,
            requirements: threeStep.points,
            questions: threeStep.questions,
            checklist: threeStep.checklist,
            useAiContradictions: Boolean(req.body.useAiContradictions),
          },
          {
            ...deps.trustOptions,
            aiContradictionProvider: deps.resolveContradictionProvider(),
          }
        );

        res.json({
          ...threeStep,
          trust,
        });
        return;
      }

      const parsed = rawParsed as RawAnalysisResponse;

      const points = (Array.isArray(parsed.points) ? parsed.points : [])
        .slice(0, 40)
        .map((pt, index) => {
          const label = sanitizeLabel(pt.label);
          const span =
            label === 'missing'
              ? { quote: null, start: null, end: null }
              : locateExactSubstring(rawText, pt.quote);

          return {
            id: typeof pt.id === 'string' && pt.id.trim() ? pt.id.trim() : `p${index + 1}`,
            category:
              typeof pt.category === 'string' && pt.category.trim()
                ? pt.category.trim().slice(0, 60)
                : 'General',
            text:
              typeof pt.text === 'string' && pt.text.trim()
                ? pt.text.trim().slice(0, 400)
                : 'Untitled requirement',
            label,
            quote: span.quote,
            start: span.start,
            end: span.end,
          };
        });

      const questions = (Array.isArray(parsed.questions) ? parsed.questions : [])
        .slice(0, 25)
        .map((q, index) => ({
          id: typeof q.id === 'string' && q.id.trim() ? q.id.trim() : `q${index + 1}`,
          point_id: typeof q.point_id === 'string' && q.point_id.trim() ? q.point_id.trim() : null,
          text:
            typeof q.text === 'string' && q.text.trim()
              ? q.text.trim().slice(0, 500)
              : 'Could you clarify this requirement?',
          priority: sanitizePriority(q.priority),
          status: 'pending' as const,
          author: 'ai' as const,
        }));

      const checklist = (Array.isArray(parsed.checklist) ? parsed.checklist : [])
        .slice(0, 40)
        .map((item, index) => ({
          id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `c${index + 1}`,
          text:
            typeof item.text === 'string' && item.text.trim()
              ? item.text.trim().slice(0, 250)
              : 'Confirmed deliverable',
          done: false,
        }));

      const rawScore = Number(parsed.readiness_score);
      const readiness_score = Number.isFinite(rawScore)
        ? Math.max(0, Math.min(100, Math.round(rawScore)))
        : 40;

      const title =
        typeof parsed.title === 'string' && parsed.title.trim()
          ? parsed.title.trim().slice(0, 140)
          : 'Client Project Brief';

      const trust = await runTrustAnalysis(
        {
          requestText: rawText,
          projectType,
          requirements: points,
          questions,
          checklist,
          useAiContradictions: Boolean(req.body.useAiContradictions),
        },
        {
          ...deps.trustOptions,
          aiContradictionProvider: deps.resolveContradictionProvider(),
        }
      );

      res.json({
        title,
        request_text: rawText,
        readiness_score,
        points,
        questions,
        checklist,
        trust,
      });
    } catch (error) {
      console.error('Error analysing brief:', error);
      const { statusCode, message } = formatAiErrorMessage(error);
      res.status(statusCode).json({ error: message });
    }
  });

  return router;
}

