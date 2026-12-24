# 02 — Registration and search

The [patient form](../../apps/web/src/components/forms/PatientForm.tsx) focuses the name, marks name and mobile required, validates age or DOB, and keeps secondary contact fields collapsed. Normal and duplicate-confirmation saves share validation and an in-flight guard. Changing values clears the old duplicate warning. Navigation and refresh warn about unsaved changes; form cancellation requires an explicit discard when dirty.

The [patient API](../../apps/api/src/modules/patients/routes.ts) now locks the owning clinic row during duplicate checking and patient-code allocation. Two desks checking the same mobile cannot both pass the same pre-write lookup. A family sharing a phone can still create a separate record by explicit confirmation. The existing unique patient-code constraint stays in place. Registration concurrency is serialized within each clinic and was tested with both matching and distinct mobiles.

Complete mobile lookup uses the existing normalized indexed query. The [Patients directory](../../apps/web/src/features/patients/PatientsPage.tsx) cancels superseded loads and hides stale search results while the current term is loading. Partial name and patient-code search remains available. No patient merge or custom registration fields were introduced.
