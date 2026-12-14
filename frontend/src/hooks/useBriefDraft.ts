import { useEffect } from 'react';
import type { BriefAnalysis, SavedBriefSummary } from '../types/brief';

const DRAFT_STORAGE_KEY = 'briefready_draft_v1';
const QUICK_ACCESS_STORAGE_KEY = 'briefready_quick_access_v1';
const LOCAL_SAVED_BRIEFS_KEY = 'briefready_local_saved_briefs_v1';

export interface StoredDraft {
  requestText: string;
  analysis: BriefAnalysis | null;
  hasEdits: boolean;
}

export function loadQuickAccessSession(): boolean {
  try {
    return window.sessionStorage.getItem(QUICK_ACCESS_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveQuickAccessSession(active: boolean): void {
  try {
    if (active) {
      window.sessionStorage.setItem(QUICK_ACCESS_STORAGE_KEY, '1');
    } else {
      window.sessionStorage.removeItem(QUICK_ACCESS_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadLocalSavedBriefs(): SavedBriefSummary[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_SAVED_BRIEFS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedBriefSummary[]) : [];
  } catch {
    return [];
  }
}

export function upsertLocalSavedBrief(
  analysis: BriefAnalysis,
  liveScore: number,
  hasEdits: boolean
): { savedId: string; briefs: SavedBriefSummary[] } {
  const savedId =
    analysis.id && /^[a-zA-Z0-9_-]{1,128}$/.test(analysis.id)
      ? analysis.id
      : `local_brief_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const now = new Date();
  const updatedAtLabel = now.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const entry: SavedBriefSummary = {
    id: savedId,
    title: (analysis.title || 'Client Project Brief').trim().slice(0, 160) || 'Client Project Brief',
    readinessScore: Math.max(0, Math.min(100, Math.round(liveScore))),
    updatedAtLabel,
    hasEdits: Boolean(hasEdits),
    analysis: {
      ...analysis,
      id: savedId,
      readiness_score: Math.max(0, Math.min(100, Math.round(liveScore))),
    },
  };

  const existing = loadLocalSavedBriefs().filter((item) => item.id !== savedId);
  const next = [entry, ...existing].slice(0, 25);

  try {
    window.localStorage.setItem(LOCAL_SAVED_BRIEFS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }

  return { savedId, briefs: next };
}

export function deleteLocalSavedBrief(briefId: string): SavedBriefSummary[] {
  const next = loadLocalSavedBriefs().filter((item) => item.id !== briefId);
  try {
    window.localStorage.setItem(LOCAL_SAVED_BRIEFS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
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
