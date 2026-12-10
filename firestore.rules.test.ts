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
    expect(content).toContain('request.auth.token.email_verified == true');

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
});
