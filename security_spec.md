# Security Specification — Kokanarayanapalem Smart Gram Panchayat

## 1. Data Invariants
1. A user cannot self-assign `ward_member`, `sarpanch`, `secretary`, or `admin` roles on profile creation or update; only a verified admin (`vinaypidugu2005@gmail.com` with `email_verified == true` or `users/{uid}.role == 'admin'`) can change roles or ward assignments.
2. PII (phone numbers, emails, exact household addresses) is isolated in `users_private/{userId}` and `complaints_private/{complaintId}` and never exposed on public maps or general reads.
3. Ward Members can only update complaints assigned to their own `ward` (`userWard() == existing().ward`), never complaints from unrelated wards.
4. Complaint status transitions cannot skip back after terminal states (`Resolved` / `Rejected`) except via Sarpanch/Admin override or citizen reopen feedback.
5. Gram Sabha poll votes are keyed by `voterUid == request.auth.uid` so each authenticated user can vote at most once per poll (`allow create` only when `!exists(...)`, `allow update, delete: if false`).
6. Every document ID matches `^[a-zA-Z0-9_\-]+$` (<= 128 chars) and all timestamps match `request.time`.

## 2. Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Self-Role Escalation**: Citizen creates `/users/{uid}` with `role: "admin"`.
2. **Shadow Field Injection**: Citizen updates `/users/{uid}` adding `isVerifiedOfficial: true`.
3. **Spoofed Reporter UID**: Authenticated user creates `/complaints/C1` with `reporterUid: "otherUser"`.
4. **Cross-Ward Modification**: Ward 3 Member updates a complaint where `ward == 1`.
5. **Cross-User PII Read**: Citizen A calls `get('/users_private/citizenB')`.
6. **Public Phone Scraping**: Unauthenticated user calls `list('/complaints_private')`.
7. **Duplicate Poll Vote**: Citizen calls `set('/polls/P1/votes/{uid}')` a second time.
8. **Forged Vote Identity**: Citizen A writes to `/polls/P1/votes/citizenB`.
9. **Oversized ID Poisoning**: User writes to `/complaints/` with a 256-char document ID containing spaces/symbols.
10. **Terminal State Bypass**: Ward Member modifies a complaint already marked `Resolved` without admin override.
11. **Unscoped Notification Scraping**: Citizen calls `list('/notifications')` without scoping `recipientUid == uid`.
12. **Client-Forged Timestamp**: User creates `/complaints/C2` with `createdAt` set to a fake past date instead of `request.time`.
