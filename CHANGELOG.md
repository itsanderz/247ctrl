# Patch notes

## 0.12.1 — Public beta candidate

**Sharing is optional and starts off.** Open **Feedback and support → Help improve 247ctrl** on the computer running your channel. You can enable either option independently.

- **Crash summaries** help us find failures. After you opt in, 247ctrl can send the latest new failure per component, including the error category and where it happened in the app. Detailed reports stay local.
- **Daily feature counts** show which actions succeed or fail, from previewing a playlist to scheduling a stream. Reports exclude videos, search terms, filenames, logs, account details and stream keys.
- **Review pending reports** shows what is waiting to be sent. Turning off an option clears its queue. We keep grouped totals for 30 days. [Read the privacy notice](https://get247ctrl.com/privacy).
- Watch the [Windows](https://get247ctrl.com/docs#windows-setup) or [Linux](https://get247ctrl.com/docs#local-setup) ZIP walkthrough in the setup guide. YouTube loads only when you choose to watch.
- The sample replay schedule now leaves space between the selected time zone and the first program.

**Updating from v0.12.0** — These beta downloads are unsigned. Stop playback and imports, back up your library and follow the [update instructions](https://get247ctrl.com/docs#updates-and-moving-your-channel). Try a private preview before going live. Crashes and interruptions are possible.

## 0.12.0 — Public beta

- On Linux, playback can reconnect after a worker stops even if the operating system still lists an exited FFmpeg process. Recovery still waits for active publishers to close and rechecks the recordings.

- Windows setup now explains the ZIP launcher, security warnings and an optional in-browser file check. You can keep using `Start 247.cmd`.
- Review recent crash details after restarting. Reports stay on your computer or server until you choose to share them.

- **Public beta.** Crashes and stream interruptions are possible. Try a private run before going live and keep your original recordings.
- The website can offer release news and streaming tips by email. Joining is separate from the Cloud waitlist, and all channel questions are optional.

### Windows desktop preview

- The direct desktop installer keeps your update rollout identifier on your computer. Automatic checks still contact GitHub for new releases.
- The private MSIX build keeps new recordings and settings in your home folder so you can reopen your library after reinstalling. It leaves updates to the Microsoft Store once distributed there. The preview is available for local testing only.

### Playlist changes during playback

- The current queue keeps playing while a scheduled change is checked and saved. If storage is slow, the switch can start late and you may see the beginning of another clip from the current queue. If the save fails, the player restores the previous queue. If it cannot restore every quality, it verifies and rebuilds the queue before reconnecting.

### Before you upgrade

- Stop playback and pause Autopilot. Back up the entire library folder, including its hidden key. Keep the previous installer until you have played a private test and checked your destinations. If you use a separate library drive, connect it before opening 247ctrl.

### A simpler first session

- The Windows desktop preview bundles the playback tools, remembers your library and keeps playing when you close the window. Reopen it from Start or the tray.
- Choose **Play sample video** to see the controls without connecting an account. Choose **Done** to close the sample. If you start a private playlist test, choose **Stop test** before connecting a destination.
- Try a playlist on the homepage using your own videos. Edits stay in your browser. Continue in an empty local Control room or save a private `.247demo` file for later. Review the videos before playback.
- The illustrated samples include rain, a lighthouse beam and aurora curtains. Sample effects pause with playback. The homepage skyline has a pause control and respects reduced motion.
- The setup guide suggests a download for your system, lets you copy your steps and explains which hosting options cost extra. All 247ctrl features remain free and open source.

### More reliable playback

- Playlist playback runs independently of the dashboard and reads farther ahead when storage slows down. Air history, activity, captions and viewer ratings can save while the playlist continues.
- If the playback worker stops responding, 247ctrl waits for old senders to close, verifies the recordings and reconnects from the beginning of the current recording. Check destination previews after recovery. Recent timing incidents appear in private diagnostics.
- Apply now keeps the current recording playing during verification. Scheduled changes follow the on-air clock and get priority over archive scans and Delivery checks. Every recording and output quality must pass. If the final check fails or exceeds one second at a scheduled boundary, the old playlist resumes.
- Fixed duplicate audio timestamps between recordings and an interruption after about 25 days on some FFmpeg builds. Some recordings with audio before video can now import without re-encoding after both tracks pass timing checks.
- Autopilot rechecks schedules and creator status after sleep or a clock change. The dashboard skips blocks that already ran. Open watch pages refresh at new blocks and receive fewer duplicate updates.
- Voting and rating histories use bounded memory. Retrying a rating after a storage error now saves it correctly.

### Faster archive searches and safer updates

- Up to four people can search the same captioned archive at once. Concurrent searches share file checks. The first search after a break reads multiple files at once, and results stay in library order. Dense matches use less memory.
- Signed builds can prepare updates in the background and wait for an idle channel. A failed startup can restore the previous working version. Unsigned previews require a manual update.
- The self-hosted installer verifies a specific release and keeps the previous version separate from the library.

## 0.11.0 — Search your archive and schedule recurring shows

- Windows, macOS and Linux downloads include a single launcher for the selected system. The desktop app opens directly to Mission Control. Get the full source from the Source link.

- Scheduled blocks can be remembered across restarts. The station waits for eligible playback, skips missed starts and keeps voting session-only. Turn off automation to remove the saved rule.
- The C++ planner refines fractional fits. Size a block to the next saved start, inspect shorter recordings to fill gaps and see weekday-specific limits on rotating blocks.
- Archive can download and verify Whisper Tiny English after confirmation or recognize an offline copy. Setup shows progress, cancellation and retry without restarting the server.

- Archive → Plan searches titles and time-coded captions, previews matches and fits approved recordings into a fixed or rotating block. Review the next seven days in UTC before saving. Playback and session automation stay under separate controls.
- Optional local Whisper transcription creates a private draft. FFmpeg can compare an excerpt with a longer recording. Neither tool changes your playlist. Caption imports now keep long cues and report malformed blocks. Watch and OBS refresh when captions change during a show.
- Scheduled starts report late and blocked switches without dropping later blocks. Rejected settings preserve the previous automation. Delivery flags early YouTube endings and blocked repeats. Heartbeat monitoring can alert on prolonged backup playback.
- XMLTV keeps a per-station ID, the current show's actual start and a longer forecast. Set `XMLTV_CHANNEL_ID=247ctrl.local` to retain the old DVR mapping. The Streamloop comparison now directs readers to check storage pricing at checkout.

- Channel and Studio share a collapsible sidebar, phone drawer and workspace search. Uploads show progress, completed actions show confirmations and reduced motion is respected.
- Archive keeps the playhead and unfinished edits while switching views. Failed tab loads offer a retry and leaving the editor silences the preview.
- Studio keeps upload controls in view, supports dropping MP4s and flags stalled or unconfirmed output. Phone pairing rolls back failed settings and clears expired invitations.

## 0.10.0 — Private playback and a redesigned control room

- Channel mode brings the preview, playlist and destination status together. Studio mode groups editing, routing, scheduling and recovery tools by task.
- Desktop release checks now exercise private playback from the packaged Windows ZIP and Linux desktop package on fresh installations.

- New channels can play a short recording privately from the first screen. Choosing a file adds a copy, prepares it and starts a private test. A sample works without a recording. On Windows, one prompt covers both downloads when Node.js and FFmpeg are missing.

- Regression checks now exercise installer interruptions and streaming recovery locally. A single manually confirmed major-release workflow covers the paid two-server test.

- After a reboot, guided setup restores a pending certificate retry before downloading packages. Waiting for the issuer no longer uses up the installer's restart allowance.

- Prepared qualities now switch together for edits, votes and scheduled blocks. Combined chat supports optional TikFinity and confirmed replies to one room at a time. YouTube outputs can manage one-off, daily or weekly events with a matching reusable stream.

- If a newly assigned IP has reached its certificate limit, guided setup waits for the retry time reported by the certificate authority and resumes automatically.

- Guided setup checks for unfinished Ubuntu package transactions after a reboot, repairs missing dependencies without allowing removals, and verifies package health before starting the stream service.

- Archive adds a private review inbox, multi-section replay edits, Twitch discovery, reusable playlists, scheduled blocks and boundary voting. Delivery adds per-output versions, optional Twitch metadata, receiver picture comparisons and a separate heartbeat observer. Connected chat readers can share a private conversation view.

- Guided setup reuses verified downloads after a reboot and writes replacement files before switching them into place. An interrupted package installation can resume without manual repair.

- Autopilot can preview what a returning viewer would see over seven days. Choose Weekly variety for an always-on channel to shift repeat times without cutting episodes or restarting playback between passes.

- Silent publisher stalls now count from the last media progress when reporting recovery time. Channel mode keeps the warning visible during a receiver recheck and after a reconnect until a new sample confirms healthy playback.

- A rejected start or failed playlist restore no longer leaves an unintended broadcast armed for the next reboot. Receiver checks report a fresh result after reconnecting, even if the previous connection had the same result.

- Guided setup checks regional capacity and rechecks pricing before ordering. It identifies powered-off servers and handles confirmed capacity rejections separately from lost order responses.
- Fresh server installations include both dashboard fonts. Uploads keep a 1 GB disk reserve, and the proxy allows more time for large recording verification.

- Large playlists now check recordings concurrently before starting. Stop can cancel those checks, and Autopilot waits for them to finish before reporting playback.
- The homepage offers guided server setup directly. The setup wizard distinguishes an installed dashboard from a desktop download and lets phone users pick the target computer.
- Hetzner setup checks for an existing server before quoting a new one, keeps failed checks retryable and verifies HTTPS before offering dashboard access. The standalone installer works from a subfolder.
- The sample video now leads directly to adding a recording. Mobile setup stays visible after upload, connection failures offer a retry and saving a first destination returns to the control room.

- Studio has separate views for signal routing, playlist editing, destinations, scheduling, backup and activity. Search recordings by title, undo removals and follow the same private test controls across both dashboard modes.
- Channel setup now explains upload limits and offers a direct route to resumable transfers. Episode edits stay with the selected recording. Shared dialogs, sponsor timing and mobile navigation work from the keyboard or touch.
- Autopilot opens with editable source and schedule settings, local-time previews and guidance for missing inputs. Dashboard and phone broadcast reviews expire when settings change or the server disconnects.

- Recording review now reads silence and freeze markers directly from FFmpeg filters so overlapping log messages cannot hide a break.
- Large top-rated TV guides now rank only the entries they can show. QR generation and legacy queue validation use faster, fixed-memory C++ routines shipped with the app.
- Large Studio, Channel mode and phone playlists now load rows as you scroll. Unchanged polls reuse settings and playlist totals while live status continues to refresh.
- Channel mode opens in a control room with file previews, playback progress, a searchable playlist and destination setup. Use the navigation menu for scheduling, Shield, activity and channel tools.
- Receiver checks reject late timeout results and large clock resets. Publisher failures can now explain duplicate senders, key rejection or network trouble without exposing the destination URL.
- Shield checks video entry points before switching and recovers from sudden clock jumps. Twitch imports skip known live or processing recordings and avoid incompatible renditions.
- XMLTV preserves fractional clip timing across programme boundaries and supplies fallback titles for blank labels.
- Shield keeps audio in sync when the first keyframe and audio arrive out of order. A live clock reset now waits for fresh tracks before switching back.
- Receiver checks flag long gaps in either audio or video. Late updates from failed senders and cancelled checks no longer overwrite a new attempt.
- Media preparation checks the actual container and pads short audio tracks. Failed Twitch imports wait for both workers to close before releasing their files.
- Short recordings keep their actual duration in the guide. XMLTV includes valid original air dates and rerun flags, and resume positions stay current on long loops.
- The dashboard and phone remote keep updating on slow connections during bursts of activity. Ratings, cues and clip edits now refresh only the affected episodes, and settings changes reuse the library.
- Archive scans now check up to three files at once. Large library copies run in the background, and dashboard and phone refreshes reuse unchanged library data.
- The guide, timed cues and ratings follow the playing queue through Autopilot runs and playlist edits. The guide marks estimated positions and withholds the current episode when readers disagree.
- The phone remote can move an episode to the front in one request. Limited playlists and read-ahead avoid repeated scans of the archive.
- The watch page identifies replays and shows an optional original air date and main channel link.
- Autopilot and Encore can resume at a recent keyframe after interruption. Least recently aired rotation favors unplayed recordings and groups identical copies.
- Channel mode shows each destination’s congestion, retries and receiver checks. Review suspected breaks before trimming a copy.
- Review recent Twitch archives and retry interrupted imports manually. Newly armed workflows allow up to 100 GB per recording with a disk reserve. The JavaScript SDK now requires an explicit authorization argument for manual Twitch imports.
- Compare 13 streaming products with linked pricing and updated bandwidth estimates.

- Preview older pending queue files with `247 cleanup-queues`. Stop all servers using the library and add `--apply` to remove verified files older than eight days.
- Large playlists build their TV guide faster. Repeated dashboard updates reuse unchanged activity logs and shopping QR codes, and uploads and streaming need fewer temporary buffers.
- After a forced shutdown, the private server clears abandoned temporary playlists on restart and restores scheduled changes from saved state.
- On Windows, scheduled and manual playlist changes can finish while FFmpeg is still reading the current queue.
- Windows bumpers use an installed system font when FFmpeg lacks a default font configuration.
- Documentation and deployment builds handle Windows line endings. Media tests can run without administrator privileges or Developer Mode.

## 0.9.5 — Desktop setup

- Windows x64 can run natively with verified per-user tools.
- Ubuntu and Debian users can install a desktop shortcut. Other Linux users have a dedicated launcher.
- The download dialog suggests a package and shows steps for the selected operating system.

- Open setup from the platform logos, browse guides separately and find community links under Support.
- Verify pinned installer assets before enabling guided server creation.

### Added
- **Channel Mode + Studio Mode:** Clean 3-step streamer onboarding with Auto-Conform uploads (`X-Prepare: conform`), local AES-256-GCM vault (`vault.mjs`), Zero-GPU `"Up Next"` bumpers (`stinger.mjs`), and local dead-air silence scanning (`analyze.mjs`).
- **Live Shopping, Geo-Aware Amazon Affiliate Commerce & FTC Compliance:** Automatic network detection (Amazon Associates, Shopify, LTK, Impact, Epic), US + 9-region Amazon OneLink storefront routing (`US/UK/DE/CA/JP/FR/IT/ES/AU`), real-time Amazon TOS & FTC compliance linter, proximate `#ad · Paid Link` badges, statutory disclosures, `/go/:cueId` short redirects with regional click analytics, and Meta SAM 3.1-ready spatial video hotspots.
- **Sponsor & Affiliate Gear Rotator + Brand Deal CSV:** Rotating lower-third carousel with impression, click, CTR, and region tracking plus formula-safe RFC-4180 CSV export (`/api/sponsors/report.csv`).
- **Unified Multi-Platform Chat Hub & 24-Hour EPG:** Simultaneous Twitch IRC, Kick Pusher WebSocket, and YouTube Live Chat listeners for `!vote 1/2`, `!rate 1-5`, and reactions alongside a 24-hour TV Guide (`/watch` & `/epg.xml`).
- **Zero-Trust Fragment-Safe Pocket Remote (iOS & Android PWA):** Multi-topology QR pairing (Public, Tailscale, Wi-Fi LAN, Localhost), Stream-Safe Host Approval mode, Screen Wake Lock, Daylight High-Contrast Mode, colorblind-safe geometric tally shapes, WCAG 2.5.7 2-tap Stop fallback, PWA Service Worker (`/sw.js`), and offline action queue.
- **Twitch & YouTube OBS Safe-Zone Presets & Closed Captions:** One-click `?overlay=1&safe=twitch|youtube|both&scale=1.25&cc=1` overlays plus `.srt`/`.vtt` closed-caption uploads, live OBS CC bar, and searchable transcripts on `/watch`.
- **1-Click Cloud & VPS Deploy Hub (`/deploy`):** Official 1-click blueprints for Railway, DigitalOcean (`.do/deploy.template.yaml`), Render (`render.yaml`), Coolify (`deploy/coolify.yaml`), Fly.io (`deploy/fly.toml`), guided Hetzner browser installer, and auditable 1-line `install.sh`.
- **Agent / LLM-Agnostic Platform & Transparency:** OpenAPI 3.1 spec (`/openapi.json`), zero-dependency JS (`sdk/client.mjs`) & Python (`sdk/client.py`) SDKs, universal `skills/operate-247/SKILL.md`, expanded `/llms.txt`, multi-goal copy-paste prompts, 1-click sanitized crash reports (`/api/crash-report`), inline tooltips, soft-delete Undo Toasts, and public `docs/KNOWN_ISSUES.md`.

### Fixed
- Purged all product UI emojis in favor of bespoke 1.75px custom SVG icons (`public/icons.js`).
- Fixed zero-trust LAN routing to validate both TCP peer IP and `Host` header against spoofing.
- Fixed mobile header spacing, Daylight mode active drop contrast, and top-center live CC placement in scaled OBS overlays.

## 0.9.0 — Encore and private Shield rehearsals

- Play a separate replay channel while your main Twitch channel is offline. Hold on unknown status and require two offline checks before restarting.
- Prepare a Twitch notice and download a replay badge for OBS. Apply disclosures manually.
- Rehearse live input loss and recovery with a backup playlist before connecting a destination.

## 0.8.0 — Verify playback after recovery

- Retry a late end-of-clip switch once at the next boundary while the current queue continues.
- Select **Check automatically** with a receiver URL to check delivery after reconnects and retry failed or flagged samples sooner.
- Keep incidents open during rechecks. View the next check in Mission Control and inspect recovery through read-only MCP.
- Retry an interrupted publisher independently after half a second. Track stalls with a monotonic clock so system clock changes do not restart healthy media workers.

## 0.7.0 — Keep scheduled switches through restarts

- Restore timed playlist switches in Always on and auto-resuming broadcasts. Stop still cancels the plan.
- Prepare the next reader up to four seconds early for timed and end-of-clip switches.
- Queue incident webhooks on disk and retry temporary delivery failures in order. See the waiting count in Mission Control.

## 0.6.0 — Finish the clip and schedule what plays next

- Switch queues after a clip, immediately or at a local time during the current run. Cancel a pending switch without losing edits.
- Choose recurring UTC weekdays in Autopilot.
- Receive incident and recovery alerts in the browser or via an optional HTTPS webhook.
- Trim a copy at keyframes without re-encoding while playback is stopped and Autopilot is disarmed.

## 0.5.0 — Change the queue while streaming

- Apply compatible queue changes during manual playback or unfiltered Always on playback. The shared reader checks the new source before the switch. Applying immediately can cut a clip short.
- Continue retrying failed destinations at five-minute intervals after the initial 15 retries. Stop cancels pending reconnects. Mission Control shows recent publisher recovery times.
- Use resumable uploads and manual Twitch imports up to 100 GB. Automatic imports stay capped at 10 GB. Save each new upload block hash once and verify the staged file before adding it to the library.

## 0.4.0 — Rehearse privately and run continuously

- Try a generated picture and tone before adding your media. See remaining storage in hours and check file size before transfer.
- Review the source, destination names and restart behavior before sending. Dashboard launches reject stale reviews. Check recent receiver samples separately from sender progress.
- Choose Always on for continuous Autopilot playback without daily restarts. Existing daily workflows keep their schedule. Pause or stop to disarm.
- Before upgrading, stop playback, pause schedules and back up the entire data directory. Restore the backup with the previous release to roll back. Browser integrations starting broadcasts must include the current review value from the state or workflow preview response.

- Explore Mission Control with a guided screenshot tour. The server setup button now opens deployment instructions even when the managed waitlist is available.

- Monitor frozen pictures, silence and audio clock slip on live feeds. Choose which symptoms switch Shield to the playlist, then return automatically after recovery.
- Inspect quality warnings separately from receiver availability. Read anonymous findings in Mission Control, the health report and read-only MCP tools.

- Trace a channel through Mission Control, retry an output, and download anonymous health counters. Detect slow sender progress and handle FLV clock rollover.

- Check a receiver feed for advancing decoded audio and video. See Shield backup readiness and rehearse source loss.
- Add SRT caller connections, optional shared playlist reads and isolated publisher retries.
- Prepare SDR uploads at up to 1080p or 720p. Keep original uploads as the default and fingerprint Twitch imports for local duplicate detection.

- Build, preview and share daily Autopilot workflows. Rehearse locally or explicitly arm all saved destinations.
- Discover the latest public Twitch archive with optional app credentials. Stage new media and queue order while a run continues.
- Export a static video channel and a standalone OBS countdown. Explore assistant setup and the creator kit.
- New Hetzner installs download public runtime files from a pinned GitHub revision and verify SHA-256 before startup.

## 0.3.0 — Connect assistants from the dashboard

### Added
- Connect read-only assistants from the dashboard on local and authenticated HTTPS installations, including new Hetzner servers.
- Open VS Code or Cursor setup links, register local Codex from the desktop launcher or copy a Streamable HTTP URL.
- Approve 30-day read-only access in the browser and revoke all HTTP connections without stopping playback.

## 0.2.0 — Read-only MCP diagnostics

### Added
- Ask an assistant about channel health, source changes, retry history and output progress without giving it stream keys.
- Check free disk space and estimate upload needs for a continuously looping playlist.
- Register with Codex CLI in one command or generate settings for another local stdio client.

## 0.1.0 — First public release

Run a looping channel with MP4s or public Twitch recordings. Test privately before connecting up to five destinations. Live backup and the guided Hetzner installer are experimental.

### Added
- Choose between an existing Linux server and the guided Hetzner installer. Browse the project roadmap in Community.
- Download recent channel activity and filter the dashboard to show problems only. Up to 200 events survive a restart.
- Send feedback, request features or ask about sponsoring without a GitHub account.
- Follow the new server guide to run 247 on your own hardware or a rented VPS.

### Fixed
- Track output time when FFmpeg omits frame counters during stream copy to avoid restarting a healthy channel.
- Playlist and destination controls now lock during Twitch imports.
- When every publisher fails, the dashboard reports the failure. A successful retry clears the previous error and records recovery.
