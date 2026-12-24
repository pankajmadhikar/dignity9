# 03 — Database readiness

Deploy PostgreSQL 16 on a supported patch, private to the application. Budget fixed Prisma pools (starting point: API 8, worker 3; separately reserve capacity for migration, backup and maintenance). Use a runtime role without database/schema ownership, DDL, replication, or superuser rights; limit table/sequence grants. Keep audit records writable only as required by the API and readable only by approved operators. Create a separate owner/migrator role. Production grants, actual host pooling, audit retention and PostgreSQL durability settings remain target checks.

| Finding | Evidence and status |
|---|---|
| Fresh schema | Five migrations applied to a disposable PostgreSQL 16 instance; app built and fixtures loaded there only. |
| Prior schema restore | Dumped and restored a four-migration fictional copy; applied `20261224002000_clinical_record_integrity`. Schema diff clean; custom SQL check validated. Retained 10,005 patients, 40,152 prescriptions and 3,076 reports. |
| Current backup | Restored PostgreSQL and local private files to a second DB; all six checked count totals matched. Full procedure is in [04](04-backup-and-disaster-recovery.md). |
| Integrity | Reviewed [schema](../../apps/api/prisma/schema.prisma), [migration](../../apps/api/prisma/migrations/20261224002000_clinical_record_integrity/migration.sql), existing transaction guards and [access tests](../../apps/api/test/access.test.ts). Clinic/patient/order/prescription constraints and queue/version conflict cases passed locally. Indexes are unchanged in Phase 6. |

Before a real migration, take and verify a coordinated backup on a representative authorized copy, inspect pending SQL and schedule a write window. Deploy only through `prisma migrate deploy`. Do not use schema push, reset, seeding or ad hoc edits. Some validation DDL blocks writes. An application rollback can reuse a compatible schema but cannot undo committed DDL or recover overwritten data. Phase 6 adds no migrations.
