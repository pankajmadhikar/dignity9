# 09 — Performance and testing

## Paired local benchmark

Phase 4.1 and Phase 5 compiled APIs used the same loopback PostgreSQL clone, with 10,006 fictional patients, 3,076 lab orders and 3,076 follow-ups. A single authenticated requester alternated request order between builds; each path had four warmups and 30 timed HTTP reads, including reading the decoded response. All measured responses returned 200. No writes other than normal login/audit traffic were timed.

| Request | Before p50 / p95 ms | After p50 / p95 ms | Before → after bytes |
|---|---:|---:|---:|
| Complete mobile lookup | 1.65 / 3.82 | 1.70 / 2.84 | 408 → 408 |
| Queue — four rows | 2.84 / 3.11 | 2.89 / 3.37 | 4,698 → 4,698 |
| First page of a 77-visit chart | 5.94 / 9.70 | 6.24 / 10.92 | 65,489 → 66,451 |
| Older page of the same chart | 7.03 / 17.98 | 5.22 / 7.97 | 54,717 → 13,734 |
| Default lab worklist | 6.10 / 6.85 | 7.76 / 9.62 | 44,690 → 47,600 |
| Lab lookup — old unfiltered list vs exact mobile, one order | 6.28 / 22.87 | 6.95 / 8.57 | 44,690 → 989 |
| Tasks default | 4.26 / 6.93 | 6.01 / 11.26 | 12,939 → 16,259 |

Older history returned about **75% fewer bytes** by omitting unrelated sections. An earlier paired run found the same byte reduction and 8.63 → 6.84 ms p95. The lab lookup comparison reflects different result sets, since the old API could not filter the worklist. The default lab response and Tasks grew with visit context, consent and reminder history. These measurements are local and do not establish peak-clinic latency. Existing patient, visit, vital and lab indexes were retained; no schema migration or new index was needed for the measured changes.

## Verification

- `npm test`: **19 passed** (17 access/integration tests, one messaging test, one web unit test). Coverage includes concurrent registration/check-in, stale queue changes, append-only repeat vitals, file type/size checks, scoped lab and chart paging, report release, staff-role changes, reminder rescheduling/cancellation, patient links and prescription isolation.
- `npm run test:e2e`: **8 Chrome tests passed** on a disposable demo. Includes two reception clients and offline/reconnect/refresh, repeat vitals, an interrupted lab upload and retry, review and lookup, admin role and catalogue editing, and existing draft/approval/PDF flows. Chrome checked no horizontal overflow at 320px for reception and lab.
- `npm run build`: web and API passed; Vite still reports a large-bundle warning.
- A separate real Redis/BullMQ rehearsal produced one no-consent `SKIPPED` occurrence and no job or notification for a cancelled task. No WhatsApp/SMS messages were sent.

Playwright starts the app in test mode so exercising multiple demo roles does not hit the production per-IP login limiter. The local run used isolated ports, databases and Chrome; it did not change production credentials or use patient records. See [access tests](../../apps/api/test/access.test.ts) and [browser workflows](../../e2e/clinic.spec.ts).
