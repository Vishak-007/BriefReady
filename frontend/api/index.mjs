// server/app.ts
import express from "express";
import path2 from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

// server/portal/portalStore.ts
import fs from "fs";
import path from "path";
function cloneSession(session) {
  return JSON.parse(JSON.stringify(session));
}
function createPortalStore(persistenceFilePath) {
  const sessions = /* @__PURE__ */ new Map();
  if (persistenceFilePath) {
    try {
      if (fs.existsSync(persistenceFilePath)) {
        const raw = fs.readFileSync(persistenceFilePath, "utf8");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          for (const [id, session] of Object.entries(parsed)) {
            if (session && typeof session === "object" && typeof session.id === "string") {
              sessions.set(id, session);
            }
          }
        }
      }
    } catch {
    }
  }
  const persistToDisk = () => {
    if (!persistenceFilePath) return;
    try {
      const dir = path.dirname(persistenceFilePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const serialized = {};
      for (const [id, session] of sessions.entries()) {
        serialized[id] = session;
      }
      fs.writeFileSync(persistenceFilePath, JSON.stringify(serialized, null, 2), "utf8");
    } catch {
    }
  };
  return {
    get(id) {
      const existing = sessions.get(id);
      return existing ? cloneSession(existing) : null;
    },
    save(session) {
      const stored = cloneSession(session);
      sessions.set(stored.id, stored);
      persistToDisk();
      return cloneSession(stored);
    },
    list() {
      return Array.from(sessions.values()).map(cloneSession);
    }
  };
}

// server/routes/analyseRoutes.ts
import { Router } from "express";

// server/trust/config/contradictions.config.ts
var DEFAULT_CONTRADICTION_RULES = [
  {
    id: "contra_offline_vs_realtime",
    type: "potential_conflict",
    severity: "medium",
    sideALabel: "Offline-only operation",
    sideBLabel: "Real-time multi-device updates",
    sideAPatterns: [
      "\\b(?:completely|fully|strictly|100%)\\s+offline\\b",
      "\\bwork(?:s)?\\s+(?:completely\\s+)?offline\\b",
      "\\bno\\s+internet\\s+(?:connection|access)\\b",
      "\\boffline[- ]only\\b"
    ],
    sideBPatterns: [
      "\\breal[- ]?time\\s+(?:updates?|sync(?:hronization)?|data|notifications?|inventory)\\b",
      "\\blive\\s+(?:updates?|sync|collaboration|inventory|feed)\\b",
      "\\bupdates?\\s+from\\s+other\\s+devices\\b",
      "\\binstant\\s+sync\\b"
    ],
    compatibleIfPatterns: [
      "\\bsync(?:s|hronize)?\\s+when\\s+(?:back\\s+)?online\\b",
      "\\beventual\\s+consistency\\b",
      "\\boffline\\s+cache\\b.{0,40}\\breconnect\\b"
    ],
    explanation: "Live updates across devices require network communication, which conflicts with strictly offline operation.",
    suggested_question: "Should the application work offline locally and synchronize updates once network connectivity returns?"
  },
  {
    id: "contra_no_auth_vs_user_accounts",
    type: "direct_contradiction",
    severity: "high",
    sideALabel: "No authentication or user accounts",
    sideBLabel: "User accounts, roles, or personal dashboards",
    sideAPatterns: [
      "\\bno\\s+(?:login|sign[- ]?in|authentication|user\\s+accounts?)\\b",
      "\\bwithout\\s+(?:any\\s+)?(?:login|authentication|accounts?)\\b",
      "\\bcompletely\\s+anonymous\\b"
    ],
    sideBPatterns: [
      "\\buser\\s+(?:accounts?|profiles?|dashboards?)\\b",
      "\\brole[- ]based\\s+(?:access|permissions?)\\b",
      "\\bpersonalized\\s+(?:dashboard|history|saved\\s+items)\\b",
      "\\bcustomer\\s+portal\\b"
    ],
    compatibleIfPatterns: [
      "\\bguest\\s+checkout\\b",
      "\\bpublic\\s+pages?\\s+require\\s+no\\s+login\\b",
      "\\bno\\s+login\\s+for\\s+(?:visitors|browsing)\\b"
    ],
    explanation: "Requiring no authentication anywhere directly conflicts with maintaining personalized user accounts or role-based access.",
    suggested_question: "Should browsing stay public without login while only specific roles or account holders authenticate?"
  },
  {
    id: "contra_static_no_backend_vs_dynamic",
    type: "potential_conflict",
    severity: "high",
    sideALabel: "Static-only / no backend requirement",
    sideBLabel: "Dynamic backend-driven capabilities",
    sideAPatterns: [
      "\\bstatic\\s+(?:html\\s+)?(?:website|site|pages?)\\s+only\\b",
      "\\bno\\s+backend\\b",
      "\\bno\\s+server\\s+or\\s+database\\b",
      "\\bpure\\s+html(?:\\/css)?\\s+only\\b"
    ],
    sideBPatterns: [
      "\\buser\\s+(?:accounts?|login|dashboard)\\b",
      "\\bonline\\s+(?:payments?|checkout)\\b",
      "\\bbooking\\s+(?:system|calendar|engine)\\b",
      "\\breal[- ]?time\\s+(?:inventory|stock|chat)\\b",
      "\\bdatabase\\b"
    ],
    compatibleIfPatterns: [
      "\\bserverless\\b",
      "\\bthird[- ]party\\s+(?:embed|widget|formspree|stripe\\s+checkout)\\b"
    ],
    explanation: "A strictly static site with no backend cannot natively store bookings, user accounts, or live inventory without third-party services or an API.",
    suggested_question: "Would you like us to introduce a lightweight backend/managed service for dynamic features, or embed external third-party widgets?"
  },
  {
    id: "contra_public_access_vs_private_data",
    type: "direct_contradiction",
    severity: "high",
    sideALabel: "Open public visibility",
    sideBLabel: "Private or confidential access control",
    sideAPatterns: [
      "\\banyone\\s+(?:can|should)\\s+(?:view|access|see)\\s+(?:all|every)\\b",
      "\\bpublicly\\s+(?:accessible|visible)\\s+to\\s+everyone\\b",
      "\\bno\\s+access\\s+restrictions?\\b"
    ],
    sideBPatterns: [
      "\\b(?:strictly\\s+)?(?:private|confidential|internal[- ]only|invite[- ]only)\\b",
      "\\bhipaa\\b",
      "\\brestricted\\s+to\\s+(?:authorized|approved|internal)\\b"
    ],
    explanation: "Making all records openly visible to anyone directly contradicts strict privacy or invite-only access requirements.",
    suggested_question: "Which specific content should be publicly visible versus restricted to authorized users?"
  },
  {
    id: "contra_minimal_budget_vs_enterprise_scope",
    type: "potential_conflict",
    severity: "medium",
    sideALabel: "Minimal / tightly constrained budget",
    sideBLabel: "Broad multi-system or custom enterprise scope",
    sideAPatterns: [
      "\\b(?:very\\s+low|minimal|tiny|shoestring|limited)\\s+budget\\b",
      "\\bbudget\\s+is\\s+(?:very\\s+)?(?:limited|tight|small)\\b",
      "\\bunder\\s+(?:\\$|usd\\s*)?(?:500|1,?000)\\b"
    ],
    sideBPatterns: [
      "\\b(?:native\\s+)?(?:ios|android|mobile)\\s+apps?\\b.{0,60}\\b(?:web|admin)\\b",
      "\\bmulti[- ]vendor\\s+marketplace\\b",
      "\\bcustom\\s+(?:erp|crm|ai\\s+(?:engine|assistant)|video\\s+streaming)\\b",
      "\\bfull\\s+e[- ]?commerce\\b.{0,60}\\b(?:custom\\s+cms|inventory\\s+sync|erp)\\b"
    ],
    explanation: "A tightly constrained budget may not support building multiple platforms or custom enterprise integrations in a single phase.",
    suggested_question: "If budget is fixed, which core features belong in Phase 1 versus a later phase?"
  },
  {
    id: "contra_immediate_deadline_vs_large_scope",
    type: "potential_conflict",
    severity: "medium",
    sideALabel: "Ultra-short delivery window",
    sideBLabel: "Complex multi-feature build",
    sideAPatterns: [
      "\\b(?:by\\s+tomorrow|in\\s+[1-3]\\s+days?|this\\s+week(?:end)?|within\\s+48\\s+hours)\\b"
    ],
    sideBPatterns: [
      "\\b(?:e[- ]?commerce|payment\\s+gateway|booking\\s+system|user\\s+dashboard|custom\\s+cms|multi[- ]language)\\b"
    ],
    explanation: "Delivering complex transactional or multi-role features within a few days creates high schedule risk.",
    suggested_question: "Can we launch a smaller MVP within your target date and schedule the remaining features right after?"
  }
];

// server/trust/textUtils.ts
function escapeRegExp(input) {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
var CLAUSE_BOUNDARY_CHARS = /[.!?\n;]/;
function extractClauseAroundSpan(source, matchStart, matchEnd, maxRadius = 60) {
  let start = matchStart;
  const minStart = Math.max(0, matchStart - maxRadius);
  while (start > minStart && !CLAUSE_BOUNDARY_CHARS.test(source[start - 1])) {
    start -= 1;
  }
  if (start === minStart && start > 0 && !/\s/.test(source[start - 1])) {
    while (start < matchStart && !/\s/.test(source[start])) {
      start += 1;
    }
  }
  let end = matchEnd;
  const maxEnd = Math.min(source.length, matchEnd + maxRadius);
  while (end < maxEnd && !CLAUSE_BOUNDARY_CHARS.test(source[end])) {
    end += 1;
  }
  if (end === maxEnd && end < source.length && !/\s/.test(source[end])) {
    while (end > matchEnd && !/\s/.test(source[end - 1])) {
      end -= 1;
    }
  }
  while (start < matchStart && /[\s,:-]/.test(source[start])) {
    start += 1;
  }
  while (end > matchEnd && /[\s,]/.test(source[end - 1])) {
    end -= 1;
  }
  return {
    text: source.slice(start, end),
    start,
    end
  };
}
function splitIntoStatements(source) {
  const spans = [];
  const pattern = /[^.!?\n;]+/g;
  let match;
  while ((match = pattern.exec(source)) !== null) {
    let start = match.index;
    let end = match.index + match[0].length;
    while (start < end && /\s/.test(source[start])) start += 1;
    while (end > start && /\s/.test(source[end - 1])) end -= 1;
    if (end > start) {
      spans.push({
        text: source.slice(start, end),
        start,
        end
      });
    }
  }
  return spans;
}
var STOP_WORDS = /* @__PURE__ */ new Set([
  "a",
  "about",
  "aiming",
  "an",
  "and",
  "any",
  "approximate",
  "are",
  "be",
  "by",
  "can",
  "could",
  "do",
  "does",
  "expect",
  "expected",
  "feel",
  "feels",
  "for",
  "from",
  "have",
  "how",
  "if",
  "in",
  "into",
  "is",
  "it",
  "must",
  "need",
  "needed",
  "of",
  "on",
  "or",
  "please",
  "project",
  "realistic",
  "should",
  "site",
  "specific",
  "target",
  "that",
  "the",
  "their",
  "this",
  "to",
  "we",
  "web",
  "website",
  "what",
  "when",
  "where",
  "which",
  "who",
  "will",
  "with",
  "would",
  "you",
  "your",
  "app",
  "application",
  "platform"
]);
var TOPIC_ALIASES = {
  deadline: "timeline",
  date: "timeline",
  dates: "timeline",
  launch: "timeline",
  launched: "timeline",
  launching: "timeline",
  completed: "timeline",
  completion: "timeline",
  delivery: "timeline",
  deliver: "timeline",
  timeline: "timeline",
  schedule: "timeline",
  timeframe: "timeline",
  window: "timeline",
  budget: "budget",
  cost: "budget",
  price: "budget",
  pricing: "budget",
  range: "budget",
  allocated: "budget",
  allocate: "budget",
  spend: "budget",
  hosting: "hosting",
  host: "hosting",
  hosted: "hosting",
  domain: "hosting",
  deploy: "hosting",
  deployment: "hosting",
  server: "hosting",
  photos: "content",
  photo: "content",
  images: "content",
  image: "content",
  copy: "content",
  logo: "content",
  assets: "content",
  content: "content",
  media: "content",
  branding: "content",
  pages: "pages",
  page: "pages",
  screens: "pages",
  screen: "pages",
  scope: "pages",
  login: "auth",
  signin: "auth",
  authentication: "auth",
  roles: "auth",
  role: "auth",
  permissions: "auth",
  permission: "auth",
  integrations: "integrations",
  integration: "integrations",
  integrate: "integrations",
  payment: "integrations",
  gateway: "integrations",
  api: "integrations",
  apis: "integrations",
  test: "acceptance",
  tested: "acceptance",
  testing: "acceptance",
  approve: "acceptance",
  approval: "acceptance",
  approved: "acceptance",
  finished: "acceptance",
  finish: "acceptance",
  acceptance: "acceptance",
  criteria: "acceptance",
  done: "acceptance"
};
function extractSemanticTokens(text) {
  const rawTokens = text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((token) => token.length > 1 && !STOP_WORDS.has(token));
  const normalized = /* @__PURE__ */ new Set();
  for (const token of rawTokens) {
    normalized.add(TOPIC_ALIASES[token] ?? token);
  }
  return normalized;
}
function areQuestionsSimilar(questionA, questionB) {
  const normA = questionA.trim().toLowerCase().replace(/[^a-z0-9\s]/g, "");
  const normB = questionB.trim().toLowerCase().replace(/[^a-z0-9\s]/g, "");
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  const tokensA = extractSemanticTokens(questionA);
  const tokensB = extractSemanticTokens(questionB);
  if (tokensA.size === 0 || tokensB.size === 0) return false;
  let overlap = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) overlap += 1;
  }
  const unionSize = tokensA.size + tokensB.size - overlap;
  const jaccard = overlap / unionSize;
  const containment = overlap / Math.min(tokensA.size, tokensB.size);
  return jaccard >= 0.42 || overlap >= 2 && containment >= 0.65;
}

