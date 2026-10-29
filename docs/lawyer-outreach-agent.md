# Lawyer and receiver outreach agent

How the outreach agent works today. This replaces the 19/10/2026 draft skeleton. Where this page and the [roadmap](roadmap.md) sketch disagree, this page is the current behavior. Priority 2 on the roadmap is still this agent.

Decided on 19/10/2026, and still true: the first email asks only for missing property details. It does not pitch a service.

## Agent and mailbox

The agent is a Grok Bot named **Shalom**. It signs emails as **שלום בוטוביץ**.

Mail is sent from a dedicated Gmail account, `shalom250588@gmail.com`, operated through the browser. There is no Grok Bot inbox. Or's personal mail and Or's work mail are never used.

Emails are ordinary messages. They have no opt-out line and no disclaimer line.

## Hard rule: Or approves the exact draft

Every outgoing email, including a reply, is sent only after Or explicitly approves that exact draft. If Or asks for any edit, Shalom shows the edited draft again and waits for approval of that version. Nothing is sent from an unapproved draft.

## Data

Shalom has no Supabase service-role key and does not read or write the database itself. It asks the Collec bot for property and receiver contact data. Collec exports CSVs. Demo rows are excluded from those exports.

Listing rows are never deleted. A listing that should drop out of use is archived.

The 19/10 dependency list in section 11 of [development-plan.md](development-plan.md) (approval-queue hooks, a derived missing-field list, reply ingestion as a source document) is not how the running agent is wired.

## Eligibility

An email goes out only for a property that is all of the following:

- `active`
- not a demo row
- still before its deadline (the last time to submit an offer)
- has a contact email

A property with a phone and no email is skipped. Shalom lists those properties for manual follow-up. The agent does not call them.

The older manual tracker ([sources/manual-tracking-database.md](sources/manual-tracking-database.md)) had its own outreach statuses (new, waiting to send, email sent, reply received, not relevant). Shalom does not use that list. Replies are recorded in the replies log described below.

## First email

The first email asks for missing details only:

- photos
- visit times
- minimum price
- gush/helka (block/parcel)
- sale terms and documents
- guarantee

It does not offer exposure on the site.

One email per law firm. When the same firm has several eligible properties, they are bulleted in that one email.

## Terminology

A receivership sale (כינוס) is not a tender (מכרז).

Emails never use **מכרז** or **חוברת מכרז**. The deadline is **מועד אחרון להגשת הצעות**. The documents are **תנאי המכירה / מסמכים רלוונטיים**.

The first batch used מכרז by mistake. A lawyer who received one of those emails pointed it out.

## Language

Emails are in polite, professional Hebrew, and the message is fully right-to-left.

Or prefers a short reply: a thank-you plus one question, with a minimal greeting and a minimal closing.

## First batch

On 25/10/2026 Shalom sent 22 emails covering 26 properties. Those emails used the mistaken מכרז wording above, and they asked only for missing details.

## Reply handling

A routine checks the Gmail inbox Sunday to Thursday at about 09:00 Asia/Jerusalem. The check includes bounces and spam.

The routine never replies and never clicks links. It writes what it found to a replies log, then reports to Or in Hebrew, grouped by property. When nothing new arrived, it stays silent.

A draft reply still waits for Or's approval under the hard rule above.

A reply may arrive in a separate thread, for example a forward with a new subject. Matching a reply to a property cannot rely on the thread alone.

## What a reply is turned into

Facts taken from a reply become a structured property update:

| Update | Contents |
|---|---|
| Sale type | Ordinary sale or auction. `sale_type` is a needed field and is not on `properties` yet (migrations through 011). |
| Tenancy | As stated in the reply. |
| Income | As stated in the reply. |
| Gush/helka | Block and parcel. |
| Plot area | Land area. |
| Building rights | Rights attached to the plot. |
| Documents | Sale terms and related documents. |
| Extra contacts | Further people or addresses named in the reply. |

How those updates are written back is still being designed with the CTO bot, Bobo (בובו). Until that design is settled, a reply is logged and reported. It is not applied to the database by this agent.

A receiver who replies with interest in a marketing service was the Phase 4 lead in the 19/10 sketch ([roadmap](roadmap.md), phase 4). The current emails do not offer that service, and there is no CRM for those replies yet. See open questions.

## Open

- [ ] **Spam law (§30A).** An email that presents the service is probably advertising. The first email does not present the service. Still unresolved: whether a details-only email to an address published in a newspaper ad is allowed without prior consent, and whether §30A requires an unsubscribe line or sender identification. Today's messages omit both. That is current practice, not a legal conclusion.
- [ ] **Lawyer review of the templates.** The wording has not had a lawyer's review. The note about מכרז came from a recipient of the first batch, which is not that review.
- [ ] **Dedicated sending domain with SPF/DKIM.** The roadmap assumed one. Sending today is the Gmail account above, through the browser.
- [ ] **Daily send cap.** The 19/10 note said "limited rate" and never set a number. No cap is recorded. The 25/10/2026 batch was 22 emails, which is a fact about that day, not a limit.
- [ ] **Same firm, no reply.** How long to wait before emailing a firm again when nobody has replied. The first touch is one email per firm. A later cadence is not set.
- [ ] **A request to stop.** What to do when a lawyer asks not to be contacted. Listings are archived rather than deleted, and no suppression rule is set.
- [ ] **Relaxing per-draft approval.** Today Or approves every exact draft, including after every edit. Whether that rule is ever relaxed is not decided.
- [ ] **Phase 4 CRM.** What counts as "replied with interest," and where that lead is stored.
- [ ] **Writing reply facts onto properties.** In progress with Bobo. Includes adding `sale_type`.

## Changelog

### 26/10/2026

Replaced the 19/10/2026 draft skeleton with current behavior. Recorded Shalom, the signature שלום בוטוביץ, the Gmail mailbox, per-draft approval, Collec CSV eligibility, the first-email ask, the כינוס / מכרז wording, the 25/10/2026 batch (22 emails, 26 properties), and the Sunday–Thursday reply check. Left §30A, lawyer review of the templates, and a dedicated SPF/DKIM domain open, along with the other items that are still undecided.
