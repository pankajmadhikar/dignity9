# 07 — Phase 4.1 acceptance report

**Engineering rehearsal passed on fictional data. Clinic acceptance remains pending.** The existing registration-to-approval workflow remains in place. The editor now offers opt-in automatic draft saving with visible state and explicit approval. The worker can shut down while Redis is unavailable.

- **Verification:** Production build, 16 API/web tests and 5 Chrome tests passed. The browser suite covers draft recovery, sign-in, role workflows, approval, PDF retrieval and corrections.
- **Digital print:** 24 medicine rows with wrapped instructions rendered over four A4 pages without a split row. First- and last-page renders showed the expected identity and signature areas. Physical output and native print settings remain unverified.
- **Isolated recovery:** Restored PostgreSQL and private files together, checked migration state, restarted API/Redis/worker, and verified staff sessions, patient links, restored bytes and one no-consent reminder outcome.
- **Remaining gates:** Practicing-staff observation, physical printer test, target storage and provider recovery, role/print sign-off, and review of what happens to unconfirmed edits during a forced closure. The local exercises cannot establish whether the app is comfortable through a full clinic session.

Reviewed the [README](../../README.md), [Phase 4 report](../phase-4-doctor-experience/10-phase-4-final-report.md), [Phase 3 report](../phase-3-engineering/10-phase-3-final-report.md), existing test suites and known risks. No repository `CLAUDE.md` was present.

Run the [supervised scenarios](04-clinic-test-scenarios.md), collect [actual staff feedback](05-clinic-feedback.md), and complete the [printer check](02-printing-validation.md) before agreeing on a pilot decision. Phase 5 was not started.
