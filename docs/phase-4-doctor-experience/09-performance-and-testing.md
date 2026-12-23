# 09 — Performance and testing

## Measurements

Compiled API against a disposable local PostgreSQL clone: about 10,000 fictional patients, 40,152 historical prescriptions, 450 medicine labels and 150 each of fictional symptom and diagnosis labels. One authenticated requester, three warmups and 30 timed requests per path, alternating read order. Timings include reading the response body. The draft measurement used a separate fictional active visit with one medicine, a new note on each write and the returned revision on the next write.

| Request | p50 ms | p95 ms | Bytes |
|---|---:|---:|---:|
| Doctor dashboard | 4.33 | 6.06 | 17,786 |
| Patient overview | 5.37 | 8.70 | 65,489 |
| Older patient history page | 4.98 | 8.97 | 54,717 |
| Full catalogue (original editor fetch) | 3.01 | 4.28 | 40,293 |
| Complaint search | 1.15 | 1.96 | 644 |
| Diagnosis search | 1.12 | 1.53 | 668 |
| Medicine autocomplete | 1.20 | 1.60 | 661 |
| Visit open with history | 6.72 | 8.54 | 43,862 |
| Visit open with deferred history | 3.69 | 4.58 | 3,911 |
| Prescription draft save | 7.96 | 9.70 | 1,759 |

The visit and catalogue rows compare retained and optimized API paths on the same build and dataset. An initial editor load now skips the full catalogue and loads history only when requested. Search timings exclude the intentional 200 ms debounce and browser rendering. The table does not establish browser paint timing, clinic-Wi-Fi speed, or a measurable dashboard/save improvement over Phase 3.

## Verification

- `npm run build` passed for web and API. Vite still reports a bundle-size warning.
- `npm test` passed 16 tests: 15 API/messaging and one web unit test. They cover bounded catalogue search, clinic/patient isolation, queue and draft conflicts, approval replay, correction, reviewed reports and reminder recovery.
- The [Chrome suite](../../e2e/clinic.spec.ts) passed all four tests. It covers the reception and doctor boards, switching patients, catalogue use, template preview/append, failed save/retry, reauthentication, draft reload, review, corrections, PDF retrieval and follow-up cancellation.

All runs used fictional data. Actual browser print output on clinic stock, live provider delivery and deployment recovery were outside local verification.
