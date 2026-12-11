import type { ContradictionRule } from '../types.ts';

/**
 * Configurable rule-based contradiction & technical incompatibility rules.
 * Evaluates pairs of statements/requirements together rather than in isolation.
 */
export const DEFAULT_CONTRADICTION_RULES: ContradictionRule[] = [
  {
    id: 'contra_offline_vs_realtime',
    type: 'potential_conflict',
    severity: 'medium',
    sideALabel: 'Offline-only operation',
    sideBLabel: 'Real-time multi-device updates',
    sideAPatterns: [
      '\\b(?:completely|fully|strictly|100%)\\s+offline\\b',
      '\\bwork(?:s)?\\s+(?:completely\\s+)?offline\\b',
      '\\bno\\s+internet\\s+(?:connection|access)\\b',
      '\\boffline[- ]only\\b',
    ],
    sideBPatterns: [
      '\\breal[- ]?time\\s+(?:updates?|sync(?:hronization)?|data|notifications?|inventory)\\b',
      '\\blive\\s+(?:updates?|sync|collaboration|inventory|feed)\\b',
      '\\bupdates?\\s+from\\s+other\\s+devices\\b',
      '\\binstant\\s+sync\\b',
    ],
    compatibleIfPatterns: [
      '\\bsync(?:s|hronize)?\\s+when\\s+(?:back\\s+)?online\\b',
      '\\beventual\\s+consistency\\b',
      '\\boffline\\s+cache\\b.{0,40}\\breconnect\\b',
    ],
    explanation: 'Live updates across devices require network communication, which conflicts with strictly offline operation.',
    suggested_question: 'Should the application work offline locally and synchronize updates once network connectivity returns?',
  },
  {
    id: 'contra_no_auth_vs_user_accounts',
    type: 'direct_contradiction',
    severity: 'high',
    sideALabel: 'No authentication or user accounts',
    sideBLabel: 'User accounts, roles, or personal dashboards',
    sideAPatterns: [
      '\\bno\\s+(?:login|sign[- ]?in|authentication|user\\s+accounts?)\\b',
      '\\bwithout\\s+(?:any\\s+)?(?:login|authentication|accounts?)\\b',
      '\\bcompletely\\s+anonymous\\b',
    ],
    sideBPatterns: [
      '\\buser\\s+(?:accounts?|profiles?|dashboards?)\\b',
      '\\brole[- ]based\\s+(?:access|permissions?)\\b',
      '\\bpersonalized\\s+(?:dashboard|history|saved\\s+items)\\b',
      '\\bcustomer\\s+portal\\b',
    ],
    compatibleIfPatterns: [
      '\\bguest\\s+checkout\\b',
      '\\bpublic\\s+pages?\\s+require\\s+no\\s+login\\b',
      '\\bno\\s+login\\s+for\\s+(?:visitors|browsing)\\b',
    ],
    explanation: 'Requiring no authentication anywhere directly conflicts with maintaining personalized user accounts or role-based access.',
    suggested_question: 'Should browsing stay public without login while only specific roles or account holders authenticate?',
  },
  {
    id: 'contra_static_no_backend_vs_dynamic',
    type: 'potential_conflict',
    severity: 'high',
    sideALabel: 'Static-only / no backend requirement',
    sideBLabel: 'Dynamic backend-driven capabilities',
    sideAPatterns: [
      '\\bstatic\\s+(?:html\\s+)?(?:website|site|pages?)\\s+only\\b',
      '\\bno\\s+backend\\b',
      '\\bno\\s+server\\s+or\\s+database\\b',
      '\\bpure\\s+html(?:\\/css)?\\s+only\\b',
    ],
    sideBPatterns: [
      '\\buser\\s+(?:accounts?|login|dashboard)\\b',
      '\\bonline\\s+(?:payments?|checkout)\\b',
      '\\bbooking\\s+(?:system|calendar|engine)\\b',
      '\\breal[- ]?time\\s+(?:inventory|stock|chat)\\b',
      '\\bdatabase\\b',
    ],
    compatibleIfPatterns: [
      '\\bserverless\\b',
      '\\bthird[- ]party\\s+(?:embed|widget|formspree|stripe\\s+checkout)\\b',
    ],
    explanation: 'A strictly static site with no backend cannot natively store bookings, user accounts, or live inventory without third-party services or an API.',
    suggested_question: 'Would you like us to introduce a lightweight backend/managed service for dynamic features, or embed external third-party widgets?',
  },
  {
    id: 'contra_public_access_vs_private_data',
    type: 'direct_contradiction',
    severity: 'high',
    sideALabel: 'Open public visibility',
    sideBLabel: 'Private or confidential access control',
    sideAPatterns: [
      '\\banyone\\s+(?:can|should)\\s+(?:view|access|see)\\s+(?:all|every)\\b',
      '\\bpublicly\\s+(?:accessible|visible)\\s+to\\s+everyone\\b',
      '\\bno\\s+access\\s+restrictions?\\b',
    ],
    sideBPatterns: [
      '\\b(?:strictly\\s+)?(?:private|confidential|internal[- ]only|invite[- ]only)\\b',
      '\\bhipaa\\b',
      '\\brestricted\\s+to\\s+(?:authorized|approved|internal)\\b',
    ],
    explanation: 'Making all records openly visible to anyone directly contradicts strict privacy or invite-only access requirements.',
    suggested_question: 'Which specific content should be publicly visible versus restricted to authorized users?',
  },
  {
    id: 'contra_minimal_budget_vs_enterprise_scope',
    type: 'potential_conflict',
    severity: 'medium',
    sideALabel: 'Minimal / tightly constrained budget',
    sideBLabel: 'Broad multi-system or custom enterprise scope',
    sideAPatterns: [
      '\\b(?:very\\s+low|minimal|tiny|shoestring|limited)\\s+budget\\b',
      '\\bbudget\\s+is\\s+(?:very\\s+)?(?:limited|tight|small)\\b',
      '\\bunder\\s+(?:\\$|usd\\s*)?(?:500|1,?000)\\b',
    ],
    sideBPatterns: [
      '\\b(?:native\\s+)?(?:ios|android|mobile)\\s+apps?\\b.{0,60}\\b(?:web|admin)\\b',
      '\\bmulti[- ]vendor\\s+marketplace\\b',
      '\\bcustom\\s+(?:erp|crm|ai\\s+(?:engine|assistant)|video\\s+streaming)\\b',
      '\\bfull\\s+e[- ]?commerce\\b.{0,60}\\b(?:custom\\s+cms|inventory\\s+sync|erp)\\b',
    ],
    explanation: 'A tightly constrained budget may not support building multiple platforms or custom enterprise integrations in a single phase.',
    suggested_question: 'If budget is fixed, which core features belong in Phase 1 versus a later phase?',
  },
  {
    id: 'contra_immediate_deadline_vs_large_scope',
    type: 'potential_conflict',
    severity: 'medium',
    sideALabel: 'Ultra-short delivery window',
    sideBLabel: 'Complex multi-feature build',
    sideAPatterns: [
      '\\b(?:by\\s+tomorrow|in\\s+[1-3]\\s+days?|this\\s+week(?:end)?|within\\s+48\\s+hours)\\b',
    ],
    sideBPatterns: [
      '\\b(?:e[- ]?commerce|payment\\s+gateway|booking\\s+system|user\\s+dashboard|custom\\s+cms|multi[- ]language)\\b',
    ],
    explanation: 'Delivering complex transactional or multi-role features within a few days creates high schedule risk.',
    suggested_question: 'Can we launch a smaller MVP within your target date and schedule the remaining features right after?',
  },
];

