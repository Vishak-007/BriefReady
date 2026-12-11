import type http from 'http';
import type { AddressInfo } from 'net';
import { afterEach, describe, expect, it } from 'vitest';
import { createBakerySampleAnalysis } from '../../src/data/samples.ts';
import { createApiApp } from '../app.ts';

async function startTestServer(app: ReturnType<typeof createApiApp>) {
  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const address = server.address() as AddressInfo;
  return { server, baseUrl: `http://127.0.0.1:${address.port}` };
}

describe('Developer <-> Client Portal API', () => {
  const servers: http.Server[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      const srv = servers.pop();
      if (srv) {
        await new Promise<void>((resolve) => srv.close(() => resolve()));
      }
    }
  });

  it('supports publishing a portal, posting developer doubts, two-way messages, client ratings & confirmations', async () => {
    const app = createApiApp({ portalPersistencePath: null });
    const { server, baseUrl } = await startTestServer(app);
    servers.push(server);

    const sample = createBakerySampleAnalysis();

    // 1. Developer publishes portal session
    const createRes = await fetch(`${baseUrl}/api/portal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(sample),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as Record<string, any>;
    expect(created.id).toBeTruthy();

    // 2. Developer posts a custom clarification question
    const postQRes = await fetch(`${baseUrl}/api/portal/${created.id}/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'Do you want online ordering or only a static menu?',
        priority: 'high',
        point_id: 'p2',
        senderName: 'Dev Lead',
      }),
    });
    expect(postQRes.status).toBe(201);
    const postQData = (await postQRes.json()) as Record<string, any>;
    expect(postQData.question.author).toBe('developer');
    expect(postQData.session.messages).toHaveLength(1);

    // 3. Client submits answers, confirms deliverables & unclear point, rates 5/5, confirms brief
    const clientRes = await fetch(`${baseUrl}/api/portal/${created.id}/client-response`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientName: 'Ananya (Bakery Owner)',
        answers: [
          {
            questionId: postQData.question.id,
            answer: 'Static menu first, plus a WhatsApp inquiry button.',
          },
        ],
        confirmedDeliverableIds: ['c1', 'c2'],
        confirmedPointIds: ['p4'],
        rating: {
          score: 5,
          feedback: 'Captures all our requirements clearly.',
        },
        confirmBrief: true,
      }),
    });
    expect(clientRes.status).toBe(200);
    const clientData = (await clientRes.json()) as Record<string, any>;
    expect(clientData.session.clientRating.score).toBe(5);
    expect(clientData.session.clientConfirmedAt).toBeTruthy();
    expect(
      clientData.session.questions.find((q: any) => q.id === postQData.question.id).status
    ).toBe('answered');
    expect(clientData.session.points.find((p: any) => p.id === 'p4').label).toBe('confirmed');
    expect(clientData.session.checklist.find((c: any) => c.id === 'c1').clientConfirmed).toBe(true);

    // 4. Developer sends follow-up message and re-syncs portal without losing client rating/answers
    const msgRes = await fetch(`${baseUrl}/api/portal/${created.id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: 'developer',
        senderName: 'Dev Lead',
        text: 'Got it, updating scope now!',
      }),
    });
    expect(msgRes.status).toBe(201);

    const syncRes = await fetch(`${baseUrl}/api/portal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...clientData.session,
        portalId: created.id,
        title: 'Updated Bakery Scope',
      }),
    });
    expect(syncRes.status).toBe(200);
    const synced = (await syncRes.json()) as Record<string, any>;
    expect(synced.title).toBe('Updated Bakery Scope');
    expect(synced.clientRating.score).toBe(5);
    expect(synced.messages.length).toBeGreaterThanOrEqual(3);
  });

  it('rejects invalid portal requests and missing portal IDs cleanly', async () => {
    const app = createApiApp({ portalPersistencePath: null });
    const { server, baseUrl } = await startTestServer(app);
    servers.push(server);

    const missingRes = await fetch(`${baseUrl}/api/portal/nonexistent_id`);
    expect(missingRes.status).toBe(404);

    const badCreate = await fetch(`${baseUrl}/api/portal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Missing request_text' }),
    });
    expect(badCreate.status).toBe(400);

    const sample = createBakerySampleAnalysis();
    const created = (await (
      await fetch(`${baseUrl}/api/portal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sample),
      })
    ).json()) as Record<string, any>;

    const badRating = await fetch(`${baseUrl}/api/portal/${created.id}/client-response`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rating: { score: 9 } }),
    });
    expect(badRating.status).toBe(400);
  });
});

