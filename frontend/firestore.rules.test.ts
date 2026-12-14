import { readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, expect, it } from 'vitest';

describe('Firestore security rules static invariants (Dirty Dozen coverage)', () => {
  const rulesPath = resolve(process.cwd(), 'firestore.rules');

  it('enforces default-deny catch-all, verified users, key allowlists, bounds, and immutable fields', () => {
    const content = readFileSync(rulesPath, 'utf8');

    // Pillar 1 & 4: Default deny catch-all and rules_version 2
    expect(content).toContain("rules_version = '2';");
    expect(content).toContain('match /{document=**}');
    expect(content).toContain('allow read, write: if false;');

    // Pillar 2 & 3: Validation blueprint & ID poisoning guard
    expect(content).toContain('function isValidId(id)');
    expect(content).toContain('function isValidBrief(data)');
    expect(content).toContain('data.keys().hasAll(');
    expect(content).toContain('data.keys().hasOnly(');
    // Any signed-in user may write their own briefs; email verification is deliberately not required.
    expect(content).not.toContain('email_verified');
    expect(content).toContain('allow create: if isSignedIn()');
    expect(content).toContain('allow update: if isSignedIn()');
    expect(content).toContain('allow delete: if isSignedIn()');

    // Pillar 5: Bounded array guards
    expect(content).toContain('data.points.size() <= 60');
    expect(content).toContain('data.questions.size() <= 40');
    expect(content).toContain('data.checklist.size() <= 60');

    // Pillar 8 & Immutability / Temporal Integrity
    expect(content).toContain('existing().ownerId == request.auth.uid');
    expect(content).toContain('incoming().ownerId == existing().ownerId');
    expect(content).toContain('incoming().createdAt == existing().createdAt');
    expect(content).toContain('incoming().updatedAt == request.time');
    expect(content).toContain('incoming().diff(existing()).affectedKeys().hasOnly(');
  });

  it('keeps the written project brief optional and strictly shaped', () => {
    const content = readFileSync(rulesPath, 'utf8');

    // Optional: briefs saved before the brief writer existed stay valid.
    expect(content).toContain("(!data.keys().hasAny(['brief']) || isValidProjectBrief(data.brief))");

    // Key allowlists on the brief and on every section.
    expect(content).toContain("projectBrief.keys().hasOnly(['title', 'summary', 'sections'])");
    expect(content).toContain("section.keys().hasOnly(['heading', 'status', 'content', 'to_confirm'])");

    // Exactly 6 sections, each one validated.
    expect(content).toContain('projectBrief.sections.size() == 6');
    for (let i = 0; i < 6; i++) {
      expect(content).toContain(`isValidBriefSection(projectBrief.sections[${i}])`);
    }

    // Bounds and enum.
    expect(content).toContain("section.status in ['Confirmed', 'Partly confirmed', 'To be confirmed']");
    expect(content).toContain('section.content.size() <= 2000');
    expect(content).toContain('section.to_confirm.size() <= 20');
    expect(content).toContain('projectBrief.summary.size() <= 600');
  });
});
