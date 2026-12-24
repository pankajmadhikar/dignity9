# 01 — Reception improvements

The Desk already combined new-patient registration, patient lookup, optional intake readings and check-in. It now gives separate feedback for a successful registration and a successful check-in; the latter includes the token and date. Check-in retains the selected queue day after success. If a request fails, the patient selection and entered values remain available to correct or retry.

[QueuePage.tsx](../../apps/web/src/features/queue/QueuePage.tsx) keeps the existing keyboard-search flow, adds a distinct search-in-progress state, uses a submit form for intake, and opens queue changes in a dialog identifying the patient, token and current status. New registration makes the patient ready for check-in without another lookup. Mobile layouts keep the queue and form in one column.

Chrome exercised registration, check-in, repeat vitals and a second receptionist changing the queue while the first was offline. Registration remains online-only; it does not retain patient details in browser storage.
