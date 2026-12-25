# 01 — Existing UI audit

Baseline: the checked-in release at the start of Phase 7, run against a newly migrated and seeded loopback database. The existing hosted Vercel staging site is a separate reference; its uploads, worker and sockets are disabled.

## Architecture and prior work

Reviewed the [README](../../README.md) and the Phase [1](../product-audit/), [2](../phase-2-validation/), [3](../phase-3-engineering/), [4](../phase-4-doctor-experience/), [4.1](../phase-4-1-clinic-acceptance/), [5](../phase-5-clinic-operations/) and [6](../phase-6-production-readiness/) reports alongside the implementation. The Vite PWA uses React Router for role-specific routes, TanStack Query for server state, React Hook Form/Zod for intake and auth, and shared Tailwind/Radix controls. The Express/Prisma backend owns clinical state, roles, versioning and files. Socket.IO invalidates worklists, with periodic refresh as fallback. Preserve the safeguards from earlier phases: unsaved-work warnings, explicit approval, visit and patient scoping, append-only readings, individual report review, consent and expiring patient links.

| Surface | Before-state friction | Design response |
|---|---|---|
| Shell/login | Title and clinic repeat, dark sidebar dominates, mobile navigation horizontally scrolls account actions out of view. Decorative login half competes with sign-in. | Quiet responsive navigation, one account menu, compact product branding. |
| Doctor Today | Current and next patients compete with equal-weight cards, alerts sit after routine admin work. | Prioritize current and next, use a queue worklist with aligned tokens, and place alerts first in the secondary column. |
| Consultation | Patient context and vitals stack above the form at tablet widths; every medicine shows ten inputs; long editing surface obscures review/draft action. | Context rail on desktop, compact safety summary, in-page section navigation and progressive disclosure for optional medicine details. |
| Intake and queue | Search, queue date, repeated status badges, registration and vitals have similar visual weight. Historical rows compete with open visits. | Distinguish intake from the worklist, align tokens/actions, separate optional registration and readings. |
| Patient records | Visits and ancillary records are spread across large equal panels; dated items are hard to scan. | Chronological visit list with section links and predictable documents/follow-up areas. |
| Lab | Test name dominates patient identity, every order has a freestanding upload form, file information is easy to overlook. | Patient-and-visit worklist, order-specific upload area, clear report review status. |
| Admin and tasks | Eight equal analytics cards push staff and configuration below the fold; long page and repeated card outlines. | Staff and configuration navigation, compact statistics, calmer list rows. |
| Shared controls | Repeated rounded borders and shadows, especially nested medicine/queue panels; tiny uppercase labels; modal lacks a universal short-viewport scroll boundary. | Shared type and spacing tokens, flat panels and dividers, persistent focus styling, scrollable dialogs and contained tables. |

The [before screenshots](screenshots/) are named `before-<screen>-<width>.jpg`. The comparison set includes sign-in, Today, consultation/editor, prescription, history dialog, patient chart, desk, directory, registration, laboratory, admin, tasks and patient portal at 390, 768 and 1440 px.
