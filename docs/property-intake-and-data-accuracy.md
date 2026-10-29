# Spec: Property Intake and Data Accuracy

**Decisions (19/10/2026):**
- ✅ Auction date and block/parcel must be shown if they appear in the source. If missing, they do not block publishing.
- ✅ The original ad (image/text) is stored for internal review only and is never shown on the site. It is used to check fields in the approval queue and to measure accuracy.
- ✅ Phase 1 exit gate: move to the next phase after one full consecutive month of property review with a working site, regardless of the number of properties.

> **Product spec, Priority 1** (per the [roadmap](roadmap.md) of 19/10/2026). No code, no stack and no database design here.
> **Legend:** 📄 = from an existing document. 💭 proposal = a new proposal waiting for Or's decision. Numbers marked 💭 are proposals, not data.

Technical plan for this spec: [development-plan.md](development-plan.md).

## 1. Goal
- Get the site live with **correct** receivership data. Every property shown on the site has been checked and matches the original ad. 📄 [roadmap](roadmap.md)
- No property goes live without Or's approval. 📄 [property-collection-and-management.md](property-collection-and-management.md)

### Success criteria
- ✅ Decided 19/10: the Phase 1 exit gate is one full consecutive month of property review with a working site, regardless of the number of properties (see section 8).
- 💭 Proposal: zero active properties on the site with a wrong or missing required field (weekly sample check).
- 💭 Proposal: zero active duplicates on the site.
- 💭 Proposal: zero active properties whose auction date has passed without being marked closed.
- Accuracy metrics (section 7) are for tracking only, not a gate.

## 2. Sources
📄 From the [roadmap](roadmap.md) and [property-collection-and-management.md](property-collection-and-management.md):
- **Photos of newspaper ads:** clippings or photos that Or sends, which go through the existing extraction script (Vision). The first batch was 14 ads from Israel Hayom, 16/10/2026 ([sources/israel-hayom-2026-10-16.md](sources/israel-hayom-2026-10-16.md)).
- **Automatic scanning of a digital newspaper.**
- **Web collection** by the Collec bot.
- ✅ Decided 19/10: **store the original ad image/text for internal review only** (never shown on the site), to check fields in the approval queue and to measure accuracy. This reverses the earlier decision not to store the ad image. What the public sees is still factual data only. On the other hand, the competitor research lists "publication date and ad source" as a gap. See the open questions about source and publication date.

## 3. Fields to capture
Field sources: 📄 the required fields in the roadmap (11/10 and 17/10 updates) and in the collection doc; 📄 section 6 "Data model gaps" in [market-research.md](market-research.md); 📄 the fields in the [manual tracking database](sources/manual-tracking-database.md).

