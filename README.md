# 247ctrl

[![Verify](https://github.com/itsanderz/247ctrl/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/itsanderz/247ctrl/actions/workflows/ci.yml) [![Desktop setup](https://github.com/itsanderz/247ctrl/actions/workflows/desktop.yml/badge.svg?branch=main)](https://github.com/itsanderz/247ctrl/actions/workflows/desktop.yml)

**Run a 24/7 channel from your own recordings.** Rehearse privately, schedule shows for Twitch and YouTube, and switch to a backup playlist if your live feed drops. Host it on your computer or a server you control.

[Download](#quick-start) · [Run from source](#run-from-source) · [Operator guide](docs/guide.md) · [Discussions](https://github.com/itsanderz/247ctrl/discussions) · [Contribute](CONTRIBUTING.md)

![Mission Control showing the playlist, live input and broadcast destinations](public/dashboard-preview.png)

## Quick start

These downloads are for **v0.10.0**. To try the new [archive and scheduling tools](#program-a-channel-from-your-archive), run [the current source](#run-from-source).

| Computer | Download | First launch |
| --- | --- | --- |
| Windows x64 | [ZIP](https://github.com/itsanderz/247ctrl/releases/download/v0.10.0/247-product.zip) | Extract All, then double-click `Start 247.cmd` |
| Ubuntu or Debian desktop | [Linux package](https://github.com/itsanderz/247ctrl/releases/download/v0.10.0/247ctrl-linux.deb) | Install the package and open 247ctrl from Applications |
| Other Linux | [ZIP](https://github.com/itsanderz/247ctrl/releases/download/v0.10.0/247-product.zip) | Extract and run `sh "./Start 247.sh"` |
| Mac | [ZIP](https://github.com/itsanderz/247ctrl/releases/download/v0.10.0/247-product.zip) | Extract and double-click `Start 247.command` |

1. Leave the launcher open. On Windows, press **Y** to approve missing tools, then **Enter** if prompted.
2. In Mission Control, select **Try private demo** to use the sample without an account or stream key. Or use **Choose & play privately** to save a copy of your own MP4 and start a loop.
3. Unmute the preview to check sound. Select **Stop test** when done.

[First launch and troubleshooting](docs/guide.md#local-setup) · [Checksums and release notes](https://github.com/itsanderz/247ctrl/releases/tag/v0.10.0)

### Run from source

For the current source, install Git, Node.js 22 or newer, FFmpeg and ffprobe. Twitch imports also use yt-dlp. No npm install is required.

```sh
git clone https://github.com/itsanderz/247ctrl.git
cd 247ctrl
node bin/247.mjs doctor
npm start
```

Open [Mission Control](http://127.0.0.1:3247/dashboard) and follow the private preview steps above.

## Program a channel from your archive

Suppose you have a year of council meetings and an hour to fill before the next live session. In **Archive → Plan**, search captions for a street name, preview each match, then build a block from the relevant meetings.

| Task | How it works on `main` |
| --- | --- |
| [Search spoken words](docs/guide.md#find-a-moment-and-build-a-block) | Upload captions or [transcribe locally](docs/operations.md#local-archive-tools) with Whisper. Review the draft before publishing. |
| Check for reused footage | Compare an excerpt with another recording and inspect both sides of a possible match. |
| Fill a time slot | Choose approved recordings, pin an opener and review the remaining time. The planner uses whole recordings. |
| [Run a recurring show](docs/guide.md#saved-playlists-and-votes) | Keep a fixed order or let each scheduled start favor less recently aired material. Review the seven-day preview before enabling the schedule. |

## Choose a host

| Goal | Where to start |
| --- | --- |
| Try it on a computer | [Local setup](docs/guide.md#local-setup) or [download a tagged release](https://github.com/itsanderz/247ctrl/releases/latest) |
| Leave the laptop off | [Guided Hetzner setup](docs/guide.md#hetzner-setup) from the [running app](http://127.0.0.1:3247/deploy) |
| Use an existing server | [Docker Compose and SSH](docs/guide.md#server-setup) |
| Ask an assistant to help | [Setup instructions](skills/setup-247/SKILL.md) |

Self-hosting is free under [AGPL-3.0](LICENSE). Your provider charges for infrastructure. Keep port 3247 private. A broadcast needs a running host and outbound capacity for each destination.

## Operator shortcuts

- [Import Twitch replays](docs/guide.md#twitch-imports), [label reruns](docs/guide.md#rerun-disclosure) and [pause for your main show](docs/guide.md#encore).
- [Schedule a playlist](docs/guide.md#autopilot-and-visual-workflows) and [change the queue during playback](docs/guide.md#change-a-playing-queue).
- [Rehearse Shield](docs/guide.md#shield-rehearsal) and [check delivery](docs/guide.md#checking-recordings-and-delivery).

## Get involved

Check [known issues](docs/KNOWN_ISSUES.md) and [patch notes](CHANGELOG.md). [Report a bug or request a feature](https://github.com/itsanderz/247ctrl/issues/new/choose). Report security problems [privately](SECURITY.md).

Start with the [contribution guide](CONTRIBUTING.md) and [architecture](docs/ARCHITECTURE.md). Run `npm test` from the repository root.

| Area | Where to look |
| --- | --- |
| Server and playback | [Server entry point](server.js) · [Runtime modules](src/) · [CLI and C++ kernels](bin/) |
| Interfaces | [Dashboard](public/) · [Desktop](desktop/) · [API](openapi.json) · [SDKs](sdk/) |
| Operations | [Documentation](docs/README.md) · [Installer](deploy/) · [Tests](tests/) · [Verification](docs/verification.md) |

<details>
<summary>Support 247ctrl</summary>

[Star on GitHub](https://github.com/itsanderz/247ctrl) · [Buy Me a Coffee](https://buymeacoffee.com/itsanderz) · [Twitch](https://www.twitch.tv/draebob) · [Sponsorship](SPONSORSHIP.md)

</details>
