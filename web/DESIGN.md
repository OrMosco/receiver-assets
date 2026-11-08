# Design system (interim)

This is the interim source of truth for `/web`. A full design system will replace **this file** and the token block in `src/app/globals.css`. Until then, components read these tokens and no others.

Do not add colors, type sizes, spacing, or radii that are not listed here.

## Color

All colors are CSS variables on `@theme` in `src/app/globals.css`. Use the utility, not the hex.

| Token | Utility | Hex | Use | Contrast on white |
| --- | --- | --- | --- | --- |
| primary | `bg-primary` `text-primary` `border-primary` | `#3530d2` | Filled actions, active nav, active chip, links, focus ring | 8.38:1 with white text (AA at 14px). Same pair as text on white |
| primary-hover | `hover:bg-primary-hover` | `#2824a5` | Hover for primary fills. Primary with 22% less HSL lightness | 11.14:1 with white text |
| primary-foreground | `text-primary-foreground` | `#ffffff` | Label on a primary fill | — |
| title | `text-title` `bg-title` | `#060c27` | Page titles, empty-state headings, wordmark. Sampled from the wordmark | 19.27:1 |
| tint | `bg-tint` | `#edecfb` | Hover wash, image placeholder, text selection. Pale violet of the same lightness as the previous wash | Background only |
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
| warning | `bg-warning` | `#f59e0b` | Auction within 14 days. Fill and dot only: 2.15:1 on white, so never text |
| warning-text | `text-warning-text` `border-warning-text` | `#9a3412` | Raised legal flag. Amber-red label and icon. 7.31:1 on white, 6.88:1 on warning-tint |
| warning-tint | `bg-warning-tint` | `#fff7ed` | Pale amber fill behind warning-text. Background only |
| success | `bg-success` | `#00852c` | Auction further out |
| input | `border-input` `bg-input` | `#8e929a` | Field borders, passed or unset auction dot |
| ring | `ring-ring` | `#3530d2` | Focus ring. Same violet as primary; the ring sits outside the control |

White text on `title` (the illustrative-photo label) is the same 19.27:1 pair as titles on white.

The brand colors are sampled from the כונס נדל״ן logo. Primary `#3530d2` is the solid house fill (low-variance interior pixels). Hover `#2824a5` is that violet with its HSL lightness reduced by 22%. Title `#060c27` is the most common solid pixel in the wordmark. `tint` is not a pixel in the logo: it is primary mixed toward white until it matches the lightness of the previous wash.

## Typography

Three Google Fonts, each under the SIL Open Font License 1.1, loaded with `next/font/google` (`display: "swap"`) and exposed as CSS variables on `<html>`. Heebo, Assistant, and Rubik are variable fonts, so the loader takes the whole weight axis and no static weight list.

| Family | CSS variable | Weight axis | Subsets |
| --- | --- | --- | --- |
| Heebo (primary) | `--font-heebo` | 100–900 | hebrew, latin, latin-ext |
| Assistant | `--font-assistant` | 200–800 | hebrew, latin |
| Rubik | `--font-rubik` | 300–900 | hebrew, latin |

`font-sans` is Heebo, Assistant, Rubik, system-ui, sans-serif. `next/font` also names a size-adjusted local fallback beside each family so glyphs do not jump while the file swaps in. The requested subsets are preloaded; other subsets stay in the font CSS and download only if the page uses those characters.

### Roles

The scale below is a proposal. Mobile and desktop start at the pixel size already on screen, so nothing shifts until those variables change. Mobile is the default. Desktop replaces the size at the `md` breakpoint (48rem).

`text-title` is the title **color**. The title type role is `text-type-title`.

