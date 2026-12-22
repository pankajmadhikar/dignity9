# 05 — Security and medical-data validation

## Verified on the isolated application

| GET `/api/…` | Reception | Doctor | Lab | Admin |
|---|---:|---:|---:|---:|
| `patients` | 200 | 200 | 200 | 200 |
| `queue` | 200 | 200 | 403 | 200 |
| `dashboard` | 200 | 200 | 200 | 200 |
| `labs` | 200 | 200 | 200 | 200 |
| `tasks` | 200 | 200 | 200 | 200 |
| `analytics` | 403 | 200 | 403 | 200 |
| `users`, `audit` | 403 | 403 | 403 | 200 |
| `catalogue` | 403 | 200 | 403 | 200 |

- Authentication: anonymous lab file request `401`; intentionally expired fixture session got `401` on `/auth/me` and a clinical write. Existing API tests also cover unauthenticated patient list, reception finalization denial, and another clinic's chart/report lookup returning `404`. Password changes and connected-socket revocation were not tested.
- Laboratory: Lab review write `403`; Lab cannot fetch staff prescription PDF `403`; reception **can** fetch an unreviewed report file `200`. Lab could also read dashboard/tasks at the API despite those screens not being in its navigation. These are confirmed permission boundaries, not claims of external or cross-clinic access. Verify intended duties with the clinic before permitting this behavior on real records ([SEC-01](09-issues-and-priorities.md#sec-01--p1-clinical-read-permissions-need-clinic-sign-off)).
- Portal: active token `200`, deliberate expired and revoked fixtures `404`, older token could not fetch an unreviewed or newly reviewed file; newly approved Rx was absent. Public files are scoped again at the file handler. Bearer URLs remain usable to whoever has them until revoked/expired by design. Reverse-proxy token redaction and real distribution are not verified.
- Local uploads: valid PDF/PNG accepted; misleading PDF content and oversized input rejected; patient and visit IDs persisted correctly. Upload validation checks signatures and size, not full-format validation, malware screening or streaming. `multer.memoryStorage()` bounds each file but does not bound aggregate RAM under concurrent uploads. S3 credential policy, bucket isolation, deletion on provider failures and actual recovery are not verified ([SEC-02](09-issues-and-priorities.md#sec-02--p1-production-storage-and-audit-controls-not-verified)).
- Production-built PWA in Chrome preview: service worker controlled the page; patient detail and PDF returned `Cache-Control: no-store`. Cache Storage contained seven app-shell/static URLs and no chart or PDF. Offline authenticated chart fetch failed. Other devices, browser back/forward cache and deployed CDN/proxy headers are **not verified**.

## Source controls and open security decisions

- [Auth route](../../apps/api/src/modules/auth/routes.ts) and [session helper](../../apps/api/src/lib.ts): opaque server-side sessions, expiry, HTTP-only, SameSite=Lax and Secure in production; bcrypt password handling. [Auth context](../../apps/web/src/features/auth/auth-context.tsx) clears the query cache when ending a recognized session. Login throttling and [portal throttling](../../apps/api/src/modules/documents/portal.ts) are process-local and not a distributed deployment control. Production TLS, cookie flags behind the actual proxy and rate-limit behavior under load are not verified.
- [Express setup](../../apps/api/src/app.ts): credentialed CORS restricted to configured origin, no-store under `/api`, no-referrer, frame denial and nosniff. SameSite and JSON routes are partial CSRF controls; no explicit CSRF token/origin policy per mutation was observed. React normally escapes rendered text; deployed CSP and penetration testing were not in this run. Neither a CSRF nor XSS exploit was confirmed.
- Audit events were found for tested lifecycle actions in the sandbox. Audit data shares the application database. [Logger](../../apps/api/src/utils/logger.ts) and [error handler](../../apps/api/src/app.ts#L62) have no complete clinical-data redaction policy in source. The controlled DB error sent generic JSON to the client; audit-log tamper resistance, access review, Sentry scrubbing, operational log retention and backup/restore remain **not verified**.

No P0 authentication bypass or demonstrated cross-clinic leak was observed. The role policy, private-storage/recovery setup and deployment controls remain release gates; absence of an observed bypass does not certify the system.
