import { createClient, type Session, type SupabaseClient, type User } from '@supabase/supabase-js';
import type {
  BriefAnalysis,
  BriefSectionStatus,
  ProjectBrief,
  SavedBriefSummary,
} from '../types/brief';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabasePublishableKey =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ?? '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in frontend/.env.'
    );
  }
  return supabase;
}

export function getDisplayName(user: User): string {
  const metaName =
    typeof user.user_metadata?.full_name === 'string' ? user.user_metadata.full_name.trim() : '';
  if (metaName) return metaName;
  return user.email?.split('@')[0] || 'Member';
}

export async function getCurrentSession(): Promise<Session | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) return null;
  return data.session;
}

export function onSupabaseAuthStateChange(
  callback: (user: User | null, session: Session | null) => void
): () => void {
  if (!supabase) {
    callback(null, null);
    return () => {};
  }

  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session?.user ?? null, session);
  });

  return () => {
    subscription.unsubscribe();
  };
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const client = requireSupabase();
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) throw new Error(error.message);
  if (!data.user) throw new Error('Sign-in did not return a user session.');
  return data.user;
}

export async function signUpWithEmail(
  email: string,
  password: string,
  fullName: string
): Promise<{ user: User | null; needsEmailConfirmation: boolean }> {
  const client = requireSupabase();
  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: {
        full_name: fullName.trim(),
      },
      emailRedirectTo: window.location.origin,
    },
  });
  if (error) throw new Error(error.message);

  return {
    user: data.user,
    needsEmailConfirmation: !data.session,
  };
}

export async function resetPasswordForEmail(email: string): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: window.location.origin,
  });
  if (error) throw new Error(error.message);
}

export async function signOutUser(): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error(error.message);
}

const BRIEF_SECTION_STATUSES: BriefSectionStatus[] = [
  'Confirmed',
  'Partly confirmed',
  'To be confirmed',
];

function sanitizeProjectBrief(brief: ProjectBrief | undefined): ProjectBrief | null {
  if (!brief || !Array.isArray(brief.sections) || brief.sections.length === 0) return null;

  return {
    title: (String(brief.title || '').trim() || 'Untitled project').slice(0, 160),
    summary: String(brief.summary ?? '').slice(0, 600),
    sections: brief.sections.map((section) => ({
      heading: String(section.heading || 'Section').slice(0, 60),
      status: BRIEF_SECTION_STATUSES.includes(section.status) ? section.status : 'To be confirmed',
      content: String(section.content ?? '').slice(0, 2000),
      to_confirm: Array.isArray(section.to_confirm)
        ? section.to_confirm.slice(0, 20).map((item) => String(item).slice(0, 160))
        : [],
    })),
  };
}

function parseStoredProjectBrief(value: unknown): ProjectBrief | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const candidate = value as Partial<ProjectBrief>;
  if (!Array.isArray(candidate.sections) || candidate.sections.length === 0) return undefined;
  return {
    title: String(candidate.title || 'Untitled project'),
    summary: String(candidate.summary ?? ''),
    sections: candidate.sections.map((section) => ({
      heading: String(section?.heading ?? ''),
      status: BRIEF_SECTION_STATUSES.includes(section?.status as BriefSectionStatus)
        ? (section.status as BriefSectionStatus)
        : 'To be confirmed',
      content: String(section?.content ?? ''),
      to_confirm: Array.isArray(section?.to_confirm) ? section.to_confirm.map(String) : [],
    })),
  };
}

function generateBriefId(): string {
  return `brief_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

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
  brief: ProjectBrief | null;
  trust: BriefAnalysis['trust'] | null;
  portal_id: string | null;
  created_at: string;
  updated_at: string;
}

function formatSupabaseDbError(message: string): Error {
  if (message.includes('public.briefs') || message.includes('relation "briefs" does not exist')) {
    return new Error(
      'Database table "briefs" was not found. Run frontend/supabase/schema.sql in your Supabase SQL Editor.'
    );
  }
  return new Error(message);
}

export async function saveBriefToCloud(
  analysis: BriefAnalysis,
  liveScore: number,
  hasEdits: boolean
): Promise<string> {
  const client = requireSupabase();
  const {
    data: { user },
    error: authError,
  } = await client.auth.getUser();
  if (authError || !user) {
    throw new Error('Sign in to save briefs to Supabase.');
  }

  const briefId =
    analysis.id && /^[a-zA-Z0-9_-]{1,128}$/.test(analysis.id) ? analysis.id : generateBriefId();

  const row = {
    id: briefId,
    owner_id: user.id,
    title: (analysis.title || 'Client Project Brief').trim().slice(0, 160) || 'Client Project Brief',
    request_text: (analysis.request_text || ' ').slice(0, 12000),
    initial_readiness_score: Math.max(0, Math.min(100, Math.round(analysis.initial_readiness_score))),
    readiness_score: Math.max(0, Math.min(100, Math.round(liveScore))),
    has_edits: Boolean(hasEdits),
    points: analysis.points.slice(0, 60),
    questions: analysis.questions.slice(0, 40),
    checklist: analysis.checklist.slice(0, 60),
    brief: sanitizeProjectBrief(analysis.brief),
    trust: analysis.trust ?? null,
    portal_id: analysis.portalId ?? null,
  };

  const { error } = await client.from('briefs').upsert(row, { onConflict: 'id' });
  if (error) {
    throw formatSupabaseDbError(error.message);
  }

  return briefId;
}

export async function listUserBriefs(): Promise<SavedBriefSummary[]> {
  if (!supabase) return [];
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from('briefs')
    .select('*')
    .eq('owner_id', user.id)
    .order('updated_at', { ascending: false })
    .limit(25);

  if (error) {
    throw formatSupabaseDbError(error.message);
  }

  return ((data ?? []) as BriefRow[]).map((row) => {
    const dateObj = row.updated_at ? new Date(row.updated_at) : new Date(0);
    const updatedAtLabel = dateObj.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    return {
      id: row.id,
      title: row.title || 'Untitled Brief',
      readinessScore: Number(row.readiness_score ?? 0),
      updatedAtLabel,
      hasEdits: Boolean(row.has_edits),
      analysis: {
        id: row.id,
        portalId: row.portal_id ?? undefined,
        title: row.title || 'Untitled Brief',
        request_text: row.request_text || '',
        initial_readiness_score: Number(row.initial_readiness_score ?? 0),
        readiness_score: Number(row.readiness_score ?? 0),
        points: Array.isArray(row.points) ? row.points : [],
        questions: Array.isArray(row.questions) ? row.questions : [],
        checklist: Array.isArray(row.checklist) ? row.checklist : [],
        brief: parseStoredProjectBrief(row.brief),
        trust: row.trust ?? null,
      },
    } satisfies SavedBriefSummary;
  });
}

export async function deleteBriefFromCloud(briefId: string): Promise<void> {
  const client = requireSupabase();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) return;

  const { error } = await client
    .from('briefs')
    .delete()
    .eq('id', briefId)
    .eq('owner_id', user.id);

  if (error) {
    throw formatSupabaseDbError(error.message);
  }
}
