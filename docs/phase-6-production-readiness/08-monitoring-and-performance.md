# 08 — Monitoring and load

## Monitoring

| Probe / signal | Local evidence | Target action |
|---|---|---|
| HTTPS `/` and a built asset; `/api/health`; `/api/ready` | Static assets and API served via TLS; deliberately unavailable DB produced liveness 200 and readiness 503. | External HTTPS check every minute; page on three failed probes. Keep health responses free of diagnostics and never proxy HTTP writes. |
| HTTP timings and failures | [App middleware](../../apps/api/src/app.ts) emits status, duration and allowlisted route group, with warnings for 5xx or ≥1 s. Group `lab-orders` distinguishes upload failures operationally. | Alert on sustained 5xx and latency regression; investigate repeated upload 4xx separately from service failures. Inspect aggregation rather than storing raw URLs. |
| Redis, worker and backlog | Actual worker startup and BullMQ completion; sanitized failed/retry logs from [worker](../../apps/api/src/jobs/worker.ts) and [dispatch](../../apps/api/src/jobs/reminder-dispatch.ts). | Monitor process restart/exit and consumer readiness, Redis health and waiting/failed depth, plus oldest due unqueued dispatch. Page if due work stalls for >15 min or terminal failures occur. |
| Storage, crashes, capacity | Locally restored bytes, app stop/start and rollback; API CPU/RSS and DB usage sampled below. | Service supervision plus disk, memory, privileges and encrypted backup age/restore alerts. Use HTTPS probes for edge 502s; Caddy raw error lines are intentionally suppressed to protect link tokens. |

No provider/operations alert sink was supplied. Alert thresholds are proposed; routes, paging ownership and delivery tests remain staging gates.

## Concurrent synthetic validation

Local arm64 macOS (8 logical CPUs, 16 GiB), Node 22, PostgreSQL 16, Redis 8.12.1 and Caddy Docker with local CA. Restored fictional DB plus 10,000 added patients, 20,000 added visits and 450 catalogue labels. HTTPS test used 10 concurrent read loops, one sequential revision-checked doctor writer and one lab uploader. Clients shared fictional role sessions to keep authentication out of the measurements. Timings include receiving each response body. Upload fixture was intentionally small, not a 10 MiB throughput test.

| Action | Count | p50 ms | p95 ms |
|---|---:|---:|---:|
| Exact patient mobile search | 200 | 19.3 | 46.4 |
| Medicine search | 200 | 11.9 | 36.4 |
| Queue read | 200 | 16.1 | 40.2 |
| Patient chart read | 200 | 20.6 | 48.4 |
| PDF fetch | 200 | 29.7 | 56.4 |
| Draft save | 20 | 76.3 | 95.7 |
| Lab upload | 10 | 47.5 | 109.7 |

**1,030 requests, 0 unexpected failures, 2.31 s elapsed.** Peak sampled DB connections: 9 (API pool 8 plus worker activity; excluding sampler); API RSS approximately 134 MiB and peak sampled process CPU 189% (multi-core units). One authenticated Socket.IO peer observed a queue update. Reminder processing was measured separately in [07](07-redis-and-worker-operations.md). This is a short local workload, not capacity sizing, a production SLA, or the result of a soak test.
