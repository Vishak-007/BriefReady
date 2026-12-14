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
  return { server, baseUrl: `http://127.0.0.1:${address.port}` };
}

describe('Three-step AI brief pipeline via POST /api/analyse', () => {
  const servers: http.Server[] = [];

  afterEach(async () => {
    while (servers.length > 0) {
      const srv = servers.pop();
      if (srv) {
        await new Promise<void>((resolve) => srv.close(() => resolve()));
      }
    }
  });

  it('runs analyser, question writer, brief writer, and Trust & Rules together', async () => {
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
                    value: 'Website for bakery in Coimbatore',
                    quote: 'website for my bakery in Coimbatore',
                    reason: 'Client specified a bakery website.',
                  },
                  {
                    field: 'pages_features',
                    status: 'Confirmed',
                    value: 'Menu page and contact form',
                    quote: 'menu page and a contact form',
                    reason: 'Client listed two items.',
                  },
                  {
                    field: 'design',
                    status: 'Unclear',
                    value: 'Modern look',
                    quote: 'modern',
                    reason: 'No style references provided.',
                  },
                  {
                    field: 'deadline',
                    status: 'Unclear',
                    value: 'Quick launch',
                    quote: 'quickly',
                    reason: 'No target date given.',
                  },
                  {
                    field: 'budget',
                    status: 'Unclear',
                    value: 'Limited budget',
                    quote: 'my budget is limited',
                    reason: 'No budget range given.',
                  },
                ],
                vague_terms: [
                  { term: 'modern', field: 'design', reason: 'What style or reference sites?' },
                  { term: 'quickly', field: 'deadline', reason: 'What launch date?' },
                ],
                website_checklist: [
                  { item: 'contact_method', status: 'Covered', quote: 'contact form', reason: 'Contact form requested.' },
                ],
              }),
            };
          }

          if (callCount === 2) {
            return {
              text: JSON.stringify({
                questions: [
                  {
                    id: 'q1',
                    priority: 'critical',
                    question: 'What budget range works best for your bakery website?',
                    options: ['Under ₹20k', '₹20k–50k'],
                    covers: ['budget'],
                    why_it_matters: 'Determines overall scope.',
                  },
                ],
              }),
            };
          }

          return {
            text: JSON.stringify({
              title: 'Coimbatore Bakery Website',
              summary: 'A website for a bakery in Coimbatore with a menu page and contact form.',
              sections: [
                { heading: 'Project overview', status: 'Partly confirmed', content: 'Bakery website in Coimbatore.', to_confirm: ['Goal', 'Audience'] },
                { heading: 'Scope and features', status: 'Partly confirmed', content: 'Menu page and contact form.', to_confirm: ['Number of pages'] },
                { heading: 'Design and content', status: 'To be confirmed', content: 'To be confirmed.', to_confirm: ["Design (client said 'modern')"] },
                { heading: 'Technical setup', status: 'To be confirmed', content: 'To be confirmed.', to_confirm: ['Hosting'] },
                { heading: 'Timeline and budget', status: 'To be confirmed', content: 'To be confirmed.', to_confirm: ['Deadline', 'Budget'] },
                { heading: 'After launch', status: 'To be confirmed', content: 'To be confirmed.', to_confirm: ['Maintenance'] },
              ],
            }),
          };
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

    expect(callCount).toBe(3);
    expect(body.title).toBe('Coimbatore Bakery Website');
    expect(body.brief.sections).toHaveLength(6);
    expect(body.fields).toHaveLength(12);
    expect(body.vague_terms).toHaveLength(2);
    expect(body.website_checklist).toHaveLength(16);
    expect(body.questions[0].options).toEqual(['Under ₹20k', '₹20k–50k']);
    expect(body.questions[0].why_it_matters).toBe('Determines overall scope.');
    expect(body.checklist.length).toBeGreaterThanOrEqual(2);
    expect(body.trust).toBeDefined();
    expect(body.trust.projectType).toBe('website');
  });
});
