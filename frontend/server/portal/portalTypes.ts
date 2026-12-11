import type { TrustAnalysisResult } from '../trust/types.ts';

export type PortalRole = 'developer' | 'client';

export interface PortalPoint {
  id: string;
  category: string;
  text: string;
  label: 'confirmed' | 'unclear' | 'missing';
  quote: string | null;
  start: number | null;
  end: number | null;
  userAdded?: boolean;
}

export interface PortalQuestion {
  id: string;
  point_id: string | null;
  text: string;
  priority: 'high' | 'medium' | 'low';
  status: 'pending' | 'answered' | 'needs_review' | 'follow_up_required' | 'approved';
  author?: PortalRole | 'ai';
  clientAnswer?: string;
  answeredAt?: string;
}

export interface PortalDeliverable {
  id: string;
  text: string;
  done: boolean;
  clientConfirmed?: boolean;
}

export interface PortalMessage {
  id: string;
  sender: PortalRole;
  senderName: string;
  text: string;
  createdAt: string;
  relatedQuestionId?: string | null;
}

export interface ClientRating {
  score: number;
  feedback: string;
  ratedBy: string;
  ratedAt: string;
}

export interface PortalSession {
  id: string;
  title: string;
  request_text: string;
  readiness_score: number;
  initial_readiness_score: number;
  points: PortalPoint[];
  questions: PortalQuestion[];
  checklist: PortalDeliverable[];
  trust?: TrustAnalysisResult | null;
  messages: PortalMessage[];
  clientRating: ClientRating | null;
  clientConfirmedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

