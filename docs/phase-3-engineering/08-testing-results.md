# 08 — Testing results

| Verification | Final result |
|---|---|
| Production build | Passed web and API TypeScript/build; Vite reports the existing large bundle warning. |
| `npm test` | **15 passed, 0 failed**: 14 API/messaging tests and one web form test. |
| `npm run test:e2e` | **4 passed, 0 failed** in Chrome on a migrated fictional demo. |
| Migration | Fresh and prior-schema populated cases passed; expected invalid-data failure rolled back, was resolved, and reapplied. |
| Performance | Alternating 30-request local comparison and PostgreSQL query plans recorded in [06](06-performance-results.md). |

New or extended test coverage in [`access.test.ts`](../../apps/api/test/access.test.ts): all four staff roles against unreviewed files, reception after review, other-clinic denial, ordered report compound references and required visit, duplicate prescription version, invalid origins and JSON, direct readiness, scoped older visits with tie-break, formatted phone lookup, two concurrent queue writes and two concurrent draft writes. Existing reminder retry, approval replay, cancellation, portal snapshots, duplicate patient/report and consultation workflows passed.

The first integration run caught the review filter on the wrong handler; it was moved before the final clean run. Tests now use migrations through [`test.sh`](../../apps/api/scripts/test.sh), preserving checks Prisma schema push alone cannot create. Browser suite includes login, duplicate-safe patient switching, start/save/re-auth/review/approve, PDF retrieval, responsive patient chart, and follow-up cancellation. Live S3, providers, DB failure during a clinical write, physical printing, and a full deployed security retest were not performed.
