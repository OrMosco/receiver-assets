> **Historical document. Do not build from it.**
> This is the Notion export of 26/10/2026. It is superseded by [`web/DESIGN.md`](../web/DESIGN.md) and the tokens in `web/src/app/globals.css`, which are the source of truth.
> Known differences from the code: the code's H1 is 24px (not 36/28), body text is 14px (not 16), and three fonts are loaded (Heebo, Assistant, Rubik), not Heebo only.
> The font research and the Heebo decision below are kept as a record.

# UX and Design / Design System

## UX and Design (hub)
The home of the UX and design docs for the receivership properties site: design system, typography and UI conclusions.
- Existing UX and competitor research: [market-research.md](market-research.md) (sections 3–5 cover product conclusions, the per-screen UI spec and design guidelines).
- Feed and card spec: [property-cards-spec.md](property-cards-spec.md).

## Design System
The design system for the site: fonts, typography and basic guidelines. The site is in Hebrew and right-to-left (RTL). Implemented in the repo in PR #6 (design system and Heebo fonts, per the 17/10/2026 roadmap update).

### Font options
Three options, all from Google Fonts.

#### 1. Heebo (primary recommendation)
- Link: https://fonts.google.com/specimen/Heebo
- Variable font, weights 100–900.
- Supports Hebrew, Latin and Latin Extended.
- 💭 **Opinion:** clean and neutral, very common on Israeli sites, works well for prices, filters and cards.

#### 2. Assistant (second option)
- Link: https://fonts.google.com/specimen/Assistant
- Variable font, weights 200–800.
- Supports Hebrew and Latin.
- 💭 **Opinion:** slightly narrower, good for dense lists.

#### 3. Rubik (third option)
- Link: https://fonts.google.com/specimen/Rubik
- Variable font, weights 300–900, including variable italic.
- Supports Hebrew, Latin, Cyrillic and Arabic.
- 💭 **Opinion:** friendly with strong numerals, but may feel too light-hearted for a legal/receivership context.

#### License and verification
- All three fonts are under the SIL Open Font License 1.1 (https://openfontlicense.org): free, including for commercial use.
- The data (weights, languages, license) was checked against the Google Fonts `METADATA.pb` files:
  - [Heebo METADATA.pb](https://raw.githubusercontent.com/google/fonts/main/ofl/heebo/METADATA.pb)
  - [Assistant METADATA.pb](https://raw.githubusercontent.com/google/fonts/main/ofl/assistant/METADATA.pb)
  - [Rubik METADATA.pb](https://raw.githubusercontent.com/google/fonts/main/ofl/rubik/METADATA.pb)

### Decision
> ✅ **Heebo was chosen as the primary font.**

### Proposed typography (Heebo only)
> ⚠️ **A design proposal, not research data. To be reviewed and approved.** The sizes, weights and line heights are a proposal based on a common web scale (16px body text), not the result of research.

| Text role | Font | Weight | Desktop (px) | Mobile (px) | Line height | Use |
|---|---|---|---|---|---|---|
| **H1 page title** | Heebo | 700 | 36 | 28 | 1.25 | One main title per page (feed, property page) |
| **H2 section title** | Heebo | 700 | 28 | 24 | 1.3 | Titles of areas on the page |
| **H3 subtitle / property card title** | Heebo | 600 | 20 | 18 | 1.35 | Title on the property card (address/property type) and subtitles |
| **Body text** | Heebo | 400 | 16 | 16 | 1.6 | Property description, running text |
| **Small body text** | Heebo | 400 | 14 | 14 | 1.5 | Secondary details on the card, helper text |
| **Minimum price on card** | Heebo | 700 | 22 | 20 | 1.2 | Prominent: the eye should land on it first on the card |
| **Price on property page** | Heebo | 800 | 32 | 28 | 1.15 | Large: the most prominent element at the top of the property page |
| **Filter labels** | Heebo | 500 | 14 | 14 | 1.4 | The field name above/next to a filter (area, type, price) |
| **Values in fields/filters** | Heebo | 400 | 16 | 16 | 1.4 | The text the user picks or types |
| **Primary button** | Heebo | 600 | 16 | 16 | 1.25 | Main action (sign up for alerts, contact the receiver) |
| **Secondary button** | Heebo | 500 | 16 | 16 | 1.25 | Secondary actions (share, save, clear filters) |
| **Status / countdown badges** | Heebo | 600 | 13 | 12 | 1.2 | "X days left", property status |
| **Caption** | Heebo | 400 | 12 | 12 | 1.4 | Data source, last updated date |
| **Legal details / block-parcel text** | Heebo | 400 | 14 | 13 | 1.6 | Case details, block/parcel/sub-parcel, legal notes |
| **Navigation** | Heebo | 500 | 16 | 15 | 1.4 | Top menu / mobile menu |

### Notes
- **Direction:** the whole site is RTL (`dir="rtl"`).
- **Latin and numerals:** Latin text and digits (prices, dates, block/parcel) are also set in Heebo. There is no separate font.
- **Open item (not verified):** whether Heebo's digits are tabular (fixed width). This matters for price columns. Check the specimen before the final decision.
