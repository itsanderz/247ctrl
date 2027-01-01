# Known Issues, Limitations & Active Workarounds

We maintain this public tracker so streamers, self-hosters, and AI assistants never waste time troubleshooting a known limitation. Check here before opening a bug report.

## Platform Limitations (Twitch / YouTube / Kick)
- **YouTube 12-Hour Archive Cap:** YouTube Live may stop archiving VODs on continuous streams exceeding 12 hours. *Workaround:* Keep your original local MP4 archive and watch the built-in 11.5-hour rotation warning banner in Channel Mode and Pocket Remote.
- **No Direct YouTube Playlist URL Import:** YouTube does not permit automated downloading of playlists into third-party playout servers. *Workaround:* Upload your own H.264/AAC MP4 exports (resumable up to 100 GB) or mount a local folder via `MEDIA_LIBRARY_DIRS`.
- **Kick Chat Cloudflare Challenges on Some VPS IPs:** Resolving a Kick channel slug to a chatroom ID can occasionally be rate-limited on datacenter IPs. *Workaround:* Paste your numeric Kick `chatroom_id` directly into the Kick chat field in Channel Mode (connects directly to Pusher WebSocket with zero REST lookup).
- **YouTube Live Chat Requires `YOUTUBE_API_KEY`:** Unlike Twitch IRC and Kick Pusher, YouTube's Live Chat API requires an API key set via the `YOUTUBE_API_KEY` environment variable on the server.

## Broadcast Engine & Optional Tooling
- **Shield Live Failover Requires Compatible Live Encoder Settings:** Your OBS/live feed must match Clip 1's resolution, frame rate, H.264 8-bit 4:2:0, and AAC audio sample rate for zero-drop relay switching.
- **Meta SAM 3.1 Spatial Tracking Requires `SAM3_API_URL`:** Without an external SAM 3.1 inference endpoint configured, `src/hotspots.mjs` automatically falls back to a zero-GPU local anchor track so spatial beacons still work everywhere.
- **Hetzner Cloud-Init Payload Limit (32 KB):** Self-hosted Hetzner browser deploys must remain under 32,768 bytes (`npm run build:deploy` verifies this automatically).

## Mobile PWA & Browser Quirks
- **iOS Safari Screen Wake Lock:** Older iOS versions (<16.4) do not support `navigator.wakeLock`. *Workaround:* Add Pocket Remote to your Home Screen on iOS 16.4+ or Android Chrome.
- **Localhost QR Scans From a Phone:** If the server is started in default loopback-only mode (`127.0.0.1`), a phone on Wi-Fi cannot reach `127.0.0.1`. *Workaround:* Launch with `node bin/247.mjs start --lan` (or `--tailscale`) to enable zero-trust LAN/Tailscale QR pairing.

## Found a New Bug or Crash?
1. Open **Feedback and support → Review crash report** in Mission Control. If the desktop dashboard cannot open, try **Review crash reports** in the tray menu. Review the details before copying. Sharing is optional. Leave out private files, links and credentials.
2. Open a [Bug Report](https://github.com/itsanderz/247ctrl/issues/new?template=bug.yml) or [Crash / Stream Drop Report](https://github.com/itsanderz/247ctrl/issues/new?template=crash.yml) on GitHub.
