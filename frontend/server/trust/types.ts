export type ProjectType = 'website' | 'web_app';

export type SeverityLevel = 'high' | 'medium' | 'low';

export type ContradictionType = 'direct_contradiction' | 'potential_conflict';

export interface RequirementInput {
  id?: string;
  category?: string;
  text: string;
  label?: 'confirmed' | 'unclear' | 'missing';
  quote?: string | null;
  start?: number | null;
  end?: number | null;
}

export interface QuestionInput {
  id?: string;
  point_id?: string | null;
  text: string;
  priority?: SeverityLevel;
  status?: string;
}

export interface DeliverableInput {
  id?: string;
  text: string;
  done?: boolean;
}

export interface VagueTermRule {
  id: string;
  term: string;
  phrases: string[];
  category: string;
  reason: string;
  suggested_question: string;
  severity: SeverityLevel;
  /** Lowercase phrases that, when containing the match, suppress false-positive hits. */
  excludePhrases?: string[];
  /** Optional lowercase context tokens; if present near the match, suppress flagging. */
  suppressIfContextHas?: string[];
}

export interface VagueTermFinding {
  id: string;
  term: string;
  category: string;
  source_quote: string;
  start: number;
  end: number;
  reason: string;
  suggested_question: string;
  severity: SeverityLevel;
}

export interface ChecklistItemRule {
  item: string;
  category: string;
  importance: SeverityLevel;
  mandatory: boolean;
  /** Project types this checklist item applies to. */
  projectTypes: ProjectType[];
  /** Categories in extracted requirements/points that correspond to this checklist item. */
  requirementCategories: string[];
  /** Regex patterns indicating concrete/measurable specification. */
  specifiedPatterns: string[];
  /** Regex patterns indicating vague or incomplete mention. */
  partialPatterns: string[];
  /**
   * Optional regex patterns that make a non-mandatory item relevant for a request.
   * When defined on a non-mandatory item for a project type, the item is treated as
   * not relevant (and skipped) if none of these signals appear.
   */
  relevanceSignals?: string[];
  /** Project types for which this item is conditionally evaluated via relevanceSignals. */
  conditionalForProjectTypes?: ProjectType[];
  reasonMissing: string;
  reasonPartial: string;
  suggested_question: string;
}

export interface MissingRequirementFinding {
  id: string;
  item: string;
  category: string;
  status: 'missing' | 'partial';
  importance: SeverityLevel;
  reason: string;
  suggested_question: string | null;
  already_asked_by_ai?: boolean;
  matched_signals?: string[];
}

export interface ContradictionRule {
  id: string;
  type: ContradictionType;
  severity: SeverityLevel;
  sideALabel: string;
  sideBLabel: string;
  sideAPatterns: string[];
  sideBPatterns: string[];
  /** Phrases that indicate the two sides are already reconciled or compatible. */
  compatibleIfPatterns?: string[];
  explanation: string;
  suggested_question: string;
}

export interface ContradictionFinding {
  id: string;
  type: ContradictionType;
  requirement_a: string;
  requirement_b: string;
  source_quote_a: string | null;
  source_quote_b: string | null;
  severity: SeverityLevel;
  explanation: string;
  suggested_question: string;
  detection_source: 'rule' | 'ai';
}

export interface AiContradictionCandidate {
  type: ContradictionType;
  requirement_a: string;
  requirement_b: string;
  severity: SeverityLevel;
  explanation: string;
  suggested_question: string;
}

export type AiContradictionProvider = (params: {
  requestText: string;
  requirements: string[];
}) => Promise<AiContradictionCandidate[]>;

export interface TrustAnalysisInput {
  requestText: string;
  projectType?: string;
  requirements?: Array<RequirementInput | string>;
  questions?: Array<QuestionInput | string>;
  checklist?: Array<DeliverableInput | string>;
  useAiContradictions?: boolean;
}

export interface TrustAnalysisSummary {
  vagueCount: number;
  missingCount: number;
  partialCount: number;
  conflictCount: number;
  directConflictCount: number;
  potentialConflictCount: number;
}

export interface TrustAnalysisResult {
  projectType: ProjectType;
  projectTypeSource: 'explicit' | 'inferred';
  vagueTerms: VagueTermFinding[];
  missingRequirements: MissingRequirementFinding[];
  contradictions: ContradictionFinding[];
  summary: TrustAnalysisSummary;
  meta: {
    ruleEngineVersion: string;
    aiContradictionCheckUsed: boolean;
    aiFallbackUsed: boolean;
    dedupedQuestionsCount: number;
  };
}

