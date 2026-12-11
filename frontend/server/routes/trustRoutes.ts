import { Router } from 'express';
import { runTrustAnalysis, type TrustOrchestratorOptions } from '../trust/trustOrchestrator.ts';
import type {
  AiContradictionProvider,
  DeliverableInput,
  QuestionInput,
  RequirementInput,
} from '../trust/types.ts';
import {
  isPlainObject,
  VALID_PROJECT_TYPE_INPUTS,
  validateTextItemArray,
} from '../utils/validation.ts';

export interface TrustRouteDeps {
  resolveContradictionProvider: () => AiContradictionProvider | null;
  trustOptions?: TrustOrchestratorOptions;
}

export function createTrustRouter(deps: TrustRouteDeps): Router {
  const router = Router();

  router.post('/analyze', async (req, res) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }

    if (typeof req.body.requestText !== 'string') {
      res.status(400).json({ error: '"requestText" must be a non-empty string.' });
      return;
    }

    const rawText = req.body.requestText.trim();
    if (!rawText) {
      res.status(400).json({ error: 'Please provide a non-empty "requestText" to analyse.' });
      return;
    }
    if (rawText.length > 12000) {
      res.status(400).json({ error: 'Client message must be 12,000 characters or fewer.' });
      return;
    }

    let projectType: string | undefined;
    if (req.body.projectType !== undefined) {
      if (typeof req.body.projectType !== 'string' || !req.body.projectType.trim()) {
        res.status(400).json({ error: '"projectType" must be a non-empty string when provided.' });
        return;
      }
      const normalizedKey = req.body.projectType.trim().toLowerCase().replace(/[\s-]+/g, '_');
      if (!VALID_PROJECT_TYPE_INPUTS.has(normalizedKey)) {
        res.status(400).json({
          error: 'Unsupported "projectType". Expected "website", "web_app", or "auto".',
        });
        return;
      }
      projectType = req.body.projectType;
    }

    const rawRequirements = req.body.requirements ?? req.body.points;
    const reqCheck = validateTextItemArray(rawRequirements, 'requirements');
    if (!reqCheck.valid) {
      res.status(400).json({ error: reqCheck.error });
      return;
    }

    const qCheck = validateTextItemArray(req.body.questions, 'questions');
    if (!qCheck.valid) {
      res.status(400).json({ error: qCheck.error });
      return;
    }

    const chkCheck = validateTextItemArray(req.body.checklist, 'checklist');
    if (!chkCheck.valid) {
      res.status(400).json({ error: chkCheck.error });
      return;
    }

    try {
      const result = await runTrustAnalysis(
        {
          requestText: rawText,
          projectType,
          requirements: reqCheck.items as Array<RequirementInput | string>,
          questions: qCheck.items as Array<QuestionInput | string>,
          checklist: chkCheck.items as Array<DeliverableInput | string>,
          useAiContradictions: Boolean(req.body.useAiContradictions),
        },
        {
          ...deps.trustOptions,
          aiContradictionProvider: deps.resolveContradictionProvider(),
        }
      );

      res.json(result);
    } catch (error) {
      console.error('Error running Trust & Rules analysis:', error);
      res.status(500).json({ error: 'Trust analysis failed unexpectedly. Please try again.' });
    }
  });

  return router;
}

