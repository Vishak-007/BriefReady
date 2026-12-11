import type { BriefAnalysis } from '../types/brief';

export const BAKERY_SAMPLE_TEXT =
  'Hi, I need a modern website for my bakery in Coimbatore. It should have a menu page and a contact form. Please build it quickly, my budget is limited.';

export const STUDIO_SAMPLE_TEXT =
  'Hello! We are launching a boutique ceramic studio in Portland this autumn and want an online storefront with a workshop booking calendar and an editorial journal. We would like it to feel refined and tactile, ideally ready ahead of our holiday pop-up, and we are still figuring out payment and shipping details.';

export function createBakerySampleAnalysis(text: string = BAKERY_SAMPLE_TEXT): BriefAnalysis {
  const rawPoints = [
    {
      id: 'p1',
      category: 'Project Type',
      text: 'Website for a bakery in Coimbatore',
      label: 'confirmed' as const,
      quote: 'website for my bakery in Coimbatore',
    },
    {
      id: 'p2',
      category: 'Page',
      text: 'Menu page',
      label: 'confirmed' as const,
      quote: 'menu page',
    },
    {
      id: 'p3',
      category: 'Feature',
      text: 'Contact form',
      label: 'confirmed' as const,
      quote: 'contact form',
    },
    {
      id: 'p4',
      category: 'Design Style',
      text: "Client requested a 'modern' aesthetic without visual references",
      label: 'unclear' as const,
      quote: 'modern',
    },
    {
      id: 'p5',
      category: 'Timeline',
      text: "Requested 'quickly' with no target launch date",
      label: 'unclear' as const,
      quote: 'quickly',
    },
    {
      id: 'p6',
      category: 'Budget',
      text: "Client noted 'my budget is limited' without a specific range",
      label: 'unclear' as const,
      quote: 'my budget is limited',
    },
    {
      id: 'p7',
      category: 'Scope',
      text: 'Total number of pages beyond menu and contact',
      label: 'missing' as const,
      quote: null,
    },
    {
      id: 'p8',
      category: 'Content',
      text: 'Who provides bakery photos, menu items, and copy',
      label: 'missing' as const,
      quote: null,
    },
    {
      id: 'p9',
      category: 'Infrastructure',
      text: 'Domain registration and web hosting ownership',
      label: 'missing' as const,
      quote: null,
    },
    {
      id: 'p10',
      category: 'Sign-off',
      text: 'Definition of done and launch approval criteria',
      label: 'missing' as const,
      quote: null,
    },
  ];

  const points = rawPoints.map((pt) => {
    if (!pt.quote) {
      return { ...pt, start: null, end: null };
    }
    const idx = text.indexOf(pt.quote);
    if (idx === -1) {
      return { ...pt, quote: null, start: null, end: null };
    }
    return { ...pt, start: idx, end: idx + pt.quote.length };
  });

  return {
    title: 'Coimbatore Bakery Website',
    request_text: text,
    readiness_score: 42,
    initial_readiness_score: 42,
    points,
    questions: [
      {
        id: 'q1',
        point_id: 'p5',
        text: 'What is your target launch date or deadline for the website?',
        priority: 'high',
        status: 'pending',
      },
      {
        id: 'q2',
        point_id: 'p6',
        text: 'What budget range have you allocated for design and development?',
        priority: 'high',
        status: 'pending',
      },
      {
        id: 'q3',
        point_id: 'p7',
        text: 'Besides the Home, Menu, and Contact pages, are any other pages needed (e.g., About, Custom Orders, Gallery)?',
        priority: 'high',
        status: 'pending',
      },
      {
        id: 'q4',
        point_id: 'p8',
        text: 'Will you provide the bakery logo, menu text, and product photos, or do you need help creating them?',
        priority: 'medium',
        status: 'pending',
      },
      {
        id: 'q5',
        point_id: 'p4',
        text: "Can you share 2–3 example websites whose 'modern' style you like?",
        priority: 'medium',
        status: 'pending',
      },
      {
        id: 'q6',
        point_id: 'p9',
        text: 'Do you already own a domain name and hosting account, or should we set those up?',
        priority: 'low',
        status: 'pending',
      },
      {
        id: 'q7',
        point_id: 'p10',
        text: 'What needs to be completed and tested for you to consider the project finished and ready to launch?',
        priority: 'low',
        status: 'pending',
      },
    ],
    checklist: [
      { id: 'c1', text: 'Bakery website setup (Coimbatore)', done: false },
      { id: 'c2', text: 'Menu page', done: false },
      { id: 'c3', text: 'Contact form', done: false },
    ],
  };
}
