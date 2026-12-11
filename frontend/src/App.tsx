import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Cloud,
  Copy,
  FileDown,
  FolderOpen,
  LogIn,
  LogOut,
  RotateCcw,
  User as UserIcon,
} from 'lucide-react';
import { AuthGateScreen, type AuthMode, type MockAuthUser } from './components/AuthGateScreen';
import { ConfirmModal } from './components/ConfirmModal';
import { DeliverablesView } from './components/DeliverablesView';
import { IntakeScreen } from './components/IntakeScreen';
import { OverviewView } from './components/OverviewView';
import { PointsView } from './components/PointsView';
import { QuestionsView } from './components/QuestionsView';
import { ReviewSidebar } from './components/ReviewSidebar';
import { SavedBriefsDrawer } from './components/SavedBriefsDrawer';
import { createBakerySampleAnalysis } from './data/samples';
import { analyseClientRequest } from './services/analyseApi';
import {
  auth,
  deleteBriefFromCloud,
  listUserBriefs,
  saveBriefToCloud,
  signInWithGoogle,
  signOutUser,
} from './services/firebase';
import { generateRequirementsPdf } from './services/pdfExport';
import type {
  BriefAnalysis,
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

const DRAFT_STORAGE_KEY = 'briefready_draft_v1';
const MOCK_AUTH_STORAGE_KEY = 'briefready_mock_auth_v1';
const MOCK_PROFILES_STORAGE_KEY = 'briefready_mock_profiles_v1';

interface StoredDraft {
  requestText: string;
  analysis: BriefAnalysis | null;
  hasEdits: boolean;
}

function loadMockAuthSession(): MockAuthUser | null {
  try {
    const raw = window.sessionStorage.getItem(MOCK_AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MockAuthUser>;
    if (typeof parsed.email !== 'string' || !parsed.email.trim()) return null;
    return {
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : parsed.email.split('@')[0],
      email: parsed.email.trim(),
    };
  } catch {
    return null;
  }
}

function saveMockAuthSession(nextUser: MockAuthUser | null): void {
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

function lookupMockProfileName(email: string): string | undefined {
  try {
    const raw = window.sessionStorage.getItem(MOCK_PROFILES_STORAGE_KEY);
    if (!raw) return undefined;
    const profiles = JSON.parse(raw) as Record<string, string>;
    return profiles[email.toLowerCase()];
  } catch {
    return undefined;
  }
}

function loadLocalDraft(): StoredDraft {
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

export default function App() {
  const initialDraft = useMemo(() => loadLocalDraft(), []);

  const [requestText, setRequestText] = useState(initialDraft.requestText);
  const [analysis, setAnalysis] = useState<BriefAnalysis | null>(initialDraft.analysis);
  const [hasEdits, setHasEdits] = useState(initialDraft.hasEdits);
  const [activeView, setActiveView] = useState<WorkspaceView>('overview');
  const [activePointId, setActivePointId] = useState<string | null>(null);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);

  const [isAnalysing, setIsAnalysing] = useState(false);
  const [analyseError, setAnalyseError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  // Opt-in Firebase Auth & Cloud Persistence + Frontend Mock Auth Gate
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [mockUser, setMockUser] = useState<MockAuthUser | null>(() => loadMockAuthSession());
  const [guestEntered, setGuestEntered] = useState<boolean>(() => Boolean(loadMockAuthSession()));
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

  // Cursor ambient spotlight & gentle parallax on wireframe hands backdrop
  useEffect(() => {
    const handleMouseMove = (event: MouseEvent) => {
      if (spotlightRef.current) {
        spotlightRef.current.style.setProperty('--mouse-x', `${event.clientX}px`);
        spotlightRef.current.style.setProperty('--mouse-y', `${event.clientY}px`);
      }
      if (handsBackdropRef.current) {
        handsBackdropRef.current.style.setProperty(
          '--image-x',
          `${(event.clientX / window.innerWidth) * 100}%`
        );
        handsBackdropRef.current.style.setProperty(
          '--image-y',
          `${(event.clientY / window.innerHeight) * 100}%`
        );
      }
    };
    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, []);

  // Subtle button ripple matching the interactive prototype
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const handleButtonClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const button = target.closest('button');
      if (!button || button.disabled) return;
      // Skip invisible/menu option buttons or pure icon-only close buttons with tiny hitboxes if needed, or apply cleanly to all
      const bounds = button.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;

      const clickX = event.detail === 0 ? bounds.width / 2 : event.clientX - bounds.left;
      const clickY = event.detail === 0 ? bounds.height / 2 : event.clientY - bounds.top;
      const rippleSize = Math.ceil(
        Math.hypot(
          Math.max(clickX, bounds.width - clickX),
          Math.max(clickY, bounds.height - clickY)
        ) * 2
      );

      const clip = document.createElement('span');
      clip.className = 'button-ripple-clip';
      clip.style.left = `${bounds.left}px`;
      clip.style.top = `${bounds.top}px`;
      clip.style.width = `${bounds.width}px`;
      clip.style.height = `${bounds.height}px`;
      clip.style.borderRadius = getComputedStyle(button).borderRadius;

      const isPrimary =
        button.classList.contains('bg-[#7C3A58]') ||
        button.classList.contains('bg-[#6B2146]') ||
        button.classList.contains('text-white');
      const ripple = document.createElement('span');
      ripple.className = `button-ripple${isPrimary ? ' button-ripple-primary' : ''}`;
      ripple.style.width = `${rippleSize}px`;
      ripple.style.height = `${rippleSize}px`;
      ripple.style.left = `${clickX}px`;
      ripple.style.top = `${clickY}px`;

      clip.appendChild(ripple);
      document.body.appendChild(clip);
      ripple.addEventListener('animationend', () => clip.remove(), { once: true });
    };

    document.addEventListener('click', handleButtonClick, true);
    return () => document.removeEventListener('click', handleButtonClick, true);
  }, []);

  // Local draft persistence so guests never lose work on reload
  useEffect(() => {
    try {
      const payload: StoredDraft = { requestText, analysis, hasEdits };
      window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [requestText, analysis, hasEdits]);

  // Subscribe to Firebase Auth state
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

  const showAuthGate = authGateOpen || (!activeSessionUser && !guestEntered);
  const isReviewMode = !showAuthGate && Boolean(analysis);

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
      showToast('Client brief analysed with verified quotes');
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
    setActiveView(nextLabel);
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
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // Ignore
    }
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
    setMockUser(nextUser);
    saveMockAuthSession(nextUser);
    setGuestEntered(true);
    setAuthGateOpen(false);
    showToast(mode === 'signup' ? 'Account created — welcome to BriefReady' : 'Signed in to BriefReady');
  };

  const handleContinueAsGuest = () => {
    setGuestEntered(true);
    setAuthGateOpen(false);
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
      {/* Layered Dusty-Rose Fabric & Attached Wireframe Hands Backdrop */}
      <div className="bg-scene" aria-hidden="true">
        <div className="bg-fabric-field" />
        <div ref={handsBackdropRef} className="bg-wireframe-hands" />
        <div className="bg-wireframe-grid" />
      </div>
      <div ref={spotlightRef} className="cursor-spotlight" aria-hidden="true" />

      {/* Top Navigation Bar (Clean 3-Zone Contract) */}
      <header className="sticky top-0 z-30 bg-[#F3DCE6]/72 backdrop-blur-xl border-b border-[#CFA6B8]/55">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-6">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              if (isReviewMode) setActiveView('overview');
            }}
            className="font-display text-xl font-semibold tracking-tight text-[#2A1C23] whitespace-nowrap shrink-0 cursor-pointer"
          >
            BriefReady
          </button>

          {/* Zone 2: Clean Contextual Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#5E4853]"
          >
            {isReviewMode ? (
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
              </>
            ) : (
              <span className="text-xs text-[#5E4853] whitespace-nowrap">
                Client Scope &amp; Requirements Workspace
              </span>
            )}
          </nav>

          {/* Zone 3: Auth Status / Saved Briefs Action */}
          <div className="flex items-center gap-2.5 shrink-0">
            {activeSessionUser ? (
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
            ) : !showAuthGate ? (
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

      {/* Main Content */}
      <main className="relative z-10 max-w-[1440px] mx-auto px-4 sm:px-8 pt-6 pb-16">
        <div
          key={showAuthGate ? 'auth' : !analysis ? 'intake' : 'review'}
          className="workspace-view-enter"
        >
        {showAuthGate ? (
          <AuthGateScreen
            lookupNameByEmail={lookupMockProfileName}
            onAuthSuccess={handleMockAuthSuccess}
            onContinueAsGuest={handleContinueAsGuest}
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
            {/* Workspace Action Bar (Below Header) */}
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
                <button
                  type="button"
                  onClick={handleSaveToCloud}
                  disabled={savingToCloud}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white/90 hover:bg-[#F3DCE6]/70 text-[#2A1C23] border border-[#CFA6B8]/75 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Cloud className="w-3.5 h-3.5 text-[#7C3A58]" aria-hidden="true" />
                  {savingToCloud ? 'Saving…' : analysis.id ? 'Update saved' : 'Save brief'}
                </button>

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

                {activeView === 'questions' && (
                  <QuestionsView
                    questions={analysis.questions}
                    selectedIds={selectedQuestionIds}
                    onToggleSelect={handleToggleSelectQuestion}
                    onToggleSelectAll={handleToggleSelectAllQuestions}
                    onChangeStatus={handleChangeQuestionStatus}
                    onEditText={handleEditQuestionText}
                    onCopySelected={handleCopySelectedQuestions}
                    onCopyAll={handleCopyAllQuestions}
                    onDownloadMarkdown={handleDownloadMarkdown}
                  />
                )}
              </div>
            </div>
          </div>
        )}
        </div>
      </main>

      {/* Modals & Drawers */}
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

      {/* Toast Notification */}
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
