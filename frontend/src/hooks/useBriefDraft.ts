import { useEffect } from 'react';
import type { MockAuthUser } from '../components/AuthGateScreen';
import type { BriefAnalysis } from '../types/brief';

const DRAFT_STORAGE_KEY = 'briefready_draft_v1';
const MOCK_AUTH_STORAGE_KEY = 'briefready_mock_auth_v1';
const MOCK_PROFILES_STORAGE_KEY = 'briefready_mock_profiles_v1';

export interface StoredDraft {
  requestText: string;
  analysis: BriefAnalysis | null;
  hasEdits: boolean;
}

export function loadMockAuthSession(): MockAuthUser | null {
  try {
    const raw = window.sessionStorage.getItem(MOCK_AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MockAuthUser>;
    if (typeof parsed.email !== 'string' || !parsed.email.trim()) return null;
    return {
      name:
        typeof parsed.name === 'string' && parsed.name.trim()
          ? parsed.name.trim()
          : parsed.email.split('@')[0],
      email: parsed.email.trim(),
    };
  } catch {
    return null;
  }
}

export function saveMockAuthSession(nextUser: MockAuthUser | null): void {
  try {
    if (!nextUser) {
      window.sessionStorage.removeItem(MOCK_AUTH_STORAGE_KEY);
      return;
    }
    window.sessionStorage.setItem(MOCK_AUTH_STORAGE_KEY, JSON.stringify(nextUser));
    const rawProfiles = window.sessionStorage.getItem(MOCK_PROFILES_STORAGE_KEY);
    const profiles = rawProfiles ? (JSON.parse(rawProfiles) as Record<string, string>) : {};
    profiles[nextUser.email.toLowerCase()] = nextUser.name;
    window.sessionStorage.setItem(MOCK_PROFILES_STORAGE_KEY, JSON.stringify(profiles));
  } catch {
    // Ignore storage errors
  }
}

export function lookupMockProfileName(email: string): string | undefined {
  try {
    const raw = window.sessionStorage.getItem(MOCK_PROFILES_STORAGE_KEY);
    if (!raw) return undefined;
    const profiles = JSON.parse(raw) as Record<string, string>;
    return profiles[email.toLowerCase()];
  } catch {
    return undefined;
  }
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

// ── Temporary workspace ──────────────────────────────────────────────
// Work without signing in. Everything lives in sessionStorage: it survives a
// refresh but is gone when the tab closes, and it never touches the saved
// draft in localStorage or anything in the cloud.

const TEMP_WORKSPACE_KEY = 'briefready_temp_workspace_v1';

export function isTemporaryWorkspaceActive(): boolean {
  try {
    return window.sessionStorage.getItem(TEMP_WORKSPACE_KEY) !== null;
  } catch {
    return false;
  }
}

export function loadTemporaryDraft(): StoredDraft {
  const empty: StoredDraft = { requestText: '', analysis: null, hasEdits: false };
  try {
    const raw = window.sessionStorage.getItem(TEMP_WORKSPACE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<StoredDraft>;
    return {
      requestText: typeof parsed.requestText === 'string' ? parsed.requestText : '',
      analysis: parsed.analysis && typeof parsed.analysis === 'object' ? parsed.analysis : null,
      hasEdits: Boolean(parsed.hasEdits),
    };
  } catch {
    return empty;
  }
}

export function clearTemporaryWorkspace(): void {
  try {
    window.sessionStorage.removeItem(TEMP_WORKSPACE_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Keeps the current work in the right place: the temporary workspace (this tab only)
 * when `temporary` is true, otherwise the saved draft on this device.
 */
export function usePersistDraft(
  requestText: string,
  analysis: BriefAnalysis | null,
  hasEdits: boolean,
  temporary = false
): void {
  useEffect(() => {
    try {
      const payload: StoredDraft = { requestText, analysis, hasEdits };
      const storage = temporary ? window.sessionStorage : window.localStorage;
      storage.setItem(temporary ? TEMP_WORKSPACE_KEY : DRAFT_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [requestText, analysis, hasEdits, temporary]);
}

