# 02 — Environment and secrets

Production runs compiled Node 22 with `NODE_ENV=production`. Development uses the [placeholder example](../../apps/api/.env.example); tests use disposable databases and test-only fixtures. Production runs from a protected environment file or secret manager, never an exported development `.env`. Use separate configuration for API and worker so provider credentials are available only to the worker.

| Keys | Production requirements |
|---|---|
| `DATABASE_URL` | PostgreSQL URL from secret manager; verify TLS when crossing a host boundary. Budget each process independently using Prisma `connection_limit`, `pool_timeout` and `connect_timeout`. Use separate migration credentials. |
| `API_HOST`, `PORT`, `TRUST_PROXY` | `127.0.0.1` (or `::1`), chosen port, `loopback`. Keep the API inaccessible off-host. The proxy replaces forwarded headers; do not use arbitrary hop-count trust. |
| `WEB_ORIGIN`, `PUBLIC_APP_URL` | Identical canonical HTTPS origin, no path or trailing slash. Used for CORS, mutation Origin, cookies via same origin, sockets and generated links. |
| `REDIS_URL` | Explicit private Redis URL, ACL/password and TLS if remote; no public port. Use persistence and a dedicated logical/physical instance for the pilot. |
| `STORAGE_DRIVER`, `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Explicitly choose `local` or `s3`. For S3, credentials and bucket are required, and any custom endpoint must be HTTPS. Local storage resolves relative to the working directory; set a persistent directory outside the release/static root. |
| `ENABLE_REMINDER_DELIVERY`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_TEMPLATE`, `SMS_API_URL`, `SMS_API_KEY` | Keep `false` for staging and until the clinic approves the provider. When enabled, a complete HTTPS SMS or WhatsApp template configuration is required. Consent still applies per patient. |
| `SENTRY_DSN`, `LOG_LEVEL` | Keep third-party telemetry off until approved. `info` enables the request timing stream. Do not log configuration, cookies, bearer URLs or uploaded filenames at the edge. |
| `DIGNITY_SITE`, `DIGNITY_WEB_ROOT`, `DIGNITY_API_UPSTREAM` | Caddy service environment. Set public hostname and immutable static root or atomic release symlink. Keep default loopback upstream unless testing a controlled boundary. |

[Startup validation](../../apps/api/src/config/env.ts) and local HTTPS staging exercised the production profile. A deliberately invalid variable returned its name without printing its value. Use the [controlled first-administrator provisioner](09-deployment-and-rollback.md#first-administrator-on-a-new-database), not the development seed. Operator access, secret rotation and delegated custody must be confirmed on the actual host.
