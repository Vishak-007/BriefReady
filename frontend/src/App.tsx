import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Cloud,
  Copy,
  FileDown,
  FolderOpen,
  Hourglass,
  LogIn,
  LogOut,
  RotateCcw,
  User as UserIcon,
} from 'lucide-react';
import { AuthGateScreen, type AuthMode, type MockAuthUser } from './components/AuthGateScreen';
import { ClientPortalPage } from './components/ClientPortalPage';
import { ConfirmModal } from './components/ConfirmModal';
import { DeliverablesView } from './components/DeliverablesView';
import { IntakeScreen } from './components/IntakeScreen';
import { OverviewView } from './components/OverviewView';
import { PointsView } from './components/PointsView';
import { PortalView } from './components/PortalView';
import { QuestionsView } from './components/QuestionsView';
import { ReviewSidebar } from './components/ReviewSidebar';
import { SavedBriefsDrawer } from './components/SavedBriefsDrawer';
import { createBakerySampleAnalysis } from './data/samples';
import { useAmbientEffects } from './hooks/useAmbientEffects';
import {
  clearLocalDraft,
  clearTemporaryWorkspace,
  isTemporaryWorkspaceActive,
  loadLocalDraft,
  loadMockAuthSession,
  loadTemporaryDraft,
  lookupMockProfileName,
  saveMockAuthSession,
  usePersistDraft,
} from './hooks/useBriefDraft';
import { analyseClientRequest, runTrustRulesAnalysis } from './services/analyseApi';
import {
  auth,
  deleteBriefFromCloud,
  listUserBriefs,
  saveBriefToCloud,
  signInWithGoogle,
  signOutUser,
} from './services/firebase';
import { generateRequirementsPdf } from './services/pdfExport';
import {
  fetchPortalSession,
  postDeveloperQuestion,
  postPortalMessage,
  syncPortalSession,
  type PortalSessionDto,
} from './services/portalApi';
import type {
  BriefAnalysis,
  QuestionPriority,
  QuestionStatus,
  RequirementLabel,
  SavedBriefSummary,
  WorkspaceView,
} from './types/brief';
import {
  buildClientClarificationMarkdown,
  computeReadinessScore,
  formatFullBriefText,
  formatQuestionsForClient,
  getPrioritizedQuestions,
} from './utils/briefUtils';

function getInitialPortalIdFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const portal = params.get('portal');
    return portal && /^[a-zA-Z0-9_-]{3,80}$/.test(portal) ? portal : null;
  } catch {
    return null;
  }
}

function mergePortalIntoAnalysis(prev: BriefAnalysis, session: PortalSessionDto): BriefAnalysis {
  return {
    ...prev,
    portalId: session.id,
    points: session.points,
    questions: session.questions,
    checklist: session.checklist,
    messages: session.messages,
    clientRating: session.clientRating,
    clientConfirmedAt: session.clientConfirmedAt,
  };
}

