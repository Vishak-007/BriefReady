import type { BriefAnalysis, TrustAnalysisResult } from '../types/brief';

interface AnalyseServerResponse {
  title: string;
  request_text: string;
  readiness_score: number;
  points: BriefAnalysis['points'];
  questions: BriefAnalysis['questions'];
  checklist: BriefAnalysis['checklist'];
  trust?: TrustAnalysisResult | null;
  vague_terms?: BriefAnalysis['vague_terms'];
  website_checklist?: BriefAnalysis['website_checklist'];
  brief?: BriefAnalysis['brief'];
  error?: string;
}

export async function analyseClientRequest(requestText: string): Promise<BriefAnalysis> {
  const response = await fetch('/api/analyse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestText }),
  });

  const payload = (await response.json().catch(() => ({}))) as Partial<AnalyseServerResponse>;

  if (!response.ok) {
    throw new Error(payload.error || 'Could not analyse the client request. Please try again.');
  }

  const initialScore = Number(payload.readiness_score ?? 40);

  return {
    title: payload.title || 'Client Project Brief',
    request_text: payload.request_text || requestText,
    readiness_score: initialScore,
    initial_readiness_score: initialScore,
    points: Array.isArray(payload.points) ? payload.points : [],
    questions: Array.isArray(payload.questions) ? payload.questions : [],
    checklist: Array.isArray(payload.checklist) ? payload.checklist : [],
    trust: payload.trust ?? null,
    messages: [],
    clientRating: null,
    clientConfirmedAt: null,
    vague_terms: Array.isArray(payload.vague_terms) ? payload.vague_terms : [],
    website_checklist: Array.isArray(payload.website_checklist) ? payload.website_checklist : [],
    brief:
      payload.brief && Array.isArray(payload.brief.sections) && payload.brief.sections.length > 0
        ? payload.brief
        : undefined,
  };
}

export async function runTrustRulesAnalysis(
  analysis: Pick<BriefAnalysis, 'request_text' | 'points' | 'questions' | 'checklist'>
): Promise<TrustAnalysisResult> {
  const response = await fetch('/api/trust/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requestText: analysis.request_text,
      requirements: analysis.points,
      questions: analysis.questions,
      checklist: analysis.checklist,
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as TrustAnalysisResult & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(payload.error || 'Could not run Trust & Rules check.');
  }
  return payload;
}
