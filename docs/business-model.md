# Business Model (draft for Or's decision)

> **Bottom line:** core listing info stays **open and free**. That is our edge over competitors' ₪199–259 a month walls, and it is what feeds SEO. The MVP is free for buyers. Money comes later from two streams: **(A) a buyer premium tier** for things we add on top of the listing (valuation, AI document analysis, alerts, export, tracking), sold as a monthly subscription; and **(B) a service for receivers / law offices** (Phase 4), priced as a commission or a retainer, offered only once we have traffic to show. Whether to expose the receiver lawyer's email and contact details is **an open point** and is not decided here.

Status: draft, 26/10/2026. Nothing in this page is decided unless it has ✅ and a date. Related: [roadmap.md](roadmap.md), [market-research.md](market-research.md), [property-cards-spec.md](property-cards-spec.md), [lawyer-outreach-agent.md](lawyer-outreach-agent.md), [property-intake-and-data-accuracy.md](property-intake-and-data-accuracy.md).

Legend (same as the rest of these docs): 📄 = a fact taken from an existing document, with a link. ✅ = a decision, with its date. 💭 = a proposal or inference that is waiting for a decision.

## 1. Principle: open core, free for buyers

- 📄 Almost every competitor hides the minimum price, receiver details and the document behind a subscription of ₪199–259 a month ([market-research.md](market-research.md), bottom line).
- 📄 Our planned edge: `min_price`, `auction_at`, `law_firm`, `lawyer_email` and `document_url` visible to everyone, "the most immediate edge over ₪249 a month, and it is also what brings SEO (Phase 2)" ([market-research.md](market-research.md), section 3, item 1). *Note: `lawyer_email` being public is reopened in section 5 below.*
- 📄 "The core stays open and free… A Pro tier on their pattern could be considered: an AI quota, CSV and more follows" ([market-research.md](market-research.md), "What we adapt for receivership").
- 📄 The MVP comparison row lists the model as "Free for buyers" ([market-research.md](market-research.md), section 2).
- 📄 Phase 2 (months 2–3) is "SEO for every property, alerts by area, sign-up and subscriptions"; gate: first organic traffic ([roadmap.md](roadmap.md)).
- 💭 **Proposal:** treat "the listing" as a public good we never paywall: everything that appears in the receiver's ad (address, type, minimum price, deadline, block/parcel, office, document). Charge only for what **we** compute or deliver on top of it.
- 💭 **Proposal:** no payments of any kind before the Phase 1 exit gate (one full consecutive month of review with a working site, ✅ 19/10, [roadmap.md](roadmap.md)). Premium is a Phase 2+ topic.

## 2. Revenue stream A: buyer premium on value-add

### 2.1 Candidate premium features (what they rest on)

| Feature | Depends on | Status in docs |
|---|---|---|
| Valuation vs. transaction data (estimated price, range, confidence; transactions at the address/area) | Phase 3 (valuation), Phase 5 (closing-price history) | 📄 [roadmap.md](roadmap.md); source research in section 10 of [market-research.md](market-research.md). No legally approved transactions source yet. |
| AI document analysis (sale terms: guarantee, viewing times, AS-IS, court approval; "Ask about this property") | Extraction already uses Claude Vision | 📄 [market-research.md](market-research.md), "What we adapt for receivership" |
| Unlimited / WhatsApp alerts | Bot channel decision (Telegram or WhatsApp) | 📄 Open in [roadmap.md](roadmap.md). Email alerts to buyers are deferred (✅ 19/10). |
| Export (CSV/Excel) | — | 📄 Kones Israel offers Excel export; WizBid Pro offers CSV ([market-research.md](market-research.md)) |
| Postponement / cancellation / result tracking ("Follow") | Auction lifecycle; results need Phase 5 data | 📄 [property-cards-spec.md](property-cards-spec.md), [market-research.md](market-research.md) section 9 item 5 |
| AI chat over the data | Phase 6, optional, not scheduled | 📄 [roadmap.md](roadmap.md) |

