# 01 — Doctor dashboard

The existing dashboard already had a clinic-wide count, a live queue, a call-next endpoint, and clinical worklists. The [doctor dashboard](../../apps/web/src/features/consultations/DoctorPage.tsx) now leads with the current patient, next eligible patient, and queue. Rows show token, name, basic demographics, patient code, status, complaint, vitals summary and wait time. A short count line replaces the separate count cards. Reports to review, due follow-ups and measurement alerts remain available.

“Call next” uses the existing server transaction and opens the called chart; the explicit start action remains. It is unavailable while a patient is assigned, while a call is in progress, and when the last queue refresh failed. The dashboard distinguishes loading, retryable error, stale data and empty queue. The existing live queue subscription refreshes the board after staff actions.

The [dashboard API](../../apps/api/src/modules/consultations/routes.ts) adds up to 20 recent completions by the signed-in doctor for the clinic day. An active consultation spanning midnight remains resumable without counting it twice in the day's figures. Counts describe the clinic; waiting and completed rows are scoped to the doctor’s work. See [verification and measurements](09-performance-and-testing.md).
