import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

let aiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY is not configured on the server.');
    }
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

interface RawPoint {
  id?: string;
  category?: string;
  text?: string;
  label?: string;
  quote?: string | null;
}

interface RawQuestion {
  id?: string;
  point_id?: string | null;
  text?: string;
  priority?: string;
}

interface RawChecklistItem {
  id?: string;
  text?: string;
}

interface RawAnalysisResponse {
  title?: string;
  readiness_score?: number;
  points?: RawPoint[];
  questions?: RawQuestion[];
  checklist?: RawChecklistItem[];
}

function locateExactSubstring(source: string, quote: string | null | undefined): {
  quote: string | null;
  start: number | null;
  end: number | null;
} {
  if (typeof quote !== 'string') {
    return { quote: null, start: null, end: null };
  }
  const trimmed = quote.trim();
  if (!trimmed) {
    return { quote: null, start: null, end: null };
  }

  let idx = source.indexOf(trimmed);
  if (idx !== -1) {
    return {
      quote: source.slice(idx, idx + trimmed.length),
      start: idx,
      end: idx + trimmed.length,
    };
  }

  // Case-insensitive exact slice fallback so highlight always matches source verbatim
  idx = source.toLowerCase().indexOf(trimmed.toLowerCase());
  if (idx !== -1) {
    const exactSlice = source.slice(idx, idx + trimmed.length);
    return {
      quote: exactSlice,
      start: idx,
      end: idx + exactSlice.length,
    };
  }

  return { quote: null, start: null, end: null };
}

function sanitizeLabel(label: string | undefined): 'confirmed' | 'unclear' | 'missing' {
  if (label === 'confirmed' || label === 'unclear' || label === 'missing') {
    return label;
  }
  return 'unclear';
}

function sanitizePriority(priority: string | undefined): 'high' | 'medium' | 'low' {
  if (priority === 'high' || priority === 'medium' || priority === 'low') {
    return priority;
  }
  return 'medium';
}

const ANALYSIS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: 'Short 3 to 7 word project title summarizing the client request.',
    },
    readiness_score: {
      type: Type.INTEGER,
      description: 'Project brief readiness score from 0 to 100 based on completeness and clarity.',
    },
    points: {
      type: Type.ARRAY,
      description: 'Extracted requirements separated into confirmed facts, unclear wording, and missing decisions.',
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          category: { type: Type.STRING, description: 'Short category like Project Type, Page, Feature, Design Style, Timeline, Budget, Scope, Content, Infrastructure, Sign-off.' },
          text: { type: Type.STRING, description: 'Concise requirement or gap description without inventing scope.' },
          label: { type: Type.STRING, enum: ['confirmed', 'unclear', 'missing'] },
          quote: {
            type: Type.STRING,
            description: 'Exact verbatim substring copied character-for-character from the client message for confirmed or unclear points. Empty string for missing points.',
          },
        },
        required: ['id', 'category', 'text', 'label', 'quote'],
      },
    },
    questions: {
      type: Type.ARRAY,
      description: 'Prioritized clarification questions to ask the client for unclear and missing items.',
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          point_id: { type: Type.STRING },
          text: { type: Type.STRING },
          priority: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
        },
        required: ['id', 'point_id', 'text', 'priority'],
      },
    },
    checklist: {
      type: Type.ARRAY,
      description: 'Deliverables checklist items derived strictly from confirmed requirements only.',
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          text: { type: Type.STRING },
        },
        required: ['id', 'text'],
      },
    },
  },
  required: ['title', 'readiness_score', 'points', 'questions', 'checklist'],
};

