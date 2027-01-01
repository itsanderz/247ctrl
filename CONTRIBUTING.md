# Contributing to 247ctrl

We welcome bug reports, documentation improvements, platform deploy templates, and focused engineering pull requests. Start by reading [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) and [`docs/GLOSSARY.md`](docs/GLOSSARY.md) to understand the four trust boundaries and core broadcast concepts.

A great first contribution is running [your first stream](docs/guide.md#your-first-stream) on a fresh checkout and reporting anywhere the onboarding felt unclear or brittle.

---

## Development Setup

### Requirements
- **Node.js 22+** (zero external `npm` dependencies — no `npm install` needed!)
- **FFmpeg & ffprobe** (`brew install ffmpeg` on macOS, `sudo apt install ffmpeg` on Debian/Ubuntu)
- Optional: **`yt-dlp`** (for Twitch VOD imports) and **`MediaMTX`** (for live failover outage tests)

### Common Commands
```bash
npm start                     # Launch Mission Control on http://127.0.0.1:3247/dashboard
node bin/247.mjs start --lan  # Launch with zero-trust Wi-Fi/Tailscale phone pairing
node bin/247.mjs doctor       # Verify runtime dependencies & disk headroom
npm test                      # Run full automated test suite (localhost only, no stream keys)
npm run test:accelerated      # Run just the fast continuous-operation checks in npm test
npm run test:stress           # Exercise sustained load and recovery for 30 minutes
npm run test:soak             # Optional 48-hour endurance check
npm run test:failures         # Replay installer, restart, outage and recovery scenarios locally
npm run test:major            # Offline release preflight, including synthetic clips and payload size
python3 desktop/first-play.py --workspaces  # Local desktop and phone workflows with Playwright and Chrome
npm run build:docs            # Rebuild searchable HTML docs from docs/guide.md
npm run build:deploy          # Rebuild compact Hetzner cloud-init payload (<32 KB limit)
```

---

The regression suite requires Bash, Python 3 and FFmpeg. On Windows it uses Git Bash. Set `MEDIAMTX` to the path of the MediaMTX 1.23.0 executable for live switching and frozen-input recovery. Linux CI installs the checksum-verified receiver and runs the same suite through nginx. See [continuous operation tests](docs/operations.md#continuous-operation-tests) for longer runs and [release testing](docs/operations.md#release-testing) for the optional major-release drill.

## Codebase Navigation

| Area | Key Files |
| --- | --- |
| **HTTP Server & Trust Boundaries** | `server.js`, `src/vault.mjs`, `src/bus.mjs`, `src/site.mjs` |
| **Playout, Shield & Continuity** | `src/relay.js`, `src/supervisor.js`, `src/continuity.mjs`, `src/links.mjs` |
| **Media Ingest & Post-Processing** | `src/conform.mjs`, `prepare.mjs`, `src/intake.mjs`, `src/stinger.mjs`, `src/analyze.mjs`, `src/library.mjs` |
| **Autopilot & Platform Integrations** | `src/workflow.mjs`, `src/platforms.mjs`, `src/twitch.js`, `src/obs.mjs` |
| **Interactive TV, Commerce & Hotspots** | `src/audience.mjs`, `src/epg.mjs`, `src/cues.mjs`, `src/affiliate.mjs`, `src/hotspots.mjs`, `src/qr.mjs` |
| **Zero-Trust Pocket Remote** | `src/pairing.mjs`, `public/remote.html`, `public/remote.js`, `public/remote.css`, `public/pair.html`, `public/pair.js` |
| **Mission Control UI & Icons** | `public/dashboard.html`, `public/channel-mode.js`, `public/icons.js`, `public/watch.html`, `public/watch.js` |
| **CLI & Deployment Templates** | `bin/247.mjs`, `install.sh`, `deploy/coolify.yaml`, `deploy/railway.json`, `deploy/fly.toml`, `deploy/install.sh` |
| **Archive & Scheduling** | `src/archive-search.mjs`, `src/archive-media.mjs`, `src/whisper-setup.mjs`, `src/editorial.mjs`, `src/scheduling.mjs`, `bin/fit.cpp` |
| **Tests** | `tests/`, `tests/support/`, `deploy/*.test.*`, `desktop/app/policy.test.cjs` |

---

## Good First PR Ideas

- **Add an Affiliate Network (`src/affiliate.mjs`):** Add host detection, tag/UTM handling, and TOS lint rules for another creator commerce network with unit tests in `tests/v1-features.test.mjs`.
- **Add a Chat Platform Listener (`src/platforms.mjs`):** Add a read-only chat listener for YouTube Live chat or Kick chat that feeds `!vote 1/2`, `!rate 1-5`, and reactions into `src/audience.mjs`.
- **Add a Self-Host Deploy Template (`deploy/`):** Contribute a verified compose/manifest template (e.g., Dokploy, Unraid, CasaOS, Proxmox LXC) with a clear README row.
- **UI Polish & Accessibility:** Improve keyboard navigation, contrast, or responsive layouts across `Channel Mode`, `/watch`, and `/remote` using custom SVGs from `public/icons.js` (no emojis in UI).

---

## Releases

Follow the [release checklist](release/README.md) to refresh versions and hashes, verify the installer pin and build a local candidate. Keep published downloads on the last verified release until its replacement is available.

## Engineering Guardrails

1. **Keep Zero Runtime Dependencies:** Do not add packages to `package.json` `dependencies`. Use Node.js 22+ standard library APIs.
2. **Respect the Four Trust Boundaries:** Never leak stream keys, OAuth tokens, local file paths, or pairing secrets into `/api/state`, `/api/diagnostics`, `/api/manifest`, `/watch`, logs, or MCP responses.
3. **Preserve CSP (`default-src 'self'`):** Never add inline `<script>` tags to HTML files; place scripts in external `.js` files.
4. **No Emojis in Product UI:** Use crisp custom SVG icons from `public/icons.js` instead of raw emojis.
5. **Keep Hetzner Cloud-Init Under 32 KB:** After modifying runtime or dashboard files, update `deploy/install.sh` asset hashes and run `npm run build:deploy` + `node --test deploy/cloud.test.js`.
6. **Review both manifests.** List the complete source in `docs/source.json`. Add only shared desktop runtime files to `docs/runtime.json`. Platform launchers are selected in `docs/package.mjs`. Run `node docs/package.mjs` from a clean commit before building the Debian package.

---

## Pull Request Checklist

- [ ] When learning from another project, check its open and closed issues and its open, merged and closed PRs. Link relevant reports, reproduce the failure locally and keep a regression test. Record existing coverage and important differences in [Upstream regression checks](docs/upstream-regressions.md).
- [ ] Read [`.github/CODE_OF_CONDUCT.md`](.github/CODE_OF_CONDUCT.md) and [`.github/GOVERNANCE.md`](.github/GOVERNANCE.md).
- [ ] Keep PRs focused on one logical change and include a regression test.
- [ ] Run `npm test` (and `npm run build:deploy` if runtime/UI files changed) and verify 100% pass.
- [ ] Never include personal stream keys, tokens, recordings, or unredacted logs.
- [ ] Include desktop and mobile (390px) screenshots for visual UI changes.
- [ ] Update [`CHANGELOG.md`](CHANGELOG.md) for user-visible changes.

All contributions are licensed under **AGPL-3.0-only** ([`LICENSE`](LICENSE)). For security vulnerabilities, follow [`.github/SECURITY.md`](.github/SECURITY.md) privately rather than opening a public issue.
