# 247ctrl

Run a 24/7 channel on Twitch or YouTube from your own recordings. Preview your playlist privately, schedule replays and switch to a backup video when your live feed drops.

[Getting started](#quick-start) · [Documentation](docs/README.md) · [Discussions](https://github.com/itsanderz/247ctrl/discussions) · [Contribute](CONTRIBUTING.md)

![Mission Control showing the playlist, live input and broadcast destinations](public/dashboard-preview.png)

## Quick start

For a private first run, have a short MP4 with sound handy. You can also use the built-in sample without a recording, account or stream key.

| Computer | Download | First launch |
| --- | --- | --- |
| Windows x64 | [ZIP](https://github.com/itsanderz/247ctrl/releases/download/v0.10.0/247-product.zip) | Extract All, then double-click `Start 247.cmd` |
| Ubuntu or Debian desktop | [Linux package](https://github.com/itsanderz/247ctrl/releases/download/v0.10.0/247ctrl-linux.deb) | Install the package and open 247ctrl from Applications |
| Other Linux | [ZIP](https://github.com/itsanderz/247ctrl/releases/download/v0.10.0/247-product.zip) | Extract and run `sh "./Start 247.sh"` |
| Mac | [ZIP](https://github.com/itsanderz/247ctrl/releases/download/v0.10.0/247-product.zip) | Extract and double-click `Start 247.command` |

Leave the launcher open. On Windows, press **Y** to approve missing tools, then **Enter** if prompted. In Mission Control, select **Choose & play privately** to save a copy of your first video and start a private loop. For a sample, choose **Try private demo**. If you already have a playlist, select **Test privately**.

[First launch and troubleshooting](docs/guide.md#local-setup) · [Checksums and release notes](https://github.com/itsanderz/247ctrl/releases/tag/v0.10.0)

### Run from source

For the current source, install Git, Node.js 22 or newer, FFmpeg and ffprobe. Twitch imports also use yt-dlp. No npm install is required.

```sh
git clone https://github.com/itsanderz/247ctrl.git
cd 247ctrl
node bin/247.mjs doctor
npm start
```

Open [Mission Control](http://127.0.0.1:3247/dashboard). Select **Choose & play privately** to save a copy of your clip and start a private loop. Unmute the preview to check sound. Select **Stop test** when done.

## Choose a host

| Goal | Where to start |
| --- | --- |
| Try it on a computer | [Local setup](docs/guide.md#local-setup) or [download a tagged release](https://github.com/itsanderz/247ctrl/releases/latest) |
| Leave the laptop off | [Guided Hetzner setup](docs/guide.md#hetzner-setup) from the [running app](http://127.0.0.1:3247/deploy) |
| Use an existing server | [Docker Compose and SSH](docs/guide.md#server-setup) |
| Ask an assistant to help | [Setup instructions](skills/setup-247/SKILL.md) |

Self-hosting is free under [AGPL-3.0](LICENSE). Your provider charges for infrastructure. Keep port 3247 private. A broadcast needs a running host and outbound capacity for each destination.

## Build your channel

- [Import Twitch replays](docs/guide.md#twitch-imports), [label reruns](docs/guide.md#rerun-disclosure) and [pause for your main show](docs/guide.md#encore).
- [Schedule a playlist](docs/guide.md#autopilot-and-visual-workflows) and [change the queue during playback](docs/guide.md#change-a-playing-queue).
- [Rehearse Shield](docs/guide.md#shield-rehearsal) and [check delivery](docs/guide.md#checking-recordings-and-delivery).

## Get involved

Check [known issues](docs/KNOWN_ISSUES.md) and [patch notes](CHANGELOG.md). [Report a bug or request a feature](https://github.com/itsanderz/247ctrl/issues/new/choose). Report security problems [privately](SECURITY.md). For development, start with the [contribution guide](CONTRIBUTING.md) and [architecture](docs/ARCHITECTURE.md).

<details>
<summary>Support 247ctrl</summary>

[Star on GitHub](https://github.com/itsanderz/247ctrl) · [Buy Me a Coffee](https://buymeacoffee.com/itsanderz) · [Twitch](https://www.twitch.tv/draebob) · [Sponsorship](SPONSORSHIP.md)

</details>
