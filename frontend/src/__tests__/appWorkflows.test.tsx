// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@supabase/supabase-js';
import { createBakerySampleAnalysis } from '../data/samples';

const mockGetCurrentSession = vi.fn();
const mockOnSupabaseAuthStateChange = vi.fn();
const mockSignInWithEmail = vi.fn();
const mockSignOutUser = vi.fn();
const mockListUserBriefs = vi.fn();
const mockSaveBriefToCloud = vi.fn();
const mockDeleteBriefFromCloud = vi.fn();

vi.mock('../services/supabase', () => ({
  isSupabaseConfigured: true,
  getDisplayName: (u: User) => (u.user_metadata?.full_name as string) || u.email?.split('@')[0] || 'Member',
  getCurrentSession: (...args: unknown[]) => mockGetCurrentSession(...args),
  onSupabaseAuthStateChange: (...args: unknown[]) => mockOnSupabaseAuthStateChange(...args),
  signInWithEmail: (...args: unknown[]) => mockSignInWithEmail(...args),
  signUpWithEmail: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  signOutUser: (...args: unknown[]) => mockSignOutUser(...args),
  listUserBriefs: (...args: unknown[]) => mockListUserBriefs(...args),
  saveBriefToCloud: (...args: unknown[]) => mockSaveBriefToCloud(...args),
  deleteBriefFromCloud: (...args: unknown[]) => mockDeleteBriefFromCloud(...args),
}));

const mockAnalyseClientRequest = vi.fn();
const mockRunTrustRulesAnalysis = vi.fn();
vi.mock('../services/analyseApi', () => ({
  analyseClientRequest: (...args: unknown[]) => mockAnalyseClientRequest(...args),
  runTrustRulesAnalysis: (...args: unknown[]) => mockRunTrustRulesAnalysis(...args),
}));

const mockFetchPortalSession = vi.fn();
const mockSubmitClientPortalResponse = vi.fn();
vi.mock('../services/portalApi', () => ({
  syncPortalSession: vi.fn(),
  fetchPortalSession: (...args: unknown[]) => mockFetchPortalSession(...args),
  postDeveloperQuestion: vi.fn(),
  postPortalMessage: vi.fn(),
  submitClientPortalResponse: (...args: unknown[]) => mockSubmitClientPortalResponse(...args),
}));

const mockGenerateRequirementsPdf = vi.fn();
vi.mock('../services/pdfExport', () => ({
  generateRequirementsPdf: (...args: unknown[]) => mockGenerateRequirementsPdf(...args),
}));

import App from '../App';