| Role | Utility | Mobile variable | Desktop variable | Size now | Line height | Weight |
| --- | --- | --- | --- | --- | --- | --- |
| display | `text-display` | `--text-display-mobile` | `--text-display-desktop` | 30px / 1.875rem | `--leading-display` 1.2 | `--font-weight-display` 700 |
| h1 | `text-h1` | `--text-h1-mobile` | `--text-h1-desktop` | 24px / 1.5rem | `--leading-h1` 1.25 | `--font-weight-h1` 700 |
| h2 | `text-h2` | `--text-h2-mobile` | `--text-h2-desktop` | 18px / 1.125rem | `--leading-h2` calc(1.75 / 1.125) | `--font-weight-h2` 600 |
| h3 | `text-h3` | `--text-h3-mobile` | `--text-h3-desktop` | 15px / 0.9375rem | `--leading-h3` 1.375 | `--font-weight-h3` 600 |
| title | `text-type-title` | `--text-type-title-mobile` | `--text-type-title-desktop` | 16px / 1rem | `--leading-type-title` 1.25 | `--font-weight-type-title` 700 |
| body-lg | `text-body-lg` | `--text-body-lg-mobile` | `--text-body-lg-desktop` | 15px / 0.9375rem | `--leading-body-lg` 1.5 | `--font-weight-body-lg` 400 |
| body | `text-body` | `--text-body-mobile` | `--text-body-desktop` | 14px / 0.875rem | `--leading-body` calc(1.25 / 0.875) | `--font-weight-body` 400 |
| body-sm | `text-body-sm` | `--text-body-sm-mobile` | `--text-body-sm-desktop` | 13.5px / 0.84375rem | `--leading-body-sm` 1.5 | `--font-weight-body-sm` 500 |
| caption | `text-caption` | `--text-caption-mobile` | `--text-caption-desktop` | 11.5px / 0.71875rem | `--leading-caption` 1.4 | `--font-weight-caption` 400 |
| micro | `text-micro` | `--text-micro-mobile` | `--text-micro-desktop` | 10px / 0.625rem | `--leading-micro` 1.25 | `--font-weight-micro` 500 |
| credit | `text-credit` | `--text-credit` | `--text-credit` | 8px / 0.5rem | `--text-credit--line-height` 1.25 | 400 |
| label | `text-label` | `--text-label-mobile` | `--text-label-desktop` | 12px / 0.75rem | `--leading-label` calc(1 / 0.75) | `--font-weight-label` 500 |
| button | `text-button` | `--text-button-mobile` | `--text-button-desktop` | 14px / 0.875rem | `--leading-button` calc(1.25 / 0.875) | `--font-weight-button` 500 |
| badge | `text-badge` | `--text-badge-mobile` | `--text-badge-desktop` | 12px / 0.75rem | `--leading-badge` calc(1 / 0.75) | `--font-weight-badge` 500 |
| chip | `text-chip` | `--text-chip-mobile` | `--text-chip-desktop` | 12px / 0.75rem | `--leading-chip` calc(1 / 0.75) | `--font-weight-chip` 500 |
| meta | `text-meta` | `--text-meta-mobile` | `--text-meta-desktop` | 13px / 0.8125rem | `--leading-meta` 1.5 | `--font-weight-meta` 400 |

`text-display`, `text-h1`, `text-h2`, `text-h3`, `text-type-title`, `text-body-lg`, `text-label`, `text-button`, `text-badge`, and `text-chip` apply that line-height and weight. `text-body`, `text-body-sm`, `text-caption`, `text-micro`, and `text-meta` set size only, because those call sites still mix `font-medium`, `font-normal`, `leading-tight`, and `leading-6`. Their line-height and weight variables are the proposed pairing.

Display and body-lg are reserved. Nothing uses them yet.

Where a screen still says `leading-tight`, `leading-snug`, `leading-5`, or `leading-6`, that class is the line-height.

## Spacing and radius

Spacing is Tailwind's scale only: `n × 0.25rem`. Prefer the named steps (`1`–`16`, plus `0.5` increments already in the scale). A measurement such as `h-105` is still that scale (105 × 0.25rem) and is how the fixed card height stays put without a bracket value.

Two radii:

| Use | Utility | Value |
| --- | --- | --- |
| Cards, panels, hero media | `rounded-2xl` | 1rem |
| Chips, buttons, inputs, menus, segmented controls | `rounded-lg` | 0.5rem |

`rounded-full` is only for circular dots, avatars, the countdown pill, and the desktop header sign-up / login pills. `rounded-md` (0.375rem) is only for menu rows and checkboxes.

## Layout

