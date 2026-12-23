# 03 — Isolated deployment recovery

## Rehearsal result

Used separate loopback PostgreSQL databases (v16), an isolated Redis instance with append-only persistence, separate API/worker processes, and private local file directories. All data was fictional. Messaging credentials were absent.

| Control | Observed result |
|---|---|
| Coordinated backup and restore | Stopped writes, created a custom-format `pg_dump` and a private storage archive, then restored both to a separate database and directory. The small fixture's backup, restore and migration checks took **1.65 s**; this is not a production recovery estimate. |
| Migration compatibility | `prisma migrate deploy` found no pending migrations; schema diff returned no difference. This phase adds no migration. The Phase 3 report covers older-schema migration and rollback. |
| API and environment | Restored API became ready and served the same chart and issued prescription after a second API startup. Incomplete S3 settings were rejected at startup. |
| Private storage | Authorized download returned byte-identical restored report content; unauthenticated staff download returned 401. This tests the local driver, not target S3 IAM or restores. |
| Sessions and links | A current staff session and patient link survived the same-snapshot restore. The revoked session stayed denied and the revoked and expired patient links returned 404. |
| Redis and worker | Approval succeeded without Redis. During the outage the worker persisted a retry. The original worker hung on shutdown while Redis was unavailable; the fixed worker exited cleanly in about **2.0 s**. Redis recovery produced one no-consent `SKIPPED` occurrence; the completed BullMQ job persisted across Redis restart and the worker reached ready again. The test advanced only the fictional retry timestamp to shorten the wait. |

## Restore procedure

1. Confirm the backup ID, app revision, migration history, environment targets and data cut-off. Isolate the recovery instance, disable providers and public traffic, pause writes and workers, and capture DB plus private objects at the same cut-off. Record Redis persistence separately.
2. `pg_dump -Fc` into private backup storage; securely archive the local `storage/` directory or retain the corresponding private bucket object versions. Record the object inventory and check the backup can be read. Keep a copy of the configuration keys and secret references separately from the dump.
3. `pg_restore --exit-on-error --no-owner --no-privileges` into a new empty database. Restore the corresponding private files. Point the same app revision at those copies; run migration deploy and inspect the schema and SQL-only checks. Never seed or truncate a clinic database as part of restore.
4. Start the API and check `/api/health` and `/api/ready`. Check record counts, versioned PDFs, private bytes and access boundaries. Verify active, revoked and expired links and sessions. A restore predating a revocation can revive a session or link: reconcile revocations or revoke affected credentials before opening traffic.
5. Start persistent Redis and the worker. Check the dispatch backlog and terminal notifications before enabling delivery. If Redis state was lost, rows already marked queued may not be automatically re-enqueued. Reconcile those against Redis, database outcomes and provider evidence individually; do not bulk replay jobs whose send outcome is unknown.
6. Reopen traffic only after an authorized operator verifies the recovered state. Keep the previous restore point and record recovery time and data loss for the actual deployment.

Production infrastructure, target bucket restore, older point-in-time recovery, provider delivery and an actual total Redis-state loss were not exercised.
