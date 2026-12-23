# 04 — Security improvements

## Enforced access and verified results

| Role | Same-clinic pending lab file | Reviewed file | Generic Tasks/dashboard |
|---|---:|---:|---|
| Reception | 404 | 200 | Allowed |
| Doctor | 200 | Allowed | Allowed |
| Laboratory | 200 | Allowed | 403 |
| Admin | 200 | Allowed | Allowed |

The test exercises all four roles against a pending file, reception again after review, and a doctor from another fictional clinic receiving 404. Existing reception prescription-print permission is preserved. The broader access/field matrix still requires clinic approval.

- **Session integrity:** [`auth/routes.ts`](../../apps/api/src/modules/auth/routes.ts) atomically records session creation and login audit, and atomically updates the password, invalidates sessions and records an audit event. Password-change input rejects >72 UTF-8 bytes for bcrypt. Existing hash and cookie formats were not changed. Staff creation/reset consistency and session lifecycle are listed in [09](09-remaining-issues.md).
- **Browser origin and diagnostics:** [`app.ts`](../../apps/api/src/app.ts) rejects a supplied non-clinic Origin on mutations; requests without Origin remain supported for CLI/integrations. This complements SameSite and CORS, not a claim that all deployment configurations are protected. Error logging uses type/code without raw request or Prisma/provider values. [Sentry](../../apps/api/src/server.ts) removes request, user and breadcrumbs. Provider failure responses record HTTP status, not arbitrary response-body text.
- **Uploads and links:** [storage config](../../apps/api/src/config/env.ts) rejects incomplete S3 configuration; existing MIME/signature and 10 MiB rules remain. [Portal](../../apps/api/src/modules/documents/portal.ts) rechecks expiry/revocation when marking use. Login and portal use bounded per-minute, process-local rate maps. Public download filters, `no-store`, file isolation and portal workflow remain in place.
- **PWA:** no caching rules changed. Phase 2 exercised browser Cache Storage and offline cache behavior; this phase's browser tests preserve the current workflow but did not re-run deployment/CDN cache verification.

Local tests do not certify production bucket IAM, TLS/proxy logging, provider behavior, immutable audit retention, or malware scanning. No live patient data or production endpoint was used.