- Hebrew, `dir="rtl"` on `html`. Keep physical `ltr:` / `rtl:` offsets only where a control must sit on a specific screen edge.
- Mobile first. Base classes are the phone; `sm`, `md`, `lg`, and `xl` add width.
- The wordmark is centered in the header. On a phone the menu button stays on the right. From `md` the right side holds the sidebar toggle instead, pinned to the viewport edge in the sidebar's icon column (`ps-2`, a `w-12` square like the rail rows), and the left side holds the הרשמה חינם / התחברות pills. There is no segmented header nav; the sidebar is the desktop nav.
- Desktop sidebar (`md` and up only): on the right, in the page flow, so it pushes the content (no overlay, no dim). Collapsed by default to a `w-16` icon rail (`px-2` around `w-12` rows) with tooltips; expanded to `w-48` with icon + label rows. The divider is `md:border-s` on the content column, so it does not eat into the rail. The choice persists in `localStorage` key `receiver-sidebar`. Phones never render it. The cards/list switch (כרטיסיות / רשימה) sits on the left end of the feed filter row. Search sits on the right end of that row.
- Page content sits in `max-w-350` (87.5rem). The property article sits in `max-w-300` (75rem).
- The column under the header uses `min-h-page` so the footer can rest at the bottom of the viewport.
- Desktop feed cards use `aspect-card` (3 / 4). `aspect-photo` (3 / 2) stays defined for a fixed photo frame and is unused by the product card. The desktop home banner uses `aspect-banner` (3 / 1). The phone carousel uses `aspect-mobile-banner` (1312 / 1199). Those ratios are utilities in `globals.css`, not spacing steps.
- From `md`, the home feed opens with a full-width photo banner at that 3:1 ratio, so the baked-in headline and the couple both stay in frame. Search sits in the same row as the filter chips, and the feed starts on that same screen. Below `md`, the carousel's first slide is the near-square photo (`aspect-mobile-banner`) and the second slide is המועד הקרוב, both the same height. The header menu button is phone-only.

## Components

| Component | Where | Use it for |
| --- | --- | --- |
| Home banner | `DesktopHomeBanner` in `src/components/desktop-home-banner.tsx` | Desktop home only, from `md`. Full-width photo at `aspect-banner` (3 / 1). The headline is in the picture, so the component does not paint a second one. The phone keeps the swipeable hero. |
| Property card | `src/components/property-card.tsx` | One active listing. `cards` is the phone product card. `frame="feature"` is that same vertical product card fitted to `aspect-card` (image, heart, type and size tags, countdown badge, price, details). The whole card is the link. Hover lifts it, deepens the shadow, and zooms the image slightly. The heart stays its own button. `list` is the compact horizontal card (`h-28`). Do not rebuild the card inline. |
| Filter chip | `DesktopFilterBar` in `src/components/desktop-filters.tsx` | Desktop: search and one pill per category (סוג נכס, עיר) share one row, plus מועדפים. A category chip opens a popover with a search box and checkboxes. Empty means every value. One value reads `עיר: ירושלים`; two or more read `N נבחרו`. מועדפים reads `localStorage` key `receiver-favorites` and `?saved=1`. The phone keeps `MobileFilters`. A group is hidden when fewer than two values exist. |
| View toggle | `FeedViewSwitch` in `src/components/feed-view.tsx` | כרטיסיות (`view=cards`) vs רשימה (`view=list`). Feed only. Desktop: the left end of the filter row, with a מפה link immediately to its right that opens `/map` and keeps the feed query. Mobile: the left end of the filter bar, with search full width above that bar. The phone map control is the floating מפה half of the feed pill, not a third segment in this switch. Each control sets `aria-pressed`. The query param wins. When it is absent, `localStorage` key `receiver-feed-view` restores a list choice. כרטיסיות is one column on a phone (the existing card). From `md` the sized product card is two columns, then four from `lg`. |
| Feed search | `FeedSearch` in `src/components/feed-search.tsx` | Hebrew search of the loaded feed by city, address, title, and גוש/חלקה. The value is `?q`. It combines with the city and type filters. Placeholder: חיפוש לפי עיר, כתובת או גוש/חלקה. |
| Days badge | `AuctionCountdownBadge` | Whole days until `auction_at`. Not record expiry. Phone and desktop grid cards use the full sentence on the image (נותרו 4 ימים, המועד עבר, טרם נקבע מועד, המועד היום, נותר יום אחד). |
| Image | `PropertyMedia` | Card, list, and hero. A real `image_url` wins. Grid and list cards otherwise use a city photo from `src/lib/city-images.ts` (`next/image`, alt `תמונה להמחשה: <city>`, short top scrim). Every other city keeps the per-type illustration on `bg-media-gradient`. Illustrative photos get the label תמונה להמחשה של האזור. The detail hero shows the same city photo, with an always-visible `text-credit` line `צילום: <author>, ויקימדיה קומונס` in `text-photo-credit`. Hover, focus, and a tap turn that line solid white. Feed cards do not show it. |
| Desktop sidebar | `SiteSidebar` and `DesktopSidebarToggle` in `src/components/desktop-sidebar.tsx`; items and state in `src/lib/sidebar.ts` | בית (`/`, also current on `/properties`), התראות (`/alerts`, bell icon), מפה (`/map`), צ'אט (בקרוב, not a link yet). The toggle sets `aria-expanded` and `aria-controls`. Rail rows keep the label as screen-reader text plus a hover/focus tooltip. |
| Header auth pills | `HeaderAuthButtons` in `src/components/header-auth-buttons.tsx` | Desktop only. Filled `bg-primary` הרשמה חינם and outline `border-primary` התחברות. Placeholders until auth routes exist. |
| Button | `Button` and `buttonClass` | Primary actions and quiet secondary actions. Links that look like buttons use `buttonClass`. |

