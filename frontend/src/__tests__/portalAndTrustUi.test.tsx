// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfirmModal } from '../components/ConfirmModal';
import { CustomSelect } from '../components/CustomSelect';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { OverviewView } from '../components/OverviewView';
import { PortalView } from '../components/PortalView';
import { ReviewSidebar } from '../components/ReviewSidebar';
import { TrustInsightsPanel } from '../components/TrustInsightsPanel';
import { createBakerySampleAnalysis } from '../data/samples';
import type { TrustAnalysisResult } from '../types/brief';

const SAMPLE_TRUST: TrustAnalysisResult = {
  projectType: 'website',
  projectTypeSource: 'explicit',
  vagueTerms: [
    {
      id: 'vt_1',
      term: 'modern',
      category: 'design_subjectivity',
      source_quote: 'modern',
      start: 14,
      end: 20,
      reason: 'Style needs reference sites.',
      suggested_question: 'Which 2-3 modern websites do you like?',
      severity: 'medium',
    },
  ],
  missingRequirements: [
    {
      id: 'mr_1',
      item: 'hosting_and_deployment',
      category: 'Hosting',
      status: 'missing',
      importance: 'low',
      reason: 'Hosting provider not stated.',
      suggested_question: 'Do you already have hosting?',
      already_asked_by_ai: false,
    },
    {
      id: 'mr_2',
      item: 'contact_form',
      category: 'Contact',
      status: 'partial',
      importance: 'medium',
      reason: 'Covered by contact form.',
      suggested_question: null,
      already_asked_by_ai: true,
    },
  ],
  contradictions: [
    {
      id: 'ct_1',
      type: 'potential_conflict',
      requirement_a: 'Full custom store',
      requirement_b: 'Limited budget',
      source_quote_a: null,
      source_quote_b: 'my budget is limited',
      severity: 'high',
      explanation: 'Scope may exceed budget.',
      suggested_question: 'Which features are must-have for launch?',
      detection_source: 'rule',
    },
  ],
  summary: {
    vagueCount: 1,
    missingCount: 1,
    partialCount: 1,
    conflictCount: 1,
    directConflictCount: 0,
    potentialConflictCount: 1,
  },
  meta: {
    ruleEngineVersion: '1.0.0',
    aiContradictionCheckUsed: false,
    aiFallbackUsed: false,
    dedupedQuestionsCount: 1,
  },
};

