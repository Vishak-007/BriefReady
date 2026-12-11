import dotenv from 'dotenv';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createApiApp } from './server/app.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// frontend/.env first; the repo-root .env fills in anything it does not set.
dotenv.config({ path: [path.resolve(__dirname, '.env'), path.resolve(__dirname, '..', '.env')], quiet: true });

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = createApiApp();
// One model for all three steps (analyser, question writer, brief writer). Override with GEMINI_MODEL in .env.
const GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || 'gemini-4-neon';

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

type FieldStatus = 'Confirmed' | 'Unclear' | 'Missing';
type Priority = 'high' | 'medium' | 'low';

interface FieldSpec {
  key: string;
  label: string;
  priority: Priority;
  missingQuestion: string;
  unclearQuestion: string;
}

// The 12 fields, in the exact order the analyser must return them.
const FIELD_SPECS: FieldSpec[] = [
  {
    key: 'project_type',
    label: 'Project Type',
    priority: 'high',
    missingQuestion: 'What kind of project are we building (e.g. business website, online store, portfolio)?',
    unclearQuestion: 'Could you confirm exactly what type of site or product you need?',
  },
  {
    key: 'goal',
    label: 'Goal',
    priority: 'high',
    missingQuestion: 'What is the main goal of this project, and what should it achieve for you?',
    unclearQuestion: 'Could you tell me more specifically what this project should achieve?',
  },
  {
    key: 'audience',
    label: 'Audience',
    priority: 'medium',
    missingQuestion: 'Who are the main users or customers this is for?',
    unclearQuestion: 'Could you describe your target audience in more detail?',
  },
  {
    key: 'pages_features',
    label: 'Pages & Features',
    priority: 'high',
    missingQuestion: 'Which pages, sections or features do you need?',
    unclearQuestion: 'Could you list the exact pages, sections or features you need?',
  },
  {
    key: 'design',
    label: 'Design',
    priority: 'medium',
    missingQuestion: 'Do you have branding, colours or reference sites you like for the design?',
    unclearQuestion: 'Could you share reference sites, colours or branding that show the look you want?',
  },
  {
    key: 'content',
    label: 'Content',
    priority: 'medium',
    missingQuestion: 'Who will provide the text, images, logo and any product details?',
    unclearQuestion: 'Could you confirm which content (text, images, logo, products) you will provide and which you need from me?',
  },
  {
    key: 'budget',
    label: 'Budget',
    priority: 'high',
    missingQuestion: 'What budget or budget range do you have in mind for this project?',
    unclearQuestion: 'Could you confirm a specific budget amount or range?',
  },
  {
    key: 'deadline',
    label: 'Deadline',
    priority: 'high',
    missingQuestion: 'When do you need the project launched, and is that date fixed?',
    unclearQuestion: 'Could you confirm a specific launch date or timeframe?',
  },
  {
    key: 'platform',
    label: 'Platform',
    priority: 'medium',
    missingQuestion: 'Do you have a preferred platform or technology (e.g. WordPress, Shopify, custom code)?',
    unclearQuestion: 'Could you confirm which platform or technology you want this built on?',
  },
  {
    key: 'integrations',
    label: 'Integrations',
    priority: 'medium',
    missingQuestion: 'Do you need any integrations, such as payments, booking, forms, social media or other tools?',
    unclearQuestion: 'Could you confirm exactly which integrations or third-party tools you need?',
  },
  {
    key: 'hosting_domain',
    label: 'Hosting & Domain',
    priority: 'low',
    missingQuestion: 'Do you already have hosting and a domain, or should I arrange them?',
    unclearQuestion: 'Could you confirm who will provide or buy the hosting and domain?',
  },
  {
    key: 'maintenance',
    label: 'Maintenance',
    priority: 'low',
    missingQuestion: 'Will you need support, updates or maintenance after launch?',
    unclearQuestion: 'Could you confirm what support or maintenance you expect after launch?',
  },
];

const FIELD_KEYS = FIELD_SPECS.map((spec) => spec.key);

// The 16 website checklist items, in the exact order the analyser must return them.
const WEBSITE_CHECKLIST_ITEMS = [
  { key: 'number_of_pages', label: 'Number of pages' },
  { key: 'page_list', label: 'Page list' },
  { key: 'responsive', label: 'Mobile & tablet' },
  { key: 'logo_branding', label: 'Logo & branding' },
  { key: 'text_content', label: 'Text content' },
  { key: 'images_media', label: 'Images & media' },
  { key: 'contact_method', label: 'Contact method' },
  { key: 'ecommerce', label: 'E-commerce' },
  { key: 'payment_gateway', label: 'Payment gateway' },
  { key: 'admin_editing', label: 'Admin editing (CMS)' },
  { key: 'user_accounts', label: 'User accounts' },
  { key: 'languages', label: 'Languages' },
  { key: 'seo_analytics', label: 'SEO & analytics' },
  { key: 'domain', label: 'Domain' },
  { key: 'hosting', label: 'Hosting' },
  { key: 'post_launch_support', label: 'Post-launch support' },
];

const WEBSITE_CHECKLIST_KEYS = WEBSITE_CHECKLIST_ITEMS.map((item) => item.key);

type ChecklistStatus = 'Covered' | 'Unclear' | 'Missing';

interface RawField {
  field?: string;
  status?: string;
  value?: string | null;
  quote?: string | null;
  reason?: string;
}

interface RawVagueTerm {
  term?: string;
  field?: string;
  reason?: string;
}

interface RawChecklistEntry {
  item?: string;
  status?: string;
  quote?: string | null;
  reason?: string;
}