const SYSTEM_INSTRUCTION = `You are BriefReady, a disciplined project scoping analyst.
Your job is to analyse a raw client project request and separate:
1. "confirmed": Concrete facts explicitly stated by the client. Must include an exact verbatim substring in "quote" copied directly from the client message.
2. "unclear": Vague, subjective, or ambiguous phrases in the client message (e.g., "modern", "quickly", "limited budget", "clean", "simple", "soon"). Must include the exact verbatim substring in "quote".
3. "missing": Critical project decisions not mentioned at all (e.g., total scope/page count, content/asset ownership, domain/hosting/infrastructure, integrations, launch approval / definition of done). Set "quote" to "".

Strict Rules:
- Never invent or assume unstated scope.
- Every "quote" for confirmed/unclear items must appear verbatim in the client message.
- The "checklist" must contain ONLY confirmed deliverables explicitly requested by the client.
- Generate concise, polite, directly sendable client clarification "questions" covering the unclear and missing points, ranked by priority ("high" for timeline/budget/core scope, "medium" for design/content, "low" for handoff/hosting/sign-off).
- Set "readiness_score" realistically between 0 and 100 based on how much confirmed detail exists versus unclear and missing decisions.
- Keep output crisp: 6 to 14 points, 4 to 9 questions, and 2 to 8 confirmed checklist items.`;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/analyse', async (req, res) => {
    const rawText = typeof req.body?.requestText === 'string' ? req.body.requestText.trim() : '';
    if (!rawText) {
      res.status(400).json({ error: 'Please paste a client project request before analysing.' });
      return;
    }
    if (rawText.length > 12000) {
      res.status(400).json({ error: 'Client message must be 12,000 characters or fewer.' });
      return;
    }

    try {
      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Analyse this client project request:\n\n${rawText}`,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: ANALYSIS_SCHEMA,
        },
      });

      const responseText = (response.text ?? '').trim();
      if (!responseText) {
        res.status(502).json({ error: 'Analysis service returned an empty response. Please retry.' });
        return;
      }

      const parsed = JSON.parse(responseText) as RawAnalysisResponse;

      const points = (Array.isArray(parsed.points) ? parsed.points : [])
        .slice(0, 40)
        .map((pt, index) => {
          const label = sanitizeLabel(pt.label);
          const span =
            label === 'missing'
              ? { quote: null, start: null, end: null }
              : locateExactSubstring(rawText, pt.quote);

          return {
            id: typeof pt.id === 'string' && pt.id.trim() ? pt.id.trim() : `p${index + 1}`,
            category:
              typeof pt.category === 'string' && pt.category.trim()
                ? pt.category.trim().slice(0, 60)
                : 'General',
            text:
              typeof pt.text === 'string' && pt.text.trim()
                ? pt.text.trim().slice(0, 400)
                : 'Untitled requirement',
            label,
            quote: span.quote,
            start: span.start,
            end: span.end,
          };
        });

      const questions = (Array.isArray(parsed.questions) ? parsed.questions : [])
        .slice(0, 25)
        .map((q, index) => ({
          id: typeof q.id === 'string' && q.id.trim() ? q.id.trim() : `q${index + 1}`,
          point_id: typeof q.point_id === 'string' && q.point_id.trim() ? q.point_id.trim() : null,
          text:
            typeof q.text === 'string' && q.text.trim()
              ? q.text.trim().slice(0, 500)
              : 'Could you clarify this requirement?',
          priority: sanitizePriority(q.priority),
          status: 'pending' as const,
        }));

      const checklist = (Array.isArray(parsed.checklist) ? parsed.checklist : [])
        .slice(0, 40)
        .map((item, index) => ({
          id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `c${index + 1}`,
          text:
            typeof item.text === 'string' && item.text.trim()
              ? item.text.trim().slice(0, 250)
              : 'Confirmed deliverable',
          done: false,
        }));

      const rawScore = Number(parsed.readiness_score);
      const readiness_score = Number.isFinite(rawScore)
        ? Math.max(0, Math.min(100, Math.round(rawScore)))
        : 40;

      const title =
        typeof parsed.title === 'string' && parsed.title.trim()
          ? parsed.title.trim().slice(0, 140)
          : 'Client Project Brief';

      res.json({
        title,
        request_text: rawText,
        readiness_score,
        points,
        questions,
        checklist,
      });
    } catch (error) {
      console.error('Error analysing brief:', error);
      const message =
        error instanceof Error && error.message
          ? error.message
          : 'Could not reach the analysis service. Please try again.';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BriefReady server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
