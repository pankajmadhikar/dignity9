# 08 — Keyboard and responsive behavior

- Catalogue inputs use combobox/listbox roles, an active option and a status announcement. Arrow keys move through results, Enter selects, and Escape dismisses the popup without changing text. Custom text remains editable, and no global shortcuts were added.
- Starting a visit focuses the chief complaint; adding a medicine focuses the new name field. The history dialog restores focus to its trigger; review and leave dialogs preserve the existing focus/escape behavior.
- The consultation uses a single column on small screens and an identity sidebar on wide screens. Prescription rows, lab controls and action buttons wrap within the page. The editor uses existing buttons, fields and focus styles.

[Playwright](../../e2e/clinic.spec.ts) checks keyboard selection, history dismissal/focus return, leave-dialog focus restoration and consultation width at 1440, 1024, 768 and 320 CSS pixels in Chrome. These are browser viewport checks; no physical handset, tablet or screen reader was used.
