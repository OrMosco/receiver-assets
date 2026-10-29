# Spec: Property Cards (Feed and Card Component)

> **Spec only. Nothing is being built now.** This document defines the card page (the feed) and the card component itself, based on the existing `properties_with_days_left` view (migration 003 in the `receiver-assets` repo). It extends the original "property card and countdown" definition (moved from the roadmap to the appendix at the end) and [market-research.md](market-research.md) (sections 4.1 and 9). Written 13/10/2026.
>
> *Later context: PR #8 (17/10) shipped a new product-style card that shows rooms and block/parcel when they exist. Migration 009 added block/parcel/sub-parcel and rooms, so some "not in schema" notes below are out of date.*

## 0. Points from the schema worth knowing
- **`days_left` counts down to the record's expiry, not to the auction.** In the view it is `FLOOR((expires_at − now()) / 86400)`, and `expires_at` is `scanned_at` plus 30 days. So **the countdown on the card is computed from `auction_at`**, and `days_left` is used only for operations (when the record gets archived). Still to decide: add a `days_to_auction` column to the view (open question 1).
- **The public (`anon`) sees only properties with `status = 'active'` and `NOT is_archived`** (RLS policy in migration 006). So a "closed" archive is not available to the public right now.
- **There is no image field in the schema** ("ad images are intentionally not stored"). There are also no coordinates and, as of 13/10, no block/parcel. The image is a research item (2.6).
- **Property types (`property_type`):** apartment, house, plot, commercial, other. **Statuses (`property_status`):** new, pending_approval, active, closed, not_relevant.
- **Area:** `area_id` points to `areas` (city and neighborhood; when the neighborhood is empty, the area is the whole city). The office name is shown from `receivers_public` (id, name, law_firm). The receiver's email and phone are not public, but `lawyer_email` on the property is.

## 1. The card page (property feed)

### 1.1 Goal
- Show all active receivership properties in one place, with the critical information open to everyone: minimum price, date, office and document. This is our edge over paywalls of ₪199–259 a month.
- Create urgency: what closes first.
- Turn visitors into alert and follow sign-ups.
- Serve as an SEO landing page (Phase 2 of the roadmap).

### 1.2 Layout
- **Page title:** "Receivership properties: X active properties", with a live count and the last update date.
- **Top area:** one search box for city or address. Later the same box will also take questions for the AI (see 2.4).
- **Filter bar** under the title (details in 1.4) and quick chips: "Closing this week", "Up to ₪1M", "Apartments".
- **Card grid:** 3 columns on wide desktop, 2 on tablet, 1 on mobile. The same card component everywhere (section 2).
- **Alerts banner** inside the grid, after the first 6 cards: "Get alerts about new properties in [city in the filter]". Pre-filled from the current filter.
- **Later:** a "list / cards / map" toggle. The map depends on geocoding.

### 1.3 Sorting
- **Default: nearest auction first**, i.e. `auction_at` ascending.
- Properties without `auction_at` go at the end, labeled "Date not published".
- A property whose auction date has passed but is still `active` (before closing is confirmed) drops to the end of the list with the label "Date passed, awaiting update", or is hidden (open question 3).
- Other sorts: "Newest" (`scanned_at` descending), "Minimum price ascending" and "Minimum price descending" (in both, properties with no price go last), and price per m² (`min_price` divided by `size_sqm`, only when both fields exist).

### 1.4 Filters
- **City / area:** multi-select from `areas` (city, and neighborhood inside it), with search inside the list. Maps to `area_id`. When there is no `area_id`, fall back to `city`.
- **Property type:** multi-select of `property_type`, with Hebrew labels: apartment, house, plot, commercial, other.
- **Price range:** `min_price` min–max. An RTL slider (minimum on the right) and number fields, plus preset ranges: "up to ₪1M", "₪1–2M", "over ₪2M". Properties with no price: a toggle "Include properties with no minimum price" (on by default).
- **Date:** chips "Closing this week" (`auction_at` within 7 days) and "In the next month".
- The filter is saved in the URL (e.g. `?city=Haifa&type=apartment&max=2000000`), so it can be shared, navigated back to, and indexed.
- Show a result count ("23 properties"), "Clear all", and chips for the active filters that can be removed one by one.

