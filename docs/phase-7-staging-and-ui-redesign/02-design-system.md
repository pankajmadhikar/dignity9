# 02 — Design system

| Token | Use |
|---|---|
| `ink` `#172833` | Patient identity, headings, primary text |
| `paper` `#f5f7f8` / `card` `#ffffff` | Workspace and content surface |
| `line` `#d7e1e5` | Dividers, input borders, worklist boundaries |
| `teal` `#116458`, `teal-dark` `#09473e`, `teal-soft` `#e6f4ef` | Primary action, active navigation, next patient |
| Muted slate; rose and amber | Secondary information; errors, emergency, stale or offline states |

Use system sans-serif, body/control text at 14–16 px, metadata at 12–14 px, page and section headings at 18–24 px. Use the existing 4 px spacing scale: 8–12 px within an entry, 16–24 px between sections. Prefer dividers within one worklist over separately bordered rows. Keep the surface flat; reserve elevation for dialogs and popovers.

The shared [controls](../../apps/web/src/components/ui/) use labeled fields, 40 px default button/input height, compact text-led status badges, visible keyboard focus and neutral surfaces. Mobile inputs use 16 px text. Primary buttons indicate the next action; secondary buttons handle reversible operations. Errors use alert semantics; transient loading and status messages use status semantics where implemented. Dialogs use Radix focus management and fit a short viewport with internal scrolling. Use contained tables and prioritize essential columns on narrow displays. Preserve written labels with colored statuses.

The [shell](../../apps/web/src/components/layouts/Shell.tsx) provides a sidebar from 768 px and a wrapping navigation grid below it, one visible account menu, a skip link and a consistent content rail. Route labels remain role-scoped.
