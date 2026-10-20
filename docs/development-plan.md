# Development Plan: Property Intake and Launch

> **Technical plan for** [property-intake-and-data-accuracy.md](property-intake-and-data-accuracy.md). Written by the CTO bot (Bobo) on 19/10/2026. It is based on a read-only check of the repo (`main` at `fb4108d`), Vercel and the Notion docs. No code was written, no PRs were opened, and the DB was not changed.
> Every merge, migration run, deployment and change to production data waits for Or's explicit approval.
> **Size legend:** S = up to one agent working day · M = one to three days · L = more than three days.

## 1. Findings from the check

### PR status
| PR | Actual state | Conclusion |
|---|---|---|
| #1: Postgres schema and RLS | **Merged to `main` on 16/10** (commit `bd5a27c`). Includes migrations 001–007 and the web app (from PR 2, which was merged into its branch) | Not open and not blocking. All its work is in `main`. The "PR 1 open, waiting to merge" note in the 11/10 roadmap update is no longer correct |
| #4: Agent personas | **Merged to `main` on 17/10**, not a draft. 10 files, only `.cursor/agents` and `AGENTS.md` | Not going stale and not blocking. Does not touch code or migrations |
| All others (2, 3, 5–8) | Merged. PR 3 was merged into PR 1's branch after PR 1 had already merged, but its commit was confirmed to be in `main` | **There are no open PRs in the repo right now** |

### Infrastructure state
- There is no Vercel project for the site. The team has 6 projects, none of them for this site. Both Vercel connections point to the same team.
- There is no CI in the repo (no `.github` folder). Tests (`npm test`) run only by hand, against a separate test project.
- The Collec code and the Vision script are not in the repo ("Listings are collected elsewhere").

### Critical findings that shape the plan
1. **Column leak:** migration 006 grants `anon` SELECT on the whole `properties` table. Any internal column added there (flags, approver, ad text, confidence) would be public for active properties. So all internal data goes into separate tables.
2. **Supabase default grants:** a new table or view in `public` automatically gets grants for `anon` and `authenticated` (see the note in 009). Every new migration must enable RLS, revoke the grants, and include a test.
3. **Ingestion overwrites approvals:** Collec sends an upsert with `status=new` by `dedup_key`. Re-scanning an active property would set it back to `new` (it would disappear from the site) and overwrite Or's edits. Nothing in the DB prevents this today.
4. **`service_role` key held by an external bot:** Collec bypasses RLS and can write anything, including `status=active`. "No publishing without approval" is not enforced at the DB level today.
5. **Demo data in production:** per the README, the seed (an apartment in Florentin plus 3 more properties, lawyers with `example.com` addresses, and 3 subscribers) was run on the live project. "15 active" = 14 real ones plus the fake Florentin one.
6. **Fallback to mock:** if the Supabase env vars are missing, the site shows mock properties with no error. In production this would show wrong data.
7. **Archiving before the auction:** `expires_at` is a computed column (scan date + 30 days), and the archive function uses it. Any property whose auction is more than 30 days away will disappear before the auction.
8. **Buyer alerts:** the trigger from 005 creates pending `alerts` on every move to active, and the `/alerts` page collects personal details, but nothing is sent (alerts are deferred).

## 2. Architecture principles
- **Internal data kept separately:** ad source, extraction, flags, log and corrections live in tables with no `anon` grants, and with RLS that allows reads only for the admin and the service. `properties` keeps only fields that may be published.
- **Writes only through functions:** Collec writes through an Edge Function and an `ingest_listing` function. Or writes through admin functions (RPC) with his own session. **No `service_role` in Vercel or in the web code.**
- **Enforcement in the DB:** moving to `active` is possible only through `approve_property`. A record that has already been reviewed (active, closed or not relevant) is protected from ingestion writes.
- **Event log:** every action (ingest, re-scan, edit, approve, reject, merge, close, archive) is saved with who did it and when. This is the basis for accuracy metrics and for recording who approved what and when.
- **Migration numbers assigned up front:** so agents can work in parallel without conflicts, migration numbers are fixed in advance (010–017) and merged in order.

