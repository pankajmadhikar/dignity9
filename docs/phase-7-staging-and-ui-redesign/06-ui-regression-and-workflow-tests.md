# 06 — Regression and workflow evidence

| Verification | Result |
|---|---|
| `npm run build` | Web and API passed on Node 22; Vite retains its main chunk size warning. |
| `npm test` | 19 API and 1 web tests passed in a fresh loopback `_test` DB. Covers patient/clinic isolation, role and file access, version guards, draft/concurrent writes, patient-link scope and reminders. |
| [Playwright suite](../../e2e/clinic.spec.ts) | 8 passed at desktop, 8 passed at 390 px. Covers sign-in, registration, desk selection, vitals, reconnection, lab upload failure/retry and review, staff role/catalogue edits, consultation recovery and explicit save/review/approval/correction, versioned PDFs and follow-up cancellation. |
| Isolated production-mode HTTPS | WebSocket delivered a real queue write. Secure cookies, rejected foreign Origin, anonymous file denial, byte-identical restored file, no-store, portal issue/revoke and Redis outage/restart confirmed. |
| Vercel staging | All four roles authenticated; demo autofill, admin dashboard, secure session, logout and anonymous denial tested. Foreign Origin rejected. Hosted upload and Socket.IO deliberately return 503. |

## Screenshot inventory

The [evidence folder](screenshots/) contains **84 JPEGs**: paired before/after captures for 14 scenarios at 390, 768 and 1440 px. All data in the captures came from an isolated fictional fixture; the hosted database was not used for screenshots.

| Workflow | Before/after examples |
|---|---|
| Login, role workspace | [Login before](screenshots/before-login-390.jpg) / [after](screenshots/after-login-390.jpg); [Today before](screenshots/before-doctor-1440.jpg) / [after](screenshots/after-doctor-1440.jpg) |
| Consultation and prescription | [Consultation before](screenshots/before-consultation-1440.jpg) / [after](screenshots/after-consultation-1440.jpg); [Medicine editor before](screenshots/before-prescription-768.jpg) / [after](screenshots/after-prescription-768.jpg); [Review before](screenshots/before-review-dialog-390.jpg) / [after](screenshots/after-review-dialog-390.jpg) |
| History and intake | [Chart before](screenshots/before-history-1440.jpg) / [after](screenshots/after-history-1440.jpg); [Desk before](screenshots/before-desk-768.jpg) / [after](screenshots/after-desk-768.jpg); [Registration before](screenshots/before-registration-390.jpg) / [after](screenshots/after-registration-390.jpg) |
| Lab and administration | [Lab before](screenshots/before-laboratory-1440.jpg) / [after](screenshots/after-laboratory-1440.jpg); [Admin before](screenshots/before-admin-1440.jpg) / [after](screenshots/after-admin-1440.jpg) |

The other paired sets are `patients`, `history-dialog`, `follow-ups` and `portal`. No native print or physical printer validation was performed in Phase 7.
