# Property Collection and Management

> 📝 **Draft for approval. Nothing gets built until Or approves.** This document defines how new properties are collected, checked and moved to the live site, and specifies a simple admin screen. Written on 17/10/2026, after migration 008. Part of the [roadmap](roadmap.md) (Phase 1, approval queue).
>
> *Later decisions (19/10) in [property-intake-and-data-accuracy.md](property-intake-and-data-accuracy.md) update this draft. In particular, the original ad **is** now stored for internal review, and the technical design is in [development-plan.md](development-plan.md).*

## Goal
- **One clear process** from the moment `Collec` finds an ad until the property appears on the site, and then until it is closed or archived.
- **No property goes live without Or's approval.** No auto-publishing in the first version.
- **Automatic checks** that filter out incomplete or suspicious records up front, so approval is fast.
- **A simple admin screen** to approve, reject, edit and merge duplicates.

### Current state (17/10/2026)
- The `properties` table in Supabase Postgres has 16 records: 13 new, 1 pending review, 1 active and 1 closed.
- The first batch: 14 ads from an Israel Hayom clipping from 16/10/2026 ([sources/israel-hayom-2026-10-16.md](sources/israel-hayom-2026-10-16.md)), all ingested as new.
- **There is no review process and no admin screen yet.**

## Flow
| Step | Who | What happens | Status at the end |
|---|---|---|---|
| **1. Collection** | The `Collec` bot | Collects ads from the web and from newspaper clippings Or sends, and writes through the Supabase REST API (`service-role` key), as an `upsert` by `dedup_key` | New (`new`) |
| **2. Automatic checks** | The `Collec` bot, at insert time (later maybe a DB function) | Checks required fields, format, date, area and duplicates (details below) | Passed: stays new and is marked "ready for approval". Failed: pending review (`pending_approval`) with a reason |
| **3. Human approval** | Or, in the admin screen | Approve, reject, edit fields or merge duplicates | Active (`active`) or not relevant (`not_relevant`) |
| **4. Lifecycle** | Or / `pg_cron` | After the auction the property is closed. A daily `pg_cron` job archives it 30 days after `scanned_at` | Closed (`closed`) and/or archived (`is_archived`) |

```mermaid
flowchart TD
  A["Collec: collect from the web and newspaper clippings"] --> B["Insert as new<br>upsert by dedup_key"]
  B --> C{"Automatic checks"}
  C -- "passed" --> D["new + ready for approval"]
  C -- "problem found" --> E["pending_approval + reason"]
  D --> F{"Or's approval"}
  E --> F
  F -- "edit / merge" --> F
  F -- "approve" --> G["active: shown on the site"]
  F -- "reject" --> H["not_relevant"]
  G -- "after the auction" --> I["closed"]
  G -- "30 days from scan" --> J["is_archived = true"]
```

## Automatic checks
The `Collec` bot runs the checks at insert time. Later they can move into a DB function, so they apply to every source.

| Check | What is checked | If it fails |
|---|---|---|
| Required fields | There is an `address`, `city`, `property_type`, `law_firm`, and at least one of `lawyer_email` / `lawyer_phone` (migration 008) | Pending review, "Missing required field: …" |
| Contact format | Valid email, valid Israeli phone | Pending review, "Invalid email/phone" |
| Auction date | If there is an `auction_at`, it is in the future (Israel time) | Pending review, "Auction date has passed" |
| Area mapping | The city maps to a record in `areas` (city, and optionally neighborhood) | Pending review, "City not mapped to an area" |
| Possible duplicate | The same normalized address already exists, with or without a date | Pending review, "Possible duplicate" + a link to the existing record |
| Law office | `law_firm` is missing or only a placeholder (e.g. "unknown") | Pending review, "Law office missing" |

