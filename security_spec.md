# PriceRadar Firestore Security Specification

## 1. Data Invariants
- Every user profile document at `/users/{userId}` can only be read or modified by that authenticated, email-verified owner (`request.auth.uid == userId`) or a verified admin. Self-escalation of `role` to `'admin'` is forbidden on client writes.
- Every subcollection under `/users/{userId}` (`watchlists`, `alerts`, `notifications`, `searchHistory`) enforces parent path ownership (`userId == request.auth.uid`), valid regex IDs (`^[a-zA-Z0-9_\-]+$`), strict `hasAll` + `hasOnly` field validation, bounded string lengths, and server-verified `request.time` timestamps.
- `/admins/{userId}` is read-only for the user checking their own status and cannot be written from client SDKs.
- `/test/connection` permits read-only startup health probes (`getDocFromServer`) with zero PII.

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated read on `/users/uid_123` -> `PERMISSION_DENIED`
2. Cross-user read on `/users/other_uid/watchlists/item_1` -> `PERMISSION_DENIED`
3. Privilege escalation create on `/users/uid_123` with `role: "admin"` -> `PERMISSION_DENIED`
4. Shadow field injection (`isVerified: true`) on `/users/uid_123/watchlists/item_1` -> `PERMISSION_DENIED`
5.Spoofed `userId` inside WatchlistItem (`userId: "victim_uid"`) -> `PERMISSION_DENIED`
6. Oversized document ID (`> 128` chars or invalid chars `../../`) -> `PERMISSION_DENIED`
7. Client-forged `createdAt` timestamp (not matching `request.time`) -> `PERMISSION_DENIED`
8. Unbounded array (`channels` with > 4 items or non-string first item) on `PriceAlert` -> `PERMISSION_DENIED`
9. Immutable `createdAt` or `userId` mutated during `update` -> `PERMISSION_DENIED`
10. Unverified email (`email_verified: false`) attempting write -> `PERMISSION_DENIED`
11. Oversized string (`notes.size() > 300`) -> `PERMISSION_DENIED`
12. Client write to `/admins/uid_123` -> `PERMISSION_DENIED`
