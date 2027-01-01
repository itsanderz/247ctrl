# Operating 247ctrl

For a private playback test or platform setup, use the [streaming guide](guide.md). This reference covers installation, storage, deployment and development.

## Replay integrations

For optional Twitch metadata updates, set `TWITCH_CLIENT_ID`, `TWITCH_USER_ACCESS_TOKEN` and `TWITCH_BROADCASTER_ID` in the private server environment. Use the replay account's user token with channel editing permission. This is separate from app credentials used for discovery. Replace expired credentials on the host. Enable updates in Archive → Delivery only after confirming the destination. Title changes can persist on Twitch after playback stops. Event reminders and title prefixes are ordinary local settings. Never store secrets there.

## Chat credentials and YouTube automation

Keep tokens in the private process environment. Restart the server after changes. The dashboard shows whether a route is configured. It checks actual permissions when making a request. Paired remotes and public guide clients cannot post replies or manage events.

- **Twitch** uses `TWITCH_CLIENT_ID`, `TWITCH_CHAT_USER_ID` and `TWITCH_CHAT_TOKEN`. The user token must match the sender and have `user:write:chat`. If separate chat credentials are absent, the broadcaster ID and Twitch user token are used. The destination comes from the IRC room tag. See [Twitch chat messages](https://dev.twitch.tv/docs/chat/send-receive-messages).
- **Kick** uses `KICK_CHAT_TOKEN` with `chat:write`, the numeric `KICK_BROADCASTER_ID` and `KICK_REPLY_CHANNEL` matching the configured lowercase chat slug or chatroom number. Verify both identify the same channel. The chatroom number and broadcaster ID are distinct. See [Kick chat](https://docs.kick.com/apis/chat).
- **YouTube** accepts `YOUTUBE_ACCESS_TOKEN` or the renewable set `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` and `YOUTUBE_REFRESH_TOKEN` from the channel owner. Use an authorized user grant for `https://www.googleapis.com/auth/youtube.force-ssl`. For long-running automation prefer the renewable set. OAuth can also read the configured chat. An API key alone enables reading only. See [live chat insertion](https://developers.google.com/youtube/v3/live/docs/liveChatMessages/insert) and [broadcast management](https://developers.google.com/youtube/v3/live/docs/liveBroadcasts).
- **TikTok** requires [TikFinity Desktop](https://tikfinity.zerody.one/tiktok/dapi) connected to the intended account on the same machine and network namespace as the 247ctrl process. Its local WebSocket listens on `127.0.0.1:21213`. A separate VPS or isolated container cannot reach a desktop on your PC through loopback. Disconnect before changing accounts.
- **TikTok replies** require [TikFinity’s Streamer.bot integration](https://tikfinity.zerody.one/streamerbot-integration). Enable pushing chatbot messages and connect TikFinity to Streamer.bot. Create a dedicated action using the documented chatbot broadcast sub-action and pass through the incoming `message` argument without overwriting it. Enable [Streamer.bot HTTP](https://docs.streamer.bot/api/http/requests/do-action) on loopback port 7474 and set `TIKTOK_REPLY_ACTION` to that action’s GUID. Keep both bridge services local. A 204 response confirms the action was accepted. Neither this bridge nor its acknowledgments are a native TikTok API.

Use a dedicated YouTube reusable ingest key for each managed output. Do not share that key with a second encoder or another scheduled event. Matching uses the authenticated account’s stream catalog. A changed binding or conflicting settings in Studio require review. Event details and management state persist locally across restarts. Management can resume during the scheduled window. Detach to stop automation. Live chat configuration remains independent of the event schedule.

## Local archive tools

**Archive → Plan** reads approved playlist and shelf entries. Search runs in a worker with an in-memory SQLite FTS5 index and a plain substring fallback. The index is discarded after a minute of inactivity. A query returns up to 40 results and scans at most 12,000 recordings, 32 MiB of normalized captions and 250,000 cues. Check the coverage counts. Search excludes the review inbox. A matching pool uses the displayed results only.

In **Archive → Plan**, the server detects the local engine and model. Choose **Download Tiny English** to request the [official English model](https://huggingface.co/ggerganov/whisper.cpp/blob/main/ggml-tiny.en.bin). Only a confirmed request downloads it. The server checks all 77,704,715 bytes against the pinned SHA-256 before installing `ggml-tiny.en.bin` in the private station directory. Installation requires free space and hard link support. Cancel or retry from the same panel. To install offline, copy the verified model there and choose **Check again**. Existing files are never replaced.

For another model or language, set `WHISPER_MODEL` to an absolute path to a local whisper.cpp model file readable by the server and restart it. This operator-managed override takes priority and disables the built-in download. Supply a compatible FFmpeg build with the `whisper` filter for recordings up to four hours, or put `whisper-cli` on PATH for recordings up to 15 minutes. The CLI path buffers mono audio in memory. In Docker, supply a compatible engine in the image and persist the station data volume. For a custom model, mount the file read-only and use its absolute path inside the container. Check for `signature` in `ffmpeg -filters` for visual comparisons. Run one analysis at a time and monitor CPU during playback.

The private data directory holds the latest original caption text in `<id>.caption-source` and normalized viewer captions in `<id>.vtt`. Include both in protected backups. A replacement supersedes the previous pair. Recovering text truncated by an older release requires the original file.

## Remembered schedules

Persist the station data directory. The scheduler stores the opt-in and last processed UTC interval in `state.json`. It records each occurrence before requesting a switch. If the write fails, it skips the start and records a storage warning. Backward clock corrections cannot replay a recorded request. A crash between the write and the handoff may skip a start. Interrupted votes and pending automatic requests are never replayed.

A saved schedule controls the order of eligible playback. It does not enable Autopilot or `RESUME_BROADCAST`. Check the waiting reason in **Archive → Playlists**. To rehearse recovery, enable **Remember schedule** while stopped, restart the host, check that the station is still idle, then start private playback. Turn off automation to remove the saved preference.

The C++ planner uses whole microseconds, groups related recordings and rounds conservatively. Small fractional pools and common duration units can be solved exactly. Larger pools have a fixed search budget so irregular durations may leave avoidable gaps. A rotating pass respects the time between scheduled UTC starts. Playout waits for the current clip to finish and may run behind the forecast.

## Guide identity and coverage

Back up `guide.id` with the station data. Each fresh station generates its own XMLTV ID. To preserve an existing DVR mapping, set `XMLTV_CHANNEL_ID=247ctrl.local` before upgrading. Give each separate channel a distinct ID. A custom ID accepts 1–100 letters, digits, periods, underscores or hyphens.

`/api/public/epg` returns a preview capped at 80 entries. Request `/api/public/epg?hours=24` or `/epg.xml` for up to 4,096 entries. A very short loop can hit the cap before 24 hours. Check `throughMs` and `truncated` in JSON or the `X-247-Guide-Truncated` XML response header.

## Independent heartbeat

Update the observer first. To distinguish sustained playlist fallback from the expected live feed, set `HEARTBEAT_FALLBACK_SECONDS` on the sender to a positive whole number of seconds, for example `120`. While sending with a live source configured, a prolonged fallback sets a boolean flag. The observer reports `fallback` and HTTP 503. Interrupted delivery takes priority. Leave the variable unset for count-only monitoring.

Run `node watch-channel.mjs` on a different machine with an independent network path. It listens on loopback port 3248 by default. Put only its `/heartbeat` route behind an HTTPS proxy. Set a random shared `HEARTBEAT_TOKEN` of at least 24 characters on both machines. Set `HEARTBEAT_URL` to that HTTPS route on the playout host. Optional `ALERT_URL` on the observer accepts HTTPS JSON POSTs with status and ageMs. The observer prints transitions locally and retries failed alerts. Keep all credentials out of logs.

The sender posts output counts every minute, including when idle. It sends no titles, chat or stream keys. The observer distinguishes idle, sending, interrupted and missing. After more than 150 seconds without a heartbeat it reports missing. Authenticated GET on the same path with the shared bearer token returns HTTP 503 for missing, waiting or interrupted. Monitor the observer separately. Local tests count as idle. Delivery history retains 1,500 events in `delivery-history.json` under the data directory. Slots refer to the destination order at the time. Silence during a host outage is unobserved time.

## Incident webhook

Optionally set ALERT_WEBHOOK_URL in the server’s private environment to an HTTPS endpoint accepting JSON with a single content field, such as a Discord webhook. Restart the server or recreate the Compose service. Keep the URL secret.

During broadcasts the server reports detected input, reader and output problems and recoveries. Messages identify outputs by number and omit keys, URLs and filenames. The server sends one alert at a time with a five-second timeout and no redirects. Network failures, HTTP 408, 425, 429 and server errors get up to six retries, starting at five seconds and tripling each time. Retry-After can extend a delay up to one hour. A slow endpoint delays later alerts. Check the waiting count and Activity for failures.

The private alerts.json file holds up to 100 pending messages across restarts. If full, new alerts remain in Activity only. A different webhook URL cannot receive this backlog. Delivery can repeat if a response is lost. Check disk space if Activity reports memory-only alerts. Use an independent uptime monitor to detect a host outage.

## Upgrade to 0.9.0

Use the dashboard for large files. The legacy single-request upload API retains a 10 GB limit. Keep the data directory on a filesystem supporting hard links and atomic renames. Back up paused upload metadata and its hash journal together with the partial file. A paused 0.4 upload can finish after upgrade. Use the original backup when rolling back.

Stop playback and disarm schedules before maintenance. Stop the server. Take a private backup of the entire data directory or Docker volume, including credentials and media. Keep the old version. Extract the verified ZIP into a separate directory, point it at the intended data directory or volume, then start one instance only. For Compose, preserve the project name and existing volume. Check the queue and destinations, then run a private test before approving any broadcast. To roll back, stop the new instance and restore the original backup with the old version. Never start two publishers with the same keys.

Browser clients sending a public start must pass the opaque `review` returned by `/api/state` in the JSON body. For a public workflow use the value from the workflow preview. If rejected, show the updated route and ask again. Existing non-browser automation without Origin can continue its existing API calls. Treat the dashboard as a trusted operator surface and keep it private.

## Deploy from a browser

Select **Guided server setup** on the homepage. Use a trusted HTTPS copy of this page or the local launcher. Paste a read/write token from a dedicated Hetzner project and select **Check project**. If it finds an existing server, use the original password. Otherwise review live prices, save the generated password with username 247 and confirm the order. Wait for the server address before closing the browser. Bookmark the HTTPS dashboard, then revoke the temporary project token. Never ignore a certificate warning.

The browser calls Hetzner directly. The server gets a password verifier, not the project token. The installer provisions one Ubuntu x86 VM named stream-247 with local storage and public IPv4. Your local media, keys and settings are not transferred. A second order in the same project checks for the existing server. Use the original password to sign back in. If creation is interrupted, inspect the Console before retrying. There is no automatic password recovery or cross-server redundancy. Installation failures still incur charges. To stop charges, back up your data and delete the VM and check for any remaining IPs or volumes in Hetzner Console.

On this VM the Node process runs on loopback under systemd. Nginx serves HTTPS with a Let's Encrypt IP certificate and a renewal timer. Only the certificate challenge is available over HTTP. The public readiness endpoint reports a boolean. Dashboard and source require authentication. SSH is blocked by the guest firewall. For recovery use the provider's web console. Setup logs are in the install247.service journal. Three startup attempts are allowed per hour. The media directory is /var/lib/stream247. Keep backups and plan OS, runtime and app updates separately.

An explicitly started broadcast resumes from the beginning of the playlist after a service restart. Stop stream clears that intent. Local test never enables resume. A new deployment starts empty and offline. Live inputs still need an accessible RTMP ingest. The automated setup is experimental until verified against a paid Hetzner project.

For guide changes run `npm run build:docs`. For release builds with Python 3 and its standard lzma module installed, run `npm run build:deploy` after changing runtime or dashboard files. The generated deploy/payload.js includes the compact cloud app. The installer does not use the private GitHub repo. Use `python3 deploy/static.py` to package a standalone HTTPS deploy site. Publish the ZIP contents at the root of a trusted static host without analytics, injected scripts or third-party dependencies. Do not open the raw HTML from disk. The app also serves this page at /deploy in both local and marketing modes.

## Start

Start with the [desktop setup guide](guide.md#local-setup). New Windows and Linux installations use the current user's application data directory. Preserve that folder, including the vault key, across upgrades. Use the same launcher on every start.

After a forced shutdown, restart the private server normally. It checks for abandoned temporary playlists before resuming playback and rebuilds scheduled switches from saved state. Cleanup checks process IDs on the local machine, so use a separate data directory for each host. Startup leaves older pending files without an owner ID alone.

- On a machine with a Docker library, keep the same project directory name. Start Docker before launching 247ctrl. Stop with `docker compose stop` and upgrade with `docker compose up -d --build --wait`. Do not delete the media volume.
- Use SETUP_MODE=native or SETUP_MODE=docker to select a runtime explicitly. These runtimes have separate storage. Linux packages install the application under /usr/lib/247ctrl. Docker users should continue starting Compose from their original project directory.
- For AI assistance, attach the extracted package and paste docs/SETUP.txt. Codex users can install skills/setup-247 under ~/.codex/skills/ and request `$setup-247`. The prompt also works directly from the folder without installing a skill.
- Verify readiness with `curl -fsS http://127.0.0.1:3247/api/health`. Twitch readiness is separate and optional. This checks local tools and HTTP service only.

## Clean up legacy pending queues

Run `node bin/247.mjs cleanup-queues` from a source checkout or unpacked release to preview eligible files and their total size. The command prints counts without revealing paths or recording names. It defaults to the project's `data` directory. Set `DATA_DIR` to the library your server uses and `PORT` to its dashboard port (default 3247). Native desktop installations typically use `%LOCALAPPDATA%\247ctrl\data` on Windows or `$XDG_DATA_HOME/247ctrl/data` on Linux, where `XDG_DATA_HOME` defaults to `~/.local/share`.

Only regular files with one link named `next-<UUIDv4>.txt` qualify. A file must be older than eight days, at most 1 MiB, and contain only complete entries in the original queue format. The extra day allows for clock differences beyond the seven-day scheduling window.

**Stop every server using this library before applying cleanup.** A switch waiting for the end of a clip has no fixed deadline. Run `node bin/247.mjs cleanup-queues --apply` to rescan and remove eligible files. The command reserves the configured loopback address and port during removal. It cannot detect servers on other ports, hosts, or containers. Files that change during inspection are skipped. Preview again if a file was locked.

## Manual setup

Install Node.js 22+ and FFmpeg including ffprobe, then run `npm start`. Alternatively run `docker compose up -d --build`. Visit http://127.0.0.1:3247/dashboard. For a remote Docker deployment use an SSH tunnel like `ssh -L 3247:localhost:3247 user@server`. Stop using Ctrl-C or `docker compose down`.

Keep the control port private. The default local dashboard has no login and is intended for a trusted local operator. Anyone with access can add or delete media and initiate streams. Destination credentials are stored in plaintext in data/state.json and appear in FFmpeg process arguments. Use a single-tenant host and only trusted media. Never publish the data directory. Back it up separately. The Docker volume persists through normal shutdown.

1. Add matched H.264/AAC MP4 clips, up to 100 GB each through the resumable dashboard uploader. Use consistent stream layout, frame rate, audio, resolution, time base, GOP and bitrate. Only some compatibility checks are automatic.
2. Arrange videos with the arrows. Click the title for a preview. Local test loops packets into a null sink without publishing.
3. Add full RTMP or RTMPS destinations, including keys. Review & go live sends the playlist to every listed output. Check each platform's own ingest dashboard. 247 runs one FFmpeg stream-copy process per destination and reports process progress, not viewer delivery. Enable **Check automatically** with a playback address to verify each receiver independently. After a disconnection, the incident stays open until a clean receiver sample. With manual checks, repeat a failed check yourself. Each failed destination retries independently starting after half a second for an established connection or two seconds for a new one and increasing by 1.5× up to 30 seconds, then every five minutes after 15 retries. A minute of operation resets the failure count. Stop cancels retries. Check access and destination settings during extended outages. Local playout does not resume automatically by default.
4. The homepage graph is a simulation. Managed hosting is planned.

## Live takeover (experimental)

Send OBS to a trusted ingest server such as MediaMTX. In the dashboard save its RTMP or RTMPS **read URL** under Live takeover. The app pulls from this server. Use a different URL for each broadcast destination. The live key has the same storage and process visibility as destination credentials. Local test also pulls live when configured. Select Use playlist only while stopped to disable takeover.

The backup runs continuously. The switcher waits for fresh audio and video and an H.264 keyframe before switching. Both inputs must use matching AVC parameter sets (SPS and PPS) and AAC configuration. Use the same encoder settings and two-second keyframe interval for all clips and live. Newly uploaded files must have exactly one 8-bit 4:2:0 H.264 video track followed by mono or stereo AAC-LC at 44.1 or 48 kHz. Older uploads are not revalidated. Test the actual OBS profile before broadcasting. If the live configuration is incompatible, the playlist stays on air. There is no automatic transcoding.

The relay keeps a publisher per destination and rebases timestamps across switches. A short freeze is possible while detecting a stall or waiting for a keyframe. Watch the receiver for audio sync and platform-specific ingest behavior. A host failure takes down both inputs. The dashboard shows the selected source, switches and publisher progress. The supervisor restarts publishers after 20 seconds without initial progress or 10 seconds without additional frames.

## Marketing site only

For the optional setup videos, configure `WINDOWS_TUTORIAL_ID` and `LINUX_TUTORIAL_ID` with the 11-character IDs of reviewed YouTube uploads. Leave unset to hide the buttons. Unlisted links can be forwarded. Keep names, keys, paths to personal folders and actual broadcasts out of the recordings. The hosted site only loads a privacy-enhanced YouTube player on request. There is no automatic video, remote thumbnail or video file in the release. Update the privacy notice for the embed and provide captions.

The optional [newsletter](newsletter.md) uses a separate, confirmed subscription. Never import the Cloud waitlist or feedback contacts. The app does not send product usage telemetry to the newsletter.

Use `SITE_ONLY=1 npm start` for a separate instance with admin endpoints disabled. Put it behind HTTPS with throttling before collecting public signups. The local waitlist writes email and time to data/waitlist.jsonl. It doesn't send invitations. Supply a privacy notice and a removal/contact process before public launch. PORT, BIND and DATA_DIR are configurable. Do not expose a dashboard instance to the Internet.

## Development

Run `npm test` with FFmpeg installed. The suite generates a short synthetic video, uses temporary storage and binds only to localhost. From a source checkout, `/source` packages the reviewed files in `docs/source.json` and excludes operator data. Desktop downloads use the smaller `docs/runtime.json` list and one platform launcher. Their `/source` link opens the complete GitHub archive for the packaged commit and requires internet access.

Queue validation, QR encoding and large top-rated guide projections ship as C++17 compiled to WebAssembly. Each module uses one fixed 64 KiB page with no host imports. Node loads the prebuilt modules on demand.

After editing C++ sources, run `npm run build:wasm` and commit the rebuilt `bin/*.wasm` files with their sources. This maintainer build uses Clang with the wasm32 target and wasm-ld (tested with LLVM 21.1.8). Set `CXX` to the clang++ executable if needed. Run `npm test` before updating the deployment pin.

247 code is licensed under AGPL-3.0-only. See LICENSE. Geist and Geist Mono are distributed under the included SIL Open Font Licenses. The example landscape is AI-generated. Platform names and marks belong to their respective owners. FFmpeg is an external program with its own build-dependent licensing. This project is independent of the streaming platforms.

## Release testing

Pull requests, pushes to main and candidate packaging run `npm test`. The Ubuntu runner verifies the MediaMTX 1.23.0 archive checksum and exercises real FFmpeg, loopback RTMP and nginx. Locally, set `MEDIAMTX` to the executable path for the live outage tests and `TEST_NGINX` to the nginx binary for proxy checks on Linux. Run one suite at a time because the receivers share fixed loopback ports.

- `npm run test:failures` exercises interrupted downloads, dpkg repair, a lost certificate retry timer, HTTPS readiness, publisher restart, Stop persistence and media failures. The installer runs in temporary directories with substituted package, certificate and service commands. An in-memory provider also exercises the release drill and its cleanup paths.
- `npm run test:major` is an offline preflight. It packs the checked-in installer with the test observer, checks the shell scripts and byte limits, and generates two synthetic FFmpeg clips. Neither command reads local.env or orders infrastructure.

### Continuous operation tests

| When | Run | What it checks |
| --- | --- | --- |
| Every change | `npm run test:accelerated` | Clock changes, scheduled starts, playback timestamps, capacity limits and failure recovery. Already included in `npm test` and CI. |
| Major changes | `npm run test:stress` | 30 minutes of continuous edits and concurrent searches with three recovery cycles. For an hour use `npm run test:stress -- --minutes 60`. |
| Scheduled switch drill | `npm run test:switches -- --seconds 150` | Delayed commits, cancellation and forced rollback. Omit the duration for repeated switches over 48 hours. |
| Observation | `npm run test:soak` | 48 hours of paced traffic with hourly recovery. For three days use `npm run test:soak -- --hours 72`. |
| Isolated release check | `npm run test:certify` | At least 48 hours on an otherwise idle machine, with packet tracing and no injected faults. |

**Accelerated checks** use local synthetic media and virtual clocks. The scheduler runs 84 days of five-second Autopilot ticks and one-second program ticks. It then jumps between boundaries to check a full 400-year calendar cycle. The relay checks both 31-bit and 32-bit reader clocks with continuous and late-joining publishers. FFmpeg reads a sample of these windows. Other tests fill viewer histories, interrupt saves, simulate a month of publisher retries and cycle 500 real search workers. These checks cannot establish elapsed uptime, long-term memory use or delivery by an external service.

**Real-time checks** require FFmpeg, FFprobe and a temporary directory that supports hard links. Keep the computer awake. The two longer tests run a separate local server, five 720p30 receivers, 10,000 synthetic recordings and 6,000 caption files. Each edit checks the new text, the old text, a common term and an absent term. The stress test writes continuously under load and can generate significant disk traffic. The soak test uses longer recordings, searches about every five seconds and normally saves about once a minute. Both pause searches for 70 seconds to retire the worker, then verify a fresh worker under load. Video, audio and dashboard polling continue during the pause. Allow extra time for setup, warm-up and cleanup.

For a short rehearsal use `npm run test:soak -- --seconds 150`. The runner prints progress about once a minute. Check for a final `"result":"passed"` with the requested duration and exit code zero. It checks each receiver for stalls of two seconds or more, at least 27 fps and 38 audio packets per second on average, dashboard progress, publisher health, server memory below 512 MiB and growth below 128 MiB from the warmed baseline. A short rehearsal only verifies the duration it ran.

Keep certification separate from builds, backup jobs, stress tests and other broadcasts. Updated benchmark runners reserve loopback port 32471 until exit, including during cleanup. Older runners and unrelated programs do not participate. Check the machine before starting. Only a successful isolated run with `"certified":true` qualifies. Preserve the final output and the tested revision together.

The switch drill moves a recording, cancels one scheduled change, then alternates successful changes with failed state saves after the playlist has been replaced. The disposable host holds each replacement for 1.5 seconds. The drill compares the expected order with the actual file and the on-air recording. The switch drill and certification both require publisher, decoded receiver and observer intervals under 180 ms and continuous decoded video timestamps. The dashboard reports request time separately from the time between accepted updates, which includes a simulated 500 ms client delay. Only the measured overlap with a deliberate hold gets a bounded allowance. Overlapping requests are timing clues, not proof of cause.

For a three-minute slow-storage drill run `npm run test:stress -- --slow-disk --seconds 180`. Only the disposable server sees the delays. Every history and activity flush waits an extra 800 ms. Each cold scan delays eight consecutive caption opens per hundred by at least 9 ms. The drill checks that the delays ran, keeps the five-second search deadline and fails on audio or video delivery gaps of 500 ms or longer.

To test slow recording reads, run `npm run test:stress -- --slow-reader --seconds 180`. The test holds the shared reader pipe for 195 ms about every three seconds. It verifies the delays ran, checks for skipped or repeated video timestamps on all five receivers and fails if a publisher or receiver reaches a 180 ms audio or video gap. Add `--slow-disk` to run both drills together.

Run `node scripts/benchmark-playout.mjs --stall-dashboard --seconds 23` to pause the disposable server's dashboard thread for 3.5 seconds. The test requires recovery, a recorded dashboard incident, uninterrupted video timestamps and audio and video gaps below 180 ms at the publisher and all five receivers.

Add `--trace-packets` to a drill to compare compressed packet reports (`compressedVideo` and `compressedAudio`) with decoded arrivals. Both reports pass through the same receiver process and can be delayed together. They cannot measure network timing directly. Repeat the original command without tracing to check for measurement overhead.

For a separate sender comparison, run `node scripts/benchmark-pacing.mjs --seconds 32 --rounds 2 --fps 30 --load` with FFmpeg and a C++17 compiler. Repeat with `--portable` on Windows to isolate the timer effect and with `--fps 60` to check higher frame rates. The benchmark compares paced in-memory FLV delivery to five local TCP readers, checks byte hashes and pauses the controller. It excludes disk reads, RTMP and decoding. The native prototype ships only as benchmark source.

The `timing` field gives UTC start times and durations for the longest observed intervals. Compare input tags (`readerVideo`, `readerAudio`), writes to the publishers (`publisherVideo`, `publisherAudio`) and decoded arrivals (`video`, `audio`). Input gaps include deliberate pauses while the relay has enough media buffered. The `step` field shows the change in media time in milliseconds across the interval. Compare these with the server and test driver heartbeats, slow synchronous file operations and requests. Search groups distinguish startup, recovery after idle and warm searches. Overlap helps narrow an investigation but cannot establish a cause on its own.

Stop a foreground run with Ctrl+C. For a background run, set `PLAYOUT_STOP_FILE` to a different unused path for each run before starting. Create that file to interrupt just that run and let it clean up. Treat a stopped run or missing final result as incomplete. Use a separate checkout for a fixed-revision soak because a worker created after idle reloads its code from disk. These commands never publish or deploy.

### Optional paid drill for a major release

Leave the `hetzner-major` GitHub environment unconfigured until a paid test is approved. Before first use, restrict that environment to trusted release tags, require reviewer approval and put a dedicated test project's Read & Write `HCLOUD_TOKEN` in that environment only. Keep the token out of repository secrets. Check the [Let's Encrypt subscriber agreement](https://letsencrypt.org/repository/) before authorizing certificate issuance.

Manually dispatch **Major release streaming drill** on the reviewed stable tag `vX.0.0` with X at least 1 and matching package.json. Enter the exact tag as confirmation. For example, a maintainer releasing version 1.0.0 would use `gh workflow run major-release.yml --ref v1.0.0 -f confirm=v1.0.0`. Tag creation alone does nothing. Reruns, branches, prereleases, minor and patch versions are ineligible.

After local validation, one fresh pair in Germany and Finland runs the pinned installer, authenticated rehearsal, private RTMP delivery, audio and video loop checks, receiver outage, sender restart and a final reboot after Stop. The drill checks the combined gross hourly quote including both IPv4 addresses is below US$0.05. It limits active testing to 35 minutes and never retries an ambiguous order.

The workflow logs a random `qa-247-` run ID. Teardown checks the run label and resource names, removes the servers, firewall and network, and verifies automatic IP deletion. A second cleanup step runs even on failure. If the runner is lost or cleanup fails, check the dedicated project immediately for that exact `testrun` label and associated primary IPs. Billing can continue until removal.

## Import from Twitch

Install a current yt-dlp executable on the server PATH alongside FFmpeg, or rebuild the Docker image. Paste a public Twitch VOD link into Import from Twitch. Confirm you have rights to import and broadcast it. The dashboard downloads the entire recording regardless of the link timestamp. It selects a combined stream up to 1080p and remuxes it into MP4 without re-encoding. Manual imports allow 100 GB for input and output. Automatic discovery stays capped at 10 GB. Only one import can run at a time. Activity shows failures, including playlist mismatches. Keep the server running until it finishes.

No browser cookies or Twitch credentials are used. For restricted recordings you own, download the MP4 from Twitch Video Producer and use Add video. If Twitch changes its service, update yt-dlp. The integration test replaces the network downloader with a synthetic transport stream and exercises real FFmpeg and ffprobe.

## Resource use

Use Repeat to append another play without transferring or copying the media. This requires filesystem hard links. New identical uploads also share storage when supported, after hashing during ingestion. Deleting a playlist entry leaves the other links intact. Do not modify the underlying files in place. A fresh upload still needs temporary space for the whole file.

Preview requests support byte ranges. The dashboard pauses polling in hidden tabs and checks every 15 seconds when idle, every 1.5 seconds during playout or imports. Each destination needs a separate outbound stream. Capture or encode once and keep a consistent H.264/AAC profile to avoid transcoding. Leave Live takeover unset unless you need the continuous standby reader. The app stops both relay readers if every destination exhausts retries.

## Community inbox

Use a dedicated SITE_ONLY=1 deployment with private persistent DATA_DIR behind HTTPS. Do not share that volume with a broadcast server. Rate-limit submissions per client at the proxy. The app limits the entire inbox to 30 submissions per minute and pauses at 10 MiB. Rotate feedback.jsonl during maintenance before it fills. Keep access restricted to triage staff and delete resolved personal data when no longer needed.

From the project root with the same DATA_DIR, run `node docs/inbox.mjs` for previews or `node docs/inbox.mjs UUID` for a single full message including the optional reply address. Treat all submissions as untrusted. No notification emails or automatic GitHub posts are sent. Follow [triage](../.github/GOVERNANCE.md) to turn reports into issues.

For self-hosted copies, set COMMUNITY_URL to the official HTTPS community page. Local saves stay local. REPO_URL and SPONSOR_URL are optional public HTTPS links. Never include tokens in these settings.

## Browser MCP

Local clients connect on loopback. For remote deployments use a dedicated authenticated HTTPS origin like the browser installer. The Node service must bind to 127.0.0.1 with PUBLIC_ORIGIN set to the exact external HTTPS origin and ADMIN_DIGEST set to the SHA-256 hex digest of the full Basic credentials. Keep the credentials in a private environment file. The reverse proxy must preserve Host, Origin and Authorization. Do not cache or log credentials or request bodies. Apply request rate limits and keep internal ports private. The public marketing site has no MCP endpoints.

Expose /mcp and the OAuth discovery and registration routes on the same origin. Operator approval at /oauth/authorize and /oauth/approve requires the dashboard login on remote deployments. Challenge codes use S256 PKCE. Return addresses are restricted to HTTP loopback with an explicit port or the listed VS Code redirect endpoints. Browser approval expires in five minutes and a code expires in one minute. Keep client registration and approval on one instance.

Up to 16 grants persist in DATA_DIR/assistant-grants.json as token digests and callback metadata. Adding a seventeenth drops the oldest. Grants last 30 days. Revocation clears active HTTP grants and pending requests. Reconnect after expiry or revocation. Local stdio registration is managed separately by the desktop client.

## Public discovery

For a separate marketing deployment, set SITE_ONLY=1, use a fresh DATA_DIR outside the source tree, and set SITE_URL to the public HTTPS origin without a path. Never mount dashboard files or credentials into this process. Check /robots.txt, /sitemap.xml, /llms.txt and /llms-full.txt before submitting the sitemap. Local previews omit the sitemap and request no indexing. Treat the waitlist and feedback inbox as personal data.

## Workflow API and installer

The dashboard uses GET /api/workflow for status and POST /api/workflow with X-247 set to 1 and a JSON body. The same dashboard authentication applies. Never expose an unauthenticated port. The marketing site does not serve these endpoints. MCP has no permission to arm schedules.

The preview request below returns the selected clip count, first five titles, loop duration, UTC window and destination identifiers. It performs no external calls. Change the action to save for a paused draft. Use the editor for permission and broadcast confirmation. POST with action pause stops scheduled runs. Stop stream also disarms the schedule.

```json
{"action":"preview","recipe":{"version":1,"channel":"","order":"playlist","limit":0,"start":"09:00","minutes":60,"target":"rehearsal"}}
```

Recipes accept playlist, recent (reverse queue), shuffle, rotation and variety (continuous only). Limit is 0–500, duration 1–1440 minutes, target rehearsal or broadcast. Weekly variety applies the limit before expanding the queue. Preview count and seconds cover the complete loop. An arm request for broadcasting requires confirm set to true and outputs matching the preview IDs in order. A channel requires authorized set to true. Never reuse permission from an imported recipe. Save, arm and pause are privileged actions.

### Installer revisions

Commit all runtime assets first. In a second commit, pin that full revision and the asset SHA-256 values in `deploy/install.sh`. Run `npm run build:deploy`, `npm test` and the offline `npm run test:major` check. Verify the [pinned files](README.md#updating-the-browser-installer) on raw.githubusercontent.com after pushing both commits. A download or digest error stops installation. Existing installations do not update automatically.
