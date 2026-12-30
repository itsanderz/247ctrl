# 247ctrl · Open-source, always-on streaming

**Your videos. Your server. Your channel.**

Run a 24/7 channel from your own video library. Import a Twitch recording or upload an MP4, put the clips in order and stream to up to five destinations.

[First stream](docs/guide.md#your-first-stream) · [Setup guide](docs/guide.md) · [Operations](docs/operations.md) · [Contributing](CONTRIBUTING.md) · [AGPL-3.0](LICENSE)

![247ctrl Mission Control routing a sample playlist through Shield during a private rehearsal](public/dashboard-preview.png)

[Download the latest release](https://github.com/itsanderz/247ctrl/releases/latest) · [Discussions](https://github.com/itsanderz/247ctrl/discussions) · [Report a bug or request a feature](https://github.com/itsanderz/247ctrl/issues/new/choose)

## Try a playlist without going live

From this directory, with Docker Compose running, use

```sh
docker compose up -d --build --wait
```

Open the [local dashboard](http://127.0.0.1:3247/dashboard). With an empty playlist, select **Try a private demo** to check picture and sound without a stream key or upload. To rehearse your own program, select **Add video**, choose a short H.264/AAC MP4, then select **Local test**. Let the frame count advance past the end of the clip. Select **Stop stream** when you’re done. No platform key is required.

Keep port 3247 private. The local dashboard has no password. Run `docker compose stop` to stop the app and retain the media volume.

## Change the program without restarting your destinations

Reorder the playlist, then choose **After this clip**, **Now** or **At a time…**. Use **Always on** to keep timed switches across restarts. For recurring shows, choose weekdays in Autopilot. [Plan a switch](docs/guide.md#change-a-playing-queue) · [Trim a copy](docs/guide.md#trim-a-recording) · [Enable alerts](docs/guide.md#incident-alerts)

Upload recordings up to 100 GB through the dashboard. If the connection drops, choose the same file to resume. Manual Twitch imports support up to 100 GB. Unattended imports retain a 10 GB cap.

## Replay while you’re offline

Choose **Autopilot → Edit workflow → Encore**. Enter your main Twitch login. Rehearse privately, then use separate, clearly labeled rerun destinations. The server checks Twitch before starting playback. [Set up Encore](docs/guide.md#encore)

## Protect a live show

Open **Shield**, choose a backup MP4 and connect a test feed. Rehearse a disconnect and return without a publishing destination. [Run a Shield rehearsal](docs/guide.md#shield-rehearsal)

## Schedule a channel with Autopilot

Open **Dashboard → Autopilot → Edit workflow**. Choose **Always on** for a fixed continuous loop without daily restarts. It defaults to a private rehearsal. Load **5 min daily from now** and preview the playlist before arming a private rehearsal. Pause when done. Public broadcasting and optional Twitch discovery require separate confirmation. [Read the workflow guide](docs/guide.md#autopilot-and-visual-workflows).

![Autopilot showing the four stages and a private rehearsal](public/workflow-preview.png)

## Ask your assistant about your channel

Open **Activity → Connect assistant** on the dashboard. Choose VS Code, Cursor or **Add to Codex** when available. For other compatible desktop clients, copy the Streamable HTTP URL into MCP settings and approve access in the browser. Current Hetzner HTTPS deployments need no SSH tunnel. HTTP grants expire after 30 days and can be revoked in the dashboard.

Try “Is my backup playing? Which destination retried?” See [MCP setup, privacy and removal](docs/guide.md#assistant-diagnostics).

## Where to run it

| Goal | Start here | What you manage |
| --- | --- | --- |
| Try 247 on a computer | [Local setup](docs/guide.md#local-setup) | Your hardware, files and connection |
| Deploy on your server | [Docker and SSH](docs/guide.md#server-setup) | A Linux server at home or with your preferred provider |
| Keep playing with your laptop off | [Hetzner setup](docs/guide.md#hetzner-setup) | A paid server in your own account, updates and backups |

The Hetzner installer is experimental. Use one installation per trusted operator. Never share a dashboard, data directory or credentials between independent channels.

## Build your channel

- [Import a public Twitch VOD](docs/guide.md#twitch-imports) you have permission to broadcast.
- [Match your clips](docs/guide.md#playlist-compatibility) so FFmpeg can copy streams without re-encoding.
- [Add destinations](docs/guide.md#multistreaming) and check playback on each platform.
- [Test live backup](docs/guide.md#live-backup) with a compatible RTMP input. This feature is experimental.
- [Estimate disk and upload needs](docs/guide.md#storage-and-bandwidth) before committing to a server.

## Work on 247

For native development, install Node.js 22+, FFmpeg and ffprobe. Run `npm start` to launch the app or `npm test` to run local tests. Start with the [contribution guide](CONTRIBUTING.md). For AI-assisted setup, use the [setup prompt](SETUP.txt) or [Codex skill](skills/setup-247/SKILL.md).

247ctrl is an early, single-operator release. See the [license](LICENSE) and [third-party notes](docs/operations.md#development). Use media you have the rights to broadcast and check each destination’s rules.

## Community

Open [Community](http://127.0.0.1:3247/community) on a running installation for patch notes and feedback. Local submissions stay on that installation. See [inbox operations](docs/operations.md#community-inbox) for hosted feedback.

[Roadmap](docs/roadmap.md) · [Test results](docs/verification.md) · [Patch notes](CHANGELOG.md) · [Project decisions](GOVERNANCE.md) · [Conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md) · [Sponsorship](SPONSORSHIP.md)

## Set up with an assistant

Open [the setup prompt](SETUP.txt) in Claude Code, Codex, Gemini CLI or Antigravity. Use a local workspace so your assistant can check the installation. Review the actions before you approve them. You can also choose an assistant on the home page.

## Tools for show day

Open **Free OBS countdown** on the home page. Export the timer and select the downloaded HTML file as a local Browser Source in OBS. Refresh the source to restart it.

If 247ctrl helps you run a show, star this repository or [tell us what you want to automate next](https://github.com/itsanderz/247ctrl/discussions). See [Contributing](CONTRIBUTING.md) to help test, document or build it.

## Give your series a home

Open **Build your own video channel** from the home page. Choose the episodes you want to share, then download a self-contained player page. Put it beside copies of your MP4s on a static site. The player includes episode selection and automatic progression. [Publishing guide and privacy limits](docs/guide.md#publish-a-video-channel)

The [Signal badge](public/signal.svg), [project mark](public/mark.svg) and [dashboard screenshot](public/dashboard-preview.png) are available for show credits and editorial use. See the [creator kit](docs/guide.md#creator-kit).
