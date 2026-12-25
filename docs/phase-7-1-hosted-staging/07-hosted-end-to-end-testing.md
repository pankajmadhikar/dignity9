# 07 — Hosted end-to-end testing

Tested against the actual Vercel staging alias in Chrome and through authenticated requests. The existing doctor had an active visit, so the run stopped before writing a patient. The follow-up run created a separate named fictional doctor and explicitly assigned the test visit to that account. Existing visits were untouched.

| Workflow | Hosted evidence |
|---|---|
| Sign-in, cookie/session, staff RBAC | Reception, Doctor, Lab and Admin browser logins passed. Admin staff list passed; other roles received 403. Anonymous session check returned 401; foreign-Origin mutation returned 403 without granting CORS. |
| Reception and consultation | Created a unique synthetic record, found it by exact mobile, checked it in with explicit doctor assignment, started consultation and observed status via HTTP from the Reception session. The doctor's browser saved a draft and it survived reload. |
| Realtime | Authenticated WebSocket connect failed and `/socket.io` returned 503. Called state and network-reconnection event delivery are not verified on this host. |
| Approval reliability | The first browser approval returned HTTP 500 after 6.29 s. Sanitized runtime output showed Prisma `P2028`; the scoped snapshot showed a draft and no issued prescription. The approval fix sets a bounded 15-second finalize transaction; drafts retain 5 seconds. Serializable isolation and the existing approval key/replay behavior are unchanged. After deploying, browser review and approval passed on a fresh fixture. Replaying the same request with the same key returned the same prescription. A separate database read confirmed exactly one approved version and a completed queue entry. |
| PDF and chart history | Authorized download contained valid PDF signature bytes; anonymous caller received 401 and Lab received 403. Browser chart rendered, and its history included the approved version. |
| Patient links | A fictional, intentionally issued link worked with `no-store`; after authenticated revocation, the link returned 404. |
| Lab/private uploads | The Lab worklist returned the fixture's order attached to the correct patient and visit. Hosted multipart guard returns 503 for the authenticated PDF upload. Upload/review with a hosted stored object and protected report download remain unverified. |
| Worker | The fixture created exactly one unqueued 09:00 Asia/Kolkata dispatch and zero `SENT` notifications. No hosted worker or Redis; job execution was not tested. |
| Recovery | Hosted schema and a scoped fixture restored and compared in isolated PostgreSQL; no private object or off-site restore. |

The API build passed, and **19 API plus 1 web automated tests** passed using a new loopback test database. Disposable doctor accounts were deactivated. No hosted database reset, seed or migration was run.