### 1.5 Countdown (days left)
- **Computed from `auction_at`**, in Israel time, and shown with an explicit date and time.
- **Wording:** "12 days left". On the last day: "Closes today at 12:00" and "3 hrs 20 min left". Under an hour: minutes.
- **Color (per the roadmap):** under 3 days red, 3–14 amber, over 14 neutral. Color never appears alone: always with text and a clock icon.
- **Updates:** once a minute on the client. Not every second, and no `aria-live` (accessibility).
- **No `auction_at`:** "Date not published" in gray.

### 1.6 States
- **Loading:** a skeleton of 6 cards the same size as a real card, so the layout does not jump. Filters and the count show right away.
- **Empty (no properties at all):** "No active properties right now" and an alerts CTA.
- **Empty because of filters:** "No properties match this filter". Buttons: "Clear filter" and "Get an alert when a property like this comes up" (preferences pre-filled from the filter).
- **Error:** "We couldn't load the properties", a "Try again" button, and the filters are kept. If the error happened while loading another page, the cards already loaded stay.
- **Missing data on a card:** see 2.5.

### 1.7 Pagination
- **Default: "Load more"** of 24 cards at a time, not infinite scroll, so the footer and alert sign-up stay reachable.
- Alongside it, a URL with `?page=N`, so search engines reach every page.
- **Keyset pagination** on `auction_at` and `id`, not offset, so there are no duplicates when a new property comes in.
- Show the position in the list: "Showing 24 of 87".

### 1.8 Mobile
- One column, and a card no taller than about 60% of the screen.
- Filters open in a bottom sheet with a sticky "Filter (2)" button at the top of the page. At the bottom of the sheet, a "Show 23 properties" button.
- Quick chips scroll horizontally.
- Tap targets of at least 44px. Number fields with `inputmode=numeric`, and at least 16px so iOS does not zoom.

### 1.9 RTL
- `dir="rtl"` and `lang="he"`. Use logical CSS (`margin-inline-start`, etc.).
- Wrap numbers, prices, email, phone and dates in `<bdi>` so they don't flip.
- The slider runs RTL. "Next" and "Load more" arrows are mirrored.
- The carousel and grid start from the right.

### 1.10 Fields from the schema (`properties_with_days_left`)
| Field | Use on the page/card | Note |
|---|---|---|
| `id` | Key, link to the property page | uuid |
| `min_price` | The main number on the card; filter and sort | Can be NULL |
| `address`, `normalized_address` | Address line; search | `address` for display, `normalized_address` for search |
| `city`, `area_id` → `areas` | City and neighborhood; filter | If there is no `area_id`, fall back to `city` |
| `property_type` | Type label; filter | enum, with Hebrew translation |
| `size_sqm` | Secondary number; price per m² | Can be NULL |
| `auction_at` | Date and countdown; sort | timestamptz, shown in Israel time |
| `days_left` | Not shown to the public; operations | Until `expires_at`, not until the auction |
| `status` | Status tag (in practice only active for the public) | RLS |
| `law_firm`, `receiver_id` → `receivers_public` | Office line | `name` and `law_firm` |
| `lawyer_email` | "Contact the office" button | Required on every property (later: email or phone, per migration 008) |
| `document_url` | "Document" button | The office's document, not an ad |
| `market_comparison`, `avg_price_per_sqm`, `recommended_bid` | "vs. market" tag (Phase 3) | Shown only when there is a value, with "estimate only" |
| `name` | Alternative title if present | Optional |
| `scanned_at` | "Ingested on" and the "Newest" sort | — |

## 2. The card itself

### 2.1 Visual hierarchy (top to bottom)
1. **Top bar:** urgency tag or countdown on the left ("2 days left" in red), and property type tag on the right ("Apartment").
2. **Image area** in a fixed 16:9 ratio, or a placeholder (see 2.6).
3. **Minimum price, the main number:** "₪1,780,000" in large bold with tabular digits, with a small "Minimum price" label above it. With no price: "Minimum price not published" in gray, in the same place and at the same height.
4. **Address:** `address` on one line with an ellipsis, then city and neighborhood ("Haifa • Kiryat Eliezer") with a pin icon.
5. **Facts line:** type • `size_sqm` m² • price per m² (when both fields exist).
6. **Date:** "Auction: 15.10.2026, 12:00", with a clock icon. The countdown is already at the top, so it is not repeated here.
7. **"vs. market" tag** (Phase 3, optional): "12% below the area median", in soft green. Below: "Estimate only".
8. **Office:** `law_firm` in small gray.
9. **Action bar:** "🔔 Follow" (primary CTA), "Contact the office" and "Document".

