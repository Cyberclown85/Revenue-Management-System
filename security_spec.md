# Security Specification — Bidakara Pricing & Revenue Management System

## 1. Data Invariants

1. **Master Ownership Anchor**: Every subcollection document under `/users/{userId}/private`, `/users/{userId}/workspaces`, and `/users/{userId}/scenarios` requires an existing parent `/users/{userId}` document whose `ownerId == request.auth.uid`.
2. **Verified Identity**: All reads and writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **PII Isolation**: User email and display name reside exclusively in `/users/{userId}/private/profile`, readable and writable only by `userId == request.auth.uid` (no `list` allowed, no cross-user reads).
4. **Immutable Ownership & Timestamps**: `ownerId` and `createdAt` cannot be modified after creation. `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
5. **Strict Schema & No Shadow Fields**: Every create enforces `hasAll(...) && hasOnly(...)`, and every update uses explicit action branches with `affectedKeys().hasOnly(...)` wrapped by the full entity validator `isValid[Entity](incoming())`.
6. **Terminal State Locking**: A `PricingScenario` with `status == 'archived'` is permanently locked from any subsequent update.
7. **Pricing Policy Bounds**: `occupancyPct` in `[0, 100]`, `directDiscountPct` in `[5, 10]`, `roundingMode` in `['none', '1000', '5000']`, `roomTypes.size()` in `[1, 20]`, `otaChannels.size()` in `[0, 20]`, and `directWebRate <= publishRate`.
8. **Path ID Hardening**: All single-document operations enforce `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, `size <= 128`).

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)

| # | Attack Vector | Target Path | Malicious Payload / Context | Rule Pillar Violated |
|---|---------------|-------------|-----------------------------|----------------------|
| 1 | **Identity Spoofing** | `/users/uidA/workspaces/default` | Authenticated as `uidA`, payload sets `ownerId: "uidB"` | Pillar 2 (Identity Integrity) |
| 2 | **Unverified Email Bypass** | `/users/uidA` | `auth.uid = "uidA"`, `email_verified = false` | Verified Users Mandate |
| 3 | **Shadow Field Injection** | `/users/uidA/workspaces/default` | Valid fields + ghost key `isAdmin: true` | Pillar 2 (Strict Keys `hasOnly`) |
| 4 | **PII Cross-User Read** | `/users/uidA/private/profile` | Authenticated as `uidB` calling `get()` | Pillar 6 (PII Isolation) |
| 5 | **Path ID Poisoning** | `/users/uidA/scenarios/bad$id..1500chars` | Document ID fails `^[a-zA-Z0-9_\-]+$` or `> 128` chars | Pillar 3 (Path Variable Hardening) |
| 6 | **Orphaned Subcollection Write** | `/users/uidA/scenarios/s1` | Parent `/users/uidA` does not exist | Pillar 1 & 11 (Master Gate / Global Consistency) |
| 7 | **Immutable Field Tampering** | `/users/uidA/scenarios/s1` | Update attempts to change `createdAt` or `ownerId` | Phase 4 #12 (Immortal Field Rule) |
| 8 | **Client-Forged Timestamp** | `/users/uidA/workspaces/default` | Create passes `createdAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()` | Phase 4 #13 (Temporal Integrity) |
| 9 | **Terminal State Mutation** | `/users/uidA/scenarios/s1` | Existing `status == 'archived'`, update tries to change `status` to `'draft'` or edit `title` | Phase 4 #6 (Terminal State Locking) |
| 10 | **Direct Price Policy Violation** | `/users/uidA/scenarios/s1` | Payload sets `directWebRate: 600000` > `publishRate: 500000` or `directDiscountPct: 25` | Domain Integrity & Validation Blueprint |
| 11 | **Value Poisoning on Update** | `/users/uidA/scenarios/s1` | Update whitelisted field `title` with a 500-char string (exceeds `maxLength: 120`) or boolean | Pillar 2 & Phase 5 (Value Poisoning) |
| 12 | **Unbounded Array / Query Scraping** | `/users/uidA/workspaces/default` & `list` | `roomTypes` with 25 items (`> 20`) OR `uidB` listing `/users/uidA/scenarios` | Pillar 5 (Total Array Guarding) & Pillar 8 (Secure List Queries) |
