# Dignity Clinic

Outpatient desk for one clinic: registration, vitals, a live queue, consultations, prescriptions, laboratory uploads, follow-ups, and an audit log. A patient can open an expiring link for prescriptions and reports. Follow-up reminders are queued in Redis and sent only when WhatsApp or SMS credentials are configured.

The pilot is a general-physician clinic, English only, Asia/Kolkata, and a single clinic. Billing is not included. Session cookies stay on the server. Medical files stay in private storage and are not cached by the PWA.

## Stack

React, TypeScript, Vite, Tailwind, and shadcn-style components on the desk. Forms use React Hook Form and Zod. Server data uses TanStack Query. The API is Express, PostgreSQL, and Prisma, with Socket.IO for the queue. BullMQ and Redis run reminders. Files use local storage in development and S3-compatible storage when `STORAGE_DRIVER=s3`. API docs are at `/api/docs`.

## Run

Use Node 22.13+ within the Node 22 release line. PostgreSQL and Redis need to be running locally. `docker compose up -d` starts both if you do not already have them. Copy `apps/api/.env.example` to `apps/api/.env` and set `DATABASE_URL` to your local database. If using Compose, its development URL is `postgresql://dignity:dignity@localhost:5432/dignity9?schema=public`.

```bash
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

Open http://localhost:5173. `npm run dev` starts the API, the reminder worker, and the web app.

| Role | Email | Password |
|---|---|---|
| Reception | reception@dignity.test | Clinic#2026 |
| Doctor | doctor@dignity.test | Clinic#2026 |
| Laboratory | lab@dignity.test | Clinic#2026 |
| Admin | admin@dignity.test | Clinic#2026 |

`npm run db:seed` wipes the selected database and loads the sample clinic. Only run it against a disposable local demo database. It refuses to run when `NODE_ENV` is production. The login shortcuts are available only on the Vite development server.

## Clinic workflow

Find or register a patient at the Desk and add their visit. Doctors open a visit from Today, explicitly start it, and can take another set of readings from the chart. Save drafts or review the prescription before approval. Approved versions can be printed from the visit or from the patient profile. Clinic → Consultation suggestions is where authorized staff maintain symptom, diagnosis, medicine and test suggestions; these lists start empty. Doctors can save and explicitly apply clinic medicine templates.

Each lab report is reviewed individually. A patient link only includes prescriptions approved and reports reviewed before the link was created; create a new link to include newly released records. Staff can revoke active links from the patient profile.

## Existing databases and deployment

On a fresh database use `npm run db:migrate`. For a database previously created with `db:push`, first back it up and verify it matches the `20261222000000_outpatient_baseline` migration. On a verified matching database, mark that baseline as applied with `npx prisma migrate resolve --schema apps/api/prisma/schema.prisma --applied 20261222000000_outpatient_baseline`, then run `npm run db:migrate`. Rehearse this on a restored copy before updating any clinic database. Never seed a database with real records.

Run the API and reminder worker as separate processes. The [production-readiness runbook](docs/phase-6-production-readiness/09-deployment-and-rollback.md) covers the same-origin TLS proxy, release sequence and rollback. Reminder delivery stays off unless explicitly enabled with complete provider configuration and patient consent. Approval commits the follow-up and dispatch record in PostgreSQL; the worker dispatches it to Redis at 09:00 on the due date in the pilot's Asia/Kolkata timezone and retries enqueueing after an outage. The migration backfills upcoming open follow-ups; review overdue legacy reminders separately. `/api/health` checks process liveness; `/api/ready` checks DB readiness.

## Tests

```bash
createdb dignity9_test
npm test
npx playwright install chromium
npm run test:e2e
```

The API suite applies migrations and clears fixtures only in a loopback database whose name ends in `_test`. Use a disposable database. The suite checks patient isolation, clinical permissions, record constraints and reminder recovery. Playwright exercises intake, consultation, PDF retrieval and follow-up cancellation against demo data.
