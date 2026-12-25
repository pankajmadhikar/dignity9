# 08 — Security findings

| Check | Result |
|---|---|
| TLS, sessions and Origin | Hosted HTTPS, four Secure/HttpOnly/SameSite=Lax browser sessions, anonymous session denial, foreign-origin write rejection and no reflection of the foreign origin in CORS verified. |
| Role boundaries | Admin staff listing allowed; Reception, Doctor and Lab denied. PostgreSQL runtime role has no schema creation, migration-history read or audit deletion privileges. |
| Socket.IO | The edge is unavailable. Origin and session enforcement cannot be evaluated on an unmounted hosted socket endpoint. |
| Storage | No public Supabase bucket observed; hosted multipart is blocked. This is not evidence about a future hosted bucket policy. |
| Logging | Application timing sample contained only allowed fields. Provider logs, retention and access policy remain part of onboarding for the full stack. |
| Data handling | The existing staging patient row was left unchanged and excluded from backup testing. Only new clearly labeled synthetic fixtures were used for test writes. No clinic or production data was accessed for the test. |

Shared staging shortcuts are intentionally visible and do not include the administrator. Do not attach real records or messaging to this staging project. The prior dependency advisory review remains open; Phase 7.1 installs no application dependencies.
