# 247ctrl Architecture

This document defines the ownership boundaries, security guarantees, data flows, and runtime architecture of **247ctrl**. It is designed so any contributor or security reviewer can audit the entire codebase in minutes.

## Core Design Principles

1. **Zero External npm Dependencies:** `package.json` ships zero third-party runtime dependencies. Every feature—AES-256-GCM encryption, SSE event bus, ISO/IEC 18004 QR code generation, XMLTV EPG, affiliate compliance, and zero-trust pairing—uses Node.js 22+ built-ins plus system binaries (`ffmpeg`, `ffprobe`, optional `yt-dlp`).
2. **Stream Copy First (0% Re-Encode Fast Path):** Playout copies pre-matched H.264/AAC packets directly into RTMP/RTMPS/SRT publishers so a single low-cost CPU can run 24/7 with minimal power. Mismatched uploads are conformed once at ingest (`src/conform.mjs`).
3. **Iceberg UX:** Default users see a focused 3-step `Channel Mode` (`public/channel-mode.js`) while power operators switch to `Studio Mode` (node-graph canvas, lossless trim, Shield drills, Autopilot schedules) without leaving the same state engine.
4. **Radical Secret Isolation:** Stream keys, ingest URLs, OAuth secrets, and remote session tokens never appear in `/api/state`, `/api/diagnostics`, `/api/manifest`, `/api/logs`, `/watch`, or MCP responses.

---

## System Topology & Trust Boundaries

