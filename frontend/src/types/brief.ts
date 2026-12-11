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
  /** high = critical, medium = important, low = nice to have. */
  priority: QuestionPriority;
  status: QuestionStatus;
  author?: 'ai' | 'developer' | 'client';
  clientAnswer?: string;
  answeredAt?: string;
  /** 2–4 answer choices the client can pick from; empty when the question is open-ended. */
  options?: string[];
  /** Field, checklist item and vague term names this question resolves. */
  covers?: string[];
  /** For the freelancer only: why the answer affects the project. Never sent to the client. */
  why_it_matters?: string | null;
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

export interface VagueTerm {
  term: string;
  field: string;
  reason: string;
  start: number;
  end: number;
}

export type WebsiteChecklistStatus = 'Covered' | 'Unclear' | 'Missing';

export interface WebsiteChecklistEntry {
  item: string;
  label: string;
  status: WebsiteChecklistStatus;
  quote: string | null;
  start: number | null;
  end: number | null;
  reason: string;
}

export type BriefSectionStatus = 'Confirmed' | 'Partly confirmed' | 'To be confirmed';

export interface BriefSection {
  heading: string;
  status: BriefSectionStatus;
  /** Confirmed facts only; exactly "To be confirmed." when nothing in the section is confirmed. */
  content: string;
  /** Unclear or missing items in this section. */
  to_confirm: string[];
}

/** The written project brief: always 6 sections in a fixed order. */
export interface ProjectBrief {
  title: string;
  summary: string;
  sections: BriefSection[];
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
  /** From the analyser; not yet stored with saved briefs. */
  vague_terms?: VagueTerm[];
  /** Empty when the project is not a website type. Not yet stored with saved briefs. */
  website_checklist?: WebsiteChecklistEntry[];
  /** From the brief writer. Saved with the brief when it has exactly 6 sections (see firestore.rules). */
  brief?: ProjectBrief;
}

export interface SavedBriefSummary {
  id: string;
  title: string;
  readinessScore: number;
  updatedAtLabel: string;
  analysis: BriefAnalysis;
  hasEdits: boolean;
}
