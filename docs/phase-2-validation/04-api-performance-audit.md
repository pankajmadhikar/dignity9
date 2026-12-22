# 04 — API performance audit

## Measured HTTP requests

Compiled Express API on loopback, one authenticated doctor session, Node 22.24, synthetic [benchmark dataset](03-database-performance-audit.md). Three warm-up reads then 30 serial reads per endpoint. Timing starts before fetch and ends once the full response body is consumed; bytes are decoded response body size, excluding headers. All samples returned 200. No internet/proxy latency or concurrent production work is represented.

| Endpoint / shape | p50 ms | p95 ms | Bytes |
|---|---:|---:|---:|
| `/api/patients?q=00042` substring | 10.3 | 13.3 | 7,922 |
| `/api/patients?q=8000000042` exact mobile | 11.2 | 20.0 | 408 |
| `/api/patients/p42` ordinary chart | 4.5 | 11.4 | 2,215 |
| `/api/patients/p1` heavy chart | 18.7 | 44.1 | 65,447 |
| `/api/visits/h1` longitudinal visit editor | 28.8 | 83.8 | 44,590 |
| `/api/catalogue` 450 medicine names | 5.7 | 11.1 | 24,313 |
| `/api/labs` open list capped at 50 | 7.8 | 26.8 | 47,790 |
| `/api/tasks` uncapped worklists | 114.8 | **158.0** | **3,344,532** |
| `/api/dashboard` current board | 6.0 | 9.5 | 16,780 |
| `/api/queue` daily queue | 3.2 | 8.4 | 3,702 |
| `/api/prescriptions/rh1-1/pdf` short legacy-format PDF | 18.4 | 42.4 | 2,372 |

Twenty simultaneous substring searches returned 200; p95 was **103.5 ms** for that burst. It is not a throughput or soak test. The local Vite build's main chunk was **634.42 kB minified / 194.27 kB gzip**, with a bundle-size warning, not a measured first-paint time.

## Query counts

In a separate run, Prisma query events were enabled in a disposable compiled copy. A single sequential authenticated request per endpoint emitted the counts below, including auth and audit statements. Only query table labels/counts were logged, not arguments. These are request-level counts, independent of the HTTP timings above.

| Request | SQL statements | Session + user auth lookups |
|---|---:|---:|
| Ordinary chart / heavy chart | 14 each | 2 each |
| Longitudinal visit editor | 23 | 2 |
| Labs | 11 | 6 |
| Tasks | 14 | 8 |
| Catalogue | 15 | **14** |

For catalogue, only one of 15 statements reads catalogue data; seven identical session/user pairs come from mounted routers authenticating a request before the target handler. [API mounts](../../apps/api/src/app.ts) and [auth middleware](../../apps/api/src/middleware/auth.ts) explain the duplication. No per-entry catalogue query was observed.

## Read paths and proposed work

- **[PERF-01](09-issues-and-priorities.md#perf-01--p1-unbounded-tasks-response):** Request Tasks under the synthetic totals; the 3.34 MB response creates network, parsing and table/card rendering work. [Tasks API](../../apps/api/src/modules/follow-ups/routes.ts#L12) can return a compact paged follow-up list and a separately paged report list with counts without changing clinical records. [TasksPage](../../apps/web/src/features/follow-ups/TasksPage.tsx) currently renders the complete arrays.
- **[PERF-03](09-issues-and-priorities.md#perf-03--p2-overfetching-and-repeated-refreshes):** [Visit GET](../../apps/api/src/modules/consultations/routes.ts#L88) loads up to 20 earlier visits with approved versions and item details; initial editor UI shows mostly summaries. Chart/visit reads also synchronously write an audit event. [`useServerQuery`](../../apps/web/src/hooks/use-server-query.ts) refetches on queue invalidation and [15-second polling](../../apps/web/src/features/queue/realtime.tsx), including screens that need updates at different rates. Browser duplicate-refresh counts were not measured. Authenticate once per request, return small history summaries, fetch full versions on demand, and avoid indiscriminate refresh without dropping audit coverage.
- Catalogue fetch of all 450 labels was modest locally; this path has no search/pagination endpoint and browser `datalist` filters locally. Prefer clinic usability testing before introducing a more complex search. Measured build size and startup behavior may justify route splitting after browser-performance tracing, not by size warning alone.

Reproduce by warming an authenticated HTTP client, sending consecutive requests and reading each body in full. Report status mix and raw/decoded size along with duration; reproduce formula metrics on a lower-bandwidth link and ordinary clinic devices before setting service targets.
