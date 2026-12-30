# Contributing to 247ctrl

A useful first contribution is to try [your first stream](docs/guide.md#your-first-stream) on a fresh installation. Tell us where you got stuck and what you expected to see.

## Report a problem

Search existing issues first. Include the install method, platform, relevant tool versions, smallest reproducible steps, expected behavior and actual result. Use generated media when possible. For a playback issue, tell us whether it happened during Local test or at the receiver.

Keep tokens, stream keys, full ingest URLs, private videos, server addresses and unredacted logs out of issues and pull requests. For a possible vulnerability, contact the repository owner privately. Avoid posting exploit details in public issues.

## Test a change

1. Use Node.js 22 or later and FFmpeg with ffprobe. Run `npm start` locally. Leave the dashboard on loopback.
2. Edit the user guide in [docs/guide.md](docs/guide.md). Run `npm run build:docs` to refresh the searchable site. Update the screenshot only with safe sample data.
3. After changing runtime or dashboard files, run `npm run build:deploy` to refresh the compact installer. Include generated changes with the source.
4. Run `npm test`. To include the live source outage case, set `MEDIAMTX` to a MediaMTX 1.23.0 executable. Tests use temporary files and localhost. No cloud account or stream key is needed.
5. Describe what changed for users and how you verified it. Include mobile and desktop screenshots for visual changes. Mention any untested paths.

For broadcast changes, preserve manual stop, independent destination retries and stream key redaction. Do not commit operator data, benchmark credentials or recordings.

## Take an issue through review

Read the [conduct policy](CODE_OF_CONDUCT.md) and [review process](GOVERNANCE.md). Search open issues, then use the bug or feature form. For small documentation fixes, open a PR directly. For features, agree on acceptance criteria before coding. Comment on an issue to coordinate work.

Fork the repository, branch from main and keep the PR to one change. Add a failing regression test for a bug, implement the fix and run the suite. Update [patch notes](CHANGELOG.md) for visible changes. Link the issue with `Closes #123`. Contributions use the project's AGPL-3.0-only license.

## Packaging a contribution

Add each new distributable file to `docs/source.json`. This explicit list controls both the website download and release ZIP. Check the diff for private data and generated files before review. Never add a data folder or secrets.

From a clean standalone product checkout, run `npm test` and then `node docs/package.mjs` to build a ZIP from the reviewed commit. The manual **Build release candidate** workflow runs the tests and attaches a ZIP and checksum for review. It does not publish a release. Run the additional live-switching test in [verification](docs/verification.md) before signing off.

## Maintenance and upgrade checks

Use the following workflow with any coding assistant, or with [pstack](https://github.com/cursor/plugins/tree/main/pstack) if installed. No plugin is required to contribute.

1. Write the observed failure, expected receiver behavior and smallest synthetic reproduction. Separate observations from hypotheses.
2. Identify which boundary failed. Check source timestamps, publisher progress, receiver decoding and platform playback separately. Keep a failing regression case before changing the implementation.
3. Make the narrowest fix. For dependency upgrades change one component at a time, record versions and compare against the last known good build.
4. Have another reviewer trace stop, retry, restart, credential redaction and partial failure paths. Document any missing evidence.
5. Run the verification guide, inspect the installer asset hashes and compare the dashboard on mobile and desktop. Stage a private rehearsal and document a rollback target before upgrading an active channel.
6. After incidents, land the regression test or automated check alongside the fix. Link the sanitized report, reproduction and patch notes. Never upload a customer recording or destination key.
