import { useEffect } from 'react';
import type { BriefAnalysis } from '../types/brief';

const DRAFT_STORAGE_KEY = 'briefready_draft_v1';

export interface StoredDraft {
  requestText: string;
  analysis: BriefAnalysis | null;
  hasEdits: boolean;
}

export function loadLocalDraft(): StoredDraft {
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return { requestText: '', analysis: null, hasEdits: false };
    const parsed = JSON.parse(raw) as Partial<StoredDraft>;
    return {
      requestText: typeof parsed.requestText === 'string' ? parsed.requestText : '',
      analysis: parsed.analysis && typeof parsed.analysis === 'object' ? parsed.analysis : null,
      hasEdits: Boolean(parsed.hasEdits),
    };
  } catch {
    return { requestText: '', analysis: null, hasEdits: false };
  }
}

export function clearLocalDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function usePersistDraft(
  requestText: string,
  analysis: BriefAnalysis | null,
  hasEdits: boolean
): void {
  useEffect(() => {
    try {
      const payload: StoredDraft = { requestText, analysis, hasEdits };
      window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [requestText, analysis, hasEdits]);
}
