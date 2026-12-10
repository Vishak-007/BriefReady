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
  | 'questions';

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
}

export interface DeliverableItem {
  id: string;
  text: string;
  done: boolean;
}

export interface BriefAnalysis {
  id?: string;
  title: string;
  request_text: string;
  readiness_score: number;
  initial_readiness_score: number;
  points: BriefPoint[];
  questions: ClientQuestion[];
  checklist: DeliverableItem[];
}

export interface SavedBriefSummary {
  id: string;
  title: string;
  readinessScore: number;
  updatedAtLabel: string;
  analysis: BriefAnalysis;
  hasEdits: boolean;
}
