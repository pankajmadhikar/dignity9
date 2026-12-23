# 02 — Database improvements

## Integrity and indexes

- **Visit:** `(patientId, clinicId)` must match the patient. The former FK only checked the ID, so a direct import could disagree with the clinic.
- **Lab order and report:** an order references the exact `(visitId, clinicId, patientId)`. A report must reference its patient/clinic and, when linked to a visit or order, those records must agree. A report may still have no visit or order; a report with an order must also have its visit. The last rule is a SQL `CHECK`, not a Prisma DSL rule. Linked visit/order deletion now restricts instead of silently unlinking a report.
- **Prescription:** replace the lookup-only `(visitId, version)` index with a unique index on the same columns. Existing approval request keys remain distinct and optional. `PrescriptionItem` remains a historical snapshot of the prescribed medicine text; no retroactive dependency on mutable catalogue rows was added.
- **Performance:** complete mobile search uses the existing `(clinicId, mobile)` index. The previous release's item-order and order-report lookup indexes were already present and retained. Prescriptions, queue tokens and reminder occurrences reuse their established indexes. No unmeasured name-search index was added.

[Prisma schema](../../apps/api/prisma/schema.prisma) · [Migration](../../apps/api/prisma/migrations/20261224002000_clinical_record_integrity/migration.sql) · [Measured plans](06-performance-results.md).

Tests confirmed the database rejects mismatched report patient, missing ordered-report visit and duplicate version. The current queue and consultation service transactions allowed one of two simultaneous writers. Import-level consistency for other duplicated tenant/patient columns, immutable audit retention and a collision-free patient-code allocator are still open.
