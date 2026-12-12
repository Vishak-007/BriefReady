// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@supabase/supabase-js';
import { createBakerySampleAnalysis } from '../data/samples';

const mockAuth = {
  getSession: vi.fn(),
  getUser: vi.fn(),
  onAuthStateChange: vi.fn(),
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  signOut: vi.fn(),
};

const mockUpsert = vi.fn();
const mockLimit = vi.fn();
const mockDeleteEqOwner = vi.fn();

const mockFrom = vi.fn(() => ({
  upsert: mockUpsert,
  select: () => ({
    eq: () => ({
      order: () => ({
        limit: mockLimit,
      }),
    }),
  }),
  delete: () => ({
    eq: () => ({
      eq: mockDeleteEqOwner,
    }),
  }),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: mockAuth,
    from: mockFrom,
  }),
}));

describe('Supabase service (auth & briefs CRUD)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
  });

  it('derives display name from user_metadata.full_name or email', async () => {
    const { getDisplayName } = await import('../services/supabase');
    expect(
      getDisplayName({
        email: 'alex@studio.com',
        user_metadata: { full_name: 'Alex Morgan' },
      } as unknown as User)
    ).toBe('Alex Morgan');

    expect(
      getDisplayName({
        email: 'shyam@studio.com',
        user_metadata: {},
      } as unknown as User)
    ).toBe('shyam');
  });

  it('saves, lists, and deletes briefs for the authenticated user', async () => {
    const mod = await import('../services/supabase');
    mockAuth.getUser.mockResolvedValue({ data: { user: { id: 'user-123' } }, error: null });
    mockUpsert.mockResolvedValueOnce({ error: null });

    const sample = createBakerySampleAnalysis();
    const savedId = await mod.saveBriefToCloud(sample, 42, true);
    expect(savedId).toMatch(/^brief_/);
    expect(mockFrom).toHaveBeenCalledWith('briefs');
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        id: savedId,
        owner_id: 'user-123',
        title: sample.title,
        readiness_score: 42,
        has_edits: true,
      }),
      { onConflict: 'id' }
    );

    mockLimit.mockResolvedValueOnce({
      data: [
        {
          id: savedId,
          owner_id: 'user-123',
          title: sample.title,
          request_text: sample.request_text,
          initial_readiness_score: 42,
          readiness_score: 80,
          has_edits: true,
          points: sample.points,
          questions: sample.questions,
          checklist: sample.checklist,
          brief: null,
          trust: null,
          portal_id: null,
          created_at: '2026-12-12T06:00:00Z',
          updated_at: '2026-12-12T07:00:00Z',
        },
      ],
      error: null,
    });

    const list = await mod.listUserBriefs();
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(savedId);
    expect(list[0].readinessScore).toBe(80);

    mockDeleteEqOwner.mockResolvedValueOnce({ error: null });
    await mod.deleteBriefFromCloud(savedId);
    expect(mockDeleteEqOwner).toHaveBeenCalledWith('owner_id', 'user-123');
  });

  it('formats missing briefs table error with schema.sql instructions', async () => {
    const mod = await import('../services/supabase');
    mockAuth.getUser.mockResolvedValue({ data: { user: { id: 'user-123' } }, error: null });
    mockUpsert.mockResolvedValueOnce({
      error: { message: 'Could not find the table public.briefs in the schema cache' },
    });

    await expect(mod.saveBriefToCloud(createBakerySampleAnalysis(), 42, false)).rejects.toThrow(
      /schema\.sql/
    );
  });
});
