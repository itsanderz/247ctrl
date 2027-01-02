# 247ctrl streaming guide

## Choose a host

**247ctrl is in beta.** Try your playlist privately before a live show. Crashes or interruptions are possible, so keep your original recordings.

The full 247ctrl app is free and open source. Every feature is included whether you run it on your computer or a server. Renting a server or using managed hosting costs extra.

- **Your computer** — Preview your playlist privately and add a stream key when you’re ready to go live. Keep your computer awake and connected while streaming.
- **Your server** — Run Docker on your home server or a VPS from your preferred provider.
- **Your Hetzner account** — The browser installer creates a paid server with its own disk. You handle backups, updates and the bill. This setup is experimental.
- **247ctrl Cloud** — Managed hosting is on the waitlist. The target price is $19.99 per month for one channel. Storage limits are still being finalized. Joining does not provision a server.

You can also run the local package on an existing server. Keep the admin port private and use an SSH tunnel to reach it.

## Windows setup

**Choose one route.** The public Windows download is currently a ZIP for Windows 10 or 11 on x64 PCs. The single-file installer is a separate preview. You can keep using the ZIP even when an installer is available.

**Before opening an unsigned file** — Use the 247ctrl website or the official GitHub release under `itsanderz/247ctrl`. Windows may show an unknown publisher or a protection warning. Unsigned means Windows cannot verify who published the file.

1. Download **247ctrl-windows.zip**. Skip the Source code archives. Keep the ZIP intact for the next step.
2. On the 247ctrl website, open **Other systems**, choose Windows and select **Check your ZIP before opening it**. Choose your downloaded ZIP. The file stays on your computer. A match checks the file against this release but cannot verify a publisher.
3. Right-click the ZIP in Downloads, choose **Extract All**, then **Extract**. Open the new folder and then **247**.
4. Double-click **Start 247.cmd**. If extensions are hidden, look for **Start 247** with the type **Windows Command Script**. A setup window opens. You do not need to type commands.
5. If asked, press **Y** to download missing playback tools and Enter if prompted. Allow a few minutes and up to about 155 MB. Leave the launcher open. Your dashboard opens in a browser.
6. Choose **Play sample video** (v0.11.0 calls it **Try private demo**). Unmute to check the sound. Nothing is broadcast. Next time, reopen the same launcher in the extracted folder.

**If Windows blocks the download or the check fails** — Leave the file closed. Confirm you chose the original ZIP for the current release. If the warning persists, use the browser demo or ask for help. Keep Windows security protections on. A ZIP cannot bypass a device policy. The launcher does not need an administrator password.

**If you received the installer preview** — Only open a verified build from the project. Open the 247ctrl Setup application once. It includes the playback tools and opens Mission Control. Reopen it from Start. Skip the ZIP steps. If the publisher cannot be verified and you are unsure, stop and ask for help.

**Already running a channel?** Keep the old folder and a backup. Stop the previous app before switching. See **Updates and moving your channel** for the full steps.

## Local setup

On the homepage, **Download for Windows** or **Download for Mac** starts the download. Choose **Other systems** to switch computers. If the site can’t identify your computer, choose **Download** and select the system yourself. If you see **Open Mission Control**, 247ctrl is already running.

**Continue a website preview** — In builds with **Open saved project**, start 247ctrl and leave the new Control room empty. Return to the website and choose **Keep playlist**, then **Continue in app**. Review the videos and select **Add to my playlist**. Your private preview resumes at the same spot, with the same order and loop setting. Destination choices are reminders only. Connect each account separately when you are ready.

If you need to close the tab or switch computers, choose **Save project** first. This file includes copies of the videos, so allow enough disk space and keep it private. In an empty local Control room, choose **Open saved project** and select the `.247demo` file. The v0.11.0 download does not support saved projects.

Follow the steps for the file you received. GitHub’s source code archives are for developers.

- **Windows 10 or 11, x64** — Download the ZIP, choose **Extract All**, then open the 247 folder and double-click `Start 247.cmd`. Press Y to approve missing tools, then Enter if prompted. The first download can take a few minutes. Each download is verified before extraction. No Docker is required for a new native installation.
- **Ubuntu or Debian desktop** — Open the .deb in your software installer and choose **Install**. Launch **247ctrl** from Applications. If asked, press Y and Enter for a private Node.js download. If the file opens as an archive, use **Open With** and select your software installer.
- **Other Linux desktops** — Extract the ZIP, open a terminal in the 247 folder and run `sh "./Start 247.sh"`. Install FFmpeg and ffprobe with your software manager. Setup can download Node.js for recent glibc-based x64 and ARM64 systems with curl, xz, tar and sha256sum. Other systems need Node.js 22 or newer installed first.
- **macOS** — Extract the ZIP and double-click `Start 247.command`. Use Node.js 22+ with FFmpeg, Homebrew or Docker Compose.

**Using a ZIP or a launcher window?** Mission Control opens in your browser. If it does not open, visit `http://127.0.0.1:3247/dashboard`. Keep the launcher window open and the computer awake. Stop playback and any imports before pressing Ctrl+C in the launcher to quit.

**Using the Windows installer preview?** Mission Control opens in the app. You can close the window and reopen it from the system tray. To exit completely, stop playback, imports and armed automation, then right-click the tray icon and choose **Quit 247ctrl**. An existing service you started separately still needs its original launcher.

**Play a video privately** — On a new channel, select **Choose & play privately** and pick a short MP4 with sound. A small clip starts faster. The app saves a copy on your dashboard server, prepares it if necessary and starts a private loop. Leave this page open while it prepares. Unmute the file preview to check audio. Choose **Stop test** to end the loop. Your original file stays untouched.

**No video handy?** Choose **Play sample video**. You can skip to the control room at any time. If you already have a playlist or use an older version, select **Add video** if needed, then **Test privately**.

**Returning users** — If your library already exists, read **Updates and moving your channel** before replacing or moving any files.

**If setup stops**, check your connection and available disk space, then reopen the launcher. Do not bypass a failed checksum or security warning. If port 3247 belongs to another app, close it only if you recognize it.

**Keep this port private.** The local dashboard has no login. Anyone who can reach it can control the channel. For a server you manage yourself, forward the port with `ssh -N -L 3247:127.0.0.1:3247 user@host` from your computer.

## Reporting a crash

Reopen Mission Control and choose **Feedback and support → Review crash report**. On the desktop app you can also choose **Review crash reports** from the tray menu if the dashboard won’t open.

The report stays on your computer or server. It shows the latest recorded failure per component, repeat count, version, error category and playback counters. Records older than 14 days are removed when checked. A power loss or forced shutdown may leave no record.

Read the details before choosing **Copy reviewed report**. Share only what you’re comfortable posting. A GitHub issue is public. Include what you clicked and whether playback stopped. Keep stream keys, filenames and private links out of the message. **Save report locally** does not send a report to the team.

