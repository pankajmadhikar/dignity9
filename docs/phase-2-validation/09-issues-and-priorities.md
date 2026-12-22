# 09 — Issues and priorities

**P0** requires an immediate stop because of demonstrated severe harm or exposure; none was reproduced in this bounded run. **P1** is high priority; several P1s are release gates. **P2** is medium priority. **P3** is polish. A production control marked unverified is not described as a confirmed vulnerability.

### REC-01 — P1 Approval commits but the response and reminder can be lost

- **Workflow:** Clinical approval and notification reliability.
- **Evidence / reproduce:** Start an API instance with healthy PostgreSQL and unavailable Redis; approve an active fictional visit with a follow-up. Client timed out at both tested budgets (8 and 24 s), yet PostgreSQL recorded the approval and `PENDING` task with no notification/job. [Consultation transaction and scheduling](../../apps/api/src/modules/consultations/routes.ts#L240), [BullMQ scheduling](../../apps/api/src/jobs/reminders.ts#L22).
- **Recommendation:** Durable outbox/reconciliation with retries and status visibility; respond to approval from known commit state and show reminder delivery separately. Add idempotent request handling and outage tests. **Release gate.**

### REC-02 — P1 Failed or unsaved clinical edits disappear on reload

- **Workflow:** Draft edits and session/network recovery.
- **Evidence / reproduce:** Save a draft, turn Chrome offline, edit diagnosis and click Save draft. Fetch error appears and in-tab text survives; reload online and only the prior draft returns. [ConsultPage](../../apps/web/src/features/consultations/ConsultPage.tsx), [AuthProvider](../../apps/web/src/features/auth/auth-context.tsx).
- **Recommendation:** Show explicit dirty/saved/failed state and warn on leaving. Design authorized recovery without defaulting to persistent browser PHI or retrying a clinical write blindly. Verify expiry/re-auth in the editor. **Release gate for shared workstations.**

### REC-03 — P1 Follow-up cancellation and date state are inconsistent

- **Workflow:** Tasks, prescription corrections and scheduled reminders.
- **Evidence / reproduce:** From a browser follow-up, reschedule then look for Cancel; absent. API `PATCH` with `CANCELLED` returned `400`; deleting the date inside a reasoned correction cancelled the task and issued v2. The API accepted a past date at finalization and the worker processed the immediate skip fixture. [TasksPage](../../apps/web/src/features/follow-ups/TasksPage.tsx), [follow-up validation](../../apps/api/src/modules/follow-ups/routes.ts#L38), [consultation save](../../apps/api/src/modules/consultations/routes.ts#L410).
- **Recommendation:** Add an audited explicit cancellation path and decide the scheduling source of truth after a reschedule. Keep issued PDFs historical; avoid reapplying old dates on unrelated corrections. Enforce the agreed clinic-local past-date policy server-side. Date reversion on unrelated correction was identified from source, not exercised in the browser.

### REC-04 — P1 Readiness does not reflect database availability

- **Workflow:** Operations and service recovery.
- **Evidence / reproduce:** Interrupt the DB link of a disposable API instance after an authenticated read; `/api/patients` gave `500`, the health endpoint still gave `200`, and patient reads recovered once the link returned. [`GET /api/health` and error middleware](../../apps/api/src/app.ts#L43).
- **Recommendation:** Keep process liveness and add separate dependency readiness. Alert on DB/Redis/storage/worker health with sanitized detail; test database interruption mid-write separately.

### SEC-01 — P1 Clinical read permissions need clinic sign-off

- **Workflow:** Least privilege for reception and laboratory.
- **Evidence / reproduce:** In a fictional lab order with an unreviewed report, fetch its file as reception: `200`; as anonymous: `401`. Lab is blocked by `/queue` but can use `/dashboard` and `/tasks` directly despite absent nav. [Lab file handler](../../apps/api/src/modules/laboratory/routes.ts), [dashboard route](../../apps/api/src/modules/consultations/routes.ts#L15), [tasks route](../../apps/api/src/modules/follow-ups/routes.ts#L12), [role screen routes](../../apps/web/src/app/router.tsx).
- **Recommendation:** Approve a matrix for patient fields, file downloads/release, desk printing and task visibility; enforce identical route and field boundaries and add role tests. Browser navigation is not authorization. **Release gate; no cross-clinic exposure was demonstrated.**

### SEC-02 — P1 Production storage and audit controls not verified

- **Workflow:** Medical file durability, privacy and audit evidence.
- **Evidence / reproduce:** Local PDF/PNG roundtrip and no-store checks passed. The upload middleware uses bounded per-file memory and content signatures; local DB owns audit rows. No test used target S3, proxy, Sentry or a restored file volume. [Upload and cleanup](../../apps/api/src/modules/documents/upload.ts), [storage adapter](../../apps/api/src/integrations/storage.ts), [audit/limits](../../apps/api/src/lib.ts), [error logging](../../apps/api/src/app.ts#L62).
- **Recommendation:** Rehearse restored DB/object snapshots, object-level policy and failed uploads using authorized integration fixtures. Define scanning/size/concurrency policy, redact bearer URLs and diagnostic errors, and verify medical audit retention. **Release gate, not a claim that the deployment is compromised.**

### PERF-01 — P1 Unbounded Tasks response

- **Workflow:** Open follow-up and report worklists, especially on narrow/slow devices.
- **Evidence / reproduce:** With 3,076 follow-ups and 3,076 reports, authenticated `GET /api/tasks` returned **3,344,532 bytes**, p95 **158 ms** on loopback; both queries are unpaged. [Tasks API](../../apps/api/src/modules/follow-ups/routes.ts#L12), [rendering](../../apps/web/src/features/follow-ups/TasksPage.tsx), [measurement](04-api-performance-audit.md).
- **Recommendation:** Add compact separate lists with paging and counts; measure decoded bytes, slow-network rendering and action lookup time before rollout.

### PERF-02 — P2 Substring and child lookups scan whole tables

- **Workflow:** Directory, prescription retrieval and lab history.
- **Evidence / reproduce:** Sample `EXPLAIN ANALYZE` on the generated database: substring scan 6.760 ms; prescription items 9.916 ms scanning 80,302 rows; lab reports 0.451 ms scanning 3,076 rows. Isolated index trials improved child-query execution to 0.072 and 0.063 ms; they were rolled back. [Models](../../apps/api/prisma/schema.prisma), [search](../../apps/api/src/modules/patients/routes.ts#L74), [database evidence](03-database-performance-audit.md).
- **Recommendation:** Plan narrow relationship indexes after checking write impact; benchmark exact/prefix/trigram strategies before changing search behavior.

### PERF-03 — P2 Overfetching and repeated refreshes

- **Workflow:** Returning-patient consultation and live screens.
- **Evidence / reproduce:** With a chart over 70 visits, visit fetch was 44,590 bytes, p95 83.8 ms and emitted 23 SQL statements; heavy chart was 65,447 bytes. Trace `GET /api/catalogue` to see 14 auth lookups plus one catalogue query. Observe subscriptions/polling in Chrome Network with two terminals; browser duplicate-refresh count was not measured. [Consultation reads](../../apps/api/src/modules/consultations/routes.ts#L88), [auth mounts](../../apps/api/src/app.ts), [realtime](../../apps/web/src/features/queue/realtime.tsx).
- **Recommendation:** Authenticate once per HTTP request; fetch summary history plus on-demand versions; scope refresh by resource and recover connectivity without removing clinical audit writes.

### DB-01 — P2 Data integrity relies partly on application checks

- **Workflow:** Prescription versions, report linkage, registration.
- **Evidence / reproduce:** Inspect schema for `(visitId, version)` and report patient/visit/order relationships: independent FKs, no Rx version uniqueness rule. Seeded app concurrency tests passed, so an invalid existing row or production race was not demonstrated. [Schema](../../apps/api/prisma/schema.prisma), [code allocator](../../apps/api/src/lib.ts#L119).
- **Recommendation:** Analyze existing rows on a restored copy before enforcing per-visit versions/consistent medical relationships or replacing the allocator. Keep concurrent correction/import coverage.

### UX-01 — P2 Worklists and longitudinal history are hard to navigate

- **Workflow:** Consultation, lab worklist and chart.
- **Evidence / reproduce:** Review a patient with 77 visits; the chart uses `take: 50` with no continuation. Inspect lab list (up to 50, no search) and the narrow consultation with history stacked before the editor. [Patient API](../../apps/api/src/modules/patients/routes.ts#L182), [lab view](../../apps/web/src/features/laboratory/LabsPage.tsx), [doctor view](../../apps/web/src/features/consultations/ConsultPage.tsx).
- **Recommendation:** Add history paging/quick prescription retrieval, patient/visit filters for lab, and early focus into the editor on small screens. Measure time and click counts with clinic staff; retain the current visual identity.

### UX-02 — P2 Narrow patient chart overflow (fixed)

- **Workflow:** Patient profile in a narrow browser.
- **Evidence / reproduce:** At 320 px on the multi-visit patient chart, document scroll width was 371 px; attached file input widened the implicit grid. Same record after fix: 320/320. The browser test now asserts this width. [PatientPage](../../apps/web/src/features/patients/PatientPage.tsx), [regression test](../../e2e/clinic.spec.ts).
- **Solution:** Explicit single-column tracks on narrow widths, shrinkable grid children, wrapped text and bounded file picker. No workflow or clinical behavior changed.

### PDF-01 — P1 Complaint and vitals are missing from the issued PDF

- **Workflow:** Doctor review and official printed output.
- **Evidence / reproduce:** Enter named complaint/symptoms and BP or repeat pulse, approve, download, extract PDF text. Complaint, symptom text and measured values are absent from the short sample. [Snapshot/render type](../../apps/api/src/modules/prescriptions/pdf.ts) does not carry them; diagnosis and instructions do print.
- **Recommendation:** Obtain doctor approval on which findings belong in the patient prescription versus an encounter document; then include required fields in both review and immutable output for new versions. Keep physical printer sign-off as a release gate.

### PDF-02 — P3 Physical output and edge layouts are not verified

- **Workflow:** Printer handoff.
- **Evidence / reproduce:** The short A4 and four-page long fixture had end markers and readable raster images; actual printer stock, signature approval, very long footer/header data and alternate fonts/locales were not verified. [PDF renderer](../../apps/api/src/modules/prescriptions/pdf.ts).
- **Recommendation:** Print both fixtures on clinic hardware and add agreed stress cases for headers, margins, name glyphs and multiple pages.