describe('App end-to-end UI workflows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState({}, '', '/');
    Element.prototype.scrollIntoView = vi.fn();
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });

    mockOnSupabaseAuthStateChange.mockImplementation(() => () => {});
    mockListUserBriefs.mockResolvedValue([]);
    mockRunTrustRulesAnalysis.mockResolvedValue({
      projectType: 'website',
      projectTypeSource: 'explicit',
      vagueTerms: [],
      missingRequirements: [],
      contradictions: [],
      summary: {
        vagueCount: 0,
        missingCount: 0,
        partialCount: 0,
        conflictCount: 0,
        directConflictCount: 0,
        potentialConflictCount: 0,
      },
      meta: {
        ruleEngineVersion: '1.0.0',
        aiContradictionCheckUsed: false,
        aiFallbackUsed: false,
        dedupedQuestionsCount: 0,
      },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('requires login first, enters workspace on login, saves brief to Supabase, and logs out back to login page', async () => {
    const fakeUser = {
      id: 'user-1',
      email: 'shyam@studio.com',
      user_metadata: { full_name: 'Shyam' },
    } as unknown as User;

    mockGetCurrentSession.mockResolvedValueOnce(null);
    mockSignInWithEmail.mockResolvedValueOnce(fakeUser);
    mockSaveBriefToCloud.mockResolvedValueOnce('brief_saved_1');
    mockSignOutUser.mockResolvedValueOnce(undefined);

    render(<App />);

    // 1. Starts on dedicated Login Page
    expect(await screen.findByText('Sign in to your workspace')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /logout/i })).toBeNull();

    // 2. Sign in with Supabase credentials
    fireEvent.change(screen.getByLabelText(/email address/i), {
      target: { value: 'shyam@studio.com' },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), {
      target: { value: 'password123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    // 3. Lands on Intake screen with header user + Logout button
    expect(await screen.findByText(/turn raw client messages into verified briefs/i)).toBeTruthy();
    expect(screen.getByText('Shyam')).toBeTruthy();
    expect(screen.getByRole('button', { name: /logout/i })).toBeTruthy();

    // 4. Open sample workspace and save brief to Supabase
    fireEvent.click(screen.getByRole('button', { name: /open sample workspace/i }));
    expect(await screen.findByText(/readiness progress/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /save brief/i }));
    await waitFor(() => {
      expect(mockSaveBriefToCloud).toHaveBeenCalledTimes(1);
    });

    // 5. Click Logout -> calls signOutUser and returns to Login Page
    fireEvent.click(screen.getByRole('button', { name: /logout/i }));
    await waitFor(() => {
      expect(mockSignOutUser).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText('Sign in to your workspace')).toBeTruthy();
  });

  it('offers a temporary workspace that works without login, stores nothing, and keeps the work on sign-in', async () => {
    const fakeUser = {
      id: 'user-temp',
      email: 'temp@studio.com',
      user_metadata: { full_name: 'Temp' },
    } as unknown as User;
    mockGetCurrentSession.mockResolvedValueOnce(null);
    mockSignInWithEmail.mockResolvedValueOnce(fakeUser);

    // A signed-in user's draft already on this device must not be shown or overwritten.
    const existingDraft = JSON.stringify({ requestText: 'Saved draft', analysis: null, hasEdits: false });
    window.localStorage.setItem('briefready_draft_v1', existingDraft);

    render(<App />);
    expect(await screen.findByText('Sign in to your workspace')).toBeTruthy();

    // 1. Enter without signing in: empty workspace, clearly marked as temporary.
    fireEvent.click(screen.getByRole('button', { name: /use a temporary workspace/i }));
    expect(await screen.findByText(/turn raw client messages into verified briefs/i)).toBeTruthy();
    expect(screen.getByText(/temporary workspace · not saved/i)).toBeTruthy();
    expect(screen.queryByDisplayValue('Saved draft')).toBeNull();

    // 2. Work in it: no Save button, no Client Portal, nothing written outside this tab.
    fireEvent.click(screen.getByRole('button', { name: /open sample workspace/i }));
    expect(await screen.findByText(/readiness progress/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /save brief/i })).toBeNull();
    expect(screen.queryByRole('tab', { name: /client portal/i })).toBeNull();
    expect(window.localStorage.getItem('briefready_draft_v1')).toBe(existingDraft);
    expect(window.sessionStorage.getItem('briefready_temp_workspace_v1')).toContain('Coimbatore');
    expect(mockSaveBriefToCloud).not.toHaveBeenCalled();

    // 3. Sign in from the temporary workspace: the work is kept and can now be saved.
    fireEvent.click(screen.getByRole('button', { name: /sign in to keep work/i }));
    fireEvent.change(await screen.findByLabelText(/email address/i), {
      target: { value: 'temp@studio.com' },
    });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: 'password123' } });
    fireEvent.click(screen.getByRole('button', { name: /^sign in$/i }));

    expect(await screen.findByRole('button', { name: /save brief/i })).toBeTruthy();
    expect(screen.queryByText(/temporary workspace · not saved/i)).toBeNull();
    expect(window.sessionStorage.getItem('briefready_temp_workspace_v1')).toBeNull();
  });

  it('analyses client request and renders ProjectBriefPanel + TrustInsightsPanel', async () => {
    const fakeUser = {
      id: 'user-2',
      email: 'dev@studio.com',
      user_metadata: { full_name: 'Dev' },
    } as unknown as User;
    mockGetCurrentSession.mockResolvedValueOnce({ user: fakeUser });

    const sample = createBakerySampleAnalysis();
    mockAnalyseClientRequest.mockResolvedValueOnce({
      ...sample,
      brief: {
        title: 'Bakery Website Brief',
        summary: 'Website for a bakery in Coimbatore.',
        sections: [
          { heading: 'Project overview', status: 'Partly confirmed', content: 'Bakery site.', to_confirm: ['Goal'] },
          { heading: 'Scope and features', status: 'Partly confirmed', content: 'Menu and contact.', to_confirm: ['Page count'] },
          { heading: 'Design and content', status: 'To be confirmed', content: 'To be confirmed.', to_confirm: ['Style'] },
          { heading: 'Technical setup', status: 'To be confirmed', content: 'To be confirmed.', to_confirm: ['Hosting'] },
          { heading: 'Timeline and budget', status: 'To be confirmed', content: 'To be confirmed.', to_confirm: ['Budget'] },
          { heading: 'After launch', status: 'To be confirmed', content: 'To be confirmed.', to_confirm: ['Support'] },
        ],
      },
    });

    render(<App />);
    expect(await screen.findByText(/turn raw client messages into verified briefs/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /try bakery example/i }));
    fireEvent.click(screen.getByRole('button', { name: /analyse request/i }));

    await waitFor(() => {
      expect(mockAnalyseClientRequest).toHaveBeenCalledTimes(1);
    });

    expect(await screen.findByText('Bakery Website Brief')).toBeTruthy();
    expect(screen.getByText(/trust & rules diagnostics/i)).toBeTruthy();
  });

  it('unlocks Requirements PDF export only when readiness reaches 100/100', async () => {
    const fakeUser = {
      id: 'user-3',
      email: 'dev@studio.com',
      user_metadata: { full_name: 'Dev' },
    } as unknown as User;
    mockGetCurrentSession.mockResolvedValueOnce({ user: fakeUser });

    // Preload a brief with 1 confirmed point and 1 resolved question -> readiness 100
    const sample = createBakerySampleAnalysis();
    const readyAnalysis = {
      ...sample,
      points: [sample.points[0]],
      questions: [{ ...sample.questions[0], status: 'answered' as const }],
    };
    window.localStorage.setItem(
      'briefready_draft_v1',
      JSON.stringify({
        requestText: readyAnalysis.request_text,
        analysis: readyAnalysis,
        hasEdits: true,
      })
    );

    render(<App />);
    expect(await screen.findByText(/brief verified · readiness 100\/100/i)).toBeTruthy();

    const downloadBtn = screen.getByRole('button', { name: /download requirements pdf/i }) as HTMLButtonElement;
    expect(downloadBtn.disabled).toBe(false);
    fireEvent.click(downloadBtn);
    expect(mockGenerateRequirementsPdf).toHaveBeenCalledTimes(1);
  });

  it('opens shared Client Portal URL directly without login and submits client response', async () => {
    window.history.replaceState({}, '', '/?portal=br_demo_123');
    mockGetCurrentSession.mockResolvedValueOnce(null);

    const sample = createBakerySampleAnalysis();
    const portalDto = {
      id: 'br_demo_123',
      title: sample.title,
      request_text: sample.request_text,
      readiness_score: 42,
      initial_readiness_score: 42,
      points: sample.points,
      questions: [sample.questions[0]],
      checklist: sample.checklist,
      messages: [],
      clientRating: null,
      clientConfirmedAt: null,
      createdAt: '2026-12-12T06:00:00Z',
      updatedAt: '2026-12-12T06:00:00Z',
    };

    mockFetchPortalSession.mockResolvedValueOnce(portalDto);
    mockSubmitClientPortalResponse.mockResolvedValueOnce({
      session: {
        ...portalDto,
        clientConfirmedAt: '2026-12-12T06:10:00Z',
        clientRating: { score: 5, feedback: 'Great', ratedBy: 'Ananya', ratedAt: '2026-12-12T06:10:00Z' },
      },
    });

    render(<App />);

    expect(await screen.findByText(sample.title)).toBeTruthy();
    expect(screen.getByText(/questions from your developer/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /send answers, rating & confirmation/i }));

    await waitFor(() => {
      expect(mockSubmitClientPortalResponse).toHaveBeenCalledWith(
        'br_demo_123',
        expect.objectContaining({ confirmBrief: true })
      );
    });
  });
});