// server/trust/contradictionEngine.ts
function collectStatements(requestText, requirements) {
  const entries = [];
  const seen = /* @__PURE__ */ new Set();
  for (const req of requirements) {
    const trimmed = req.text.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({
      text: trimmed,
      quote: req.quote && req.quote.trim() ? req.quote.trim() : trimmed
    });
  }
  for (const span of splitIntoStatements(requestText)) {
    const key = span.text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push({
      text: span.text,
      quote: span.text
    });
  }
  return entries;
}
function findMatchingStatement(statements, patterns) {
  for (const entry of statements) {
    for (const pattern of patterns) {
      if (new RegExp(pattern, "i").test(entry.text)) {
        return entry;
      }
    }
  }
  return null;
}
function isCompatibleReconciliationPresent(combinedText, rule) {
  if (!rule.compatibleIfPatterns || rule.compatibleIfPatterns.length === 0) {
    return false;
  }
  return rule.compatibleIfPatterns.some(
    (pattern) => new RegExp(pattern, "i").test(combinedText)
  );
}
async function detectContradictions(params) {
  const {
    requestText,
    requirements = [],
    rules = DEFAULT_CONTRADICTION_RULES,
    aiContradictionProvider = null,
    timeoutMs = 8e3
  } = params;
  const statements = collectStatements(requestText, requirements);
  if (statements.length < 2 && requirements.length < 2) {
    const commaClauses = requestText.split(/\s*(?:,|but|however|while|and)\s+/i).map((s) => s.trim()).filter(Boolean);
    if (commaClauses.length < 2) {
      return { findings: [], aiUsed: false, aiFallbackUsed: false };
    }
    for (const clause of commaClauses) {
      if (!statements.some((s) => s.text.toLowerCase() === clause.toLowerCase())) {
        statements.push({ text: clause, quote: clause });
      }
    }
  }
  const expandedStatements = [...statements];
  for (const entry of statements) {
    const subclauses = entry.text.split(/\s*(?:,|;|\bbut\b|\bhowever\b|\bwhile\b|\byet\b)\s+/i).map((part) => part.trim()).filter((part) => part.length >= 6);
    if (subclauses.length > 1) {
      for (const sub of subclauses) {
        if (!expandedStatements.some((s) => s.text.toLowerCase() === sub.toLowerCase())) {
          expandedStatements.push({ text: sub, quote: sub });
        }
      }
    }
  }
  const combinedCorpus = expandedStatements.map((s) => s.text).join("\n");
  const findings = [];
  for (const rule of rules) {
    if (isCompatibleReconciliationPresent(combinedCorpus, rule)) {
      continue;
    }
    const matchA = findMatchingStatement(expandedStatements, rule.sideAPatterns);
    if (!matchA) continue;
    const remainingStatements = expandedStatements.filter(
      (s) => s.text.toLowerCase() !== matchA.text.toLowerCase()
    );
    const matchB = findMatchingStatement(remainingStatements, rule.sideBPatterns) ?? findMatchingStatement(expandedStatements, rule.sideBPatterns);
    if (!matchB) continue;
    findings.push({
      id: `ct_${findings.length + 1}`,
      type: rule.type,
      requirement_a: matchA.text,
      requirement_b: matchB.text,
      source_quote_a: matchA.quote,
      source_quote_b: matchB.quote,
      severity: rule.severity,
      explanation: rule.explanation,
      suggested_question: rule.suggested_question,
      detection_source: "rule"
    });
  }
  let aiUsed = false;
  let aiFallbackUsed = false;
  if (aiContradictionProvider && expandedStatements.length >= 2) {
    try {
      const requirementLines = expandedStatements.slice(0, 30).map((s) => s.text);
      const aiPromise = aiContradictionProvider({
        requestText,
        requirements: requirementLines
      });
      const candidates = await Promise.race([
        aiPromise,
        new Promise(
          (_, reject) => setTimeout(() => reject(new Error("AI contradiction check timed out.")), timeoutMs)
        )
      ]);
      aiUsed = true;
      if (Array.isArray(candidates)) {
        for (const candidate of candidates.slice(0, 10)) {
          if (!candidate || typeof candidate.requirement_a !== "string" || typeof candidate.requirement_b !== "string" || typeof candidate.explanation !== "string" || typeof candidate.suggested_question !== "string") {
            continue;
          }
          const duplicate = findings.some(
            (existing) => areQuestionsSimilar(existing.suggested_question, candidate.suggested_question)
          );
          if (duplicate) continue;
          findings.push({
            id: `ct_${findings.length + 1}`,
            type: candidate.type === "direct_contradiction" ? "direct_contradiction" : "potential_conflict",
            requirement_a: candidate.requirement_a.trim(),
            requirement_b: candidate.requirement_b.trim(),
            source_quote_a: candidate.requirement_a.trim(),
            source_quote_b: candidate.requirement_b.trim(),
            severity: candidate.severity === "high" || candidate.severity === "medium" || candidate.severity === "low" ? candidate.severity : "medium",
            explanation: candidate.explanation.trim(),
            suggested_question: candidate.suggested_question.trim(),
            detection_source: "ai"
          });
        }
      }
    } catch {
      aiFallbackUsed = true;
    }
  }
  return { findings, aiUsed, aiFallbackUsed };
}

// server/trust/config/projectChecklists.config.ts
var WEB_APP_TYPE_SIGNALS = [
  "\\bweb\\s*app(?:lication)?\\b",
  "\\bsaas\\b",
  "\\bdashboard\\b",
  "\\bportal\\b",
  "\\buser\\s+accounts?\\b",
  "\\blogin\\b",
  "\\bsign\\s*up\\b",
  "\\bauthentication\\b",
  "\\brole[- ]based\\b",
  "\\binventory\\b",
  "\\bworkflow\\b",
  "\\bcrm\\b",
  "\\berp\\b",
  "\\bbooking\\s+(?:system|engine|platform)\\b",
  "\\bmulti[- ]?tenant\\b",
  "\\bapi\\b",
  "\\bdatabase\\b",
  "\\breal[- ]?time\\b",
  "\\boffline\\b"
];
var WEBSITE_TYPE_SIGNALS = [
  "\\bwebsite\\b",
  "\\blanding\\s+page\\b",
  "\\bbrochure\\s+site\\b",
  "\\bportfolio\\b",
  "\\bcompany\\s+site\\b",
  "\\bmarketing\\s+site\\b",
  "\\bblog\\b",
  "\\bmenu\\s+page\\b",
  "\\bcontact\\s+form\\b"
];
var DEFAULT_PROJECT_CHECKLIST = [
  {
    item: "project_objective",
    category: "Project Objective",
    importance: "high",
    mandatory: true,
    projectTypes: ["website", "web_app"],
    requirementCategories: ["project type", "objective", "goal", "purpose"],
    specifiedPatterns: [
      "\\b(?:increase|generate|drive|automate|streamline|sell|book|collect|manage|track|launch)\\b.{0,50}\\b(?:leads|sales|orders|bookings|appointments|customers|users|inventory|requests|signups)\\b",
      "\\bgoal\\s+is\\s+to\\b",
      "\\bobjective\\s+is\\b",
      "\\bpurpose\\s+of\\b"
    ],
    partialPatterns: [
      "\\bwebsite\\s+for\\b",
      "\\bapp\\s+for\\b",
      "\\bweb\\s*app\\b",
      "\\bonline\\s+presence\\b",
      "\\bstorefront\\b",
      "\\bportfolio\\b"
    ],
    reasonMissing: "The primary business goal or measurable outcome of the project is not stated.",
    reasonPartial: "The project type is mentioned, but the specific business goal or success metric is unclear.",
    suggested_question: "What is the primary business goal for this project (e.g., online orders, lead inquiries, internal workflow automation)?"
  },
  {
    item: "target_users",
    category: "Target Users",
    importance: "medium",
    mandatory: true,
    projectTypes: ["website", "web_app"],
    requirementCategories: ["audience", "target users", "users", "personas", "roles"],
    specifiedPatterns: [
      "\\b(?:target\\s+audience|target\\s+users|end\\s+users|customers|visitors|admins?|staff|patients|students|merchants|buyers|sellers)\\b.{0,40}\\b(?:will|can|use|browse|log\\s*in|order|manage|view)\\b",
      "\\bb2b\\b",
      "\\bb2c\\b",
      "\\bfor\\s+(?:local|corporate|enterprise|retail|internal)\\s+(?:customers|teams|clients|staff|users)\\b"
    ],
    partialPatterns: [
      "\\busers\\b",
      "\\bcustomers\\b",
      "\\bvisitors\\b",
      "\\bclients\\b",
      "\\bguests\\b"
    ],
    reasonMissing: "Who will use the product (end customers, internal staff, admins) is not defined.",
    reasonPartial: "Users are mentioned generally, without clarifying distinct user types or permission levels.",
    suggested_question: "Who are the primary user groups or visitor types, and what does each group need to do?"
  },
  {
    item: "pages_and_features",
    category: "Pages & Features",
    importance: "high",
    mandatory: true,
    projectTypes: ["website", "web_app"],
    requirementCategories: ["page", "pages", "feature", "features", "scope"],
    specifiedPatterns: [
      "\\b\\d+\\s+pages?\\b",
      "\\b(?:home|about|menu|contact|pricing|checkout|dashboard|profile|settings|catalog|booking)\\s+(?:page|view|screen|section)\\b",
      "\\bpages?:\\s*[a-z]"
    ],
    partialPatterns: [
      "\\bpage\\b",
      "\\bform\\b",
      "\\bfeature\\b",
      "\\bsection\\b",
      "\\bcalendar\\b",
      "\\bstorefront\\b"
    ],
    reasonMissing: "No specific pages, screens, or core features have been listed.",
    reasonPartial: "Some pages or features are mentioned, but the complete page/screen inventory is not confirmed.",
    suggested_question: "Can you confirm the complete list of pages or screens required for launch?"
  },
  {
    item: "functional_requirements",
    category: "Functional Requirements",
    importance: "high",
    mandatory: true,
    projectTypes: ["website", "web_app"],
    requirementCategories: ["functional", "feature", "workflow", "behaviour", "behavior"],
    specifiedPatterns: [
      "\\b(?:must|should|need\\s+to)\\s+(?:support|allow|enable|send|validate|calculate|export|filter|search|authenticate|notify)\\b",
      "\\bworkflow\\b",
      "\\bpermission\\b",
      "\\bvalidation\\b"
    ],
    partialPatterns: [
      "\\bcontact\\s+form\\b",
      "\\bbooking\\b",
      "\\bpayment\\b",
      "\\bsearch\\b",
      "\\bupload\\b"
    ],
    reasonMissing: "Detailed functional behaviour (inputs, validations, notifications, and edge cases) is not specified.",
    reasonPartial: "High-level features are named, but how they behave (e.g., form routing, validation, or workflows) is unspecified.",
    suggested_question: "For each core feature, what exact actions and outcomes should happen (for example, where form submissions or notifications go)?"
  },
  {
    item: "budget",
    category: "Budget",
    importance: "high",
    mandatory: true,
    projectTypes: ["website", "web_app"],
    requirementCategories: ["budget", "pricing", "cost"],
    specifiedPatterns: [
      "(?:\\$|\u20AC|\xA3|\u20B9|usd|inr|eur|gbp)\\s*\\d[\\d,]*(?:k|m)?\\b",
      "\\b\\d[\\d,]*(?:k|m)?\\s*(?:dollars|usd|rupees|inr|euros|pounds)\\b",
      "\\bbudget\\s*(?:is|of|:)?\\s*(?:around|approx\\.?|between|up\\s+to)?\\s*\\d"
    ],
    partialPatterns: [
      "\\bbudget\\b",
      "\\baffordable\\b",
      "\\binexpensive\\b",
      "\\bcheap\\b",
      "\\bcost[- ]effective\\b"
    ],
    reasonMissing: "No budget or cost expectation has been mentioned.",
    reasonPartial: "Budget sensitivity is mentioned without a specific numeric range.",
    suggested_question: "What budget range have you allocated for design, development, and launch?"
  },
  {
    item: "delivery_deadline",
    category: "Deadline",
    importance: "high",
    mandatory: true,
    projectTypes: ["website", "web_app"],
    requirementCategories: ["timeline", "deadline", "schedule", "launch"],
    specifiedPatterns: [
      "\\b(?:by|before|on|until)\\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|\\d{1,2}[/-]\\d{1,2}(?:[/-]\\d{2,4})?|\\d{4}-\\d{2}-\\d{2})\\b",
      "\\bwithin\\s+\\d+\\s+(?:days?|weeks?|months?)\\b",
      "\\bin\\s+\\d+\\s+(?:days?|weeks?|months?)\\b",
      "\\bq[1-4]\\s*(?:20\\d{2})?\\b"
    ],
    partialPatterns: [
      "\\bquickly\\b",
      "\\bsoon\\b",
      "\\basap\\b",
      "\\burgent(?:ly)?\\b",
      "\\bthis\\s+(?:autumn|spring|summer|winter|year|month)\\b",
      "\\bahead\\s+of\\b",
      "\\bdeadline\\b",
      "\\btimeline\\b"
    ],
    reasonMissing: "The client has not specified a delivery date or target timeline.",
    reasonPartial: "A general urgency or season is mentioned, but no exact delivery date is defined.",
    suggested_question: "When do you expect the project to be completed and launched?"
  },
  {
    item: "deliverables",
    category: "Deliverables & Content",
    importance: "medium",
    mandatory: true,
    projectTypes: ["website", "web_app"],
    requirementCategories: ["deliverable", "deliverables", "content", "assets", "handoff"],
    specifiedPatterns: [
      "\\b(?:we\\s+will\\s+provide|client\\s+will\\s+provide|already\\s+have)\\s+(?:copy|text|photos|images|logo|branding|figma|designs?)\\b",
      "\\bdeliverables?\\s*(?:include|are|:)\\b",
      "\\bsource\\s+code\\b",
      "\\bfigma\\s+files?\\b"
    ],
    partialPatterns: [
      "\\bcontent\\b",
      "\\bcopywriting\\b",
      "\\bphotos?\\b",
      "\\blogo\\b",
      "\\bdesign\\b"
    ],
    reasonMissing: "Ownership of content (copy, photography, branding) and final handoff deliverables are not defined.",
    reasonPartial: "Some assets or design needs are implied, but who supplies copy, media, and source handoff is unclear.",
    suggested_question: "Will you supply the copy, logo, and photography, and what exact deliverables do you expect at handoff?"
  },
  {
    item: "hosting_and_deployment",
    category: "Hosting & Deployment",
    importance: "low",
    mandatory: true,
    projectTypes: ["website", "web_app"],
    requirementCategories: ["infrastructure", "hosting", "deployment", "domain"],
    specifiedPatterns: [
      "\\b(?:vercel|netlify|aws|gcp|google\\s+cloud|azure|cloudflare|heroku|digitalocean|render|railway|shopify|wordpress\\.com|webflow)\\b",
      "\\b(?:already\\s+own|have)\\s+(?:a\\s+)?domain\\b",
      "\\bself[- ]host(?:ed|ing)?\\b"
    ],
    partialPatterns: [
      "\\bdomain\\b",
      "\\bhosting\\b",
      "\\bdeploy(?:ment)?\\b",
      "\\bserver\\b"
    ],
    reasonMissing: "Domain ownership, hosting environment, and deployment responsibility are not mentioned.",
    reasonPartial: "Hosting or domain was touched on, without specifying provider preferences or account ownership.",
    suggested_question: "Do you already own a domain and hosting provider, or should deployment setup be included?"
  },
  {
    item: "integrations",
    category: "Integrations",
    importance: "medium",
    mandatory: false,
    projectTypes: ["website", "web_app"],
    conditionalForProjectTypes: ["website"],
    relevanceSignals: [
      "\\bcontact\\s+form\\b",
      "\\bpayment\\b",
      "\\bstripe\\b",
      "\\brazorpay\\b",
      "\\bpaypal\\b",
      "\\bcheckout\\b",
      "\\bbooking\\b",
      "\\bcalendar\\b",
      "\\bcrm\\b",
      "\\bemail\\b",
      "\\bnewsletter\\b",
      "\\banalytics\\b",
      "\\bapi\\b",
      "\\bsync\\b",
      "\\bshipping\\b",
      "\\bwebhook\\b"
    ],
    requirementCategories: ["integration", "integrations", "payment", "api"],
    specifiedPatterns: [
      "\\b(?:stripe|razorpay|paypal|mailchimp|hubspot|salesforce|zapier|sendgrid|google\\s+analytics|ga4|calendly|shiprocket)\\b",
      "\\brest\\s+api\\b",
      "\\bgraphql\\b",
      "\\bno\\s+(?:third[- ]party\\s+)?integrations?\\b"
    ],
    partialPatterns: [
      "\\bpayment\\b",
      "\\bshipping\\b",
      "\\bbooking\\b",
      "\\bcrm\\b",
      "\\bcontact\\s+form\\b",
      "\\bintegrat(?:e|ion)\\b"
    ],
    reasonMissing: "Required third-party integrations (email delivery, payments, analytics, or external APIs) are not specified.",
    reasonPartial: "Interactive features imply third-party services (e.g., payments, shipping, or form routing), but specific providers are unconfirmed.",
    suggested_question: "Which specific third-party services or providers (e.g., payment gateway, email/CRM, analytics) must be integrated?"
  },
  {
    item: "authentication_and_roles",
    category: "Authentication & Roles",
    importance: "high",
    mandatory: false,
    projectTypes: ["web_app"],
    conditionalForProjectTypes: ["web_app"],
    relevanceSignals: [
      "\\blogin\\b",
      "\\bsign\\s*up\\b",
      "\\baccount\\b",
      "\\buser\\b",
      "\\badmin\\b",
      "\\bdashboard\\b",
      "\\brole\\b",
      "\\bpermission\\b",
      "\\bportal\\b",
      "\\bprivate\\b"
    ],
    requirementCategories: ["authentication", "auth", "security", "roles", "permissions"],
    specifiedPatterns: [
      "\\b(?:oauth|sso|saml|google\\s+sign[- ]in|magic\\s+link|2fa|mfa|jwt)\\b",
      "\\b(?:admin|editor|viewer|customer|staff)\\s+roles?\\b",
      "\\bno\\s+login\\b"
    ],
    partialPatterns: [
      "\\blogin\\b",
      "\\baccounts?\\b",
      "\\bdashboard\\b",
      "\\badmin\\b",
      "\\brole\\b"
    ],
    reasonMissing: "Authentication method and user role permissions are not defined for this web application.",
    reasonPartial: "Accounts or dashboards are mentioned, but sign-in methods and role permissions are unspecified.",
    suggested_question: "How should users sign in (email/password, SSO, Google), and what distinct user roles and permissions are needed?"
  },
  {
    item: "acceptance_criteria",
    category: "Acceptance Criteria",
    importance: "low",
    mandatory: true,
    projectTypes: ["website", "web_app"],
    requirementCategories: ["sign-off", "acceptance", "qa", "testing", "definition of done"],
    specifiedPatterns: [
      "\\bacceptance\\s+criteria\\b",
      "\\bdefinition\\s+of\\s+done\\b",
      "\\bsign[- ]off\\s+(?:process|criteria|approval)\\b",
      "\\b(?:lighthouse|wcag|browser\\s+support|uat)\\b"
    ],
    partialPatterns: [
      "\\btesting\\b",
      "\\bapproval\\b",
      "\\breview\\b"
    ],
    reasonMissing: "Launch approval criteria and definition of done have not been established.",
    reasonPartial: "Testing or review is mentioned, without concrete sign-off or browser/device acceptance criteria.",
    suggested_question: "What testing, browser/device checks, and approval steps define a finished launch for you?"
  }
];

