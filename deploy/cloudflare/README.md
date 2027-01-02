# Marketing website on Cloudflare

Only the public website runs on the `get247ctrl` Worker. Run the commands below from the repository root. Never expose the local dashboard or upload a checkout, subscriber export, recording or local configuration file.

## Build and test offline

Use Node.js 22.13+ and a Git checkout containing the revision in `release/stable.json`. The build reads the published cloud installer from that revision, checks the shell installer pin and exports the download metadata from the same release record. A missing revision stops the build. Fetch the published tag if the checkout is shallow.

Record reviewed videos in `deploy/cloudflare/tutorials.json` using the 11-character YouTube ID. An empty string hides the button. For a single build, override an ID with `WINDOWS_TUTORIAL_ID` or `LINUX_TUTORIAL_ID`. Check the channel, captions, embedding permission and logged-out playback before publishing. An unlisted video embedded here is visible to everyone who visits the website.

```sh
node --test deploy/cloudflare.test.mjs
node deploy/cloudflare/build.mjs
```

With both IDs configured, run `python deploy/cloudflare/tutorials.py BUILD` with Playwright and Chrome for offline desktop and phone tests. It intercepts YouTube requests. After deployment run `node deploy/cloudflare/verify.mjs BUILD` to check all public routes against the staged files, then play the real videos signed out.

The builder prints a new directory under ignored `release/out`. It contains only Worker source, generated allowlists, Wrangler config and public assets under `dist`. Use that directory in place of `BUILD` below. Run the dry run with Wrangler 4.168.0 or verify equivalent behavior before changing CLI versions.

```sh
wrangler versions upload --name get247ctrl --config BUILD/wrangler.json --keep-vars --dry-run
```

## Stage, release and recover

1. Verify the Cloudflare account privately. Record the current active version and traffic split in the private release log. Verify that both custom domains and the 15-minute cron are active. Version uploads leave triggers alone.
2. Before the first reporting release, apply the additive migration once. It is safe to repeat. Keep the existing database and its automatic recovery history. Never run `bootstrap.sql` on an existing database. It is a minimal fixture for tests or a new empty installation.

```sh
wrangler d1 execute get247ctrl-signups --remote --file deploy/cloudflare/schema.sql
```

3. With authorization, stage without switching traffic.

```sh
wrangler versions upload --name get247ctrl --config BUILD/wrangler.json --keep-vars
```

4. Compare staged bindings to the active version privately. Wrangler uses experimental `inherit` metadata so the private destination and database ID stay in Cloudflare. Stop if the API rejects inheritance or any binding differs. Never publish raw settings or CLI logs. Check the following.

   - `DB` points to the existing `get247ctrl-signups` D1 database.
   - `OWNER_INBOX` remains an encrypted secret. `EMAIL` permits only the verified private recipient. `CONFIRM` sends confirmation messages to subscribers. Both use the approved sender.
   - `LIMIT` retains the existing rate limiter. `ASSETS` is the new public asset set with the Worker running first.
   - The maintenance trigger `*/15 * * * *` still handles failed alerts, expiry and report retention. A new Worker needs its bindings, secret, domains and trigger provisioned privately before this inherited configuration can work.

5. After approval replace `VERSION` with the staged ID and route traffic. Verify the release JSON and all four download hashes. Smoke-test the homepage, documentation, privacy notices, consent controls and newsletter forms. Verify the player makes no YouTube requests before a click and works on a phone and desktop. Test signups with simulated mail locally. A live signup sends real mail.

```sh
wrangler versions deploy VERSION@100% --name get247ctrl --config BUILD/wrangler.json
```

6. If a release fails, restore the recorded previous version using the same deploy command with the previous ID, or restore the prior split in the dashboard. Check the active version, bindings, cron and public pages again. Leave D1 intact. For data recovery, restore to a separate database first and reconcile later signups and deletions before switching bindings. If rolling back to code without report cleanup, arrange for the expiry query below to keep running while the incident is open.

## Review aggregate reports

Use the private D1 console. The client sends only after explicit opt-in. Counts represent accepted or failed requests and reported crash signatures. They cannot tell you how many people used a feature. Retries can duplicate counts and unauthenticated clients can submit fabricated reports. Review trends against reproducible failures before prioritizing fixes.

```sql
SELECT version, os, signature, SUM(total) AS reported
FROM diagnostics_daily
WHERE kind = 'crash' AND day >= date('now','-6 days')
GROUP BY version, os, signature ORDER BY reported DESC LIMIT 25;

SELECT version, signature, SUM(total) AS requests
FROM diagnostics_daily
WHERE kind = 'usage' AND day >= date('now','-6 days')
GROUP BY version, signature ORDER BY requests DESC;

SELECT MIN(day) AS oldest, MAX(day) AS newest, COUNT(*) AS buckets
FROM diagnostics_daily;
```

Crash signatures contain component, reason, code, mode, bundled source filename and line. Feature names with a `Failed` suffix count failed requests. Separate consent choices mean that crash and feature totals can represent different populations. The scheduled Worker keeps today and the preceding 29 UTC dates by running `DELETE FROM diagnostics_daily WHERE day < date('now','-29 days')`. Investigate the scheduler if older rows persist.
