# Prepare a release

Regular users choose one download on the homepage. Signed desktop installations can receive later releases in the app. Portable users keep their library and open the new launcher or installer. They never need to run these commands.

## One change at a time

1. Set the next three-part version in `package.json`. Describe the benefit and any action a user needs to take under **Unreleased** in [Patch notes](../CHANGELOG.md). Add reviewed source files to `docs/source.json` and runtime files to `docs/runtime.json` as appropriate.
2. Run `npm run release:sync`. This refreshes the desktop version and lock, OpenAPI, documentation, download table, shell installer, deployment hashes and generated payload. The public download version stays fixed in [stable.json](stable.json). An inactive deployment pin during editing is expected.
3. Review and commit the source. Run `npm run release:pin` to verify all installer assets against that commit. Review and commit the generated pin and payload. The release commit includes the pin to the earlier source commit. Use a full Git checkout.
4. Run `npm run release:check`, `npm test` and `npm run test:failures`. Use the disposable Windows workflow for a clean install, first playback, reinstall, uninstall and retention check. Test on each supported operating system.
5. On Ubuntu with FFmpeg, Python 3, dpkg and desktop-file-utils, run `npm run release:candidate`. It checks the pin, runs the offline major preflight, builds the portable downloads and Debian package, and writes a new folder in `release/out/candidates/` with checksums, draft notes and a proposed record. Other systems produce a partial rehearsal. Neither action publishes anything.

The [continuous operation tests](../docs/operations.md#continuous-operation-tests) include accelerated checks in `npm test`. Use `npm run test:stress` for major changes and optionally `npm run test:soak` before a major release. Record the completed duration separately from simulated coverage.

## Include native installers

Windows keeps a separate portable ZIP alongside the signed installer. The installer is the default. The ZIP contains `Start 247.cmd` and stays outside the auto-update feed. Publish both verified artifacts with the same version and commit. Keep the ZIP as the only public Windows option until the installer passes signing checks.

Use the [protected signing instructions](../desktop/app/README.md) on the same clean revision as the candidate. The version must exceed the public version. Set `RELEASE_ROLLOUT` to a whole percentage from 1 to 100 on each signing host. It defaults to 100. The updater uses this value to select eligible installations. Direct downloads remain available to everyone.

Transfer the verified outputs from each trusted signing job into separate private folders, including the Windows or Mac receipt and its companion files. Run `npm run release:candidate -- /trusted/windows/windows.json /trusted/mac/mac.json` on Ubuntu. The command substitutes installers for the corresponding portable downloads, checks their revision, hashes and update feeds, and keeps updater support files out of the user-facing table. A receipt is a local inventory. Verify OS signatures, architecture, notarization, and the issuing build job independently. Never accept externally supplied receipts.

Review `candidate.json`, `NOTES.md` and `SHA256SUMS`. A rehearsal can use the same version as the public build. Never replace an existing release. Publication and deployment require separate approval. After the actual release has been verified, promote its record to `release/stable.json`, run `npm run release:sync` and `npm run release:check -- /path/to/downloads`, and review the resulting changes. Only promote files that are already downloadable. Preserve existing published tags.

## Fix a dashboard without restarting playback

Enable this option by embedding a trusted public key when signing the app. For a compatible dashboard-only fix, use the matching engine version and an external Ed25519 private key file via `DASHBOARD_SIGNING_KEY`. Run `npm run release:dashboard -- 1` with an increasing sequence for that version. Inspect and test the local candidate under `release/out/`. A separate approved publication would place just `dashboard-<version>.json` in this directory on the main branch. Never commit a private key. A correction needs a higher sequence.

The desktop verifies the signature and version. **Reload dashboard** applies the patch after the user finishes editing. Playback keeps running. If the dashboard fails to open, the service restores the previous one. Engine or shell changes need a full release. They wait for an idle channel. The recovery copy covers the playback runtime and settings, and the operating system owns the installed shell.

## Self-hosted rollback

The optional Bash installer follows the approved source revision. It stages and verifies each checkout separately from the data folder. Re-run the installer for an upgrade, use `--start-current` to open the selected local version or `--rollback` to return to the previous verified checkout offline. Stop the existing service before switching. Use the same `--dir` and any custom `DATA_DIR` every time. Keep a library backup before upgrading. Switching code cannot reverse a data migration.
