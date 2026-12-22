# 01 — Project overview

## Product and scope

Dignity 9 is the clinic web application for the Mahindra Doctor / Mahindra Kashi Doctor outpatient workflow. The target is a fast front desk and doctor workspace: register or find a patient → record vitals → queue the visit → consult and diagnose → approve and print a prescription → track laboratory reports and follow-up → retrieve the history on a later visit. The clinic name and workflow goals come from the Phase 1 brief; the repository and seed call the product “Dignity Clinic.” The clinic's real identity, print stationery, and clinical terminology require sign-off.

The [README](../../README.md) describes a single general-physician clinic, English, Asia/Kolkata, and no billing. Keep the existing web stack. Swaraj, native mobile and desktop applications, billing/payments, and patient appointment booking are outside this roadmap. Responsive browser use is in scope.

| Role | Product outcome | Current entry point |
|---|---|---|
| Reception | Find the right person, take intake readings, and move the visit into the queue | `/queue` |
| Doctor | See who is next, capture decisions quickly, approve/print, then follow up | `/doctor`, `/consult/:id` |
| Laboratory | Match a result to the correct order and hand it to the doctor for review | `/labs` |
| Administrator | Manage staff and clinic settings and see operational activity | `/admin` |
| Patient | Retrieve documents the clinic intends to share | `/portal/:token` |

## Repository and verification

- Baseline: Git commit `e73917d`. This was a read-only source and configuration review plus lockfile and repository checks. Runtime behavior, build/test pass status, deployed schema and data, integrations, device/printer behavior and clinic acceptance are **NOT VERIFIED**. No database connection or test harness was run; dependencies are absent and the API test harness changes schema and truncates fixtures.
- [Root manifest](../../package.json) starts API, web and reminder worker together for development. [Web manifest](../../apps/web/package.json): React 19, TypeScript, Vite 7, Tailwind 3, Radix UI, React Router 7, React Hook Form, Zod, TanStack Query and Vite PWA. [API manifest](../../apps/api/package.json): Express 4, Prisma 6/PostgreSQL, Socket.IO 4, BullMQ/ioredis, PDFKit, Multer, AWS SDK, bcryptjs, Pino and optional Sentry. Versions are declared majors; exact resolutions are in [package-lock.json](../../package-lock.json).
- Frontend: `apps/web/src/app` (routing/providers/cache), `features` (role screens), `components` (shell, form and UI primitives), `services`/`hooks` (HTTP and realtime refresh), `types`/`lib` (wire shapes and formatting). Backend: `apps/api/src/modules` (domain routes), `middleware` (authentication/validation), `integrations` (messaging/storage), `jobs`, `sockets`, `utils` and `config`. PostgreSQL schema is in `apps/api/prisma`. The [Compose file](../../docker-compose.yml) supplies development PostgreSQL and Redis, not an application deployment. The tracked PNGs are PWA icons; `scripts/icons.mjs` generates them.
- Priorities: **P0** blocks real-patient use (safety, privacy or critical recoverability); **P1** high-priority workflow or operational reliability; **P2** medium-priority completeness; **P3** usability/reporting refinement. “Implemented” means a source-traced path; “broken” means the implementation contradicts a required behavior in source. Neither label claims runtime verification.

## Audit documents

[Feature inventory](02-existing-feature-inventory.md) · [Database](03-database-audit.md) · [API/backend](04-api-and-backend-audit.md) · [Frontend/UI](05-frontend-and-ui-audit.md) · [Doctor workflow](06-doctor-workflow-gap-analysis.md) · [Security](07-security-audit.md) · [Testing](08-testing-audit.md) · [Dummy data](09-dummy-data-requirements.md) · [Roadmap](10-production-readiness-roadmap.md)
