# Lawyer and receiver outreach agent

**Status (26/10/2026):** this is how the agent works today. It is the Priority 2 agent in the [roadmap](roadmap.md).

**Decision that still stands (19/10/2026):** the first email asks only for missing details about the property. It does not pitch a service.

The 19/10/2026 text was a draft skeleton, written on the assumption that nothing would be sent until Or approved the idea and a lawyer reviewed the wording. Mail has since gone out. The sections below are the process that replaced that skeleton. Items that are still unsettled are in [Open questions](#9-open-questions).

## 1. The agent

The agent is a Grok Bot named **שלום**.

Emails are signed **שלום בוטוביץ**. They are not signed with Or's name.

The messages are ordinary emails. There is no opt-out line and no disclaimer line. Whether the law requires either one is still open (see [Open questions](#9-open-questions)).

Copy is polite, professional Hebrew, and fully right-to-left. For replies, Or prefers a short note: a thank-you plus one question, with a minimal greeting and closing.

## 2. Mailbox

Sending and reading use one dedicated Gmail account, [shalom250588@gmail.com](mailto:shalom250588@gmail.com), operated through the browser.

There is no Grok Bot inbox. Or's personal mail and Or's work mail are never used.

A dedicated sending domain with SPF and DKIM is not in place. That is still an open question.

## 3. Approval before anything is sent

Every outgoing email, including a reply, is sent only after Or explicitly approves that exact draft.

If Or asks for any edit, the edited draft is shown again. It is not sent until Or approves the new text.

The inbox routine never replies on its own. Each draft is approved on its own.

## 4. Where the contact data comes from

The agent has no Supabase service-role key and does not read or write the database.

It asks the Collec bot for the data. Collec exports CSVs: properties (including the lawyer's email and phone) and receivers.

Demo rows are excluded from that export. They are archived, never deleted. Listing rows are never deleted either. They are only archived.

The older manual tracker statuses (new, waiting to send, email sent, reply received, not relevant) belong to [sources/manual-tracking-database.md](sources/manual-tracking-database.md). This agent records replies in its own replies log, described below.

Section 11 of [development-plan.md](development-plan.md) describes a possible database coupling (approved properties, a receiver record, reply updates through the approval queue). That coupling is not what the agent uses today. How reply data lands on the property page is still being designed (see [Passing details on](#8-passing-details-on)).

## 5. Which properties are eligible

A property is eligible when all of the following are true:

- it is active
- it is not a demo row
- its auction or offer deadline is still in the future
- it has a contact email

A property with only a phone number is skipped. It is listed for manual follow-up. The agent does not call.

Eligible properties are grouped by firm. One firm receives one email. When the firm has several properties, they are bulleted in that single email.

## 6. The first email

The first email asks for missing details only:

- photos
- visit times
- minimum price
- block and parcel (gush / helka)
- sale terms and the relevant documents
- guarantee details

It does not offer to feature the property on the site.

### Terminology

A receivership sale (כינוס) is not a tender (מכרז).

Do not write **מכרז** or **חוברת מכרז**.

Use these phrases:

- **מועד אחרון להגשת הצעות** for the deadline to submit offers
- **תנאי המכירה / מסמכים רלוונטיים** for the sale terms and the relevant documents

The first batch used "מכרז" by mistake. A lawyer pointed that out. Later mail must not repeat it.

### First batch

22 emails, covering 26 properties, were sent on 25/10/2026.

## 7. Replies

A routine checks the mailbox from Sunday to Thursday, at about 09:00 Asia/Jerusalem.

It reads new mail, bounces, and spam. It never replies, and it never clicks a link in an email.

It writes what it found to a replies log and reports to Or in Hebrew, grouped by property. When nothing is new, it stays silent.

Reply drafts are prepared for Or and sent only under the [approval rule](#3-approval-before-anything-is-sent).

A reply may arrive in a separate thread, for example a forward with a different subject. Matching a reply to its property cannot rely on the thread alone.

## 8. Passing details on

Details taken from a reply are passed on as structured property updates. Examples:

- sale type (an ordinary sale versus an auction)
- tenancy
- income
- block and parcel (gush / helka)
- plot area
- building rights
- documents
- extra contacts

The agent does not apply these to the database. The fields for showing them on the property page are being worked out with the CTO bot, Bobo (בובו).

`sale_type` is a needed field. No migration in this repo adds it. Columns added after the original `properties` table are images (007), lawyer phone (008), gush / helka / sub-helka and rooms (009), and review columns (010). Block and parcel can already be stored. The agent still has no write path into those columns.

## 9. Open questions

- [ ] **Spam law, Communications Law (Bezeq and Broadcasts) §30A.** An email that presents the service is probably advertising. The [roadmap](roadmap.md) options are still open: have a lawyer approve the wording, or offer the service only to people who replied. Separately, it is not decided whether a details-only email, sent to an address published in a newspaper ad, is allowed without prior consent. Current mail has no opt-out line and no disclaimer. Whether §30A requires either one is part of this question.
- [ ] **Lawyer review of the templates.** The 19/10/2026 draft said a lawyer would review the wording before anything was sent. The 25/10/2026 batch went out without that review.
- [ ] **Dedicated sending domain with SPF/DKIM.** The mailbox above is what sends today. The domain is not chosen. The "limited rate" from the roadmap has no daily cap.
- [ ] **Writing again when there is no reply.** The 19/10 draft proposed waiting for a period Or would set before contacting the same office again. That period is not set.
- [ ] **A request to stop.** The 19/10 draft proposed immediate and permanent removal. That behavior is not defined.
- [ ] **Phase 4 leads.** The roadmap still treats a receiver who replies with interest in the service as a lead for Phase 4. What counts as interest, and which CRM holds the lead, is not decided. The current loop does not create a lead.
- [ ] **Property-page ingest.** Field design for the structured updates in [section 8](#8-passing-details-on), including `sale_type`, is in progress with Bobo (בובו).

Settled, so they are not reopened here:

- The first email is a request for missing details only, with no service pitch and no offer of exposure (19/10/2026).
- Or approves every outgoing draft, including replies and any edit. Sending is not automatic.
- The sender name is שלום בוטוביץ. The mailbox is the dedicated Gmail account in [section 2](#2-mailbox).
- One email per firm, with that firm's properties bulleted together.
- Phone-only properties are listed for manual follow-up. The agent does not call.
- Management is this Grok Bot. A separate Telegram or WhatsApp channel is not part of the process.

## Changelog

### 26/10/2026

- Replaced the 19/10/2026 draft skeleton with the operating process: the Grok Bot שלום, the dedicated Gmail mailbox, approval of every exact draft, Collec CSV exports, eligibility, the first-email contents, the tender-wording correction, the 25/10/2026 batch (22 emails, 26 properties), and the Sunday–Thursday inbox routine.
- Recorded that reply data is handed on as structured updates, that `sale_type` is a needed field, and that property-page ingest is still being designed with Bobo (בובו).
- Left §30A, lawyer review of the templates, and the SPF/DKIM domain open, along with the unanswered items from the draft (send cap, re-contact interval, stop requests, and the Phase 4 lead).