// server/trust/missingRequirementEngine.ts
function normalizeProjectTypeAlias(raw) {
  const cleaned = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (cleaned === "website" || cleaned === "site" || cleaned === "marketing_site") {
    return "website";
  }
  if (cleaned === "web_app" || cleaned === "webapp" || cleaned === "web_application" || cleaned === "application" || cleaned === "saas") {
    return "web_app";
  }
  return null;
}
function countPatternMatches(text, patterns) {
  let count = 0;
  for (const pattern of patterns) {
    if (new RegExp(pattern, "i").test(text)) {
      count += 1;
    }
  }
  return count;
}
function findMatchingSignals(text, patterns) {
  const matches = [];
  for (const pattern of patterns) {
    const found = text.match(new RegExp(pattern, "i"));
    if (found?.[0]) {
      matches.push(found[0].trim());
    }
  }
  return matches;
}
function resolveProjectType(requestText, explicitProjectType, requirements = []) {
  if (explicitProjectType && explicitProjectType.trim() && explicitProjectType.trim().toLowerCase() !== "auto") {
    const normalized = normalizeProjectTypeAlias(explicitProjectType);
    if (normalized) {
      return { projectType: normalized, source: "explicit" };
    }
  }
  const combinedText = [requestText, ...requirements.map((r) => r.text)].join("\n");
  const webAppScore = countPatternMatches(combinedText, WEB_APP_TYPE_SIGNALS);
  const websiteScore = countPatternMatches(combinedText, WEBSITE_TYPE_SIGNALS);
  if (webAppScore >= 2 && webAppScore > websiteScore) {
    return { projectType: "web_app", source: "inferred" };
  }
  if (webAppScore >= 1 && websiteScore === 0) {
    return { projectType: "web_app", source: "inferred" };
  }
  return { projectType: "website", source: "inferred" };
}
function isRuleRelevant(rule, projectType, combinedText, requirements) {
  if (!rule.projectTypes.includes(projectType)) {
    return false;
  }
  const isConditionalForType = !rule.mandatory && (!rule.conditionalForProjectTypes || rule.conditionalForProjectTypes.includes(projectType));
  if (!isConditionalForType || !rule.relevanceSignals || rule.relevanceSignals.length === 0) {
    return true;
  }
  const hasTextSignal = countPatternMatches(combinedText, rule.relevanceSignals) > 0;
  const hasCategoryMatch = requirements.some((req) => {
    const cat = (req.category ?? "").toLowerCase();
    return rule.requirementCategories.some((rc) => cat.includes(rc));
  });
  return hasTextSignal || hasCategoryMatch;
}
function evaluateChecklistRule(rule, requestText, requirements) {
  const confirmedReqTexts = requirements.filter((r) => !r.label || r.label === "confirmed").map((r) => r.text);
  const unclearReqTexts = requirements.filter((r) => r.label === "unclear").map((r) => r.text);
  const corpusForSpecified = [requestText, ...confirmedReqTexts].join("\n");
  const corpusForPartial = [requestText, ...confirmedReqTexts, ...unclearReqTexts].join("\n");
  const specifiedHits = findMatchingSignals(corpusForSpecified, rule.specifiedPatterns);
  if (specifiedHits.length > 0) {
    return { status: "specified", matchedSignals: specifiedHits };
  }
  const confirmedByCategory = requirements.filter((req) => {
    if (req.label !== "confirmed") return false;
    const cat = (req.category ?? "").toLowerCase();
    return rule.requirementCategories.some((rc) => cat.includes(rc));
  });
  if (confirmedByCategory.length > 0) {
    const partialHits2 = findMatchingSignals(corpusForPartial, rule.partialPatterns);
    if (rule.item === "pages_and_features" && confirmedByCategory.length < 3) {
      return {
        status: "partial",
        matchedSignals: confirmedByCategory.map((r) => r.text)
      };
    }
    if (partialHits2.length === 0) {
      return {
        status: "specified",
        matchedSignals: confirmedByCategory.map((r) => r.text)
      };
    }
  }
  const partialHits = findMatchingSignals(corpusForPartial, rule.partialPatterns);
  if (partialHits.length > 0) {
    return { status: "partial", matchedSignals: partialHits };
  }
  const unclearByCategory = requirements.filter((req) => {
    if (req.label !== "unclear") return false;
    const cat = (req.category ?? "").toLowerCase();
    return rule.requirementCategories.some((rc) => cat.includes(rc));
  });
  if (unclearByCategory.length > 0) {
    return {
      status: "partial",
      matchedSignals: unclearByCategory.map((r) => r.text)
    };
  }
  return { status: "missing", matchedSignals: [] };
}
function detectMissingRequirements(params) {
  const {
    requestText,
    projectType,
    requirements = [],
    existingQuestions = [],
    checklist = DEFAULT_PROJECT_CHECKLIST
  } = params;
  const combinedText = [requestText, ...requirements.map((r) => r.text)].join("\n");
  const findings = [];
  let dedupedQuestionsCount = 0;
  for (const rule of checklist) {
    if (!isRuleRelevant(rule, projectType, combinedText, requirements)) {
      continue;
    }
    const evaluation = evaluateChecklistRule(rule, requestText, requirements);
    if (evaluation.status === "specified") {
      continue;
    }
    const duplicateExists = existingQuestions.some(
      (q) => areQuestionsSimilar(q.text, rule.suggested_question)
    );
    if (duplicateExists) {
      dedupedQuestionsCount += 1;
    }
    findings.push({
      id: `mr_${findings.length + 1}`,
      item: rule.item,
      category: rule.category,
      status: evaluation.status,
      importance: rule.importance,
      reason: evaluation.status === "partial" ? rule.reasonPartial : rule.reasonMissing,
      suggested_question: duplicateExists ? null : rule.suggested_question,
      ...duplicateExists ? { already_asked_by_ai: true } : {},
      ...evaluation.matchedSignals.length > 0 ? { matched_signals: evaluation.matchedSignals } : {}
    });
  }
  return { findings, dedupedQuestionsCount };
}

