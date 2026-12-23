# 07 — Migration impact and recovery

[`20261224002000_clinical_record_integrity`](../../apps/api/prisma/migrations/20261224002000_clinical_record_integrity/migration.sql) replaces independent references with matching patient/visit/lab constraints, adds an ordered-report check and makes `(visitId, version)` unique. It validates existing rows and changes no patient values, prescription versions or file content. It will reject mismatched rows, missing ordered-report visits and duplicate versions. These records require attributable clinic review; never auto-merge or renumber them.

| Rehearsal | Result |
|---|---|
| Fresh disposable database | Applied all five migrations, seeded demo records, and Prisma diff found no schema drift. |
| Copy of the previous populated fictional schema | Applied the new migration with 10,005 patients, 40,152 prescriptions and 3,076 reports retained. Prisma diff found no drift; the raw `CHECK` was also separately exercised by the integration suite. |
| Deliberately invalid prior-schema copy | Inserted one synthetic duplicate version. Migration failed, prior FK was still present, and all 40,153 rows including the deliberate fixture remained. Removed only that fixture, marked the failed migration rolled back with Prisma, reapplied successfully and confirmed no drift. |

DDL is transactional and may lock writes while indexes/constraints validate. Test `pg_dump`/restore and validation against a protected representative copy, schedule a maintenance window, pause writes and workers, and keep a coordinated DB + file backup. On an unsuccessful deployment with rollback confirmed, inspect and correct data under an approved process, then resolve the failed migration and re-run. For an already committed deployment, rehearse a forward fix or restore DB and storage together; `migrate resolve --rolled-back` does not undo committed DDL. Production backup restore and downtime were not tested, and no clinic database was changed.
