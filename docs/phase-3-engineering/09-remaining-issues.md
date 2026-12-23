# 09 — Remaining issues

No confirmed P0 data loss or authorization bypass was reproduced in this bounded run. This is not a production security certification.

| Priority | Remaining issue and recommended work |
|---|---|
| P1 | **Clinic policy:** Confirm reception printing/approved report permissions, Lab patient/chart projections, record release and printed complaint/vitals. Current enforcement improves the known open paths but is not a clinic-approved field-by-field policy. |
| P1 | **External recovery:** Live S3 IAM, encryption, coordinated backup/restore, scanning, deployment TLS, worker monitoring and provider credentials have not been verified. Use a controlled target and fictional records before go-live. |
| P1 | **Clinical recovery limits:** Unsaved data remains in memory; a crash or forced close can lose it. Design server-side recovery that does not persist PHI on shared workstations, and verify interrupted DB writes and ambiguous provider acceptance. Provider sends do not have end-to-end exactly-once guarantees. |
| P1 | **Issued print contents:** Pharmaceutical content stays doctor-managed; requested complaint/vitals still need clinic-approved snapshot and print requirements. |
| P2 | **Integrity scope:** Nullable or duplicated relationships in general documents, queues, follow-ups and audit actors not covered by the new FK design should be reviewed with data profiling. Concurrent distinct registration can still conflict on generated patient codes; use a durable allocator if clinic volumes warrant it. Existing audit rows are not immutable. |
| P2 | **Performance and navigation:** Substring patient search still scans; benchmark realistic search mixes before adding trigram indexes. Lab worklist filtering, basic medicine catalogue limits and HTTP refresh scope remain. Older visit paging still repeats the patient chart's non-visit data. |
| P2 | **Operational security:** Rate limits remain process-local; verify proxy trust; a revoked HTTP session does not immediately tear down an established socket. Verify legacy staff credentials and administrator password provisioning controls. |
| P3 | **Edge verification:** Clinic print stock, uncommon glyphs and physical pagination; handset accessibility and bundle-splitting evidence; operational dashboard refinements. |

Source and original priority mapping: [Phase 2 issue register](../phase-2-validation/09-issues-and-priorities.md) and [issues addressed](01-issues-addressed.md).
