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
                   (31/32-bit clock unwrap + 8s freeze/
                    silence detection + 1.0s failover)
                                 │
              ┌──────────────────┼──────────────────┐
              ▼                  ▼                  ▼
     [src/supervisor.js] [src/supervisor.js] [src/supervisor.js]
       Twitch RTMPS       YouTube RTMPS      Kick / SRT #3..5
      (Isolated retry)   (Isolated retry)   (Isolated retry)
```

- **Shared Reader & Relay (`src/relay.js`)** reads the playlist and optional live input once. Some FFmpeg builds reset the FLV input timestamp at 31 bits (about 24.9 days). The relay detects this near the rollover for each reader and also handles the full 32-bit clock (about 49.7 days). Each publisher starts at its own keyframe. Destination session limits still apply.
- **Playback isolation (`src/engine.mjs`)** keeps the shared readers, all qualities and the publishers on a dedicated Node worker. Media stays on that thread. The dashboard receives one outstanding status snapshot at a time. The worker and dashboard still share a process, CPU and storage. Direct FFmpeg playback keeps its own pacing.
- **Playlist pacing** starts with the first usable keyframe. Only packets released on the monotonic playback clock advance the clip and scheduled switches. The reader targets 4.2 seconds ahead. Active waits of 125 ms or longer can raise the target to 6 seconds. After 30 quiet seconds it drops by 300 ms every ten seconds. A reader pauses at its target, 768 tags or 4 MiB, finishing the current pipe read. A queue spanning less than a second has a 256-tag limit. High bitrates can exhaust the byte budget earlier. Long stalls rebase the clock to avoid a burst. Live input and the first seeked segment on resume keep their existing timing.
- **Queue replacement** prepares a private playlist, pre-opens a replacement reader and checks both tracks and a compatible keyframe. A scheduled time is the earliest permitted switch. Slow storage can delay the cut.
- **Per-Destination Supervision (`src/supervisor.js`):** Each output runs in an isolated supervisor with exponential backoff (`2s → 300s`) and optional independent receiver probing (`verify`) so a single platform outage never disrupts healthy sibling destinations.

---

## Continuous operation

The dashboard checks a shared playback heartbeat every 100 ms. If the worker exits or misses five seconds of progress, recovery waits for the old media processes to exit, verifies the active queue and all prepared qualities, then restarts at the beginning of the last known recording. This may repeat content. Repeated failures back off. Stop cancels recovery. Missing or changed recordings block the restart.

The desktop also checks its managed service independently. Its last heartbeat must indicate a continuous automatic broadcast on the shared engine. Reopening requires a full minute without heartbeats, valid samples for the same process and at most 2 ms of CPU time across that minute. A missing metric or sleep gap resets the observation. This conservative check can miss a busy loop. It protects a working playback thread when only the dashboard freezes.

The private `/api/diagnostics` response includes the current reader buffer and up to 20 recent playback incidents in memory. Entries record timing, process CPU and memory, reserve, queue pressure and slow reads without output addresses or recording names. Dashboard gaps over 400 ms, playback loop gaps over 250 ms, publisher intervals of at least 180 ms and worker failures are separate signals. Where supported, `threadCpuMs` measures CPU used by the delayed loop over that interval. A low value can indicate waiting for I/O or scheduling. These are local measurements. Use receiver checks to confirm delivery.

Metadata edits share a bounded write queue. For automatic program changes and persistent timed switches, 247ctrl flushes a private state snapshot before the final media scan. Each replacement owns a fresh shared gate. The dashboard can wait up to 80 ms for all readers to confirm readiness in the same turn as the final check. The playback worker waits asynchronously and continues draining the old source. At a clip boundary it gives a fast switch 35 ms to avoid flashing the next clip. A slow change can run into the next recording in the previously approved order.

Only an unclaimed reservation can expire. Once claimed, the dashboard checks the state revision and recording identities and performs synchronous file replacement or rollback. The worker checks all readers again before adopting any quality. If a reader dies during promotion, the worker exits and verified recovery follows the dashboard's final verdict. If restoration fails, recovery rebuilds the last accepted queue before reconnecting. A crash across several renames can leave mixed files on disk. Restart rebuilds playlists from verified recordings. Explicit control actions and the dashboard can still wait for durable storage.

Slow commits and rollbacks of 100 ms or more have separate incident entries. The in-memory context uses timestamped samples of CPU, free memory and an asynchronous library metadata probe. When available, Linux and Windows report committed memory and the commit limit. Windows uses a hidden, profile-free system counter reader after 30 seconds of playback. Missing counters are omitted. Time off CPU includes both waits and scheduling delays. The probe includes filesystem, thread pool and event-loop delays. These samples provide context and cannot identify a specific blocked system call.

Air history updates the visible library at each confirmed boundary. A single writer flushes a private snapshot asynchronously and keeps only the latest waiting checkpoint. A successful full-state save supersedes older checkpoints. The activity log has its own asynchronous writer. Both paths use temporary files and atomic replacement. An abrupt process or power loss can leave the newest in-flight history or activity entry unrecorded.

After search-worker expiry, a cold scan overlaps up to 12 caption reads. Speculative work covers at most 128 KiB of source data, with larger files read individually. The worker charges bytes and cues in catalog order, checks each descriptor before and after reading, and rechecks returned hits. Newly scheduled reads yield to a playback recheck under the scan's existing wait budget. SQLite batches updates in one in-memory transaction per scan. The same verified captions remain searchable if SQLite is unavailable.

Autopilot checks the active UTC window again after asynchronous preparation. A clock correction invalidates future-dated creator status and stale checks after sleep. The program view and scheduler both honor the last processed start, including across restarts.

Poll choices and per-recording rating corrections use in-memory keyed tags. The histories accept up to 262,144 distinct viewers per poll and 1,048,576 viewer–recording pairs per server process. At capacity, existing choices can still be changed. New entries receive an error. Closing or replacing a poll frees its history. Saved aggregate ratings survive a restart. Viewer identity tags do not.

The [continuous operation tests](operations.md#continuous-operation-tests) exercise simulated clocks on every change, sustained load for major changes and optional multi-day operation before releases. The two real-time modes share a loopback harness. It uses monotonic deadlines, tracks peak gaps incrementally and verifies that the search worker expires and reloads while playback continues.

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
