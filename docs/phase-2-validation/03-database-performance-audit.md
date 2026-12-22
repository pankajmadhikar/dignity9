# 03 — Database performance audit

## Measured dataset

A disposable, migrated PostgreSQL 16 database was seeded with fictional data and bulk-generated rows using `generate_series`, followed by `ANALYZE`. Total: **10,005 patients, 20,081 visits, 40,152 prescription versions, 80,302 prescription items, 450 medicine names, 3,076 lab reports and 3,076 follow-ups**. Benchmark report rows are metadata only, not 3,076 real files. A heavy chart had 77 visits, plus 76 related follow-ups and laboratory orders from the generated sample. The clinic, demo-role identities and analytic shape are single-clinic. These are local, warmed query shapes, not production plans or load guarantees.

## PostgreSQL evidence (`EXPLAIN (ANALYZE, BUFFERS)`)

| Representative SQL shape | Plan and measured execution | Candidate and implication |
|---|---|---|
| Clinic-scoped name/code `ILIKE '%00042%'` or mobile substring, sort by `updatedAt`, 20 results | Sequential scan, **6.760 ms**, 193 shared hits; 9,894 rows filtered out; top-N sort | Exact lookups and substring lookups have different plans. Do not assume the ordinary clinic/name index will accelerate a leading wildcard. Measure a trigram strategy or simpler prefix/exact paths before accepting any extra index. |
| Items by six prescription IDs, order by `sortOrder` | Sequential scan **9.916 ms**, 1,147 shared hits and 80,290 rows filtered — only 12 returned | Trial `(prescriptionId, sortOrder)` used a bitmap index; **0.072 ms**, 21 hits + 5 reads. Index helps lookup, not necessarily the global order across several parents. |
| Reports by four lab order IDs, order by `reportedAt` | Sequential scan **0.451 ms**, 72 shared hits; 3,072 filtered out | Trial `(labOrderId, reportedAt)` used a bitmap index; **0.063 ms**, 7 hits + 3 reads. Consider digest dedupe lookup separately. |
| Clinic/patient filter on open and historical follow-ups, order by `dueDate`, top 20 | Sequential scan **0.237 ms**, 53 shared hits; 3,000 filtered out | Existing `(clinicId, status, dueDate)` targets worklists; a patient/due-date index is a lower-priority candidate, not benchmarked. |

The two candidate indexes were created only within an isolated transaction, plans observed, then rolled back. No index was added to the repository or clinic database. These timings are targeted SQL probes, not a claim that HTTP p95 would improve by the same factor.

## Query and integrity findings

- **[PERF-02](09-issues-and-priorities.md#perf-02--p2-substring-and-child-lookups-scan-whole-tables):** [`Patient.findMany`](../../apps/api/src/modules/patients/routes.ts#L74) matches `contains` and caps at 20 with no cursor; reproduce with the given term and scale, then compare the query plans above. [`ownVisit`](../../apps/api/src/modules/consultations/shared.ts#L40) loads prescription items, lab reports, documents, and alerts. A temporary Prisma query-event trace counted **14 statements** both for a two-visit chart and for the heavy chart (50 of 77 visits, 76 lab orders); this is consistent with batched includes and not per-row N+1 on these cases. Full endpoint counts are in the [API audit](04-api-performance-audit.md); other workflows were not traced.
- **[PERF-01](09-issues-and-priorities.md#perf-01--p1-unbounded-tasks-response):** Tasks returns entire pending follow-up and unreviewed-report sets. It joins related display fields and returns full rows plus relationships. See the measured [HTTP payload](04-api-performance-audit.md). In the patient chart, visits cap at 50 and follow-ups/alerts at 20, while labs/documents are uncapped. Capturing 77 visits for one patient verified why a fixed cap cannot support full history by itself.
- **[DB-01](09-issues-and-priorities.md#db-01--p2-data-integrity-relies-partly-on-application-checks):** Same-patient queue insertion and concurrent draft writes protected the tested invariants. [`schema.prisma`](../../apps/api/prisma/schema.prisma) still lacks a unique visit/version constraint for Rx and uses separate lab patient/visit FK relationships. Patient-code allocation reads the highest existing code ([`nextPatientCode`](../../apps/api/src/lib.ts#L119)); concurrent registrations with distinct mobiles were not load-tested. Validate offending rows on a copy before adding constraints or changing identifiers.

For reproduction, generate the above row cardinalities with two approved versions per visit and two items per version, plus 75 extra visits for one patient. Run `ANALYZE`; use `EXPLAIN (ANALYZE, BUFFERS)` on the same filter and parent counts. Compare multiple warm and cold samples on clinic-like volumes, and measure write/index costs before proposing a migration.
