# 07 — Follow-ups and reminders

[TasksPage.tsx](../../apps/web/src/features/follow-ups/TasksPage.tsx) offers open, overdue, today/upcoming and closed history filters. The API computes the local day from the clinic timezone (Asia/Kolkata for the pilot). Open tasks show current messaging consent, scheduling or delivery state, and up to five recent recorded reminder occurrences. Closed tasks stay readable without edit controls. “Overdue” means still open after its due date, not a diagnosis or an inferred patient decision.

[Tasks API](../../apps/api/src/modules/follow-ups/routes.ts) adds the view filter, clinic-scoped cursor validation and optional `expectedUpdatedAt`. Concurrent changes or a stale reschedule are rejected instead of overwriting a newer appointment. Cancellation still requires an audit reason. Rescheduling advances the existing reminder occurrence when the date changes; it does not alter an issued prescription.

API tests covered schedule, stale updates and cancellation. Against a newly isolated Redis and PostgreSQL clone, the real BullMQ worker recorded one `SKIPPED` occurrence for the rescheduled no-consent patient and removed a cancelled dispatch without creating a job or notification. No provider credentials were supplied and no actual messages were sent. The history represents application occurrences, not carrier delivery receipts or every retry.
