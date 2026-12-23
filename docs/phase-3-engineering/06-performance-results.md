# 06 — Measured performance results

**Method:** previous reliability build versus current compiled API on the same upgraded PostgreSQL copy with 10,005 fictional patients, 40,152 prescriptions and 3,076 lab reports. Node 22.24, two local HTTP listeners, alternating order, three warmups then 30 timed requests per build/endpoint; full decoded body consumed. All measured requests returned 200. Milliseconds and bytes below are local observations.

| Endpoint | Before p50 / p95 ms | After p50 / p95 ms | Before → after bytes |
|---|---:|---:|---:|
| Exact phone `/api/patients?q=8000000042` | 8.42 / 9.71 | **1.74 / 2.91** | 408 → 408 |
| Substring `/api/patients?q=00042` | 8.89 / 9.69 | 9.05 / 10.41 | 7,922 → 7,922 |
| Longitudinal patient chart | 5.73 / 7.83 | 6.03 / 7.64 | 65,447 → 65,470 |
| Historical visit editor | 7.45 / 8.28 | 7.40 / 8.82 | 44,702 → 43,862 |
| Today's queue | 2.66 / 4.66 | 2.71 / 4.01 | 3,702 → 3,702 |
| Catalogue (450 items) | 2.15 / 2.68 | 2.15 / 2.76 | 24,313 → 24,313 |
| Lab worklist | 5.29 / 6.53 | 5.54 / 6.67 | 47,790 → 44,690 |
| Doctor dashboard | 4.69 / 6.94 | 4.81 / 7.21 | 16,780 → 16,780 |
| Tasks (existing first page) | 3.80 / 5.65 | 4.01 / 7.31 | 12,939 → 12,939 |

Representative `EXPLAIN (ANALYZE, BUFFERS)` on the copy: the old OR query scanned 10,005 patients (21.263 ms in that probe); the exact query used `Patient_clinicId_mobile_idx` and ran in 0.320 ms in that probe. The alternating HTTP comparison is the stronger end-to-end comparison. [Patient search](../../apps/api/src/modules/patients/routes.ts) uses the existing index and preserves the slower substring option.

The current pass improved complete phone lookup and reduced lab/history payloads. It did not demonstrate faster substring search, catalogue, worklists or dashboard latency. The earlier 3.34 MB → 12,939 B Tasks change and repeated-auth fix predate this paired comparison. Existing index trials are in the [Phase 2 database audit](../phase-2-validation/03-database-performance-audit.md). Direct PDF latency, concurrent peak throughput and real clinic network timings were not newly measured.