interface RawAnalysisResponse {
  fields?: RawField[];
  vague_terms?: RawVagueTerm[];
  website_checklist?: RawChecklistEntry[];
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

function sanitizeStatus(status: string | undefined): FieldStatus {
  if (status === 'Confirmed' || status === 'Unclear' || status === 'Missing') {
    return status;
  }
  // Per the analyser rules: when unsure, prefer Unclear.
  return 'Unclear';
}

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

// Strict JSON output is enforced by Gemini's structured output (responseSchema),
// not by temperature: Gemini 4 models ignore custom temperature values.
const ANALYSIS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    fields: {
      type: Type.ARRAY,
      description: 'Exactly 12 entries, one per field, in the fixed order given in the instructions.',
      minItems: '12',
      maxItems: '12',
      items: {
        type: Type.OBJECT,
        properties: {
          field: { type: Type.STRING, enum: FIELD_KEYS },
          status: { type: Type.STRING, enum: ['Confirmed', 'Unclear', 'Missing'] },
          value: { type: Type.STRING, nullable: true },
          quote: { type: Type.STRING, nullable: true },
          reason: { type: Type.STRING },
        },
        required: ['field', 'status', 'value', 'quote', 'reason'],
        propertyOrdering: ['field', 'status', 'value', 'quote', 'reason'],
      },
    },
    vague_terms: {
      type: Type.ARRAY,
      description: 'Every vague word or phrase a developer could not act on without asking the client.',
      items: {
        type: Type.OBJECT,
        properties: {
          term: { type: Type.STRING },
          field: { type: Type.STRING, enum: FIELD_KEYS },
          reason: { type: Type.STRING },
        },
        required: ['term', 'field', 'reason'],
        propertyOrdering: ['term', 'field', 'reason'],
      },
    },
    website_checklist: {
      type: Type.ARRAY,
      description: 'All 16 items in the fixed order if the project is a website type; otherwise an empty array.',
      maxItems: '16',
      items: {
        type: Type.OBJECT,
        properties: {
          item: { type: Type.STRING, enum: WEBSITE_CHECKLIST_KEYS },
          status: { type: Type.STRING, enum: ['Covered', 'Unclear', 'Missing'] },
          quote: { type: Type.STRING, nullable: true },
          reason: { type: Type.STRING },
        },
        required: ['item', 'status', 'quote', 'reason'],
        propertyOrdering: ['item', 'status', 'quote', 'reason'],
      },
    },
  },
  required: ['fields', 'vague_terms', 'website_checklist'],
  propertyOrdering: ['fields', 'vague_terms', 'website_checklist'],
};

const SYSTEM_INSTRUCTION = `You are BriefReady's request analyser. Freelancers paste in a client's project request, and you work out which project details the client has clearly given, which are vague, and which are missing. Complete all three tasks below.

━━━━━━━━━━━━━━━━━━━━━━━━
TASK 1 – Analyse the 12 project fields
━━━━━━━━━━━━━━━━━━━━━━━━
Analyse the client request against EXACTLY these 12 fields, in this order:
1. project_type – what is being built (e.g. business website, online store, portfolio)
2. goal – why the client wants it / what it should achieve
3. audience – who will use it
4. pages_features – pages, sections or functions required
5. design – look and feel, branding, colours, reference sites
6. content – who provides text, images, logo, products
7. budget – amount or range
8. deadline – launch date or timeframe
9. platform – technology or builder (WordPress, Shopify, custom code, etc.)
10. integrations – payments, booking, forms, social media, third-party tools
11. hosting_domain – who provides or buys hosting and the domain
12. maintenance – support or updates after launch

For each field, choose ONE status:
- "Confirmed": the client stated it clearly and specifically enough to act on.
- "Unclear": the client mentioned it, but it is vague, subjective, incomplete or open to more than one reading (e.g. "modern look", "ASAP", "affordable", "something like Amazon", "a few pages").
- "Missing": the client did not mention it at all.

If one sentence covers several fields, you may reuse the same quote. Return all 12 fields, even when most are Missing.

━━━━━━━━━━━━━━━━━━━━━━━━
TASK 2 – Flag vague terms
━━━━━━━━━━━━━━━━━━━━━━━━
List every word or phrase a developer could not act on without asking the client. Look for:
- Subjective style words: "modern", "clean", "professional", "attractive", "premium"
- Unclear time: "ASAP", "soon", "quickly", "in a few weeks"
- Unclear money: "affordable", "cheap", "reasonable budget", "not too expensive"
- Unclear amounts: "a few pages", "some features", "lots of products"
- Comparisons without detail: "like Amazon", "similar to Swiggy", "something like our competitor"
- Open-ended endings: "etc.", "and so on", "and other things", "basic stuff"
- Undefined requirements: "user-friendly", "SEO-friendly", "secure", "fast", "easy to manage"
These are examples, not a complete list: use your own judgement.
For each vague term, give the field it affects (one of the 12 field names) and one short question-style reason saying what still needs deciding.
Do not flag words that are already specific (e.g. "5 pages", "by 15 January", "₹25,000").

━━━━━━━━━━━━━━━━━━━━━━━━
TASK 3 – Website checklist
━━━━━━━━━━━━━━━━━━━━━━━━
Only if the project is a website, online store, web app or landing page: check the request against EVERY item below and report all 16, in this order. Never skip an item.
1. number_of_pages – how many pages
2. page_list – names of the pages (Home, About, Contact…)
3. responsive – works on mobile and tablet
4. logo_branding – logo, brand colours, fonts
5. text_content – who writes the website text
6. images_media – who provides photos, videos, icons
7. contact_method – contact form, WhatsApp, phone, email, map
8. ecommerce – selling products online, cart, product count
9. payment_gateway – which payment methods (Razorpay, Stripe, UPI…)
10. admin_editing – can the client edit content themselves (CMS)
11. user_accounts – customer login or sign-up
12. languages – which languages the site needs
13. seo_analytics – SEO setup, Google Analytics
14. domain – who owns or buys the domain name
15. hosting – who provides and pays for hosting
16. post_launch_support – maintenance, updates, training

Status for each item:
- "Covered": the client clearly addressed it.
- "Unclear": the client mentioned it vaguely.
- "Missing": not mentioned.
If the project is NOT a website type, set "website_checklist" to an empty array [].

━━━━━━━━━━━━━━━━━━━━━━━━
RULES FOR ALL TASKS
━━━━━━━━━━━━━━━━━━━━━━━━
- Use ONLY what the client wrote. Never guess, assume or fill gaps from typical projects.
- Every "quote" or "term" must be copied character-for-character from the request: the shortest exact span that supports it. Do not fix spelling or change wording.
- If something is Missing, set "quote" and "value" to null.
- "value" is a short neutral summary of what the client said (max 15 words), not your suggestion.
- "reason" is one short sentence. For Unclear, say exactly what needs deciding.
- If the client gives conflicting information, mark it "Unclear" and say so in "reason".
- If unsure between Confirmed/Covered and Unclear, choose "Unclear".
- Output ONLY valid JSON in the format below. No markdown, no commentary.

OUTPUT FORMAT
{
  "fields": [
    { "field": string, "status": "Confirmed" | "Unclear" | "Missing", "value": string | null, "quote": string | null, "reason": string }
  ],
  "vague_terms": [
    { "term": string, "field": string, "reason": string }
  ],
  "website_checklist": [
    { "item": string, "status": "Covered" | "Unclear" | "Missing", "quote": string | null, "reason": string }
  ]
}

Example, for "Need a modern website for my bakery with a few pages, should go live ASAP. Customers should be able to order cakes online. Budget is ₹25,000." (output cut short to show the format):

{
  "fields": [
    { "field": "pages_features", "status": "Unclear", "value": "A few pages plus online cake ordering", "quote": "a few pages", "reason": "Number and names of pages not specified." }
  ],
  "vague_terms": [
    { "term": "modern", "field": "design", "reason": "What style, colours or reference sites count as modern?" },
    { "term": "a few pages", "field": "pages_features", "reason": "How many pages, and which ones?" },
    { "term": "ASAP", "field": "deadline", "reason": "What is the actual launch date?" }
  ],
  "website_checklist": [
    { "item": "number_of_pages", "status": "Unclear", "quote": "a few pages", "reason": "Exact page count not given." },
    { "item": "ecommerce", "status": "Covered", "quote": "order cakes online", "reason": "Client wants online cake ordering." },
    { "item": "payment_gateway", "status": "Missing", "quote": null, "reason": "Online orders need payment, but no method is mentioned." },
    { "item": "domain", "status": "Missing", "quote": null, "reason": "Domain ownership not mentioned." }
  ]
}`;

