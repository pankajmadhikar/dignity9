# 01 — Production architecture

**Inventory:** This repository contains a React/Vite PWA, Express API, PostgreSQL/Prisma, Redis/BullMQ, Socket.IO, local/S3 storage and a CI workflow. The Compose file is for development and now exposes its database and Redis only on loopback. No Dignity 9 production host, domain, bucket, secret manager or alert destination was identified in the repository. No other application's infrastructure was treated as Dignity 9 infrastructure.

| Component and source | Pilot deployment | Verification and remaining risk |
|---|---|---|
| [Web build](../../apps/web/vite.config.ts), [Caddy](../../deploy/Caddyfile) | Caddy terminates HTTPS, serves the Vite release, routes `/api` and `/socket.io` to loopback Express, and supplies forwarded scheme/client address. | Local HTTPS target exercised. Public DNS, TLS renewal and firewall remain target checks. |
| [Express](../../apps/api/src/server.ts), [Prisma](../../apps/api/prisma/schema.prisma) | One API process; private PostgreSQL. `/api/health` is process liveness; `/api/ready` requires PostgreSQL. | Local staging and database restore passed. Actual host sizing and DB grants remain unverified. |
| [Socket.IO](../../apps/api/src/sockets/index.ts) | The single API process emits clinic-scoped invalidations; clients reload via HTTPS. Existing periodic polling covers lost sockets. | Local proxy WebSocket upgrade, foreign-Origin rejection and live event passed. Do not add replicas without a shared event design. |
| [Worker](../../apps/api/src/jobs/worker.ts) | Separate process with private Redis and PostgreSQL. Approval commits to PostgreSQL even if Redis is absent. | Real Redis rehearsed locally. Target persistence, alerting and scheduling remain deployment checks. |
| [Storage](../../apps/api/src/integrations/storage.ts), [portal](../../apps/api/src/modules/documents/portal.ts) | Local private persistent directory or private S3 bucket. API authorizes each medical file/PDF request. Public links are time-limited bearer credentials with revocation. | Local files restored and compared; target bucket and policy unverified. |

Keep one release profile for the single-clinic web pilot: English and Asia/Kolkata. API and worker can restart independently. Database unavailability blocks clinical writes; Redis unavailability delays reminders. A storage failure can block uploads/downloads without making ordinary patient lookup unavailable.
