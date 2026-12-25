# 09 — Performance and monitoring

## Browser comparison

Same Mac, Chrome, 1280 px, local Vite plus API on the same fictional DB; one warmup and six paired observations per build with alternating execution order. Medians measure visible browser operations, not hosted latency.

| Operation | Before | After |
|---|---:|---:|
| Initial entry and current patient visible on Today | 290 ms | 234 ms |
| Open consultation and render diagnosis field | 127 ms | 127 ms |
| Open patient history and render visits | 65 ms | 67 ms |
| Add medicine and focus name | 69 ms | 76 ms |
| Directory search with API response and debounce | 290 ms | 293 ms |

The 2–7 ms differences on interactive operations are small relative to the sample and browser scheduling; no material slowdown was established by this check. Removed external font requests. Main web chunk was **719.85 → 723.67 KB** minified for the ordinary build; it still exceeds Vite's size warning. No browser, device or long-duration service-level claim follows from this run.

## Local HTTPS mixed load

Ten concurrent readers, one sequential revision-checked draft writer and one uploader exercised the full stack. **1,030 measured requests, zero unexpected failures, 1.57 s elapsed** on a small restored fictional DB; uploads were small PDFs. An independent queue write delivered its authenticated WebSocket update in **22.0 ms**.

| Action | Count | p50 ms | p95 ms | Phase 6 p95 ms |
|---|---:|---:|---:|---:|
| Patient search | 200 | 10.2 | 16.9 | 46.4 |
| Medicine search | 200 | 10.3 | 19.6 | 36.4 |
| Queue read | 200 | 15.2 | 25.0 | 40.2 |
| Patient history | 200 | 17.8 | 29.2 | 48.4 |
| Consultation read | 200 | 18.6 | 25.0 | — |
| Draft save | 20 | 44.0 | 60.3 | 95.7 |
| Report upload | 10 | 41.0 | 70.1 | 109.7 |

The [Phase 6 run](../phase-6-production-readiness/08-monitoring-and-performance.md) used about 10,005 patients and 20,000 historical visits; Phase 7 used a much smaller fixture and substituted consultation reads for PDF fetches. Lower numbers do not establish a throughput gain. Rerun a matched-volume soak on the full hosted stack.

## Health and alerting

Hosted HTTPS page, `/api/health` and DB-backed `/api/ready` returned 200. Local Redis returned `PONG`. A separate worker recorded a due-time dispatch retry with Redis unreachable, shut down, restarted with Redis, and completed the same no-consent occurrence once as `SKIPPED`, with zero sends. The nominal dispatch was **03:30 UTC / 09:00 Asia/Kolkata**. The replay moved only the fictional dispatch timestamp; no real provider credentials were used.

Reviewed 1,056 request records from the rehearsal: only allowlisted group, status, timing and log metadata appeared. A deliberate proxy 502 did not log the fictional patient-link marker. The hosted alert destination is unconfigured, so delivery and escalation were not verified. Configure external HTTPS checks, DB readiness, Redis/worker backlog and backup-age monitoring; validate a test alert with the designated recipient and no patient data.
