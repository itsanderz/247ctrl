# 247ctrl newsletter

The public beta and downloads work without subscribing. Only the marketing site can enable this feature. Until then the Updates link points visitors to GitHub releases. No Cloud waitlist, feedback or app data is imported. Email confirmation is separate from the optional channel survey.

## Before collecting addresses

Use one hosted instance, Node 24 LTS, a dedicated persistent DATA_DIR outside the source tree with owner-only permissions and encryption at rest, HTTPS, per-client rate limits and a monitored mailbox. Disable request body logging, analytics on the management page and email open and click tracking. Test link fragments in actual mail clients. Never put secrets in the repository or a browser. The site uses Node’s built-in SQLite support.

The following are server environment variables. Keep the feature off until the public notice, sender and data processing arrangements have been reviewed.

| Variable | Purpose |
| --- | --- |
| SITE_ONLY | Set to 1 on the public site only |
| SITE_URL | Canonical HTTPS origin with no path |
| NEWSLETTER_ENABLED | Set to 1 only when ready |
| NEWSLETTER_FROM | Verified Resend sender address |
| NEWSLETTER_CONTACT | Monitored reply and privacy address |
| NEWSLETTER_ADDRESS | Valid business postal address for the email footer |
| NEWSLETTER_PRIVACY | Public HTTPS privacy notice for the actual operator |
| NEWSLETTER_KEY | Stable random 32-byte secret encoded as 64 lowercase hex characters. Store separately from the database. Changing it invalidates existing confirmation and unsubscribe links. |
| RESEND_API_KEY | Sending-only credential scoped to the verified domain |

Review The Absurd Company’s controller identity, the [Resend processing agreement](https://resend.com/legal/dpa), hosting contracts, subprocessors, transfers, access controls, log retention and applicable laws before enabling. Publish who controls the data, contact, purposes, lawful bases, recipients, transfer protections, retention, withdrawal, rights and complaint routes. Confirm the actual policy covers the survey separately. This checklist does not establish legal compliance.

## Consent and deletion

The news-v1 request invites occasional 247ctrl release news and streaming tips from The Absurd Company. People explicitly confirm by pressing a button after following a mailbox link. Links do nothing on GET. The optional answers help prioritize product features. Closing the questions before confirming skips all answers. No free text, channel names, stream URLs, IP addresses or device IDs are stored in this table. Network providers may process connection metadata. Resend receives the recipient and confirmation email, including its private links. Survey answers remain on the marketing host.

The database in DATA_DIR/newsletter.sqlite stores random ID, email, consent version, request and confirmation times and optional answers. Treat all of it as personal data. Purge runs on startup and hourly. Pending links expire at 24 hours, subscriptions at 365 days. The unsubscribe action deletes the row immediately, including answers. Honor verified access, correction, withdrawal and removal requests via the contact address. Handle provider copies separately. Minimize backup retention and reconcile deletions before restoring or mailing. Keep the unsubscribe endpoint available for as long as subscribers exist.

Run `node docs/newsletter.mjs` locally with the same DATA_DIR for confirmed subscriber counts and broad answer distributions. Small categories are withheld. Results describe respondents only. Never join newsletter addresses to product telemetry.

## Sending an issue

This change sends confirmation emails only when enabled. It does not send campaigns. Before the first issue, implement or connect a reviewed sender that queries only current confirmed rows at send time, checks suppression, handles bounces and complaints, and never uses old exports. Generate each management link with `subscriptionLink(config,id,'leave')` from src/newsletter.mjs. Include an accurate subject, sender, business address, privacy and unsubscribe links in every issue. Test delivery and opt-out end to end. Honor provider one-click unsubscribe requirements before bulk sending. Do not rotate the key without a migration plan.

See [FTC commercial email guidance](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business) and [ICO electronic mail guidance](https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guidance-on-direct-marketing-using-electronic-mail/how-do-we-comply-with-the-pecr-electronic-mail-marketing-rules/).

## Possible product telemetry

No collection is enabled. Ask separately in the app, off by default, with a preview of the exact report and a switch to stop and clear pending data. Keep local aggregate counters for each day. Send only coarse app version and operating system, counts, broad duration buckets and fixed error categories. Exclude email, newsletter answers, stable IDs, precise timestamps, titles, file paths, logs, stream keys, URLs, viewer data and recordings. Review endpoint metadata, retention, regional consent and processor terms before implementation.

| Question | Measure | Decision |
| --- | --- | --- |
| Where does onboarding break? | Sample started, preview completed and first destination setup results per session | Improve the step with the biggest loss |
| Which failures disrupt playback? | Publisher gaps in duration bands, retries, failed switches and recoveries per broadcast hour | Prioritize recurring outages. A sender gap alone cannot establish viewer buffering. |
| Which tools need work? | Attempts, completions, errors and time buckets for import, scheduling, archive search and transcription | Fix high-use flows with poor completion before expanding features |
| What is missing? | Optional feedback and unlinked, aggregate survey counts | Validate demand with volunteers. Low usage may reflect poor discoverability. |

Collect only counters linked to a decision. Avoid session replay, raw crash dumps and arbitrary event properties. Suppress small groups, discard raw reports promptly and publish a plain-language retention schedule. Without stable IDs, report sessions and rates instead of claiming unique users or retention.
