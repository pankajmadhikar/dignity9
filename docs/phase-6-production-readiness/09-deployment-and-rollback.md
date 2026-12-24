# 09 — Deployment and rollback

Use a dedicated Dignity 9 staging environment and fictional records. The local rehearsal used Caddy, separate compiled API and worker processes, restored PostgreSQL and private local files, persistent loopback Redis, and an isolated CA. This is not evidence of deployment to the clinic's target host.

1. Build a versioned release on a trusted builder with Node 22 (`npm ci`, `npx prisma generate --schema apps/api/prisma/schema.prisma`, `npm test` against a disposable DB, then `npm run build`). Store the SHA, runtime/package versions and audit results. Put only `apps/web/dist` in the static root. Do not run Vite or test services on the release host.
2. Configure least-privilege runtime DB credentials, separate migrator, persistent Redis, private storage, API/worker service accounts, and restricted working directories with umask 077. Apply [environment settings](02-environment-and-secrets.md). Keep reminder delivery off. Confirm the endpoint resolves to the intended DB/storage before any operation.
3. Pause writes and workers for the coordinated backup; restore and verify it in isolation. Run `npm run db:migrate` only from the reviewed release with the migrator connection after approval. For a genuinely empty pilot DB, use the controlled first-admin provisioning command below (never seed a clinic DB).
4. Serve the release through [Caddyfile](../../deploy/Caddyfile) on the canonical HTTPS origin. Set `DIGNITY_SITE` and `DIGNITY_WEB_ROOT`. Verify public DNS/TLS renewal and redirect at the target. Preserve proxy TLS headers and never expose the loopback API, PostgreSQL or Redis.
5. Start the API (`npm run start -w apps/api`) and worker (`npm run start:worker -w apps/api`) under separate supervised services. Use a stable private working directory for the API with `STORAGE_DRIVER=local`; when launching the compiled entry using an absolute path, the working directory controls `storage/`. Confirm liveness, readiness, TLS session flags, authenticated Socket.IO update, file release and a no-message worker outcome before enabling traffic.

### First administrator on a new database

From the compiled release, provide `INITIAL_CLINIC_NAME`, `INITIAL_ADMIN_NAME` and `INITIAL_ADMIN_EMAIL` in the operator environment. Pass the unique initial password on stdin from the secret manager or protected prompt to `npm run provision -w apps/api`. Avoid shell history, command arguments and exported password variables. The [provisioner](../../apps/api/src/ops/provision.ts) creates one clinic and audited administrator in one transaction, refuses an existing clinic, and never prints supplied values. An isolated migrated database verified one clinic, one administrator, one audit row and zero patients; a repeated call was refused. Complete clinic configuration and staff onboarding through the Admin UI.

### Vercel staging test accounts

Keep `VITE_STAGING_DEMO_ACCOUNTS=true` and `VITE_STAGING_DEMO_PASSWORD` on the dedicated staging project's frontend build, including when building a prebuilt release locally. The password is intentionally visible and must be used only for the three shared staging fixtures (Reception, Doctor and Lab). Their emails fill both sign-in fields. The staging API (`DIGNITY_VERCEL_STAGING=true`) prevents those users from changing the shared password themselves. Keep the administrator password private and leave the demo build variables unset for clinic deployments.

### Rollback

Keep the previous immutable API/web/worker artifacts and their checksums. Pause traffic/writes and stop the worker, verify DB compatibility, atomically switch the static release, start the previous compiled API and worker against the same persistent storage, and verify `/api/ready`, a staff session, a chart and worker readiness. Keep messaging disabled if a restored dispatch outcome is uncertain. If a newer migration is incompatible, do not run the old API against it; restore DB and files together into an isolated target and reconcile post-cutoff changes before cutover.

**Verified locally:** Caddy HTTPS served the built UI, login and worklists; the previous API/web/worker were restarted and checked against the same migrated database, then the Phase 6 release was restarted and checked again. The same staff session and chart worked across both switches. The previous source was built with the current verified dependency installation in this rehearsal. Production cutover, target rollback time and legacy dependency artifacts remain unverified.
