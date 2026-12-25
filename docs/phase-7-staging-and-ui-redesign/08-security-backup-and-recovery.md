# 08 — Security, backup and recovery

## Security evidence

- Hosted and isolated HTTPS login, RBAC and secure cookie checks passed. Foreign-origin writes were rejected; the foreign origin was not reflected in CORS. Patient links stayed `no-store`; anonymous access and revoked-link access were denied in the applicable checks.
- Hosted database preflight observed five migrations and zero patients/files. The restricted transaction-pooler role was reused; Phase 7 made no hosted schema or permission changes. No live providers or messaging were enabled.
- Vercel shared test credentials are intentionally public and limited to the fictional stage; the administrator is separate. Unresolved Phase 6 dependency advisories remain tracked; Phase 7 did not change dependencies. Never use this stage for real records.
- Local authenticated file retrieval returned the original bytes after recovery and enforced `no-store`; anonymous access was denied. Format and size controls are covered in the API suite. The current release path streams through authorization; no hosted bucket, signed-URL expiry or malware scanning was verified. Format/content checks, size limits, private storage, explicit staff review and the pilot restriction to fictional files are the current compensating controls. They are not malware scanning.

## Restore evidence

| Rehearsal | Observed result |
|---|---|
| Hosted Supabase logical backup | Certificate-verified PostgreSQL 17 session; application `public` schema exported with session data excluded. AES-256-GCM CMS archive decrypted and restored into a network-isolated PostgreSQL 17 container. Skipped the archive's `CREATE SCHEMA public` entry because the empty target already provided it. Restore and verification **251 ms**; five migrations, one clinic, four users, zero patients/sessions, validated report-to-visit constraint. No hosted files to restore. |
| Coordinated local full-stack backup | Stopped the disposable browser API, dumped PostgreSQL and archived its corresponding private file directory at one cut-off. Encrypted both archives, decrypted to a new directory and restored a separate DB. **0.27 s** for decryption, restore and count comparisons: **10 patients, 11 visits, 6 prescriptions, 2 reports, 0 documents, 2 follow-ups**. Five migrations matched. An uploaded fixture's recovered bytes matched through the authenticated HTTPS route. |

These times describe tiny fictional fixtures and exclude host provisioning; they are not RTO commitments. The encrypted archives and rehearsal key were local. No approved off-site destination, storage version inventory or key-recovery drill was available. For a full staging target, assign separate backup/restore identities, encrypt and store copies off host, hold DB writes and worker while taking a coordinated cut-off, and rerun record counts, role/file checks, link expiry/reconciliation and restored queue checks before reopening access.