### 2.2 Proposed free vs. premium split (💭 proposal)

| Free (no sign-up) | Free (sign-up / email only) | Premium (subscription) |
|---|---|---|
| Full listing: address, type, minimum price, deadline + countdown, block/parcel, office, document link | Email alerts by area/type/price, with limits | Valuation range + transactions at the address/area (once Phases 3/5 exist) |
| Filters, search, SEO pages | Follow a few properties (postponement, cancellation, date change) | Unlimited follows and alerts, WhatsApp alerts |
| Small AI quota on a property (e.g. a summary) | Larger AI quota | AI analysis of sale terms, "Ask about this property", higher quota |
| | | Export (CSV/Excel), result tracking history, feasibility calculator |

💭 The free alert and follow quotas copy the WizBid pattern (free account: up to 3 follows; Pro: up to 10 follows; [market-research.md](market-research.md)). The exact numbers are for Or to set.

### 2.3 Subscription vs. tokens (💭 proposal, per Or's direction)

- **Primary:** a monthly subscription, with a cheaper annual option. It matches how every comparable in section 4 charges, and buyers already understand it.
- **Tokens:** only as an optional add-on for heavy AI actions (e.g. full analysis of a long document, bulk questions), if AI cost per action turns out to be material. Not the main model.
- 📄 Relevant precedent: WizBid sells AI through quotas inside the free/Pro tiers, not tokens; its annual plan cannot be cancelled mid-term ([market-research.md](market-research.md)).

### 2.4 Price-point options (💭 proposal, anchored to section 4)

| Option | Monthly | Annual | Anchor / rationale |
|---|---|---|---|
| A. Low entry | ₪79 | ~₪790 (≈10 months) | Matches Kones Info (₪79/month). Positions us as the cheapest *and* the only one with an open core. |
| B. Mid | ₪149 | ~₪990–1,490 | Between Kones Info and the ₪199–259 walls; ₪149 also matches Kones Israel's half-yearly figure. |
| C. Market rate | ₪199 | ₪990 | Matches WizBid Pro (₪199/month or ₪990/year) and Kones Israel's monthly price. Justified only once valuation exists. |

💭 Inference: because our free tier already gives what competitors charge ₪249 for, premium is competing on *extra* value, not access. That argues for starting at A or B and moving up only after valuation (Phase 3) is live. The annual figures in the table are proposals, not sourced numbers.

## 3. Revenue stream B: receivers / law offices (Phase 4)

📄 Facts:
- Phase 4 (months 4–6): agents that market the property, a management dashboard for the law office, "commission or retainer model"; the model is an open decision ([roadmap.md](roadmap.md)).
- ✅ 19/10: the first email to a lawyer asks only for missing details and does not pitch the service ([roadmap.md](roadmap.md), [lawyer-outreach-agent.md](lawyer-outreach-agent.md)). The current emails do not offer the service and there is no CRM for interested replies yet ([lawyer-outreach-agent.md](lawyer-outreach-agent.md)).
- BidSpirit is already a tool used by receivers' offices themselves: tenders and online bidding, about 300 firms, about 50 properties a month, free for buyers, "auction house fee: 0%". Listed as a direct competitor for Phase 4 ([market-research.md](market-research.md)).

💭 Proposal: **don't sell to law offices until we can show traffic** (views, follows, contact clicks per property, per office). That data is the sales pitch, so it should be tracked from go-live.

### Options (💭)

| Model | How it works | For | Against |
|---|---|---|---|
| Commission | A % of the sale price, or a success fee per sold property | Aligned with outcome; easy yes for the office (no upfront cost) | Attribution is hard (did the buyer come from us?); sale closes months later; may raise regulatory questions about brokerage-like fees — needs a lawyer's view; competes head-on with BidSpirit's 0% framing |
| Retainer / monthly fee | Fixed monthly fee per office for marketing agents + dashboard | Predictable revenue; simple to bill; no attribution fights | Needs proven traffic first; small offices with few properties may not pay |
| Per-property fee | Fixed fee per promoted / marketed property | Simple; scales with volume; easy to trial | Lumpy revenue; offices compare it to free listing on our own site |
| Hybrid | Low retainer + small success fee | Balances risk | More complex to explain and track |

