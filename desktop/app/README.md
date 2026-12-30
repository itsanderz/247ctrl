# Desktop preview

This optional Electron project runs independently of the zero-dependency server. Use Node 22.12 or newer, FFmpeg with ffprobe and a desktop with a system tray. Run `npm ci`, then `npm start` here. The wizard checks for video tools, connects to an existing loopback instance or starts its own service. A service started externally must keep its original launcher open. To use an existing Docker or Mac folder library, start the original launcher first.

Run `npm run smoke` on an idle runner with port 33877 available to test private playback and background operation in a temporary library. Run `node --test policy.test.cjs` to exercise shutdown decisions.

## Packaging

Use `npm run package` for internal builds only. Keep preview artifacts off the public auto-update channel. For public Windows or Mac builds use `node signed.cjs` on the corresponding OS in a protected release environment. Set CSC_LINK and CSC_KEY_PASSWORD through the environment secret store. Windows requires WINDOWS_PUBLISHER matching the certificate. Mac also requires APPLE_ID, APPLE_TEAM_ID and APPLE_APP_SPECIFIC_PASSWORD for notarization. Do not commit signing credentials. Validate the resulting installer with the platform signature tools on a clean machine.

Only signed builds enable the updater. Attach signed installers, Mac ZIP, blockmaps and generated update metadata together to a reviewed GitHub release. Updates download in the background and install on explicit quit when the managed service is idle. Test an upgrade from the preceding signed version before publishing. Linux preview installs use manual upgrades until an authenticated package repository is available.
