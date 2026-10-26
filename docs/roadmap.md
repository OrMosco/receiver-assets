# Receivership Properties Site: Initial Roadmap

> The site gathers every property put up for sale by a receiver. Ingestion and publishing are automated with bots, and every property gets a value estimate based on comparable sales. The existing data store is the [manual tracking database](sources/manual-tracking-database.md).

## Priority update (19/10/2026)

> 🎯 **Top goal: get the site live with correct receivership property data.**

Development plan (Bobo): [development-plan.md](development-plan.md)

1. **Priority 1: accurate data intake.** This includes reading newspaper ads: ad photos go through the existing Vision script, the digital newspaper is scanned, and there is a manual approval queue. Spec: [property-intake-and-data-accuracy.md](property-intake-and-data-accuracy.md).
   - ✅ **Phase 1 exit gate (decided 19/10):** move to the next phase after one full consecutive month of property review with a working site, regardless of the number of properties.
2. **Priority 2: emailing the receiver's lawyer** through a dedicated agent (the receiver outreach bot: 4 steps, a dedicated domain, limited send rate). The spam law is a risk and needs a lawyer to review it. Spec (draft): [lawyer-outreach-agent.md](lawyer-outreach-agent.md).
3. **Deferred:** email alerts to buyers.

## Vision and goals
- **Buyers and investors:** a feed of new properties, filtering by area, type and price, and alerts.
- **Valuation:** an estimated price for every property, based on comparable sales in the area.
- **Service for receivers (lawyers):** paid agents that run the property's marketing for the receiver's office.

Sources: photos of newspaper ads (there is an existing extraction script using Claude Vision) and automatic scanning of a digital newspaper.

## Roadmap

| Phase | Time (estimate) | Scope | Gate |
|---|---|---|---|
| **1. MVP: ingestion and publishing** | Weeks 1–6 | Ingestion and extraction bots, approval queue, card feed and property page, receiver outreach bot | Stable extraction with no corrections. *Superseded 19/10 by: one full consecutive month of review with a working site.* |
| **2. Audience and subscriptions** | Months 2–3 | SEO for every property, alerts by area, sign-up and subscriptions | First organic traffic |
| **3. Valuation** | Months 3–4 | Comparable sales in the area, estimated price per property, range and confidence level | Estimates pass a sanity check |
| **4. Service for receivers** | Months 4–6 | Agents that market the property, a management dashboard for the law office, commission or retainer model | — |
| **5. Closing-price history** | After phase 4, only once a large database has built up | Match receivership properties to the sales reported to the Tax Authority by block/parcel/sub-parcel (address as a fallback): actual closing price, transaction history per address/building, and area median. **Why last:** transactions are published 1–2+ months late, so a property's closing price shows up long after the auction. It is only worth doing once many properties have closed. | A large database of closed properties + a legally approved data source + a reasonable match rate on a sample |
| **6. AI chat over the data** (optional, to be evaluated) | Not scheduled | A chat that answers free-form questions about the properties and transactions in the database, like "WizBid AI": "What closed this week in Haifa?", "What is the minimum price vs. the area median?" | Decide after phases 3 and 5, based on demand and cost |

## Phase details

### Phase 1: MVP, ingestion and publishing
Automatic ingestion of receivership ads (newspaper photos and digital newspaper scanning), AI extraction, approval queue, card feed and property page, and the receiver outreach bot. Feed and card spec: [property-cards-spec.md](property-cards-spec.md). The collection, review and approval process and the admin screen (draft for approval): [property-collection-and-management.md](property-collection-and-management.md).

#### Architecture

```mermaid
flowchart LR
  A["Newspaper photo bot"] --> C["AI extraction - Vision"]
  B["Digital newspaper scanner"] --> C
  C --> D["Address normalization and dedup"]
  D --> E["Manual approval queue"]
  E --> F["Property database"]
  F --> G["Site: feed and property pages"]
  F --> H["Subscriber alerts"]
  F --> I["Valuation"]
  J["Comparable sales"] --> I
  F --> K["Receiver outreach bot"]
```

#### Receiver outreach bot
1. Extraction finds the receiver's email in the ad and saves a receiver record.
2. The bot sends a templated email asking for missing details (photos, viewing times, documents). The original plan also included a short paragraph about the service. ✅ *Changed 19/10: the first email asks only for missing details, with no service pitch.*
3. The reply is ingested, Claude extracts data from it, and the update goes through the approval queue.
4. A receiver who replies with interest in the service becomes a CRM lead.

