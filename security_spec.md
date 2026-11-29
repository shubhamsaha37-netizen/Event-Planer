# Security Specification: Event Portal & Live Stage Firestore Rules

## 1. Master Source of Truth & Data Invariants
1. **Admin Authority**: Bootstrapped Admin is `shubhamsaha37@gmail.com` (verified email only: `request.auth.token.email_verified == true`), plus explicit `/admins/{uid}` documents created only by an existing Admin.
2. **Operator Authority**: Staff Cloud Sync operators exist only in `/operators/{uid}` with `active == true`, created/updated/deleted strictly by Admin. Staff cannot self-assign into `/admins` or `/operators`.
3. **Public vs Private Separation (PII Isolation)**:
   - `/event_public/{docId}` holds only non-PII event settings, pricing, schedule, kill switch, and display text (`allow get`, never `allow list`).
   - `/event_private/{docId}` holds `teamUsers`, `cashHandovers`, `onlineSettlements`, and `accountLedgerEntries` (`allow get` for verified Operators/Admin only; Staff updates restricted solely to financial ledger fields, never `teamUsers`).
   - `/registrations/{regId}` holds participant PII (`phone`, `email`, `address`, `paymentProofUrl`) and is restricted strictly to verified Admin/Operators.
4. **Relational Integrity & Atomicity**:
   - `/stage_scores/{scoreId}` and `/stage_awards/{awardId}` cannot be created for non-existent `/stage_lineup/{lineupItemId}` documents (`exists()` check).
   - Once a `StageScore` is `locked == true`, only `isAdmin()` may reopen/edit it (terminal state locking).
5. **Temporal Integrity & Immutability**:
   - Every create enforces `createdAt == request.time && updatedAt == request.time`.
   - Every update enforces `createdAt == existing().createdAt && updatedAt == request.time`.
   - Every write enforces `updatedByUid == request.auth.uid` (or `uid == request.auth.uid` for `/operator_requests/{uid}`).
6. **Anti-Update-Gap & Payload Bounds**:
   - Every string field checks `.size() <= MAX`; every list checks `.size() <= MAX`; every document path variable (`uid`, `docId`, `regId`, `itemId`, `scoreId`, `awardId`) passes `isValidId()`.
   - Every `create` verifies `keys().hasAll(...) && keys().hasOnly(...)`; every `update` begins with `isValid[Entity](incoming())` and checks `affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unverified Admin Email Spoof**: Signed-in user with `email: 'shubhamsaha37@gmail.com'` and `email_verified: false` attempts to read `/event_private/state` or write `/admins/spoofUid`.
2. **Self-Assigned Admin Escalation**: Regular verified user attempts `create` on `/admins/{theirUid}` `{ uid, email, grantedBy: 'self', createdAt: request.time }`.
3. **Self-Approved Operator Escalation**: Regular verified user attempts `create` on `/operators/{theirUid}` `{ uid, email, active: true, approvedBy: 'self' }`, or tries `update` on `/operator_requests/{theirUid}` setting `status: 'approved'`.
4. **Shadow Field Injection on Public Config**: Authenticated non-operator or operator sends `{ ..., ghostAdminFlag: true }` on `/event_public/config` (rejected by `hasOnly`).
5. **PII Scraping List Attack**: Signed-in non-operator user tries `list` or `get` on `/registrations` or `/event_private/state`.
6. **ID Poisoning Attack**: Attacker attempts `create` at `/registrations/` with a 200-char or slash-injected document ID failing `isValidId()`.
7. **Timestamp Forgery**: Authenticated operator tries `create` on `/registrations/reg1` with client timestamp `createdAt: Timestamp.fromMillis(1000)` instead of `request.time`.
8. **Immutable Field Tampering**: Operator tries `update` on `/registrations/reg1` changing `createdAt` or `id` or setting `updatedByUid` to someone else's UID.
9. **Staff Role Hijack via Private Ledger Update**: Active staff operator tries `update` on `/event_private/state` adding/modifying `teamUsers` (only financial ledger keys permitted for non-admin operators).
10. **Locked Score Bypass**: Staff operator tries `update` on `/stage_scores/score1` where `existing().locked == true` to alter `score` without Admin reopen.
11. **Orphan Stage Score Creation**: Operator attempts `create` on `/stage_scores/s1` referencing a non-existent `lineupItemId: 'ghost_item'`.
12. **Denial-of-Wallet Oversized String**: Operator attempts `create` on `/registrations/reg_big` with `scrutinyNote` > 500 chars or `paymentProofUrl` > 750,000 chars.
