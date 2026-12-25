# 09 — Remaining blockers

| Gate | Exact requirement |
|---|---|
| Hosted API and Socket.IO | Approved account/workspace and service plan for a long-running Node 22 API (such as a dedicated staging VM/container), and a designated HTTPS hostname or same-origin proxy cutover authorization. Runtime needs the restricted staging PostgreSQL connection and approved PostgreSQL CA. |
| Redis and BullMQ | Dedicated private authenticated Redis with persistence and worker-network access; `REDIS_URL` in the worker secret store; a separately supervised persistent worker. No public Redis endpoint. |
| Private files | Staging bucket name, region and endpoint if custom; scoped runtime and backup/restore access provided through the secret store. Private ACL, encryption and isolated recovery must be tested before enabling uploads. |
| Off-site backup | Separate approved private object destination, write/restore credentials, encryption public key and secure restore-key custody, approved retention and a scheduled runner. Confirm provenance of any pre-existing staging records before a whole-database export. |
| Monitoring | Approved incident recipient, access to the chosen monitoring project or webhook configured out of band, and an owner to acknowledge the test alert. |

The accessible service inventory did not identify these resources or credentials. No paid service was provisioned, and no unrelated or production service was reused. Keep the Vercel demo serving fictional data only while these are arranged. No Phase 8 work is authorized by this report.
