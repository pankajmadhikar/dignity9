# 03 — API improvements

| Contract | Problem, change and validation |
|---|---|
| `GET /api/patients?q=…` | Complete numeric phone input (including standard formatting) now does exact normalized mobile lookup. Partial phone, patient code and name searches retain the text path; literal wildcard characters are escaped. `q` must be one string, at most 120 characters. Existing response shape remains. A formatted number regression and before/after comparison passed. |
| `GET /api/patients/:id[?visitAfter=…]` | Previously inaccessible older records can be retrieved using `nextVisitAfter`. First page still shows 50 visits, newest first; ID breaks date ties. A foreign-patient cursor returns 400; default chart fields remain. [Handler](../../apps/api/src/modules/patients/routes.ts), [chart](../../apps/web/src/features/patients/PatientPage.tsx). |
| `GET /api/tasks`, `/api/dashboard`, `/api/lab-reports/:id/file` | Lab has its own worklist and cannot read generic dashboard/tasks. Reception can see pending lab metadata but files are only downloadable after review. Unreviewed reception download returns 404. Doctor/Lab/Admin same-clinic file access and reception reviewed-file access were tested. |
| `GET /api/labs`, `GET /api/visits/:id` | Worklist drops storage internals and reception clinical report notes. Historical Rx summaries no longer serialize `printSnapshot`; the PDF route and current-visit editor keep their data. Existing response containers remain; no catalogue API redesign. |
| `POST /api/visits/:id/lab-orders` | Previously inserted multiple rows one by one without one transaction; now one batched insert plus audit in a serializable transaction. Existing duplicate-name handling and assignment guard retained. |
| Common errors | Foreign browser mutation origin: 403. Malformed JSON: 400. Oversized JSON: 413. FK conflict: 409 with generic detail. Existing clinical validation and authenticated JSON contracts retained. |

See [access integration tests](../../apps/api/test/access.test.ts) and the [performance comparison](06-performance-results.md).