## Anti-patterns

- Hardcoded colors (`#3530d2`, `rgb(...)`, or a new hex in CSS).
- Arbitrary utilities: a hex color, a pixel padding, a pixel font size, a pixel height, or a custom z-index written in brackets.
- A native `<button>` or a link styled as a button without `Button` / `buttonClass`.
- AI-generated property images or a second illustration style. A city with no photo in `city-images.ts` keeps `PropertyMedia`'s type placeholder. The ten Wikimedia city photos are the only photo fallback. Their author, license, and source live in `city-images.ts` and are not rendered yet.
- A second sidebar, an overlay sidebar, a new nav location, or a left-to-right page.
- A third radius, a font outside Heebo, Assistant, and Rubik, or a type size that is not one of the roles above.

## Accessibility

- Text that must be read meets WCAG AA against its background. Muted on white is the tightest pair we ship (5.22:1). Primary on white is 8.38:1. Do not put `text-muted` on `bg-tint` or any fill lighter than white.
- Every interactive control has a visible `focus-visible:ring-2 focus-visible:ring-ring`.
- Every `<img>` has an `alt`. Decorative illustrations are `aria-hidden`.
- Respect `prefers-reduced-motion`. Transitions and pulses collapse in `globals.css`.

## Legacy size names

These utilities read a role's size variable and set nothing else, so the screens that already use them stay put. Prefer the role utility for new text.

| Legacy utility | Reads | Where it still appears |
| --- | --- | --- |
| `text-display` | display | Reserved |
| `text-heading` | h1 | Success heading on the alerts form (24px, without the h1 line-height) |
| `text-lead` | h3 | City name, section headings inside a card (15px) |
| `text-body` | body | Fact values |
| `text-compact` | body-sm | Card type and price line (13.5px) |
| `text-meta` | meta | Address, fact labels (13px) |
| `text-small` | label | List-row address on a phone (12px) |
| `text-caption` | caption | "סוג" label on the card (11.5px) |
| `text-micro` | micro | Illustrative label on the list thumbnail (10px) |

`text-xs`, `text-sm`, `text-base`, `text-lg`, and `text-2xl` keep Tailwind's line-heights and follow the label, body, title, h2, and h1 sizes. Filter chips use `text-button` (14px / 500), the same metrics as buttons. The chip role is the 12px meta chip.

Named layout utilities that are not spacing steps: `flex-lead` (list identity column, `flex: 1.4`), `min-h-page`, `h-page` (the same band as a fixed height, for the property map), `max-h-sheet` (72% of that band, for the map bottom sheet), and the placeholder drawing `h-art` (68%) / `max-w-art` (78%).
