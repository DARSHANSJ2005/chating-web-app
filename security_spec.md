# Security Specification (`security_spec.md`)

## 1. Data Invariants
1. **PII Isolation**: `usersPublic/{userId}` never stores email, password hashes, or private keys; `usersPrivate/{userId}` is strictly owner-read/write only.
2. **Identity Integrity**: Every document written by a user enforces `uid == request.auth.uid` or `senderId == request.auth.uid`.
3. **Master Gate on Chats & Messages**: `chats/{chatId}/messages/{messageId}` always checks the parent `chats/{chatId}` document with `get()` to verify `request.auth.uid in participantIds` (bounded to size 2).
4. **Ciphertext-Only Storage**: Messages require non-empty `ciphertext` and `iv`, and never store unencrypted message text in Firestore.
5. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time` on creation/update; `createdAt` is immutable on update.
6. **Strict Schema Enforcement**: Every `create` uses `hasAll()` + `hasOnly()`; every `update` uses `affectedKeys().hasOnly()`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Shadow Field Injection on `usersPublic`**: Including `"isAdmin": true` -> Rejected by `hasOnly(...)`.
2. **Identity Spoofing on `usersPublic`**: Setting `uid` to another user's UID -> Rejected by `data.uid == request.auth.uid`.
3. **PII Leak Attempt on `usersPrivate`**: Reading another user's `usersPrivate/{otherUid}` -> Rejected by `isOwner(userId)`.
4. **Oversized ID Poisoning**: Document ID > 128 chars or containing `/` or spaces -> Rejected by `isValidId(...)`.
5. **Username Hijack**: Creating `/usernames/alice` with `uid != request.auth.uid` -> Rejected by `incoming().uid == request.auth.uid`.
6. **Unbounded Participant Array**: Creating a chat with 3+ participants -> Rejected by `participantIds.size() == 2`.
7. **Unauthorized Chat List Scraping**: Listing `/chats` without filtering by `request.auth.uid in resource.data.participantIds` -> Rejected by `allow list`.
8. **Orphaned / Unauthorized Message Write**: Writing to `/chats/{chatId}/messages/{msgId}` when not in parent `participantIds` -> Rejected by Master Gate `get(...)`.
9. **Sender Impersonation in Message**: Writing a message with `senderId: "victim_uid"` -> Rejected by `data.senderId == request.auth.uid`.
10. **Client Timestamp Forgery**: Setting `createdAt` to a past timestamp instead of `request.time` -> Rejected by `data.createdAt == request.time`.
11. **Oversized Ciphertext Denial-of-Wallet**: Sending `ciphertext` > 8192 bytes -> Rejected by `data.ciphertext.size() <= 8192`.
12. **Notification Tampering**: Updating `senderId` or `chatId` when marking a notification read -> Rejected by `affectedKeys().hasOnly(['read'])`.
