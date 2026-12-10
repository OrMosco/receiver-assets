# Receivership Properties Site: Project Docs

These docs were exported from Or Moscovitz's Notion workspace on 20/10/2026 and translated from Hebrew to English. Notion was the original home of these documents. From now on, this folder is the source of truth.

The site collects every property put up for sale by a court-appointed receiver (*kones nekhasim*) in one place. Listings are ingested automatically by bots, and each property will get a value estimate based on comparable sales.

## Current status (as of 19/10/2026)

**Top goal:** get the site live with **correct** receivership property data.

### Latest decisions (19/10/2026)
- **Phase 1 exit gate:** move on to the next phase after **one full consecutive month** of property review with a working site, **regardless of how many properties there are**. Accuracy metrics are tracked, but they are not a gate. (This replaces the earlier proposed gate of 3 batches / 30 properties / 100% required fields / 95% of all fields.)
- **Auction date and block/parcel (gush/helka):** must be shown if they appear in the source. If missing, they **do not block** publishing.
- **Original ad (image/text) is stored for internal review only.** It is never shown on the site. It is used to check fields in the approval queue and to measure accuracy. This reverses the earlier decision not to store the ad image. The public site still shows extracted facts only.
- **Every reviewer correction is logged** (field, old value, new value). This is the basis for accuracy metrics.
- **First email to a receiver's lawyer** asks only for missing property details. It does **not** pitch the service.

### Priorities (set 19/10/2026)
1. **Priority 1: accurate data intake**, including reading newspaper ads (photos run through the existing Vision script, scanning the digital newspaper, and a manual approval queue). See [property-intake-and-data-accuracy.md](property-intake-and-data-accuracy.md) and [development-plan.md](development-plan.md).
2. **Priority 2: emailing the receiver's lawyer** through a dedicated agent. The spam law is a risk and needs a lawyer's review. See [lawyer-outreach-agent.md](lawyer-outreach-agent.md) (draft).
3. **Deferred:** email alerts to buyers.

