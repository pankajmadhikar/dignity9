# 04 — Symptom and diagnosis search

The [catalogue picker](../../apps/web/src/features/consultations/CatalogueInput.tsx) searches one clinic-managed category at a time using case-insensitive partial matches. Searches begin at two characters, wait 200 ms after typing and return at most 12 labels. Results are cached briefly for the active staff session. Arrow Down/Up changes the active result, Enter selects, and Escape closes suggestions. Free text remains usable if suggestions are unavailable.

The doctor can select or type a chief complaint, add multiple symptoms with individual optional durations, and edit/remove them in the Symptoms field. Existing visit-wide duration is retained. Diagnosis search appends explicitly selected or custom entries; the editable diagnosis field continues to use the existing single text column, with new entries formatted on separate lines. Existing records need no conversion.

The [catalogue API](../../apps/api/src/modules/clinics/catalogue.ts) keeps the no-filter catalogue response for management screens. Search requires a category, applies clinic scope and escapes literal wildcard characters. The [API suite](../../apps/api/test/access.test.ts) tests case-insensitive matching, category limits, reception denial, other-clinic isolation and literal wildcards. No diagnoses are inferred from symptoms.
