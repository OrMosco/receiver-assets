# Market and Competitor Research, with UI and Design Conclusions

> **Bottom line:** almost every competitor hides the important information (minimum price, receiver details, the document) behind a subscription of ₪199–259 a month, and shows cards with no price, no photo and no map. Our opening: **open, structured information + an estimated market price + free alerts.** Checked on 11/10/2026, public pages only, without signing up. This is the project's only research document: market overview, competitors, AI at competitors, WizBid and transaction data sources, plus UI and design conclusions.

Legend: ✅ = a fact with a link. 💭 = our inference.

## 0. Market overview (moved from the roadmap)
No competitor shows a built-in valuation. That is the main differentiator, together with a service for receivers.

| Competitor | What it does | Model | Gap |
|---|---|---|---|
| [Kones Yad2](https://kones2.co.il/) | Yad2's receivership section (Kones Online group); already shows "X days to auction" | Paid subscription | No valuation; dated UI |
| [Kones Online](https://www.konesonline.co.il/Boards/Asset) | Board for real estate, vehicles and second-hand goods from receivers | Subscription | Same engine as Kones Yad2 |
| [BidSpirit](https://houses.bidspirit.com/ui/home?lang=he) | Tenders and online bidding for receivers; about 300 firms, about 50 properties a month | Free for buyers | Direct competitor for the receiver service |
| [Kones Israel](https://konesisrael.co.il/) | Daily board + email alerts | Subscription | No valuation, basic UI |
| [Kones Free](https://konesfree.co.il/) | Database of apartments and vehicles, about 1,105 properties in 180 days | Registration / subscription | No valuation |
| [Kones Plus](https://www.facebook.com/konesplus/) | Tender database, mainly on Facebook | Unclear | Weak digital presence |
| Ifat Tenders | Data provider; [Bizportal](https://www.bizportal.co.il/realestates/news/article/405913) used it + Madlan to estimate value by hand | Business data | Proves demand for value comparison |

**Proposed positioning:** "Every receivership property, with an estimated market price." The risk: Yad2 has transaction data and could easily add valuation.

## 1. Competitors reviewed

### Kones Yad2 ([kones2.co.il](https://kones2.co.il/))
- **Feed:** cards with a "Sale by tender" tag, property type, tender date and time, a title "Apartment in [city], [street]" (no house number), "X days to tender" and "View tender details". **No price, no real photo, no map.** Sorted by nearest tender date.
- **Filters:** area (9 areas), city (a long list), property type (about 24 types: apartment, garden apartment, penthouse, plot, farm plot, shop and more). No price filter.
- **Property page:** countdown, tender date, publication date, city, type, street. The ad text, minimum price and lawyer details are locked: "No access yet? 7-day trial". Share on WhatsApp and Facebook, copy link, print, chat with a representative.
- **Model:** a 7-day trial, then ₪249 a month. Sign-up needs email, password, name and phone. "Opportunity hunter" (alerts) for subscribers only.
- **Trust:** the Yad2 brand, an accessibility statement, reCAPTCHA. In the footer: "This site is part of the Kones Online group".
- **Weaknesses:** a paywall on everything that matters, dated UI, no valuation.

### Kones Online ([konesonline.co.il](https://www.konesonline.co.il/Boards/Asset))
- **Same database as Kones Yad2** (same property IDs and the same ads). Boards: real estate, vehicles, stock and second-hand, industrial equipment.
- **Filters:** category, area (5), city, sort only "by update date". Expired tenders are hidden by default.
- **Property page:** a countdown clock (days/hours/minutes/seconds) and **the whole ad as free text**: block/parcel, viewing times, minimum price (e.g. ₪1,780,000, buried in clause 4), 10% guarantee, lawyer name, address and email. Only a few structured fields at the end.
- **Model:** a 14-day trial, then ₪249 a month.
- **Weaknesses:** a wall of legal text, the price does not stand out, no document file, no map, dated design.

### BidSpirit ([houses.bidspirit.com](https://houses.bidspirit.com/ui/home?lang=he))
- **What it is:** a tender and online bidding platform used by the receivers' offices themselves (also for art, Judaica and vehicles). **Free for buyers**, "auction house fee: 0%". Sign-up places a ₪2,000 credit hold as a deposit.
- **Feed:** a chronological list by office name, day and date ("Thursday, 15.10.26, 12:00"), title, short description and a role tag (receiver / trust). Marked "Now!" when bidding is live. An archive of "finished sales". Times are shown in the user's local time.
- **Property page:** the full invitation text + **a structured table** (type, town, neighborhood, address, deadline, block, parcel, sub-parcel, size, floor, storage, notes). The lawyer's phone and email, and a button to the live bidding.
- **Trust:** hundreds of law offices, a list of sellers, an accessibility widget, an Android app.
- **Weaknesses:** no valuation, and the minimum price does not always appear. We did not see price or area filters on the home page. It is an operational tool for law offices, not a buying experience. A direct competitor for Phase 4 (service for receivers).

### Kones Israel ([konesisrael.co.il](https://konesisrael.co.il/))
- **Public side:** a marketing landing page. The board itself is paid.
- **Model:** ₪199 a month (instead of 219), ₪149 half-yearly, ₪89 yearly, a 3-day trial, PayPal.
- **Table columns (for subscribers):** date, property type, district, city, address, submission date, days to submit, block/parcel/sub-parcel, contact details, email, phone, details, notes.
- **Strong tools:** favorites, links to Google Maps and GovMap, a link to the municipal building file, add to calendar, personal notes, print, export to Excel, a "smart agent" by email, date reminders, font size change.
- **Weaknesses:** a hype tone ("cheapest", "up to 60% less"), motivational videos ("The Wolf of Wall Street"), "Ask the Rabbi", duplicate content, a Gmail contact address. Low trust.

### Kones Free ([konesfree.co.il](https://konesfree.co.il/))
- **The same properties as the Kones Online group** (same IDs), alongside boards for vehicles, second-hand goods and government tenders. "1,105 properties in the last 180 days".
- **Search:** multi-select filters with a "filter" field, filter by publication date or submission date, a date range or period (month, 3 months, half a year), free-text search. Vehicles show a "current offer".
- **Property page:** countdown, publication date, type, city, street and a list of more properties. Full content for subscribers.
- **Model:** a 7-day trial, then ₪259 a month. Testimonials, "in the media", SEO articles.
- **Weaknesses:** the same data behind a wall, and the site is crowded with categories unrelated to real estate.

### Kones Plus ([Facebook](https://www.facebook.com/konesplus/))
- A Facebook page only (Haifa), 5.2K followers, a phone and a Gmail address. The latest posts visible to the public are from 2020.
- **Weakness:** no site and no product. Probably inactive.

### Ifat Tenders ([ifat.co.il](https://ifat.co.il/product/%D7%9E%D7%A2%D7%A8%D7%9B%D7%AA-%D7%9E%D7%9B%D7%A8%D7%96%D7%99%D7%9D/))
- A tender database for businesses (74 categories), a "smart agent" by email and in an app. Real estate is just one category. No public board for consumers.
- A [Bizportal article](https://www.bizportal.co.il/realestates/news/article/405913) (2015) took properties from Ifat and **cross-checked them by hand against Madlan transactions** to estimate value. This proves there is demand for what we are building automatically.

### WizBid ([wizbid.co.il](https://wizbid.co.il/)): a target model, not a direct competitor
Checked on 12/10/2026, on the public pages: home, features, subscribe, winners, tenders, nadlan, gush, analytics, market, map, about, terms, privacy, connect, whats-new, blog, news, llms.txt, robots.txt and the sitemap. **The site has no FAQ page** (`/faq` returns 404), and `/pricing` returns 404 (the price list is at `/subscribe`).

**Business**
- ✅ **What it is:** "Israel's real-estate data, with AI": Israel Land Authority (ILA / RMI) land tenders, "discounted apartment" lotteries and transaction prices ([home](https://wizbid.co.il/), [terms](https://wizbid.co.il/terms)). "WizBid is a private service and not a government site".
- ✅ **Operator:** "Wizbi Artificial Intelligence Ltd., company no. 517297677", "Powered by [wizbi.ai](http://wizbi.ai)" ([terms](https://wizbid.co.il/terms), [connect](https://wizbid.co.il/connect)).
- ✅ **Model and price** ([subscribe](https://wizbid.co.il/subscribe)): freemium. Without sign-up, 3 AI questions. Free account: 10 a day (up to 20 a week), up to 3 follows. Pro at a launch price of ₪199 a month, or ₪990 a year (₪83 a month): fair use, up to 10 follows, CSV export. There is also an Enterprise API. Pro also includes an "official business profile of corporate winners… including registered contact details" ([terms §9](https://wizbid.co.il/terms)). An annual plan cannot be cancelled mid-term.
- ✅ **What needs a free sign-up:** "tender winners, document downloads, personal alerts" ([terms §3](https://wizbid.co.il/terms)), signing up with Google or phone.
- 💭 **Target audience:** developers and contractors (most of the blog is a "practical guide for developers", [blog](https://wizbid.co.il/blog)), and also families taking part in "discounted apartment" lotteries. Pro with corporate contact details and CSV probably also targets salespeople and appraisers.
- ✅ **Value proposition:** "The real discount: the lottery price vs. real transactions in the same area" and "Analysis of the tender booklet… without reading 80 pages" ([features](https://wizbid.co.il/features)).
- ✅ **Data sources:** ILA (tenders, results and winner names); the Ministry of Construction and Housing (lotteries); [data.gov.il](http://data.gov.il) (Companies Registrar, contractors' register, lottery history, Central Bureau of Statistics) under the open government data license; transactions: "Tax Authority data as made available to the public by the Survey of Israel" ([terms §2](https://wizbid.co.il/terms)). The data is "collected and processed automatically every day" ([about](https://wizbid.co.il/about)).
- ✅ **Marketing and distribution:** many SEO pages (city, area, neighborhood, street, building, block, "closing this week"). The sitemap has 87 news articles and 77 blog posts. A data-driven news desk with RSS ([news](https://wizbid.co.il/news)). "Share on WhatsApp" buttons on every page. The site explicitly invites AI bots (GPTBot, ClaudeBot, PerplexityBot) to cite it with a link ([terms §5](https://wizbid.co.il/terms), [llms.txt](https://wizbid.co.il/llms.txt)). A "What's new" page with frequent updates ([whats-new](https://wizbid.co.il/whats-new)).
- 💭 **Growth engine:** SEO and mentions in AI assistants bring traffic. Free AI questions and WhatsApp follows drive sign-ups. Pro is sold through quotas and CSV.
- ✅ **Data protection:** the terms forbid "building a database, product or competing service based on the processing… of WizBid" and systematic collection ([terms §5](https://wizbid.co.il/terms)). **So we copy their patterns, not their data.**

**Technology**
- ✅ **Frontend:** Next.js. The HTML has `/_next/static` paths and a chunk named turbopack. The server header is `Google Frontend`.
- ✅ **Infrastructure** ([privacy §6](https://wizbid.co.il/privacy)): "Google Cloud / Firebase: hosting, authentication, database and BigQuery". 💭 The `x-fh-requested-host` header and `run.app` in the CSP suggest Firebase App Hosting on top of Cloud Run.
- ✅ **AI agent:** "Google Vertex AI / Gemini: the AI model behind the smart agent" ([privacy §6](https://wizbid.co.il/privacy)). The agent reads tender booklets, accepts voice messages, images and PDFs on WhatsApp, and manages alerts in free language ("Let me know about every new tender in Tiberias") ([whats-new](https://wizbid.co.il/whats-new)). In articles, "every figure is re-derived independently by a second agent" ([llms.txt](https://wizbid.co.il/llms.txt)).
- ✅ **Integrations:** Twilio (WhatsApp Business), SendGrid (email), Hyp (payments), GA4, PostHog, Microsoft Clarity, FingerprintJS ([privacy §6](https://wizbid.co.il/privacy)). The CSP also lists Google Maps, reCAPTCHA and Ahrefs.
- ✅ **MCP and API:** "[https://wizbid.co.il/api/mcp](https://wizbid.co.il/api/mcp). Read-only access… OAuth (Google)" for connecting to Claude ([connect](https://wizbid.co.il/connect)). Without login it returns 401. The Enterprise API is mentioned on the subscription page, with no public docs.
- 💭 **How the data is collected:** probably daily scrapers of the ILA site and the Housing Ministry lottery site, pulls from data.gov.il (CKAN), and transactions from GovMap. Then cross-referencing in BigQuery (premium vs. appraisal, winner vs. company number). The site notes a "delay of several months" in transactions, which fits a public source and not special access.
- ✅ **Privacy:** "Profile pages are built for corporations only". Private individuals appear only in the results table, with no page and no indexing ([privacy §3](https://wizbid.co.il/privacy)).

## 2. Comparison table
| Competitor | Minimum price | Date and countdown | Lawyer's document | Receiver details | Filters | Map | Alerts | Model | Valuation |
|---|---|---|---|---|---|---|---|---|---|
| Kones Yad2 | ❌ locked | ✅ days + date | ❌ | ❌ locked | Area, city, type | ❌ | Subscribers | ₪249/month | ❌ |
| Kones Online | ⚠️ inside the text | ✅ clock | ❌ text only | ✅ in the text | Area, city | ❌ | Subscribers | ₪249/month | ❌ |
| BidSpirit | ⚠️ sometimes | ✅ date and time + "Now!" | ⚠️ text; file on request from the office | ✅ phone + email | Limited | ❌ | Not seen | Free for buyers; ₪2,000 deposit | ❌ |
| Kones Israel | ❌ subscribers | ✅ days to submit | ❌ | ✅ subscribers | Advanced search | Link to Google/GovMap | ✅ smart agent | ₪89–199/month | ❌ |
| Kones Free | ❌ subscribers | ✅ clock | ❌ | ❌ subscribers | Multi-select + dates + text | ❌ | ✅ agent | ₪259/month | ❌ |
| Kones Plus | — | — | — | Phone | — | — | — | Unclear | ❌ |
| Ifat Tenders | Business | Business | — | — | 74 categories | ❌ | ✅ email + app | Business subscription | ❌ |
| WizBid (target model, ILA) | ✅ open, prominent | ✅ "Closes today!" / "6 more days" | ✅ tender PDF files (download with free sign-up) | Winners: names open; company no. and contacts in Pro | Type, zoning, status, date, city/area/block; sort; CSV | ✅ tender map + price map | ✅ email + WhatsApp, up to 3 follows free | Free + Pro ₪199/month / ₪990/year | ⚠️ premium vs. appraisal, nearby market prices, calculator |
| **Us (MVP)** | ✅ prominent, open | ✅ days, and hours on the last day | ✅ `document_url` | ✅ `law_firm` + `lawyer_email` | Area, city, type, price | Link (MVP), map (later) | ✅ free, by email | Free for buyers | ✅ from Phase 3 |

All competitors have responsive pages in Hebrew and RTL. None of them shows a market price, price per m², or a recommended bid.

## 3. Product conclusions

### Must-haves for the MVP
1. **Open information, no paywall:** `min_price`, `auction_at`, `law_firm`, `lawyer_email` and `document_url` visible to everyone. This is the most immediate edge over ₪249 a month, and it is also what brings SEO (Phase 2).
2. **Minimum price on the card.** Competitors lock it or bury it in clause 4. For us it is the first number you see.
3. **Clear urgency:** sort by `auction_at` ascending. `days_left` with the roadmap colors (under 3 days red, 3–14 yellow, over 14 normal), and hours and minutes on the last day. Everyone shows "X days left", so this is table stakes, not a differentiator.
4. **A structured property page instead of a wall of text:** a "tender summary" with the fields (address, city, type, `size_sqm`, price, date), followed by a button to the source document.
5. **One-click contact with the office:** `mailto:` with a pre-filled subject (address + auction date). Phone later too.
6. **Basic filters:** `area`, `city`, `property_type` and a price range on `min_price`. No competitor filters by price.
7. **Free alerts with minimal friction:** just email + preferences (area, type, price range) and email confirmation (double opt-in). No password and no phone. Fits `subscribers` and `preferences`.
8. **A "closed" archive:** properties whose auction date has passed stay on their pages for SEO, with a clear label.

### Differentiators
- **Estimated market price** (`market_comparison`, `avg_price_per_sqm`, `recommended_bid`): show "minimum price vs. market" as a percentage, with a range, confidence level, source and the date of the transactions. Competitors promise "up to 60% below market" without proof. We will show the number.
- **The property's price per m² vs. the area:** `min_price` divided by `size_sqm`, against `avg_price_per_sqm`.
- **Buyer tools that Kones Israel charges for, free with us:** add to calendar (ICS), links to GovMap and Google Maps, share on WhatsApp, print.
- **A clean, real-estate-only experience,** with no vehicles or second-hand goods.
- **Transparency about the source:** "Ingested from [source] on [date], verified in the approval queue".

### What to avoid
- A paywall, and a trial that turns into a subscription automatically.
- A hype tone ("cheapest", "up to 60%"), motivational videos, "Ask the Rabbi".
- A long sign-up with phone and password just to get alerts.
- Publishing the newspaper ad scan (rights). Show extracted data, and `document_url` only when it is the office's document.
- Presenting a valuation as an appraisal. Always with "estimate only, not an appraisal" and with a range.
- Cards without a single number you can compare.
- Mixing in vehicles and second-hand goods.

## 4. UI spec by screen

### 4.1 Property feed (home page / list)
*Expanded in [property-cards-spec.md](property-cards-spec.md).*

**Components**
- Header: logo, "All properties", "Alerts" (CTA), "How it works".
- Filter bar: area (`area`), city (`city`, with autocomplete), property type (`property_type`, multi-select), minimum price from–to (`min_price`), "Closes within" (week / two weeks / month). A "Clear" button.
- Sort: "Closing first" (default, `auction_at` ascending), "New on the site", "Lowest price", and in Phase 3 also "Furthest below market".
- Result count: "42 active properties".
- Property card.
- An alerts banner inside the feed (after 6 cards): "Didn't find it? Get an alert when a property comes up in [filtered area]". Filled from the active filter.
- A tab or link to "Closed".

**Property card (fields)**
- Property type tag + city.
- Address (`address`).
- **Minimum price** in large type: "₪1,780,000".
- `size_sqm` + price per m².
- Countdown badge (`days_left`) colored by urgency + date and time (`auction_at`): "4 days left · 15/10 12:00".
- `law_firm` on a small line.
- From Phase 3: a "X% below the market estimate" tag (`market_comparison`).
- A photo if there is one. If not, an icon by property type, not a stock photo.

**States**
- Loading: card skeletons.
- No results: "No properties match the filter right now" + "Broaden search" + "Create an alert for this filter".
- Error: a message + "Try again".
- On the last day: "Closes today at 17:00" or "3:42 hours left", in red.
- Closed: the card moves to the archive with an "Auction closed" label in gray.
- Missing fields: hide the line. Never show "null" or "₪0".

**Mobile**
- A one-column list. Filters in a bottom sheet with a "Filter (3)" button. Sort in a sticky bar.
- The whole card is clickable, with tap targets of at least 44px.
- A floating "Alerts" button, or at the bottom after scrolling.

**URLs:** the filter is kept in the query string, so it can be shared and used for SEO (e.g. `/properties/tel-aviv/apartment`).

### 4.2 Property page
**Structure, top to bottom**
1. Breadcrumbs: area › city › type.
2. Title: "Apartment, Albert Kiyoso St., Tel Aviv" + a status tag (active / closes today / closed).
3. **Summary card** (sticky on the side on desktop):
   - Minimum price (`min_price`).
   - Submission date (`auction_at`) + countdown (`days_left`, and hours and minutes on the last day).
   - Primary CTA: "Contact the office" (`mailto:` to `lawyer_email`).
   - Secondary CTA: "Tender document" (`document_url`, opens in a new tab, with the file type).
   - "Add to calendar" (ICS) · "Share on WhatsApp" · "Copy link".
4. **Property details:** type (`property_type`), city (`city`), address (`address`), area (`area`), size (`size_sqm`). An "Open in map" link (Google Maps / GovMap).
5. **Valuation** (Phase 3; until then a "Coming soon" placeholder or hidden):
   - Estimated market price as a range + confidence level.
   - Price per m²: the property vs. the area (`avg_price_per_sqm`).
   - Minimum price vs. market (`market_comparison`) as a visual bar.
   - Recommended bid (`recommended_bid`), with an explanation of how it was computed.
   - "Based on N transactions within radius X, last updated [date]" + "Estimate only, not an appraisal".
6. **The receiver:** `law_firm`, `lawyer_email`, "More properties from this office".
7. **How to buy from a receiver** (static, collapsible): viewing, offer form, guarantee/deposit check (usually 5–10%), court / Execution Office approval, AS-IS.
8. **Similar properties** (same `area` and same `property_type`) + a tailored alerts banner.
9. Disclaimer: "The information was taken from an ad published in [source/date]. Verify with the office."

**States**
- No `document_url`: hide the button and show "Request the document from the office" (`mailto:` with ready wording).
- Closed: a gray banner "The auction closed on [date]". The CTA for alerts on similar properties replaces the contact CTA. The page stays indexed.
- Archived or not found: a friendly 404 + similar properties.
- Under a day left: a red top banner "Closes today at 12:00".

**Mobile:** the summary moves to the top of the page, with a sticky CTA bar at the bottom with "Contact the office" and "Document". Sections 5–8 are collapsible.

**SEO:** a title and description for every property, structured data ([schema.org](http://schema.org): `RealEstateListing` / `Offer` with `price` and `validThrough=auction_at`) and a canonical URL.

### 4.3 Alert sign-up
**Entry points:** a header button, a banner in the feed, "Similar properties" on a property page, and the "No results" state.

**Form (one step)**
- Email (required).
- Areas (`area`, multi-select, pre-filled from the current filter) / cities.
- Property types (`property_type`, multi-select, with "All").
- Price range (min–max on `min_price`), with presets like "up to 1 million", "1–2 million".
- Frequency: immediate / daily digest.
- Explicit consent to receive emails (not pre-checked) + a privacy link.
- A "Create alert" button.

**Data mapping:** `subscribers` (email, confirmation status, date) ← `preferences` (`area`, `city`, `property_type`, `price_min`, `price_max`, `frequency`). When a property becomes active, the existing trigger creates an alert.

**States:** submit → "We sent you a confirmation email" → click the link → "Your alert is active" + a summary of the preferences. Invalid or already registered email: "Already registered, we sent a link to update your preferences". Error.

**Alert email:** subject "New receivership property: apartment in Tel Aviv, minimum ₪1.78M, closes 15/10". Body: a card with the same fields as the feed card, "View property", and at the bottom "Update preferences" and "Unsubscribe" (one click, per the spam law).

**Mobile:** a full-screen bottom sheet, large fields and an email keyboard (`type=email`).

## 5. Design guidelines
*The font decision (Heebo) and the typography scale are in [design-system.md](design-system.md).*

### Tone
- Serious, factual and calm, like a bank or a legal site, not like a bargain board. "Minimum price", "submission date", "market estimate". No exclamation marks and no "the most".
- Explain legal terms simply (a "What is this?" tooltip).

### Colors
- Primary: dark blue or navy (trust), white and light gray background, near-black text.
- Urgency (per the roadmap): red (under 3 days), amber (3–14), neutral (over 14). **Never color alone:** always also text ("2 days left") and a clock icon.
- Green only for a positive valuation ("X% below market"). Gray for closed properties.
- At least AA contrast (4.5:1 for text).

### Typography
- Hebrew font: Heebo, Assistant or Rubik. Body at least 16px, and on mobile no smaller than 16px in fields (so iOS does not zoom).
- Numbers in tabular figures (`tabular-nums`). Price formatted "₪1,780,000", and on the card "₪1.78M" is fine.
- Date dd/mm/yyyy and 24h time, in Israel time, stated explicitly.

### Trust
- On every property page: source, ingestion date and "manually verified".
- "How it works" and "About us" pages with contact details on our own domain, not Gmail.
- Clear, not hidden, disclaimers: AS-IS, an estimate and not an appraisal.
- Don't make up photos. An icon by property type when there is no photo.

### RTL
- `dir="rtl"` and `lang="he"` on the html element. Use logical CSS (`margin-inline-start`, etc.).
- Wrap email, phone numbers, numbers and ranges in `<bdi>` or `dir="ltr"` so they don't flip. Price ranges shown as "from ₪1M to ₪2M".
- Mirror arrows and directional icons. Icons with no direction (clock, email) are not flipped.
- The price-range slider runs RTL, with the minimum on the right.

### Accessibility
- A legal requirement in Israel (Israeli Standard 5568, WCAG 2.0 AA, 2.1 recommended): an accessibility statement, keyboard navigation, visible focus, field labels, alt text for images.
- Countdown: do not update every second with `aria-live` (it floods screen readers). Updating by the minute is enough, plus static text of the date.
- Avoid "accessibility plugin" widgets as a substitute for real accessibility.

## 6. Gaps in the data model
What competitors show that our schema did not have (as of 11/10/2026):
- Block / parcel / sub-parcel (everyone shows it, and it is essential for checking rights). *Added in migration 009 (17/10).*
- Viewing times.
- Guarantee or deposit check amount (%).
- The office phone and the receiver lawyer's name (not just `law_firm`). *Lawyer phone added in migration 008 (17/10).*
- Publication date and ad source.
- Rooms, floor, neighborhood, photos. *Rooms added in migration 009.*
- Type of proceeding (receivership / trust / estate / partition) and whether there is bidding.

## 7. Open questions
- [ ] Does `document_url` point to the office's document, or to the newspaper scan? (rights)
- [ ] How to show valuation before Phase 3: a "Coming soon" placeholder, or hide it?
- [ ] Add block/parcel, viewing times and guarantee to the MVP (extraction already sees them in the ad)?
- [ ] Direct email contact (`mailto:`) or a form through us that records leads, and lets us prove value to receivers in Phase 4?
- [ ] Alerts: immediate, daily or both? And also WhatsApp or Telegram (tied to the bot channel decision)?
- [ ] Monetize buyers at all, or only receivers? (The conclusion here: free for buyers in the MVP.)
- [ ] The Kones Online / Yad2 group holds the same database across several sites. Do we have similar coverage? Metric: the % of their properties that also appear on our site.
- [ ] Interactive map: Phase 2, or only an external link? (Needs geocoding of `address`.)
- [ ] Show cancelled or postponed tenders too, and how to update them?

## 8. AI, smart agents and automation at competitors
> 🤖 **Bottom line:** none of the 7 competitors advertises using AI. Four of them offer a "smart agent", which is really a saved search with an automatic email. BidSpirit advertises automation for law offices (catalog loading, a "virtual sale manager"), with no AI. Outside the list we found **Patish**, an AI agent for **vehicle** receivership tenders, in a closed pilot. We found no receivership real-estate site that markets itself as AI-based. Checked 12/10/2026.

### The 7 competitors: quotes
| Competitor | AI | Smart agent / automatic alerts | Other automation / chat |
|---|---|---|---|
| Kones Yad2 | Not found | "Smart agent: you can set up an automatic search by criteria you choose. Every day you'll get an email with new properties that match your requirements." ([about](https://kones2.co.il/about)). On the sign-up page: "An opportunity hunter that updates you as soon as an opportunity arrives" ([register](https://kones2.co.il/register/step1)) | A "Chat with a representative" button on the property page. No sign it is a bot. The AI Yad2 launched ("The Genie") belongs to vehicles, not to Kones Yad2 |
| Kones Online | Not found | An icon with `alt="smart agent"` in the list of subscription benefits ([konesonline.co.il](https://www.konesonline.co.il/Boards/Asset)). No marketing text beyond that | Not found |
| BidSpirit | Not found | Not found on the public pages | "The BidSpirit system can automatically scan the auction house's site and read the catalog from there". "BidSpirit developed virtual sale manager technology". "BidSpirit's advanced analysis tools…" ([product](https://houses.bidspirit.com/ui/product?lang=he)). All aimed at offices, not buyers |
| Kones Israel | Not found | "Get an email of the personal database (smart agent) that you choose in your personal area automatically when new content enters the database". "Alert system: set an email alert…" ([konesisrael.co.il](https://konesisrael.co.il/)) | "Advanced systems and tools" (generic wording) |
| Kones Free | Not found | Only in the UI: an "Agent added successfully" pop-up and a `SmartAgent.js` script ([konesfree.co.il/assets](https://konesfree.co.il/assets)). No marketing text | Not found |
| Kones Plus | Not found | Not found | Not found (Facebook page only) |
| Ifat Tenders | Not found | "Lets subscribers turn on an automatic 'smart agent', delivered to the company's customers in real time" ([ifat.co.il](https://ifat.co.il/product/%D7%9E%D7%A2%D7%A8%D7%9B%D7%AA-%D7%9E%D7%9B%D7%A8%D7%96%D7%99%D7%9D/)) | Mobile app |

### More sites found in search
- **Patish** ([patish.co.il](https://patish.co.il/)): "An AI agent that finds receivership vehicle tenders, and bids for you". "Rates every opportunity with a price range and confidence level". "Trained on thousands of real deals from the Israeli market". "Running today in a closed pilot with selected dealerships". **Vehicles only, not real estate**, but it is exactly our pattern: scan, score, a price range with a confidence level, and alerts.
- **WizBid** ([wizbid.co.il/features](https://wizbid.co.il/features)): "WizBid AI: a real-estate analyst available 24/7. An AI agent connected to all the data that can also read whole tender booklets and answer about them". There are also "smart alerts", WhatsApp and an MCP connection to Claude. **ILA tenders and lotteries, not receivership**, but it is a potential competitor for the same investor audience.
- **Kones Info** ([kones.info](https://www.kones.info/signup-pricing)): a receivership real-estate competitor that was not on the list. "Smart personal agent", "unlimited alerts", "using technologies and connection to databases". No AI claim. Subscription ₪79 a month or ₪948 a year.
- Context: [ynet](https://www.ynet.co.il/economy/article/sk5mhrfp1x) reports that the ILA uses an "AI system to set land values" based on Tax Authority transactions. So automated valuation is already accepted by a regulator.

### What this means for us
- **"Smart alerts" are not a differentiator.** Everyone offers a "smart agent". The difference is that ours are free, and every alert comes with the minimum price and the estimated market price.
- **Real buyer-facing AI in receivership real estate is still unclaimed.** Automated valuation (Phase 3) and automated ad extraction are an open window. Decide whether to communicate "AI" explicitly, or only the result ("estimated market price").
- **Learn from Patish:** a range and not a point, a visible confidence level, "when there isn't enough data, say so", and risk warnings before acting. This matches our trust guidelines.
- **To watch:** Patish (if it expands to real estate), WizBid (if it adds receivership), and Yad2 (already launching AI for vehicles).

## 9. WizBid as a target model
> 🎯 **Bottom line:** WizBid does for ILA tenders what we want to do for receivership properties. Every item is a structured page and card, next to real transaction prices down to the building level. On top of that there is a news desk written automatically from the data, and AI that shows up at every point in the product: in search, on the card, in the article and in the alert. Checked 12–13/10/2026, public pages only.

### What we saw: facts with links
- **Tender page** ([20250329](https://wizbid.co.il/tenders/20250329)): status, an automatic summary sentence, and dates for publication, closing, committee and booklet. Minimum price ₪1,089,776 and guarantee ₪1,424,000. Buttons: "Follow this tender", a feasibility calculator, ⚖️ compare, Google Maps and Waze. Shows block/parcel, zoning plan and 14 PDF files. At the end, "The tender's local context": apartment prices in the city and more tenders.
- **Tender list** ([tenders](https://wizbid.co.il/tenders)): "10,644 tenders in the database". A quick filter "⏰ Closing this week", a table/cards toggle, sort by publication, closing, units or minimum price, and "CSV export".
- **Transaction prices at every level:** city ([Haifa](https://wizbid.co.il/nadlan/%D7%97%D7%99%D7%A4%D7%94)): "9,754 transactions… at a median price of ₪1,429,627 (₪19,318 per m²)", a monthly trend, breakdown by rooms and by neighborhood. Street ([Allenby](https://wizbid.co.il/nadlan/%D7%97%D7%99%D7%A4%D7%94/rechov/%D7%90%D7%9C%D7%A0%D7%91%D7%99)): price per m² by year and a table of buildings. Building ([Allenby 133](https://wizbid.co.il/nadlan/%D7%97%D7%99%D7%A4%D7%94/rechov/%D7%90%D7%9C%D7%A0%D7%91%D7%99/133)): "43 transactions since 10.10.1999", each with date, rooms, floor, m² and price, "vs. the street median +4.6%", and block/parcel. Block ([gush](https://wizbid.co.il/gush)): 3,530 blocks with market ₪/m².
- **Visualization** ([analytics](https://wizbid.co.il/analytics), [market](https://wizbid.co.il/market), [map](https://wizbid.co.il/map)): KPIs ("144 days on average to closing"), a city-by-year table, and a map with a "₪ market prices" toggle that swaps a layer at the same zoom.
- **Alerts** ([features](https://wizbid.co.il/features), [whats-new](https://wizbid.co.il/whats-new)): "Two kinds of follow: a specific tender, or an area subscription… alerts on status change, date postponement, booklet publication and results, by email and WhatsApp". You can reply "Is it worth it for me?" to an alert and get an analysis. Sign-up in one click, with Google or phone.
- **Trust:** a source next to every data point ("Source: the Tax Authority… with a delay of several months"), median and not average, and a statement that "there may be inaccuracies… verify" ([about](https://wizbid.co.il/about)).

### Real-estate news: mechanism, design and AI
- ✅ **What it is:** "data-driven real-estate news desk (Hebrew, updated daily)". And further: "The news desk is not a press-release feed. Every article is computed by joining datasets that are published separately" ([llms.txt](https://wizbid.co.il/llms.txt)). The sources it joins: ILA tenders down to the bid level, "discounted apartment" lotteries, and actual sales.
- ✅ **Who writes:** a byline "WizBid data desk". In the `NewsArticle` schema the author is an Organization, not a person ([example](https://wizbid.co.il/news/haifa-kiryat-haim-meter-vs-apartment-price)). "Every figure is re-derived independently by a second agent against the source data before publication" ([llms.txt](https://wizbid.co.il/llms.txt)). 💭 The articles are probably written by an LLM agent (per [privacy](https://wizbid.co.il/privacy), their agent runs on Vertex AI / Gemini) on top of queries to the database, with a second agent checking the numbers. We saw no sign of human editing.
- ✅ **A fixed structure for every article** ([example](https://wizbid.co.il/news/haifa-kiryat-haim-meter-vs-apartment-price)):
  - A headline with a number and a contrast ("The meter in the west is 38% more expensive, and the apartment there is 225 thousand shekels cheaper"), a summary and a wide image.
  - An opening paragraph full of numbers, then a bold "**Bottom line:**". Per llms.txt this paragraph is "written to be quoted verbatim".
  - Subheadings with a gold bar, and a data table with a navy header.
  - "What it means for you" by persona: buyer, investor, seller, urban-renewal follower.
  - "How it was measured" (the panel, the filtering and the method), "Further reading" with links to tools on the site, tags, and external "Sources" (e.g. Ice).
- ✅ **Topics:** the menu categories are tenders, lotteries, the real-estate market, economy and finance, business and developers, urban renewal, data and analysis, general, and guides ([news](https://wizbid.co.il/news)). Of the last 27 articles in the [RSS](https://wizbid.co.il/rss.xml): tenders 16, data and analysis 5, lotteries 4, real-estate market 2. Sample headlines: "In Kafr Qasim the land for 397 apartments was offered for under 5 million shekels, and no developer bid", "Closing in eight days: the land for 1,234 apartments in Ma'ale Adumim".
- ✅ **Pace:** the sitemap has 86 news articles, from 28/07/2026 to 11/10/2026, so about one article a day. Per the RSS, most articles go out around 15:15–15:20 Israel time. Blog guides go out at 02:01 at night, almost every night. 💭 Fixed times like these suggest scheduled, automated publishing.
- ✅ **Images are AI-generated:** all 4 article images we checked are marked in metadata (IPTC) as `trainedAlgorithmicMedia`, with the credit "Made with Google AI". All are 1376×768. The style is realistic news photography: landscapes, plots, streets and a desk.
- ✅ **SEO and distribution:** a [news-sitemap](https://wizbid.co.il/news-sitemap.xml) for Google News (articles from the last 48 hours), RSS, `NewsArticle` and `BreadcrumbList` schema, sharing on WhatsApp, X and Facebook, and llms.txt asking AI assistants to cite the article link. Every article links to tools (price map, calculator), and tender pages link back to articles ("📰 Continue reading on WizBid").
- ✅ **The news page** ([news](https://wizbid.co.il/news)):
  - At the top: "Israel's real-estate news" with the date and RSS, and category tabs below.
  - A live navy data bar: active tenders, closing today, updated today, housing units and towns, with a link "to the full market index".
  - A red "Breaking" ticker with dates.
  - A lead article with a large image, a category tag, a bold headline and a summary. On the side: a numbered "Most viewed 🔥", and a "📬 Real-time alerts" box with a WhatsApp button.
  - A grid of 4 cards per row: a wide image, a navy category tag on the image, a bold headline over two or three lines, and "date • WizBid data desk". Then sections by category, with "To the section page".
- ✅ **AI inside the article:** at the end of every article there is a blue block: "🔎 Want to keep exploring the topic? This article was written from WizBid's live data, and our smart agent can continue from there". Buttons: "Continue the research on WhatsApp", "🤖 Ask WizBid AI on the site", "All tenders" and "Price map".
- 💭 **Why it looks good:**
  - A tight palette: navy, white, yellow-gold as accent and red only for urgency.
  - One font (Rubik), and images in the same style and ratio across all articles.
  - Headlines with a concrete number and a contrast.
  - Live data at the top of the page, which gives the feel of a real news desk.
  - A fixed template for every article, so everything looks consistent.
- **What we take for receivership:**
  - 💭 **An automated data desk on top of our database.** For example "X receivership properties opened this week in Haifa", "The minimum price vs. the neighborhood's transaction median", "Closing in 3 days: …". Every article with a "Bottom line", "How it was measured", source and date.
  - **A second agent that checks every number** against the database before publishing, and scheduled publishing.
  - **Links both ways:** every article links to the property pages and to alert sign-up, and property and city pages link back to articles. Plus a news-sitemap and `NewsArticle` schema.
  - **Images:** generated images are OK only for general atmosphere, and must be labeled as such. Never generate "a photo of the property", because for a receivership property that is misleading. A map or an icon is better.
  - **Don't publish the names of debtors or private property owners.** WizBid limits itself the same way ([llms.txt](https://wizbid.co.il/llms.txt)).

### Cards and AI in the experience
- ✅ **"Recently published" tender card** ([home](https://wizbid.co.il/)): a soft border and rounded corners. At the top a yellow status tag ("Waiting to open") and an ID ("#20260212"). Then the tender number in large bold, location ("Jerusalem • Pisgat Ze'ev"), a gray type and zoning line, and two key numbers in two columns (closing, units). At the bottom a collapsible "Show compounds ▾" button.
- ✅ **"Closing this week" card:** a compact horizontal carousel. At the top "6 days left" in red, then number, location and type, and at the bottom the minimum price in bold navy.
- ✅ **Lottery card:** the title is a location with a pin icon, then "Lottery 2751 • Contractor", and a details line ("65 apartments • lottery 22.07.2026").
- ✅ **The main card on a tender page** ([20250329](https://wizbid.co.il/tenders/20250329)):
  - A Google map with the plots marked, next to the title and status tag ("Discussed in committee"), and an automatic summary sentence.
  - Dates in small cards. A closing date that has passed is shown struck through and in red.
  - 4 number cards: units, minimum price, guarantee and online submission.
  - A yellow primary CTA "🔔 Follow this tender", next to "Feasibility calculator" and "⚖️ Compare".
  - A soft lock: amounts hidden as •••••••, with "🔒 Show amount" and "All 12 bids, free with sign-up".
- ✅ **AI at every point:**
  - **Home:** a central box "Ask any question about real estate in Israel…" with a gold "Ask the AI" button, and ready chips ("I won the lottery, what now?", "Tenders closing this week", "Apartment prices in Be'er Sheva"). The same box is also search: "A city name, 'gush' and its number, or a tender number open their page directly". Above it a tag "New · WizBid AI with maps, charts and files".
  - **A floating ✨ button** on every page ("Open the AI real-estate analyst").
  - **Tender page:** "FAQ about the tender" built from the data, and "Ask AI about this tender" with buttons for ChatGPT, Claude, Gemini and Perplexity ("Open a chat about ILA tenders in ChatGPT").
  - **A WhatsApp block on the home page:** "No forms: the account opens by phone number, 10 questions a day". You can send voice messages and documents and get charts and maps. There is also a QR code.
  - **Alerts:** replying "Is it worth it for me?" to an alert returns an analysis ([whats-new](https://wizbid.co.il/whats-new)).
- 💭 **Why it works:** the AI is not a separate screen but an entry from everywhere (search, card, article, alert), and there is always a real data point next to it. The cards are short: tag, title, location, two numbers and one action.
- **What we take for our property card:**
  - A status and urgency tag, a city + street title, and a prominent minimum price.
  - Two numbers: date and m². When there is a valuation, also "vs. market %".
  - A yellow "Follow" button.
  - "Ask about this property" and FAQs built from the ad.
  - On the home page: one box for search and questions.

### What we copy
1. **Transaction history on the property page,** like their building page: all transactions at the same address or parcel, the median for the street and neighborhood, and "the property vs. the street median". This is Phase 5 on the roadmap (closing-price history), with source details in section 10.
2. **The item page structure:** status, an automatic summary sentence, dates, 2–3 key numbers, action buttons (follow, compare, navigate, calendar), and at the end "local context" with links to the city, neighborhood and similar properties.
3. **Cards and AI that show up at every point,** as described above.
4. **An automated, data-driven news desk,** as described above.
5. **Two kinds of alerts:** following a specific property (postponement, cancellation) and an area subscription. Start with email, WhatsApp later.
6. **Programmatic SEO:** pages for city, neighborhood, street and block, and "closing this week". This fits Phase 2.
7. **A powerful list:** a table/cards toggle, sortable columns, quick date ranges, and a database count ("X properties in the database").
8. **Transparency about the source** next to every number: median, delay and update date.

### What we adapt for receivership
- **AI booklet analysis:** for us, AI that reads the receiver's ad or the sale terms and extracts guarantee, viewing times, AS-IS and court approval, and also enables "Ask about this property". Our extraction is already based on Claude Vision.
- **Model:** the core stays open and free. That is our edge over ₪199–259 walls. A Pro tier on their pattern could be considered: an AI quota, CSV and more follows.
- **Feasibility calculator:** for us, "minimum price + purchase tax + renovation vs. market price", with a range and not a point.

### Data needed
- **Block/parcel/sub-parcel** for every property, extracted from the ad. Competitors' ads already include it, see section 6.
- **A `transactions` table** and matching to the property, as detailed in section 10 (and Phase 5 on the roadmap). That is also where `closing_price` lives, once the transaction is published.
- **Geocoding** of `address`, for a map and "similar properties".
- **Appraisal:** only if it appears in the ad or the document. Don't make it up.

### Screens and features to build (in order)
1. Property card v2 (tag, minimum price, two numbers, "Follow") and a search-and-ask box on the home page.
2. Property page v2 with an "Transactions at the address and in the area" block (Phases 3 and 5 on the roadmap).
3. Following a property, with an alert on postponement or cancellation.
4. City and neighborhood pages: active properties and transaction median.
5. An automated news desk with a news-sitemap.
6. An analytics dashboard: properties by area, days to closing, and the ratio between minimum and market.
7. "Ask about this property" AI and WhatsApp follows (after the bot channel decision).

## 10. Sources for transaction data and closing prices (Tax Authority), moved from the roadmap
**Timing:** this is Phase 5, the last on the roadmap. The Tax Authority publishes transactions 1–2+ months late (WizBid: "transactions are published by the Authority with a delay of several months"), so this starts only after a large database of closed properties has built up.

**Goal:** show, for every receivership property, the prices of transactions that actually closed at the same address/parcel and in the area, and after the auction also the property's own sale price, once the transaction is published. This pattern already exists at WizBid, for example [Allenby 133, Haifa](https://wizbid.co.il/nadlan/%D7%97%D7%99%D7%A4%D7%94/rechov/%D7%90%D7%9C%D7%A0%D7%91%D7%99/133): "all reported sale transactions at the address… 43 transactions since 10.10.1999", including block/parcel, with the note "Source: the Tax Authority. Transactions are published by the Authority with a delay of several months".

**Sources checked (12/10/2026):**
- **The Tax Authority real-estate information database** ([gov.il](https://www.gov.il/he/service/real_estate_information)): the official source, free, search by place or block/parcel. At the end of September 2026 an identification requirement was added (ID number + user code) ([Klika](https://klikatnadlan.co.il/taxdealsdblogin/), [Globes](https://www.globes.co.il/news/article.aspx?did=1001557987)). The head of the Authority said on 6/10 that this is an "interim stage" and that the policy decision will be made in the coming weeks ([TheMarker](https://www.themarker.com/realestate/2026-10-06/ty-article/.premium/000001a1-1095-d371-a1fd-3adf9e340000)). **No official API.** Do not scrape this database: access is behind identification.
- **The government real-estate site** ([nadlan.gov.il](https://www.nadlan.gov.il/)): open without identification, search by address, block/parcel and neighborhood. No documented public API. The community uses unofficial internal endpoints ([example](https://stackoverflow.com/questions/47252724/i-try-to-scrape-a-website-and-i-keep-getting-404-error)). Per [a check by Gersaot LaAm](https://www.z-g.co.il/haplilist/real-estate-deals-open), the data is partial compared to the Tax Authority database: in 7 of 10 parcels there were missing transactions, and the amounts were not always the same.
- **[data.gov.il](http://data.gov.il):** I searched the catalog API ("transactions", "nadlan", "real estate") and found no sales transaction dataset.
- **The Survey of Israel GovMap API** ([docs](https://api.govmap.gov.il/docs/standalone/get-layer-features-by-location)): an official API that needs a token for a registered user, and the token is tied to a domain. WizBid's terms ([terms](https://wizbid.co.il/terms)) say its transaction data is "Tax Authority data as made available to the public by the Survey of Israel". Need to check whether the transactions layer is available through the API and what the terms are for commercial display.
- **Gersaot LaAm** ([over.org.il](https://www.over.org.il/projects/deals), [API](https://www.over.org.il/api)): an open copy of 3.84 million transactions from 1998 to mid-September 2026. The API is public with no key: `/api/deals/search` by `gush`, `helka` and `sub_parcel`, and `/api/deals/parcel/<gush>/<helka>`. I tested it: gush 10814 helka 24 in Haifa returned 53 transactions with addresses, the same transactions WizBid shows. **Limits:** no updates since the block. I found no explicit license. Addresses come from cross-referencing and exist only for some parcels. The rows are not cleaned (one row can be a whole building, so use the median).
- **Meida LaAm** ([odata.org.il](https://www.odata.org.il/he/dataset/nadlan)): about a million transactions as CSV, big cities only, Creative Commons Attribution license, updated May 2025. Good only as a backup or for testing.

**What we need:**
- **Transaction fields:** date, reported value, nature of the transaction, portion sold, area, rooms, floor (if available), year built, town, block, parcel, sub-parcel, address.
- **Matching:** first by block+parcel+sub-parcel from the ad, then block+parcel, and as a fallback by normalized address or a radius around a point (geocoding). Each match stores a type and a confidence score. The property's own closing price: a transaction on the same sub-parcel after `auction_at`. It will only appear after a few months.
- **Legal and terms of use:** the Tax Authority relies on section 105(a) of the Real Estate Taxation Law and on Amendment 13 to the Privacy Protection Law ([per TheMarker, quoted here](https://www.z-g.co.il/haplilist/real-estate-deals-open)). Don't scrape systems that need identification. Don't copy data from WizBid: its terms forbid systematic collection and building a "competing product". Before launch, get a lawyer's opinion and the terms of use of the chosen source (GovMap or Gersaot LaAm). Show only data that does not identify the parties to the transaction.
- **Initial recommendation:** a prototype on the Gersaot LaAm archive (history up to 9/2026), and in parallel request a GovMap token and follow the Tax Authority's decision. Don't launch without a source that keeps updating.

**Schema additions:**
- **`properties`:** `gush`, `helka`, `sub_helka` (text), `lat`, `lng`, `closing_price`, `closing_date`, `closing_source` (receiver / reported transaction).
- **A new `transactions` table:** `source`, `source_row_id`, `settlement_code`, `settlement`, `gush`, `helka`, `sub_helka`, `deal_date`, `deal_amount`, `declared_amount`, `deal_nature`, `portion`, `area_sqm`, `rooms`, `floor`, `year_built`, `address`, `price_per_sqm_normalized`, `first_seen`, `fetched_at`. Unique on `source` + `source_row_id`.
- **A `property_transactions` table:** `property_id`, `transaction_id`, `match_type`, `confidence`, `is_closing_sale`.
- Area aggregates (median per m² by city, neighborhood and year). These also feed the Phase 3 valuation.

## 11. Methodology notes
- WizBid: about 25 public pages checked on 12/10/2026, including HTTP headers and the CSP, robots.txt, the sitemap and llms.txt, without signing up. The site has no FAQ (404). The MCP returns 401 without login and was not tested.
- Only public pages were checked, without signing up or logging in.
- On Kones Yad2, Kones Free and Kones Israel, the full property page content is locked to subscribers, so the description of the locked part is based on what the site itself advertises (columns, features).
- BidSpirit is a JavaScript app. The home page was checked rendered in a browser, and property pages through content indexed in search.
- Kones Plus: only the public Facebook page was checked. Ifat: product pages were checked, and there is no public board.