/** Strips accidental markdown fences, then parses. Throws if the result is not a JSON object. */
function parseStrictJson(text: string): RawAnalysisResponse {
  const unfenced = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  const parsed: unknown = JSON.parse(unfenced);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Analysis response was not a JSON object.');
  }
  return parsed as RawAnalysisResponse;
}

/**
 * Normalises the model output to exactly the 12 fields in the fixed order.
 * Any field the model dropped is filled in as Missing; duplicates and unknown keys are ignored.
 */
function normaliseFields(rawText: string, parsed: RawAnalysisResponse) {
  const byKey = new Map<string, RawField>();
  for (const raw of Array.isArray(parsed.fields) ? parsed.fields : []) {
    if (raw && typeof raw.field === 'string' && FIELD_KEYS.includes(raw.field) && !byKey.has(raw.field)) {
      byKey.set(raw.field, raw);
    }
  }

  return FIELD_SPECS.map((spec) => {
    const raw = byKey.get(spec.key);
    let status: FieldStatus = raw ? sanitizeStatus(raw.status) : 'Missing';

    if (status === 'Missing') {
      return {
        spec,
        status,
        value: null,
        reason: cleanText(raw?.reason, 300) ?? `The client did not mention ${spec.label.toLowerCase()}.`,
        span: { quote: null, start: null, end: null },
      };
    }

    const span = locateExactSubstring(rawText, raw?.quote);
    // A Confirmed status must be backed by a verbatim quote; without one, downgrade to Unclear.
    if (status === 'Confirmed' && span.quote === null) {
      status = 'Unclear';
    }

    return {
      spec,
      status,
      value: cleanText(raw?.value, 200),
      reason: cleanText(raw?.reason, 300) ?? '',
      span,
    };
  });
}

/**
 * Keeps only vague terms that appear verbatim in the request and point at a known field.
 * Duplicates (same text, same field) are dropped. Each term carries its position for highlighting.
 */
