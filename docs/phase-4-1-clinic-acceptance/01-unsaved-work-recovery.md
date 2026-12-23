# 01 — Unsaved work and draft recovery

Phase 4 already warned before leaving with edits, kept them in the open tab during reauthentication, and resumed drafts saved to PostgreSQL. It could not recover an edit that had never reached the server. [ConsultPage.tsx](../../apps/web/src/features/consultations/ConsultPage.tsx) now offers **Automatically save unfinished drafts for this visit**, off by default.

| Situation | What the doctor sees and can recover |
|---|---|
| Edit in an active consultation | **Unsaved changes** until a save is confirmed. With the checkbox on, the editor waits two seconds after the last change, then shows **Saving draft automatically**. |
| Confirmed draft | **Draft saved to clinic** with the server revision time. Reopen the visit after reload, tab closure, or sign-in to recover that draft. The checkbox starts off when the chart is reopened. |
| Partially entered symptom, diagnosis, test, or unnamed medicine row | The draft remains unsaved and the status asks the doctor to finish or clear the open entry, rather than omitting it. |
| Network or server failure | Automatic saving stops, edits stay open, and an error appears. The doctor can review and save again explicitly or re-enable automatic saving. A lost response may leave a committed draft on the server; the UI does not show it as confirmed. |
| Expired session | The existing sign-in dialog keeps the edits in the open tab. After signing in, the doctor must save or explicitly re-enable automatic saving. |
| Someone else updated the visit | The existing revision check rejects the stale write. Automatic saving stops; compare with the latest draft before retrying. |
| Refresh, close or crash before confirmation | The existing browser/navigation warning still applies where supported. A forced exit, browser crash or offline tab closure can lose edits made since the last confirmed draft. |

Automatic saving uses the existing draft endpoint and validation. It is available only for the assigned doctor during an active consultation. It cannot approve a prescription, overwrite an approved version, schedule a reminder or issue a lab order. It is paused during review, history, reauthentication and navigation confirmation. No clinical recovery data is written to browser storage and no schema change was needed.

[Playwright](../../e2e/clinic.spec.ts) covers the refresh warning and cancel, no default write, a failed automatic save, retry, persisted draft status, closing and reopening a confirmed draft, and explicit approval. It also checks that reauthentication preserves edits without replaying an automatic save. The API suite covers concurrent draft conflict.