// server/trust/config/vagueTerms.config.ts
var DEFAULT_VAGUE_TERM_RULES = [
  {
    id: "vt_quickly",
    term: "quickly",
    phrases: ["quickly", "quick turnaround", "as quick as possible"],
    category: "timeline_ambiguity",
    reason: "No concrete delivery date or milestone schedule is specified.",
    suggested_question: "What is your expected delivery date or target launch window?",
    severity: "high",
    excludePhrases: ["load quickly", "loads quickly", "respond quickly"]
  },
  {
    id: "vt_soon",
    term: "soon",
    phrases: ["soon", "asap", "as soon as possible", "right away", "urgently", "in no time"],
    category: "timeline_ambiguity",
    reason: "Relative urgency does not define an actionable deadline or launch date.",
    suggested_question: "What specific calendar date or week are you aiming to launch?",
    severity: "high",
    excludePhrases: ["as soon as it is ready", "soon after launch"]
  },
  {
    id: "vt_limited_budget",
    term: "limited budget",
    phrases: ["limited budget", "tight budget", "small budget", "low budget", "budget is limited", "on a budget"],
    category: "budget_ambiguity",
    reason: "Budget constraints are mentioned without a numeric range or ceiling.",
    suggested_question: "What budget range have you allocated for this project?",
    severity: "high"
  },
  {
    id: "vt_affordable",
    term: "affordable",
    phrases: ["affordable", "inexpensive", "cost-effective", "cheap", "economical", "reasonable price"],
    category: "budget_ambiguity",
    reason: '"Affordable" varies widely by scope and does not establish a clear budget range.',
    suggested_question: "What approximate budget range feels realistic for your team?",
    severity: "high"
  },
  {
    id: "vt_modern",
    term: "modern",
    phrases: ["modern", "contemporary", "fresh look", "up-to-date look"],
    category: "design_subjectivity",
    reason: '"Modern" is subjective and can mean minimalist, editorial, bold, or glassmorphic.',
    suggested_question: "Can you share 2\u20133 reference websites whose visual style you want to emulate?",
    severity: "medium",
    excludePhrases: ["modern browser", "modern browsers", "mid-century modern", "modernize legacy"]
  },
  {
    id: "vt_sleek_clean",
    term: "clean",
    phrases: ["clean", "sleek", "minimal", "nice looking", "good looking", "attractive"],
    category: "design_subjectivity",
    reason: "Visual adjectives do not specify layout density, typography, or brand direction.",
    suggested_question: "Do you have brand guidelines, color preferences, or example sites for the look and feel?",
    severity: "medium",
    excludePhrases: [
      "clean energy",
      "clean water",
      "clean up",
      "clean-up",
      "dry clean",
      "clean data",
      "minimal viable"
    ]
  },
  {
    id: "vt_professional",
    term: "professional",
    phrases: ["professional", "polished", "corporate look", "premium look"],
    category: "quality_subjectivity",
    reason: '"Professional" does not specify visual tone, copywriting standards, or feature depth.',
    suggested_question: "Which existing sites or brands represent the level of polish you are aiming for?",
    severity: "medium",
    excludePhrases: [
      "licensed professional",
      "medical professional",
      "healthcare professional",
      "legal professional",
      "certified professional",
      "professional services",
      "for professionals"
    ]
  },
  {
    id: "vt_user_friendly",
    term: "user-friendly",
    phrases: ["user-friendly", "user friendly", "easy to use", "intuitive", "smooth experience"],
    category: "usability_subjectivity",
    reason: "Usability goals are stated without defining user flows, accessibility needs, or key tasks.",
    suggested_question: "What are the top 2\u20133 tasks a visitor must be able to complete effortlessly?",
    severity: "medium"
  },
  {
    id: "vt_simple",
    term: "simple",
    phrases: ["simple", "basic", "straightforward", "lightweight"],
    category: "scope_ambiguity",
    reason: '"Simple" often hides assumptions about pages, admin controls, or edge cases.',
    suggested_question: "Which specific pages, user actions, and admin capabilities are in vs. out of scope?",
    severity: "medium",
    excludePhrases: [
      "simple storage service",
      "simple mail transfer",
      "simple text"
    ]
  },
  {
    id: "vt_high_quality",
    term: "high quality",
    phrases: ["high quality", "high-quality", "top quality", "best-in-class", "world-class", "premium"],
    category: "quality_subjectivity",
    reason: "Quality expectations are stated without measurable performance, accessibility, or QA criteria.",
    suggested_question: "What specific quality benchmarks matter most (e.g., page speed, WCAG accessibility, mobile polish)?",
    severity: "low",
    excludePhrases: ["high quality photos", "high-quality photos", "high quality images"]
  },
  {
    id: "vt_scalable",
    term: "scalable",
    phrases: ["scalable", "future-proof", "future proof", "handle growth"],
    category: "technical_ambiguity",
    reason: "Scalability targets are unquantified (expected users, traffic spikes, or data volume).",
    suggested_question: "What expected user volume, concurrent traffic, or growth over the next 12 months should we plan for?",
    severity: "medium",
    suppressIfContextHas: ["concurrent users", "requests per second", "rps", "monthly visitors"]
  },
  {
    id: "vt_seamless",
    term: "seamless",
    phrases: ["seamless", "seamlessly", "effortless", "frictionless"],
    category: "integration_ambiguity",
    reason: '"Seamless" does not clarify sync frequency, error handling, or third-party API constraints.',
    suggested_question: "Which exact systems need to connect, and does data need to sync in real time or in batches?",
    severity: "medium"
  },
  {
    id: "vt_fast",
    term: "fast",
    phrases: ["fast", "blazing fast", "super fast", "snappy"],
    category: "performance_ambiguity",
    reason: "Speed expectations are stated without latency, Core Web Vitals, or load-time targets.",
    suggested_question: "Are there specific page-load speed or performance targets we need to meet?",
    severity: "low",
    excludePhrases: ["fast food", "fast-food", "fasting", "fast forward", "fast-paced"]
  },
  {
    id: "vt_flexible",
    term: "flexible",
    phrases: ["flexible", "customizable", "adaptable", "easy to update"],
    category: "scope_ambiguity",
    reason: "Flexibility can imply either minor text edits or a full modular page builder / CMS.",
    suggested_question: "Which parts of the site or app do you need to edit yourself without a developer?",
    severity: "medium"
  },
  {
    id: "vt_etc",
    term: "etc.",
    phrases: ["etc.", "etc", "and so on", "and more", "things like that", "similar features"],
    category: "scope_ambiguity",
    reason: "Open-ended phrasing leaves additional features or pages undefined.",
    suggested_question: "Could you list every remaining page or feature covered by that open-ended item?",
    severity: "high"
  }
];

// server/trust/vagueTermEngine.ts
function buildPhraseRegex(phrase) {
  const escaped = escapeRegExp(phrase.trim()).replace(/\s+/g, "\\s+");
  const startsWithWord = /^[a-z0-9]/i.test(phrase.trim());
  const endsWithWord = /[a-z0-9]$/i.test(phrase.trim());
  const prefix = startsWithWord ? "\\b" : "(?:^|\\s|[,;(])";
  const suffix = endsWithWord ? "\\b" : "(?=$|\\s|[.,;:!?)])";
  return new RegExp(`${prefix}(${escaped})${suffix}`, "gi");
}
function isExcludedByPhraseContext(sourceLower, matchStart, matchEnd, rule) {
  if (rule.excludePhrases && rule.excludePhrases.length > 0) {
    const windowStart = Math.max(0, matchStart - 32);
    const windowEnd = Math.min(sourceLower.length, matchEnd + 32);
    const localWindow = sourceLower.slice(windowStart, windowEnd);
    for (const excluded of rule.excludePhrases) {
      const excludedLower = excluded.toLowerCase();
      let idx = localWindow.indexOf(excludedLower);
      while (idx !== -1) {
        const absStart = windowStart + idx;
        const absEnd = absStart + excludedLower.length;
        if (matchStart >= absStart && matchEnd <= absEnd) {
          return true;
        }
        idx = localWindow.indexOf(excludedLower, idx + 1);
      }
    }
  }
  if (rule.suppressIfContextHas && rule.suppressIfContextHas.length > 0) {
    const windowStart = Math.max(0, matchStart - 75);
    const windowEnd = Math.min(sourceLower.length, matchEnd + 75);
    const contextSlice = sourceLower.slice(windowStart, windowEnd);
    if (rule.suppressIfContextHas.some((token) => contextSlice.includes(token.toLowerCase()))) {
      return true;
    }
  }
  return false;
}
function detectVagueTerms(requestText, rules = DEFAULT_VAGUE_TERM_RULES) {
  if (!requestText || !requestText.trim()) {
    return [];
  }
  const sourceLower = requestText.toLowerCase();
  const candidates = [];
  for (const rule of rules) {
    const sortedPhrases = [...rule.phrases].sort((a, b) => b.length - a.length);
    for (const phrase of sortedPhrases) {
      if (!phrase.trim()) continue;
      const regex = buildPhraseRegex(phrase);
      let match;
      while ((match = regex.exec(requestText)) !== null) {
        const captured = match[1] ?? match[0];
        const offsetInMatch = match[0].indexOf(captured);
        const matchStart = match.index + Math.max(0, offsetInMatch);
        const matchEnd = matchStart + captured.length;
        if (isExcludedByPhraseContext(sourceLower, matchStart, matchEnd, rule)) {
          continue;
        }
        candidates.push({
          rule,
          matchedTerm: requestText.slice(matchStart, matchEnd),
          matchStart,
          matchEnd
        });
      }
    }
  }
  candidates.sort(
    (a, b) => a.matchStart - b.matchStart || b.matchEnd - b.matchStart - (a.matchEnd - a.matchStart)
  );
  const accepted = [];
  for (const hit of candidates) {
    const overlapsAccepted = accepted.some(
      (prev) => hit.matchStart < prev.matchEnd && hit.matchEnd > prev.matchStart
    );
    if (!overlapsAccepted) {
      accepted.push(hit);
    }
  }
  const seenRuleIds = /* @__PURE__ */ new Set();
  const findings = [];
  for (const hit of accepted) {
    if (seenRuleIds.has(hit.rule.id)) {
      continue;
    }
    seenRuleIds.add(hit.rule.id);
    const clause = extractClauseAroundSpan(requestText, hit.matchStart, hit.matchEnd);
    findings.push({
      id: `vt_${findings.length + 1}`,
      term: hit.matchedTerm,
      category: hit.rule.category,
      source_quote: clause.text,
      start: clause.start,
      end: clause.end,
      reason: hit.rule.reason,
      suggested_question: hit.rule.suggested_question,
      severity: hit.rule.severity
    });
  }
  return findings;
}

// server/trust/trustOrchestrator.ts
var TRUST_ENGINE_VERSION = "1.0.0";
function normalizeRequirements(raw) {
  if (!Array.isArray(raw)) return [];
  const normalized = [];
  for (const item of raw) {
    if (typeof item === "string") {
      const text = item.trim();
      if (text) normalized.push({ text });
    } else if (item && typeof item === "object" && typeof item.text === "string") {
      const text = item.text.trim();
      if (text) {
        normalized.push({
          id: item.id,
          category: item.category,
          text,
          label: item.label,
          quote: item.quote ?? null,
          start: item.start ?? null,
          end: item.end ?? null
        });
      }
    }
  }
  return normalized;
}
function normalizeQuestions(raw) {
  if (!Array.isArray(raw)) return [];
  const normalized = [];
  for (const item of raw) {
    if (typeof item === "string") {
      const text = item.trim();
      if (text) normalized.push({ text });
    } else if (item && typeof item === "object" && typeof item.text === "string") {
      const text = item.text.trim();
      if (text) {
        normalized.push({
          id: item.id,
          point_id: item.point_id ?? null,
          text,
          priority: item.priority,
          status: item.status
        });
      }
    }
  }
  return normalized;
}
async function runTrustAnalysis(input, options = {}) {
  const requestText = input.requestText.trim();
  const requirements = normalizeRequirements(input.requirements);
  const existingQuestions = normalizeQuestions(input.questions);
  const { projectType, source: projectTypeSource } = resolveProjectType(
    requestText,
    input.projectType,
    requirements
  );
  const vagueTerms = detectVagueTerms(requestText, options.vagueTermRules);
  const allPriorQuestions = [
    ...existingQuestions,
    ...vagueTerms.map((vt) => ({ text: vt.suggested_question }))
  ];
  const { findings: missingRequirements, dedupedQuestionsCount: missingDeduped } = detectMissingRequirements({
    requestText,
    projectType,
    requirements,
    existingQuestions: allPriorQuestions,
    checklist: options.projectChecklist
  });
  const useAiProvider = Boolean(input.useAiContradictions && options.aiContradictionProvider);
  const { findings: rawContradictions, aiUsed, aiFallbackUsed } = await detectContradictions({
    requestText,
    requirements,
    rules: options.contradictionRules,
    aiContradictionProvider: useAiProvider ? options.aiContradictionProvider : null,
    timeoutMs: options.aiTimeoutMs
  });
  let contradictionDeduped = 0;
  const contradictions = rawContradictions.map((finding) => {
    const alreadyAsked = existingQuestions.some(
      (q) => areQuestionsSimilar(q.text, finding.suggested_question)
    );
    if (alreadyAsked) contradictionDeduped += 1;
    return finding;
  });
  const missingOnlyCount = missingRequirements.filter((m) => m.status === "missing").length;
  const partialCount = missingRequirements.filter((m) => m.status === "partial").length;
  const directConflictCount = contradictions.filter(
    (c) => c.type === "direct_contradiction"
  ).length;
  const potentialConflictCount = contradictions.filter(
    (c) => c.type === "potential_conflict"
  ).length;
  return {
    projectType,
    projectTypeSource,
    vagueTerms,
    missingRequirements,
    contradictions,
    summary: {
      vagueCount: vagueTerms.length,
      missingCount: missingOnlyCount,
      partialCount,
      conflictCount: contradictions.length,
      directConflictCount,
      potentialConflictCount
    },
    meta: {
      ruleEngineVersion: TRUST_ENGINE_VERSION,
      aiContradictionCheckUsed: aiUsed,
      aiFallbackUsed,
      dedupedQuestionsCount: missingDeduped + contradictionDeduped
    }
  };
}

// server/utils/validation.ts
var VALID_PROJECT_TYPE_INPUTS = /* @__PURE__ */ new Set([
  "website",
  "site",
  "marketing_site",
  "web_app",
  "webapp",
  "web_application",
  "application",
  "saas",
  "auto"
]);
function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function validateTextItemArray(value, fieldName) {
  if (value === void 0) {
    return { valid: true, items: [] };
  }
  if (!Array.isArray(value)) {
    return { valid: false, error: `"${fieldName}" must be an array.` };
  }
  if (value.length > 100) {
    return { valid: false, error: `"${fieldName}" must contain 100 items or fewer.` };
  }
  for (let i = 0; i < value.length; i++) {
    const entry = value[i];
    const isString = typeof entry === "string";
    const isValidObj = isPlainObject(entry) && typeof entry.text === "string";
    if (!isString && !isValidObj) {
      return {
        valid: false,
        error: `Each item in "${fieldName}" must be a string or an object with a string "text" property.`
      };
    }
  }
  return { valid: true, items: value };
}
function formatAiErrorMessage(error) {
  const rawMessage = error instanceof Error && error.message ? error.message : "Could not reach the analysis service. Please try again.";
  try {
    const parsed = JSON.parse(rawMessage);
    if (parsed?.error?.message) {
      const code = Number(parsed.error.code);
      const statusCode = code === 503 || code === 429 ? code : 502;
      return { statusCode, message: parsed.error.message };
    }
  } catch {
  }
  const lower = rawMessage.toLowerCase();
  if (lower.includes("unavailable") || lower.includes("high demand") || lower.includes("503")) {
    return {
      statusCode: 503,
      message: "The AI analysis service is temporarily busy. Please retry in a moment."
    };
  }
  if (lower.includes("timed out")) {
    return {
      statusCode: 504,
      message: "The AI analysis service timed out. Please try again."
    };
  }
  return { statusCode: 500, message: rawMessage };
}