| Field | Required / optional | Defined in | Notes |
|---|---|---|---|
| Address (street and number) | Required | 📄 Roadmap, collection doc; "Address" in the manual DB | The manual DB also has descriptions like "Hof HaTkhelet" with no number |
| City | Required | 📄 Roadmap, collection doc | Must map to an area |
| Property type | Required | 📄 Roadmap, collection doc | Apartment, land, unit, etc. |
| Law office / receiver name | Required | 📄 Roadmap; "Lawyer" in the manual DB; competitor research ("the receiver's lawyer name, not just the office") | A placeholder value (like "same receivers" in the manual DB) does not count |
| Lawyer email or lawyer phone | Required (at least one) | 📄 Migration 008 in the roadmap; "Email" in the manual DB | The email is the basis for the outreach agent (Priority 2) |
| Minimum price | Optional | 📄 "Minimum amount" in the manual DB; competitor research | Not in every ad. 💭 Proposal: "not stated", not 0 |
| Auction date / submission deadline | Optional, but must be shown if in the source | 📄 "Auction date" in the manual DB; `auction_at` in the collection doc | Include the time if given. ✅ Decided 19/10: shown if it is in the source; does not block publishing if missing |
| Block / parcel / sub-parcel | Optional, but must be shown if in the source | 📄 Migration 009; competitor research section 6 ("essential for checking rights") | Include the sub-parcel if there is one. A property can span several parcels (e.g. Emil Zola 12 in the manual DB). ✅ Decided 19/10: shown if it is in the source; does not block publishing if missing |
| Number of rooms | Optional | 📄 Migration 009; competitor research | |
| Floor | Optional | 📄 Competitor research section 6 | |
| Area / size | Optional | 📄 "Size" in the manual DB | Free text in the manual DB. 💭 Proposal: a number in m² plus a note |
| Neighborhood | Optional | 📄 Competitor research; `areas` in the collection doc | |
| Viewing times | Optional | 📄 Competitor research section 6 | Can be several |
| Guarantee / deposit check (amount or %) | Optional | 📄 Competitor research section 6 | |
| Type of proceeding | Optional | 📄 Competitor research: receivership / trust / estate / partition, and whether there is a bidding round | |
| Document from the lawyer | Optional | 📄 "Document from the lawyer" in the manual DB; `document_url` | Not the newspaper scan (rights question still open) |
| Photos | Optional | 📄 Competitor research; collection doc | 📄 Never AI-generated. Photos of the surroundings are labeled "for illustration" |
| Ad publication date | Optional | 📄 Competitor research section 6 | 💭 Proposal: needed for the "date passed" check and for duplicates |
| Scan date | Automatic | 📄 Roadmap (30-day validity from scan date) | |

- 📄 Fields in the manual DB that do not belong to intake: "Market comparison", "Average price per m²", "Recommended bid" (Phase 3, valuation), and "Status" with outreach values ("waiting to send", "email sent", "reply received"), which belong to the outreach agent (Priority 2).

## 4. Correctness rules and checks
📄 The six checks from [property-collection-and-management.md](property-collection-and-management.md), plus 💭 proposals:

| Check | Source | If it fails |
|---|---|---|
| Missing required fields (address, city, type, law office, email or phone) | 📄 | To the review queue with "Missing required field: …" |
| Email format and Israeli phone format | 📄 | To the review queue |
| Auction date has passed (Israel time) | 📄 | To the review queue. Example: the manual DB has a record with auction date 01/01/2026, probably a placeholder |
| City not mapped to an area | 📄 | To the review queue |
| Possible duplicate (same normalized address) | 📄 | To the review queue with a link to the existing record. Real example: "Yitzhak Elhanan 18, Tel Aviv" appears twice in the manual DB |
| Law office missing or a placeholder | 📄 | To the review queue. Example: "same receivers" in the manual DB |
| Minimum price is 0 or unreasonable | 💭 Proposal | "Suspicious price" flag. The manual DB has a record with minimum amount 0 |
| Duplicate by block/parcel/sub-parcel | 💭 Proposal | Duplicate flag even when the address is written differently |
| Viewing times after the auction date | 💭 Proposal | "Date conflict" flag |
| A field the extraction is unsure about | 💭 Proposal | See section 6 |

## 5. Manual approval queue
📄 The flow from [property-collection-and-management.md](property-collection-and-management.md): collection → automatic checks → Or's approval → active / not relevant → closed / archived. Records are never deleted.

### What the reviewer sees
- 📄 Tabs: new / pending review / active, with a count on each.
- 📄 Table: address, city, type, law office, minimum price, auction date, days left, and check flags as tags.
- 📄 An edit panel for all fields; approve / reject / archive; bulk approve only for rows with no flags; side-by-side duplicate merge.
- ✅ Decided 19/10: **the original ad (image/text) is shown next to the extracted fields** in the approval queue, so each field can be checked against the source. Internal only, never shown on the site.
- 💭 Proposal: highlight fields the extraction marked as unsure.
- ✅ Decided 19/10 (as part of accuracy measurement): log every reviewer correction (which field, what it was, what it became), together with storing the original ad. This is the basis for the accuracy measurement in section 7.

