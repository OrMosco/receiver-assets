---
name: design-system
description: Design-system checklist for UI work in receiver-assets (web/ and admin/). Use before building or changing a screen, component, or style, and before opening a PR that touches UI.
---

# Design system

Canonical copy: `.agents/skills/design-system/SKILL.md`. An identical copy lives at `.claude/skills/design-system/SKILL.md`. Change both in the same commit.

## Read first

1. `web/DESIGN.md`: tokens, type roles, radii, layout, components, anti-patterns.
2. `web/src/app/globals.css`: the `@theme` token block and the reduced-motion rules.
3. `AGENTS.md`, section "UI and design system".

Do not use `docs/design-system.md`. It is a historical Notion export (26/10/2026) and contradicts the code.

## Where things live

| What | Where |
| --- | --- |
| Web tokens | `web/src/app/globals.css` (`@theme inline`) |
| Web design doc | `web/DESIGN.md` |
| Admin tokens (older teal palette, separate) | `admin/src/app/globals.css` |
| Root layout, `lang="he" dir="rtl"`, fonts | `web/src/app/layout.tsx`, `admin/src/app/layout.tsx` |
| Button | `web/src/components/button.tsx` (`Button`, `buttonClass`); admin: `admin/src/components/ui.ts` |
| Dialogs / sheets (six, no shared one yet) | `web/src/components/mobile-filters.tsx`, `feed-action-pill.tsx`, `mobile-menu.tsx`, `desktop-filters.tsx` (popover), `map/property-sheet.tsx`, `property-lightbox.tsx` (native `<dialog>`) |
| Desktop sidebar | `web/src/components/desktop-sidebar.tsx`, `web/src/lib/sidebar.ts` |
| Property card | `web/src/components/property-card.tsx` |
| Lint rule (bracket values only) | `design-system/no-arbitrary-values` in `web/eslint.config.mjs` and a copy in `admin/eslint.config.mjs` |

## New-screen template

1. Name the screen's job in one line and list the data it shows. Data that can be missing renders nothing when missing.
2. Find the nearest existing screen and components in `web/DESIGN.md` → "Components". Reuse them; extend an existing dialog/sheet rather than adding one.
3. Build mobile first (base classes = phone), then add `sm` / `md` / `lg`.
4. Map every color, size, spacing, and radius to an existing token. If one is truly missing, use the closest token and list it under "Open design decisions" in the PR.
5. Hebrew copy. Logical utilities for direction.
6. Run `npm run lint` and `npm run typecheck` in the app you changed.

## Pre-PR checklist

- [ ] Tokens only: no hex, no `rgb(...)`, no bracket values in class names.
- [ ] Type uses the roles in `web/DESIGN.md` (`text-h1`, `text-body`, `text-button`, `text-meta`, …).
- [ ] Radii: `rounded-2xl` (cards, panels, hero media) or `rounded-lg` (chips, buttons, inputs, menus). `rounded-full` / `rounded-md` only where `web/DESIGN.md` allows. No `rounded-3xl` or other radius.
- [ ] Direction: logical utilities (`ms-*`, `me-*`, `ps-*`, `pe-*`, `border-s`, `text-start`, `inset-s-*` / `inset-e-*`). No `ltr:left-* rtl:right-*` pair where a logical utility works.
- [ ] Checked in RTL at phone width and at `md`+ (sidebar present).
- [ ] Every button and button-styled link uses `Button` / `buttonClass`.
- [ ] Every interactive control has `focus-visible:ring-2 focus-visible:ring-ring`.
- [ ] Every `<img>` / `next/image` has `alt`; decorative art is `aria-hidden`.
- [ ] Motion collapses under `prefers-reduced-motion` (`motion-reduce:` or the rules in `globals.css`).
- [ ] Text meets WCAG AA (never `text-muted` on `bg-tint`).
- [ ] No placeholder pills, no "לא צוין", no empty labels for missing data.
- [ ] No new dialog/sheet component, no new nav location, no second sidebar.
- [ ] Nothing copied between `web/` and `admin/` tokens.
- [ ] Any value not covered by the docs is listed in the PR under "Open design decisions".