// server/routes/briefPipeline.ts
import { Type } from "@google/genai";
var FIELD_SPECS = [
  {
    key: "project_type",
    label: "Project Type",
    priority: "high",
    missingQuestion: "What kind of project are we building (e.g. business website, online store, portfolio)?",
    unclearQuestion: "Could you confirm exactly what type of site or product you need?"
  },
  {
    key: "goal",
    label: "Goal",
    priority: "high",
    missingQuestion: "What is the main goal of this project, and what should it achieve for you?",
    unclearQuestion: "Could you tell me more specifically what this project should achieve?"
  },
  {
    key: "audience",
    label: "Audience",
    priority: "medium",
    missingQuestion: "Who are the main users or customers this is for?",
    unclearQuestion: "Could you describe your target audience in more detail?"
  },
  {
    key: "pages_features",
    label: "Pages & Features",
    priority: "high",
    missingQuestion: "Which pages, sections or features do you need?",
    unclearQuestion: "Could you list the exact pages, sections or features you need?"
  },
  {
    key: "design",
    label: "Design",
    priority: "medium",
    missingQuestion: "Do you have branding, colours or reference sites you like for the design?",
    unclearQuestion: "Could you share reference sites, colours or branding that show the look you want?"
  },
  {
    key: "content",
    label: "Content",
    priority: "medium",
    missingQuestion: "Who will provide the text, images, logo and any product details?",
    unclearQuestion: "Could you confirm which content (text, images, logo, products) you will provide and which you need from me?"
  },
  {
    key: "budget",
    label: "Budget",
    priority: "high",
    missingQuestion: "What budget or budget range do you have in mind for this project?",
    unclearQuestion: "Could you confirm a specific budget amount or range?"
  },
  {
    key: "deadline",
    label: "Deadline",
    priority: "high",
    missingQuestion: "When do you need the project launched, and is that date fixed?",
    unclearQuestion: "Could you confirm a specific launch date or timeframe?"
  },
  {
    key: "platform",
    label: "Platform",
    priority: "medium",
    missingQuestion: "Do you have a preferred platform or technology (e.g. WordPress, Shopify, custom code)?",
    unclearQuestion: "Could you confirm which platform or technology you want this built on?"
  },
  {
    key: "integrations",
    label: "Integrations",
    priority: "medium",
    missingQuestion: "Do you need any integrations, such as payments, booking, forms, social media or other tools?",
    unclearQuestion: "Could you confirm exactly which integrations or third-party tools you need?"
  },
  {
    key: "hosting_domain",
    label: "Hosting & Domain",
    priority: "low",
    missingQuestion: "Do you already have hosting and a domain, or should I arrange them?",
    unclearQuestion: "Could you confirm who will provide or buy the hosting and domain?"
  },
  {
    key: "maintenance",
    label: "Maintenance",
    priority: "low",
    missingQuestion: "Will you need support, updates or maintenance after launch?",
    unclearQuestion: "Could you confirm what support or maintenance you expect after launch?"
  }
];
var FIELD_KEYS = FIELD_SPECS.map((spec) => spec.key);
var WEBSITE_CHECKLIST_ITEMS = [
  { key: "number_of_pages", label: "Number of pages" },
  { key: "page_list", label: "Page list" },
  { key: "responsive", label: "Mobile & tablet" },
  { key: "logo_branding", label: "Logo & branding" },
  { key: "text_content", label: "Text content" },
  { key: "images_media", label: "Images & media" },
  { key: "contact_method", label: "Contact method" },
  { key: "ecommerce", label: "E-commerce" },
  { key: "payment_gateway", label: "Payment gateway" },
  { key: "admin_editing", label: "Admin editing (CMS)" },
  { key: "user_accounts", label: "User accounts" },
  { key: "languages", label: "Languages" },
  { key: "seo_analytics", label: "SEO & analytics" },
  { key: "domain", label: "Domain" },
  { key: "hosting", label: "Hosting" },
  { key: "post_launch_support", label: "Post-launch support" }
];
var WEBSITE_CHECKLIST_KEYS = WEBSITE_CHECKLIST_ITEMS.map((item) => item.key);
function locateExactSubstring(source, quote) {
  if (typeof quote !== "string") {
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
      end: idx + trimmed.length
    };
  }
  idx = source.toLowerCase().indexOf(trimmed.toLowerCase());
  if (idx !== -1) {
    const exactSlice = source.slice(idx, idx + trimmed.length);
    return {
      quote: exactSlice,
      start: idx,
      end: idx + exactSlice.length
    };
  }
  return { quote: null, start: null, end: null };
}
function sanitizeStatus(status) {
  if (status === "Confirmed" || status === "Unclear" || status === "Missing") {
    return status;
  }
  return "Unclear";
}
function cleanText(value, max) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}
var THREE_STEP_ANALYSIS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    fields: {
      type: Type.ARRAY,
      description: "Exactly 12 entries, one per field, in the fixed order given in the instructions.",
      items: {
        type: Type.OBJECT,
        properties: {
          field: { type: Type.STRING },
          status: { type: Type.STRING, enum: ["Confirmed", "Unclear", "Missing"] },
          value: { type: Type.STRING, nullable: true },
          quote: { type: Type.STRING, nullable: true },
          reason: { type: Type.STRING }
        },
        required: ["field", "status", "value", "quote", "reason"]
      }
    },
    vague_terms: {
      type: Type.ARRAY,
      description: "Every vague word or phrase a developer could not act on without asking the client.",
      items: {
        type: Type.OBJECT,
        properties: {
          term: { type: Type.STRING },
          field: { type: Type.STRING },
          reason: { type: Type.STRING }
        },
        required: ["term", "field", "reason"]
      }
    },
    website_checklist: {
      type: Type.ARRAY,
      description: "All 16 items in the fixed order if the project is a website type; otherwise an empty array.",
      items: {
        type: Type.OBJECT,
        properties: {
          item: { type: Type.STRING },
          status: { type: Type.STRING, enum: ["Covered", "Unclear", "Missing"] },
          quote: { type: Type.STRING, nullable: true },
          reason: { type: Type.STRING }
        },
        required: ["item", "status", "quote", "reason"]
      }
    }
  },
  required: ["fields", "vague_terms", "website_checklist"]
};
var THREE_STEP_SYSTEM_INSTRUCTION = `You are BriefReady's request analyser. Freelancers paste in a client's project request, and you work out which project details the client has clearly given, which are vague, and which are missing. Complete all three tasks below.

\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
TASK 1 \u2013 Analyse the 12 project fields
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
Analyse the client request against EXACTLY these 12 fields, in this order:
1. project_type \u2013 what is being built (e.g. business website, online store, portfolio)
2. goal \u2013 why the client wants it / what it should achieve
3. audience \u2013 who will use it
4. pages_features \u2013 pages, sections or functions required
5. design \u2013 look and feel, branding, colours, reference sites
6. content \u2013 who provides text, images, logo, products
7. budget \u2013 amount or range
8. deadline \u2013 launch date or timeframe
9. platform \u2013 technology or builder (WordPress, Shopify, custom code, etc.)
10. integrations \u2013 payments, booking, forms, social media, third-party tools
11. hosting_domain \u2013 who provides or buys hosting and the domain
12. maintenance \u2013 support or updates after launch

For each field, choose ONE status:
- "Confirmed": the client stated it clearly and specifically enough to act on.
- "Unclear": the client mentioned it, but it is vague, subjective, incomplete or open to more than one reading (e.g. "modern look", "ASAP", "affordable", "something like Amazon", "a few pages").
- "Missing": the client did not mention it at all.

If one sentence covers several fields, you may reuse the same quote. Return all 12 fields, even when most are Missing.

\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
TASK 2 \u2013 Flag vague terms
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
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
Do not flag words that are already specific (e.g. "5 pages", "by 15 January", "\u20B925,000").

\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
TASK 3 \u2013 Website checklist
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
Only if the project is a website, online store, web app or landing page: check the request against EVERY item below and report all 16, in this order. Never skip an item.
1. number_of_pages \u2013 how many pages
2. page_list \u2013 names of the pages (Home, About, Contact\u2026)
3. responsive \u2013 works on mobile and tablet
4. logo_branding \u2013 logo, brand colours, fonts
5. text_content \u2013 who writes the website text
6. images_media \u2013 who provides photos, videos, icons
7. contact_method \u2013 contact form, WhatsApp, phone, email, map
8. ecommerce \u2013 selling products online, cart, product count
9. payment_gateway \u2013 which payment methods (Razorpay, Stripe, UPI\u2026)
10. admin_editing \u2013 can the client edit content themselves (CMS)
11. user_accounts \u2013 customer login or sign-up
12. languages \u2013 which languages the site needs
13. seo_analytics \u2013 SEO setup, Google Analytics
14. domain \u2013 who owns or buys the domain name
15. hosting \u2013 who provides and pays for hosting
16. post_launch_support \u2013 maintenance, updates, training

Status for each item:
- "Covered": the client clearly addressed it.
- "Unclear": the client mentioned it vaguely.
- "Missing": not mentioned.
If the project is NOT a website type, set "website_checklist" to an empty array [].

\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
RULES FOR ALL TASKS
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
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

Example, for "Need a modern website for my bakery with a few pages, should go live ASAP. Customers should be able to order cakes online. Budget is \u20B925,000." (output cut short to show the format):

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
function parseStrictJson(text) {
  const unfenced = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  const parsed = JSON.parse(unfenced);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Analysis response was not a JSON object.");
  }
  return parsed;
}
function normaliseFields(rawText, parsed) {
  const byKey = /* @__PURE__ */ new Map();
  for (const raw of Array.isArray(parsed.fields) ? parsed.fields : []) {
    if (raw && typeof raw.field === "string" && FIELD_KEYS.includes(raw.field) && !byKey.has(raw.field)) {
      byKey.set(raw.field, raw);
    }
  }
  return FIELD_SPECS.map((spec) => {
    const raw = byKey.get(spec.key);
    let status = raw ? sanitizeStatus(raw.status) : "Missing";
    if (status === "Missing") {
      return {
        spec,
        status,
        value: null,
        reason: cleanText(raw?.reason, 300) ?? `The client did not mention ${spec.label.toLowerCase()}.`,
        span: { quote: null, start: null, end: null }
      };
    }
    const span = locateExactSubstring(rawText, raw?.quote);
    if (status === "Confirmed" && span.quote === null) {
      status = "Unclear";
    }
    return {
      spec,
      status,
      value: cleanText(raw?.value, 200),
      reason: cleanText(raw?.reason, 300) ?? "",
      span
    };
  });
}
function normaliseVagueTerms(rawText, parsed) {
  const seen = /* @__PURE__ */ new Set();
  const terms = [];
  for (const raw of Array.isArray(parsed.vague_terms) ? parsed.vague_terms : []) {
    if (!raw || typeof raw.field !== "string" || !FIELD_KEYS.includes(raw.field)) continue;
    const span = locateExactSubstring(rawText, raw.term);
    if (span.quote === null || span.start === null || span.end === null) continue;
    const dedupeKey = `${span.quote.toLowerCase()}|${raw.field}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    terms.push({
      term: span.quote,
      field: raw.field,
      reason: cleanText(raw.reason, 300) ?? "What exactly is meant here?",
      start: span.start,
      end: span.end
    });
    if (terms.length >= 40) break;
  }
  return terms;
}
function normaliseWebsiteChecklist(rawText, parsed) {
  const rawList = Array.isArray(parsed.website_checklist) ? parsed.website_checklist : [];
  const byKey = /* @__PURE__ */ new Map();
  for (const raw of rawList) {
    if (raw && typeof raw.item === "string" && WEBSITE_CHECKLIST_KEYS.includes(raw.item) && !byKey.has(raw.item)) {
      byKey.set(raw.item, raw);
    }
  }
  if (byKey.size === 0) return [];
  return WEBSITE_CHECKLIST_ITEMS.map(({ key, label }) => {
    const raw = byKey.get(key);
    let status = raw?.status === "Covered" || raw?.status === "Unclear" || raw?.status === "Missing" ? raw.status : raw ? "Unclear" : "Missing";
    if (status === "Missing") {
      return {
        item: key,
        label,
        status,
        quote: null,
        start: null,
        end: null,
        reason: cleanText(raw?.reason, 300) ?? `${label} not mentioned.`
      };
    }
    const span = locateExactSubstring(rawText, raw?.quote);
    if (status === "Covered" && span.quote === null) {
      status = "Unclear";
    }
    return {
      item: key,
      label,
      status,
      quote: span.quote,
      start: span.start,
      end: span.end,
      reason: cleanText(raw?.reason, 300) ?? ""
    };
  });
}
var WRITER_PRIORITY_RANK = {
  critical: 0,
  important: 1,
  nice_to_have: 2
};
var WRITER_TO_CLIENT_PRIORITY = {
  critical: "high",
  important: "medium",
  nice_to_have: "low"
};
var MAX_QUESTIONS = 10;
var QUESTIONS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    questions: {
      type: Type.ARRAY,
      description: "Questions for the client, all critical first, then important, then nice_to_have. At most 10.",
      maxItems: String(MAX_QUESTIONS),
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          priority: { type: Type.STRING, enum: ["critical", "important", "nice_to_have"] },
          question: { type: Type.STRING },
          options: { type: Type.ARRAY, maxItems: "4", items: { type: Type.STRING } },
          covers: { type: Type.ARRAY, items: { type: Type.STRING } },
          why_it_matters: { type: Type.STRING }
        },
        required: ["id", "priority", "question", "options", "covers", "why_it_matters"],
        propertyOrdering: ["id", "priority", "question", "options", "covers", "why_it_matters"]
      }
    }
  },
  required: ["questions"]
};
var QUESTION_WRITER_INSTRUCTION = `You are BriefReady's question writer. A freelancer has received a project request from a client. Another step has already found which details are Unclear or Missing. Your job is to write the questions the freelancer will send to the client so the project can be scoped properly.

You will receive:
1. CLIENT_REQUEST \u2013 the client's original message
2. ANALYSIS \u2013 JSON with "fields", "vague_terms" and "website_checklist", each item marked Confirmed/Covered, Unclear or Missing

\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
WHAT TO DO
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
1. Collect every item marked "Unclear" or "Missing" from "fields" and "website_checklist", plus every entry in "vague_terms".
2. Merge items that ask about the same thing into ONE question. Example: field "budget" Missing + vague term "affordable" \u2192 one budget question. Field "hosting_domain" Missing + checklist "domain" Missing + checklist "hosting" Missing \u2192 one question.
3. Never ask about anything marked "Confirmed" or "Covered".
4. Give each question a priority:
   - "critical": scope and what is being built (project_type, pages_features, number_of_pages, page_list, ecommerce), budget, deadline
   - "important": content, design, platform, integrations, payment_gateway, contact_method, user_accounts, admin_editing
   - "nice_to_have": audience, goal, languages, seo_analytics, domain, hosting, maintenance, post_launch_support
   If a lower-priority item blocks a critical decision (e.g. ecommerce is wanted but payment method is unknown), move it up one level.
5. Sort the questions: all critical first, then important, then nice_to_have.

\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
HOW TO WRITE EACH QUESTION
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
- Write for a non-technical client: plain, friendly, polite English. No jargon (say "online payments", not "payment gateway integration"; say "update the website yourself", not "CMS").
- One topic per question, max 25 words.
- When the client used a vague word, refer to it gently using their own words: "You mentioned a 'modern' look \u2013 could you share 2\u20133 websites you like?"
- Make questions easy to answer. Where it helps, give 2\u20134 short answer options the client can pick from. Always let them answer in their own words too.
- Options must be neutral and realistic. Use \u20B9 for money. For budget, give ranges, e.g. "Under \u20B920k", "\u20B920k\u201350k", "\u20B950k\u20131L", "Above \u20B91L".
- Do not suggest prices, technologies or features the client never hinted at as if they were decided. Options are choices, not recommendations.
- Do not invent facts about the client or their business.
- Aim for no more than 10 questions. If there are more items, merge further or drop nice_to_have ones.

\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
OUTPUT
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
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
function buildAnalysisPayload(fields, vagueTerms, checklist) {
  return {
    fields: fields.map((f) => ({
      field: f.spec.key,
      status: f.status,
      value: f.value,
      quote: f.span.quote,
      reason: f.reason
    })),
    vague_terms: vagueTerms.map(({ term, field, reason }) => ({ term, field, reason })),
    website_checklist: checklist.map(({ item, status, quote, reason }) => ({ item, status, quote, reason }))
  };
}
function hasOpenItems(fields, vagueTerms, checklist) {
  return vagueTerms.length > 0 || fields.some((f) => f.status !== "Confirmed") || checklist.some((c) => c.status !== "Covered");
}
function cleanStringList(value, maxItems, maxLength) {
  if (!Array.isArray(value)) return [];
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const entry of value) {
    const text = cleanText(entry, maxLength);
    if (!text || seen.has(text.toLowerCase())) continue;
    seen.add(text.toLowerCase());
    out.push(text);
    if (out.length >= maxItems) break;
  }
  return out;
}
function normaliseWrittenQuestions(parsed, fields, vagueTerms, checklist) {
  const openNames = /* @__PURE__ */ new Set();
  const closedNames = /* @__PURE__ */ new Set();
  fields.forEach((f) => (f.status === "Confirmed" ? closedNames : openNames).add(f.spec.key));
  checklist.forEach((c) => (c.status === "Covered" ? closedNames : openNames).add(c.item));
  vagueTerms.forEach((v) => openNames.add(v.term.toLowerCase()));
  const pointIdByField = new Map(fields.map((f, index) => [f.spec.key, `p${index + 1}`]));
  const vagueFieldByTerm = new Map(vagueTerms.map((v) => [v.term.toLowerCase(), v.field]));
  const kept = [];
  for (const raw of Array.isArray(parsed.questions) ? parsed.questions : []) {
    if (!raw) continue;
    const text = cleanText(raw.question, 400);
    if (!text) continue;
    const writerPriority = raw.priority === "critical" || raw.priority === "important" || raw.priority === "nice_to_have" ? raw.priority : "important";
    const rawCovers = cleanStringList(raw.covers, 12, 80);
    const covers = rawCovers.filter((name) => openNames.has(name) || openNames.has(name.toLowerCase()));
    if (covers.length === 0 && rawCovers.some((name) => closedNames.has(name))) continue;
    let pointId = null;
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
      status: "pending",
      author: "ai",
      options: options.length >= 2 ? options : [],
      covers,
      why_it_matters: cleanText(raw.why_it_matters, 300),
      rank: WRITER_PRIORITY_RANK[writerPriority]
    });
  }
  return kept.map((q, index) => ({ q, index })).sort((a, b) => a.q.rank - b.q.rank || a.index - b.index).slice(0, MAX_QUESTIONS).map(({ q: { rank: _rank, ...rest } }, index) => ({ id: `q${index + 1}`, ...rest }));
}
function buildTemplateQuestions(fields) {
  return fields.map((f, index) => ({ f, pointId: `p${index + 1}` })).filter(({ f }) => f.status !== "Confirmed").map(({ f, pointId }, index) => ({
    id: `q${index + 1}`,
    point_id: pointId,
    text: f.status === "Missing" ? f.spec.missingQuestion : f.span.quote ? `You mentioned "${f.span.quote}". ${f.spec.unclearQuestion}` : f.spec.unclearQuestion,
    priority: f.spec.priority,
    status: "pending",
    author: "ai",
    options: [],
    covers: [f.spec.key],
    why_it_matters: null
  }));
}
async function writeClientQuestions(ai, model, rawText, fields, vagueTerms, checklist) {
  if (!hasOpenItems(fields, vagueTerms, checklist)) return [];
  try {
    const response = await ai.models.generateContent({
      model,
      contents: `CLIENT_REQUEST:
