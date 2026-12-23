# 05 — Prescription builder

Medicine autocomplete uses the same bounded partial-match picker. It searches the names and labels already in the clinic catalogue, including brand or generic text when the label contains it. The catalogue has no separate verified ingredient, brand, strength or form metadata. Matching a label only changes the name field; it does not populate dose, strength or instructions.

The [prescription editor](../../apps/web/src/features/consultations/ConsultPage.tsx) retains formulation, strength, dose, frequency, meal timing, duration, route, quantity and instructions. Medicine rows can be moved up/down or removed, including the last occupied row. A named final row can be followed by a new row with Enter in its instructions field. A partly filled unnamed row is flagged rather than discarded. Generic frequency and treatment-duration suggestions were removed; the doctor controls these fields.

Rows retain their order through the existing save, review and print pathways. Existing approval freezes the issued version and its print snapshot; a correction issues a separate audited version. Browser checks cover keyboard selection, meal timing, append, reorder, removal, approval and PDF retrieval.
