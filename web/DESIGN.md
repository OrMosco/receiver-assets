# Design system (interim)

This is the interim source of truth for `/web`. A full design system will replace **this file** and the token block in `src/app/globals.css`. Until then, components read these tokens and no others.

Do not add colors, type sizes, spacing, or radii that are not listed here.

## Color

All colors are CSS variables on `@theme` in `src/app/globals.css`. Use the utility, not the hex.

| Token | Utility | Hex | Use | Contrast on white |
| --- | --- | --- | --- | --- |
| primary | `bg-primary` `text-primary` `border-primary` | `#0d7377` | Filled actions, active nav, active chip | 5.62:1 with white text (AA at 14px) |
| primary-hover | `hover:bg-primary-hover` | `#0a5c63` | Hover for primary fills | 7.71:1 with white text |
| primary-foreground | `text-primary-foreground` | `#ffffff` | Label on a primary fill | — |
| title | `text-title` `bg-title` | `#084c52` | Page titles, wordmark, empty-state headings | 9.70:1 |
| tint | `bg-tint` | `#e7f5f6` | Hover wash, image placeholder, text selection | Background only |
| border | `border-border` | `#e5e5e5` | Cards, chips, header, dividers | Decorative |
| muted | `text-muted` | `#6c6c6c` | Secondary text | 5.22:1 (AA) |
| surface | `bg-surface` | `#ffffff` | Page background | — |

Supporting tokens, same file, do not recolor ad hoc:

| Token | Utility | Hex | Use |
| --- | --- | --- | --- |
| foreground | `text-foreground` | `#020817` | Body text |
| card | `bg-card` | `#ffffff` | Cards and panels |
| secondary | `bg-secondary` | `#f5f5f5` | Quiet fills (chips, skeletons, page-header wash) |
| accent | `hover:bg-accent` | `#f5f5f5` | Hover on secondary controls |
| destructive | `text-destructive` `bg-destructive` | `#e7000b` | Errors, auction within 7 days |
| warning | `bg-warning` | `#f59e0b` | Auction within 14 days |
| success | `bg-success` | `#00852c` | Auction further out |
| input | `border-input` `bg-input` | `#8e929a` | Field borders, passed or unset auction dot |
| ring | `ring-ring` | `#81868f` | Focus ring |

White text on `title` (the illustrative-photo label) is the same 9.70:1 pair as titles on white.

## Typography

Font is Heebo (`font-sans`), with Arial Hebrew and Noto Sans Hebrew as fallbacks. Weights in use: 400 regular, 500 medium, 600 semibold, 700 bold.

| Role | Utility | Size | Weight |
| --- | --- | --- | --- |
| small | `text-small` | 12px / 0.75rem | 400 or 500 |
| body | `text-body` | 14px / 0.875rem | 400 or 500 |
| heading | `text-heading` | 24px / 1.5rem | 700 |
| display | `text-display` | 30px / 1.875rem | 700 |

`text-xs`, `text-sm`, `text-base`, `text-lg`, and `text-2xl` are the same Tailwind scale and may stay where they already match a role. Line height uses `leading-tight`, `leading-snug`, `leading-5`, or `leading-6`.

Display is reserved. Nothing uses it yet.

## Spacing and radius

Spacing is Tailwind's scale only: `n × 0.25rem`. Prefer the named steps (`1`–`16`, plus `0.5` increments already in the scale). A measurement such as `h-105` is still that scale (105 × 0.25rem) and is how the fixed card height stays put without a bracket value.

Two radii:

| Use | Utility | Value |
| --- | --- | --- |
| Cards, panels, hero media | `rounded-2xl` | 1rem |
| Chips, buttons, inputs, menus, segmented controls | `rounded-lg` | 0.5rem |

`rounded-full` is only for circular dots, avatars, and the countdown pill. `rounded-md` (0.375rem) is only for menu rows and checkboxes.

## Layout

- Hebrew, `dir="rtl"` on `html`. Keep physical `ltr:` / `rtl:` offsets only where a control must sit on a specific screen edge.
- Mobile first. Base classes are the phone; `sm`, `md`, `lg`, and `xl` add width.
- No sidebar. Primary navigation (נכסים / התראות) and the cards/list switch are a segmented control in the header.
- Page content sits in `max-w-350` (87.5rem). The property article sits in `max-w-300` (75rem).
- The column under the header uses `min-h-page` so the footer can rest at the bottom of the viewport.

## Components

| Component | Where | Use it for |
| --- | --- | --- |
| Property card | `src/components/property-card.tsx` | One active listing in the feed, grid or list. Do not rebuild the card inline. |
| Filter chip | `FilterChip` in `src/app/page.tsx` | A city or property-type filter with a count. Hidden as a group when fewer than two values exist. |
| View toggle | `SiteNav` in `src/components/site-nav.tsx` | Cards vs list. Header only, and only on the feed. |
| Days badge | `AuctionCountdownBadge` | Whole days until `auction_at`. Not record expiry. |
| Image | `PropertyMedia` | Card, list, and hero. Real `image_url`, or the per-type illustration on `bg-tint`. Illustrative photos get the label תמונה להמחשה של האזור. |
| Button | `Button` and `buttonClass` | Primary actions and quiet secondary actions. Links that look like buttons use `buttonClass`. |

## Anti-patterns

- Hardcoded colors (`#0d7377`, `rgb(...)`, or a new hex in CSS).
- Arbitrary utilities: a hex color, a pixel padding, a pixel font size, a pixel height, or a custom z-index written in brackets.
- A native `<button>` or a link styled as a button without `Button` / `buttonClass`.
- AI-generated property images, stock photos, or a second illustration style. Missing photos use `PropertyMedia`'s type placeholder.
- A sidebar, a new nav location, or a left-to-right page.
- A third radius, a new font, or a type size outside the scale and the interim sizes below.

## Accessibility

- Text that must be read meets WCAG AA against its background. Primary on white is the tightest pair we ship (5.62:1). Do not put `text-muted` on `bg-tint` or any fill lighter than white.
- Every interactive control has a visible `focus-visible:ring-2 focus-visible:ring-ring`.
- Every `<img>` has an `alt`. Decorative illustrations are `aria-hidden`.
- Respect `prefers-reduced-motion`. Transitions and pulses collapse in `globals.css`.

## Interim sizes

These named sizes match the UI that shipped before this file existed. They are not a license to add more. Prefer `text-small` and `text-body` for new text.

| Utility | Size | Where it still appears |
| --- | --- | --- |
| `text-micro` | 10px | Illustrative label on the list thumbnail |
| `text-caption` | 11.5px | "סוג" label on the card |
| `text-meta` | 13px | Address, fact labels |
| `text-compact` | 13.5px | Card type and price line |
| `text-lead` | 15px | City name, section headings inside a card |

Named layout utilities that are not spacing steps: `flex-lead` (list identity column, `flex: 1.4`), `min-h-page`, and the placeholder drawing `h-art` (68%) / `max-w-art` (78%).