## 3. Phase overview
| Phase | What | Main owner | Parallelism |
|---|---|---|---|
| 0. Cleanup and decisions | Clean demo data, CI, answers to blocking questions | CTO + Or | Immediately, in parallel with everything |
| 1. DB infrastructure | Admin, log, approval enforcement, ad source, checks, approval actions | CTO | 1.1 first. 1.2 and 1.3 in parallel. 1.4 after them |
| 2. Secure ingestion path | `ingest_listing`, Edge Function, Collec migration, backfill | CTO | In parallel with phase 3, after 1.3 |
| 3. Admin screen and approval queue | Login, queue, review screen with the ad, bulk approve and merge | Personal Fronti (login and data layer: CTO) | UI starts on mock already in phase 1 |
| 4. Lifecycle and launch | Auto-close after auction, web hardening, Vercel and domain | CTO | 4.2 any time. 4.1 after 1.1 |
| 5. Measurement and exit gate | Accuracy metrics, coverage, tracking the consecutive month, uptime monitoring | CTO + Personal Fronti | After 1.4, in parallel with launch |
| 6. Prep for Priority 2 | Only dependencies for the outreach agent, no PRs (spec still a draft) | — | — |

**Critical path to launch:** 1.1 → 1.2 + 1.3 → 1.4 → 3.1 + 3.1b → 3.3 → 4.3 → 4.4. The "consecutive month" clock starts at launch (4.4).

**Launch is possible before Collec moves to the new path (2.3):** the guards in 1.1 already stop Collec from publishing or overwriting reviewed records. Until the move is done, re-scanning an active property will fail with an error instead of overwriting silently.

## 4. Phase 0: Cleanup and decisions
| ID | Title | Owner | Scope | Migration | Depends on | Size |
|---|---|---|---|---|---|---|
| 0.1 | Clean seed data out of production | CTO | Data script that marks the 4 seed properties as not relevant and archived (no deletes), and handles the fake lawyers and subscribers. Includes a guard that stops the seed from running on the live project | None, data script only. Running it needs approval | — | S |
| 0.2 | Add CI for web and migrations | CTO | GitHub Actions: lint, typecheck and build for web, and `npm test` against the test project (secret `TEST_DATABASE_URL`) | None | — | S |
| 0.3 | Read-only production checks | CTO | Confirm `pg_cron` is enabled and the archive job is scheduled, and that Auth is enabled on the project. Not a PR | None | — | S |

## 5. Phase 1: DB infrastructure (CTO)
| ID | Title | Scope | Migration | Depends on | Size |
|---|---|---|---|---|---|
| 1.1 | Admin allowlist, audit log and activation guard | `admin_users` table (user and email, closed list), `is_admin()` function, `property_events` table (event type, actor: admin, Collec or system, time, details). A trigger that blocks moving to `active` (and inserting as `active`) except through the approval function. A trigger that protects reviewed records from ingestion. Revoke default grants to `anon` and `authenticated`. Tests | `010_admin_audit` | — | M |
| 1.2 | Store original ads privately | Private bucket `ad-sources` (not public, type and size limits). Read only for admin via `is_admin`, write only for service. `source_documents` table: source type (newspaper photo, digital newspaper, web, manual DB, email from lawyer), newspaper name, publication date, page, bucket path, link and sha256. `property_sources` table: property, document, ad text, crop area in the clipping, raw extraction output, per-field confidence (sure / unsure / not found, with a quote from the source) and extractor version. The property link can be empty, for an ad that was not ingested | `011_ad_sources` | 1.1 | M |
| 1.3 | Review checks and flags | `property_review` table: flags, notes, duplicate candidates and review time. `compute_review_flags` function with the 6 checks from the spec, plus the proposals: price 0 or suspicious, duplicate by block/parcel/sub-parcel, viewing time after the auction, unsure required field, and an ad with several properties. A broad address match key (abbreviations like "Rehov" and "Sderot", city-name variants), used only to find candidates, without changing the existing `dedup_key` | `012_review_checks` | 1.1 (the confidence from 1.2 is added in an update, can be done in parallel) | M |
| 1.4 | Admin review RPCs | `approve_property` checks admin, required fields, that the auction has not passed and that flags were cleared. Moves to active and records who approved and when. `reject_property` moves to not relevant with a reason. `update_property_fields` updates and records every correction in `property_field_corrections` (field, extracted value, previous value, new value, who and when), then re-runs the checks. `merge_properties` keeps one record, moves the sources, and closes the other as not relevant. `archive_property`. `bulk_approve` only for rows with no flags. A view `admin_review_queue` (`security_invoker`, admin only) | `013_admin_rpcs` | 1.1, 1.2, 1.3 | L |

