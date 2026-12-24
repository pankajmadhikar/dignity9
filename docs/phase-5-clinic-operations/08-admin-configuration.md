# 08 — Admin configuration

Administrators can create and activate staff as before, and now edit names, roles, specialty and registration number or reset a password from the Staff section. The form reports confirmed writes and errors. The [staff API](../../apps/api/src/modules/users/routes.ts) commits changes, applicable session invalidation and audit records together. It prevents self-deactivation/self-demotion and blocks removing a doctor's access while they have a called or active consultation. Bcrypt-compatible password length validation matches the staff password-change path.

[Clinic configuration](../../apps/web/src/features/analytics/AdminPage.tsx) retains the four existing catalogue lists: medicine, symptoms, diagnoses and lab tests. Saving a category refreshes the matching in-app autocomplete cache. Administrators can inspect and remove clinic prescription templates; doctors still author and apply their clinical contents. An administrator cannot approve a prescription from configuration.

No arbitrary configurable patient fields existed in the reviewed schema. The interface now explains the existing registration fields, and Phase 5 does not introduce a dynamic clinical schema. Browser coverage included staff creation, role editing and catalogue save. API coverage verified session revocation, unauthorized access and template permissions.
