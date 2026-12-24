# 03 — Live queue

Queue rows distinguish a patient's daily token from their current position among open visits and show waiting time only while waiting. Loading, empty, disconnected and stale states are distinct. Staff confirm the named patient/token before moving, returning or closing a visit. Reordering controls appear only on eligible rows.

[Queue API](../../apps/api/src/modules/queue/routes.ts) adds optional `expectedUpdatedAt` to existing change and reorder requests. The Desk sends the revision it displayed when staff opened the dialog. A stale action is rejected with 409, and the Desk refreshes before another action. Existing serializable transactions continue protecting token assignment, duplicate check-in and concurrent changes.

[RealtimeProvider](../../apps/web/src/features/queue/realtime.tsx) reloads on Socket.IO connection and browser reconnection. The existing 15-second poll is the fallback; offline polling is skipped and shared worklists avoid resetting an in-flight fetch on every signal. Lab and follow-up mutations also emit the existing clinic-scoped update signal after commit.

Chrome verified that a second authenticated desk could mark a visit no-show while the first desk was offline, that the first desk caught up without a manual reload, and that a later reload preserved the closed state. API tests exercised duplicate check-in and rejected a repeated reorder with a stale revision. Existing cross-site proxy and long-lived socket policies still require deployment verification.
