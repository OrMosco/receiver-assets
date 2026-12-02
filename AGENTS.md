# Agent personas

Reusable Cursor subagents live in `.cursor/agents/`. Each file is markdown with YAML frontmatter (`name`, `description`, `model`). Cursor reads `description` when deciding whether to delegate. Invoke one with `/name`, or ask for it by name.

| Persona | Use when |
| --- | --- |
| `pipeline-builder` | Adding or changing a data pipeline, especially Bronze, Silver, or Gold stages, lineage, or data-quality checks. |
| `product-manager` | Turning an idea into user stories, a specification, a user flow, task-tracker items, a changelog, or release notes. |
| `senior-data-analyst` | Defining metrics, writing analytical SQL, checking numbers, or specifying a dashboard. |
| `senior-data-engineer` | Designing ingestion, transforms, schemas, data contracts, backfills, or pipeline reliability. |
| `senior-devops-engineer` | Changing CI/CD, infrastructure, rollouts, observability, or operational access. |
| `senior-qa-engineer` | Planning test coverage, regression risk, or release criteria for a change. |
| `senior-security-specialist` | Reviewing authentication, secrets, sensitive data, input validation, or trust boundaries. |
| `senior-software-architect` | Making cross-cutting design choices, service boundaries, or a migration plan. |
| `senior-software-engineer` | Implementing a feature, refactor, or bug fix with tests. |

Delegate when the work needs that specialist's checklist and output format. For a small, local edit, the parent agent can do the work directly.

# UI and design system

Every agent (Cursor, Codex, Claude Code) reads this section before touching UI in `web/` or `admin/`. Claude Code reaches it through `CLAUDE.md`, which imports this file.

## Source of truth

- `web/DESIGN.md` and the `@theme` block in `web/src/app/globals.css` are the design system for `web/`. Read both before any UI change.
- `docs/design-system.md` is historical (a Notion export from 26/10/2026). Its type scale and "Heebo only" rule no longer match the code. Do not build from it.
- `admin/` has its own, older token copy in `admin/src/app/globals.css` (teal primary `#0d7377`; web uses violet `#3530d2`). Whether admin moves to the web palette is an open decision. Until then, do not copy tokens or components between the two apps.

## Rules

- Tokens only. Use the color, type-role, spacing, and radius utilities listed in `web/DESIGN.md`. No hex colors and no arbitrary bracket values (`bg-[#...]`, `p-[13px]`, `text-[...]`, `h-[420px]`). ESLint rule `design-system/no-arbitrary-values` blocks bracket values only; the other rules here are not linted, so check them yourself.
- Two radii: `rounded-2xl` for cards, panels, and hero media; `rounded-lg` for chips, buttons, inputs, and menus. `rounded-full` and `rounded-md` only where `web/DESIGN.md` allows them.
- RTL. `<html lang="he" dir="rtl">` is set in the root layout (server-rendered) in both apps. Use logical utilities: `ms-*`, `me-*`, `ps-*`, `pe-*`, `border-s`, `text-start`, and for positioning `inset-s-*` / `inset-e-*` (the code still uses `start-*` / `end-*`, which work but are deprecated since Tailwind 4.2; the repo is on 4.3). Do not write an `ltr:left-* rtl:right-*` pair where a logical utility does the same thing.
- Reuse components before adding one: `Button` / `buttonClass` in `web/src/components/button.tsx` for every button and button-styled link (admin uses `buttonClass` in `admin/src/components/ui.ts`), plus the components listed in `web/DESIGN.md` (property card, filter chips, view toggle, feed search, days badge, `PropertyMedia`, sidebar).
- Dialogs and sheets: `web/src/components/` already has six separate implementations (`mobile-filters.tsx`, `feed-action-pill.tsx`, `mobile-menu.tsx`, `desktop-filters.tsx` popover, `map/property-sheet.tsx`, `property-lightbox.tsx`). Do not add a seventh. Extend the closest existing one until a shared Dialog/Sheet exists.
- Missing data shows nothing. No placeholder pills, no "לא צוין", no empty labels.
- User-facing copy is Hebrew.
- Accessibility: AA contrast, `focus-visible:ring-2 focus-visible:ring-ring` on every control, `alt` on every image (`aria-hidden` for decoration), respect `prefers-reduced-motion`.
- Layout: mobile first. Desktop navigation is the sidebar (`web/src/components/desktop-sidebar.tsx`, `md` and up). Phones use the header menu. Do not add another nav location.

## Anti-patterns

- A hex color or a bracket value in a class name.
- A third radius (for example `rounded-3xl`) or a font size outside the type roles.
- A native `<button>` or a button-styled link that skips `Button` / `buttonClass`.
- A new dialog, sheet, or drawer component.
- `ltr:` / `rtl:` pairs where a logical property works, or a left-to-right page.
- Placeholder text or pills for missing data.
- Copying web tokens into admin, or admin tokens into web.
- A second sidebar, an overlay sidebar, or a new nav location.

If the screen needs something the docs do not cover, use existing tokens, build it, and list it in the PR description under "Open design decisions".

## Design skill

The `design-system` skill holds the pre-PR checklist and a new-screen template. It exists as identical copies:

- `.agents/skills/design-system/SKILL.md` (canonical; read by Codex and Cursor)
- `.claude/skills/design-system/SKILL.md` (read by Claude Code)

Edit the canonical copy and copy it over the other in the same commit. The two files must stay byte-identical.