### Where things stand
- **Database:** PostgreSQL schema on Supabase (migrations 001–009 are live). This includes the properties, receivers, areas, subscribers, preferences and alerts tables, RLS, a daily `pg_cron` archive job, and 21 passing tests.
- **Web:** design system with the Heebo font (PR #6), and a new product-style property card (PR #8). All PRs (#1–#8) are merged, and none are open (checked 19/10).
- **Data:** 14 properties from the Israel Hayom 16/10/2026 clipping were ingested and set to active. The site shows 15 active properties, but one of them is the demo seed (Florentin).
- **Not done yet:** no Vercel project, no CI, no review process, and no admin screen. The Collec bot and the Vision script live outside this repo.
- **Next:** the development plan from 19/10 (DB guardrails, private ad storage, review checks, admin RPCs, admin queue UI, auction lifecycle, Vercel, go-live). The "one consecutive month" clock starts at go-live.

### Update (26/10/2026)
- **Admin app, version 1: original ads.** A separate Next.js app in `admin/` with email one-time-code login for the `admin_users` allowlist. Upload newspaper photos, PDFs, links, or text into the private `ad-sources` bucket, and link each ad to the listings it contains. Migration `015_ad_sources`. See [admin/README.md](../admin/README.md). Not live until migration 015 is applied, Supabase Auth is configured, and a Vercel project is created.
- CI now runs the database tests against a Postgres container.

### Update (10/11/2026)
- **Repo vs. production:** [repo-status.md](repo-status.md) lists every migration, what is known to run on the live database, and what lives outside the repo. `npm run migrate:status` checks a database read-only.
- **Alert signup:** migration 020 replaces direct anon inserts with `subscribe_to_alerts()`: email + cities + consent, double opt-in, unsubscribe. No email is sent yet. Build plan: [alerts-plan.md](alerts-plan.md).
- **Analytics:** Vercel Web Analytics for page views, and migration 021 for per-listing events (views, contact clicks, document opens). See [analytics.md](analytics.md).

## Index

| File | Contents |
|---|---|
| [agent-architecture.md](agent-architecture.md) | Agent architecture decided on 29/10/2026 (Hebrew): Collec, בובו, Personal Fronti, שלום, CPO, and Or. The property pipeline, infra, and planned chatbot and map |
| [smart-agent-product-spec.md](smart-agent-product-spec.md) | Smart agent product spec (Hebrew, draft 26/11/2026): problem, personas, user jobs, chat UX, sources & source cards, rules, phased scope (v1/v2/v3/admin), evaluation, and open product decisions |
| [smart-agent-technical-prd.md](smart-agent-technical-prd.md) | **Smart agent technical PRD** (Hebrew, draft 01/12/2026, main technical doc): AI SDK 7 two-stage design (planner + deterministic validator → tool evidence → writer without tools + post-check), tool catalog with zod schemas, migrations 028/029/030, RAG ingestion and redaction, security, prompts, citations and UI contract, model routing and cost cap, eval in CI, milestones, and open questions for Or |
| [smart-agent-spec.md](smart-agent-spec.md) | Smart agent technical draft (Hebrew, 25/11/2026). **Superseded** by the technical PRD; kept for history |
| [knowledge-base.md](knowledge-base.md) | Domain knowledge base for the smart agent (Hebrew, draft 25/11/2026): receivership concepts, reading appraisals, comparable sales rules, red flags, checklist, and house rules |
| [photo-extraction.md](photo-extraction.md) | Technical design (Hebrew, draft 29/10/2026): property photos from law-firm replies (direct images and appraisal/tender PDFs). Bobo extracts and classifies by hand for now; Gemini on the AI Gateway free tier (`PHOTO_VISION_MODEL`) later. Or's approval queue, publishing to `property-images`, migration 017 (written, not applied), cost |
| [document-processing-protocol.md](document-processing-protocol.md) | Protocol for the bots (Hebrew, 8/11/2026): from a law firm's reply to data on the property page. Roles (Shalom, Bobo), document types, ingest and extraction commands, field-by-field extraction rules, what may be published, post-publish checks, failure handling, per-document checklist |
| [appraisal-facts.md](appraisal-facts.md) | Design (8/11/2026): structured facts from appraisals and tender documents. Typed columns plus `checks` and `extras` jsonb lists, one model (Claude Opus 5.5) extracts and publishes automatically, no admin step, public view, property page sections. Migration 019 (written and tested, not applied). All 3 steps built; extraction not yet run on a real document |
| [regions.md](regions.md) | Regions and municipalities PostGIS model, static map GeoJSON files, and migration 026 (Hebrew, 25/11/2026) |
| [repo-status.md](repo-status.md) | What is in the repo vs. what runs in production, per migration (Hebrew, 10/11/2026). Start here |
| [user-accounts.md](user-accounts.md) | Website accounts (Hebrew, 12/11/2026): Google or email-code sign-in, account alerts, synced favorites, property follows, migration 025, and the one-time Supabase and Google setup |
| [alerts-plan.md](alerts-plan.md) | Email alerts by city: what is built (signup, migration 020) and the build plan for sending (Hebrew, 10/11/2026) |
| [analytics.md](analytics.md) | Vercel Web Analytics and first-party per-listing events, migration 021 (Hebrew, 10/11/2026) |
| [roadmap.md](roadmap.md) | Vision, 6-phase roadmap, progress updates (11/10, 17/10), open decisions per phase |
| [property-intake-and-data-accuracy.md](property-intake-and-data-accuracy.md) | Priority 1 spec: sources, fields, checks, approval queue, accuracy, exit gate (decisions of 19/10) |
| [development-plan.md](development-plan.md) | CTO technical plan (19/10): findings, architecture, phased PR list, risks, open questions |
| [property-collection-and-management.md](property-collection-and-management.md) | Collection → checks → approval → lifecycle flow, statuses, admin screen (draft, 17/10) |
| [lawyer-outreach-agent.md](lawyer-outreach-agent.md) | Priority 2 spec (draft): outreach agent to receivers' lawyers |
| [property-cards-spec.md](property-cards-spec.md) | Spec for the listings feed and the property card (13/10) |
| [market-research.md](market-research.md) | Market and competitor research, UX conclusions, design guidelines, WizBid as a model, transaction data sources |
| [design-system.md](design-system.md) | Historical (Notion export, 26/10/2026): font options and the Heebo decision. Superseded by [`web/DESIGN.md`](../web/DESIGN.md) |
| [sources/israel-hayom-2026-10-16.md](sources/israel-hayom-2026-10-16.md) | First batch: 14 receivership listings from Israel Hayom, 16/10/2026 |
| [sources/manual-tracking-database.md](sources/manual-tracking-database.md) | The older manual Notion tracking database (12 records) |

## Notes on the export
- Legend used across the docs: 📄 = taken from an existing document. 💭 = a proposal or inference that is still waiting for a decision. ✅ = a decision, with its date.
- Internal Notion links have been replaced with links between these files.
- The older Notion task "Build a site for a receiver" (in Or's personal task list, created by 05/07/2026) had no content. Its properties were: status Open, priority High, category Personal, note "freelance project". It is recorded here only, and has no separate file.
- People and bots mentioned: **Or** (owner and sole approver), **Bobo** (the CTO bot), **Personal Fronti** (the frontend agent), **Collec** (the collection bot). The 29/10/2026 architecture, including **שלום** and **CPO**, is in [agent-architecture.md](agent-architecture.md).
