# 07 — Responsive design

Chrome desktop engine at five viewport sizes, using signed-in doctor navigation through consultation, patient chart, queue, directory, administration, laboratory and Tasks. This is viewport testing rather than phone hardware, Safari/WebKit, touch, keyboard overlay or screen-reader verification. The audited mobile consultation was loaded with a finalized sample; a full fresh prescription was completed on desktop, not on a phone.

| Viewport | Observed result |
|---|---|
| 1440×900 desktop | No document overflow on sampled screens; sidebar visible. Clinical editor and history columns had independent space. |
| 1280×800 laptop | No document overflow on sampled screens. Long editor remained scrollable and the full browser prescription test passed at default desktop size. |
| 768×1024 tablet | No document overflow on sampled screens; desktop sidebar and the single-column consult footprint leave less visible edit space. |
| 390×844 mobile | No document overflow on sampled screens. Mobile bottom navigation and stacked form rendered; chart/history appear before the doctor editor, so the next action is farther down the page. |
| 320×700 narrow mobile | Patient chart originally reported `scrollWidth=371` with a 320 px viewport; the attachment row's intrinsic width expanded the grid. Fixed with shrinkable grid tracks/children and a bounded file input. Retest on the same record: `320/320`; targeted Chrome test passed. |

The same patient chart after the fix measured viewport/scroll width **1440/1440, 1280/1280, 768/768, 390/390 and 320/320**. [PatientPage change](../../apps/web/src/features/patients/PatientPage.tsx) is limited to layout; [browser regression](../../e2e/clinic.spec.ts) checks the 320 px case. [Issue UX-02](09-issues-and-priorities.md#ux-02--p2-narrow-patient-chart-overflow-fixed) records the proof and reproduction.

The patient directory uses an internally scrolling table ([table component](../../apps/web/src/components/ui/table.tsx)). Document overflow checks do not prove that every table interaction or touch target is accessible. Native `datalist` behavior, rotation/zoom, wide upload names beyond the sample, operation of the narrow review modal while editing, screen-reader order and actual mobile printing are not verified. Maintain desktop priority and improve small-screen route to the first clinical input before optimizing decorative layout.
