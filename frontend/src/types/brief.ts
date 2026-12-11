export type RequirementLabel = 'confirmed' | 'unclear' | 'missing';

export type QuestionPriority = 'high' | 'medium' | 'low';

export type QuestionStatus =
  | 'pending'
  | 'answered'
  | 'needs_review'
  | 'follow_up_required'
  | 'approved';

export type WorkspaceView =
  | 'overview'
  | 'confirmed'
  | 'unclear'
  | 'missing'
  | 'deliverables'
  | 'questions'
  | 'portal';

export interface BriefPoint {
  id: string;
  category: string;
  text: string;
  label: RequirementLabel;
  quote: string | null;
  start: number | null;
  end: number | null;
  userAdded?: boolean;
}

export interface ClientQuestion {
  id: string;
  point_id: string | null;
  text: string;
  priority: QuestionPriority;
  status: QuestionStatus;
  author?: 'ai' | 'developer' | 'client';
  clientAnswer?: string;
  answeredAt?: string;
}

export interface DeliverableItem {
  id: string;
  text: string;
  done: boolean;
  clientConfirmed?: boolean;
}

export interface TrustVagueTerm {
  id: string;
  term: string;
  category: string;
  source_quote: string;
  start: number;
  end: number;
  reason: string;
  suggested_question: string;
  severity: 'high' | 'medium' | 'low';
}

export interface TrustMissingRequirement {
  id: string;
  item: string;
  category: string;
  status: 'missing' | 'partial';
  importance: 'high' | 'medium' | 'low';
  reason: string;
  suggested_question: string | null;
  already_asked_by_ai?: boolean;
}

export interface TrustContradiction {
  id: string;
  type: 'direct_contradiction' | 'potential_conflict';
  requirement_a: string;
  requirement_b: string;
  source_quote_a: string | null;
  source_quote_b: string | null;
  severity: 'high' | 'medium' | 'low';
  explanation: string;
  suggested_question: string;
  detection_source: 'rule' | 'ai';
}

export interface TrustAnalysisResult {
  projectType: 'website' | 'web_app';
  projectTypeSource: 'explicit' | 'inferred';
  vagueTerms: TrustVagueTerm[];
  missingRequirements: TrustMissingRequirement[];
  contradictions: TrustContradiction[];
  summary: {
    vagueCount: number;
    missingCount: number;
    partialCount: number;
    conflictCount: number;
    directConflictCount: number;
    potentialConflictCount: number;
  };
  meta: {
    ruleEngineVersion: string;
    aiContradictionCheckUsed: boolean;
    aiFallbackUsed: boolean;
    dedupedQuestionsCount: number;
  };
}

export type PortalRole = 'developer' | 'client';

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

export interface BriefAnalysis {
  id?: string;
  portalId?: string;
  title: string;
  request_text: string;
  readiness_score: number;
  initial_readiness_score: number;
  points: BriefPoint[];
  questions: ClientQuestion[];
  checklist: DeliverableItem[];
  trust?: TrustAnalysisResult | null;
  messages?: PortalMessage[];
  clientRating?: ClientRating | null;
  clientConfirmedAt?: string | null;
}

export interface SavedBriefSummary {
  id: string;
  title: string;
  readinessScore: number;
  updatedAtLabel: string;
  analysis: BriefAnalysis;
  hasEdits: boolean;
}
