import fs from 'fs';
import os from 'os';
import path from 'path';
import type http from 'http';
import type { AddressInfo } from 'net';
import { afterEach, describe, expect, it } from 'vitest';
import type { GoogleGenAI } from '@google/genai';
import { createApiApp } from '../app.ts';
import { createPortalStore } from '../portal/portalStore.ts';
import { BAKERY_SAMPLE_TEXT, createBakerySampleAnalysis } from '../../src/data/samples.ts';

async function startTestServer(app: ReturnType<typeof createApiApp>) {
  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const address = server.address() as AddressInfo;
  return { server, baseUrl: `http://127.0.0.1:${address.port}` };
}

describe('PortalStore persistence, route validation, and 3-step pipeline fallbacks', () => {
  const servers: http.Server[] = [];
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      const srv = servers.pop();
      if (srv) {
        await new Promise<void>((resolve) => srv.close(() => resolve()));
      }
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('persists portal sessions to disk and isolates mutations via cloning', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'briefready-portal-'));
    tempDirs.push(dir);
    const filePath = path.join(dir, 'nested', 'portals.json');

    const store1 = createPortalStore(filePath);
    const sample = createBakerySampleAnalysis();
    const saved = store1.save({
      id: 'br_disk_1',
      title: sample.title,
      request_text: sample.request_text,
      readiness_score: 42,
      initial_readiness_score: 42,
      points: sample.points,
      questions: sample.questions,
      checklist: sample.checklist,
      messages: [],
      clientRating: null,
      clientConfirmedAt: null,
      createdAt: '2026-12-12T00:00:00Z',
      updatedAt: '2026-12-12T00:00:00Z',
    });

    // Mutating returned clone must not alter stored data
    saved.title = 'Tampered';
    expect(store1.get('br_disk_1')?.title).toBe(sample.title);

    // Reload from disk in a fresh store instance
    const store2 = createPortalStore(filePath);
    expect(store2.list()).toHaveLength(1);
    expect(store2.get('br_disk_1')?.title).toBe(sample.title);
  });

  it('rejects invalid portal ratings, senders, and missing payloads with 400/404', async () => {
    const app = createApiApp({ portalPersistencePath: null });
    const { server, baseUrl } = await startTestServer(app);
    servers.push(server);

    const sample = createBakerySampleAnalysis();
    const createRes = await fetch(`${baseUrl}/api/portal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sample),
    });
    const created = (await createRes.json()) as { id: string };

    const badRating = await fetch(`${baseUrl}/api/portal/${created.id}/client-response`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rating: { score: 9 } }),
    });
    expect(badRating.status).toBe(400);

    const badSender = await fetch(`${baseUrl}/api/portal/${created.id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sender: 'hacker', text: 'hi' }),
    });
    expect(badSender.status).toBe(400);

    const emptyQuestion = await fetch(`${baseUrl}/api/portal/${created.id}/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '   ' }),
    });
    expect(emptyQuestion.status).toBe(400);

    const notFound = await fetch(`${baseUrl}/api/portal/nonexistent_id`);
    expect(notFound.status).toBe(404);
  });

  it('POST /api/analyse uses template fallbacks when Steps 2 & 3 fail and downgrades unquoted Confirmed fields', async () => {
    let callCount = 0;
    const mockAiClient = {
      models: {
        generateContent: async () => {
          callCount += 1;
          if (callCount === 1) {
            return {
              text: JSON.stringify({
                fields: [
                  {
                    field: 'project_type',
                    status: 'Confirmed',
                    value: 'Bakery website',
                    quote: 'non-existent fabricated quote',
                    reason: 'Model hallucinated quote.',
                  },
                  {
                    field: 'pages_features',
                    status: 'Confirmed',
                    value: 'Menu page and contact form',
                    quote: 'menu page and a contact form',
                    reason: 'Explicitly stated.',
                  },
                ],
                vague_terms: [{ term: 'modern', field: 'design', reason: 'Needs references.' }],
                website_checklist: [],
              }),
            };
          }
          throw new Error('Temporary Step 2/3 failure');
        },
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

    // Unquoted Confirmed field must be downgraded to Unclear; pages_features is index 3 in FIELD_SPECS
    const byKey = new Map(body.fields.map((f: { field: string; status: string }) => [f.field, f]));
    expect((byKey.get('project_type') as { status: string }).status).toBe('Unclear');
    expect((byKey.get('pages_features') as { status: string }).status).toBe('Confirmed');
    expect(body.website_checklist).toEqual([]);

    // Deterministic fallbacks still produce valid questions and 6-section brief
    expect(body.questions.length).toBeGreaterThanOrEqual(1);
    expect(body.brief.sections).toHaveLength(6);
  });

  it('POST /api/analyse stops immediately on 401 auth errors without falling back across models', async () => {
    const calledModels: string[] = [];
    const mockAiClient = {
      models: {
        generateContent: async (args: { model: string }) => {
          calledModels.push(args.model);
          const err = new Error('API key not valid') as Error & { status?: number };
          err.status = 401;
          throw err;
        },
      },
    } as unknown as GoogleGenAI;

    const app = createApiApp({
      getAiClient: () => mockAiClient,
      aiContradictionProvider: null,
      analysisModels: ['first-model', 'second-model', 'third-model'],
    });
    const { server, baseUrl } = await startTestServer(app);
    servers.push(server);

    const res = await fetch(`${baseUrl}/api/analyse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requestText: BAKERY_SAMPLE_TEXT }),
    });

    expect(res.status).toBe(500);
    expect(calledModels).toEqual(['first-model']);
  });
});