${rawText}

ANALYSIS:
${JSON.stringify(buildAnalysisPayload(fields, vagueTerms, checklist), null, 2)}`,
      config: {
        systemInstruction: QUESTION_WRITER_INSTRUCTION,
        responseMimeType: "application/json",
        responseSchema: QUESTIONS_SCHEMA
      }
    });
    const responseText = (response.text ?? "").trim();
    const parsed = parseStrictJson(responseText);
    const questions = normaliseWrittenQuestions(parsed, fields, vagueTerms, checklist);
    if (questions.length > 0) return questions;
    console.error("Question writer returned no usable questions; using template questions.");
  } catch (error) {
    console.error("Question writer failed; using template questions:", error);
  }
  return buildTemplateQuestions(fields);
}
var BRIEF_SECTIONS = [
  { heading: "Project overview", items: ["project_type", "goal", "audience"] },
  {
    heading: "Scope and features",
    items: ["pages_features", "number_of_pages", "page_list", "ecommerce", "user_accounts", "contact_method", "admin_editing", "languages"]
  },
  { heading: "Design and content", items: ["design", "content", "logo_branding", "text_content", "images_media"] },
  {
    heading: "Technical setup",
    items: ["platform", "integrations", "payment_gateway", "responsive", "seo_analytics", "hosting_domain", "domain", "hosting"]
  },
  { heading: "Timeline and budget", items: ["deadline", "budget"] },
  { heading: "After launch", items: ["maintenance", "post_launch_support"] }
];
var TO_BE_CONFIRMED = "To be confirmed.";
var BRIEF_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    summary: { type: Type.STRING },
    sections: {
      type: Type.ARRAY,
      description: "Exactly 6 sections, in the fixed order given in the instructions.",
      minItems: "6",
      maxItems: "6",
      items: {
        type: Type.OBJECT,
        properties: {
          heading: { type: Type.STRING, enum: BRIEF_SECTIONS.map((s) => s.heading) },
          status: { type: Type.STRING, enum: ["Confirmed", "Partly confirmed", "To be confirmed"] },
          content: { type: Type.STRING },
          to_confirm: { type: Type.ARRAY, items: { type: Type.STRING } }
        },
        required: ["heading", "status", "content", "to_confirm"],
        propertyOrdering: ["heading", "status", "content", "to_confirm"]
      }
    }
  },
  required: ["title", "summary", "sections"],
  propertyOrdering: ["title", "summary", "sections"]
};
var BRIEF_WRITER_INSTRUCTION = `You are BriefReady's brief writer. You turn an analysed client request into a short, clear project brief that a freelancer can review, edit and share.

You will receive:
1. CLIENT_REQUEST \u2013 the client's original message
2. ANALYSIS \u2013 JSON with "fields", "vague_terms" and "website_checklist", each item marked Confirmed/Covered, Unclear or Missing

\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
WHAT TO WRITE
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
Write the brief in EXACTLY these 6 sections, in this order, each built from the listed fields and checklist items:
1. "Project overview" \u2013 project_type, goal, audience
2. "Scope and features" \u2013 pages_features, number_of_pages, page_list, ecommerce, user_accounts, contact_method, admin_editing, languages
3. "Design and content" \u2013 design, content, logo_branding, text_content, images_media
4. "Technical setup" \u2013 platform, integrations, payment_gateway, responsive, seo_analytics, hosting_domain, domain, hosting
5. "Timeline and budget" \u2013 deadline, budget
6. "After launch" \u2013 maintenance, post_launch_support

\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
STRICT RULES
\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501
- Write "content" ONLY from items marked Confirmed or Covered. Use the client's facts; you may rephrase them into clear, neutral sentences.
- NEVER add details, numbers, features, technologies, dates or prices the client did not state. No "typically", "we recommend" or "likely".
- Every Unclear or Missing item in a section goes into that section's "to_confirm" list as a short phrase, e.g. "Launch date (client said 'ASAP')", "Payment method for online orders", "Number of pages".
- For Unclear items, mention the client's vague word in brackets so the freelancer sees why.
- Section "status":
  - "Confirmed" \u2013 everything in the section is Confirmed/Covered
  - "Partly confirmed" \u2013 some Confirmed, some Unclear/Missing
  - "To be confirmed" \u2013 nothing Confirmed
