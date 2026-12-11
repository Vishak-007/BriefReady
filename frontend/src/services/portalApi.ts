import type {
  BriefAnalysis,
  ClientQuestion,
  ClientRating,
  DeliverableItem,
  PortalMessage,
  PortalRole,
  QuestionPriority,
  TrustAnalysisResult,
} from '../types/brief';

export interface PortalSessionDto {
  id: string;
  title: string;
  request_text: string;
  readiness_score: number;
  initial_readiness_score: number;
  points: BriefAnalysis['points'];
  questions: ClientQuestion[];
  checklist: DeliverableItem[];
  trust?: TrustAnalysisResult | null;
  messages: PortalMessage[];
  clientRating: ClientRating | null;
  clientConfirmedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

async function parsePortalJson<T>(response: Response, fallbackError: string): Promise<T> {
  const payload = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(payload.error || fallbackError);
  }
  return payload;
}

export async function syncPortalSession(
  analysis: BriefAnalysis,
  liveScore: number
): Promise<PortalSessionDto> {
  const response = await fetch('/api/portal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      portalId: analysis.portalId,
      title: analysis.title,
      request_text: analysis.request_text,
      readiness_score: liveScore,
      initial_readiness_score: analysis.initial_readiness_score,
      points: analysis.points,
      questions: analysis.questions,
      checklist: analysis.checklist,
      trust: analysis.trust ?? null,
    }),
  });
  return parsePortalJson<PortalSessionDto>(response, 'Could not sync client portal session.');
}

export async function fetchPortalSession(portalId: string): Promise<PortalSessionDto> {
  const response = await fetch(`/api/portal/${encodeURIComponent(portalId)}`);
  return parsePortalJson<PortalSessionDto>(response, 'Client portal session not found.');
}

export async function postDeveloperQuestion(
  portalId: string,
  params: {
    text: string;
    priority?: QuestionPriority;
    point_id?: string | null;
    senderName?: string;
  }
): Promise<{ question: ClientQuestion; session: PortalSessionDto }> {
  const response = await fetch(`/api/portal/${encodeURIComponent(portalId)}/questions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return parsePortalJson(response, 'Could not post question to client portal.');
}

export async function postPortalMessage(
  portalId: string,
  params: {
    sender: PortalRole;
    senderName?: string;
    text: string;
    relatedQuestionId?: string | null;
  }
): Promise<{ message: PortalMessage; session: PortalSessionDto }> {
  const response = await fetch(`/api/portal/${encodeURIComponent(portalId)}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return parsePortalJson(response, 'Could not send portal message.');
}

export async function submitClientPortalResponse(
  portalId: string,
  params: {
    clientName?: string;
    answers?: Array<{ questionId: string; answer: string }>;
    confirmedDeliverableIds?: string[];
    confirmedPointIds?: string[];
    rating?: { score: number; feedback?: string };
    confirmBrief?: boolean;
    note?: string;
  }
): Promise<{ session: PortalSessionDto }> {
  const response = await fetch(`/api/portal/${encodeURIComponent(portalId)}/client-response`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  return parsePortalJson(response, 'Could not submit client response.');
}