describe('OverviewView, TrustInsightsPanel, PortalView, ReviewSidebar, and UI primitives', () => {
  afterEach(() => {
    cleanup();
  });

  it('TrustInsightsPanel renders conflicts, vague terms, completeness gaps, and triggers question actions', () => {
    const onRefreshTrust = vi.fn();
    const onAddQuestionFromTrust = vi.fn();

    const { rerender } = render(
      <TrustInsightsPanel
        trust={null}
        isRunningTrust={false}
        onRefreshTrust={onRefreshTrust}
        onAddQuestionFromTrust={onAddQuestionFromTrust}
      />
    );

    expect(screen.getByRole('button', { name: /run trust check/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /run trust check/i }));
    expect(onRefreshTrust).toHaveBeenCalledTimes(1);

    rerender(
      <TrustInsightsPanel
        trust={SAMPLE_TRUST}
        isRunningTrust={false}
        onRefreshTrust={onRefreshTrust}
        onAddQuestionFromTrust={onAddQuestionFromTrust}
      />
    );

    expect(screen.getByText(/detected conflicts \(1\)/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /ask client/i }));
    expect(onAddQuestionFromTrust).toHaveBeenCalledWith(
      'Which features are must-have for launch?',
      'high'
    );

    fireEvent.click(screen.getByRole('button', { name: /post clarification question/i }));
    expect(onAddQuestionFromTrust).toHaveBeenCalledWith(
      'Which 2-3 modern websites do you like?',
      'medium'
    );

    fireEvent.click(screen.getByRole('button', { name: /\+ ask/i }));
    expect(onAddQuestionFromTrust).toHaveBeenCalledWith('Do you already have hosting?', 'low');
    expect(screen.getByText('Covered')).toBeTruthy();
  });

  it('OverviewView displays metrics, Trust diagnostics, deliverables, and navigation triggers', () => {
    const sample = { ...createBakerySampleAnalysis(), trust: SAMPLE_TRUST };
    const onSelectView = vi.fn();
    const onToggleDeliverable = vi.fn();
    const onDownloadPdf = vi.fn();

    render(
      <OverviewView
        analysis={sample}
        liveScore={42}
        isRunningTrust={false}
        onSelectView={onSelectView}
        onToggleDeliverable={onToggleDeliverable}
        onDownloadPdf={onDownloadPdf}
        onRefreshTrust={vi.fn()}
        onAddQuestionFromTrust={vi.fn()}
        onEditBriefSection={vi.fn()}
      />
    );

    expect(screen.getByText(/readiness progress · 42\/100/i)).toBeTruthy();
    expect((screen.getByRole('button', { name: /requirements pdf at 100/i }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /view confirmed/i }));
    expect(onSelectView).toHaveBeenCalledWith('confirmed');

    fireEvent.click(screen.getByRole('button', { name: /client portal/i }));
    expect(onSelectView).toHaveBeenCalledWith('portal');

    const firstDeliverableCheckbox = screen.getAllByRole('checkbox')[0];
    fireEvent.click(firstDeliverableCheckbox);
    expect(onToggleDeliverable).toHaveBeenCalledWith(sample.checklist[0].id, true);
  });

  it('PortalView publishes portal, copies link, posts developer question, and sends messages', async () => {
    const sample = {
      ...createBakerySampleAnalysis(),
      portalId: 'br_test_99',
      clientRating: { score: 5, feedback: 'Very clear', ratedBy: 'Ananya', ratedAt: '2026-12-12T06:00:00Z' },
      clientConfirmedAt: '2026-12-12T06:05:00Z',
    };

    const onSyncPortal = vi.fn().mockResolvedValue('br_test_99');
    const onRefreshFromPortal = vi.fn().mockResolvedValue(undefined);
    const onOpenClientPreview = vi.fn().mockResolvedValue(undefined);
    const onPostDeveloperQuestion = vi.fn().mockResolvedValue(undefined);
    const onSendDeveloperMessage = vi.fn().mockResolvedValue(undefined);
    const onCopyLink = vi.fn();

    render(
      <PortalView
        analysis={sample}
        liveScore={100}
        isSyncingPortal={false}
        onSyncPortal={onSyncPortal}
        onRefreshFromPortal={onRefreshFromPortal}
        onOpenClientPreview={onOpenClientPreview}
        onPostDeveloperQuestion={onPostDeveloperQuestion}
        onSendDeveloperMessage={onSendDeveloperMessage}
        onChangePointLabel={vi.fn()}
        onChangeQuestionStatus={vi.fn()}
        onToggleDeliverable={vi.fn()}
        onDownloadPdf={vi.fn()}
        onCopyLink={onCopyLink}
      />
    );

    expect(screen.getByText('5/5')).toBeTruthy();
    expect(screen.getByText(/very clear/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /sync portal/i }));
    expect(onSyncPortal).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /check replies/i }));
    expect(onRefreshFromPortal).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /copy client link/i }));
    expect(onCopyLink).toHaveBeenCalledWith(expect.stringContaining('/?portal=br_test_99'));

    fireEvent.click(screen.getByRole('button', { name: /open client view/i }));
    expect(onOpenClientPreview).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByPlaceholderText(/whatsapp, email, or a crm/i), {
      target: { value: 'Need Razorpay or Stripe?' },
    });
    fireEvent.click(screen.getByRole('button', { name: /post to client/i }));
    await waitFor(() => {
      expect(onPostDeveloperQuestion).toHaveBeenCalledWith('Need Razorpay or Stripe?', 'high', null);
    });

    fireEvent.change(screen.getByPlaceholderText(/write a clarification message to the client/i), {
      target: { value: 'Please review the menu section.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^send$/i }));
    await waitFor(() => {
      expect(onSendDeveloperMessage).toHaveBeenCalledWith('Please review the menu section.');
    });
  });

  it('ReviewSidebar supports tab keyboard navigation, verified quote highlight click, and copy', () => {
    const sample = createBakerySampleAnalysis();
    const onSelectView = vi.fn();
    const onHighlightClick = vi.fn();
    const onCopyClientQuestions = vi.fn();

    render(
      <ReviewSidebar
        analysis={sample}
        activeView="overview"
        activePointId={null}
        onSelectView={onSelectView}
        onHighlightClick={onHighlightClick}
        onCopyClientQuestions={onCopyClientQuestions}
      />
    );

    const tablist = screen.getByRole('tablist', { name: /workspace sections/i });
    fireEvent.keyDown(tablist, { key: 'ArrowDown' });
    expect(onSelectView).toHaveBeenCalledWith('confirmed');

    fireEvent.keyDown(tablist, { key: 'End' });
    expect(onSelectView).toHaveBeenCalledWith('portal');

    fireEvent.click(screen.getByText('website for my bakery in Coimbatore'));
    expect(onHighlightClick).toHaveBeenCalledWith('p1', 'confirmed');

    fireEvent.click(screen.getByRole('button', { name: /copy client questions/i }));
    expect(onCopyClientQuestions).toHaveBeenCalledTimes(1);
  });

  it('CustomSelect, ConfirmModal, and ErrorBoundary handle interactions and errors cleanly', () => {
    const onChange = vi.fn();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(
      <div>
        <CustomSelect
          value="pending"
          ariaLabel="Question status"
          options={[
            { value: 'pending', label: 'Pending', tone: 'pending' },
            { value: 'approved', label: 'Approved', tone: 'approved' },
          ]}
          onChange={onChange}
        />
        <ConfirmModal
          open={true}
          title="Clear draft?"
          description="This removes unsaved edits."
          confirmLabel="Confirm clear"
          onConfirm={onConfirm}
          onCancel={onCancel}
        />
      </div>
    );

    fireEvent.click(screen.getByRole('combobox', { name: /question status/i }));
    fireEvent.click(screen.getByRole('option', { name: /approved/i }));
    expect(onChange).toHaveBeenCalledWith('approved');

    fireEvent.click(screen.getByRole('button', { name: /confirm clear/i }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    function Bomb(): never {
      throw new Error('Boom');
    }
    render(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>
    );
    expect(screen.getByText('Something went wrong')).toBeTruthy();
    expect(screen.getByRole('button', { name: /reload workspace/i })).toBeTruthy();
    consoleSpy.mockRestore();
  });
});