- If a section has nothing confirmed, set "content" to "To be confirmed." exactly.
- "title": a short project name from confirmed facts only (e.g. "Bakery website with online cake ordering"). If project_type is Missing, use "Untitled project".
- "summary": 1\u20132 sentences stating only confirmed facts.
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
function collectBriefItems(fields, vagueTerms, checklist) {
  const vagueByField = /* @__PURE__ */ new Map();
  for (const v of vagueTerms) {
    if (!vagueByField.has(v.field)) vagueByField.set(v.field, v.term);
  }
  const items = /* @__PURE__ */ new Map();
  for (const f of fields) {
    items.set(f.spec.key, {
      key: f.spec.key,
      label: f.spec.label,
      confirmed: f.status === "Confirmed",
      fact: f.status === "Confirmed" ? f.value ?? f.span.quote : null,
      vagueWord: f.status === "Unclear" ? vagueByField.get(f.spec.key) ?? f.span.quote : null
    });
  }
  for (const c of checklist) {
    items.set(c.item, {
      key: c.item,
      label: c.label,
      confirmed: c.status === "Covered",
      fact: c.status === "Covered" ? c.reason || c.quote : null,
      vagueWord: c.status === "Unclear" ? c.quote : null
    });
  }
  return items;
}
function sectionStatus(items) {
  const confirmedCount = items.filter((i) => i.confirmed).length;
  if (items.length > 0 && confirmedCount === items.length) return "Confirmed";
  return confirmedCount > 0 ? "Partly confirmed" : "To be confirmed";
}
function fallbackToConfirm(items) {
  return items.filter((i) => !i.confirmed).map((i) => i.vagueWord ? `${i.label} (client said '${i.vagueWord}')` : i.label);
}
function fallbackContent(items) {
  const facts = items.filter((i) => i.confirmed && i.fact).map((i) => {
    const fact = i.fact.replace(/\.+$/, "");
    return `${i.label}: ${fact}.`;
  });
  return facts.length ? facts.join(" ") : TO_BE_CONFIRMED;
}
function capitalise(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
function buildTemplateBrief(fields, vagueTerms, checklist) {
  const items = collectBriefItems(fields, vagueTerms, checklist);
  const sections = BRIEF_SECTIONS.map(({ heading, items: keys }) => {
    const sectionItems = keys.map((k) => items.get(k)).filter((i) => Boolean(i));
    const status = sectionStatus(sectionItems);
    return {
      heading,
      status,
      content: status === "To be confirmed" ? TO_BE_CONFIRMED : fallbackContent(sectionItems),
      to_confirm: fallbackToConfirm(sectionItems)
    };
  });
  const projectType = items.get("project_type");
  const title = projectType?.confirmed && projectType.fact ? capitalise(projectType.fact).slice(0, 140) : "Untitled project";
  const summaryFacts = ["project_type", "goal", "audience"].map((k) => items.get(k)).filter((i) => Boolean(i?.confirmed && i.fact)).map((i) => `${i.label}: ${i.fact.replace(/\.+$/, "")}.`);
  return {
    title,
    summary: summaryFacts.length ? summaryFacts.join(" ") : "Nothing is confirmed yet.",
    sections
  };
}
function normaliseBrief(parsed, fields, vagueTerms, checklist) {
  const items = collectBriefItems(fields, vagueTerms, checklist);
  const template = buildTemplateBrief(fields, vagueTerms, checklist);
  const rawSections = Array.isArray(parsed.sections) ? parsed.sections : [];
  const rawByHeading = /* @__PURE__ */ new Map();
  for (const raw of rawSections) {
    const heading = typeof raw?.heading === "string" ? raw.heading.trim().toLowerCase() : "";
    if (heading && !rawByHeading.has(heading)) rawByHeading.set(heading, raw);
  }
  const sections = BRIEF_SECTIONS.map(({ heading, items: keys }, index) => {
    const raw = rawByHeading.get(heading.toLowerCase()) ?? rawSections[index];
    const sectionItems = keys.map((k) => items.get(k)).filter((i) => Boolean(i));
    const status = sectionStatus(sectionItems);
    const openCount = sectionItems.filter((i) => !i.confirmed).length;
    const modelContent = cleanText(raw?.content, 1200);
    const content = status === "To be confirmed" ? TO_BE_CONFIRMED : modelContent && modelContent !== TO_BE_CONFIRMED ? modelContent : template.sections[index].content;
    const modelToConfirm = cleanStringList(raw?.to_confirm, 20, 160);
    const to_confirm = openCount === 0 ? [] : modelToConfirm.length ? modelToConfirm : template.sections[index].to_confirm;
    return { heading, status, content, to_confirm };
  });
  const projectType = items.get("project_type");
  const projectTypeMissing = !fields.some((f) => f.spec.key === "project_type" && f.status !== "Missing");
  const title = projectTypeMissing ? "Untitled project" : cleanText(parsed.title, 140) ?? (projectType?.fact ? capitalise(projectType.fact).slice(0, 140) : "Untitled project");
  return {
    title,
    summary: cleanText(parsed.summary, 500) ?? template.summary,
    sections
  };
}
async function writeProjectBrief(ai, model, rawText, fields, vagueTerms, checklist) {
  try {
    const response = await ai.models.generateContent({
      model,
      contents: `CLIENT_REQUEST:
${rawText}

ANALYSIS:
${JSON.stringify(buildAnalysisPayload(fields, vagueTerms, checklist), null, 2)}`,
      config: {
        systemInstruction: BRIEF_WRITER_INSTRUCTION,
        responseMimeType: "application/json",
        responseSchema: BRIEF_SCHEMA
      }
    });
    const parsed = parseStrictJson((response.text ?? "").trim());
    return normaliseBrief(parsed, fields, vagueTerms, checklist);
  } catch (error) {
    console.error("Brief writer failed; using template brief:", error);
    return buildTemplateBrief(fields, vagueTerms, checklist);
  }
}
async function completeThreeStepAnalysis(params) {
  const { ai, model, rawText, parsed } = params;
  const fields = normaliseFields(rawText, parsed);
  const vague_terms = normaliseVagueTerms(rawText, parsed);
  const website_checklist = normaliseWebsiteChecklist(rawText, parsed);
  const points = fields.map((f, index) => ({
    id: `p${index + 1}`,
    category: f.spec.label,
    text: f.status === "Confirmed" ? f.value ?? f.reason : f.status === "Unclear" ? [f.value, f.reason].filter(Boolean).join(" \u2014 ") || `${f.spec.label} needs clarifying.` : f.reason,
    label: f.status.toLowerCase(),
    quote: f.span.quote,
    start: f.span.start,
    end: f.span.end
  }));
  const [questions, brief] = await Promise.all([
    writeClientQuestions(ai, model, rawText, fields, vague_terms, website_checklist),
    writeProjectBrief(ai, model, rawText, fields, vague_terms, website_checklist)
  ]);
  const checklist = fields.filter((f) => f.status === "Confirmed" && f.value).map((f, index) => ({
    id: `c${index + 1}`,
    text: `${f.spec.label}: ${f.value}`,
    done: false
  }));
  const scoreUnits = fields.reduce(
    (sum, f) => sum + (f.status === "Confirmed" ? 1 : f.status === "Unclear" ? 0.5 : 0),
    0
  );
  const readiness_score = Math.round(scoreUnits / FIELD_SPECS.length * 100);
  return {
    title: brief.title,
    brief,
    request_text: rawText,
    readiness_score,
    fields: fields.map((f) => ({
      field: f.spec.key,
      status: f.status,
      value: f.value,
      quote: f.span.quote,
      reason: f.reason
    })),
    vague_terms,
    website_checklist,
    points,
    questions,
    checklist
  };
}

// server/routes/analyseRoutes.ts
var DEFAULT_ANALYSIS_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.6-flash",
  "gemini-3.8-flash",
  "gemini-3.7-flash"
];
function sanitizeLabel(label) {
  if (label === "confirmed" || label === "unclear" || label === "missing") {
    return label;
  }
  return "unclear";
}
function sanitizePriority(priority) {
  if (priority === "high" || priority === "medium" || priority === "low") {
    return priority;
  }
  return "medium";
}
async function generateWithFallbackModels(params) {
  const { ai, models, contents, timeoutMs } = params;
  let lastError = null;
  for (const model of models) {
    let timer;
    try {
      const response = await Promise.race([
        ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction: THREE_STEP_SYSTEM_INSTRUCTION,
            responseMimeType: "application/json",
            responseSchema: THREE_STEP_ANALYSIS_SCHEMA
          }
        }),
        new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Analysis service timed out on ${model}. Please retry.`)),
            timeoutMs
          );
        })
      ]);
      const responseText = (response.text ?? "").trim();
      if (!responseText) {
        lastError = new Error("Analysis service returned an empty response. Please retry.");
        continue;
      }
      return { text: responseText, modelUsed: model };
    } catch (error) {
      const status = error?.status;
      if (status === 401 || status === 403) {
        throw error;
      }
      lastError = error;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  throw lastError ?? new Error("Could not reach the analysis service. Please try again.");
}
function createAnalyseRouter(deps) {
  const router = Router();
  router.post("/", async (req, res) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: "Request body must be a JSON object." });
      return;
    }
    const rawText = typeof req.body.requestText === "string" ? req.body.requestText.trim() : "";
    if (!rawText) {
      res.status(400).json({ error: "Please paste a client project request before analysing." });
      return;
    }
    if (rawText.length > 12e3) {
      res.status(400).json({ error: "Client message must be 12,000 characters or fewer." });
      return;
    }
    const projectType = typeof req.body.projectType === "string" ? req.body.projectType : void 0;
    try {
      const ai = deps.resolveAiClient();
      const { text: responseText, modelUsed } = await generateWithFallbackModels({
        ai,
        models: deps.analysisModels,
        contents: `Analyse this client project request:

${rawText}`,
        timeoutMs: deps.analysisTimeoutMs
      });
      const rawParsed = parseStrictJson(responseText);
      if (Array.isArray(rawParsed.fields)) {
        const threeStep = await completeThreeStepAnalysis({
          ai,
          model: modelUsed,
          rawText,
          parsed: rawParsed
        });
        const trust2 = await runTrustAnalysis(
          {
            requestText: rawText,
            projectType,
            requirements: threeStep.points,
            questions: threeStep.questions,
            checklist: threeStep.checklist,
            useAiContradictions: Boolean(req.body.useAiContradictions)
          },
          {
            ...deps.trustOptions,
            aiContradictionProvider: deps.resolveContradictionProvider()
          }
        );
        res.json({
          ...threeStep,
          trust: trust2
        });
        return;
      }
      const parsed = rawParsed;
      const points = (Array.isArray(parsed.points) ? parsed.points : []).slice(0, 40).map((pt, index) => {
        const label = sanitizeLabel(pt.label);
        const span = label === "missing" ? { quote: null, start: null, end: null } : locateExactSubstring(rawText, pt.quote);
        return {
          id: typeof pt.id === "string" && pt.id.trim() ? pt.id.trim() : `p${index + 1}`,
          category: typeof pt.category === "string" && pt.category.trim() ? pt.category.trim().slice(0, 60) : "General",
          text: typeof pt.text === "string" && pt.text.trim() ? pt.text.trim().slice(0, 400) : "Untitled requirement",
          label,
          quote: span.quote,
          start: span.start,
          end: span.end
        };
      });
      const questions = (Array.isArray(parsed.questions) ? parsed.questions : []).slice(0, 25).map((q, index) => ({
        id: typeof q.id === "string" && q.id.trim() ? q.id.trim() : `q${index + 1}`,
        point_id: typeof q.point_id === "string" && q.point_id.trim() ? q.point_id.trim() : null,
        text: typeof q.text === "string" && q.text.trim() ? q.text.trim().slice(0, 500) : "Could you clarify this requirement?",
        priority: sanitizePriority(q.priority),
        status: "pending",
        author: "ai"
      }));
      const checklist = (Array.isArray(parsed.checklist) ? parsed.checklist : []).slice(0, 40).map((item, index) => ({
        id: typeof item.id === "string" && item.id.trim() ? item.id.trim() : `c${index + 1}`,
        text: typeof item.text === "string" && item.text.trim() ? item.text.trim().slice(0, 250) : "Confirmed deliverable",
        done: false
      }));
      const rawScore = Number(parsed.readiness_score);
      const readiness_score = Number.isFinite(rawScore) ? Math.max(0, Math.min(100, Math.round(rawScore))) : 40;
      const title = typeof parsed.title === "string" && parsed.title.trim() ? parsed.title.trim().slice(0, 140) : "Client Project Brief";
      const trust = await runTrustAnalysis(
        {
          requestText: rawText,
          projectType,
          requirements: points,
          questions,
          checklist,
          useAiContradictions: Boolean(req.body.useAiContradictions)
        },
        {
          ...deps.trustOptions,
          aiContradictionProvider: deps.resolveContradictionProvider()
        }
      );
      res.json({
        title,
        request_text: rawText,
        readiness_score,
        points,
        questions,
        checklist,
        trust
      });
    } catch (error) {
      console.error("Error analysing brief:", error);
      const { statusCode, message } = formatAiErrorMessage(error);
      res.status(statusCode).json({ error: message });
    }
  });
  return router;
}

// server/routes/portalRoutes.ts
import { Router as Router2 } from "express";
function generatePortalId() {
  return `br_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
function sanitizePoints(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 60).map((item, idx) => {
    const pt = isPlainObject(item) ? item : {};
    const label = pt.label === "confirmed" || pt.label === "unclear" || pt.label === "missing" ? pt.label : "unclear";
    return {
      id: typeof pt.id === "string" && pt.id.trim() ? pt.id.trim() : `p${idx + 1}`,
      category: typeof pt.category === "string" && pt.category.trim() ? pt.category.trim().slice(0, 60) : "General",
      text: typeof pt.text === "string" && pt.text.trim() ? pt.text.trim().slice(0, 500) : "Requirement",
      label,
      quote: typeof pt.quote === "string" ? pt.quote.slice(0, 600) : null,
      start: typeof pt.start === "number" ? pt.start : null,
      end: typeof pt.end === "number" ? pt.end : null,
      userAdded: Boolean(pt.userAdded)
    };
  });
}
function sanitizeQuestions(raw, existingQuestions = []) {
  if (!Array.isArray(raw)) return [];
  const existingMap = new Map(existingQuestions.map((q) => [q.id, q]));
  return raw.slice(0, 40).map((item, idx) => {
    const q = isPlainObject(item) ? item : {};
    const id = typeof q.id === "string" && q.id.trim() ? q.id.trim() : `q${idx + 1}`;
    const prev = existingMap.get(id);
    const priority = q.priority === "high" || q.priority === "medium" || q.priority === "low" ? q.priority : "medium";
    const status = q.status === "pending" || q.status === "answered" || q.status === "needs_review" || q.status === "follow_up_required" || q.status === "approved" ? q.status : "pending";
    return {
      id,
      point_id: typeof q.point_id === "string" && q.point_id.trim() ? q.point_id.trim() : null,
      text: typeof q.text === "string" && q.text.trim() ? q.text.trim().slice(0, 600) : "Clarification required",
      priority,
      status,
      author: q.author === "developer" || q.author === "client" || q.author === "ai" ? q.author : prev?.author ?? "ai",
      clientAnswer: typeof q.clientAnswer === "string" ? q.clientAnswer : prev?.clientAnswer,
      answeredAt: typeof q.answeredAt === "string" ? q.answeredAt : prev?.answeredAt
    };
  });
}
function sanitizeDeliverables(raw, existingChecklist = []) {
  if (!Array.isArray(raw)) return [];
  const existingMap = new Map(existingChecklist.map((c) => [c.id, c]));
  return raw.slice(0, 60).map((item, idx) => {
    const d = isPlainObject(item) ? item : {};
    const id = typeof d.id === "string" && d.id.trim() ? d.id.trim() : `c${idx + 1}`;
    const prev = existingMap.get(id);
    return {
      id,
      text: typeof d.text === "string" && d.text.trim() ? d.text.trim().slice(0, 300) : "Deliverable",
      done: Boolean(d.done),
      clientConfirmed: typeof d.clientConfirmed === "boolean" ? d.clientConfirmed : prev?.clientConfirmed
    };
  });
}
function createPortalRouter(store) {
  const router = Router2();
  router.post("/", (req, res) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: "Request body must be a JSON object." });
      return;
    }
    const rawText = typeof req.body.request_text === "string" ? req.body.request_text.trim() : "";
    if (!rawText) {
      res.status(400).json({ error: '"request_text" is required to open a client portal.' });
      return;
    }
    const requestedId = typeof req.body.portalId === "string" && /^[a-zA-Z0-9_-]{3,80}$/.test(req.body.portalId) ? req.body.portalId : null;
    const existing = requestedId ? store.get(requestedId) : null;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const session = {
      id: existing?.id ?? requestedId ?? generatePortalId(),
      title: typeof req.body.title === "string" && req.body.title.trim() ? req.body.title.trim().slice(0, 160) : existing?.title ?? "Client Project Brief",
      request_text: rawText.slice(0, 12e3),
      readiness_score: Number.isFinite(Number(req.body.readiness_score)) ? Math.max(0, Math.min(100, Math.round(Number(req.body.readiness_score)))) : existing?.readiness_score ?? 40,
      initial_readiness_score: Number.isFinite(Number(req.body.initial_readiness_score)) ? Math.max(0, Math.min(100, Math.round(Number(req.body.initial_readiness_score)))) : existing?.initial_readiness_score ?? 40,
      points: sanitizePoints(req.body.points),
      questions: sanitizeQuestions(req.body.questions, existing?.questions),
      checklist: sanitizeDeliverables(req.body.checklist, existing?.checklist),
      trust: isPlainObject(req.body.trust) ? req.body.trust : existing?.trust ?? null,
      messages: existing?.messages ?? [],
      clientRating: existing?.clientRating ?? null,
      clientConfirmedAt: existing?.clientConfirmedAt ?? null,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    };
    const saved = store.save(session);
    res.status(existing ? 200 : 201).json(saved);
  });
  router.get("/:portalId", (req, res) => {
    const session = store.get(req.params.portalId);
    if (!session) {
      res.status(404).json({ error: "Client portal session not found." });
      return;
    }
    res.json(session);
  });
  router.post("/:portalId/questions", (req, res) => {
    const session = store.get(req.params.portalId);
    if (!session) {
      res.status(404).json({ error: "Client portal session not found." });
      return;
    }
    if (!isPlainObject(req.body) || typeof req.body.text !== "string" || !req.body.text.trim()) {
      res.status(400).json({ error: 'Question "text" must be a non-empty string.' });
      return;
    }
    const questionText = req.body.text.trim().slice(0, 600);
    const priority = req.body.priority === "high" || req.body.priority === "medium" || req.body.priority === "low" ? req.body.priority : "high";
    const pointId = typeof req.body.point_id === "string" && req.body.point_id.trim() ? req.body.point_id.trim() : null;
    const senderName = typeof req.body.senderName === "string" && req.body.senderName.trim() ? req.body.senderName.trim().slice(0, 80) : "Developer";
    const newQuestion = {
      id: `dev-q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      point_id: pointId,
      text: questionText,
      priority,
      status: "pending",
      author: "developer"
    };
    session.questions = [...session.questions, newQuestion];
    if (req.body.postToThread !== false) {
      const msg = {
        id: `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        sender: "developer",
        senderName,
        text: questionText,
        createdAt: (/* @__PURE__ */ new Date()).toISOString(),
        relatedQuestionId: newQuestion.id
      };
      session.messages = [...session.messages, msg];
    }
    session.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    const saved = store.save(session);
    res.status(201).json({ question: newQuestion, session: saved });
  });
  router.post("/:portalId/messages", (req, res) => {
    const session = store.get(req.params.portalId);
    if (!session) {
      res.status(404).json({ error: "Client portal session not found." });
      return;
    }
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: "Request body must be a JSON object." });
      return;
    }
    const sender = req.body.sender === "developer" || req.body.sender === "client" ? req.body.sender : null;
    if (!sender) {
      res.status(400).json({ error: '"sender" must be either "developer" or "client".' });
      return;
    }
    const text = typeof req.body.text === "string" ? req.body.text.trim() : "";
    if (!text) {
      res.status(400).json({ error: 'Message "text" must be non-empty.' });
      return;
    }
    const senderName = typeof req.body.senderName === "string" && req.body.senderName.trim() ? req.body.senderName.trim().slice(0, 80) : sender === "developer" ? "Developer" : "Client";
    const msg = {
      id: `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      sender,
      senderName,
      text: text.slice(0, 2e3),
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      relatedQuestionId: typeof req.body.relatedQuestionId === "string" ? req.body.relatedQuestionId : null
    };
    session.messages = [...session.messages, msg];
    session.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    const saved = store.save(session);
    res.status(201).json({ message: msg, session: saved });
  });
  router.post("/:portalId/client-response", (req, res) => {
    const session = store.get(req.params.portalId);
    if (!session) {
      res.status(404).json({ error: "Client portal session not found." });
      return;
    }
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: "Request body must be a JSON object." });
      return;
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const clientName = typeof req.body.clientName === "string" && req.body.clientName.trim() ? req.body.clientName.trim().slice(0, 80) : "Client";
    if (req.body.rating !== void 0 && req.body.rating !== null) {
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
        feedback: typeof req.body.rating.feedback === "string" ? req.body.rating.feedback.trim().slice(0, 1e3) : "",
        ratedBy: clientName,
        ratedAt: now
      };
    }
    let answeredCount = 0;
    if (Array.isArray(req.body.answers)) {
      const answerMap = /* @__PURE__ */ new Map();
      for (const entry of req.body.answers) {
        if (isPlainObject(entry) && typeof entry.questionId === "string" && typeof entry.answer === "string" && entry.answer.trim()) {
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
          status: "answered"
        };
      });
    }
    if (Array.isArray(req.body.confirmedDeliverableIds)) {
      const confirmedSet = new Set(
        req.body.confirmedDeliverableIds.filter((id) => typeof id === "string")
      );
      session.checklist = session.checklist.map(
        (item) => confirmedSet.has(item.id) ? { ...item, clientConfirmed: true } : item
      );
    }
    if (Array.isArray(req.body.confirmedPointIds)) {
      const pointSet = new Set(
        req.body.confirmedPointIds.filter((id) => typeof id === "string")
      );
      session.points = session.points.map(
        (pt) => pointSet.has(pt.id) ? { ...pt, label: "confirmed" } : pt
      );
    }
    if (req.body.confirmBrief === true) {
      session.clientConfirmedAt = now;
    }
    const note = typeof req.body.note === "string" ? req.body.note.trim().slice(0, 2e3) : "";
    const summaryParts = [];
    if (answeredCount > 0) {
      summaryParts.push(`Answered ${answeredCount} question${answeredCount === 1 ? "" : "s"}.`);
    }
    if (session.clientRating && req.body.rating) {
      summaryParts.push(`Rated brief clarity ${session.clientRating.score}/5.`);
    }
    if (req.body.confirmBrief === true) {
      summaryParts.push("Confirmed project brief details.");
    }
    if (note) {
      summaryParts.push(note);
    }
    if (summaryParts.length > 0) {
      session.messages = [
        ...session.messages,
        {
          id: `msg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          sender: "client",
          senderName: clientName,
          text: summaryParts.join(" "),
          createdAt: now
        }
      ];
    }
    session.updatedAt = now;
    const saved = store.save(session);
    res.json({ session: saved });
  });
  return router;
}

