# BriefReady Security Specification (Phase 0)

## Data Invariants
1. Every document in `/briefs/{briefId}` must have a valid alphanumeric/underscore/hyphen document ID (`<= 128` chars) and an `ownerId` strictly matching `request.auth.uid`.
2. Writes require an authenticated user (`request.auth != null`). Email verification is not required; ownership checks (invariant 1 and 7) still limit every write to the user's own briefs.
3. `ownerId`, `createdAt`, `requestText`, and `initialReadinessScore` are immutable after document creation.
4. `createdAt` on create and `updatedAt` on create/update must strictly equal `request.time`.
5. String fields (`title <= 160`, `requestText <= 12000`) and arrays (`points <= 60`, `questions <= 40`, `checklist <= 60`) are strictly bounded against Denial-of-Wallet resource exhaustion.
6. The optional `brief` map may hold only `title` (`<= 160`), `summary` (`<= 600`) and `sections`, a list of exactly 6 maps. Each section may hold only `heading` (`<= 60`), `status` (one of `Confirmed`, `Partly confirmed`, `To be confirmed`), `content` (`<= 2000`) and `to_confirm` (`<= 20` strings).
7. Only the document owner may `get`, `list`, `create`, `update`, or `delete` their briefs. No blanket reads or cross-user access exist.

## Dirty Dozen Adversarial Payloads (Must All Be Denied)
1. **Unauthenticated Read**: `get /briefs/brief_1` with `auth == null` -> `PERMISSION_DENIED`.
2. **Cross-User Read**: User B attempts `get /briefs/brief_owner_A` -> `PERMISSION_DENIED`.
3. **Unscoped List Scrape**: User B attempts `list /briefs` without matching `ownerId == B` -> `PERMISSION_DENIED`.
4. **Identity Spoofing on Create**: User A creates `/briefs/brief_2` with `ownerId: "user_B"` -> `PERMISSION_DENIED`.
5. **Unauthenticated Write**: Create with `auth == null` -> `PERMISSION_DENIED`. (A signed-in user with an unverified email is allowed to write their own briefs.)
6. **Shadow / Ghost Field Injection**: Create payload includes extra key `isAdmin: true` -> `PERMISSION_DENIED`.
7. **ID Poisoning**: Create with 200-char or symbol-injected `{briefId}` (`brief$bad/id`) -> `PERMISSION_DENIED`.
8. **Backdated Timestamp Forgery**: Create with client-chosen `createdAt` != `request.time` -> `PERMISSION_DENIED`.
9. **Immutable Field Tampering**: Owner updates `ownerId`, `createdAt`, `requestText`, or `initialReadinessScore` -> `PERMISSION_DENIED`.
10. **Value Poisoning**: Owner updates `readinessScore` to `"100"` (string) or `999` (out of 0..100) -> `PERMISSION_DENIED`.
11. **Array Exhaustion**: Create/update with 65 items in `points` (> 60 limit) or non-map element `[ "bad" ]` -> `PERMISSION_DENIED`.
12. **Cross-User Delete**: User B attempts `delete /briefs/brief_owner_A` -> `PERMISSION_DENIED`.
13. **Brief Shape Poisoning**: Create/update with `brief.isAdmin: true`, 7 sections, a section `status: "Approved"`, or 3,000-char section `content` -> `PERMISSION_DENIED`.