export default function App() {
  // A temporary workspace started in this tab survives a refresh; otherwise load the device's saved draft.
  const startedTemporary = useMemo(() => isTemporaryWorkspaceActive(), []);
  const initialDraft = useMemo(
    () => (startedTemporary ? loadTemporaryDraft() : loadLocalDraft()),
    [startedTemporary]
  );
  const [isTemporary, setIsTemporary] = useState(startedTemporary);
  const [confirmExitTemporaryOpen, setConfirmExitTemporaryOpen] = useState(false);
  const [sharedPortalId, setSharedPortalId] = useState<string | null>(() =>
    getInitialPortalIdFromUrl()
  );

  const [requestText, setRequestText] = useState(initialDraft.requestText);
  const [analysis, setAnalysis] = useState<BriefAnalysis | null>(initialDraft.analysis);
  const [hasEdits, setHasEdits] = useState(initialDraft.hasEdits);
  const [activeView, setActiveView] = useState<WorkspaceView>('overview');
  const [activePointId, setActivePointId] = useState<string | null>(null);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);

  const [isAnalysing, setIsAnalysing] = useState(false);
  const [isRunningTrust, setIsRunningTrust] = useState(false);
  const [isSyncingPortal, setIsSyncingPortal] = useState(false);
  const [analyseError, setAnalyseError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [mockUser, setMockUser] = useState<MockAuthUser | null>(() => loadMockAuthSession());
  const [guestEntered, setGuestEntered] = useState<boolean>(
    () => Boolean(loadMockAuthSession()) || startedTemporary
  );
  const [authGateOpen, setAuthGateOpen] = useState(false);
  const [savedBriefs, setSavedBriefs] = useState<SavedBriefSummary[]>([]);
  const [loadingBriefs, setLoadingBriefs] = useState(false);
  const [savingToCloud, setSavingToCloud] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const toastTimerRef = useRef<number | null>(null);
  const spotlightRef = useRef<HTMLDivElement>(null);
  const handsBackdropRef = useRef<HTMLDivElement>(null);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 2600);
  }, []);

  useAmbientEffects(spotlightRef, handsBackdropRef);
  usePersistDraft(requestText, analysis, hasEdits, isTemporary);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const refreshSavedBriefs = useCallback(async () => {
    if (!auth.currentUser) {
      setSavedBriefs([]);
      return;
    }
    setLoadingBriefs(true);
    try {
      const list = await listUserBriefs();
      setSavedBriefs(list);
    } catch (err) {
      console.error(err);
      showToast('Could not load saved briefs.');
    } finally {
      setLoadingBriefs(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (authReady && user) {
      void refreshSavedBriefs();
    } else if (authReady && !user) {
      setSavedBriefs([]);
    }
  }, [authReady, user, refreshSavedBriefs]);

  const liveReadinessScore = useMemo(() => {
    if (!analysis) return 0;
    return computeReadinessScore(analysis, hasEdits);
  }, [analysis, hasEdits]);

  const activeSessionUser = useMemo(() => {
    if (user) {
      return {
        name: user.displayName || user.email?.split('@')[0] || 'Member',
        email: user.email || '',
      };
    }
    return mockUser;
  }, [user, mockUser]);

  const showAuthGate = !sharedPortalId && (authGateOpen || (!activeSessionUser && !guestEntered));
  const isReviewMode = !sharedPortalId && !showAuthGate && Boolean(analysis);

  const handleRefreshTrust = useCallback(
    async (target?: BriefAnalysis) => {
      const current = target ?? analysis;
      if (!current) return;
      setIsRunningTrust(true);
      try {
        const trust = await runTrustRulesAnalysis(current);
        setAnalysis((prev) => (prev ? { ...prev, trust } : prev));
        showToast('Trust & Rules diagnostics updated');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Trust check failed');
      } finally {
        setIsRunningTrust(false);
      }
    },
    [analysis, showToast]
  );

  const handleAnalyse = async () => {
    const trimmed = requestText.trim();
    if (!trimmed || isAnalysing) return;

    setAnalyseError(null);
    setIsAnalysing(true);

    try {
      const result = await analyseClientRequest(trimmed);
      setAnalysis(result);
      setHasEdits(false);
      setActiveView('overview');
      setActivePointId(null);
      setSelectedQuestionIds([]);
      showToast('Client brief analysed with verified quotes & Trust checks');
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to analyse request. Please try again.';
      setAnalyseError(message);
    } finally {
      setIsAnalysing(false);
    }
  };

  const handleOpenInstantDemo = () => {
    const demo = createBakerySampleAnalysis();
    setRequestText(demo.request_text);
    setAnalysis(demo);
    setHasEdits(false);
    setActiveView('overview');
    setActivePointId(null);
    setSelectedQuestionIds([]);
    setAnalyseError(null);
    showToast('Loaded Coimbatore bakery sample workspace');
    void handleRefreshTrust(demo);
  };

  const updateAnalysis = useCallback((updater: (prev: BriefAnalysis) => BriefAnalysis) => {
    setAnalysis((prev) => (prev ? updater(prev) : prev));
    setHasEdits(true);
  }, []);

  const handleHighlightClick = (pointId: string, label: RequirementLabel) => {
    setActivePointId(pointId);
    setActiveView(label);
    window.setTimeout(() => {
      const card = document.getElementById(`point-card-${pointId}`);
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const handleCardClick = (pointId: string) => {
    setActivePointId(pointId);
    const hl = document.querySelector(`.quote-hl[data-point-id="${pointId}"]`);
    if (hl) hl.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleChangePointLabel = (pointId: string, nextLabel: RequirementLabel) => {
    updateAnalysis((prev) => ({
      ...prev,
      points: prev.points.map((pt) => (pt.id === pointId ? { ...pt, label: nextLabel } : pt)),
    }));
    setActiveView((prevView) => (prevView === 'portal' ? 'portal' : nextLabel));
  };

  const handleEditPointText = (pointId: string, text: string) => {
    updateAnalysis((prev) => ({
      ...prev,
      points: prev.points.map((pt) => (pt.id === pointId ? { ...pt, text } : pt)),
    }));
  };

  const handleDeletePoint = (pointId: string) => {
    updateAnalysis((prev) => ({
      ...prev,
      points: prev.points.filter((pt) => pt.id !== pointId),
    }));
    if (activePointId === pointId) setActivePointId(null);
  };

  const handleAddPoint = (label: RequirementLabel, category: string, text: string) => {
    updateAnalysis((prev) => ({
      ...prev,
      points: [
        ...prev.points,
        {
          id: `user-pt-${Date.now()}`,
          category,
          text,
          label,
          quote: null,
          start: null,
          end: null,
          userAdded: true,
        },
      ],
    }));
    setActiveView(label);
    showToast('Requirement added');
  };

  const handleToggleDeliverable = (id: string, done: boolean) => {
    updateAnalysis((prev) => ({
      ...prev,
      checklist: prev.checklist.map((item) => (item.id === id ? { ...item, done } : item)),
    }));
  };

  const handleEditBriefSection = (index: number, content: string) => {
    updateAnalysis((prev) =>
      prev.brief
        ? {
            ...prev,
            brief: {
              ...prev.brief,
              sections: prev.brief.sections.map((section, i) => (i === index ? { ...section, content } : section)),
            },
          }
        : prev
    );
  };

  const handleEditDeliverableText = (id: string, text: string) => {
    updateAnalysis((prev) => ({
      ...prev,
      checklist: prev.checklist.map((item) => (item.id === id ? { ...item, text } : item)),
    }));
  };

  const handleDeleteDeliverable = (id: string) => {
    updateAnalysis((prev) => ({
      ...prev,
      checklist: prev.checklist.filter((item) => item.id !== id),
    }));
  };

  const handleAddDeliverable = (text: string) => {
    updateAnalysis((prev) => ({
      ...prev,
      checklist: [...prev.checklist, { id: `chk-${Date.now()}`, text, done: false }],
    }));
    showToast('Deliverable added');
  };

  const handleToggleSelectQuestion = (id: string) => {
    setSelectedQuestionIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAllQuestions = () => {
    if (!analysis) return;
    const allIds = analysis.questions.map((q) => q.id);
    const allSelected = allIds.length > 0 && allIds.every((id) => selectedQuestionIds.includes(id));
    setSelectedQuestionIds(allSelected ? [] : allIds);
  };

  const handleChangeQuestionStatus = (id: string, status: QuestionStatus) => {
    updateAnalysis((prev) => ({
      ...prev,
      questions: prev.questions.map((q) => (q.id === id ? { ...q, status } : q)),
    }));
  };

  const handleEditQuestionText = (id: string, text: string) => {
    updateAnalysis((prev) => ({
      ...prev,
      questions: prev.questions.map((q) => (q.id === id ? { ...q, text } : q)),
    }));
  };

  const handleAddDeveloperQuestion = (
    text: string,
    priority: QuestionPriority,
    pointId: string | null = null
  ) => {
    const trimmed = text.trim();
    if (!trimmed || !analysis) return;
    const duplicate = analysis.questions.some(
      (q) => q.text.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      showToast('That question is already in your list');
      return;
    }

    const newQ = {
      id: `dev-q-${Date.now()}`,
      point_id: pointId,
      text: trimmed,
      priority,
      status: 'pending' as const,
      author: 'developer' as const,
    };

    updateAnalysis((prev) => ({
      ...prev,
      questions: [...prev.questions, newQ],
    }));
    showToast('Developer question added');
  };

  // Client Portal synchronization & communication handlers
  const handleSyncPortal = async (): Promise<string | null> => {
    if (!analysis) return null;
    // Sharing a portal stores the brief on the server, so it is not available in a temporary workspace.
    if (isTemporary) {
      showToast('Sign in to share a client portal. Temporary workspaces are not stored.');
      return null;
    }
    setIsSyncingPortal(true);
    try {
      const session = await syncPortalSession(analysis, liveReadinessScore);
      setAnalysis((prev) => (prev ? mergePortalIntoAnalysis(prev, session) : prev));
      showToast('Client portal synced');
      return session.id;
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not sync portal');
      return null;
    } finally {
      setIsSyncingPortal(false);
    }
  };

  const handleRefreshFromPortal = async () => {
    if (!analysis?.portalId) return;
    setIsSyncingPortal(true);
    try {
      const session = await fetchPortalSession(analysis.portalId);
      setAnalysis((prev) => (prev ? mergePortalIntoAnalysis(prev, session) : prev));
      setHasEdits(true);
      showToast('Synced latest client answers & rating');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not refresh portal');
    } finally {
      setIsSyncingPortal(false);
    }
  };

  const handleOpenClientPreview = async () => {
    const id = analysis?.portalId ?? (await handleSyncPortal());
    if (!id) return;
    setSharedPortalId(id);
  };

  const handlePostDeveloperQuestionToPortal = async (
    text: string,
    priority: QuestionPriority,
    pointId: string | null
  ) => {
    if (!analysis) return;
    const id = analysis.portalId ?? (await handleSyncPortal());
    if (!id) return;

    const { session } = await postDeveloperQuestion(id, {
      text,
      priority,
      point_id: pointId,
      senderName: activeSessionUser?.name || 'Developer',
    });
    setAnalysis((prev) => (prev ? mergePortalIntoAnalysis(prev, session) : prev));
    setHasEdits(true);
    showToast('Developer question posted to Client Portal');
  };

  const handleSendDeveloperMessage = async (text: string) => {
    if (!analysis) return;
    const id = analysis.portalId ?? (await handleSyncPortal());
    if (!id) return;

    const { session } = await postPortalMessage(id, {
      sender: 'developer',
      senderName: activeSessionUser?.name || 'Developer',
      text,
    });
    setAnalysis((prev) => (prev ? mergePortalIntoAnalysis(prev, session) : prev));
    showToast('Message sent to client portal');
  };

  const copyTextToClipboard = async (text: string, successMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg);
    } catch {
      showToast('Clipboard access unavailable in this browser context.');
    }
  };

  const handleCopyAllQuestions = () => {
    if (!analysis || analysis.questions.length === 0) {
      showToast('No client questions to copy');
      return;
    }
    const sorted = getPrioritizedQuestions(analysis.questions).map(({ question }) => question);
    void copyTextToClipboard(formatQuestionsForClient(sorted), 'All client questions copied');
  };

  const handleCopySelectedQuestions = () => {
    if (!analysis) return;
    const selectedSet = new Set(selectedQuestionIds);
    const selected = getPrioritizedQuestions(analysis.questions)
      .map(({ question }) => question)
      .filter((question) => selectedSet.has(question.id));
    if (selected.length === 0) return;
    void copyTextToClipboard(
      formatQuestionsForClient(selected),
      `${selected.length} selected question${selected.length === 1 ? '' : 's'} copied`
    );
  };

  const handleCopyFullBrief = () => {
    if (!analysis) return;
    const text = formatFullBriefText(analysis, liveReadinessScore);
    void copyTextToClipboard(text, 'Full edited brief copied to clipboard');
  };

  const handleDownloadMarkdown = () => {
    if (!analysis) return;
    const md = buildClientClarificationMarkdown(analysis, liveReadinessScore, selectedQuestionIds);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'BriefReady-Client-Clarification.md';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Clarification brief (.md) downloaded');
  };

  const handleDownloadPdf = () => {
    if (!analysis) return;
    if (liveReadinessScore < 100) {
      showToast('Resolve all unclear, missing, and open questions to reach 100/100');
      return;
    }
    generateRequirementsPdf(analysis, liveReadinessScore);
    showToast('Verified Requirements PDF downloaded');
  };

  const clearSessionNow = () => {
    setAnalysis(null);
    setHasEdits(false);
    setActiveView('overview');
    setActivePointId(null);
    setSelectedQuestionIds([]);
    setRequestText('');
    setAnalyseError(null);
    setConfirmClearOpen(false);
    // In a temporary workspace only this tab's space is emptied (the persist hook does that);
    // the device's saved draft belongs to the signed-in workspace and is left alone.
    if (!isTemporary) clearLocalDraft();
    showToast('Session cleared');
  };

  const handleRequestNewBrief = () => {
    if (hasEdits) {
      setConfirmClearOpen(true);
    } else {
      clearSessionNow();
    }
  };

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
      setAuthGateOpen(false);
      showToast('Signed in — cloud persistence enabled');
    } catch (error) {
      console.error(error);
      showToast('Sign-in was cancelled or blocked');
    }
  };

  const handleMockAuthSuccess = (nextUser: MockAuthUser, mode: AuthMode) => {
    const carriedOverWork = isTemporary && Boolean(analysis || requestText.trim());
    if (isTemporary) {
      // Signing in from a temporary workspace keeps the current work; from now on it is a normal draft.
      setIsTemporary(false);
      clearTemporaryWorkspace();
    }
    setMockUser(nextUser);
    saveMockAuthSession(nextUser);
    setGuestEntered(true);
    setAuthGateOpen(false);
    showToast(
      carriedOverWork
        ? 'Signed in — your temporary work is kept and can now be saved'
        : mode === 'signup'
          ? 'Account created — welcome to BriefReady'
          : 'Signed in to BriefReady'
    );
  };

  /** Opens a temporary workspace: no sign-in, nothing stored, gone when the tab closes. */
  const handleStartTemporaryWorkspace = () => {
    if (!isTemporary) {
      // Start empty, without touching the device's saved draft.
      setRequestText('');
      setAnalysis(null);
      setHasEdits(false);
      setActiveView('overview');
      setActivePointId(null);
      setSelectedQuestionIds([]);
      setAnalyseError(null);
      setIsTemporary(true);
      showToast('Temporary workspace — nothing will be saved');
    }
    setGuestEntered(true);
    setAuthGateOpen(false);
  };

  /** Discards the temporary workspace and returns to the sign-in screen. */
  const exitTemporaryWorkspaceNow = () => {
    clearTemporaryWorkspace();
    const saved = loadLocalDraft();
    setRequestText(saved.requestText);
    setAnalysis(saved.analysis);
    setHasEdits(saved.hasEdits);
    setActiveView('overview');
    setActivePointId(null);
    setSelectedQuestionIds([]);
    setAnalyseError(null);
    setIsTemporary(false);
    setGuestEntered(false);
    setAuthGateOpen(false);
    setConfirmExitTemporaryOpen(false);
    showToast('Temporary workspace discarded');
  };

  const handleExitTemporaryWorkspace = () => {
    if (analysis || requestText.trim()) {
      setConfirmExitTemporaryOpen(true);
    } else {
      exitTemporaryWorkspaceNow();
    }
  };

  const handleSignOut = async () => {
    setMockUser(null);
    saveMockAuthSession(null);
    setGuestEntered(false);
    setAuthGateOpen(false);
    if (user) {
      try {
        await signOutUser();
      } catch (error) {
        console.error(error);
      }
    }
    showToast('Signed out');
  };

  const handleSaveToCloud = async () => {
    if (!analysis) return;
    if (isTemporary) {
      showToast('Sign in to save. Temporary workspaces are not stored.');
      return;
    }
    if (!user) {
      await handleSignIn();
      if (!auth.currentUser) return;
    }
    setSavingToCloud(true);
    try {
      const savedId = await saveBriefToCloud(analysis, liveReadinessScore, hasEdits);
      setAnalysis((prev) => (prev ? { ...prev, id: savedId } : prev));
      await refreshSavedBriefs();
      showToast('Brief saved to cloud');
    } catch (error) {
      console.error(error);
      showToast('Could not save brief. Please try again.');
    } finally {
      setSavingToCloud(false);
    }
  };

  const handleLoadSavedBrief = (summary: SavedBriefSummary) => {
    setRequestText(summary.analysis.request_text);
    setAnalysis(summary.analysis);
    setHasEdits(summary.hasEdits);
    setActiveView('overview');
    setActivePointId(null);
    setSelectedQuestionIds([]);
    setAnalyseError(null);
    showToast(`Opened “${summary.title}”`);
  };

  const handleDeleteSavedBrief = async (briefId: string) => {
    try {
      await deleteBriefFromCloud(briefId);
      setSavedBriefs((prev) => prev.filter((item) => item.id !== briefId));
      if (analysis?.id === briefId) {
        setAnalysis((prev) => (prev ? { ...prev, id: undefined } : prev));
      }
      showToast('Saved brief removed');
    } catch (error) {
      console.error(error);
      showToast('Could not delete brief');
    }
  };

  return (
    <div className={`min-h-screen relative ${isReviewMode ? 'review-mode' : ''}`}>
      <div className="bg-scene" aria-hidden="true">
        <div className="bg-fabric-field" />
        <div ref={handsBackdropRef} className="bg-wireframe-hands" />
        <div className="bg-wireframe-grid" />
      </div>
      <div ref={spotlightRef} className="cursor-spotlight" aria-hidden="true" />

      <header className="sticky top-0 z-30 bg-[#F3DCE6]/72 backdrop-blur-xl border-b border-[#CFA6B8]/55">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => {
              if (sharedPortalId) {
                setSharedPortalId(null);
                if (window.location.search.includes('portal=')) {
                  window.history.replaceState({}, '', window.location.pathname);
                }
              } else if (isReviewMode) {
                setActiveView('overview');
              }
            }}
            className="font-display text-xl font-semibold tracking-tight text-[#2A1C23] whitespace-nowrap shrink-0 cursor-pointer"
          >
            BriefReady
          </button>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#5E4853]"
          >
            {sharedPortalId ? (
              <span className="text-xs font-semibold text-[#7C3A58] whitespace-nowrap">
                Client Review &amp; Clarification Portal
              </span>
            ) : isReviewMode ? (
              <>
                <button
                  type="button"
                  onClick={() => setActiveView('overview')}
                  className={`hover:text-[#2A1C23] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeView === 'overview' ? 'text-[#7C3A58] font-semibold' : ''
                  }`}
                >
                  Overview
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('confirmed')}
                  className={`hover:text-[#2A1C23] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    ['confirmed', 'unclear', 'missing'].includes(activeView)
                      ? 'text-[#7C3A58] font-semibold'
                      : ''
                  }`}
                >
                  Requirements
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('deliverables')}
                  className={`hover:text-[#2A1C23] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeView === 'deliverables' ? 'text-[#7C3A58] font-semibold' : ''
                  }`}
                >
                  Deliverables
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('questions')}
                  className={`hover:text-[#2A1C23] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeView === 'questions' ? 'text-[#7C3A58] font-semibold' : ''
                  }`}
                >
                  Questions
                </button>
                {!isTemporary && (
                  <button
                    type="button"
                    onClick={() => setActiveView('portal')}
                    className={`hover:text-[#2A1C23] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activeView === 'portal' ? 'text-[#7C3A58] font-semibold' : ''
                    }`}
                  >
                    Client Portal
                  </button>
                )}
              </>
            ) : (
              <span className="text-xs text-[#5E4853] whitespace-nowrap">
                Client Scope &amp; Requirements Workspace
              </span>
            )}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {!sharedPortalId && activeSessionUser ? (
              <>
                {user && (
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-[#2A1C23] bg-white/80 hover:bg-white border border-[#CFA6B8]/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-[#7C3A58]" aria-hidden="true" />
                    Saved ({savedBriefs.length})
                  </button>
                )}
                <div
                  title={
                    activeSessionUser.email
                      ? `${activeSessionUser.name} (${activeSessionUser.email})`
                      : activeSessionUser.name
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-[#2A1C23] bg-white/85 border border-[#CFA6B8]/70 max-w-[180px] sm:max-w-[230px]"
                >
                  <UserIcon className="w-3.5 h-3.5 text-[#6B2146] shrink-0" aria-hidden="true" />
                  <span className="truncate">{activeSessionUser.name}</span>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-[#5E4853] hover:text-[#2A1C23] hover:bg-white/65 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign out
                </button>
              </>
            ) : !sharedPortalId && !showAuthGate && isTemporary ? (
              <>
                <span
                  title="Nothing in this workspace is saved. It disappears when you close this tab."
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-amber-900 bg-amber-50/90 border border-amber-300/80 whitespace-nowrap shrink-0"
                >
                  <Hourglass className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Temporary workspace · not saved</span>
                  <span className="sm:hidden">Temporary</span>
                </span>
                <button
                  type="button"
                  onClick={() => setAuthGateOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-[#7C3A58] hover:bg-[#642B45] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign in to keep work
                </button>
                <button
                  type="button"
                  onClick={handleExitTemporaryWorkspace}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-[#5E4853] hover:text-[#2A1C23] hover:bg-white/65 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Exit
                </button>
              </>
            ) : !sharedPortalId && !showAuthGate ? (
              <button
                type="button"
                onClick={() => setAuthGateOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-[#7C3A58] hover:bg-[#642B45] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                Sign in to save
              </button>
            ) : null}
          </div>
        </div>
      </header>

      <main className="relative z-10 max-w-[1440px] mx-auto px-4 sm:px-8 pt-6 pb-16">
        <div
          key={sharedPortalId ? 'client-portal' : showAuthGate ? 'auth' : !analysis ? 'intake' : 'review'}
          className="workspace-view-enter"
        >
          {sharedPortalId ? (
            <ClientPortalPage
              portalId={sharedPortalId}
              onExitToDeveloper={
                analysis
                  ? () => {
                      setSharedPortalId(null);
                      if (window.location.search.includes('portal=')) {
                        window.history.replaceState({}, '', window.location.pathname);
                      }
                      setActiveView('portal');
                    }
                  : undefined
              }
              onSessionUpdated={(session) => {
                setAnalysis((prev) =>
                  prev && prev.portalId === session.id ? mergePortalIntoAnalysis(prev, session) : prev
                );
                setHasEdits(true);
              }}
            />
          ) : showAuthGate ? (
            <AuthGateScreen
              lookupNameByEmail={lookupMockProfileName}
              onAuthSuccess={handleMockAuthSuccess}
              onStartTemporaryWorkspace={handleStartTemporaryWorkspace}
              isTemporaryWorkspaceOpen={isTemporary}
            />
          ) : !analysis ? (
            <IntakeScreen
              requestText={requestText}
              onChangeText={setRequestText}
              onAnalyse={handleAnalyse}
              onOpenInstantDemo={handleOpenInstantDemo}
              isAnalysing={isAnalysing}
              error={analyseError}
              savedBriefs={savedBriefs}
              onLoadSavedBrief={handleLoadSavedBrief}
              isSignedIn={Boolean(user)}
            />
          ) : (
            <div className="flex flex-col gap-5">
              <div className="rose-glass rounded-2xl px-4 sm:px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-4 min-w-0">
                  <input
                    type="text"
                    value={analysis.title}
                    onChange={(e) =>
                      updateAnalysis((prev) => ({ ...prev, title: e.target.value }))
                    }
                    maxLength={140}
                    aria-label="Brief title"
                    className="font-display text-lg font-semibold text-[#2A1C23] bg-transparent rounded-lg px-2 py-0.5 -mx-2 min-w-[180px] max-w-full focus:bg-white/90 focus:outline-none focus:ring-1 focus:ring-[#7C3A58]/50"
                  />

                  <div
                    role="status"
                    aria-live="polite"
                    className="flex items-center gap-3 px-3 py-1.5 rounded-xl bg-white/80 border border-[#CFA6B8]/55 shrink-0"
                  >
                    <span className="font-mono-num text-xs font-semibold text-[#2A1C23]">
                      Readiness {liveReadinessScore}/100
                    </span>
                    <div
                      className="w-20 h-1.5 rounded-full bg-[#F3DCE6] overflow-hidden"
                      aria-hidden="true"
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          liveReadinessScore === 100 ? 'bg-emerald-500' : 'bg-[#7C3A58]'
                        }`}
                        style={{ width: `${liveReadinessScore}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!isTemporary && (
                    <button
                      type="button"
                      onClick={handleSaveToCloud}
                      disabled={savingToCloud}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white/90 hover:bg-[#F3DCE6]/70 text-[#2A1C23] border border-[#CFA6B8]/75 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <Cloud className="w-3.5 h-3.5 text-[#7C3A58]" aria-hidden="true" />
                      {savingToCloud ? 'Saving…' : analysis.id ? 'Update saved' : 'Save brief'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleCopyFullBrief}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white/90 hover:bg-[#F3DCE6]/70 text-[#2A1C23] border border-[#CFA6B8]/75 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 text-[#7C3A58]" aria-hidden="true" />
                    Copy full brief
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadPdf}
                    disabled={liveReadinessScore < 100}
                    title={
                      liveReadinessScore === 100
                        ? 'Download verified Requirements PDF'
                        : 'Reach 100/100 readiness to export the verified Requirements PDF'
                    }
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      liveReadinessScore === 100
                        ? 'bg-[#7C3A58] hover:bg-[#642B45] text-white cursor-pointer shadow-[0_4px_14px_rgba(124,58,88,0.22)]'
                        : 'bg-[#F3DCE6]/70 text-[#7A636E] border border-[#CFA6B8]/55 cursor-not-allowed'
                    }`}
                  >
                    <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                    {liveReadinessScore === 100 ? 'Requirements PDF' : 'PDF at 100'}
                  </button>

                  <button
                    type="button"
                    onClick={handleRequestNewBrief}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#5E4853] hover:text-[#2A1C23] bg-transparent hover:bg-white/65 border border-transparent hover:border-[#CFA6B8]/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    New request
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] xl:grid-cols-[390px_minmax(0,1fr)] gap-6 items-start">
                <ReviewSidebar
                  analysis={analysis}
                  activeView={activeView}
                  activePointId={activePointId}
                  onSelectView={setActiveView}
                  onHighlightClick={handleHighlightClick}
                  onCopyClientQuestions={handleCopyAllQuestions}
                />
            {/* Split-Screen Review Workspace */}
            <div className="grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] xl:grid-cols-[390px_minmax(0,1fr)] gap-6 items-start">
              <ReviewSidebar
                analysis={analysis}
                activeView={activeView}
                activePointId={activePointId}
                onSelectView={setActiveView}
                onHighlightClick={handleHighlightClick}
                onCopyClientQuestions={handleCopyAllQuestions}
              />

              <div key={activeView} className="min-w-0 workspace-view-enter">
                {activeView === 'overview' && (
                  <OverviewView
                    analysis={analysis}
                    liveScore={liveReadinessScore}
                    onSelectView={setActiveView}
                    onToggleDeliverable={handleToggleDeliverable}
                    onDownloadPdf={handleDownloadPdf}
                    onEditBriefSection={handleEditBriefSection}
                  />
                )}

                {(activeView === 'confirmed' ||
                  activeView === 'unclear' ||
                  activeView === 'missing') && (
                  <PointsView
                    analysis={analysis}
                    currentLabel={activeView}
                    activePointId={activePointId}
                    onCardClick={handleCardClick}
                    onChangeLabel={handleChangePointLabel}
                    onEditText={handleEditPointText}
                    onDeletePoint={handleDeletePoint}
                    onAddPoint={handleAddPoint}
                  />
                )}

                {activeView === 'deliverables' && (
                  <DeliverablesView
                    checklist={analysis.checklist}
                    onToggleDone={handleToggleDeliverable}
                    onEditText={handleEditDeliverableText}
                    onDelete={handleDeleteDeliverable}
                    onAdd={handleAddDeliverable}
                  />
                )}

                <div key={activeView} className="min-w-0 workspace-view-enter">
                  {activeView === 'overview' && (
                    <OverviewView
                      analysis={analysis}
                      liveScore={liveReadinessScore}
                      isRunningTrust={isRunningTrust}
                      onSelectView={setActiveView}
                      onToggleDeliverable={handleToggleDeliverable}
                      onDownloadPdf={handleDownloadPdf}
                      onRefreshTrust={() => void handleRefreshTrust()}
                      onAddQuestionFromTrust={(text, priority) =>
                        handleAddDeveloperQuestion(text, priority)
                      }
                    />
                  )}

                  {(activeView === 'confirmed' ||
                    activeView === 'unclear' ||
                    activeView === 'missing') && (
                    <PointsView
                      analysis={analysis}
                      currentLabel={activeView}
                      activePointId={activePointId}
                      onCardClick={handleCardClick}
                      onChangeLabel={handleChangePointLabel}
                      onEditText={handleEditPointText}
                      onDeletePoint={handleDeletePoint}
                      onAddPoint={handleAddPoint}
                    />
                  )}

                  {activeView === 'deliverables' && (
                    <DeliverablesView
                      checklist={analysis.checklist}
                      onToggleDone={handleToggleDeliverable}
                      onEditText={handleEditDeliverableText}
                      onDelete={handleDeleteDeliverable}
                      onAdd={handleAddDeliverable}
                    />
                  )}

                  {activeView === 'questions' && (
                    <QuestionsView
                      questions={analysis.questions}
                      selectedIds={selectedQuestionIds}
                      onToggleSelect={handleToggleSelectQuestion}
                      onToggleSelectAll={handleToggleSelectAllQuestions}
                      onChangeStatus={handleChangeQuestionStatus}
                      onEditText={handleEditQuestionText}
                      onAddDeveloperQuestion={(text, priority) =>
                        handleAddDeveloperQuestion(text, priority)
                      }
                      onCopySelected={handleCopySelectedQuestions}
                      onCopyAll={handleCopyAllQuestions}
                      onDownloadMarkdown={handleDownloadMarkdown}
                    />
                  )}

                  {activeView === 'portal' && (
                    <PortalView
                      analysis={analysis}
                      liveScore={liveReadinessScore}
                      isSyncingPortal={isSyncingPortal}
                      onSyncPortal={handleSyncPortal}
                      onRefreshFromPortal={handleRefreshFromPortal}
                      onOpenClientPreview={handleOpenClientPreview}
                      onPostDeveloperQuestion={handlePostDeveloperQuestionToPortal}
                      onSendDeveloperMessage={handleSendDeveloperMessage}
                      onChangePointLabel={handleChangePointLabel}
                      onChangeQuestionStatus={handleChangeQuestionStatus}
                      onToggleDeliverable={handleToggleDeliverable}
                      onDownloadPdf={handleDownloadPdf}
                      onCopyLink={(url) => void copyTextToClipboard(url, 'Client portal link copied')}
                    />
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      <ConfirmModal
        open={confirmClearOpen}
        title="Start a new request?"
        description="You have edits in this workspace session. Starting a new request will clear the current draft from this screen."
        confirmLabel="Clear & start new"
        onConfirm={clearSessionNow}
        onCancel={() => setConfirmClearOpen(false)}
      />

      <SavedBriefsDrawer
        open={drawerOpen}
        briefs={savedBriefs}
        activeBriefId={analysis?.id}
        loading={loadingBriefs}
        onClose={() => setDrawerOpen(false)}
        onSelect={handleLoadSavedBrief}
        onDelete={handleDeleteSavedBrief}
      />

      <div
        role="status"
        aria-live="polite"
        className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-[#2A1C23] text-[#FBF6F8] text-xs font-medium shadow-xl transition-all duration-200 pointer-events-none ${
          toastMessage ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'
        }`}
      >
        {toastMessage}
      </div>
    </div>
  );
}
