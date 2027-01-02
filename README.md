# 247ctrl

**Turn your recordings into a 24/7 Twitch or YouTube channel.** Try a private preview, schedule shows and keep a backup playlist ready if your live feed drops.

**[v0.12.1 public beta](https://github.com/itsanderz/247ctrl/releases/tag/v0.12.1)** · These downloads are unsigned. Crashes or interruptions are possible. Test your playlist privately before going live and keep your original recordings.

[Download](#quick-start) · [Try in your browser](https://get247ctrl.com/) · [Windows walkthrough](https://get247ctrl.com/docs#windows-setup) · [Linux walkthrough](https://get247ctrl.com/docs#local-setup) · [User guide](docs/README.md) · [Report a problem](https://github.com/itsanderz/247ctrl/issues/new/choose)

## Quick start

Choose **one download** for the computer that will run your channel. The green **Code** menu and GitHub’s **Source code** downloads are for developers.

<!-- release:begin -->

| Computer | Download | First launch |
| --- | --- | --- |
| Windows 10 or 11, x64 | [Download for Windows](https://github.com/itsanderz/247ctrl/releases/download/v0.12.1/247ctrl-windows.zip) | Choose **Extract All**, open the `247` folder and double-click `Start 247.cmd` |
| Ubuntu or Debian desktop | [Install the .deb](https://github.com/itsanderz/247ctrl/releases/download/v0.12.1/247ctrl-linux.deb) | Install the package and open 247ctrl from Applications |
| Other Linux | [Download for Linux](https://github.com/itsanderz/247ctrl/releases/download/v0.12.1/247ctrl-linux.zip) | Extract and run `sh "./Start 247.sh"` |
| Mac | [Download for Mac](https://github.com/itsanderz/247ctrl/releases/download/v0.12.1/247ctrl-macos.zip) | Extract and double-click `Start 247.command` |

The current packages are unsigned. On Windows, the launcher can install missing video tools with your approval. For ZIP downloads, keep the launcher open while using the app.

[Checksums and release notes](https://github.com/itsanderz/247ctrl/releases/tag/v0.12.1)
<!-- release:end -->

**Windows showing a warning?** Check the [file and setup steps](docs/guide.md#windows-setup) before opening it. Keep Windows security protections on.

**Upgrading?** [Back up your library](docs/guide.md#updates-and-moving-your-channel) and keep the old folder until you’ve tested playback. Updates are manual in this beta.

**New in v0.12.1** · You can share crash summaries or daily feature counts to help us improve 247ctrl. Both options start off. Open **Feedback and support → Help improve 247ctrl** to review pending reports or change your choices. [See what gets shared](https://get247ctrl.com/privacy).

### Try a private preview

1. In Mission Control, choose **Play sample video** (v0.11.0 calls it **Try private demo**). You can try the sample without a video, account or stream key.
2. Unmute the preview to hear the test tone. Choose **Done** to close the demo.

Prefer your own recording? Choose **Choose & play privately** on the first screen. 247ctrl saves a copy and leaves your original untouched. Nothing goes live until you connect a destination and approve the broadcast.

[First launch and troubleshooting](docs/guide.md#local-setup) · [Moving an existing channel](docs/guide.md#updates-and-moving-your-channel) · [Keep it running on a server](docs/guide.md#server-setup)

![Mission Control showing the playlist, live input and broadcast destinations](public/dashboard-preview.png)

## Program a channel from your archive

Suppose you have a year of council meetings and an hour to fill before the next live session. In **Archive → Plan**, search captions for a street name, preview each match, then build a block from the relevant meetings.

| Task | How it works |
| --- | --- |
| [Search spoken words](docs/guide.md#find-a-moment-and-build-a-block) | Upload captions or [transcribe locally](docs/operations.md#local-archive-tools) with Whisper. Review the draft before publishing. |
| Check for reused footage | Compare an excerpt with another recording and inspect both sides of a possible match. |
| Fill a time slot | Choose approved recordings, pin an opener and review the remaining time. The planner uses whole recordings. |
| [Run a recurring show](docs/guide.md#saved-playlists-and-votes) | Keep a fixed order or let each scheduled start favor less recently aired material. Review the seven-day preview before enabling the schedule. |

## Choose a host

| Goal | Where to start |
| --- | --- |
| Try it on a computer | [Local setup](docs/guide.md#local-setup) or [download the beta](#quick-start) |
| Leave the laptop off | [Guided Hetzner setup](docs/guide.md#hetzner-setup) from the [running app](http://127.0.0.1:3247/deploy) |
| Use an existing server | [Docker Compose and SSH](docs/guide.md#server-setup) |
| Ask an assistant to help | [Setup instructions](skills/setup-247/SKILL.md) |

Self-hosting is free under [AGPL-3.0](LICENSE). Your provider charges for infrastructure. Keep port 3247 private. A broadcast needs a running host and outbound capacity for each destination.

## Operator shortcuts

- [Import Twitch replays](docs/guide.md#twitch-imports), [label reruns](docs/guide.md#rerun-disclosure) and [pause for your main show](docs/guide.md#encore).
- [Schedule a playlist](docs/guide.md#autopilot-and-visual-workflows) and [change the queue during playback](docs/guide.md#change-a-playing-queue).
- [Rehearse Shield](docs/guide.md#shield-rehearsal) and [check delivery](docs/guide.md#checking-recordings-and-delivery).

## Get involved

Check [known issues](docs/KNOWN_ISSUES.md) and [patch notes](CHANGELOG.md). [Report a bug or request a feature](https://github.com/itsanderz/247ctrl/issues/new/choose). Report security problems [privately](.github/SECURITY.md).

[![Verify](https://github.com/itsanderz/247ctrl/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/itsanderz/247ctrl/actions/workflows/ci.yml) [![Desktop setup](https://github.com/itsanderz/247ctrl/actions/workflows/desktop.yml/badge.svg?branch=main)](https://github.com/itsanderz/247ctrl/actions/workflows/desktop.yml)

<details>
<summary>For developers · Run from source and explore the repository</summary>

Install Git, Node.js 22 or newer, FFmpeg and ffprobe. Twitch imports also use yt-dlp. No npm install is required.

```sh
git clone https://github.com/itsanderz/247ctrl.git
cd 247ctrl
node bin/247.mjs doctor
npm start
```

Open [Mission Control](http://127.0.0.1:3247/dashboard) for a private preview. See the [contribution guide](CONTRIBUTING.md) and [architecture](docs/ARCHITECTURE.md). Run `npm test` from the repository root.

| Area | Where to look |
| --- | --- |
| Server and playback | [Server entry point](server.js) · [Runtime modules](src/) · [CLI and C++ kernels](bin/) |
| Interfaces | [Dashboard](public/) · [Desktop installer preview](desktop/app/README.md) · [API](openapi.json) · [SDKs](sdk/) |
| Operations | [Documentation](docs/README.md) · [Installer](deploy/) · [Tests](tests/) · [Verification](docs/verification.md) |
| Releases | [Packaging](release/) · [Desktop checks](desktop/) · [Workflows](.github/workflows/) |
| Community | [Code of conduct](.github/CODE_OF_CONDUCT.md) · [Governance](.github/GOVERNANCE.md) · [Security](.github/SECURITY.md) |

</details>

<details>
<summary>Support 247ctrl</summary>

[Star on GitHub](https://github.com/itsanderz/247ctrl) · [Buy Me a Coffee](https://buymeacoffee.com/itsanderz) · [Twitch](https://www.twitch.tv/draebob) · [Sponsorship](.github/SPONSORSHIP.md)

</details>
