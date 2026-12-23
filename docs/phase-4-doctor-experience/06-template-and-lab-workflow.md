# 06 — Templates, laboratory tests and follow-up

The [template panel](../../apps/web/src/features/consultations/PrescriptionTemplates.tsx) loads when expanded. Doctors can search titles and preview the recorded medicine names, dose, timing, duration, instructions and advice. **Add template medicines** appends rows to the draft, preserves occupied rows and existing advice, and respects the 30-row limit. It does not save or approve the consultation. Doctors may still save the named medicine rows for clinic reuse, under the existing authorization.

The [consultation editor](../../apps/web/src/features/consultations/ConsultPage.tsx) adds searchable lab selection with keyboard and custom-text entry. Pending tests can be removed; already ordered tests are shown separately and duplicates are flagged. Advice and follow-up date/instructions are grouped after labs. Existing approval, ordering, follow-up scheduling and consent checks still apply.

The browser workflow selects and previews a template, appends it without replacing the manually entered medicine, reorders and removes a row, picks a lab test and confirms it in review. Integration tests also exercise reviewed-report and reminder lifecycle paths.
