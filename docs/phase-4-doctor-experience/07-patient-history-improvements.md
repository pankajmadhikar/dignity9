# 07 — Patient history from consultation

The [history dialog](../../apps/web/src/features/consultations/ConsultationHistory.tsx) keeps the current editor mounted. It fetches the selected patient's chart on first open and uses the existing 50-visit cursor for older/newer pages. It shows previous visits in date order with complaint, diagnoses and approved prescription versions. Lab requests, reviewed report links and follow-ups are available in their own sections. Earlier visits, PDFs and reviewed files open separately so the current edit remains available.

The editor requests `GET /api/visits/:id?history=0`, so the separately loaded historical records are not fetched on every consultation open. The default server response still includes history for callers that request the original URL. The existing role and patient-scoped cursor checks remain in effect. The integration suite rejects a cursor from another patient; the browser verifies closing history returns focus with pending edits intact.

Older pages still reuse the chart API and repeat its non-visit data. The underlying chart continues to cap its follow-up summary. Full archives, printed output on physical stock, and target storage recovery need separate validation.
