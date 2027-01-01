# 247ctrl desktop preview

**Beta.** Crashes or interruptions are possible. Try a private run before a live event and keep a backup of your library.

The Windows x64 installer is a local preview. The [public downloads](https://github.com/itsanderz/247ctrl/releases/latest) still use the portable launchers and Debian package.

## Using the preview

1. Open the Windows installer. It installs for your user account and opens Mission Control in its own window. Video playback tools are included.
2. Choose **Play sample video**, unmute the preview and choose **Done**. Nothing is sent to a streaming platform during the preview.
3. To keep a playlist running, close the window and leave the computer awake. Reopen 247ctrl from Start or the tray. To exit, stop playback, imports and armed automation, then right-click the tray icon and select **Quit 247ctrl**.

**Returning to 247ctrl?** The app opens your existing library in place. If it finds more than one, choose the library you recognize by its recording count. You only have to choose once. If your library is on a removable drive, reconnect it before starting the app.

**Missing your videos?** Right-click the tray icon, choose **Choose a library for next launch…** and select your old 247ctrl folder or its `data` folder. Quit and reopen the app. Keep that folder and its hidden key intact. The app saves a location and never merges the libraries.

**Using Docker?** Start the original installation first. The desktop app will connect to it. Keep that service running. Docker volumes and native libraries stay separate.

**If playback freezes**, check the destination preview when 247ctrl reconnects. The current recording may restart from the beginning. For continuous Autopilot broadcasts, the desktop app can also reopen an unresponsive playback service it started after a minute of inactivity. A manual broadcast stays stopped if the entire service exits. The app leaves external services such as Docker alone.

## Run and build on Windows

Use Node.js 22.12 or later. Run these commands from `desktop/app`. The server itself has no runtime npm dependencies.

```sh
npm ci
npm run smoke
npm run package:windows
python ../check-native.py
```

- `npm start` runs from source with FFmpeg and ffprobe on PATH. The smoke test uses an isolated profile and loopback port 33877. The parent process removes the profile after Electron exits.
- Use `npm run smoke -- --watchdog` for a longer recovery drill. The fixture simulates permission for continuous operation with no destinations. It checks that 68 seconds without a dashboard heartbeat leave healthy private playback alone. Then it stops playback, freezes the utility and verifies that the desktop reopens the same library and remains idle.
- The Windows build verifies the pinned FFmpeg archive before extracting the two playback tools, license and build notes. For a cached archive, set `DESKTOP_MEDIA_ARCHIVE` to its absolute path. The app and its tools are packaged into one per-user installer under `dist`.
- Windows packages compress the paired playback tools together while keeping the rest of the app independently patchable. The builder checks the archive contents and extracts and verifies both tools before assembling the installer. Run `npm run package -- --win nsis --x64` to compare the standard layout.
- `check-native.py` launches the packaged application with a temporary library and a Windows-only search path. Port 3247 must be free. It exercises playback without installing anything.
- The manual **Windows installer rehearsal** runs an install, private playback, reinstall and uninstall with a disposable data marker on a fresh hosted Windows runner. It never publishes. Use a separate signed upgrade test for transitions between versions.

## Microsoft Store packaging

Use Windows x64 with the Windows 10 or 11 SDK, Node.js and the desktop dependencies installed with `npm ci`. From `desktop/app`, run `npm run package:msix -- --preview`. This builds an unsigned private package under `dist/msix`. The builder checks the pinned playback tools, creates the Store icons and compares every unpacked file against the staging directory.

To test without changing the host, enable Windows Sandbox and close any existing sandbox sessions. From `desktop/app`, run the following in PowerShell.

```powershell
$preview = Get-ChildItem .\dist\msix\*-preview.msix | Sort-Object LastWriteTime -Descending | Select-Object -First 1
..\check-msix.ps1 -Package $preview.FullName
```

Only the disposable offline guest signs and trusts a test copy. The check exercises installation, activation, private playback, a simulated version upgrade, removal and reinstall. Logs are under `dist/msix-qa`. The package and the test certificate are unsuitable for public downloads.

To build for Partner Center, reserve the app first. From a clean checkout run `npm run package:msix -- --identity C:\private\identity.json`. Keep that file outside the repository. Use the exact product identity values from Partner Center.

| JSON field | Partner Center value |
| --- | --- |
| `name` | Package/Identity/Name |
| `publisher` | Package/Identity/Publisher including `CN=` |
| `displayName` | Reserved product name |
| `publisherDisplayName` | Package/Properties/PublisherDisplayName |

The [Store package version](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/package-version-numbering) adds one to the product major and reserves the last field for Microsoft. App 0.12.0 builds as 1.12.0.0. Keep this mapping for future releases. The only restricted capability is `runFullTrust`, used to run the desktop interface, local playback service and bundled media tools. The command never submits the package.

Store distribution uses Microsoft updates. Private previews have no update feed. The direct installer and its GitHub updater stay separate. New Store libraries live in `%USERPROFILE%\.247ctrl\data` so removal of package data leaves the library intact. If moving from a private direct installer, back up the complete library and use the tray's library picker with a copy outside AppData. Stop the previous installation before switching.

## Mac and Linux builds

On the target platform, provide a reviewed `DESKTOP_MEDIA_DIR` containing standalone `ffmpeg`, `ffprobe` and `LICENSE`. Set `DESKTOP_MEDIA_CHECKSUMS` to the path of an independently reviewed JSON file mapping those three filenames to lowercase SHA-256 values. Packaging rejects mismatches or missing libx264 and AAC encoders.

- `npm run package -- --mac` builds a DMG and a ZIP for updates.
- `npm run package -- --linux` builds an AppImage and a Debian desktop package. The Debian package uses the existing 247ctrl package identity and opens the app without a terminal.

## Before publishing

Use a clean, reviewed commit. Confirm the version matches the server, verify that the Source link points to the commit, and check redistribution rights, notices and corresponding sources for the packaged video tools. Keep preview artifacts off the public update channel.

Run `npm run signed` only in an isolated signing environment. Configure secrets through the build host. Never put credentials in Git or issue reports.

For Azure, run `npm run signed:check -- --plan` to inspect the packager offline with placeholders. Use `npm run signed:check` on the protected host to check the checkout, tools and settings as well. These checks never contact Azure or sign files. Confirm Entra access and the issued publisher on the actual signing host before building.

| Target | Required setup |
| --- | --- |
| Windows with [Microsoft Artifact Signing](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart) | Complete public-trust identity validation. Grant the build identity signing access to the certificate profile. Set `WINDOWS_PUBLISHER`, `AZURE_SIGN_ENDPOINT`, `AZURE_SIGN_ACCOUNT` and `AZURE_SIGN_PROFILE`. Configure Microsoft Entra authentication on the signing host. |
| Windows with a certificate | Set `WINDOWS_PUBLISHER`, `CSC_LINK` and `CSC_KEY_PASSWORD` using an approved certificate source. Use only one provider. |
| macOS | Use a [Developer ID Application certificate](https://developer.apple.com/help/account/certificates/create-developer-id-certificates) with `CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_TEAM_ID` and `APPLE_APP_SPECIFIC_PASSWORD`. Verify the app and nested tools, notarize the distributed disk image and staple the ticket. |
| Linux | Keep updates manual until a signed package repository is available. |

The signing command requires a version newer than `release/stable.json`. It builds in `dist/signed` without publishing. Windows checks the publisher and timestamp on the installer, app and both bundled video tools. Mac builds sign the nested video tools and notarize the app and disk image. Only the ZIP is used for Mac update metadata.

To enable independently signed dashboard patches, set `DESKTOP_UPDATE_PUBLIC_KEY` to a file containing only an Ed25519 public key in SPKI PEM format. Keep the private key on the signing host. Unsigned preview builds exclude the updater marker and feed.

Test upgrade, uninstall, recovery and data retention on a clean machine before release. Check the platform signatures independently and verify that the managed channel stays protected during playback. Publish installers and update metadata only after those checks pass.