## 6. Uncertain extraction
- 💭 Proposal: each extracted field has a confidence level: sure / unsure / not found.
- 💭 Proposal: "not found" is different from "empty". A field that is not in the ad is not filled in with a guess or with 0.
- 💭 Proposal: an "unsure" required field sends the record to the review queue with the flag "Uncertain extraction: field …".
- 💭 Proposal: unreadable text, a cut-off ad, or several properties in one ad get a flag, not a silent partial extraction.
- 💭 Proposal: if the current extraction does not return a confidence level, start with a simple rule: every field the reviewer corrected counts as an error.

## 7. Accuracy metrics
✅ Decided 19/10: storing the original ad and logging reviewer corrections make it possible to measure accuracy (for internal review). The metrics below are **for tracking only**, not a gate (see section 8).
- **Field-level accuracy (tracking):** of all required fields extracted in the period, the % the reviewer did not change.
- **Property-level accuracy (tracking):** the % of properties approved with no corrections.
- **Coverage (tracking):** the % of ads in the source that were ingested (not missed). Needs a manual count on a sample.
- Measured separately for each source (newspaper photos / digital newspaper / web).

## 8. Phase 1 exit gate
> ✅ **Decided 19/10:** move to the next phase after **one full consecutive month** of property review with a working site, **regardless of the number of properties.**

- The accuracy metrics from section 7 (field/property accuracy, coverage) stay **for tracking only**, not a gate.
- (Replaced: the earlier proposed thresholds of 3 batches / 30 properties / 100% required fields / 95% of all fields.)
- Passing the gate opens the discussion of "auto-publish" (📄 an open decision in the collection doc). It does not turn it on automatically.

## 9. Edge cases
- 📄 An ad with no date, then a later ad with a date for the same address → two records, merged at approval.
- 📄 Archiving 30 days after the scan can archive a property before its auction.
- 💭 One ad with several properties or several parcels (like Emil Zola 12 in the manual DB).
- 💭 An auction that was postponed, cancelled, or re-published with a lower minimum price (📄 an open question in the competitor research).
- 💭 The same property in several newspapers, or in a newspaper and on a website.
- 💭 Minimum price "by offers" / no amount.
- 💭 Partial address (only block/parcel or an area, like "Hof HaTkhelet").
- 💭 Common OCR errors: similar-looking digits, abbreviated street names, Hebrew-calendar dates.
- 💭 A receiver that appears under different names (an office vs. an individual lawyer).

## 10. Open questions for Or
- [ ] 📄 **Rights to newspaper content:** the current direction is to publish extracted facts, not the ad scan. Needs final approval (maybe from a lawyer).
- [x] **Store the original ad for internal review only** (not for publishing)? ✅ Decided 19/10: store the original ad image/text for internal review only (not shown on the site), to check fields in the approval queue and to measure accuracy.
- [ ] **Source and publication date:** store them (a gap in the competitor research) or not (an earlier decision)?
- [x] Which fields are required for publishing, and are auction date and block/parcel required? ✅ Decided 19/10: auction date and block/parcel must be shown if they are in the source; they do not block publishing if missing.
- [ ] 📄 Block/parcel, viewing times and guarantee: do they go into the MVP?
- [x] Approve the exit-gate thresholds (section 8). ✅ Decided 19/10: move to the next phase after one full consecutive month of property review with a working site, regardless of the number of properties. Accuracy metrics are for tracking only.
- [ ] 📄 Auto-publish when all checks pass: yes or no?
- [ ] 📄 Who else besides Or can approve?
- [ ] 📄 Duplicates with no date: always merge manually, or update automatically?
- [ ] 📄 Archive by scan date or by auction date?
- [ ] What to do with the 12 records in the manual DB (including the duplicate Yitzhak Elhanan 18): run them through the process, or keep them as an archive?