## 6. Phase 2: Secure ingestion path (CTO)
| ID | Title | Scope | Migration | Depends on | Size |
|---|---|---|---|---|---|
| 2.1 | Ingest RPC with validation and dedup | `ingest_listing(payload)` as SECURITY DEFINER, execute granted to service only. Type and format validation. **Required fields are enforced at publishing, not at ingestion:** the required-field constraints become a CHECK that applies only to active and closed, so an incomplete ad enters the queue as pending review with "Missing required field". An ad with no address is saved as an unlinked source. On re-scan: no status change and no overwrite; add a source row and flag "source changed" with the diff. A `last_seen_at` column (so `scanned_at` and record validity do not move). **Duplicate gap:** an ad with no date and an ad with a date for the same address, or the same block/parcel, get a flag and a link. Auto-merge only if Or decides so | `014_ingest_rpc` | 1.1–1.3 | L |
| 2.2 | Supabase Edge Function for Collec | An ingest endpoint with a dedicated token for Collec (a secret in Supabase, not `service_role`). Input schema validation, a signed link to upload the ad to the private bucket, duplicate document detection by sha256, one clipping with several ads, rate limiting, and structured logs. Deploying needs approval | None | 1.2, 2.1 | M |
| 2.3 | Switch Collec to the ingest endpoint | In the Collec code (outside the repo): send through the Edge Function, upload the photo or text, per-field confidence from Vision, and the newspaper name and publication date. Then revoke Collec's current key and replace it | None | 2.2, and knowing where the Collec code lives | M |
| 2.4 | Backfill sources for existing listings | Link the Israel Hayom 16/10 clipping to the 14 properties, run the checks, and put them through a retroactive review. The 12 records from the manual DB go through `ingest_listing` according to Or's decision. Running it needs approval | None, data script only | 1.2, 1.3, 2.1 | S |
| 2.5 | Optional listing fields (if decided) | Floor, viewing times, guarantee (amount or %), type of proceeding, a price note ("by offers" instead of 0), and a `property_parcels` table for a property with several parcels. Only after a decision in section 10 of the spec | `015_optional_fields` | 2.1 | M |
| 2.6 | Show the extra fields on the card and property page (Personal Fronti) | Shown only if in the source, including several parcels | None | 2.5 | S |

## 7. Phase 3: Admin screen and approval queue
| ID | Title | Owner | Scope | Depends on | Size |
|---|---|---|---|---|---|
| 3.1 | Admin auth with Supabase Auth | CTO | Cookie session with `@supabase/ssr`. Login at `/admin/login` with a one-time code or an email link. Server-side protection for `/admin/*` and an `is_admin` check. noindex. In Supabase settings: block self sign-up, redirect URLs, and SMTP if needed | 1.1 | M |
| 3.1b | Admin data layer | CTO | A server-side `AdminRepository` class that wraps the 1.4 functions, creates signed links to the ad with Or's session, and includes a mock version so Fronti can start early | 1.4 (the mock is available from phase 1) | S/M |
| 3.2 | Review queue list | Personal Fronti | Tabs new / pending review / active / unlinked sources, with a count on each. A table with the fields from the spec, flags as tags, and filters by source and date | 3.1, 3.1b | M |
| 3.3 | Review detail: original ad beside fields | Personal Fronti | The ad image or text (signed link, zoom, crop highlight) next to an edit form for all fields. Highlights "unsure" and "not found", shows changes from a re-scan, and has approve, edit, reject and archive buttons. Messages in Hebrew | 3.1b, 1.2 | L |
| 3.4 | Bulk approve and duplicate merge | Personal Fronti | Bulk approve only for rows with no flags. Side-by-side merge of two records, choosing per field | 3.2 | M |

## 8. Phase 4: Lifecycle and launch (CTO)
| ID | Title | Scope | Migration | Depends on | Size |
|---|---|---|---|---|---|
| 4.1 | Auto-close after auction | `close_past_auctions`: an active property whose auction date has passed (Israel time, by the rule to be decided) moves to closed and is logged. Change to the archive function: a property with a future auction is not archived by scan date. A property with no date stays on 30 days from scan, unless decided otherwise. A "date passed" flag for pending ones. Update the `pg_cron` schedule (a DB job change, needs approval). Caution: the archive job is scheduled in UTC, and winter time starts on 25/10 | `016_auction_lifecycle` | 1.1 | M |
| 4.2 | Production hardening for web | No fallback to mock in production: error if env vars are missing. robots and noindex for `/admin`, security headers, error pages, and env var docs. A decision on `/alerts`: hide or keep. Personal Fronti reviews the code | None | — | S/M |
| 4.3 | Vercel setup (an ops action, not a PR) | A project from the repo with Root Directory `web`, the Next.js preset, Node 20+, production branch `main`. Env vars: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (public values, no `service_role`). Protect preview environments. Site URL and redirect URLs in Supabase Auth. Domain: `vercel.app` to start, or a domain Or picks (buying needs approval) | None | 4.2, and 3.1 for `/admin` | S |
| 4.4 | Go-live checklist | All active properties reviewed in the queue, demo data cleaned, cron jobs confirmed, and a smoke test of the feed, the property page and admin. The "consecutive month" clock starts here | None | 0.1, 1.4, 3.3, 4.1, 4.3 | S |