**Status:** in the public feed all properties are active, so no "Active" tag is shown. Only exception labels are shown: "Date passed, awaiting update", and later "Postponed", "Cancelled" and "Closed" (once there is an archive).

### 2.2 Interactions
- **Clicking the card** (the whole area except the buttons): goes to the property page. Use a real link (`a href`), so opening in a new tab and SEO work.
- **🔔 Follow:** the first click opens a small sheet for email only (double opt-in). After that: "Following ✓". Alerts on postponement, cancellation or a date change. Later also WhatsApp, after a decision on the bot channel.
- **Contact the office:** `mailto:` to `lawyer_email`, with a pre-filled subject ("Re: the property at [address], auction [date]"). Later maybe a form through us (open question 5).
- **Document:** opens `document_url` in a new tab, with a PDF icon. When there is no document, the button is hidden. On the property page a "Request document" button replaces it.
- **"More" menu:** share on WhatsApp, copy link, add to calendar (ICS with `auction_at`), and open in Google Maps.
- **Keyboard and hover states:** hover only adds a soft lift (shadow), with no layout change. Visible focus. Tab order: the card, then the actions.

### 2.3 Inspiration from WizBid cards
Full details in section 9 of [market-research.md](market-research.md). What we take:
- A short card: tag, title, location, two numbers and one prominent action.
- A colored status tag at the top of the card ("Waiting to open" in yellow), and a small ID.
- In "Closing this week": "6 days left" in red at the top and the minimum price in bold navy at the bottom.
- A tight palette: navy, white, yellow-gold for CTAs, green for WhatsApp, and red only for urgency. The Rubik font. *(Later decision: Heebo was chosen as our font; see [design-system.md](design-system.md).)*
- A yellow CTA "🔔 Follow this tender".
- A soft border, rounded corners and lots of white space.

**What we don't take:**
- Locking data behind sign-up ("Show amount"). Our information is open.
- Generated images. WizBid uses them in articles, and for us they are ruled out (see 2.6).

### 2.4 AI components (planned / optional)
- **Already in the pipeline:** ad extraction with Claude Vision fills the card fields. The AI is not shown to the user, only the result.
- **Planned, Phase 3:** a "vs. market" tag (`market_comparison` or `avg_price_per_sqm`), with a range, confidence level and "estimate only". `recommended_bid` is shown only on the property page, not on the card.
- **Optional:** a one-line "✨ Summary" written automatically from the ad ("4-room apt. on floor 2, 10% guarantee, viewing on 12.10"). It goes through the approval queue, and is shown only when it is based on extracted fields.
- **Optional:** an "✨ Ask about this property" button in the "More" menu. It opens a chat with the context of the ad and the document (guarantee, viewing times, AS-IS).
- **Optional:** one box at the top of the feed for search and questions, like WizBid. A city or address filters the feed, and a free-form question goes to the AI.
- **Rules for all AI components:** never invent data that was not extracted. Mark what was written automatically. When there isn't enough data, say so.

### 2.5 Card states
- **No minimum price:** "Minimum price not published", keeping the height.
- **No `size_sqm`:** drop the m² and the price per m² from the facts line.
- **No `auction_at`:** "Date not published" and no countdown.
- **No `document_url`:** the button is hidden.
- **No image:** placeholder (see 2.6).
- **Long address:** one line with an ellipsis, and the full address in `title`.
- **Under 3 days:** a soft red border. **On the last day:** "Closes today at 12:00".
- **Loading skeleton:** the same blocks, in gray.

### 2.6 Research: the property image
> 🚫 **AI-generated images are ruled out.** The image must represent the real property. A generated image of "the apartment" misleads a buyer of a property sold AS-IS.

**Starting point:** there is no image field in the schema and no coordinates. Every option first needs geocoding of `address` and `city`. Block/parcel can also be considered, if it is extracted (see Phase 5 in the roadmap and section 10 of the market research).

