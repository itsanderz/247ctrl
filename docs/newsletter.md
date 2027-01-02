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

## Optional app reports

On builds with **Feedback and support → Help improve 247ctrl**, the local dashboard offers independent switches for crash summaries and daily feature counts. Both start off. Each switch controls one library. Turning a switch off clears pending reports of that kind. A detailed manual crash report stays local. The dashboard shows the exact pending payloads separately. Consent dates, local file number and last delivered crash times are kept in the library's private `.sharing.json` file. Review the switches after restoring a backup. Do not copy this file between installations.

The app sends selected reports to the separate Cloudflare diagnostics endpoint. Reports contain the app version, broad operating system and either bounded action counts or a fixed crash category, component, mode and known source location. They exclude email, newsletter answers, device IDs, precise timestamps, media titles and paths, logs, stream keys, URLs, viewer data and recordings. Cloudflare processes network metadata for delivery and rate limiting. The reporting database keeps grouped totals for 30 UTC days. See the [privacy notice](https://get247ctrl.com/privacy).

Only commands submitted in the local dashboard count. The first daily report becomes due 24 hours after the first counted command. When delivery fails, the app retries after an hour. Disconnected sessions can combine multiple days, and the app discards counts older than seven days when checked. New crash summaries use the most recent failure per component since consent, subject to local 14-day retention. Counts may be lost during a crash or duplicated after an interrupted delivery. Treat these as estimates. Without stable identifiers, reports cannot establish unique users or retention.

### Interpreting and extending the data

| Question | Measure | Decision |
| --- | --- | --- |
| Where does onboarding break? | Sample started, preview completed and first destination setup results per session | Improve the step with the biggest loss |
| Which failures disrupt playback? | Publisher gaps in duration bands, retries, failed switches and recoveries per broadcast hour | Prioritize recurring outages. A sender gap alone cannot establish viewer buffering. |
| Which tools need work? | Attempts, completions, errors and time buckets for import, scheduling, archive search and transcription | Fix high-use flows with poor completion before expanding features |
| What is missing? | Optional feedback and unlinked, aggregate survey counts | Validate demand with volunteers. Low usage may reflect poor discoverability. |

The current counters cover preview, broadcast, upload, archive search, scheduling, transcription and saved playlist commands. A successful command can start background work. It does not establish task completion or viewer reception. The additional measures above are possibilities for future study. Avoid session replay, raw crash dumps and arbitrary event properties. Suppress small groups.