function normaliseVagueTerms(rawText: string, parsed: RawAnalysisResponse) {
  const seen = new Set<string>();
  const terms: Array<{ term: string; field: string; reason: string; start: number; end: number }> = [];

  for (const raw of Array.isArray(parsed.vague_terms) ? parsed.vague_terms : []) {
    if (!raw || typeof raw.field !== 'string' || !FIELD_KEYS.includes(raw.field)) continue;
    const span = locateExactSubstring(rawText, raw.term);
    if (span.quote === null || span.start === null || span.end === null) continue;

    const dedupeKey = `${span.quote.toLowerCase()}|${raw.field}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    terms.push({
      term: span.quote,
      field: raw.field,
      reason: cleanText(raw.reason, 300) ?? 'What exactly is meant here?',
      start: span.start,
      end: span.end,
    });
    if (terms.length >= 40) break;
  }

  return terms;
}

/**
 * An empty array means the model judged the project not to be a website type.
 * Otherwise returns all 16 items in the fixed order; any item the model skipped is filled in as Missing.
 */
function normaliseWebsiteChecklist(rawText: string, parsed: RawAnalysisResponse) {
  const rawList = Array.isArray(parsed.website_checklist) ? parsed.website_checklist : [];
  const byKey = new Map<string, RawChecklistEntry>();
  for (const raw of rawList) {
    if (raw && typeof raw.item === 'string' && WEBSITE_CHECKLIST_KEYS.includes(raw.item) && !byKey.has(raw.item)) {
      byKey.set(raw.item, raw);
    }
  }
  if (byKey.size === 0) return [];

  return WEBSITE_CHECKLIST_ITEMS.map(({ key, label }) => {
    const raw = byKey.get(key);
    let status: ChecklistStatus =
      raw?.status === 'Covered' || raw?.status === 'Unclear' || raw?.status === 'Missing'
        ? raw.status
        : raw
          ? 'Unclear'
          : 'Missing';

    if (status === 'Missing') {
      return {
        item: key,
        label,
        status,
        quote: null,
        start: null,
        end: null,
        reason: cleanText(raw?.reason, 300) ?? `${label} not mentioned.`,
      };
    }

    const span = locateExactSubstring(rawText, raw?.quote);
    // Covered must be backed by a verbatim quote; without one, downgrade to Unclear.
    if (status === 'Covered' && span.quote === null) {
      status = 'Unclear';
    }

    return {
      item: key,
      label,
      status,
      quote: span.quote,
      start: span.start,
      end: span.end,
      reason: cleanText(raw?.reason, 300) ?? '',
    };
  });
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Step 2: question writer
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

type WriterPriority = 'critical' | 'important' | 'nice_to_have';

const WRITER_PRIORITY_RANK: Record<WriterPriority, number> = {
  critical: 0,
  important: 1,
  nice_to_have: 2,
};

// The review workspace (and saved briefs) use high/medium/low; the UI labels them Critical/Important/Nice to have.
const WRITER_TO_CLIENT_PRIORITY: Record<WriterPriority, Priority> = {
  critical: 'high',
  important: 'medium',
  nice_to_have: 'low',
};

const MAX_QUESTIONS = 10;

interface RawWrittenQuestion {
  id?: string;
  priority?: string;
  question?: string;
  options?: unknown;
  covers?: unknown;
  why_it_matters?: string;
}

interface RawQuestionsResponse {
  questions?: RawWrittenQuestion[];
}

const QUESTIONS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    questions: {
      type: Type.ARRAY,
      description: 'Questions for the client, all critical first, then important, then nice_to_have. At most 10.',
      maxItems: String(MAX_QUESTIONS),
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          priority: { type: Type.STRING, enum: ['critical', 'important', 'nice_to_have'] },
          question: { type: Type.STRING },
          options: { type: Type.ARRAY, maxItems: '4', items: { type: Type.STRING } },
          covers: { type: Type.ARRAY, items: { type: Type.STRING } },
          why_it_matters: { type: Type.STRING },
        },
        required: ['id', 'priority', 'question', 'options', 'covers', 'why_it_matters'],
        propertyOrdering: ['id', 'priority', 'question', 'options', 'covers', 'why_it_matters'],
      },
    },
  },
  required: ['questions'],
};

const QUESTION_WRITER_INSTRUCTION = `You are BriefReady's question writer. A freelancer has received a project request from a client. Another step has already found which details are Unclear or Missing. Your job is to write the questions the freelancer will send to the client so the project can be scoped properly.

You will receive:
1. CLIENT_REQUEST – the client's original message
2. ANALYSIS – JSON with "fields", "vague_terms" and "website_checklist", each item marked Confirmed/Covered, Unclear or Missing

━━━━━━━━━━━━━━━━━━━━━━━━
WHAT TO DO
━━━━━━━━━━━━━━━━━━━━━━━━
1. Collect every item marked "Unclear" or "Missing" from "fields" and "website_checklist", plus every entry in "vague_terms".
2. Merge items that ask about the same thing into ONE question. Example: field "budget" Missing + vague term "affordable" → one budget question. Field "hosting_domain" Missing + checklist "domain" Missing + checklist "hosting" Missing → one question.
3. Never ask about anything marked "Confirmed" or "Covered".
4. Give each question a priority:
   - "critical": scope and what is being built (project_type, pages_features, number_of_pages, page_list, ecommerce), budget, deadline
   - "important": content, design, platform, integrations, payment_gateway, contact_method, user_accounts, admin_editing
   - "nice_to_have": audience, goal, languages, seo_analytics, domain, hosting, maintenance, post_launch_support
   If a lower-priority item blocks a critical decision (e.g. ecommerce is wanted but payment method is unknown), move it up one level.
5. Sort the questions: all critical first, then important, then nice_to_have.

━━━━━━━━━━━━━━━━━━━━━━━━
HOW TO WRITE EACH QUESTION
━━━━━━━━━━━━━━━━━━━━━━━━
- Write for a non-technical client: plain, friendly, polite English. No jargon (say "online payments", not "payment gateway integration"; say "update the website yourself", not "CMS").
- One topic per question, max 25 words.
- When the client used a vague word, refer to it gently using their own words: "You mentioned a 'modern' look – could you share 2–3 websites you like?"
- Make questions easy to answer. Where it helps, give 2–4 short answer options the client can pick from. Always let them answer in their own words too.
- Options must be neutral and realistic. Use ₹ for money. For budget, give ranges, e.g. "Under ₹20k", "₹20k–50k", "₹50k–1L", "Above ₹1L".
- Do not suggest prices, technologies or features the client never hinted at as if they were decided. Options are choices, not recommendations.
- Do not invent facts about the client or their business.
- Aim for no more than 10 questions. If there are more items, merge further or drop nice_to_have ones.

━━━━━━━━━━━━━━━━━━━━━━━━
OUTPUT
━━━━━━━━━━━━━━━━━━━━━━━━
Output ONLY valid JSON. No markdown, no commentary.

{
  "questions": [
    {
      "id": "q1",
      "priority": "critical" | "important" | "nice_to_have",
      "question": string,
      "options": [string] | [],
      "covers": [string],
      "why_it_matters": string
    }
  ]
}

- "covers": the exact field, checklist item and vague term names this question resolves (e.g. ["budget", "affordable"]).
- "why_it_matters": one short sentence for the freelancer (not the client) on why this affects the project.`;

type NormalisedField = ReturnType<typeof normaliseFields>[number];
type NormalisedVagueTerm = ReturnType<typeof normaliseVagueTerms>[number];
type NormalisedChecklistEntry = ReturnType<typeof normaliseWebsiteChecklist>[number];

interface WrittenQuestion {
  id: string;
  point_id: string | null;
  text: string;
  priority: Priority;
  status: 'pending';
  options: string[];
  covers: string[];
  why_it_matters: string | null;
}

/** The ANALYSIS JSON handed to the question writer and the brief writer: the cleaned analyser output. */
function buildAnalysisPayload(
  fields: NormalisedField[],
  vagueTerms: NormalisedVagueTerm[],
  checklist: NormalisedChecklistEntry[]
) {
  return {
    fields: fields.map((f) => ({
      field: f.spec.key,
      status: f.status,
      value: f.value,
      quote: f.span.quote,
      reason: f.reason,
    })),
    vague_terms: vagueTerms.map(({ term, field, reason }) => ({ term, field, reason })),
    website_checklist: checklist.map(({ item, status, quote, reason }) => ({ item, status, quote, reason })),
  };
}

/** True when the analysis left nothing to ask the client about. */
function hasOpenItems(
  fields: NormalisedField[],
  vagueTerms: NormalisedVagueTerm[],
  checklist: NormalisedChecklistEntry[]
): boolean {
  return (
    vagueTerms.length > 0 ||
    fields.some((f) => f.status !== 'Confirmed') ||
    checklist.some((c) => c.status !== 'Covered')
  );
}

function cleanStringList(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of value) {
    const text = cleanText(entry, maxLength);
    if (!text || seen.has(text.toLowerCase())) continue;
    seen.add(text.toLowerCase());
    out.push(text);
    if (out.length >= maxItems) break;
  }
  return out;
}

/**
 * Validates the question writer's output: keeps "covers" to names the analysis actually produced,
 * drops questions that only cover Confirmed/Covered items, enforces critical → important → nice_to_have
 * order and the 10-question cap, and renumbers ids.
 */
function normaliseWrittenQuestions(
  parsed: RawQuestionsResponse,
  fields: NormalisedField[],
  vagueTerms: NormalisedVagueTerm[],
  checklist: NormalisedChecklistEntry[]
): WrittenQuestion[] {
  const openNames = new Set<string>();
  const closedNames = new Set<string>();
  fields.forEach((f) => (f.status === 'Confirmed' ? closedNames : openNames).add(f.spec.key));
  checklist.forEach((c) => (c.status === 'Covered' ? closedNames : openNames).add(c.item));
  vagueTerms.forEach((v) => openNames.add(v.term.toLowerCase()));

  const pointIdByField = new Map(fields.map((f, index) => [f.spec.key, `p${index + 1}`]));
  const vagueFieldByTerm = new Map(vagueTerms.map((v) => [v.term.toLowerCase(), v.field]));

  const kept: Array<Omit<WrittenQuestion, 'id'> & { rank: number }> = [];

  for (const raw of Array.isArray(parsed.questions) ? parsed.questions : []) {
    if (!raw) continue;
    const text = cleanText(raw.question, 400);
    if (!text) continue;

    const writerPriority: WriterPriority =
      raw.priority === 'critical' || raw.priority === 'important' || raw.priority === 'nice_to_have'
        ? raw.priority
        : 'important';

    const rawCovers = cleanStringList(raw.covers, 12, 80);
    const covers = rawCovers.filter((name) => openNames.has(name) || openNames.has(name.toLowerCase()));
    // Rule 3: never ask about something already Confirmed/Covered.
    if (covers.length === 0 && rawCovers.some((name) => closedNames.has(name))) continue;

    // Link the question to the first 12-field point it resolves, so the workspace can cross-reference it.
    let pointId: string | null = null;
    for (const name of covers) {
      const fieldKey = pointIdByField.has(name) ? name : vagueFieldByTerm.get(name.toLowerCase());
      if (fieldKey && pointIdByField.has(fieldKey)) {
        pointId = pointIdByField.get(fieldKey) ?? null;
        break;
      }
    }

    const options = cleanStringList(raw.options, 4, 80);

    kept.push({
      point_id: pointId,
      text,
      priority: WRITER_TO_CLIENT_PRIORITY[writerPriority],
      status: 'pending',
      // A single option is not a choice; the client answers in their own words instead.
      options: options.length >= 2 ? options : [],
      covers,
      why_it_matters: cleanText(raw.why_it_matters, 300),
      rank: WRITER_PRIORITY_RANK[writerPriority],
    });
  }

  return kept
    .map((q, index) => ({ q, index }))
    .sort((a, b) => a.q.rank - b.q.rank || a.index - b.index)
    .slice(0, MAX_QUESTIONS)
    .map(({ q: { rank: _rank, ...rest } }, index) => ({ id: `q${index + 1}`, ...rest }));
}

/** Deterministic fallback used when the question writer is unavailable: one template question per open field. */
function buildTemplateQuestions(fields: NormalisedField[]): WrittenQuestion[] {
  return fields
    .map((f, index) => ({ f, pointId: `p${index + 1}` }))
    .filter(({ f }) => f.status !== 'Confirmed')
    .map(({ f, pointId }, index) => ({
      id: `q${index + 1}`,
      point_id: pointId,
      text:
        f.status === 'Missing'
          ? f.spec.missingQuestion
          : f.span.quote
            ? `You mentioned "${f.span.quote}". ${f.spec.unclearQuestion}`
            : f.spec.unclearQuestion,
      priority: f.spec.priority,
      status: 'pending' as const,
      options: [],
      covers: [f.spec.key],
      why_it_matters: null,
    }));
}

async function writeClientQuestions(
  ai: GoogleGenAI,
  rawText: string,
  fields: NormalisedField[],
  vagueTerms: NormalisedVagueTerm[],
  checklist: NormalisedChecklistEntry[]
): Promise<WrittenQuestion[]> {
  if (!hasOpenItems(fields, vagueTerms, checklist)) return [];

  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `CLIENT_REQUEST:\n${rawText}\n\nANALYSIS:\n${JSON.stringify(buildAnalysisPayload(fields, vagueTerms, checklist), null, 2)}`,
      config: {
        systemInstruction: QUESTION_WRITER_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: QUESTIONS_SCHEMA,
      },
    });

    const responseText = (response.text ?? '').trim();
    const parsed = parseStrictJson(responseText) as RawQuestionsResponse;
    const questions = normaliseWrittenQuestions(parsed, fields, vagueTerms, checklist);
    if (questions.length > 0) return questions;
    console.error('Question writer returned no usable questions; using template questions.');
  } catch (error) {
    console.error('Question writer failed; using template questions:', error);
  }

  return buildTemplateQuestions(fields);
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Step 3: brief writer
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

type SectionStatus = 'Confirmed' | 'Partly confirmed' | 'To be confirmed';

// The 6 sections, in order, with the field and checklist keys each one is built from.
const BRIEF_SECTIONS: Array<{ heading: string; items: string[] }> = [
  { heading: 'Project overview', items: ['project_type', 'goal', 'audience'] },
  {
    heading: 'Scope and features',
    items: ['pages_features', 'number_of_pages', 'page_list', 'ecommerce', 'user_accounts', 'contact_method', 'admin_editing', 'languages'],
  },
  { heading: 'Design and content', items: ['design', 'content', 'logo_branding', 'text_content', 'images_media'] },
  {
    heading: 'Technical setup',
    items: ['platform', 'integrations', 'payment_gateway', 'responsive', 'seo_analytics', 'hosting_domain', 'domain', 'hosting'],
  },
  { heading: 'Timeline and budget', items: ['deadline', 'budget'] },
  { heading: 'After launch', items: ['maintenance', 'post_launch_support'] },
];

const TO_BE_CONFIRMED = 'To be confirmed.';

interface RawBriefSection {
  heading?: string;
  status?: string;
  content?: string;
  to_confirm?: unknown;
}

interface RawBriefResponse {
  title?: string;
  summary?: string;
  sections?: RawBriefSection[];
}

interface ProjectBriefSection {
  heading: string;
  status: SectionStatus;
  content: string;
  to_confirm: string[];
}

interface ProjectBrief {
  title: string;
  summary: string;
  sections: ProjectBriefSection[];
}

const BRIEF_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    summary: { type: Type.STRING },
    sections: {
      type: Type.ARRAY,
      description: 'Exactly 6 sections, in the fixed order given in the instructions.',
      minItems: '6',
      maxItems: '6',
      items: {
        type: Type.OBJECT,
        properties: {
          heading: { type: Type.STRING, enum: BRIEF_SECTIONS.map((s) => s.heading) },
          status: { type: Type.STRING, enum: ['Confirmed', 'Partly confirmed', 'To be confirmed'] },
          content: { type: Type.STRING },
          to_confirm: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['heading', 'status', 'content', 'to_confirm'],
        propertyOrdering: ['heading', 'status', 'content', 'to_confirm'],
      },
    },
  },
  required: ['title', 'summary', 'sections'],
  propertyOrdering: ['title', 'summary', 'sections'],
};

const BRIEF_WRITER_INSTRUCTION = `You are BriefReady's brief writer. You turn an analysed client request into a short, clear project brief that a freelancer can review, edit and share.

You will receive:
1. CLIENT_REQUEST – the client's original message
2. ANALYSIS – JSON with "fields", "vague_terms" and "website_checklist", each item marked Confirmed/Covered, Unclear or Missing

━━━━━━━━━━━━━━━━━━━━━━━━
WHAT TO WRITE
━━━━━━━━━━━━━━━━━━━━━━━━
Write the brief in EXACTLY these 6 sections, in this order, each built from the listed fields and checklist items:
1. "Project overview" – project_type, goal, audience
2. "Scope and features" – pages_features, number_of_pages, page_list, ecommerce, user_accounts, contact_method, admin_editing, languages
3. "Design and content" – design, content, logo_branding, text_content, images_media
4. "Technical setup" – platform, integrations, payment_gateway, responsive, seo_analytics, hosting_domain, domain, hosting
5. "Timeline and budget" – deadline, budget
6. "After launch" – maintenance, post_launch_support

━━━━━━━━━━━━━━━━━━━━━━━━
STRICT RULES
━━━━━━━━━━━━━━━━━━━━━━━━
- Write "content" ONLY from items marked Confirmed or Covered. Use the client's facts; you may rephrase them into clear, neutral sentences.
- NEVER add details, numbers, features, technologies, dates or prices the client did not state. No "typically", "we recommend" or "likely".
- Every Unclear or Missing item in a section goes into that section's "to_confirm" list as a short phrase, e.g. "Launch date (client said 'ASAP')", "Payment method for online orders", "Number of pages".
- For Unclear items, mention the client's vague word in brackets so the freelancer sees why.
- Section "status":
  - "Confirmed" – everything in the section is Confirmed/Covered
  - "Partly confirmed" – some Confirmed, some Unclear/Missing
  - "To be confirmed" – nothing Confirmed
- If a section has nothing confirmed, set "content" to "To be confirmed." exactly.
- "title": a short project name from confirmed facts only (e.g. "Bakery website with online cake ordering"). If project_type is Missing, use "Untitled project".
- "summary": 1–2 sentences stating only confirmed facts.
- Plain, professional English. Short sentences. No marketing language.
- Output ONLY valid JSON. No markdown, no commentary.

OUTPUT FORMAT
{
  "title": string,
  "summary": string,
  "sections": [
    {
      "heading": string,
      "status": "Confirmed" | "Partly confirmed" | "To be confirmed",
      "content": string,
      "to_confirm": [string]
    }
  ]
}`;

/** One analysis item (field or checklist entry) as the brief sees it. */
interface BriefItem {
  key: string;
  label: string;
  confirmed: boolean;
  /** Confirmed facts for the fallback content. */
  fact: string | null;
  /** The client's vague wording, for "(client said '…')". */
  vagueWord: string | null;
}

function collectBriefItems(
  fields: NormalisedField[],
  vagueTerms: NormalisedVagueTerm[],
  checklist: NormalisedChecklistEntry[]
): Map<string, BriefItem> {
  const vagueByField = new Map<string, string>();
  for (const v of vagueTerms) {
    if (!vagueByField.has(v.field)) vagueByField.set(v.field, v.term);
  }

  const items = new Map<string, BriefItem>();
  for (const f of fields) {
    items.set(f.spec.key, {
      key: f.spec.key,
      label: f.spec.label,
      confirmed: f.status === 'Confirmed',
      fact: f.status === 'Confirmed' ? f.value ?? f.span.quote : null,
      vagueWord: f.status === 'Unclear' ? vagueByField.get(f.spec.key) ?? f.span.quote : null,
    });
  }
  // The checklist is empty for non-website projects; its items then simply do not appear in the brief.
  for (const c of checklist) {
    items.set(c.item, {
      key: c.item,
      label: c.label,
      confirmed: c.status === 'Covered',
      fact: c.status === 'Covered' ? c.reason || c.quote : null,
      vagueWord: c.status === 'Unclear' ? c.quote : null,
    });
  }
  return items;
}

function sectionStatus(items: BriefItem[]): SectionStatus {
  const confirmedCount = items.filter((i) => i.confirmed).length;
  if (items.length > 0 && confirmedCount === items.length) return 'Confirmed';
  return confirmedCount > 0 ? 'Partly confirmed' : 'To be confirmed';
}

function fallbackToConfirm(items: BriefItem[]): string[] {
  return items
    .filter((i) => !i.confirmed)
    .map((i) => (i.vagueWord ? `${i.label} (client said '${i.vagueWord}')` : i.label));
}

function fallbackContent(items: BriefItem[]): string {
  const facts = items
    .filter((i) => i.confirmed && i.fact)
    .map((i) => {
      const fact = (i.fact as string).replace(/\.+$/, '');
      return `${i.label}: ${fact}.`;
    });
  return facts.length ? facts.join(' ') : TO_BE_CONFIRMED;
}

/**
 * Builds the brief without the model: confirmed facts verbatim from the analysis,
 * everything else listed under "to confirm". Used when the brief writer is unavailable.
 */
function buildTemplateBrief(
  fields: NormalisedField[],
  vagueTerms: NormalisedVagueTerm[],
  checklist: NormalisedChecklistEntry[]
): ProjectBrief {
  const items = collectBriefItems(fields, vagueTerms, checklist);
  const sections = BRIEF_SECTIONS.map(({ heading, items: keys }) => {
    const sectionItems = keys.map((k) => items.get(k)).filter((i): i is BriefItem => Boolean(i));
    const status = sectionStatus(sectionItems);
    return {
      heading,
      status,
      content: status === 'To be confirmed' ? TO_BE_CONFIRMED : fallbackContent(sectionItems),
      to_confirm: fallbackToConfirm(sectionItems),
    };
  });

  const projectType = items.get('project_type');
  const title = projectType?.confirmed && projectType.fact ? capitalise(projectType.fact).slice(0, 140) : 'Untitled project';
  const summaryFacts = ['project_type', 'goal', 'audience']
    .map((k) => items.get(k))
    .filter((i): i is BriefItem => Boolean(i?.confirmed && i.fact))
    .map((i) => `${i.label}: ${(i.fact as string).replace(/\.+$/, '')}.`);

  return {
    title,
    summary: summaryFacts.length ? summaryFacts.join(' ') : 'Nothing is confirmed yet.',
    sections,
  };
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Validates the brief writer's output against the analysis. Section order, headings and status are
 * computed from the analysis, not taken from the model, so they always follow the rules. The model's
 * wording is kept for content and to_confirm, with fallbacks where it left something out.
 */
function normaliseBrief(
  parsed: RawBriefResponse,
  fields: NormalisedField[],
  vagueTerms: NormalisedVagueTerm[],
  checklist: NormalisedChecklistEntry[]
): ProjectBrief {
  const items = collectBriefItems(fields, vagueTerms, checklist);
  const template = buildTemplateBrief(fields, vagueTerms, checklist);

  const rawSections = Array.isArray(parsed.sections) ? parsed.sections : [];
  const rawByHeading = new Map<string, RawBriefSection>();
  for (const raw of rawSections) {
    const heading = typeof raw?.heading === 'string' ? raw.heading.trim().toLowerCase() : '';
    if (heading && !rawByHeading.has(heading)) rawByHeading.set(heading, raw);
  }

  const sections = BRIEF_SECTIONS.map(({ heading, items: keys }, index) => {
    const raw = rawByHeading.get(heading.toLowerCase()) ?? rawSections[index];
    const sectionItems = keys.map((k) => items.get(k)).filter((i): i is BriefItem => Boolean(i));
    const status = sectionStatus(sectionItems);
    const openCount = sectionItems.filter((i) => !i.confirmed).length;

    const modelContent = cleanText(raw?.content, 1200);
    const content =
      status === 'To be confirmed'
        ? TO_BE_CONFIRMED
        : modelContent && modelContent !== TO_BE_CONFIRMED
          ? modelContent
          : template.sections[index].content;

    // The model may merge related items into one phrase, but an open section must list something.
    const modelToConfirm = cleanStringList(raw?.to_confirm, 20, 160);
    const to_confirm = openCount === 0 ? [] : modelToConfirm.length ? modelToConfirm : template.sections[index].to_confirm;

    return { heading, status, content, to_confirm };
  });

  const projectType = items.get('project_type');
  const projectTypeMissing = !fields.some((f) => f.spec.key === 'project_type' && f.status !== 'Missing');
  const title = projectTypeMissing
    ? 'Untitled project'
    : cleanText(parsed.title, 140) ?? (projectType?.fact ? capitalise(projectType.fact).slice(0, 140) : 'Untitled project');

  return {
    title,
    summary: cleanText(parsed.summary, 500) ?? template.summary,
    sections,
  };
}

async function writeProjectBrief(
  ai: GoogleGenAI,
  rawText: string,
  fields: NormalisedField[],
  vagueTerms: NormalisedVagueTerm[],
  checklist: NormalisedChecklistEntry[]
): Promise<ProjectBrief> {
  try {
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `CLIENT_REQUEST:\n${rawText}\n\nANALYSIS:\n${JSON.stringify(buildAnalysisPayload(fields, vagueTerms, checklist), null, 2)}`,
      config: {
        systemInstruction: BRIEF_WRITER_INSTRUCTION,
        responseMimeType: 'application/json',
        responseSchema: BRIEF_SCHEMA,
      },
    });
    const parsed = parseStrictJson((response.text ?? '').trim()) as RawBriefResponse;
    return normaliseBrief(parsed, fields, vagueTerms, checklist);
  } catch (error) {
    console.error('Brief writer failed; using template brief:', error);
    return buildTemplateBrief(fields, vagueTerms, checklist);
  }
}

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
        model: GEMINI_MODEL,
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

      let parsed: RawAnalysisResponse;
      try {
        parsed = parseStrictJson(responseText);
      } catch (parseError) {
        console.error('Analysis returned invalid JSON:', parseError, responseText.slice(0, 500));
        res.status(502).json({ error: 'Analysis service returned invalid JSON. Please retry.' });
        return;
      }

      const fields = normaliseFields(rawText, parsed);
      const vague_terms = normaliseVagueTerms(rawText, parsed);
      const website_checklist = normaliseWebsiteChecklist(rawText, parsed);

      // Map the 12 fields onto the shape the review workspace already renders.
      const points = fields.map((f, index) => ({
        id: `p${index + 1}`,
        category: f.spec.label,
        text:
          f.status === 'Confirmed'
            ? f.value ?? f.reason
            : f.status === 'Unclear'
              ? [f.value, f.reason].filter(Boolean).join(' — ') || `${f.spec.label} needs clarifying.`
              : f.reason,
        label: f.status.toLowerCase() as 'confirmed' | 'unclear' | 'missing',
        quote: f.span.quote,
        start: f.span.start,
        end: f.span.end,
      }));

      // Both writers only need the analysis, so they run side by side.
      const [questions, brief] = await Promise.all([
        writeClientQuestions(ai, rawText, fields, vague_terms, website_checklist),
        writeProjectBrief(ai, rawText, fields, vague_terms, website_checklist),
      ]);

      const checklist = fields
        .filter((f) => f.status === 'Confirmed' && f.value)
        .map((f, index) => ({
          id: `c${index + 1}`,
          text: `${f.spec.label}: ${f.value}`,
          done: false,
        }));

      // Deterministic score: Confirmed = 1, Unclear = 0.5, Missing = 0, across the 12 fields.
      const scoreUnits = fields.reduce(
        (sum, f) => sum + (f.status === 'Confirmed' ? 1 : f.status === 'Unclear' ? 0.5 : 0),
        0
      );
      const readiness_score = Math.round((scoreUnits / FIELD_SPECS.length) * 100);

      res.json({
        title: brief.title,
        brief,
        request_text: rawText,
        readiness_score,
        fields: fields.map((f) => ({
          field: f.spec.key,
          status: f.status,
          value: f.value,
          quote: f.span.quote,
          reason: f.reason,
        })),
        vague_terms,
        website_checklist,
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

  const host = process.env.HOST?.trim();
  const onListening = () => {
    const displayHost = !host || host === '0.0.0.0' || host === '::' ? 'localhost' : host;
    console.log(`BriefReady server running on http://${displayHost}:${PORT}`);
  };

  // Omit explicit '0.0.0.0' by default so Node binds dual-stack (IPv4 127.0.0.1 + IPv6 ::1)
  const server = host
    ? app.listen(PORT, host, onListening)
    : app.listen(PORT, onListening);

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} is already in use. Stop the existing process or set PORT to another port.`);
      process.exit(1);
    }
    throw err;
  app.listen(PORT, '0.0.0.0', () => {
    // Listens on all interfaces, but 0.0.0.0 is not a browsable address on Windows, so print localhost.
    console.log(`BriefReady is running. Open http://localhost:${PORT} in your browser.`);
  });
}

startServer();
