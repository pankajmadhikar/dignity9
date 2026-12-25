# 03 — Redis and worker validation

**Hosted: blocked.** No private Redis connection, provisioned worker runtime or approved service plan was available. The Vercel staging API is not a BullMQ consumer. No hosted Redis TLS/ACL, worker startup, processing, retry, restart, failure or health results are claimed.

## Configuration to apply

- Provision a dedicated Redis instance with no public listener, authenticated service users, TLS where supported, persistence and `noeviction`. Restrict private ingress to the worker and authorized maintenance identity. Put its `REDIS_URL` in the worker's secret store; do not reuse any clinic or unrelated app instance.
- Run `npm run start:worker -w apps/api` under a separate persistent supervisor from the same tested artifact. Connect to the dedicated staging database with a restricted role. Set `ENABLE_REMINDER_DELIVERY=false`, omit provider credentials and leave live messaging off.
- Probe authenticated Redis connectivity and worker ready state; record waiting/active/failed counts and oldest due unqueued dispatch. Exercise restart, one controlled failed job and its retry, and receipt of exactly one outcome for the same due occurrence. Reconcile ambiguous or lost jobs before replay.

The earlier [local Phase 7 rehearsal](../phase-7-staging-and-ui-redesign/09-performance-and-monitoring.md) verified 09:00 Asia/Kolkata scheduling, Redis-outage retry, restart and one `SKIPPED` result with zero sends. Its Redis was loopback-only; it did not validate hosted credentials, security groups or persistence.

The new Compose package started the worker with ACL-protected Redis on an internal bridge. The worker reported ready; anonymous `PING` returned `NOAUTH`, authenticated `PING` worked before and after a worker restart, and Docker reported no published Redis port. No hosted Redis or worker was started.