## 9. Phase 5: Measurement and exit gate
| ID | Title | Owner | Scope | Migration | Depends on | Size |
|---|---|---|---|---|---|---|
| 5.1 | Accuracy and coverage metrics | CTO | Monthly views per source type: field-level accuracy (% of required fields not corrected), property-level accuracy (% of properties approved with no correction), and a `coverage_samples` table for manual coverage counts. A view of daily review activity to track the consecutive month. Admin only | `017_accuracy_metrics` | 1.4 | S/M |
| 5.2 | Metrics screen | Personal Fronti | `/admin/metrics` page: metrics per source, consecutive review days, and site uptime | None | 5.1 | S |
| 5.3 | Uptime monitoring (an ops action) | CTO | External or Vercel uptime check, with an alert to Or | None | 4.3 | S |

## 10. Mapping spec requirements to PRs
| Spec requirement | PRs |
|---|---|
| No property goes live without Or's approval (decision 1) | 1.1 (DB enforcement), 1.4, 3.3 |
| Store the original ad for internal review only (decision 2) | 1.2, 2.2, 2.3, 2.4 |
| The ad is shown next to the fields in the queue | 3.3 |
| Required fields: address, city, type, office, and email or phone (decision 4) | 2.1 (enforced at publishing), 1.4 (checked at approval) |
| Auction date and block/parcel shown if they exist, and not blocking publishing (decision 3) | Already exists (009 and PR 8). 1.4 does not require them. 2.5 and 2.6 for several parcels |
| The 6 automatic checks (section 4) | 1.3, 2.1 |
| Proposed checks: suspicious price, duplicate by block/parcel, date conflict, uncertain extraction | 1.3 |
| Queue: tabs, table, edit panel, approve, reject and archive (section 5) | 1.4, 3.2, 3.3 |
| Bulk approve only with no flags, side-by-side duplicate merge | 1.4, 3.4 |
| Log every reviewer correction | 1.4 (`property_field_corrections`) |
| Per-field confidence, "not found" differs from "empty" (section 6, still a proposal) | 1.2 (schema), 2.3 (extraction output), 3.3 (highlight). If extraction gives no confidence: every correction counts as an error |
| Unreadable ad or several properties: a flag, not a silent partial extraction | 1.3, 2.1, 2.3 |
| Accuracy and coverage metrics for tracking, per source (section 7) | 5.1, 5.2 |
| Exit gate: one consecutive month of review and a working site (decision 5) | 5.1, 5.2, 5.3, starting at 4.4 |
| Zero active properties whose auction date has passed | 4.1 |
| Zero active duplicates | 1.3, 2.1, 3.4 |
| Edge cases: ad with no date then with a date, same property in several sources, postponed auction | 2.1 (link, flag and multiple sources), 4.1 |
| Edge case: archiving 30 days before the auction | 4.1 |
| Edge case: price "by offers", several parcels | 2.5, 2.6 |
| The 12 records in the manual DB and the 14 properties uploaded by hand | 2.4 |
| Site live with correct data (Priority 1) | 0.1, 4.2, 4.3, 4.4 |
| Admin screen access for Or only | 1.1, 3.1 |

## 11. Dependencies for Priority 2 (outreach agent, draft)
- **Approved property:** the agent works only on approved properties whose auction date has not passed (1.4, 4.1).
- **List of missing fields:** derived from the "not found" status in extraction (1.2) and from empty fields. This is what the first email asks for.
- **Receiver record:** the `receivers` table today has a required, unique email, and ingestion does not link to it automatically. A receiver with only a phone is not captured. This needs a schema change and linking in `ingest_listing`.
- **Replies as a source:** the source type "email from lawyer" is already in 1.2. An update from a reply goes through the queue as a suggested update, not as a new property, so the 1.4 queue should be designed to support this too.
- **Outreach status and log:** events in `property_events` can also serve as outreach statuses, or there can be a separate table.
- **Sending domain:** SPF and DKIM. If a site domain is chosen in 4.3, also pick a sending subdomain.