- **A record that passes all checks** stays new and is marked "ready for approval". A record with a problem moves to pending review, with the list of reasons.
- **Where to store the reasons:** proposal to add a `review_flags` field (a list of codes) and `review_notes` (free text). "Ready for approval" = new with no flags. Open decision.
- **Duplicates with no date:** an ad with no date gets a `dedup_key` by address only, so a later ad with a date for the same address creates a second record. The duplicate check flags this case, and the merge happens at approval.

## Statuses and transitions
The statuses (`property_status`): new (`new`), pending review (`pending_approval`), active (`active`), closed (`closed`), not relevant (`not_relevant`). The public site shows only active records that are not archived (RLS). Records are never deleted.

| From | To | Who | When |
|---|---|---|---|
| None (new record) | New | The `Collec` bot | On every insert, always as new |
| New | Pending review | The `Collec` bot (automatic checks) | When one or more checks failed |
| New / pending review | Active | Or only | After review and editing in the admin screen |
| New / pending review | Not relevant | Or only | Rejection, or a duplicate merged into another record |
| Active | Closed | Or (in the first version) | After the auction (`days_to_auction` reaches zero) |
| Closed | Archived (`is_archived`) | Daily `pg_cron` job | The night after the listing is closed |

- **Note:** until migration 024 (16/11/2026) the job also archived every listing 30 days after `scanned_at`, so listings whose auction was still open disappeared from the site. Since 024 the job archives closed listings only. An active listing stays on the site until it is closed, and a listing whose auction date has passed shows the "date passed" badge. `expires_at` and `days_left` are still in the schema but hide nothing.
- **Auto-publishing later (optional):** a record that passed all checks moves straight to active. Only after Or decides.

## Admin screen
**First version (MVP):** one protected page, behind Supabase Auth, for Or only. Built by Bobo (the CTO bot) on the backend and Personal Fronti on the UI.
- **Review queue in tabs:** new / pending review / active, with a count on each tab.
- **Table:** address, city, type, law office, minimum price, auction date, days left, and check flags as colored tags.
- **Side edit panel:** all fields (required and optional), including area, receiver, document and photos.
- **Buttons:** approve (to active), reject (to not relevant), archive.
- **Bulk approve:** select several rows and approve them at once. Allowed only for rows with no flags.
- **Duplicate alert + merge:** shows the existing record next to the new one. Or picks which fields stay, and the other record moves to not relevant (it is not deleted).
- **Document link:** opens `document_url` (the lawyer's sale document) in a new tab.
- **Photos:** never AI-generated. A photo of the surroundings or the area must be labeled "for illustration".

## Permissions and security
- **Login:** Supabase Auth. Only a user with the `admin` role (Or) can enter the admin screen.
- **Writes from the screen:** need an authenticated user with the `admin` role, and an RLS policy that lets them update `properties`. There is no delete policy, only archiving through `is_archived`.
- **`service-role` key:** only on Collec's server side. **Never in the browser**, and not in the admin screen code.
- **The public:** no change. Sees only active and not archived.
- **To check:** that Collec's `upsert` on an existing record does not reset it to new and does not overwrite Or's edits.
- **Not stored:** the source/newspaper and the ad image, per Or's decision. *Superseded 19/10: the original ad image/text is now stored for internal review only. See [property-intake-and-data-accuracy.md](property-intake-and-data-accuracy.md).*

## Open decisions for Or
- [ ] Auto-publishing: yes or no, when all checks pass? (Recommendation for the first version: no.)
- [ ] Add the `review_flags` and `review_notes` fields?
- [ ] Duplicates with no date: merge by hand every time, or should an ad with a date update the record without a date automatically?
- [ ] Who else besides Or can approve?

## Next steps
- [ ] DB migration (Bobo): `admin` role, an RLS update policy, and the review fields (`review_flags`, `review_notes`) if approved.
- [ ] Check rules in `Collec` (Bobo): the six checks from the table, and moving to pending review with a reason.
- [ ] Admin page (Personal Fronti): queue, table, edit panel, approve/reject/archive, bulk approve and merge.
- [ ] Run the 13 existing new records through the new process.
