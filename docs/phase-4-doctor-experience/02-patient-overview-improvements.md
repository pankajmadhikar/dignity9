# 02 — Patient overview

The [consultation header](../../apps/web/src/features/consultations/ConsultPage.tsx) keeps identity, age/sex, recorded DOB, mobile, allergies and medical history together. The latest measurement for this visit is displayed first; earlier readings for the same visit are expandable. A scheduled follow-up, when present, is shown near the visit summary. History and the full patient profile are explicit actions.

The [patient chart](../../apps/web/src/features/patients/PatientPage.tsx) adds DOB and the latest dated recorded vitals across that patient's visits. The latter is an additive, clinical-only `latestVital` field from the [patient API](../../apps/api/src/modules/patients/routes.ts) on the initial chart page. It selects one reading by timestamp and ID, using both clinic and patient scope. It is distinct from current-visit vitals.

Patient and visit routes key their content by record ID; in-flight reads can be cancelled on a route change. The browser workflow checks that a second chart has its own identity and does not display the first chart's diagnosis or issued prescription. Existing chart editing, documents and sharing entry points remain available.