247ctrl enforces **four strict HTTP/security boundaries** inside `server.js`:

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                          HOST ENGINE (server.js)                        │
│  Node.js 22+ ESM · Local AES-256-GCM Vault (data/.vault.key, mode 0600) │
├──────────────────┬──────────────────┬──────────────────┬────────────────┤
│ 1. ADMIN SURFACE │ 2. REMOTE SURFACE│ 3. PUBLIC SURFACE│ 4. MCP SURFACE │
│ /dashboard       │ /remote          │ /watch           │ /mcp           │
│ /api/* (full)    │ /remote/pair     │ /watch?overlay=1 │ Read-only      │
│                  │ Scoped control   │ /epg.xml         │ diagnostics    │
│                  │ APIs only        │ /go/:cueId       │                │
│                  │                  │ /api/public/*    │                │
├──────────────────┼──────────────────┼──────────────────┼────────────────┤
│ Auth: Loopback   │ Auth: Fragment-  │ Auth: None       │ Auth: Local    │
│ peer+Host OR     │ paired HttpOnly  │ (zero secrets,   │ OAuth / stdio  │
│ HTTPS Basic Auth │ cookie / Bearer  │ rate/vote/clicks │ grant (30-day  │
│ (ADMIN_DIGEST)   │ (src/pairing.mjs)│ only)            │ revocable)     │
└──────────────────┴──────────────────┴──────────────────┴────────────────┘
```

### Boundary 1: Admin / Host (`127.0.0.1` or `PUBLIC_ORIGIN` + `ADMIN_DIGEST`)
- Full access to media uploads, stream key configuration, vault-backed settings, Autopilot, Shield drills, and remote device management.
- Dashboard and remote clients allow one active state read and combine subsequent requests into one follow-up. They send `X-247-Delta: 1` and `X-247-Library: initial` to `/api/state`, then pass the returned `libraryRevision` on later reads. The server keeps a bounded history of changes (128 entries, counting each edited video as an extra entry). Restarts, failed saves and expired revisions trigger a fresh library. Settings have a separate `stateRevision`. Every read supplies current queue review tokens and live status. Clients without these headers still receive complete snapshots.
- When `BIND=0.0.0.0` (e.g., `247 start --lan`), `server.js` validates **both** the TCP peer IP (`req.socket.remoteAddress`) and the `Host` header. Unpaired LAN peers receive `401` on `/dashboard` and all admin endpoints, preventing Host-header spoofing on shared Wi-Fi.

- Clients send `X-247-State` after receiving a complete configuration. When it matches the server revision, the client can reuse settings, guide blocks, sponsor rotation, destination labels, quality policy and storefronts. A partial or mismatched configuration triggers a full read. The free-space display can reuse a sample for up to two seconds outside active uploads. Polls after one second refresh it in the background. Admission checks still read the disk directly.
- Playlists over 80 entries mount up to three blocks of 16 rows. Only offscreen space uses an estimated height. Controls use the original clip IDs and playlist positions.

### Boundary 2: Zero-Trust Mobile Remote (`src/pairing.mjs`, `/remote`)
- Pairing uses a short-lived invite (5 min TTL) where the bootstrap token travels **only in the URL fragment** (`#t=...`). Because browsers never transmit URL fragments to servers or reverse proxies, secrets stay out of HTTP access logs and `Referer` headers.
- `public/pair.js` strips `#t=...` via `history.replaceState` immediately upon load and exchanges it over `POST /api/remote/claim` for an `HttpOnly; SameSite=Strict` session cookie (`247_remote`) backed by an AES-256-GCM encrypted session file (`data/.remote-sessions.json`).
- **Stream-Safe Mode:** When enabled, scanning a QR code creates a pending approval entry rather than immediate access; the host must approve in Mission Control or via `node bin/247.mjs approve <code>`.
- Paired devices can access only `isRemoteSurface` routes (playback control, queue reorder, drops/cues, polls, SSE)—never stream key retrieval or destructive server settings.

### Boundary 3: Public Viewer Surface (`/watch`, `/epg.xml`, `/go/:cueId`, `/api/public/*`)
- Safe to share with live audiences or embed as a transparent OBS Browser Source (`/watch?overlay=1`).
- Exposes only public channel metadata (`channelName`, `disclosure`, `affiliateDisclosure`, `nowPlaying`, `upNext`, `poll`, `activeCue`, `reactions`, `topRated`, 24-hour EPG).
- `GET /go/:cueId` validates the stored HTTPS destination, increments the cue's local privacy-safe click counter, emits an SSE update, and issues a `302` redirect with `Referrer-Policy: no-referrer`.

### Boundary 4: Read-Only AI Diagnostics (`mcp.mjs`, `src/assistant.mjs`, `src/diagnostic-tools.mjs`)
- Exposes sanitized operational telemetry (mode, uptime, queue length, free disk, per-output retry/FPS health, failover state) via MCP.
- Explicitly strips all filenames, destination labels, stream keys, and free-text fields before crossing the boundary.

---

## Media Playout & Continuity Pipeline

```text
  [MP4 / MOV / MKV / Twitch VOD]
                │
       (src/conform.mjs if needed)
                ▼
     [Verified H.264 + AAC Library]     [Live RTMP/SRT Input (OBS)]
                │                                    │
                └────────► [src/relay.js] ◄──────────┘
                       Shared FLV Relay & Shield
                   (Monotonic 49-day unwrap + 8s freeze/
                    silence detection + 1.0s failover)
                                 │
              ┌──────────────────┼──────────────────┐
              ▼                  ▼                  ▼
     [src/supervisor.js] [src/supervisor.js] [src/supervisor.js]
       Twitch RTMPS       YouTube RTMPS      Kick / SRT #3..5
      (Isolated retry)   (Isolated retry)   (Isolated retry)
```

- **Shared Reader & Relay (`src/relay.js`):** Reads the active playlist (and optional live input) once, maintains monotonic FLV timestamps across 32-bit wrap boundaries (~49.7 days), and fans packets out to all publishers.
- **Zero-Drop Queue Replacement:** Writes a validated `next-<uuid>.txt` concat manifest, pre-opens a replacement reader, verifies frames before retiring the active reader, and cuts cleanly at a keyframe boundary (`now`, `end`, or scheduled timestamp).
- **Per-Destination Supervision (`src/supervisor.js`):** Each output runs in an isolated supervisor with exponential backoff (`2s → 300s`) and optional independent receiver probing (`verify`) so a single platform outage never disrupts healthy sibling destinations.

---

## Interactive Commerce, Affiliate & SAM 3.1 Architecture

1. **Zero-Re-Encode Post-Editing (`src/cues.mjs` + `src/bus.mjs`):** Timed cues (`product`, `chapter`, `callout`) live in `state.cues[videoId]` and trigger over real-time SSE (`/api/public/events`). Adding or updating a product drop never touches the video file or interrupts playout.
2. **Affiliate Commerce & FTC Compliance (`src/affiliate.mjs`):**
   - Auto-detects network (`amazon`, `shopify`, `ltk`, `impact`, `epic`, `custom`, `direct`).
   - Injects the creator's saved `settings.amazonTag` onto `amazon.*` URLs and optional `settings.utmSource` onto non-shortener links.
   - Lints drop text against high-risk Amazon Associates TOS violations (e.g., *"support the stream at no extra cost"*).
   - Emits proximate `#ad · Paid Link` badges and channel-wide statutory notices automatically.
3. **Offline-Once Spatial Hotspots (`src/hotspots.mjs`):**
   - When `SAM3_API_URL` is configured, `trackHotspot()` sends a single tracking request (`model: 'facebook/sam3.1'`) at cue creation time and stores compact normalized `(x, y, w, h, polygon)` keyframes.
   - At broadcast time, `/watch` and `/watch?overlay=1` interpolate polygons smoothly at 60fps in the browser with **0% server GPU cost**.
   - Without an external SAM 3.1 endpoint, `src/hotspots.mjs` generates a clean zero-GPU local anchor track so spatial beacons work out of the box everywhere.

---

## Module Map

| File | Responsibility |
| --- | --- |
| `server.js` | HTTP server, 4-boundary auth/routing, CSP, API endpoints, SSE wiring |
| `src/relay.js`, `src/supervisor.js`, `src/continuity.mjs` | Shared FLV relay, live failover, cadence & receiver verification |
| `src/vault.mjs` | Local AES-256-GCM encryption at rest (`data/.vault.key`) |
| `src/conform.mjs`, `prepare.mjs`, `src/intake.mjs` | Auto-conform, FFmpeg optimization, resumable 100 GB uploads |
| `src/workflow.mjs`, `src/platforms.mjs`, `src/twitch.js` | Autopilot, Encore Twitch live check, archive discovery and bounded imports, Twitch IRC listener |
| `src/playout.mjs` | Committed queue clock, recording rotation and scoped position bookmarks |
| `src/archive-search.mjs`, `src/archive-media.mjs`, `src/whisper-setup.mjs` | Caption search, excerpt comparison, local transcription and verified model setup |
| `src/editorial.mjs`, `src/scheduling.mjs`, `bin/fit.cpp` | Archive review, recurring blocks and fitting whole recordings to the available time |
| `src/audience.mjs`, `src/epg.mjs` | `/watch` state, viewer polls, 1–5 ratings, reactions, 24h EPG & XMLTV |
| `src/cues.mjs`, `src/affiliate.mjs`, `src/hotspots.mjs`, `src/qr.mjs` | Live Shopping drops, affiliate tag/FTC engine, SAM 3.1 tracks, ISO QR |
| `src/pairing.mjs` | Fragment-safe QR pairing, topology discovery, encrypted remote sessions |
| `src/stinger.mjs`, `src/analyze.mjs`, `src/library.mjs`, `src/manifest.mjs` | Zero-GPU bumpers, silence and still-picture suggestions, read-only library, portable manifests |
| `mcp.mjs`, `src/assistant.mjs`, `src/diagnostic-tools.mjs` | Read-only MCP diagnostics server & local OAuth approval |
| `bin/247.mjs` | CLI entrypoint (`start`, `pair`, `approve`, `doctor`, `rehearse`) |
| `public/icons.js` | Shared zero-emoji bespoke 1.75px SVG icon registry |
| `deploy/build.mjs`, `deploy/install.sh` | Compact Hetzner cloud-init generator (<32 KB) with SHA-256 verification |
