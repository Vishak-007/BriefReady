import { Router } from 'express';
import type { PortalStore } from '../portal/portalStore.ts';
import type {
  PortalDeliverable,
  PortalMessage,
  PortalPoint,
  PortalQuestion,
  PortalRole,
  PortalSession,
} from '../portal/portalTypes.ts';
import { isPlainObject } from '../utils/validation.ts';

function generatePortalId(): string {
  return `br_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function sanitizePoints(raw: unknown): PortalPoint[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 60).map((item, idx) => {
    const pt = isPlainObject(item) ? item : {};
    const label =
      pt.label === 'confirmed' || pt.label === 'unclear' || pt.label === 'missing'
        ? pt.label
        : 'unclear';
    return {
      id: typeof pt.id === 'string' && pt.id.trim() ? pt.id.trim() : `p${idx + 1}`,
      category:
        typeof pt.category === 'string' && pt.category.trim() ? pt.category.trim().slice(0, 60) : 'General',
      text: typeof pt.text === 'string' && pt.text.trim() ? pt.text.trim().slice(0, 500) : 'Requirement',
      label,
      quote: typeof pt.quote === 'string' ? pt.quote.slice(0, 600) : null,
      start: typeof pt.start === 'number' ? pt.start : null,
      end: typeof pt.end === 'number' ? pt.end : null,
      userAdded: Boolean(pt.userAdded),
    };
  });
}

function sanitizeQuestions(raw: unknown, existingQuestions: PortalQuestion[] = []): PortalQuestion[] {
  if (!Array.isArray(raw)) return [];
  const existingMap = new Map(existingQuestions.map((q) => [q.id, q]));

  return raw.slice(0, 40).map((item, idx) => {
    const q = isPlainObject(item) ? item : {};
    const id = typeof q.id === 'string' && q.id.trim() ? q.id.trim() : `q${idx + 1}`;
    const prev = existingMap.get(id);
    const priority =
      q.priority === 'high' || q.priority === 'medium' || q.priority === 'low' ? q.priority : 'medium';
    const status =
      q.status === 'pending' ||
      q.status === 'answered' ||
      q.status === 'needs_review' ||
      q.status === 'follow_up_required' ||
      q.status === 'approved'
        ? q.status
        : 'pending';

    return {
      id,
      point_id: typeof q.point_id === 'string' && q.point_id.trim() ? q.point_id.trim() : null,
      text:
        typeof q.text === 'string' && q.text.trim()
          ? q.text.trim().slice(0, 600)
          : 'Clarification required',
      priority,
      status,
      author:
        q.author === 'developer' || q.author === 'client' || q.author === 'ai'
          ? q.author
          : prev?.author ?? 'ai',
      clientAnswer: typeof q.clientAnswer === 'string' ? q.clientAnswer : prev?.clientAnswer,
      answeredAt: typeof q.answeredAt === 'string' ? q.answeredAt : prev?.answeredAt,
    };
  });
}

function sanitizeDeliverables(
  raw: unknown,
  existingChecklist: PortalDeliverable[] = []
): PortalDeliverable[] {
  if (!Array.isArray(raw)) return [];
  const existingMap = new Map(existingChecklist.map((c) => [c.id, c]));

  return raw.slice(0, 60).map((item, idx) => {
    const d = isPlainObject(item) ? item : {};
    const id = typeof d.id === 'string' && d.id.trim() ? d.id.trim() : `c${idx + 1}`;
    const prev = existingMap.get(id);
    return {
      id,
      text: typeof d.text === 'string' && d.text.trim() ? d.text.trim().slice(0, 300) : 'Deliverable',
      done: Boolean(d.done),
      clientConfirmed:
        typeof d.clientConfirmed === 'boolean' ? d.clientConfirmed : prev?.clientConfirmed,
    };
  });
}

export function createPortalRouter(store: PortalStore): Router {
  const router = Router();

  /** Create or sync a Developer <-> Client Portal session from the active workspace brief. */
  router.post('/', (req, res) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }

    const rawText = typeof req.body.request_text === 'string' ? req.body.request_text.trim() : '';
    if (!rawText) {
      res.status(400).json({ error: '"request_text" is required to open a client portal.' });
      return;
    }

    const requestedId =
      typeof req.body.portalId === 'string' && /^[a-zA-Z0-9_-]{3,80}$/.test(req.body.portalId)
        ? req.body.portalId
        : null;

    const existing = requestedId ? store.get(requestedId) : null;
    const now = new Date().toISOString();

    const session: PortalSession = {
      id: existing?.id ?? requestedId ?? generatePortalId(),
      title:
        typeof req.body.title === 'string' && req.body.title.trim()
          ? req.body.title.trim().slice(0, 160)
          : existing?.title ?? 'Client Project Brief',
      request_text: rawText.slice(0, 12000),
      readiness_score: Number.isFinite(Number(req.body.readiness_score))
        ? Math.max(0, Math.min(100, Math.round(Number(req.body.readiness_score))))
        : existing?.readiness_score ?? 40,
      initial_readiness_score: Number.isFinite(Number(req.body.initial_readiness_score))
        ? Math.max(0, Math.min(100, Math.round(Number(req.body.initial_readiness_score))))
        : existing?.initial_readiness_score ?? 40,
      points: sanitizePoints(req.body.points),
      questions: sanitizeQuestions(req.body.questions, existing?.questions),
      checklist: sanitizeDeliverables(req.body.checklist, existing?.checklist),
      trust: isPlainObject(req.body.trust) ? (req.body.trust as unknown as PortalSession['trust']) : existing?.trust ?? null,
      messages: existing?.messages ?? [],
      clientRating: existing?.clientRating ?? null,
      clientConfirmedAt: existing?.clientConfirmedAt ?? null,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    const saved = store.save(session);
    res.status(existing ? 200 : 201).json(saved);
  });

  /** Retrieve a portal session for either Developer review or Client portal view. */
  router.get('/:portalId', (req, res) => {
    const session = store.get(req.params.portalId);
    if (!session) {
      res.status(404).json({ error: 'Client portal session not found.' });
      return;
    }
    res.json(session);
  });

  /** Developer posts a custom clarification question/doubt to the client. */
  router.post('/:portalId/questions', (req, res) => {
    const session = store.get(req.params.portalId);
    if (!session) {
      res.status(404).json({ error: 'Client portal session not found.' });
      return;
    }

    if (!isPlainObject(req.body) || typeof req.body.text !== 'string' || !req.body.text.trim()) {
      res.status(400).json({ error: 'Question "text" must be a non-empty string.' });
      return;
    }

    const questionText = req.body.text.trim().slice(0, 600);
    const priority =
      req.body.priority === 'high' || req.body.priority === 'medium' || req.body.priority === 'low'
        ? req.body.priority
        : 'high';
    const pointId =
      typeof req.body.point_id === 'string' && req.body.point_id.trim()
        ? req.body.point_id.trim()
        : null;
    const senderName =
      typeof req.body.senderName === 'string' && req.body.senderName.trim()
        ? req.body.senderName.trim().slice(0, 80)
        : 'Developer';

    const newQuestion: PortalQuestion = {
      id: `dev-q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      point_id: pointId,
      text: questionText,
      priority,
      status: 'pending',
      author: 'developer',
    };

    session.questions = [...session.questions, newQuestion];

    if (req.body.postToThread !== false) {
      const msg: PortalMessage = {
        id: `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        sender: 'developer',
        senderName,
        text: questionText,
        createdAt: new Date().toISOString(),
        relatedQuestionId: newQuestion.id,
      };
      session.messages = [...session.messages, msg];
    }

    session.updatedAt = new Date().toISOString();
    const saved = store.save(session);
    res.status(201).json({ question: newQuestion, session: saved });
  });

  /** Developer or Client posts a message to the communication thread. */
  router.post('/:portalId/messages', (req, res) => {
    const session = store.get(req.params.portalId);
    if (!session) {
      res.status(404).json({ error: 'Client portal session not found.' });
      return;
    }

    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }

    const sender: PortalRole | null =
      req.body.sender === 'developer' || req.body.sender === 'client' ? req.body.sender : null;
    if (!sender) {
      res.status(400).json({ error: '"sender" must be either "developer" or "client".' });
      return;
    }

    const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
    if (!text) {
      res.status(400).json({ error: 'Message "text" must be non-empty.' });
      return;
    }

    const senderName =
      typeof req.body.senderName === 'string' && req.body.senderName.trim()
        ? req.body.senderName.trim().slice(0, 80)
        : sender === 'developer'
          ? 'Developer'
          : 'Client';

    const msg: PortalMessage = {
      id: `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      sender,
      senderName,
      text: text.slice(0, 2000),
      createdAt: new Date().toISOString(),
      relatedQuestionId:
        typeof req.body.relatedQuestionId === 'string' ? req.body.relatedQuestionId : null,
    };

    session.messages = [...session.messages, msg];
    session.updatedAt = new Date().toISOString();
    const saved = store.save(session);
    res.status(201).json({ message: msg, session: saved });
  });

  /** Client submits answers, deliverable/requirement confirmations, and clarity rating. */
  router.post('/:portalId/client-response', (req, res) => {
    const session = store.get(req.params.portalId);
    if (!session) {
      res.status(404).json({ error: 'Client portal session not found.' });
      return;
    }

    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: 'Request body must be a JSON object.' });
      return;
    }

    const now = new Date().toISOString();
    const clientName =
      typeof req.body.clientName === 'string' && req.body.clientName.trim()
        ? req.body.clientName.trim().slice(0, 80)
        : 'Client';

    if (req.body.rating !== undefined && req.body.rating !== null) {
      if (!isPlainObject(req.body.rating)) {
        res.status(400).json({ error: '"rating" must be an object with a numeric "score" (1-5).' });
        return;
      }
      const rawScore = Number(req.body.rating.score);
      if (!Number.isFinite(rawScore) || rawScore < 1 || rawScore > 5) {
        res.status(400).json({ error: 'Rating "score" must be between 1 and 5.' });
        return;
      }
      session.clientRating = {
        score: Math.round(rawScore),
        feedback:
          typeof req.body.rating.feedback === 'string'
            ? req.body.rating.feedback.trim().slice(0, 1000)
            : '',
        ratedBy: clientName,
        ratedAt: now,
      };
    }

    let answeredCount = 0;
    if (Array.isArray(req.body.answers)) {
      const answerMap = new Map<string, string>();
      for (const entry of req.body.answers) {
        if (
          isPlainObject(entry) &&
          typeof entry.questionId === 'string' &&
          typeof entry.answer === 'string' &&
          entry.answer.trim()
        ) {
          answerMap.set(entry.questionId, entry.answer.trim().slice(0, 1500));
        }
      }

      session.questions = session.questions.map((q) => {
        const answer = answerMap.get(q.id);
        if (!answer) return q;
        answeredCount += 1;
        return {
          ...q,
          clientAnswer: answer,
          answeredAt: now,
          status: 'answered',
        };
      });
    }

    if (Array.isArray(req.body.confirmedDeliverableIds)) {
      const confirmedSet = new Set(
        req.body.confirmedDeliverableIds.filter((id): id is string => typeof id === 'string')
      );
      session.checklist = session.checklist.map((item) =>
        confirmedSet.has(item.id) ? { ...item, clientConfirmed: true } : item
      );
    }

    if (Array.isArray(req.body.confirmedPointIds)) {
      const pointSet = new Set(
        req.body.confirmedPointIds.filter((id): id is string => typeof id === 'string')
      );
      session.points = session.points.map((pt) =>
        pointSet.has(pt.id) ? { ...pt, label: 'confirmed' } : pt
      );
    }

    if (req.body.confirmBrief === true) {
      session.clientConfirmedAt = now;
    }

    const note = typeof req.body.note === 'string' ? req.body.note.trim().slice(0, 2000) : '';
    const summaryParts: string[] = [];
    if (answeredCount > 0) {
      summaryParts.push(`Answered ${answeredCount} question${answeredCount === 1 ? '' : 's'}.`);
    }
    if (session.clientRating && req.body.rating) {
      summaryParts.push(`Rated brief clarity ${session.clientRating.score}/5.`);
    }
    if (req.body.confirmBrief === true) {
      summaryParts.push('Confirmed project brief details.');
    }
    if (note) {
      summaryParts.push(note);
    }

    if (summaryParts.length > 0) {
      session.messages = [
        ...session.messages,
        {
          id: `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          sender: 'client',
          senderName: clientName,
          text: summaryParts.join(' '),
          createdAt: now,
        },
      ];
    }

    session.updatedAt = now;
    const saved = store.save(session);
    res.json({ session: saved });
  });

  return router;
}

