# Patch notes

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
