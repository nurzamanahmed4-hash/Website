# Security Specification (`security_spec.md`)

## 1. Data Invariants

1. **Super Admin Authority**: Only the verified owner (`request.auth.token.email == 'nurzamanahmed4@gmail.com' && request.auth.token.email_verified == true`) or a user with an active document in `/admin_roles/$(request.auth.uid)` holds Super Admin privileges (`isAdmin()`).
2. **No Self-Assigned Admin Roles**: Public users creating `/users/{userId}` documents must set `role == 'user'` and `blocked == false`, and `uid == request.auth.uid`. Only `isAdmin()` can modify `role` or `blocked` or write to `/admin_roles/{adminId}`.
3. **PII Isolation**: `/users/{userId}` contains `email` and account details; `get` and `list` are strictly restricted to `isOwner(userId) || isAdmin()`. Blanket `isSignedIn()` reads on `/users` are forbidden.
4. **Content Publishing Gate**: Only `isAdmin()` can create, update, or delete `/content/{contentId}`, `/categories/{categoryId}`, `/tags/{tagId}`, `/uploads/{uploadId}`, `/website_settings/{settingId}`, and `/activity_logs/{logId}`. Public visitors can only read `/content/{contentId}` when `resource.data.status == 'published'` (while `isAdmin()` can read both `'published'` and `'draft'`).
5. **Relational & Temporal Integrity**: Every `create` operation enforces `createdAt == request.time`, strict key allowlists (`hasAll` + `hasOnly`), bounded string lengths (`.size() <= maxLength`), bounded arrays (`tags.size() <= 10`), and valid IDs (`isValidId(id)`).

## 2. The "Dirty Dozen" Payloads (All Must Return `PERMISSION_DENIED`)

1. **Privilege Escalation on Registration**: Authenticated non-admin creates `/users/user123` with `{ "uid": "user123", "displayName": "Attacker", "email": "a@b.com", "role": "super_admin", "blocked": false }`.
2. **Email Spoofing Without Verification**: Unverified token (`email: "nurzamanahmed4@gmail.com"`, `email_verified: false`) attempts to create `/content/item1`.
3. **PII Lateral Read**: Authenticated user `userA` attempts `get` on `/users/userB`.
4. **Shadow Field Injection on Content**: Admin or user attempts to create `/bookmarks/bm1` with an extra undeclared field `{ "isVerified": true }`.
5. **Draft Content Leak**: Public unauthenticated visitor attempts `get` or `list` on `/content/draft1` where `status == 'draft'`.
6. **ID Poisoning Attack**: User attempts to create `/bookmarks/bad$id!@#` with invalid characters or >128 length.
7. **Unbounded Tag Array Attack**: Admin creates `/content/item1` with 25 tags (`tags.size() > 10`).
8. **Timestamp Forgery**: Authenticated user creates `/comments/c1` with a past client timestamp (`createdAt != request.time`).
9. **Identity Spoofing in Bookmark**: Authenticated user `userA` creates `/bookmarks/bm1` with `userId: "userB"`.
10. **Unauthorized Content Mutation**: Non-admin user attempts to `update` `/content/item1` to change `downloadUrl` to a malicious APK link.
11. **Immortal Field Mutation**: User `userA` attempts to `update` `/users/userA` and change `createdAt` or `uid` or `role`.
12. **Contact Message Spoofing**: Authenticated user `userA` creates `/contact_messages/msg1` with `senderId: "userB"` or `status: "resolved"`.

## 3. Test Runner Reference

See `/firestore.rules.test.ts` for automated verification of all 12 Dirty Dozen payloads against our security rules.
