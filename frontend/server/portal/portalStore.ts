import fs from 'fs';
import path from 'path';
import type { PortalSession } from './portalTypes.ts';

export interface PortalStore {
  get(id: string): PortalSession | null;
  save(session: PortalSession): PortalSession;
  list(): PortalSession[];
}

function cloneSession(session: PortalSession): PortalSession {
  return JSON.parse(JSON.stringify(session)) as PortalSession;
}

/**
 * Lightweight portal session store with optional JSON file persistence so shared
 * client portal links survive server restarts without introducing external DBs.
 */
export function createPortalStore(persistenceFilePath?: string | null): PortalStore {
  const sessions = new Map<string, PortalSession>();

  if (persistenceFilePath) {
    try {
      if (fs.existsSync(persistenceFilePath)) {
        const raw = fs.readFileSync(persistenceFilePath, 'utf8');
        const parsed = JSON.parse(raw) as Record<string, PortalSession>;
        if (parsed && typeof parsed === 'object') {
          for (const [id, session] of Object.entries(parsed)) {
            if (session && typeof session === 'object' && typeof session.id === 'string') {
              sessions.set(id, session);
            }
          }
        }
      }
    } catch {
      // Start with empty in-memory store if disk file is unreadable
    }
  }

  const persistToDisk = () => {
    if (!persistenceFilePath) return;
    try {
      const dir = path.dirname(persistenceFilePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const serialized: Record<string, PortalSession> = {};
      for (const [id, session] of sessions.entries()) {
        serialized[id] = session;
      }
      fs.writeFileSync(persistenceFilePath, JSON.stringify(serialized, null, 2), 'utf8');
    } catch {
      // Ignore non-fatal persistence errors
    }
  };

  return {
    get(id: string): PortalSession | null {
      const existing = sessions.get(id);
      return existing ? cloneSession(existing) : null;
    },
    save(session: PortalSession): PortalSession {
      const stored = cloneSession(session);
      sessions.set(stored.id, stored);
      persistToDisk();
      return cloneSession(stored);
    },
    list(): PortalSession[] {
      return Array.from(sessions.values()).map(cloneSession);
    },
  };
}

