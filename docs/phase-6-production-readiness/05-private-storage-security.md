# 05 — Private storage

Files are written to a private directory or [S3 adapter](../../apps/api/src/integrations/storage.ts). For local deployments put the runtime directory on a restricted encrypted volume (0700 directory; service umask 077), outside Caddy's static root. For S3 disable public ACLs/policies, require TLS, encryption, bucket/version retention and least-privilege access to the application prefix. Do not grant public ListBucket/GetObject.

| Check | Status |
|---|---|
| Media validation | Existing Multer + signature tests passed for valid PDF/image, invalid content or over-limit uploads. API limit 10 MiB; Caddy caps aggregate request bodies at 12 MB to allow multipart overhead. Signature checking does not scan for malware. |
| Authorization | Local HTTPS test denied anonymous report/PDF reads and Lab PDF access; authenticated restored report matched original bytes. Existing tests enforce clinic scope and reception review rules. |
| Signed URLs | The S3 helper sets a 300-second expiry but is not used by report, document or PDF routes. They stream via authenticated API or validated portal token. Provider expiry/IAM still needs target verification if signed URLs are enabled later. |
| Patient links | HTTPS issuance and revoke retested; link snapshot/review scope and expiry are covered by earlier isolated tests. Do not log or cache any `/portal/<token>` URLs, including at a CDN or proxy. |
| PWA | Service worker separates static app shell from `/api` and Socket.IO; Phase 6 adds navigation-fallback exclusions. No clinical content should enter Cache Storage. |
| S3 recovery | Production-like HTTPS configuration is validated at startup, but no designated bucket/access was supplied. No claim of target IAM, scanning, object restore or version-policy verification. |

An authorized storage operator must demonstrate anonymous access is denied, least-privilege writes and reads work, and a restored object matches the source before enabling real uploads.
