# 07 — Redis and reminder worker

Run `npm run start:worker -w apps/api` separately from Express. Use private authenticated Redis, persistent volumes, append-only persistence, `noeviction` and ACL/TLS appropriate to the target network. Record the installed Redis and BullMQ versions. Local Redis 8.12.1 was reachable and the worker reached ready. Target Redis authentication, encryption, failover and disk alerts are not verified.

| Behavior and evidence | Status |
|---|---|
| [Outbox](../../apps/api/src/jobs/reminder-dispatch.ts) commits the dispatch with approval; due records are retried if Redis is unavailable. | Prior isolated outage and current unit outage paths passed. Clinical approval does not depend on Redis being up. |
| Stable task-and-version job IDs, BullMQ retries (five attempts with exponential backoff), stale schedule/status guard and unique notification occurrence. | Regression tests cover retry, reschedule and cancellation. Phase 5 used real Redis for cancelled and rescheduled fixtures. |
| Asia/Kolkata at 09:00. | Phase 6 recorded `03:30 UTC` for the due occurrence. Advancing only its fictional dispatch timestamp let the actual worker complete it in about **3.01 s**, status `SKIPPED`. Redis waiting depth was zero before and after. |
| Independent worker restart and rollback. | Worker reached ready after release swaps on local staging; prior Phase 4.1 verified Redis restart and worker shutdown during a Redis outage. |
| External provider outcomes. | Delivery switch defaults off; regression verified that a configured but disabled provider is not called. No messages were sent. |

Monitor backlog age in PostgreSQL (`ReminderDispatch` where due and unqueued), waiting/active/delayed/failed counts in BullMQ, terminal failure logs, restart count, Redis ping and persistence errors. The worker now emits sanitized failure/attempt classifications without task IDs, Redis errors or provider payloads. Sample only aggregate counts and use a restricted ops identity. Cross-check failed or ambiguous sends against provider history before replay; if a Redis backup is lost, PostgreSQL rows already marked queued may need reconciliation. External sends do not have a guaranteed exactly-once outcome after ambiguous provider acknowledgement.
