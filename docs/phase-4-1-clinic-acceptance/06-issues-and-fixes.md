# 06 — Issues and fixes

| Issue | Change | Evidence and remaining risk |
|---|---|---|
| Edits before manual save were lost after forced closure | [Consultation editor](../../apps/web/src/features/consultations/ConsultPage.tsx) adds per-open-visit opt-in automatic draft saves and clear unsaved, saving and confirmed states. | Chrome covered a failed auto-save, retained edits, retry and reopening a confirmed draft. Unconfirmed offline or crash edits can still be lost. |
| Background failure could be mistaken for a saved draft | Automatic writes stop after failure; the existing 401 flow retains the edit and requires explicit save or opt-in again. | Browser fault injection aborted a save and verified no server draft; sign-in and concurrent conflict regressions passed. |
| Worker shutdown waited indefinitely during an isolated Redis outage | [Reminder worker](../../apps/api/src/jobs/worker.ts) uses the library's forced close when Redis is not ready, while retaining graceful closure when connected. | Isolated reproduction hung on the old worker. Patched worker exited with code 0 in about 2.0 s; the pending occurrence was recovered and recorded once. Provider ambiguity remains possible if an external send was already in flight. |
| Expiry rehearsal initially used database-local wall time | Corrected the fictional test timestamp to UTC to match stored Prisma timestamps. | The same link returned 404 immediately before and after restore. No application expiry changes. |
| No physical device or practicing staff available | Prepared A4 and acceptance scripts and recorded controlled results separately. | No physical print pass, staff feedback, or rollout approval claimed. |
