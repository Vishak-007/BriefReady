import type { AddressInfo } from 'net';
import type http from 'http';
import { afterEach, describe, expect, it } from 'vitest';
import type { GoogleGenAI } from '@google/genai';
import { createApiApp } from '../app.ts';
import { BAKERY_SAMPLE_TEXT } from '../../src/data/samples.ts';

async function startTestServer(app: ReturnType<typeof createApiApp>) {
  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return { server, baseUrl };
}

describe('Trust & Rules API integration', () => {
  const servers: http.Server[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      const srv = servers.pop();
      if (srv) {
        await new Promise<void>((resolve) => srv.close(() => resolve()));
      }
    }
  });

  it('POST /api/trust/analyze returns structured vagueTerms, missingRequirements, contradictions, and summary', async () => {
    const app = createApiApp();
    const { server, baseUrl } = await startTestServer(app);
    servers.push(server);

    const res = await fetch(`${baseUrl}/api/trust/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestText:
          'We need a modern inventory web app quickly on a limited budget. ' +
          'The app must work completely offline, and stock updates must provide real-time updates from other devices.',
        projectType: 'web_app',
        requirements: [
          { category: 'Feature', text: 'Completely offline mode', label: 'confirmed' },
          { category: 'Feature', text: 'Real-time updates from other devices', label: 'confirmed' },
        ],
      }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, any>;

    expect(body.projectType).toBe('web_app');
    expect(body.projectTypeSource).toBe('explicit');
    expect(Array.isArray(body.vagueTerms)).toBe(true);
    expect(Array.isArray(body.missingRequirements)).toBe(true);
    expect(Array.isArray(body.contradictions)).toBe(true);

    expect(body.summary.vagueCount).toBe(body.vagueTerms.length);
    expect(body.summary.vagueCount).toBeGreaterThanOrEqual(3);
    expect(body.summary.conflictCount).toBeGreaterThanOrEqual(1);
    expect(body.contradictions[0].type).toBe('potential_conflict');
  });

  it('rejects empty, oversized, and malformed requests with 400 status', async () => {
    const app = createApiApp();
    const { server, baseUrl } = await startTestServer(app);
    servers.push(server);

    const emptyRes = await fetch(`${baseUrl}/api/trust/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestText: '   ' }),
    });
    expect(emptyRes.status).toBe(400);

    const badJsonRes = await fetch(`${baseUrl}/api/trust/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"requestText":',
    });
    expect(badJsonRes.status).toBe(400);

    const badTypeRes = await fetch(`${baseUrl}/api/trust/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestText: 'Valid request', projectType: 'blockchain_toaster' }),
    });
    expect(badTypeRes.status).toBe(400);

    const badReqsRes = await fetch(`${baseUrl}/api/trust/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestText: 'Valid request', requirements: 'not-an-array' }),
    });
    expect(badReqsRes.status).toBe(400);

    const oversizedRes = await fetch(`${baseUrl}/api/trust/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestText: 'a'.repeat(12001) }),
    });
    expect(oversizedRes.status).toBe(400);
  });

  it('POST /api/trust/analyze falls back cleanly when useAiContradictions fails', async () => {
    const app = createApiApp({
      aiContradictionProvider: async () => {
        throw new Error('Gemini provider error');
      },
    });
    const { server, baseUrl } = await startTestServer(app);
    servers.push(server);

    const res = await fetch(`${baseUrl}/api/trust/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestText:
          'Application must work completely offline while stock updates must provide real-time updates from other devices.',
        useAiContradictions: true,
      }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, any>;
    expect(body.meta.aiFallbackUsed).toBe(true);
    expect(body.summary.conflictCount).toBe(1);
  });

  it('POST /api/analyse preserves existing schema and enriches response with Trust & Rules output', async () => {
    const mockAiClient = {
      models: {
        generateContent: async () => ({
          text: JSON.stringify({
            title: 'Coimbatore Bakery Website',
            readiness_score: 42,
            points: [
              {
                id: 'p1',
                category: 'Project Type',
                text: 'Website for a bakery in Coimbatore',
                label: 'confirmed',
                quote: 'website for my bakery in Coimbatore',
              },
              {
                id: 'p2',
                category: 'Timeline',
                text: 'Requested quickly without target date',
                label: 'unclear',
                quote: 'quickly',
              },
            ],
            questions: [
              {
                id: 'q1',
                point_id: 'p2',
                text: 'What is your target launch date or deadline for the website?',
                priority: 'high',
              },
            ],
            checklist: [{ id: 'c1', text: 'Bakery website setup' }],
          }),
        }),
      },
    } as unknown as GoogleGenAI;

    const app = createApiApp({
      getAiClient: () => mockAiClient,
      aiContradictionProvider: null,
    });
    const { server, baseUrl } = await startTestServer(app);
    servers.push(server);

    const res = await fetch(`${baseUrl}/api/analyse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestText: BAKERY_SAMPLE_TEXT }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, any>;

    // Existing schema fields preserved verbatim for frontend compatibility
    expect(body.title).toBe('Coimbatore Bakery Website');
    expect(body.request_text).toBe(BAKERY_SAMPLE_TEXT);
    expect(body.readiness_score).toBe(42);
    expect(body.points).toHaveLength(2);
    expect(body.points[0].start).toBe(BAKERY_SAMPLE_TEXT.indexOf('website for my bakery in Coimbatore'));
    expect(body.questions[0].status).toBe('pending');
    expect(body.checklist[0].done).toBe(false);

    // Integrated Trust & Rules enrichment attached cleanly
    expect(body.trust).toBeDefined();
    expect(body.trust.projectType).toBe('website');
    expect(body.trust.summary.vagueCount).toBeGreaterThanOrEqual(3);
    expect(body.trust.meta.dedupedQuestionsCount).toBeGreaterThanOrEqual(1);
  });

  it('POST /api/analyse automatically falls back to next model when primary Gemini model returns 503', async () => {
    const calledModels: string[] = [];
    const mockAiClient = {
      models: {
        generateContent: async (args: { model: string }) => {
          calledModels.push(args.model);
          if (args.model === 'primary-overloaded-model') {
            throw new Error(
              JSON.stringify({
                error: {
                  code: 503,
                  message: 'This model is currently experiencing high demand.',
                  status: 'UNAVAILABLE',
                },
              })
            );
          }
          return {
            text: JSON.stringify({
              title: 'Fallback Brief',
              readiness_score: 50,
              points: [
                {
                  id: 'p1',
                  category: 'Project Type',
                  text: 'Bakery website',
                  label: 'confirmed',
                  quote: 'website for my bakery',
                },
              ],
              questions: [],
              checklist: [{ id: 'c1', text: 'Bakery website' }],
            }),
          };
        },
      },
    } as unknown as GoogleGenAI;

    const app = createApiApp({
      getAiClient: () => mockAiClient,
      aiContradictionProvider: null,
      analysisModels: ['primary-overloaded-model', 'healthy-fallback-model'],
    });
    const { server, baseUrl } = await startTestServer(app);
    servers.push(server);

    const res = await fetch(`${baseUrl}/api/analyse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestText: BAKERY_SAMPLE_TEXT }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, any>;
    expect(calledModels).toEqual(['primary-overloaded-model', 'healthy-fallback-model']);
    expect(body.title).toBe('Fallback Brief');
  });
});

