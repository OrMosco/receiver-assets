# Spec: Outreach Agent for Receivers' Lawyers

**Decisions (19/10/2026):** the first email to the lawyer asks only for missing details about the property, with no service pitch.

> 📝 **Draft, skeleton only.** Priority 2 per the [roadmap](roadmap.md) of 19/10/2026. Nothing gets built or sent until Or approves and a lawyer reviews it.
> **Legend:** 📄 = from an existing document. 💭 proposal = a new proposal.

## 1. Goal
- 📄 A dedicated agent that emails the receiver's lawyer to ask for missing details about the property (photos, viewing times, documents), **with no service pitch in the first email**. ✅ Decided 19/10.
- 📄 A receiver who replies with interest in the service becomes a lead (the basis for Phase 4, service for receivers).
- 💭 Proposal: fill in missing data to improve the accuracy and completeness of the properties on the site (ties into Priority 1).

## 2. The flow: 4 steps
📄 Copied from "Receiver outreach bot" in the [roadmap](roadmap.md):
1. Extraction finds the receiver's email in the ad and saves a receiver record.
2. The bot sends a templated email asking only for missing property details (photos, viewing times, documents), with no service pitch. ✅ Decided 19/10.
3. The reply is ingested, Claude extracts data from it, and the update goes through the approval queue.
4. A receiver who replies with interest in the service becomes a CRM lead.

📄 Sent from a dedicated domain (SPF/DKIM), at a limited rate, with replies threaded per property.

## 3. What the agent needs from the ingested data
- 📄 A property that was approved in the approval queue (see [property-intake-and-data-accuracy.md](property-intake-and-data-accuracy.md)).
- 📄 A valid lawyer email, office/lawyer name, property address, auction date.
- 💭 Proposal: the list of missing fields for the property (photos, viewing times, document, guarantee, block/parcel). This is what the email asks for.
- 💭 Proposal: one receiver record for several properties, so the same office does not get several emails.
- 📄 The manual DB already has outreach statuses: new, waiting to send, email sent, reply received, not relevant ([sources/manual-tracking-database.md](sources/manual-tracking-database.md)).

Technical dependencies are listed in section 11 of [development-plan.md](development-plan.md).

## 4. Approval before sending
- 💭 Proposal: **at first, a person approves every email** before it is sent (wording and recipient).
- 💭 Proposal: do not send about a property that has not passed the approval queue, or whose auction date has passed.
- 💭 Proposal: do not contact the same office again without a reply before a period Or will set.
- 💭 Proposal: a reply asking to stop → immediate and permanent removal.

## 5. Compliance: open items
- [ ] 📄 **Spam law:** an email that presents the service is probably advertising. Options from the roadmap: get the wording approved by a lawyer, or offer the service only to those who replied.
- [ ] 💭 Lawyer review: is an email that only asks for property details (no service offer) allowed without prior consent?
- [ ] 💭 An unsubscribe mechanism in every email, and sender identification.
- [ ] 💭 Using an email address published in a newspaper ad: is it allowed for this purpose?

## 6. Open questions
- [x] Wording of the first email: only a request for details, or also a service pitch? ✅ Decided 19/10: only a request for missing property details, with no service pitch.
- [ ] Which domain and which sender name?
- [ ] Maximum send rate per day (📄 "limited rate", number not set).
- [ ] Who approves emails, and when do we move from approving every email to automatic sending?
- [ ] 📄 Bot channel: Telegram or WhatsApp (for management and approvals)?
- [ ] What is the CRM in Phase 4, and what counts as "replied with interest"?
- [ ] Also reach out by phone when there is no email?
