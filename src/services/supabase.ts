import { createClient, type User } from '@supabase/supabase-js';
import type { BriefAnalysis, SavedBriefSummary } from '../types/brief';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error(
    'Missing Supabase config. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to .env.local (see .env.example).'
  );
}

export const supabase = createClient(supabaseUrl, supabaseKey);

export type { User };

const BRIEFS_TABLE = 'briefs';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

let currentUser: User | null = null;

/** The signed-in user, or null. Kept in sync by onAuthChange. */
export function getCurrentUser(): User | null {
  return currentUser;
}

/**
 * Subscribe to sign-in / sign-out. The callback fires once immediately with
 * the current session. Returns an unsubscribe function.
 */
export function onAuthChange(callback: (user: User | null) => void): () => void {
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    currentUser = session?.user ?? null;
    callback(currentUser);
  });
  return () => data.subscription.unsubscribe();
}

/**
 * Starts Google sign-in. Supabase uses a full-page redirect (not a popup),
 * so the page navigates to Google and comes back to the app afterwards.
 * The current draft survives because App.tsx keeps it in localStorage.
 */
export async function signInWithGoogle(): Promise<void> {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin },
  });
  if (error) throw error;
}

export async function signOutUser(): Promise<void> {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Briefs
// ---------------------------------------------------------------------------

interface BriefRow {
  id: string;
  owner_id: string;
  title: string;
  request_text: string;
  initial_readiness_score: number;
  readiness_score: number;
  has_edits: boolean;
  points: BriefAnalysis['points'];
  questions: BriefAnalysis['questions'];
  checklist: BriefAnalysis['checklist'];
  created_at: string;
  updated_at: string;
}

function dbError(action: string, error: { message: string }): Error {
  console.error(`Supabase ${action} failed:`, error);
  return new Error(`Could not ${action}: ${error.message}`);
}

// Size limits mirror the CHECK constraints in supabase/schema.sql.
function sanitizeBrief(analysis: BriefAnalysis, liveScore: number, hasEdits: boolean) {
  const clampScore = (n: number) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));

  return {
    title: (analysis.title || 'Client Project Brief').trim().slice(0, 160) || 'Client Project Brief',
    request_text: (analysis.request_text || ' ').slice(0, 12000),
    initial_readiness_score: clampScore(analysis.initial_readiness_score),
    readiness_score: clampScore(liveScore),
    has_edits: Boolean(hasEdits),
    points: analysis.points.slice(0, 60).map((pt) => ({
      id: String(pt.id).slice(0, 64),
      category: String(pt.category || 'General').slice(0, 60),
      text: String(pt.text || '').slice(0, 500),
      label: pt.label,
      quote: pt.quote ? String(pt.quote).slice(0, 600) : null,
      start: typeof pt.start === 'number' ? pt.start : null,
      end: typeof pt.end === 'number' ? pt.end : null,
      userAdded: Boolean(pt.userAdded),
    })),
    questions: analysis.questions.slice(0, 40).map((q) => ({
      id: String(q.id).slice(0, 64),
      point_id: q.point_id ? String(q.point_id).slice(0, 64) : null,
      text: String(q.text || '').slice(0, 600),
      priority: q.priority,
      status: q.status,
    })),
    checklist: analysis.checklist.slice(0, 60).map((c) => ({
      id: String(c.id).slice(0, 64),
      text: String(c.text || '').slice(0, 300),
      done: Boolean(c.done),
    })),
  };
}

/** Creates or updates the brief and returns its id. */
export async function saveBriefToCloud(
  analysis: BriefAnalysis,
  liveScore: number,
  hasEdits: boolean
): Promise<string> {
  if (!currentUser) {
    throw new Error('Sign in to save briefs to cloud storage.');
  }

  const brief = sanitizeBrief(analysis, liveScore, hasEdits);

  if (analysis.id && UUID_PATTERN.test(analysis.id)) {
    // request_text and initial_readiness_score are fixed after creation.
    const { data, error } = await supabase
      .from(BRIEFS_TABLE)
      .update({
        title: brief.title,
        readiness_score: brief.readiness_score,
        has_edits: brief.has_edits,
        points: brief.points,
        questions: brief.questions,
        checklist: brief.checklist,
      })
      .eq('id', analysis.id)
      .select('id');
    if (error) throw dbError('update brief', error);
    if (data && data.length > 0) return analysis.id;
    // The row was deleted elsewhere: fall through and save it as a new brief.
  }

  const { data, error } = await supabase
    .from(BRIEFS_TABLE)
    .insert({ ...brief, owner_id: currentUser.id })
    .select('id')
    .single();
  if (error) throw dbError('save brief', error);
  return data.id as string;
}

/** The signed-in user's 25 most recently updated briefs. */
export async function listUserBriefs(): Promise<SavedBriefSummary[]> {
  if (!currentUser) return [];

  const { data, error } = await supabase
    .from(BRIEFS_TABLE)
    .select('*')
    .eq('owner_id', currentUser.id)
    .order('updated_at', { ascending: false })
    .limit(25);
  if (error) throw dbError('load saved briefs', error);

  return (data as BriefRow[]).map((row) => {
    const title = row.title || 'Untitled Brief';
    return {
      id: row.id,
      title,
      readinessScore: row.readiness_score ?? 0,
      updatedAtLabel: new Date(row.updated_at).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
      hasEdits: Boolean(row.has_edits),
      analysis: {
        id: row.id,
        title,
        request_text: row.request_text || '',
        initial_readiness_score: row.initial_readiness_score ?? 0,
        readiness_score: row.readiness_score ?? 0,
        points: Array.isArray(row.points) ? row.points : [],
        questions: Array.isArray(row.questions) ? row.questions : [],
        checklist: Array.isArray(row.checklist) ? row.checklist : [],
      },
    };
  });
}

export async function deleteBriefFromCloud(briefId: string): Promise<void> {
  if (!currentUser) return;
  const { error } = await supabase.from(BRIEFS_TABLE).delete().eq('id', briefId);
  if (error) throw dbError('delete brief', error);
}