**Optional sharing** — If your version includes **Help improve 247ctrl**, open it under **Feedback and support** on the computer running the app. Crash summaries and daily feature counts are separate. Both start off. Choose **Review pending reports** to see what is waiting for automatic delivery. Turning off an option clears its queue. Check your choices after restoring a library. See [what gets shared](https://get247ctrl.com/privacy).

## Updates and moving your channel

**Already live?** Keep the current app running. Plan a break before changing the playback engine. Check for an upcoming show, a video transfer or an armed schedule before you quit.

- **Installed desktop app** — Open **App status** from the tray or menu bar. If you see **Manual updates** without **Update settings**, use the official download for your system. A channel running on another computer needs its own update.
- **ZIP launcher** — Stop the old app and back up your library. Extract the new ZIP into a separate folder. Keep the previous folder until you have checked the new version. Avoid running both launchers at once.
- **Debian or Ubuntu package** — Close 247ctrl, open the new .deb with your software installer and choose the upgrade option. Reopen 247ctrl from Applications.
- **Docker or server** — Update the machine that plays your channel. Reuse the original Compose project folder and storage volume. If Docker is unavailable, decline any prompt to create a separate native library. Starting an empty library can make your videos appear to be missing.

**If you have Update settings**, choose when 247ctrl can restart. **When I quit the app** downloads updates in the background. Closing the dashboard leaves playback running. **During a quiet hour** uses this computer’s clock. Close both app windows so the update can run when the channel is idle. **Only when I ask** lets you choose **Check for updates**, then **Restart and update** when ready.

**Dashboard stopped responding?** Open the tray or menu bar and choose **Reload dashboard**. If the problem began after a dashboard update, choose **Restore previous dashboard** when available. This changes the controls and leaves your recordings in place.

**Where is my library?** New Windows installs use `%LOCALAPPDATA%\247ctrl\data`. Linux uses `~/.local/share/247ctrl/data` unless XDG_DATA_HOME is set. Mac ZIPs and older installations may have a `data` folder beside the launcher. If you use a custom location, keep it. Back up the entire folder, including the hidden key. Never send this folder or its contents to support.

**Moving to another computer?** Stop playback and quit the original app before making a private copy. On the new computer, restore the complete data folder before opening 247ctrl. For a library stored beside the launcher, copy it next to the new launcher. Keep any existing library separate. If asked which library to open, check the recording count before choosing. Keep the original safe until you have confirmed your recordings, playlists, schedules and private playback. Native Twitch imports also need yt-dlp.

**Seeing an empty playlist?** Reconnect the drive with your recordings. In the desktop app, select **Choose a library for next launch** from the tray or menu bar. Pick the previous 247ctrl folder or its data folder, then quit and reopen the app. Keep that folder in place. If you use a ZIP, open the original launcher instead. Avoid importing or deleting anything until you find your original library.

## Server setup

Choose a Linux server with Docker Compose and SSH access. For guided setup without a terminal, skip to **Hetzner setup**.

1. Download the source, extract it on your server and open the folder containing compose.yaml.
2. Run `docker compose up -d --build --wait` there. Keep port 3247 private.
3. On your computer, run `ssh -N -L 3247:127.0.0.1:3247 user@server` with your SSH login and host. Leave that window open while managing the channel.
4. Open `http://127.0.0.1:3247/dashboard` and try a local test. Closing SSH disconnects the dashboard. Playback keeps running on the server.

Use **Stop stream** before maintenance. Run `docker compose down` to stop the service. Keep the media volume for your next start.

## Hetzner setup

Choose this option for an independent server. You need a Hetzner account and a read/write token for a dedicated project. Use only a trusted copy of the installer.

1. Select **Guided server setup** on the homepage, or choose **Server setup → Set up Hetzner**. In Hetzner Console, choose a dedicated project and create a temporary **Read & Write** token under **Security → API tokens**.
2. Paste the token and select **Check project**. Your browser sends it only to Hetzner. Keep it out of chat and issue reports. This step looks for an existing server before loading prices and creates nothing.
3. Choose a location and an available server size. When CX23 is unavailable, compare the other plans before selecting one. Review the disk space, server and IPv4 price, and traffic charges. Save the generated password under username **247**. Confirm the charge and certificate terms, then select **Deploy to Hetzner** once.
4. Wait for the server address. The installer checks availability and pricing again before ordering. If the quote changes or capacity runs out, review the new offer and save the replacement password. Once the address appears, save it and revoke the temporary token. Installation continues even if you close the browser.
5. Once the HTTPS check passes, select **Open dashboard** and sign in. If you see a certificate warning, wait and retry. Never bypass it.

**A fresh server starts empty.** Upload or import your recordings on that server. After a restart, a broadcast you explicitly started resumes from the beginning of the playlist. **Stop stream** clears that setting. A private test stays offline after a restart.

If the server cannot resume because a recording is missing, restore the recording, review your destinations and start again. A disconnected receiver is handled separately. The sender keeps retrying until you stop it. Check for a fresh receiver sample or verify playback at the destination after it reconnects.

When a connection stalls silently, the recovery timer includes the wait from the last sender progress until progress resumes. A receiver can take longer to recover. If you enabled automatic checks, **Needs attention** stays visible after a reconnect until a fresh sample confirms healthy audio and video.

If creation times out, check the Hetzner Console for `stream-247` before retrying. Select **Find existing server** to check again without placing another order. If you closed the tab, start with **Check project** in the original project. An existing server keeps its original password. The guest firewall blocks SSH. Use the provider’s web console for recovery.

**To stop billing**, save the files you need and delete the server in Hetzner Console. Check for remaining IPs and volumes. Turning off the server or stopping playback does not end billing. An incomplete install can still incur charges.

**If HTTPS never becomes ready**, check that the server is powered on. In the Hetzner web console, inspect `systemctl status install247 stream247 nginx` and `journalctl -u install247.service -n 80`. The root login for the web console is separate from the 247 dashboard password. Keep logs private. Resolve the reported problem before retrying installation on the same server.

## Your first stream

Choose **Channel** or **Studio** at the top of the sidebar. The menu beside the logo hides or shows the sidebar and opens it on a phone. Select **Search workspace** or press **Ctrl+K** (**⌘K** on Mac) to find a tool. Results in your current mode appear first. Use the arrow keys to select a result and press Enter. Escape closes search.

With an empty playlist, select **Play sample video**. The server creates a short test pattern with a tone, decodes two passes and removes the temporary file. Unmute the preview to hear the tone. The sample tests local media processing only. It never pulls your live feed or uses your destinations.

For a rehearsal with your own recording, use a short MP4 you have permission to broadcast.

1. Open **Control room** in Channel mode. If you configured a live source under Shield, a private test can also pull that feed.
2. On a new channel, select **Choose & play privately** and pick a recording. The test starts once the copy is ready. For an existing playlist, add any recordings with **Add video**, then select **Test privately** in either dashboard mode.
3. Let playback run longer than the clip to check that it loops. During playback the control room shows the current source, next recording and output status. The file preview opens your recording independently of the broadcast.
4. Select **Stop test**. Under **Destinations**, choose **Connect** beside Twitch or YouTube, or open **Custom RTMP / SRT**. Saving a destination leaves the stream off air. Choose **Review stream** to inspect where you will send video before you confirm.

**What passed?** The server could read and loop the clip. A local test sends nothing to a streaming platform. Verify the actual broadcast separately in each platform’s preview.

Use the navigation menu to open **Autopilot**, **Shield**, **Activity** or **Channel tools**. On a phone, open the menu beside the logo. **Studio mode** opens the signal diagram. Use **Playlist** for resumable uploads and trimming, **Destinations** for stream and receiver addresses, and **Activity** for delivery checks and logs. You can switch views during a private test without interrupting playback. Choose **Channel mode** to return.

To configure a sponsor rotation, open **Channel tools → Sponsors & rotation timing**. Add a slot, choose the interval and display duration, then select **Show messages automatically** and **Save timing**. **Show now** immediately puts a message on the TV guide and OBS overlay.

Open the options beside a playlist title to move it up or down while stopped, edit the episode, scan for breaks or remove it. Search appears with five or more videos. During a session, **Sending** indicates recent local progress. Receiver checks and platform previews give separate evidence of delivery. If a destination reports another publisher, check for an existing stream before retrying.

## Autopilot and visual workflows

Add a compatible MP4. Open **Autopilot**. If you previously collapsed the editor, choose **Edit workflow**. Follow the four connected stages from source to queue, schedule and output. The editor uses a fixed path. It never runs code from an imported recipe.

For a continuous channel, choose **Always on** from the templates. It starts immediately when armed and repeats the same queue until stopped. Use the default playlist order and an unlimited clip count to make changes during playback. Use a daily schedule for Twitch discovery or daily shuffle.

1. Select **5 min daily from now** to try a local rehearsal. The start time is rounded down to the current UTC minute. Choose a playlist order, bottom first or a daily shuffle. The clip limit applies after ordering. Zero includes everything.
2. Choose **Preview run** to see the first five clips, total loop length and whether live ingest takes priority. A preview never starts playback or imports anything.
3. **Save draft** remembers the settings. **Arm Autopilot** starts the schedule. An open window starts immediately. Rehearsal runs on the server without sending video to any destination.
4. Select **Pause Autopilot** to stop the scheduled run and disarm future runs. **Stop & disarm** also cancels future runs. Pause before changing destinations, deleting files or starting manually.

For a real broadcast, check every saved destination, select **All destinations** and confirm. Armed schedules persist across restarts even on local installations. The server must stay on. Choose **Every day** to select specific weekdays. Times use UTC. A window that crosses midnight belongs to the day it starts. The scheduler checks every five seconds. At 1440 minutes it stops and starts a new run daily, which can briefly interrupt delivery. Choose **Always on** to avoid this scheduled interruption.

**Least recently aired** puts recordings with no air history first, then those sent longest ago. Identical files with matching digests appear once. The limit applies after sorting. For a new subset each day, choose a timed schedule. Continuous rotation loops the full selection. Air history starts with this version and records local sender progress during broadcasts. Rehearsals and live input do not count. Receiver checks are separate.

**Resume interrupted recordings** is optional for Autopilot and Encore. The shared reader saves a nearby keyframe about every ten seconds and at automatic stops. Playback can repeat a few seconds after a crash. The position expires after eight days and applies only to the same armed workflow, selected queue, media and destinations. A changed selection, missing position or disabled option starts the queue from the beginning. Explicit **Pause** or **Stop** clears the position. A new shuffle or timed rotation can select a different queue. Independent readers with SHARED_READER=0 cannot use this option.

**Weekly variety** helps viewers who tune in at the same time each day. Choose **Always on**, **Playlist order** and **Preview run**. If a better order is available, **Try weekly variety** changes the draft and previews it again. You can also select **Weekly variety** directly. Previewing never arms a channel.

For example, a 24-hour loop can show the same episode every evening. Weekly variety tries seven passes through the selected clips, moving the starting point each time. The clip limit applies before the passes. Each entry plays once per pass, without cutting recordings or copying files. The whole sequence loops. For shows that need a fixed episode order or live queue edits, stay with playlist order.

The preview estimates distinct recordings across seven visits 24 hours apart, starting every 15 minutes in the first day. A shift must improve the average without lowering any of the 96 counts. Otherwise the original order stays in place. Matching file digests count once per viewer. The preview assumes a fresh start and uninterrupted playback. Resumes, live feeds and timing drift can change the result. Pause before changing a variety queue.

## Encore

Play recordings on a separate replay channel while your main Twitch channel is offline. You need an existing playlist and Twitch app credentials. Status checks use the public Twitch stream status. They do not import recordings or change Twitch settings.

1. Set TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET in the private server environment. Restart the server or recreate the Compose service. A downloader is unnecessary for status checks.
2. Use **Use playlist only** under Shield if you have a live input configured. Open **Autopilot** and choose **Encore** under **Play from**. Enter your main Twitch login without an @ sign. Check the spelling carefully.
3. Keep **Local rehearsal** selected. Choose **Preview run** and **Arm Autopilot**. The server checks at roughly 30-second intervals. It needs two consecutive offline results before starting or resuming playback. When the creator is live or a check fails, replays stop. Checks resume automatically. Network delays and Twitch reporting delays can extend overlap.
4. Pause before changing settings. For a public run, use separate replay destinations only. **All destinations** sends to every configured output. Check each address, especially the account behind each key. 247ctrl cannot identify an account from a stream key. Publishing back to the watched channel can cause repeated stops and starts.
5. Before arming, follow the disclosure checklist below. Arming persists after restart. **Pause Autopilot** or **Stop** disarms future playback.

For limited hours, uncheck **Always on** and select the days and UTC window. Encore checks status only within the window. Use **Now** or **After this clip** for eligible queue edits. A future one-time switch is unavailable because a creator can go live before it runs. Stopping an Encore run does not raid another channel or transfer viewers.

## Rerun disclosure

Use only recordings you can rebroadcast. In Twitch stream information select **Rerun** and put **[Rerun]** at the start of both the title and Go Live notification. **Copy replay notice** prepares text for you. Apply it yourself and check the public player. See [Twitch guidance](https://help.twitch.tv/s/article/video-on-demand?language=en_US).

If you use OBS, select **Download OBS badge** in Encore and add the PNG to the replay scene as an image source. Direct server playback does not insert graphics into the stream. An OBS badge does not change platform labels.

## Change a playing queue

The viewer guide, chapter cues, current rating target and XMLTV schedule follow the committed queue, including repeats, filtered selections and shuffle order. Draft edits take effect after a successful handoff. Independent readers estimate position from an advancing sender. A live feed or unavailable position suppresses playlist timing. The idle guide previews the library. Future slots are projections.

The watch page labels replays and counts down to the next scheduled recording. Set a public main channel link in **Channel tools** and use **Edit episode** to set or clear an original air date. Twitch archives can supply this date automatically. XMLTV includes the original date and marks a recording as previously shown when a valid date is available. The main channel link appears on the watch page. Apply platform labels and OBS graphics separately.

1. Add or reorder clips. The saved order applies on the next start unless a persistent timed switch is waiting.
2. Under **Playlist**, review the new first clip. Choose **After this clip** to let the current video finish, **Now** to interrupt it or **At a time…** to start switching at a local time within seven days. Confirm your choice. Publishers stay connected during a successful handoff. If Shield is carrying live video, the change affects the backup.

   For a time that survives a restart, use **Always on** with all clips in playlist order, or a manual broadcast with automatic resume already enabled. Look for **Survives restart**. The previous queue restarts from the beginning until the scheduled time. If that time passed while offline, playback starts with the edited queue. Cancel the switch before making more edits.

   **Stop** cancels the timer and leaves the playlist edits saved. Manual sessions without resume and end-of-clip switches lose the timer on restart. Scheduling never enables automatic broadcasting on its own. Allow time for the reader to start and receivers to buffer. Older files may have estimated clip lengths.
3. Check the result above the playlist and confirm picture and sound at each destination. If the next reader is still loading when a clip ends, playback continues and the switch retries once after the following clip. If checking or saving takes longer, the current queue keeps playing. You may see the next clip from that queue briefly before the switch. A failed check leaves the previous queue playing. If a save fails and the previous queue cannot be restored on disk, the player reconnects after verifying the recordings. Correct the saved queue before restarting.

Use manual playback or **Always on** with playlist order, all clips and the shared reader. Standby, timed schedules and filtered queues keep their original selection until the next start. Stop playback to delete a file. The handoff checks initial audio and video configuration. Use matching H.264 and AAC settings throughout. It cannot guarantee uninterrupted playback on every receiver.

Under **Workflow files**, **Export JSON** saves the recipe including any Twitch login. It omits destination IDs, credentials, files and approval. **Import JSON** only fills the editor. Review the draft and confirm on the new installation. Templates and imports replace unsaved edits.

## Archive to broadcast

1. Open **Archive → Review**. Add your own exports, including recordings from different platforms, or copy a batch from a configured server folder. The folder picker shows copy size and space after a 1 GB reserve. Pages contain up to 120 files. Uploads can resume from the same screen. The inbox is private and survives a restart.
2. Select a recording and scan for breaks. Inspect each suggestion. Quiet dialogue and still slides can be intentional. **Exclude** removes a suggestion from the timeline. You can also enter up to 64 ordered sections to keep, in seconds. Batch preparation scans the next 120 visible unprepared recordings and makes full previews for those with no suggestions. Review the others individually.
3. Set the title, original date, game or series and optional numeric Twitch game ID. **Prepare replay** creates a private preview. Listen across cuts, check the picture and confirm permission for that version. **Approve and add to playlist** adds the replay to the saved order. Armed workflows can use it on their next start. Original files stay intact. Setting an item aside only hides it.
4. During editable playback, a single new approval can compete with the scheduled next recording. Choose **Vote on the new approval** in Playlists. You need two existing entries, compatible encoders, no other draft changes and at least 12 seconds left. The vote runs for up to a minute and closes about six seconds before the boundary. A clear winner requests a handoff. Check what actually starts in Control room. A failed switch keeps the previous queue. With no winner the active order continues and the saved edit remains available.
5. For an ordinary edit use **After this clip** on the playing queue, or stop and start a private test. Review destinations before sending. Preparing or approving a file never starts a broadcast.

**Twitch archives** can watch one authorized login every 15 minutes while the server runs. It remembers the initial page and checks for newly created public recordings after the creator goes offline. It checks the latest 20 results and remembers up to 2,000 discoveries. A recording outside the page may still exist. Retry failures manually or supply your own copy. Stop watching to prevent further imports. In-progress work can finish. Direct Autopilot discovery is a separate path that adds recordings to the playlist. Clear its login before using inbox discovery.

## Find a moment and build a block

Open **Archive → Plan**. Search for a title, game, date or phrase in an approved recording. Choose a caption result to preview the moment. A phrase can cross adjacent cues. Check the coverage line before drawing conclusions from an empty search. Older uploads may have lost text under previous caption limits. Upload the original again if you still have it.

For example, search for a town name in a collection of council meetings. Check the relevant moments, use the matching recordings as your pool, then remove any meetings that are outside the scope of the show. Each selection includes the whole approved recording. To air a short excerpt, prepare and approve the cut separately in Review.

Choose **Download Tiny English** to set up transcription. Confirm the 77.7 MB download from Hugging Face once. The server verifies the file and enables **Transcribe locally** without restarting. Your recordings stay on the host. If you already use a custom model, keep it. For offline setup, place the official `ggml-tiny.en.bin` in the station data directory and choose **Check again**. An FFmpeg build with the Whisper filter or `whisper-cli` on PATH is required.

**Transcribe locally** creates a private draft. Read the full draft, check names and numbers, then publish or dismiss it. Publication replaces that recording's captions. Viewers can read them while the recording is on the playlist. A draft disappears on server restart. If the recording or captions change, run transcription again. For corrections, upload a checked SRT or VTT file up to 2 MiB. Check any skipped blocks.

**Find a reused excerpt** compares the pictures in two approved recordings. Use a 3–120 second excerpt and a reference up to four hours long. Inspect both sides of a possible match. Edits and short sequences can prevent a match. The comparison never hides, deletes or merges media.

1. Choose 1–200 eligible recordings and a budget of 1–1,440 whole minutes. Optionally pin a first show. Related cuts and copies with shared source identifiers count once per pass.
2. For a recurring show, set a UTC start and weekdays. **Use time until next block** takes the shortest upcoming interval across the selected weekdays when another saved block starts within 24 hours. Choose **Refit at each start using this pool** to favor less recently aired material each time. Leave it off to keep a fixed running order.
3. Choose **Preview block**. Check excluded recordings, unused time and overlaps in the seven-day preview. If time remains, inspect suggested shorter recordings and choose **Add and refit** to include one in the eligible pool. Check the revised order before saving. The planner can rearrange selections, but it never cuts a show or inserts unapproved media. Some pools cannot cover every second. The playlist loops until a successful switch.
4. Choose **Save to Playlists**. Saving never starts playback. Loading a rotating playlist by hand uses the saved order. Scheduled starts recalculate from the saved pool, keeping the first show if one was required. Each rotating pass is limited by its budget and the next scheduled start. If the required show no longer fits, that start is skipped.

The week is a forecast of first passes using current availability. Check it again when media changes. A running show finishes before a switch. The public guide follows the committed queue. It does not advertise tentative blocks.

## Saved playlists and votes

Save different orders in **Archive → Playlists**. The lists share media. Loading one while stopped changes the saved order. Other approved recordings stay in the picker. Remove a recording from saved lists before deleting it. An editable running playlist switches only at a successful clip boundary.

After saving a recurring playlist, open **Archive → Playlists** and select **Switch at scheduled blocks**. Choose how long to keep the rule.

- **Enable for this session** runs scheduled blocks only during the current editable playback. Stop and restart clear this choice.
- Select **Remember scheduled blocks across restarts**, then **Remember schedule** to save the rule. You can do this while stopped. The schedule waits for a separately started editable rehearsal or broadcast, including one resumed by an existing playback policy. Saving the schedule never starts playback or changes your destinations.

The remembered schedule shows the next requested UTC start and explains any delay. Stop ends playback and leaves a remembered rule waiting. When playback returns, only future UTC starts are considered. Each start requests the next clip boundary so a long episode can delay the switch. You can cancel a pending switch. **Turn off automation** removes the remembered rule and unlocks playlist edits without deleting your saved playlists. Voting always ends with the session.

Automatic votes offer two eligible recordings from the playing list, excluding the current recording, duplicate media and recent plays within the cooldown. Game votes require two distinct game labels other than the current game. The cooldown filters vote choices, not the fallback schedule. Short clips, missing choices, ties and empty polls retain the order. Use Channel tools to close a poll without applying it. Live inputs, limited runs and Weekly variety do not support binding live edits.

A pending edit or a delay of at least a minute skips the affected scheduled start. Check Activity for the reason. Later starts stay scheduled. Invalid automation settings leave the previous policy in place.

## Delivery and chat

Use **Archive → Delivery** while stopped with Autopilot paused. Choose original quality or prepare shared H.264 versions targeting 2.5 Mbps up to 720p or 4.5 Mbps up to 1080p. Encoding takes time and extra space. You can prepare missing versions during editable playback. Archive approvals prepare the qualities currently playing. Other imports and saved lists may need **Prepare** first. Versions support playlist edits and voting. Live input, staged rollout, standby and position resume are unavailable with alternate qualities. A private test reads each selected quality locally. Check upload capacity for every destination, including audio and overhead.

Preview the rerun title and category for each destination. Event reminders stay local. Twitch title and game ID updates require server credentials and explicit opt-in for one Twitch output. Confirm that the configured Twitch account matches the replay destination. Updates begin only during actual replay sending. An omitted game ID leaves the category unchanged. Apply platform rerun labels and notifications manually. Use the separate YouTube event controls below to schedule an event.

Delivery history separates sender interruptions and recovery from fresh receiver samples. Times between checks remain unobserved. Optional picture comparison uses an additional local decode during eligible checks, at least 30 seconds into a recording with more than 20 seconds left. A mismatch can mean a different recording, long delay, cropping or overlays. Verify in the player. The comparison never changes playback.

**Switching qualities together.** Apply now, at a time or after the current clip. A vote or scheduled playlist uses the same handoff. Every selected version must have the requested files, a compatible keyframe and both tracks ready. If any version fails the check, the original queues keep playing. Confirm the change in Activity. Network latency can still differ between destinations.

## YouTube events

1. Add a dedicated reusable YouTube RTMP destination. Configure YouTube OAuth on the server. In **Archive → Delivery**, open **YouTube event**. The event title and description are separate from private reminders.
2. Choose the audience, visibility, start and end. Times are shown in your browser’s time zone. Daily and weekly repeats use UTC and may move by an hour locally when daylight saving changes. Start with private visibility.
3. Review the confirmation. Scheduling creates an event and binds it to the matching reusable stream. **Scheduling does not start the encoder.** Start sending separately or configure Autopilot. A private rehearsal cannot activate the event.
4. During the window, automatic activation requires fresh publisher progress and YouTube reporting the bound stream as active. The server checks periodically. Allow time for YouTube to process a change. The server requests completion at the end. YouTube can also end the event when ingest stops. Ending the event leaves your local publisher running. Schedule a stop in Autopilot if needed.
5. For repeats, stop sending between occurrences. After completion and while the stream is idle, the next future occurrence is created. Missed occurrences are skipped. Use **Check status** to reconcile a change. An ambiguous creation result needs review in Studio before you detach and try again. **Retry binding** reuses an existing event. **Cancel event** deletes an upcoming event. **Detach** leaves it on YouTube and ends local management.

## Combined chat and replies

Enable the desired Twitch, Kick and YouTube chat listeners in Channel tools. Open **Archive → Chat**, select **Start reading** and optionally **Connect TikTok**. TikTok uses the TikFinity desktop bridge on the server machine and accepts chat commands including votes. Stopping combined chat disconnects TikTok, clears the in-memory 150-message buffer and removes local mutes. Other voting listeners continue.

Use **Reply** to address the original viewer. Twitch and Kick use native threads when the original message ID is available. Other replies add a mention. Choose a different room to send only your new text there. A destination needs credentials and a recent message. Review the destination and text before confirming each send. A queued TikTok action still needs verification in TikTok. For an uncertain result check the platform before trying again. Hiding a viewer applies only to this dashboard.

## Trim a recording

In Channel mode, stop playback and pause Autopilot, then choose **Scan for breaks**. Review stretches of silence or a nearly still picture, including waiting screens with music. A quiet scene or slide can be intentional. Preview each suggestion and select a range to keep. No automatic cuts are made. The original stays in your playlist.

Stop playback and disarm Autopilot. Open a title in **Playlist**, choose **Trim a copy**, and mark the start and end in the player or enter seconds. Choose **Check cut**. Review the actual range before selecting **Add trimmed copy**. The new file joins the playlist alongside the original, so remove the original from playback if needed.

Cuts snap inward to video keyframes. Widen the range if there are too few keyframes. The server copies encoded audio and video without re-encoding. Allow disk space for the copy. Check both tracks before broadcasting, especially around sensitive material. This tool is unsuitable for precise redaction.

## Incident alerts

Select **Enable browser alerts** in Activity and allow notifications. Keep the dashboard tab open. Use localhost or HTTPS. Background tabs may delay alerts. For unattended broadcasts, [configure a server webhook](operations.md#incident-webhook).

## Automatic Twitch archives

Optional. Install yt-dlp and configure TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET from your own Twitch developer application in the server environment before starting. Docker Compose passes these optional variables through. For a service use a private environment file. Never put credentials in recipes, issue reports or the dashboard. Leave the login blank to skip discovery.

Enter the broadcaster login and confirm you have rights to import and replay their public archives. Arming checks immediately and every 15 minutes, including outside the playback window. The first check can import the latest existing replay. While the channel is live the check waits. Only the newest public archive is considered. This is not a backfill or a guarantee that every stream is imported.

Automatic imports need 11 GB free to begin. Newly armed workflows allow up to 100 GB per recording and reserve 1 GB of disk space. Existing arms keep their 10 GB cap until you pause and re-arm. Check Autopilot for the limit, latest result and next check. A failed or cancelled download is skipped while armed. Choose **Review VOD** to fill the manual form, verify rights again and retry. **Browse Twitch archives** in Channel mode helps you choose from recent public recordings. It never starts an import on its own. Selecting bottom first plays recent additions first unless you manually reorder them.

## Twitch imports

Use a public Twitch recording that you own or have permission to rebroadcast. Native installs need a current `yt-dlp` executable on the server. The Docker image includes it.

1. In **Import from Twitch**, paste a link such as `https://www.twitch.tv/videos/123456789`.
2. Confirm your rights and select **Import VOD**. Keep the server online. The transfer continues if you leave the page.
3. Check **Activity** if the recording does not appear. Select the clip to preview it before broadcasting.

247ctrl imports the full recording, even if the link includes a timestamp. It selects a combined stream up to 1080p and repackages it as MP4 without re-encoding. Manual imports support up to 100 GB each for the input and output, subject to disk space and a 24-hour transfer timeout. Leave at least 1 GB free. One import can run at a time.

For a restricted recording you own, download a compatible MP4 from Twitch Video Producer and use **Add video**. The importer does not use browser cookies or account credentials.

## Taking over from another server

Prepare a separate installation with matching media, outputs and a live source reachable from both servers. In Studio, open **Destinations → Use this server as a backup** and choose **Warm standby**. It runs the playlist and Shield locally without publishing. It uses CPU and may pull another copy of the live feed. A standby does not copy files or synchronize the exact playback position.

1. Wait for **Standby ready**. If the queue changes, stop and restart standby.
2. Ensure the previous publisher cannot reconnect. Stop it and disable its restart policy. If you cannot confirm it has stopped, do not take over.
3. Choose **Take over** and confirm. The prepared relay stays open and the outputs start at a keyframe. Verify each receiver.

This is an operator-controlled handoff. The two servers cannot elect a leader on their own. For orchestration, use a single external authority that can prevent the old host from publishing. Disable independent broadcast auto-resume on both hosts. A session ID guards against stale clicks on one server only.

Use two-second keyframes for faster joins. Platform buffering, network faults and longer keyframe intervals can increase recovery time. Rehearse on private test destinations before using this for a live show.

### Sharing destinations between two active servers

Advanced operators can keep selected outputs running during takeover. Configure this server’s own destinations first and the peer’s destinations last. With automatic resume disabled, send a local authenticated POST to `/api/start` with `{"initialOutputs":["first-output-id"],"confirm":true}`. Use the actual first output ID from `/api/state`. The selection must be a nonempty prefix shorter than the full list. Use complementary, non-overlapping selections on the peer. Each server must be able to read the same source independently.

After confirming the peer cannot publish, use **Take over**. For automation, read `standby.ready` and `standby.session` from the state endpoint and POST `{"session":"current-session-id","confirm":true}` to `/api/promote` with the same operator authentication and `X-247: 1` header. Promotion adds the remaining publishers to the running relay. A repeated request is rejected. Do not use ordinary **Review & go live** for partial operation, as it starts every output.

## Checking recordings and delivery

Stop playout and pause Autopilot, then choose **Check library**. The scan reads each distinct file once and compares its SHA-256 with the original upload. Leave the dashboard open until the scan finishes. Storage totals count file bytes once per hard-linked file and exclude temporary data and filesystem overhead. Older clips without a checksum appear as unverified.

If the scan finds a missing or damaged recording, 247ctrl blocks playlists containing it. Remove the affected positions or restore the original files and run the scan again. Each start also checks file type and size. Run the full scan after restoring a backup to catch changes that preserve file length.

Open **Receiver history** for the ten latest playback checks. Export up to 500 local samples as JSON, including the output position, time, check duration, result and quality warnings. A confirmed sample means that audio and video advanced during the check. A gap of 2.5 seconds or more in either track, including a late start or early finish compared with the other track, leaves the sample unconfirmed. A frozen picture or silence can still be present. Checks cannot establish uninterrupted delivery between samples.

## Preparing uploads

Select an MP4 in Mission Control. Pause and reselect the same file to resume after a restart. Your browser checks the saved portion locally and sends only missing 4 MiB chunks. One incomplete upload is kept per installation for about 24 hours. Use **Discard paused upload** to switch files. Keep at least 1 GB free beyond the upload, plus space for any conversion.

Choose **Auto** to keep compatible clips through 1080p byte-for-byte and downscale larger SDR landscape clips to fit 1080p. Downscaling is lossy. Stop playout and pause Autopilot before conversion. Your original local file stays intact. Playlist matching still applies.

For multi-clip playlists, the server reads up to 2 MiB from the next distinct file into the operating system cache near its estimated start. Timing can differ during failover or retries. Set `READ_AHEAD=0` to disable this.

**Connect local OBS Studio** is available when the server and OBS run directly on the same computer with the default loopback binding. Enable password-protected WebSocket on port 4455 in OBS. Enter your relay’s RTMP publish URL including its key and your WebSocket password. Confirm to replace the current OBS profile’s streaming service. This does not start streaming. Save the relay’s playback URL separately as the live source. For Docker or remote servers, configure OBS manually.

Choose **Original** to keep the uploaded bytes unchanged. Exact duplicates in this library can share storage on filesystems supporting hard links. For compatible landscape SDR MP4s, pause Autopilot and stop playback to use **Optimize**. Keep the original on your device. The server stores only the prepared copy on success. Watch Activity for the outcome. Channel mode can automatically match uploads up to 10 GB to the playlist. For resumable uploads up to 100 GB, open **Studio mode → Playlist** and select **Choose MP4**. Keep the tab open during transfer. After an interruption, select the same file again to verify existing blocks and send only missing data.

The 1080p and 720p options cap the output within 1920 × 1080 or 1280 × 720, preserve aspect ratio and avoid upscaling. Both re-encode video with H.264 and may lose fine detail. Compatible AAC audio passes through. Check your encoder compatibility again before using Shield. For an existing playlist, the new output must match the first clip. Conversion requires temporary disk space and may take longer than the clip.

To reduce upload traffic, run `node prepare.mjs input.mp4 output.mp4 1080` on a computer with FFmpeg before uploading. Choose a new output filename. If a same-resolution conversion would grow the file, use Original instead.

## Playlist compatibility

247ctrl copies encoded audio and video to keep CPU use low. The first clip sets the format for the rest of the playlist.

- **Container** — MP4, up to 100 GB per clip, with exactly one video track followed by one audio track.
- **Video** — H.264 with 8-bit 4:2:0 color. Match resolution, frame rate and time base across clips.
- **Audio** — Mono or stereo AAC-LC at 44.1 or 48 kHz. Match sample rate and channel count.

Use the arrows to reorder clips. **Repeat** adds another play without a second upload on storage that supports hard links. Each entry can be removed independently. Keep the original recordings elsewhere before deleting anything.

If two clips look identical but one is rejected, compare their export settings. For example, 59.94 and 60 fps are different frame rates. Export the mismatched clip using the first clip’s settings, then test the transition.

## Multistreaming

Each destination receives the same playlist through an independent connection. You can configure up to five destinations.

1. In the platform’s creator dashboard, find its ingest URL and stream key. Check its current simulcasting and prerecorded content rules.
2. While 247ctrl is stopped, enter a name and the complete URL including the key under **Destinations**. Prefer RTMPS when available. Select **Add destination**.
3. Check every saved destination. **Review & go live** lists the source, all saved destinations and restart behavior. Only confirm **Start sending** when every destination should receive the program. If the configuration changed, reopen the review. Use a private or unlisted broadcast on the platform if available for your first test.
4. Verify picture and audio at each platform. An increasing frame count in 247ctrl measures sender progress only.

**Check receiver** appears while sending if you supplied a receiver playback URL when adding the destination. Enter an authorized RTMP, RTMPS or SRT playback feed for that exact output. Never use a publish-only key as a playback URL. One check at a time pulls a short sample and verifies decoded audio and video timestamps advance by at least three seconds each. It also flags three seconds of near-static video or silence, and persistent audio clock slip. The result ages after a minute. It cannot identify the program, prove viewer reach or certify continuous delivery. Unconfirmed can also mean that playback access failed. Keep receiver credentials private like stream keys.

**Connect production systems** such as TVU or IRL Toolkit using the endpoint that your particular service exposes. For an RTMP server and key, join them with a single slash. For SRT use a remote listener that accepts MPEG-TS with H.264 and AAC. Use a caller URL such as `srt://receiver.example.org:9000?mode=caller&latency=200000`. Latency is in microseconds. A streamid and passphrase may be included. Use FFmpeg with libsrt. 247ctrl only initiates connections. For push-only sources send to a separate ingest bridge, then give Shield the read URL. Rehearse before broadcasting. No vendor account access or native bonding is included.

**Shared reader** runs by default for manual and editable continuous playback. A reader failure can affect every output. Set `SHARED_READER=0` and restart for independent playlist readers without live queue changes. Shield already reads its backup once. Every destination still uses outbound bandwidth.

**Protect your keys.** They are stored on the server in plaintext and may appear in process arguments. Use a trusted single-tenant host. Never share a complete destination URL.

## Shield rehearsal

1. Open **Shield** in Mission Control. Choose a compatible backup MP4. During a fault the whole playlist can play. Review every item.
2. Connect a dedicated test feed using its playback address. Save the source. Match the encoder settings described below. Stop other playback and disarm Autopilot first.
3. Choose **Rehearse privately**. This reads your source and plays locally without sending to any configured destination. Wait for the live source and backup to be ready.
4. Disconnect only the test encoder. Once Shield shows the backup, reconnect it. Wait for the live source to return. Choose **End rehearsal**. If the feed stays unavailable, check the relay playback URL and encoder settings.

The drill records local source selection. It cannot confirm what a viewer received. To broadcast later, add the intended destinations and review them before sending. For delivery checks, use an authorized receiver playback URL.

## Live backup

Shield switches to a warm playlist when the live feed loses audio or video packets. It requires a separate readable source such as MediaMTX. Check that the dashboard shows the backup as ready before relying on it. Enable decoded quality checks if you need to detect a frozen picture that still sends packets. Shield cannot protect against the entire server going offline.

1. Send OBS to the ingest server. Save its RTMP, RTMPS or SRT caller **read URL** under **Live takeover** in 247ctrl. Use separate destination URLs for viewers.
2. Match the live encoder’s H.264 parameter sets and AAC settings to the backup. A two-second keyframe interval is a good starting point.
3. Choose **Test privately**. Check for a healthy live input. Disconnect the test feed, watch the selected source change to the playlist, then reconnect and check that live returns.
4. Test again on a private destination to check the picture, sound and timing at the receiver.

A short freeze can occur while the relay detects an outage or waits for a keyframe. If the input is incompatible, the playlist stays selected. The backup runs continuously and shares the server with the live relay. It cannot protect against loss of that server.

## Live quality protection

Save your live source under **Shield**. While stopped, pause Autopilot and select **Monitor decoded video and audio**. Save protection and run a local test. Check Mission Control and Activity before going live. Monitoring uses one extra local FFmpeg decoder per channel without another network pull. Replacing the saved source resets its rules.

**Monitor only** leaves the source on air when quality warnings appear. Select individual symptoms to request a switch at the next available backup keyframe. The detector runs on a separate copy. Check CPU headroom and verify that your FFmpeg build includes freezedetect and silencedetect.

- **Still picture** watches a small grayscale sample about five times a second. Eight seconds of very little change can trigger backup. Leave this off for radio artwork, slides and static scenes.
- **Silence** looks for eight seconds below approximately −50 dB across all channels. Check mute and mixer settings. Keep this rule off if long pauses are intentional.
- **Audio clock slip** compares audio timestamp progression with the duration of decoded samples. A difference of at least 250 ms lasting a second triggers a warning. It clears after two seconds below 100 ms. Check encoder clocks and reconnect the input if timing stays wrong. Constant lip-sync offsets and video-only drift need a separate playback check.

**Recovery** keeps checking the source during backup. Shield waits for at least five healthy seconds and a compatible live keyframe. After analyzer startup it requires at least nine seconds of decoded history before lifting an existing hold. The normal switch on lost packets remains active without these checks. If analysis stalls, Shield restarts the analyzer without restarting publishers. A hold stays in place until fresh readings are available. If backup is unavailable, a usable live feed takes priority.

**Receiver samples** report symptoms separately from sender progress. They never switch your source. A confirmed sample may still show a quality warning. Check your platform preview and download a Health report for support. Monitoring cannot guarantee continuous delivery or repair an upstream camera.

## Storage and bandwidth

The playlist shows available space and an estimate in hours based on your queue’s average bitrate, or 6 Mbps before the first upload. The estimate reserves 1 GB. Leave extra room for conversions. Split recordings larger than 100 GB before uploading. A paused upload can resume using its existing partial file.

At 6 Mbps video plus 160 kbps audio, one hour uses about 2.77 GB. A 100 GB library holds about 36 hours at that rate before overhead.

A recording takes disk space once, but each destination consumes upload bandwidth continuously. Three destinations at that bitrate need about 18.5 Mbps of sustained upload before overhead. Allow extra capacity for spikes and other traffic.

Keep free space for an entire incoming file during uploads. Back up recordings, the playlist and credentials securely. Native installs use `data/`, Docker uses its media volume and the Hetzner installer uses `/var/lib/stream247`.

## Troubleshooting

**The dashboard shows seconds instead of frames.** Some FFmpeg versions report only output time during stream copy. Check that the number advances past the end of your clip. Verify picture and sound separately at the destination.

**One destination stopped.** Check its platform status, stream key and ingest URL. A previously working output gets a quick retry after half a second. Initial connection failures wait two seconds. Further failures back off to 30 seconds. After 15 retries, the affected publisher tries every five minutes until recovery or Stop. Choose **Retry now** to skip the wait. Other outputs can continue. Stopping the channel to edit a key interrupts all destinations.

**The dashboard says Stalled.** Check whether the frame counter advances and whether the receiving platform still shows video. The supervisor restarts a publisher after 20 seconds without initial progress or 10 seconds without further progress.

**The playlist is empty after an update.** Check the original data folder or Docker volume and project name before uploading again. Do not delete volumes as a troubleshooting step.

**A stream resumed after reboot.** On the Hetzner installation, use **Stop stream** before shutting down if you want the channel to stay offline. Local setups default to manual restart.

**You need help.** Include your install method, operating system, codec settings and the last relevant Activity message. Remove tokens, destination URLs, email addresses, video links and any other private details.

## Mission Control

The receiver summary counts successful, recent audio and video checks for healthy senders within the last minute. An unchecked feed may still be working. Confirm visibility in each platform’s player.

In Channel mode, look at each destination’s local queue, progress and receiver check separately. Expand **Session history** for recent congestion, retries and recoveries. A sender can recover before a fresh receiver sample arrives. History resets when the session ends.

In **Studio → Overview**, follow the cables to see which inputs feed Shield. Moving lines indicate local progress. **Preview first file** opens the first recording in the saved queue while idle. During playback, **Preview current file** opens the identified recording from the beginning. Check your platform player for what viewers receive. Choose **Edit workflow** to schedule playback.

If a destination or the playlist changes while you review a broadcast, close the review and reopen it to check the new details. Do the same after a connection loss. **Review & go live** repeats your playlist until stopped. Use an approved persistent endpoint and check your platform’s account settings, event limits and content rules. For a radio channel, upload an authorized MP4 program with a visual track and audio.

For an unattended channel, use a service supervisor with a durable data directory. Enable `RESUME_BROADCAST=1` only if you want manual broadcasts to resume on restart. Test a restart privately. Explicit Stop clears the saved broadcast intent.

**If the picture stutters**, check Activity. Three consecutive ten-second windows below 92% of the playlist frame rate trigger a warning on builds that report video counters. Two healthy windows clear it. Variable frame rates can affect this estimate. Check upload and CPU first. A stalled publisher is recycled independently. Retry now skips its current delay. After repeated failures check the stream key and provider status. Stop and restart after correcting the settings.

**For periodic checks**, add a playback URL and select **Check automatically**. Healthy receivers are sampled every five minutes. After a failed or flagged sample the next check is due in 15 seconds, then one minute, then every five minutes. A reconnect triggers a fresh check after three seconds of progress. The oldest due check goes first on the next five-second scheduler tick. Checks run on the server, one at a time, with a 15-second timeout. A failed sample leaves publishers running. Activity records receiver status changes. **Health report** downloads a local summary with anonymous output slots, counters and event categories. Review before sharing. Nothing is sent automatically. Use StreamerToolkits for OBS-specific checks.

## Activity and feedback

Open **Activity** in the dashboard to see the last 40 events. Select **Problems only** for warnings and failures. **Download logs** saves up to 200 recent events including retries, source changes and stops. Times in the download are Unix milliseconds. Destination numbers follow the order at startup.

Review any report before sharing. Leave out keys, private URLs, recordings and personal details. Open **Community** to suggest a feature or report a bug. Check which server receives your message before submitting.

## Assistant diagnostics

Open **Activity → Connect assistant** in the channel dashboard. No stream keys, terminal or SSH tunnel are needed for a local dashboard or a current Hetzner HTTPS installation.

1. **VS Code or Cursor** — Choose the app and accept its install prompt. If the browser blocks the app link, use **Copy URL** instead.
2. **Local Codex** — Select **Add to Codex** and confirm. This option appears with the native desktop launcher when Codex CLI is available. Reopen your Codex session. Existing entries stay untouched.
3. **Remote Codex or another desktop client** — Select **Copy URL**. In the client’s MCP settings, add a Streamable HTTP server named 247ctrl, paste the URL and choose OAuth if prompted. The client must support OAuth discovery, dynamic registration and a supported callback.
4. **Approve HTTP access** — Sign in to the 247ctrl dashboard if prompted. Check that you started the request and recognize the return address. Choose **Allow access**. Ask “Use 247ctrl to check my channel. Is the backup playing? Which outputs retried?”

**Disconnect.** HTTP access lasts 30 days. Choose **Revoke HTTP access** to end all HTTP grants immediately without stopping playback. If a client cannot reconnect after a restart, remove its saved connection and add it again. Remove the separate local Codex entry in Codex settings to disconnect it.

**Existing servers.** The browser installer includes this feature for new servers. Older installations require a runtime update. A private Docker server with no HTTPS endpoint is reachable only from its own machine or private network. Use an authenticated HTTPS installation for remote access. Never publish the unauthenticated dashboard or forward port 3247 to the internet.

**Optional local stdio setup.** For clients without HTTP support, keep the extracted folder in place. With Node.js 22+, run `node mcp.mjs --config` on the assistant computer to generate stdio settings. Use `node mcp.mjs --check` to check local connectivity or `node mcp.mjs --codex` for manual registration.

**What your assistant receives.** The HTTP server exposes four read-only tools. The local adapter only reads `/api/diagnostics` on loopback. Your assistant may share results with its model provider. The tools omit keys, URLs, names, raw logs, recordings and feedback. Other tools enabled in your assistant have their own permissions.

- **channel_health** checks readiness, the selected source and backup status.
- **output_status** shows numbered publishers, local progress, retry counts and delays. Check the destination preview to confirm viewer delivery.
- **recent_events** summarizes up to 20 recent events. A switch to playlist can also happen during startup.
- **capacity_estimate** reports filesystem space and projects 30 days of continuous playback using the playlist’s average bitrate and all configured outputs. Repeated clips count toward play time. This excludes protocol overhead, live traffic and retries. It cannot measure your provider’s bill.

## Assistant setup

Choose Set up with your AI assistant on the home page. Select Claude Code, Codex, Gemini CLI or Antigravity. Review the prompt and paste it into a local workspace. Your assistant checks the installation and returns your dashboard address. Keep stream keys in the dashboard. Setup does not start a broadcast.

## OBS countdown

Choose Free OBS countdown on the home page. Set the duration and show title. Download the HTML file. In OBS, add a Browser Source, select Local file and choose the download. Refresh the source when you want to restart the clock.

## Publish a video channel

On the home page, choose **Build your own video channel**. Name your channel and choose an accent colour. Select the MP4s you have rights to publish. Check the displayed order, then download index.html. The builder reads filenames and leaves the original files on your computer.

Create a new folder containing only index.html and copies of those MP4s. Keep filenames unchanged. Open index.html, press play and check that the next episode starts. If a device blocks autoplay, select the next episode manually.

To publish, copy the folder to a static website with HTTPS, video/mp4 content type and byte-range support. Test seeking on a phone. Your hosting provider serves each viewer separately. At 6 Mbps, one hour watched by 100 people transfers about 270 GB before overhead.

Anyone with a public MP4 link can download it. Keep private videos, keys and dashboard files out of the website. This player has no viewer accounts, subscription enforcement or DRM.

## Creator kit

Open **Put 247ctrl on stream** for the Signal badge, project icon, screenshot and sample credit. Add the badge as a local Browser Source in OBS. The suggested source size is 440 by 94 pixels. Scale it down to half size on a 1080p canvas. Attribution in the channel builder is optional.
