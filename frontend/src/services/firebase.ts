import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  BriefAnalysis,
  BriefSectionStatus,
  ProjectBrief,
  SavedBriefSummary,
} from '../types/brief';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await firebaseSignOut(auth);
}

const BRIEF_SECTION_STATUSES: BriefSectionStatus[] = ['Confirmed', 'Partly confirmed', 'To be confirmed'];

/**
 * Shapes the written brief to match isValidProjectBrief in firestore.rules.
 * Returns null when it cannot (no brief, or not exactly 6 sections); the brief is then left out of the save.
 */
function sanitizeProjectBrief(brief: ProjectBrief | undefined): ProjectBrief | null {
  if (!brief || !Array.isArray(brief.sections) || brief.sections.length !== 6) return null;

  const sections = brief.sections.map((section) => ({
    heading: String(section.heading || 'Section').slice(0, 60),
    status: BRIEF_SECTION_STATUSES.includes(section.status) ? section.status : 'To be confirmed',
    content: String(section.content ?? '').slice(0, 2000),
    to_confirm: Array.isArray(section.to_confirm)
      ? section.to_confirm.slice(0, 20).map((item) => String(item).slice(0, 160))
      : [],
  }));

  return {
    title: (String(brief.title || '').trim() || 'Untitled project').slice(0, 160),
    summary: String(brief.summary ?? '').slice(0, 600),
    sections,
  };
}

/** Reads a stored brief back, ignoring anything that does not look like one. */
function parseStoredProjectBrief(value: unknown): ProjectBrief | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const candidate = value as Partial<ProjectBrief>;
  if (!Array.isArray(candidate.sections) || candidate.sections.length === 0) return undefined;
  return {
    title: String(candidate.title || 'Untitled project'),
    summary: String(candidate.summary ?? ''),
    sections: candidate.sections.map((section) => ({
      heading: String(section?.heading ?? ''),
      status: BRIEF_SECTION_STATUSES.includes(section?.status) ? section.status : 'To be confirmed',
      content: String(section?.content ?? ''),
      to_confirm: Array.isArray(section?.to_confirm) ? section.to_confirm.map(String) : [],
    })),
  };
}

// Defensive volumetric constraints synced with firebase-blueprint.json & firestore.rules
function sanitizeBriefForFirestore(
  ownerId: string,
  analysis: BriefAnalysis,
  liveScore: number,
  hasEdits: boolean
) {
  const safeTitle = (analysis.title || 'Client Project Brief').trim().slice(0, 160) || 'Client Project Brief';
  const safeRequestText = (analysis.request_text || ' ').slice(0, 12000);
  const safeInitialScore = Math.max(0, Math.min(100, Math.round(analysis.initial_readiness_score)));
  const safeLiveScore = Math.max(0, Math.min(100, Math.round(liveScore)));

  const points = analysis.points.slice(0, 60).map((pt) => ({
    id: String(pt.id).slice(0, 64),
    category: String(pt.category || 'General').slice(0, 60),
    text: String(pt.text || '').slice(0, 500),
    label: pt.label,
    quote: pt.quote ? String(pt.quote).slice(0, 600) : null,
    start: typeof pt.start === 'number' ? pt.start : null,
    end: typeof pt.end === 'number' ? pt.end : null,
    userAdded: Boolean(pt.userAdded),
  }));

  const questions = analysis.questions.slice(0, 40).map((q) => ({
    id: String(q.id).slice(0, 64),
    point_id: q.point_id ? String(q.point_id).slice(0, 64) : null,
    text: String(q.text || '').slice(0, 600),
    priority: q.priority,
    status: q.status,
    options: Array.isArray(q.options) ? q.options.slice(0, 4).map((o) => String(o).slice(0, 80)) : [],
    covers: Array.isArray(q.covers) ? q.covers.slice(0, 12).map((c) => String(c).slice(0, 80)) : [],
    why_it_matters: q.why_it_matters ? String(q.why_it_matters).slice(0, 300) : null,
  }));

  const checklist = analysis.checklist.slice(0, 60).map((c) => ({
    id: String(c.id).slice(0, 64),
    text: String(c.text || '').slice(0, 300),
    done: Boolean(c.done),
  }));

  const brief = sanitizeProjectBrief(analysis.brief);

  return {
    ownerId,
    title: safeTitle,
    requestText: safeRequestText,
    initialReadinessScore: safeInitialScore,
    readinessScore: safeLiveScore,
    hasEdits: Boolean(hasEdits),
    points,
    questions,
    checklist,
    // Firestore rejects undefined values, so the key is left out entirely when there is no brief.
    ...(brief ? { brief } : {}),
  };
}

function generateBriefId(): string {
  return `brief_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export async function saveBriefToCloud(
  analysis: BriefAnalysis,
  liveScore: number,
  hasEdits: boolean
): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Sign in to save briefs to cloud storage.');
  }

  const sanitized = sanitizeBriefForFirestore(uid, analysis, liveScore, hasEdits);
  const existingId = analysis.id && /^[a-zA-Z0-9_-]{1,128}$/.test(analysis.id) ? analysis.id : null;

  if (existingId) {
    const path = `briefs/${existingId}`;
    try {
      await updateDoc(doc(db, 'briefs', existingId), {
        title: sanitized.title,
        readinessScore: sanitized.readinessScore,
        hasEdits: sanitized.hasEdits,
        points: sanitized.points,
        questions: sanitized.questions,
        checklist: sanitized.checklist,
        ...(sanitized.brief ? { brief: sanitized.brief } : {}),
        updatedAt: serverTimestamp(),
      });
      return existingId;
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  const newId = generateBriefId();
  const path = `briefs/${newId}`;
  try {
    await setDoc(doc(db, 'briefs', newId), {
      ...sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return newId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listUserBriefs(): Promise<SavedBriefSummary[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];

  const path = 'briefs';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(25));
    const snapshot = await getDocs(q);
    const items = snapshot.docs.map((snap) => {
      const data = snap.data();
      const ts = data.updatedAt as Timestamp | undefined;
      const dateObj = ts && typeof ts.toDate === 'function' ? ts.toDate() : new Date(0);
      const updatedAtLabel = dateObj.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });

      return {
        sortMs: dateObj.getTime(),
        summary: {
          id: snap.id,
          title: String(data.title || 'Untitled Brief'),
          readinessScore: Number(data.readinessScore ?? 0),
          updatedAtLabel,
          hasEdits: Boolean(data.hasEdits),
          analysis: {
            id: snap.id,
            title: String(data.title || 'Untitled Brief'),
            request_text: String(data.requestText || ''),
            initial_readiness_score: Number(data.initialReadinessScore ?? 0),
            readiness_score: Number(data.readinessScore ?? 0),
            points: Array.isArray(data.points) ? data.points : [],
            questions: Array.isArray(data.questions) ? data.questions : [],
            checklist: Array.isArray(data.checklist) ? data.checklist : [],
            brief: parseStoredProjectBrief(data.brief),
          },
        } satisfies SavedBriefSummary,
      };
    });

    items.sort((a, b) => b.sortMs - a.sortMs);
    return items.map((entry) => entry.summary);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteBriefFromCloud(briefId: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const path = `briefs/${briefId}`;
  try {
    await deleteDoc(doc(db, 'briefs', briefId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