// server/routes/trustRoutes.ts
import { Router as Router3 } from "express";
function createTrustRouter(deps) {
  const router = Router3();
  router.post("/analyze", async (req, res) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: "Request body must be a JSON object." });
      return;
    }
    if (typeof req.body.requestText !== "string") {
      res.status(400).json({ error: '"requestText" must be a non-empty string.' });
      return;
    }
    const rawText = req.body.requestText.trim();
    if (!rawText) {
      res.status(400).json({ error: 'Please provide a non-empty "requestText" to analyse.' });
      return;
    }
    if (rawText.length > 12e3) {
      res.status(400).json({ error: "Client message must be 12,000 characters or fewer." });
      return;
    }
    let projectType;
    if (req.body.projectType !== void 0) {
      if (typeof req.body.projectType !== "string" || !req.body.projectType.trim()) {
        res.status(400).json({ error: '"projectType" must be a non-empty string when provided.' });
        return;
      }
      const normalizedKey = req.body.projectType.trim().toLowerCase().replace(/[\s-]+/g, "_");
      if (!VALID_PROJECT_TYPE_INPUTS.has(normalizedKey)) {
        res.status(400).json({
          error: 'Unsupported "projectType". Expected "website", "web_app", or "auto".'
        });
        return;
      }
      projectType = req.body.projectType;
    }
    const rawRequirements = req.body.requirements ?? req.body.points;
    const reqCheck = validateTextItemArray(rawRequirements, "requirements");
    if (!reqCheck.valid) {
      res.status(400).json({ error: reqCheck.error });
      return;
    }
    const qCheck = validateTextItemArray(req.body.questions, "questions");
    if (!qCheck.valid) {
      res.status(400).json({ error: qCheck.error });
      return;
    }
    const chkCheck = validateTextItemArray(req.body.checklist, "checklist");
    if (!chkCheck.valid) {
      res.status(400).json({ error: chkCheck.error });
      return;
    }
    try {
      const result = await runTrustAnalysis(
        {
          requestText: rawText,
          projectType,
          requirements: reqCheck.items,
          questions: qCheck.items,
          checklist: chkCheck.items,
          useAiContradictions: Boolean(req.body.useAiContradictions)
        },
        {
          ...deps.trustOptions,
          aiContradictionProvider: deps.resolveContradictionProvider()
        }
      );
      res.json(result);
    } catch (error) {
      console.error("Error running Trust & Rules analysis:", error);
      res.status(500).json({ error: "Trust analysis failed unexpectedly. Please try again." });
    }
  });
  return router;
}

// server/trust/aiContradictionProvider.ts
import { Type as Type2 } from "@google/genai";
var CONTRADICTION_SCHEMA = {
  type: Type2.OBJECT,
  properties: {
    contradictions: {
      type: Type2.ARRAY,
      items: {
        type: Type2.OBJECT,
        properties: {
          type: { type: Type2.STRING, enum: ["direct_contradiction", "potential_conflict"] },
          requirement_a: { type: Type2.STRING },
          requirement_b: { type: Type2.STRING },
          severity: { type: Type2.STRING, enum: ["high", "medium", "low"] },
          explanation: { type: Type2.STRING },
          suggested_question: { type: Type2.STRING }
        },
        required: [
          "type",
          "requirement_a",
          "requirement_b",
          "severity",
          "explanation",
          "suggested_question"
        ]
      }
    }
  },
  required: ["contradictions"]
};
var CONTRADICTION_SYSTEM_INSTRUCTION = `You are a disciplined software scoping analyst reviewing project requirements together.
Detect ONLY genuine direct contradictions or technical incompatibilities between requirements.
Rules:
- Do NOT flag requirements that can reasonably coexist.
- Distinguish "direct_contradiction" from "potential_conflict".
- Never pick one requirement over another; always phrase "suggested_question" neutrally.
- Quote or reference both sides in "requirement_a" and "requirement_b".
- Return an empty array if no conflicts exist.`;
var CONTRADICTION_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.6-flash"
];
function createGeminiContradictionProvider(getClient) {
  return async ({ requestText, requirements }) => {
    const ai = getClient();
    const formattedReqs = requirements.map((req, idx) => `${idx + 1}. ${req}`).join("\n");
    let lastError = null;
    for (const model of CONTRADICTION_MODELS) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: `Original request:
${requestText}

Extracted statements:
${formattedReqs}`,
          config: {
            systemInstruction: CONTRADICTION_SYSTEM_INSTRUCTION,
            responseMimeType: "application/json",
            responseSchema: CONTRADICTION_SCHEMA
          }
        });
        const text = (response.text ?? "").trim();
        if (!text) return [];
        const parsed = JSON.parse(text);
        return Array.isArray(parsed.contradictions) ? parsed.contradictions : [];
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError ?? new Error("AI contradiction provider unavailable.");
  };
}

// server/app.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path2.dirname(__filename);
var cachedAiClient = null;
function defaultGetAiClient() {
  if (!cachedAiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not configured on the server.");
    }
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
  }
  return cachedAiClient;
}
function createApiApp(deps = {}) {
  const app2 = express();
  app2.use(express.json({ limit: "1mb" }));
  app2.use((err, _req, res, next) => {
    if (err instanceof SyntaxError && "body" in err) {
      res.status(400).json({ error: "Malformed JSON request body." });
      return;
    }
    next(err);
  });
  const resolveAiClient = deps.getAiClient ?? defaultGetAiClient;
  const analysisTimeoutMs = deps.analysisTimeoutMs ?? 3e4;
  const configuredModel = process.env.GEMINI_MODEL?.trim();
  const analysisModels = deps.analysisModels ?? (configuredModel ? [configuredModel, ...DEFAULT_ANALYSIS_MODELS.filter((m) => m !== configuredModel)] : DEFAULT_ANALYSIS_MODELS);
  const resolveContradictionProvider = () => {
    if (deps.aiContradictionProvider !== void 0) {
      return deps.aiContradictionProvider;
    }
    if (!process.env.GEMINI_API_KEY) {
      return null;
    }
    return createGeminiContradictionProvider(resolveAiClient);
  };
  const defaultPersistencePath = deps.portalPersistencePath !== void 0 ? deps.portalPersistencePath : process.env.NODE_ENV === "test" ? null : process.env.VERCEL ? path2.join("/tmp", "briefready-portals.json") : path2.resolve(__dirname, "data", "portals.json");
  const portalStore = deps.portalStore ?? createPortalStore(defaultPersistencePath);
  app2.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      service: "briefready",
      trustEngineVersion: TRUST_ENGINE_VERSION
    });
  });
  app2.use(
    "/api/analyse",
    createAnalyseRouter({
      resolveAiClient,
      resolveContradictionProvider,
      analysisModels,
      analysisTimeoutMs,
      trustOptions: deps.trustOptions
    })
  );
  app2.use(
    "/api/trust",
    createTrustRouter({
      resolveContradictionProvider,
      trustOptions: deps.trustOptions
    })
  );
  app2.use("/api/portal", createPortalRouter(portalStore));
  return app2;
}

// server/vercelHandler.ts
var app = createApiApp();
var vercelHandler_default = app;
export {
  vercelHandler_default as default
};