## 12. Technical risks
| Risk | Impact | Mitigation |
|---|---|---|
| Internal columns leaking through the broad `anon` SELECT | Internal data exposed on the site | Separate tables (principle 2). Later, `anon` can be narrowed to a public view |
| Default grants on new tables and views | Unintended read and write access | Revoke grants and enable RLS in every migration, with an automated test (0.2, 1.1) |
| Collec's upsert overwrites status and edits | An active property disappears or shows wrong data | 1.1 right away, then 2.1 and 2.3 |
| `service_role` held by Collec | Bypasses all guards | 2.2, 2.3, then rotate the key |
| Demo data and mock fallback in production | Fake properties on the site | 0.1, 4.2 |
| Weak normalization of Hebrew addresses (abbreviations, city names, "Tel Aviv-Yafo") | Undetected duplicates | Broad match key in 1.3, and block/parcel as a second key |
| Auction with no time, or postponed and re-published with a new date | Early closing or a duplicate property | Closing rule at end of day Israel time (to decide), a link flag in 2.1 |
| NOT NULL constraints block ingesting an incomplete ad | Ads silently disappear | Enforce at publishing (2.1) and unlinked sources |
| The alerts trigger and the `/alerts` page | Alerts pile up, and personal data is collected with no service (privacy) | Decide in 4.2, and disable the trigger until alerts exist |
| Parallel agents and migration numbers | Conflicts | Number in advance and merge in order |
| Single approver | A day with no review could break the "consecutive month" | `admin_users` supports another approver. A clear definition of "consecutive" (question 14) |
| Supabase Auth's built-in email sending is rate-limited | Cannot log in to admin | One-time code, our own SMTP, or Google OAuth |
| No staging environment | Vercel preview runs against production | Preview is read-only with the public key. Admin login only from approved redirect URLs |

## 13. Open questions

### From section 10 of the spec (not yet decided)
1. **Rights to newspaper content:** needs final approval (maybe from a lawyer). Storing internally in a private bucket does not change what is published on the site.
2. **Source and publication date:** my recommendation is to store them internally in `source_documents` (needed for the "date passed" check and for duplicates). Showing them on the site: Or's decision.
3. **Viewing times and guarantee in the MVP?** (Block/parcel already exist and are shown.) This decides whether 2.5 and 2.6 come before launch.
4. **Auto-publish:** per decision 1, not in phase 1. The recommendation is to close this as "no" until the gate is passed.
5. **More approvers:** `admin_users` supports it. Who, if anyone?
6. **Duplicates with no date:** the recommendation is a manual merge with a ready suggestion. Or should an ad with a date update the record without a date automatically?
7. **Archive by scan or by auction:** the recommendation is by auction (4.1), and 30 days from scan for a property with no date.
8. **The 12 records in the manual DB:** the recommendation is to run them through `ingest_listing` into the queue (2.4), including merging the Yitzhak Elhanan 18 duplicate.

### CTO questions
1. **Where are the Collec code and the Vision script, and who changes them?** Can extraction return a per-field confidence, a quote, and the crop area in the clipping? This blocks 2.3.
2. **The 14 properties that are already active:** keep them live and review them retroactively, or move them back to pending until they are reviewed in the queue?
3. **Approval to clean the demo data** (Florentin plus 3 more properties, fake lawyers and subscribers), and what to do with real subscribers, if there are any.
4. **Domain:** which name? Start on `vercel.app`? Buying through Vercel is a paid action.
5. **The `/alerts` page at launch:** buyer alerts are deferred. Hide the sign-up, or keep it with a privacy notice? And disable the alerts trigger in the meantime?
6. **Definition of "consecutive month":** does a day with no new ads count as a review day? What counts as a "working site" (uptime threshold)?
7. **Admin login:** email code, email link, or Google? And which of Or's email addresses goes on the list?
8. **Closing rule:** at the end of the auction day Israel time, or at the auction time? What to do with a postponed auction?
9. **Storing ad photos:** how long are they kept?
10. **The roadmap:** update it to say PR 1 was merged (CPO). I did not change the roadmap.
