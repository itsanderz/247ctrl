# 247ctrl documentation

**247ctrl is in beta.** Crashes or interruptions are possible. Test your playlist privately before a live show and keep your original files.

## Run your first channel

On Windows, start with the [Windows walkthrough](guide.md#windows-setup). It covers the ZIP, the installer preview and what to do if you see a security warning.

1. [Choose a host](guide.md#choose-a-host) and [try a private loop](guide.md#your-first-stream).
2. [Prepare recordings](guide.md#preparing-uploads) or [import a Twitch replay](guide.md#twitch-imports).
3. [Review rerun disclosure](guide.md#rerun-disclosure), [connect destinations](guide.md#multistreaming) and [verify delivery](guide.md#checking-recordings-and-delivery).

## Operate a channel

- [Search recordings and build a block](guide.md#find-a-moment-and-build-a-block), [set up local transcription](operations.md#local-archive-tools) or [manage saved playlists](guide.md#saved-playlists-and-votes).
- [Schedule broadcasts](guide.md#autopilot-and-visual-workflows) and [protect a live show](guide.md#shield-rehearsal).
- [Plan storage and bandwidth](guide.md#storage-and-bandwidth), [investigate an incident](guide.md#troubleshooting) or [use read-only diagnostics](guide.md#assistant-diagnostics).
- [Operating procedures](operations.md) · [Known issues](KNOWN_ISSUES.md) · [Patch notes](../CHANGELOG.md)

## Develop and maintain

- [Architecture](ARCHITECTURE.md) · [Glossary](GLOSSARY.md) · [Roadmap](roadmap.md)
- [Contributor workflow](../CONTRIBUTING.md) · [Verification](verification.md) · [Security](../.github/SECURITY.md)
- [API schema](../openapi.json) · [JavaScript client](../sdk/client.mjs) · [Python client](../sdk/client.py)

Edit [guide.md](guide.md) and run `npm run build:docs` to update the searchable guide. Run `npm test` before submitting changes.

### Updating the browser installer

Commit the reviewed runtime files first. Pin their full public commit in `deploy/install.sh` and refresh the SHA-256 entries for files that changed. Build from a checkout containing that commit with `npm run build:deploy`. Check that `deploy/payload.js` starts with `const installerReady=true`. A missing revision or checksum mismatch disables guided deployment.

Verify the pinned downloads, then test the installer in a dedicated project. Confirm HTTPS and private playback. Delete the test server and verify the project's remaining resources before declaring the test complete. Ordinary CI uses a simulated provider and creates no billable resources.
