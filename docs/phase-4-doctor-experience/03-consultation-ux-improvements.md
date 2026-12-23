# 03 — Consultation workflow

The [editor](../../apps/web/src/features/consultations/ConsultPage.tsx) is organized as patient/current visit, findings, diagnosis, prescription, laboratory tests, advice/follow-up, and review. Examination, notes and treatment plan can be opened when needed. The editor distinguishes New visit, Draft, Pending review, Approved and Draft correction.

Drafts still use the existing explicit save. An empty optional field is allowed. If a doctor has typed into an add-to-list control or entered medicine details without a name, save prompts them to finish or clear it instead of silently omitting it. Review shows the patient identity, clinical context, medicine order and instructions, tests and follow-up. Approval validation still runs on the server; clearing an old complaint no longer lets that old value satisfy the clinical-content rule.

The existing navigation guard, in-tab reauthentication, optimistic update checks, approval idempotency and audited correction/versioning remain in place. Local tests exercise save failure, retry, reload/resume and correction without replacing the v1 link. Drafts successfully saved on the server can be resumed; unsaved edits cannot be recovered after a browser crash or forced close.