Emails are sent from a dedicated domain (SPF/DKIM), at a limited rate, with replies threaded per property.

#### Progress update: 11/10/2026
- [x] PostgreSQL schema (repo `receiver-assets`, PR #1 merged 16/10). Tables: properties (required fields: law-office email, law office, address, city, property type; valid for 30 days from scan date, with days remaining; archive instead of delete; duplicates blocked), receivers, areas, subscribers, subscriber preferences, alerts.
- [x] Deployed to Supabase: migrations 001–006, sample data, a daily `pg_cron` archive job at 06:15 Israel time, and an alert created automatically when a property becomes active.
- [x] Security (RLS): the public sees only active properties and can subscribe to alerts.
- [x] 21 tests pass.
- [ ] Frontend: handed to Personal Fronti (in progress).
- [x] PR #1 merged 16/10.
- [ ] Scanning and ingesting properties.
- [ ] The site.

#### Progress update: 17/10/2026
- [x] Migration 008: lawyer phone field. A property qualifies with either an email or a phone.
- [x] Migration 009: block (gush), parcel (helka), sub-parcel and room-count fields, plus read-only public access to views.
- [x] PR #6: design system and Heebo fonts.
- [x] PR #8: new product-style property card, showing rooms and block/parcel when they exist.
- [x] 14 properties from Israel Hayom ingested and set to active (15 active on the site). *Per the 19/10 dev plan, the 15th is the demo seed (Florentin).*

#### Open decisions for this phase
- **Rights to newspaper content:** publish the extracted facts, not the ad scan.
- **Extraction accuracy:** manual approval queue in the first phase.
- **Spam law:** an email that presents the service is probably advertising. Either get the wording approved by a lawyer, or offer the service only to those who replied.
- **Bot channel:** Telegram or WhatsApp.

### Phase 2: Audience and subscriptions
SEO for every property, alerts by area, sign-up and subscriptions. Alert sign-up screen spec: section 4.3 of [market-research.md](market-research.md).

### Phase 3: Valuation
Comparable sales in the area, estimated price per property, range and confidence level.

**Open decision:** the source for comparable sales, how to pull it, and how often to refresh it. Source research: section 10 of [market-research.md](market-research.md).

### Phase 4: Service for receivers
Agents that market the property, a management dashboard for the law office, commission or retainer model.

**Open decision:** the agent service model, commission or retainer.

### Phase 5: Closing-price history
**Timing:** the last phase on the roadmap. The Tax Authority publishes transactions 1–2+ months late (WizBid: "transactions are published by the Authority with a delay of several months"), so this starts only after a large database of closed properties has built up.
- **What:** match receivership properties to the sales reported to the Tax Authority by block/parcel/sub-parcel (address as a fallback): actual closing price, transaction history per address/building, and area median.
- **Source (summary):** the Tax Authority database has no API, and since the end of 09/2026 it requires identification. Recommendation: build a prototype on the open archive from "Gersaot LaAm" (over.org.il), and at the same time get a GovMap token and follow the Authority's decision. Don't launch without a source that keeps updating and without a lawyer's opinion.
- **Schema:** `gush`, `helka`, `sub_helka` and closing fields in `properties`, plus `transactions` and `property_transactions` tables.
- **Full details** (sources, fields, matching, legal, schema): section 10 of [market-research.md](market-research.md).

### Phase 6: AI chat over the data (optional, to be evaluated)
- **What:** a free-form chat over our database (properties, minimum prices, transactions), inspired by "WizBid AI", which is connected to all their data and built into the home page, the cards, the articles and WhatsApp. Details: "WizBid as a target model", section 9 of [market-research.md](market-research.md).
- **To evaluate:** real demand, cost per question, free quota (WizBid: 3 questions without sign-up, 10 per day on a free account), and how to stop the AI from making up data (answer only from what is in the database, with a source).
- **Not scheduled.** Decide after phases 3 and 5.

## Related documents
- [market-research.md](market-research.md): market and competitor research (market overview, 7 competitors, comparison table, AI at competitors, WizBid as a target model, transaction data sources), plus UX and design conclusions (per-screen spec and design guidelines).
- [property-cards-spec.md](property-cards-spec.md): spec for the card page and the card component, including the original "property card and countdown" definition.
- [sources/israel-hayom-2026-10-16.md](sources/israel-hayom-2026-10-16.md), [design-system.md](design-system.md), [property-collection-and-management.md](property-collection-and-management.md), [property-intake-and-data-accuracy.md](property-intake-and-data-accuracy.md), [lawyer-outreach-agent.md](lawyer-outreach-agent.md).