| Option | What you get | Pros | Cons / risks | What to check |
|---|---|---|---|---|
| **GIS / orthophoto (aerial photo)** | An aerial photo of the parcel or building, with a marker. From GovMap (Survey of Israel) or a maps satellite layer | Shows the real location and surroundings. Works for plots, farm plots and commercial too | Top-down, so it does not show the building or the apartment. Needs a token: the GovMap API requires a registered user's token, tied to a domain ([docs](https://api.govmap.gov.il/docs/intro/javascript-functions)). Map display terms need checking | Terms for commercial display, cost, and whether saving a screenshot is allowed |
| **Google Street View by coordinates** | A street photo from a nearby point (Street View Static API) | The closest thing to "a photo of the property". You can check up front whether there is an image: the metadata request is "available at no charge" and returns the capture date ([docs](https://developers.google.com/maps/documentation/streetview/metadata)) | **Does not always show the property itself:** "the panorama imagery is accurate to 50 meters", the heading is not always right, and the photo can be old. No coverage on inner streets and plots. Google Maps Platform terms limit storing the image | Computing the heading toward the building, showing the capture date on the image, cost per load, storage and usage terms |
| **City / area image** | A general photo of the city or neighborhood (from an open-license library or our own photo) | Cheap, always available, and looks good in the grid | Does not represent the property. Risk that people think it is the property | Image license; a clear label |

**Rules:**
- **Photos from Yad2 or Madlan ads of nearby properties: risky.** A photo of a neighboring property can mislead, and there is also an image rights issue. If used anyway, it must carry a clear label "Illustrative photo of the area". Otherwise show a placeholder until a real photo is found.
- **Any image that is not of the property itself** (orthophoto, Street View, area) is labeled on the image: "Aerial photo of the location", "Street View, taken 2023-05" or "Illustrative photo of the area".
- **Placeholder by default:** an icon by `property_type` on a neutral background, with "No photo of the property yet". The same size as an image, so the grid does not jump.
- **A real photo** (from the receiver, via the outreach bot) always wins. It gets the label "Photo from the office".
- **Initial recommendation to test (💭):** placeholder in the MVP. Then Street View when the metadata returns a nearby image, with date and label, and orthophoto as a fallback for plots and places with no coverage. Area image only with a label.

**Fields needed if approved:** `lat`, `lng`, `image_url`, `image_source` (office / street_view / aerial / area_illustration / none), `image_caption`, `image_taken_at`.

## 3. Open questions
- [ ] Add a `days_to_auction` column (computed from `auction_at`) to the view, or compute on the client? And maybe rename `days_left` so it does not confuse.
- [ ] Change `expires_at`, since an auction can be more than 30 days after the scan? Right now such a property would be archived before the auction.
- [ ] A property whose date has passed but is still active: hide it, or show "awaiting update"?
- [ ] A public "closed" archive: this needs an RLS change (right now only active).
- [ ] Contact the office: direct `mailto:`, or a form through us that records leads for Phase 4?
- [ ] "Follow" without an account: is email only (double opt-in) enough, like the alert sign-up?
- [ ] Image: which option from 2.6, and what is the budget for Street View or GovMap? Who approves the terms of use?
- [ ] AI on the card: show "✨ Summary" already in the MVP, or only after Phase 3?
- [ ] Property type translation: does "other" need detail (shop, office, parking)?
- [ ] Show the receiver lawyer's name (`receivers.name`) on the card, or only `law_firm`?

## 4. Success metrics
- **Performance:** LCP under 2.5 seconds on mobile (4G), and CLS under 0.1 while cards and images load.
- **Completeness:** 100% of cards show address, city, type, office, and date or "not published". The minimum price is shown on every property whose ad includes a price.
- **Accuracy:** zero cards with a wrong countdown (checked against `auction_at` in Israel time, including the clock change). Zero images that are not of the property without a label.
- **Engagement:** CTR from the feed to the property page (initial target to be set after two weeks), click rate on "Follow" and "Contact the office", and alert sign-up rate from the banner.
- **Filtering:** under 10% of filters end up "empty" (otherwise add an alert or widen the ranges).
- **Accessibility:** meets WCAG 2.1 AA (Israeli Standard 5568). Full keyboard navigation, and a screen reader reads a card in a logical order.
- **Mobile:** at least 60% of traffic. No unintended horizontal scroll, and tap targets of at least 44px.

## Appendix: "Property card and countdown", the original roadmap definition
- **Sort:** the property whose auction closes first appears first.
- **Fields:** image, type and city, minimum price, receiver, closing date; valuation from Phase 3.
- **Countdown:** the closing date is stored as date + time; on the last day, hours and minutes are shown.
- **Color:** under 3 days red, 3–14 yellow, over 14 normal.
- **After closing:** the card moves to a "closed" archive.
