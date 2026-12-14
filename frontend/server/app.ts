import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { createPortalStore, type PortalStore } from './portal/portalStore.ts';
import { createAnalyseRouter, DEFAULT_ANALYSIS_MODELS, locateExactSubstring } from './routes/analyseRoutes.ts';
import { createPortalRouter } from './routes/portalRoutes.ts';
import { createTrustRouter } from './routes/trustRoutes.ts';
import { createGeminiContradictionProvider } from './trust/aiContradictionProvider.ts';
import { TRUST_ENGINE_VERSION, type TrustOrchestratorOptions } from './trust/trustOrchestrator.ts';
import type { AiContradictionProvider } from './trust/types.ts';

export { locateExactSubstring };

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface ApiAppDependencies {
  getAiClient?: () => GoogleGenAI;
  aiContradictionProvider?: AiContradictionProvider | null;
  trustOptions?: TrustOrchestratorOptions;
  analysisTimeoutMs?: number;
  analysisModels?: string[];
  portalStore?: PortalStore;
  portalPersistencePath?: string | null;
}

let cachedAiClient: GoogleGenAI | null = null;

function defaultGetAiClient(): GoogleGenAI {
  if (!cachedAiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY is not configured on the server.');
    }
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiClient;
}

/**
 * Modular Express API composition root wiring Health, Analyse, Trust & Rules,
 * and Developer <-> Client Communication Portal routers.
 */
export function createApiApp(deps: ApiAppDependencies = {}): Express {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    next(err);
  });

  const resolveAiClient = deps.getAiClient ?? defaultGetAiClient;
  const analysisTimeoutMs = deps.analysisTimeoutMs ?? 30000;
  const configuredModel = process.env.GEMINI_MODEL?.trim();
  const analysisModels =
    deps.analysisModels ??
    (configuredModel
      ? [configuredModel, ...DEFAULT_ANALYSIS_MODELS.filter((m) => m !== configuredModel)]
      : DEFAULT_ANALYSIS_MODELS);

  const resolveContradictionProvider = (): AiContradictionProvider | null => {
    if (deps.aiContradictionProvider !== undefined) {
      return deps.aiContradictionProvider;
    }
    if (!process.env.GEMINI_API_KEY) {
      return null;
    }
    return createGeminiContradictionProvider(resolveAiClient);
  };

  const defaultPersistencePath =
    deps.portalPersistencePath !== undefined
      ? deps.portalPersistencePath
      : process.env.NODE_ENV === 'test'
        ? null
        : process.env.VERCEL
          ? path.join('/tmp', 'briefready-portals.json')
          : path.resolve(__dirname, 'data', 'portals.json');

  const portalStore = deps.portalStore ?? createPortalStore(defaultPersistencePath);

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'briefready',
      trustEngineVersion: TRUST_ENGINE_VERSION,
    });
  });

  app.use(
    '/api/analyse',
    createAnalyseRouter({
      resolveAiClient,
      resolveContradictionProvider,
      analysisModels,
      analysisTimeoutMs,
      trustOptions: deps.trustOptions,
    })
  );

  app.use(
    '/api/trust',
    createTrustRouter({
      resolveContradictionProvider,
      trustOptions: deps.trustOptions,
    })
  );

  app.use('/api/portal', createPortalRouter(portalStore));

  return app;
}
