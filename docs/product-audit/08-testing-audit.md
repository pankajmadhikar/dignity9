# 08 — Testing audit

## Existing suites and run status

| Suite | What the code actually asserts |
|---|---|
| [API access integration](../../apps/api/test/access.test.ts) — five tests | Anonymous patient list returns 401; duplicate phone returns warning and existing patient code; receptionist can't finalize and operational visit DTO omits diagnosis/items, then doctor finalizes and receives `%PDF`; sequential second consultation start gets 409; ordered report stays on the correct patient, duplicate upload gets 409, and an outsider clinic cannot read that chart or file. The role test does not prove that reception is barred from printing or from other clinical responses. |
| [Messaging unit test](../../apps/api/test/messaging.test.ts) — one test | Exact reminder copy, including clinic/date and no prescription content. No worker, Redis or provider is exercised by this test. |
| [Web form unit test](../../apps/web/src/components/forms/PatientForm.test.tsx) — one test | Empty patient name validation in jsdom. No mocked or real registration success, API rejection, correction or duplicate confirmation. |
| [Playwright](../../e2e/clinic.spec.ts) — two tests | Reception and doctor sign in and reach their boards. [Playwright config](../../playwright.config.ts) targets Desktop Chrome, can reuse an existing server and starts dev processes if needed; it does not provision/seed a dedicated DB. |
| [CI](../../.github/workflows/ci.yml) | Provides PostgreSQL/Redis, installs dependencies, generates Prisma client, runs root tests/build. No Playwright, migration verification, dependency/secret scan, coverage threshold or restore test is tracked. |

**Existing failing tests: NOT VERIFIED.** None were executed. There were no installed workspace dependencies in the checkout. Local Node `20.18.0` is below the locked engine floor for Vite 7.3.7, jsdom 29.1.1 and Sentry 11.8.0 ([lockfile](../../package-lock.json)); this is a reproduction blocker, not a measured test failure. CI selects Node 22; use a supported patch release that satisfies all locked engines for future verification. The [API test script](../../apps/api/scripts/test.sh) calls `db push --accept-data-loss`, local config assumes a hard-coded database user, and API fixtures truncate public tables. Do not run it against clinic data. No test, seed, install or database command was run during the audit.

## Regression coverage to add after approval

| Priority | Workflow | Assertions |
|---|---|---|
| P0 | Correct patient at intake | Switch A → B after typing complaint/vitals/emergency details; ensure B does not inherit values. Debounce/out-of-order results and network failure are distinct from no match. Test existing/new patient and canceled in-progress intake. |
| P0 | Role/session/record isolation | Full role × endpoint and field matrix; shared-device logout/login cannot render previous user data; wrong clinic checks across lists, details, PDF, uploads and download; same-clinic file policy; disabled/reset/expired sessions and password change success. |
| P0 | Portal and private files | Valid/expired/revoked links, allowed exact document scope, unreleased lab files, patient mismatch and cache behavior; upload/read roundtrip in target driver, bad type/size, duplicate cleanup, storage failures and restore consistency. |
| P1 | Registration and directory | Name/mobile/code and partial search, shared-family phone and deliberate duplicate confirmation, DOB/age edits, invalid dates, and two staff registering concurrently without duplicate identifiers. |
| P1 | Live queue | Queue priority/reorder, invalid state transitions, two doctors calling at once, competing starts and tokens, one active visit invariant, clinic-day rollover and reconnect/polling. |
| P1 | Consultation/prescription | Start/resume, save/reload draft plus staged tests, finalize once under retry and concurrent tabs, preserve prior approved version on correction, normal and no-medicines cases, bypass of start guards, required-field and allergy visibility. |
| P1 | Printing/history | Validate meaningful PDF content and version snapshot beyond magic bytes. Compare staff/portal output; inspect long, multipage and no-medicine prescriptions with fonts, clinic registration and footer, and retrieve old versions directly from history. |
| P1 | Lab and follow-up | Several reports tied to one order; review one leaves remaining accessible; upload validation/status/authorization; follow-up create/clear/reschedule/complete, correct clinic-local due time, old jobs don't send and provider retries do not duplicate. Mock consent/channel choices and provider failure; verify real integration later with authorized test recipients. |
| P1 | Full visit journeys | Reception intake → queue on second browser → doctor draft/approval/print → lab file/review/release → follow-up and later chart retrieval. Cover routine and lab/follow-up journeys in CI with disposable isolated fixtures. |
| P2 | Accessibility, responsive and reporting | Keyboard-only prescribing, screen-reader names/errors, small/large viewport, busy/error recovery and realistic search volume. Lock down statistics definitions, CSV safety and audit event coverage. |

Use an explicitly disposable database and storage namespace and a mocked/outbound-disabled messaging configuration for CI. Separate read-only deployment smoke checks from destructive fixture setup. Verify the existing baseline on that environment before attributing regressions to Phase 2.
