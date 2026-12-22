# 09 — Dummy data requirements

This document specifies future fixtures; it contains no patient records or clinical regimens. No seed was run.

## Existing seed inventory

[Seed](../../apps/api/src/seed.ts) creates one sample clinic, four pilot staff roles, five named sample patients, six visits, one repeat patient, routine and emergency queue entries, completed visits, example prescriptions, vitals and an alert. It also creates a follow-up due today and an unreviewed lab report PDF on local disk. No medicine catalogue, uploaded multi-file review example, overdue/future follow-up pair, complete queue-state set, notification history or portal-link lifecycle is seeded. Existing names and numbers are realistic-looking and the clinician review status of sample prescriptions is **NOT VERIFIED**. It truncates public tables, and its `NODE_ENV=production` check alone does not verify the target database is disposable.

## Required fictional scenario set

| Scenario | Future data and demonstration |
|---|---|
| New, returning and possible duplicates | Clearly marked “DEMO — FICTIONAL” identities. Include a new record with DOB, one using age only (including a valid zero-age case), a returning patient with several visits and a distinct family member sharing a phone. Use controlled contact fixtures so no messages reach real people. Show confirmed vs. potential duplicate and mixed-case partial searches. |
| Intake and triage | Routine complaint with vitals, one missing intake measurement followed by a second reading in the doctor workflow, separately identified staff-measured vs. patient-reported data, and one fictional measurement alert with reason and follow-through. Use clinician-reviewed ranges and do not treat the alert as a diagnosis. |
| Clinic queue | Normal and emergency waiting, called, in consultation, completed, cancelled, no-show and return to waiting as supported. Include another day and two staff/doctor sessions for concurrency/reconnect QA. Seed status combinations coherently with visit assignment and timestamps. |
| Visits, symptoms and diagnoses | Several unrelated fictional complaints with short and extended durations, varied diagnoses and a free-text fallback. Put earlier and current visits under the same patient for longitudinal history. Teach identification before entry; do not publish real histories. |
| Medicines and prescriptions | Once catalogue exists, use clinician-reviewed fictional scenarios with common generic medicine entries and distinct variants such as tablet and syrup. Include strength, dosage units, frequency choices, before/after-food where applicable, varied duration and instructions, a multi-medicine print and an explicit no-medicine case. Supply one draft and an approved version plus a reasoned correction. Clinical team approves all sample regimens and advice before demonstration. |
| Lab and documents | Requested test with no file; order with two clearly watermarked PDF/image reports, one reviewed and one still pending; completely reviewed/released case; duplicate file and wrong-patient attachment negative fixtures. Add one general referral/sample attachment. Mocked results must be labeled as samples. |
| Follow-ups and messaging | Upcoming, due today, overdue, moved, completed, declined and unreachable; consent for SMS only, WhatsApp eligible and no consent; synthetic queued/sent/failed/skipped outcomes with mocked providers. Include retry, stale occurrence and clinic-local date boundary tests. |
| Patient sharing | Approved prescription and allowed lab results visible; unreleased file excluded; independent active, expired and revoked links in a disposable environment. No real recipient data or reusable production token. |
| Staff/access and reporting | All four roles with realistic authorized views; a clinic outsider fixture only for isolation QA, not multi-clinic product scope. Show dictionary of reporting metrics, audit of a correction and failed provider/storage outcomes. |

Prefer deterministic IDs and dates relative to a frozen clinic-local clock in automated tests. For demos, regenerate dates relative to the demonstration day. Use an isolated disposable DB, separate private storage namespace and outbound-disabled defaults. Gate any fixture setup to sandbox resources and mark every PDF/report and screen sample as fictional. Clinical fixture review, exact appointment implications and integration sandbox availability remain **NOT VERIFIED**; patient booking fixtures are outside this phase.
