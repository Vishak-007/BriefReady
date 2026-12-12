// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createBakerySampleAnalysis } from '../data/samples';
import { clearLocalDraft, loadLocalDraft } from '../hooks/useBriefDraft';
import { analyseClientRequest, runTrustRulesAnalysis } from '../services/analyseApi';
import {
  fetchPortalSession,
  postDeveloperQuestion,
  postPortalMessage,
  submitClientPortalResponse,
  syncPortalSession,
} from '../services/portalApi';

const mockPdfSave = vi.fn();
const mockAutoTable = vi.fn();

vi.mock('jspdf', () => ({
  jsPDF: class MockJsPdf {
    internal = { pageSize: { getWidth: () => 595, getHeight: () => 842 } };
    lastAutoTable = { finalY: 220 };
    setFillColor = vi.fn();
    rect = vi.fn();
    setDrawColor = vi.fn();
    setLineWidth = vi.fn();
    line = vi.fn();
    setFont = vi.fn();
    setFontSize = vi.fn();
    setTextColor = vi.fn();
    splitTextToSize = (t: string) => [t];
    text = vi.fn();
    roundedRect = vi.fn();
    addPage = vi.fn();
    getNumberOfPages = () => 1;
    setPage = vi.fn();
    save = mockPdfSave;
  },
}));

vi.mock('jspdf-autotable', () => ({
  default: (...args: unknown[]) => mockAutoTable(...args),
}));

import { generateRequirementsPdf } from '../services/pdfExport';

describe('Client API services, PDF export, and local draft storage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
  });

  it('analyseClientRequest and runTrustRulesAnalysis handle success and error responses', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        title: 'Bakery Site',
        request_text: 'Need a website',
        readiness_score: 55,
        points: [],
        questions: [],
        checklist: [],
        vague_terms: [],
        website_checklist: [],
        brief: {
          title: 'Bakery Site',
          summary: 'Summary',
          sections: [
            { heading: 'Project overview', status: 'Confirmed', content: 'Site', to_confirm: [] },
          ],
        },
      }),
    });

    const result = await analyseClientRequest('Need a website');
    expect(result.title).toBe('Bakery Site');
    expect(result.initial_readiness_score).toBe(55);
    expect(result.brief?.sections).toHaveLength(1);

    fetchMock.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ error: 'Gemini quota exceeded' }),
    });
    await expect(analyseClientRequest('Need a website')).rejects.toThrow('Gemini quota exceeded');

    fetchMock.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ error: 'Trust endpoint error' }),
    });
    await expect(runTrustRulesAnalysis(result)).rejects.toThrow('Trust endpoint error');

    vi.unstubAllGlobals();
  });

  it('portalApi wraps sync, fetch, questions, messages, and client responses cleanly', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const sample = createBakerySampleAnalysis();

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ id: 'br_1', title: sample.title }),
    });
    const synced = await syncPortalSession(sample, 42);
    expect(synced.id).toBe('br_1');

    fetchMock.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ error: 'Client portal session not found.' }),
    });
    await expect(fetchPortalSession('missing')).rejects.toThrow('Client portal session not found.');

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ question: { id: 'q_dev' }, session: { id: 'br_1' } }),
    });
    const qRes = await postDeveloperQuestion('br_1', { text: 'Need CMS?' });
    expect(qRes.question.id).toBe('q_dev');

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ message: { id: 'm1' }, session: { id: 'br_1' } }),
    });
    const mRes = await postPortalMessage('br_1', { sender: 'developer', text: 'Hello' });
    expect(mRes.message.id).toBe('m1');

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ session: { id: 'br_1', clientConfirmedAt: 'now' } }),
    });
    const cRes = await submitClientPortalResponse('br_1', { confirmBrief: true });
    expect(cRes.session.clientConfirmedAt).toBe('now');

    vi.unstubAllGlobals();
  });

  it('generateRequirementsPdf builds tables and saves a PDF file without errors', () => {
    const sample = createBakerySampleAnalysis();
    generateRequirementsPdf(sample, 100);
    expect(mockAutoTable).toHaveBeenCalled();
    expect(mockPdfSave).toHaveBeenCalledWith(expect.stringMatching(/\.pdf$/i));
  });

  it('loadLocalDraft handles empty, valid, and corrupt localStorage safely', () => {
    expect(loadLocalDraft()).toEqual({ requestText: '', analysis: null, hasEdits: false });

    window.localStorage.setItem('briefready_draft_v1', '{invalid json');
    expect(loadLocalDraft()).toEqual({ requestText: '', analysis: null, hasEdits: false });

    const sample = createBakerySampleAnalysis();
    window.localStorage.setItem(
      'briefready_draft_v1',
      JSON.stringify({ requestText: 'Hello', analysis: sample, hasEdits: true })
    );
    expect(loadLocalDraft().requestText).toBe('Hello');
    expect(loadLocalDraft().hasEdits).toBe(true);

    clearLocalDraft();
    expect(loadLocalDraft()).toEqual({ requestText: '', analysis: null, hasEdits: false });
  });
});
