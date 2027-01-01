# 247ctrl Glossary

Canonical terms used across the 247ctrl codebase, Mission Control UI, Pocket Remote, and documentation.

| Term | Definition |
| --- | --- |
| **Affiliate Drop** | A timed or pinned Live Shopping cue (`type: 'product'`) with an auto-detected affiliate URL (Amazon Associates, Shopify, LTK, Impact, etc.), automatic tag injection, scannable QR code, `/go/:cueId` click tracking, and proximate FTC `#ad` disclosure. |
| **Auto-Conform** | Ingest pipeline (`src/conform.mjs`, `X-Prepare: conform`) that checks an uploaded video against Clip 1's H.264/AAC profile. Matching files join immediately with zero re-encoding; mismatched files conform automatically in the background. |
| **Autopilot** | Scheduled automation engine (`src/workflow.mjs`) supporting **Always on**, daily/weekday broadcast windows, and **Encore** offline replay rules. |
| **Broadcast-as-Code Manifest** | A portable, secret-free JSON snapshot (`channel.247.json`, schema `247ctrl.channel.v1`) capturing channel identity, affiliate tags, playlist metadata, and workflow recipes—never stream keys. |
| **Channel Mode** | The simplified default dashboard view (`public/channel-mode.js`) designed around a 3-step streamer flow (Shows → Destinations → Interactive TV & Remote). |
| **Compliance Linter** | Real-time validator in `src/affiliate.mjs` that warns creators if affiliate drop copy uses high-risk Amazon Associates TOS phrasing (e.g., *"support the stream at no extra cost"*). |
| **Dead-Air Scanner** | Local FFmpeg `silencedetect` analyzer (`src/analyze.mjs`) that locates extended silent/AFK pauses in recorded VODs so creators can trim them losslessly. |
| **Encore** | Automatic live-handoff mode in Autopilot that polls your main Twitch channel (~every 30 seconds) and pauses your separate 24/7 replay channel whenever you go live, preventing split audiences. |
| **EPG (Electronic Program Guide)** | 24-hour cable-TV schedule (`src/epg.mjs`) projecting upcoming episodes into day-parted blocks (`Morning Warmup`, `Midday Showcase & Drops`, `Prime Time Fan Favorites`, `After Hours Archive`) rendered on `/watch` and exported as standard XMLTV at `/epg.xml`. |
| **Fragment-Safe Pairing** | Zero-trust QR handshake (`src/pairing.mjs`) that passes the one-time pairing secret exclusively in the URL fragment (`#t=...`), keeping tokens out of HTTP server logs, reverse proxies, and `Referer` headers. |
| **Local Vault** | Machine-local AES-256-GCM encryption layer (`src/vault.mjs`) keyed by `data/.vault.key` (mode `0600`) that encrypts stream keys, monitors, live URLs, and remote session tokens at rest. |
| **Mission Control** | The private web console at `/dashboard`, supporting both `Channel mode` and `Studio mode`. |
| **Pocket Remote** | Installable iOS & Android PWA (`/remote`) paired via QR code for controlling playout, pinning shopping drops, running polls, and viewing tally health from a phone. |
| **Playout** | Continuous media delivery from the shared FLV relay (`src/relay.js`) to one or more supervised RTMP, RTMPS, or SRT destinations. |
| **SAM 3.1 Spatial Hotspot** | Compact keyframe vector track (`src/hotspots.mjs`) anchored to a visible product on screen—optionally tracked offline-once via Meta SAM 3.1 (`SAM3_API_URL`) or a zero-GPU local anchor—and rendered as a 60fps pulsing beacon on `/watch` and OBS overlays. |
| **Shield** | Live-stream failover and decoded quality protection (`src/relay.js`, `src/continuity.mjs`). Detects full disconnects as well as 8-second frozen video, 8-second silence, or audio clock slip, switching cleanly to the backup playlist. |
| **Short Redirect (`/go/:cueId`)** | First-party public redirect route for Live Shopping drops that produces compact, fast-scanning QR codes and increments a privacy-preserving local click counter. |
| **Stinger / Bumper** | A short, Zero-GPU generated `"Up Next"` H.264/AAC transition clip (`src/stinger.mjs`) matched to Clip 1's exact video/audio profile. |
| **Stream Copy** | Remuxing H.264/AAC packets directly without decoding or re-encoding (`-c copy`), keeping CPU usage minimal during 24/7 playout. |
| **Stream-Safe Mode** | Optional pairing guard in `src/pairing.mjs` requiring explicit host approval in Mission Control or `247 approve <code>` before a newly scanned phone receives a session cookie. |
| **Studio Mode** | The advanced node-graph Mission Control view exposing full signal routing, lossless keyframe trimming, Shield drills, Warm Standby promotion, and raw activity telemetry. |
| **Warm Standby** | Pre-running a private rehearsal with a live relay before promoting it to public destinations via explicit confirmation without tearing down the active reader. |
| **XMLTV** | Standard XML Electronic Program Guide format served at `/epg.xml` for external TV guides, bots, and companion apps. |
