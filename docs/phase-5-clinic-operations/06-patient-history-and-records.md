# 06 — Patient history

The [patient chart](../../apps/web/src/features/patients/PatientPage.tsx) keeps reverse-chronological visits separate from lab requests, reports and follow-up history. A clinical user now sees the latest dated reading for each visit beside the complaint, diagnosis and approved prescription versions. Older readings remain available on the visit. Clinic and patient scope and role-based filtering remain in force.

The web chart and consultation history now use `view=visits` on older pages. The [patient API](../../apps/api/src/modules/patients/routes.ts) skips related documents, reports, follow-ups and alerts in this view. Existing callers that omit the view get the full chart. The consultation dialog keeps the first page's lab and follow-up panels when browsing older visits. Lab report rows are ordered newest first and stable on equal timestamps.

Integration tests verified the cursor boundary, role scope and new projection. The paired benchmark measured **54,717 → 13,734 bytes** for an older page. The initial chart still loads its patient-wide document/lab summaries; adding separate archives or changing default payload contracts needs additional evidence.