💭 Inference on BidSpirit: it owns the *bidding* workflow for offices. A safer position for us is *demand generation* (buyers, SEO, alerts) that can sit next to BidSpirit, rather than a competing bidding tool.

## 4. Comparable pricing (sourced only)

All figures below are from [market-research.md](market-research.md) (checked 11–12/10/2026, public pages only) and the matching Notion [competitor research](https://app.notion.com/p/3f695605d8b88175a2c2e30172337fd7). Nothing else is added.

| Competitor | Price (as documented) | Trial / notes | Source |
|---|---|---|---|
| Kones Yad2 | ₪249/month | 7-day trial; alerts for subscribers only | [kones2.co.il](https://kones2.co.il/), [market-research.md](market-research.md) §1 |
| Kones Online | ₪249/month | 14-day trial | [konesonline.co.il](https://www.konesonline.co.il/Boards/Asset), [market-research.md](market-research.md) §1 |
| Kones Free | ₪259/month | 7-day trial | [konesfree.co.il](https://konesfree.co.il/), [market-research.md](market-research.md) §1 |
| Kones Israel | ₪199/month (instead of 219); ₪149 half-yearly; ₪89 yearly (₪89–199/month in the comparison table) | 3-day trial, PayPal | [konesisrael.co.il](https://konesisrael.co.il/), [market-research.md](market-research.md) §1–2 |
| Kones Info | ₪79/month or ₪948/year | "unlimited alerts", no AI claim | [kones.info](https://www.kones.info/signup-pricing), [market-research.md](market-research.md) |
| WizBid (target model, not a direct competitor) | Free tier; Pro ₪199/month (launch price) or ₪990/year (₪83/month) | No sign-up: 3 AI questions; free account: 10/day, up to 3 follows; Pro: up to 10 follows, CSV; annual not cancellable mid-term | [wizbid.co.il/subscribe](https://wizbid.co.il/subscribe), [market-research.md](market-research.md) §9 |
| BidSpirit | Free for buyers; "auction house fee: 0%" | Sign-up places a ₪2,000 credit hold as a deposit | [houses.bidspirit.com](https://houses.bidspirit.com/ui/home?lang=he), [market-research.md](market-research.md) §1 |

Verified 26/10/2026 against [market-research.md](market-research.md) and the Notion competitor page: all figures match. The Kones Israel "₪89 yearly" / "₪149 half-yearly" wording is copied as written; the docs do not say whether it is a per-month price on a yearly plan.

## 5. OPEN POINT: exposing receiver / lawyer contact details

**Not decided.** Today the specs lean toward open: `lawyer_email` is public on the property, and the primary CTA is a `mailto:` "Contact the office" ([property-cards-spec.md](property-cards-spec.md), [market-research.md](market-research.md) §3–4). But the cards spec already lists this as open: "Contact the office: direct `mailto:`, or a form through us that records leads for Phase 4?" ([property-cards-spec.md](property-cards-spec.md), open questions).

📄 Relevant facts:
- Competitors mostly lock receiver details: Kones Yad2 locked; Kones Israel and Kones Free subscribers only; Kones Online and BidSpirit show them ([market-research.md](market-research.md) §2).
- The receiver's own email and phone (`receivers` table) are not public; `lawyer_email` on the property is ([property-cards-spec.md](property-cards-spec.md)).
- ✅ 19/10: the first outreach email asks only for missing property details, no service pitch ([lawyer-outreach-agent.md](lawyer-outreach-agent.md)). First batch sent 25/10/2026: 22 emails, 26 properties.
- Spam-law (§30A) review is pending; the templates have not had a lawyer's review ([lawyer-outreach-agent.md](lawyer-outreach-agent.md), [roadmap.md](roadmap.md)).
- The contact details come from ads published in the newspaper; we publish extracted facts, not the ad scan ([roadmap.md](roadmap.md)).
- WizBid puts corporate contact details in Pro only, and does not publish private individuals ([market-research.md](market-research.md) §9).

### Options (💭 analysis)

| | (a) Fully open | (b) Behind free sign-up | (c) Premium only | (d) Contact form through us |
|---|---|---|---|---|
| SEO | Best: full content indexable | Good: page indexable, contact hidden | Good, same as (b) | Good: page indexable |
| Buyer trust / differentiation | Strongest vs. locked competitors; fits "open core" | Mild friction; still "free" | Contradicts the open-core principle; looks like the ₪249 walls | Feels like a service; some buyers prefer to email directly |
| Lead capture (Phase 4 value) | None: we can't prove we sent the buyer | Some: we know who viewed contacts | Some, but low volume | Highest: every inquiry is logged per property/office — the exact proof Phase 4 needs |
| Lawyer relationships | Neutral; offices published it anyway, but may get more unfiltered mail | Neutral | Offices may dislike us selling access to their details | Positive if we forward well-formed inquiries; negative if we look like a middleman |
| Privacy / spam-law exposure | Low for us (we only display); scraping of emails by third parties | Low; adds a user-data store (sign-up) | Same as (b) | Higher: we process buyer data and send mail to lawyers on their behalf — needs the pending legal review |
| Data quality | Wrong email = buyer bounces, no visibility | Same as (a) | Same as (a) | We see bounces and can fix records; also a channel for corrections |
| Build cost | Already in the spec (`mailto:`) | Needs auth | Needs auth + payments | Needs a form, mail sending, logging |

💭 A combination is possible, e.g. (d) as the primary button with the email still visible, or (a) now and (d) added in Phase 4. Listed for Or's decision, not recommended here.

## 6. Decisions for Or

1. Confirm the principle: everything from the receiver's ad stays free and public forever; premium covers only what we compute or deliver on top.
2. Confirm: no payments before the Phase 1 exit gate; premium is a Phase 2+ topic.
3. Free vs. premium split (section 2.2): accept, or move items (especially WhatsApp alerts and AI summary) between tiers.
4. Pricing model: monthly subscription as primary, annual option, tokens only as an add-on for heavy AI — yes/no.
5. Starting price option: A (₪79), B (₪149) or C (₪199), and whether to wait for valuation before charging at all.
6. Free quotas: number of follows and alerts on a free account, and the free AI quota.
7. Phase 4 model: commission, retainer, per-property, or hybrid — and the traffic threshold that triggers selling to offices.
8. What to track from go-live as proof for Phase 4 (views, follows, contact clicks per office).
9. Positioning vs. BidSpirit: complement (demand generation) or compete (bidding tooling).
10. **Open point (section 5):** how to expose receiver/lawyer contact details — (a) open, (b) free sign-up, (c) premium, (d) contact form through us, or a combination. Probably wait for the spam-law / lawyer review before choosing (d).
11. Whether the commission option needs a lawyer's view (brokerage-like fees) before it is offered.

## Sources
- Repo docs: [roadmap.md](roadmap.md), [market-research.md](market-research.md), [property-cards-spec.md](property-cards-spec.md), [lawyer-outreach-agent.md](lawyer-outreach-agent.md), [property-intake-and-data-accuracy.md](property-intake-and-data-accuracy.md).
- Notion: [competitor research](https://app.notion.com/p/3f695605d8b88175a2c2e30172337fd7), [ingestion spec](https://app.notion.com/p/3fe95605d8b88188920fd15042b11260), [lawyer outreach draft](https://app.notion.com/p/3fe95605d8b881b4a590f31c9669d440).
