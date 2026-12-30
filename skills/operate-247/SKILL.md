---
name: operate-247
description: Operate, automate, monetize, and troubleshoot a running 247ctrl 24/7 Twitch and YouTube channel using the REST API, zero-dep JS/Python SDKs, or read-only MCP tools. Works across Claude Code, Codex, Cursor, Windsurf, Gemini CLI, Antigravity, and local LLMs.
---

# Operating 247ctrl (Agent-Agnostic Playbook)

Use this skill whenever the user asks you to configure, automate, monetize, or troubleshoot a running **247ctrl** server (`http://127.0.0.1:3247` by default).

## Hard Safety Rules
1. **Never ask for or print stream keys, OAuth secrets, or passwords in chat.** Ask the user to paste stream keys directly in Mission Control (`Channel mode → Broadcast Destinations`).
2. **Never start a public broadcast (`POST /api/start` without `{test: true}`) unless the user explicitly approves.** Always verify privately with `{test: true}` first.
3. **Every `POST /api/*` request requires header `X-247: 1`.**
4. **Always prefer sanitized endpoints (`/api/diagnostics`, `/api/crash-report`, or MCP `channel_health`)** when debugging or filing GitHub issues.

## Machine-Readable Discovery
- OpenAPI 3.1 schema: `GET /openapi.json`
- LLM overview: `GET /llms.txt` and `GET /llms-full.txt`
- Zero-dependency JS SDK: `sdk/client.mjs` (`sdk/client.d.ts`)
- Zero-dependency Python SDK: `sdk/client.py`
- Read-only MCP server: `node mcp.mjs` (stdio) or `GET /mcp` (Streamable HTTP)

## Common Workflows

### 1. Check Channel Health & Troubleshoot a Stream Drop
1. Call MCP tool `channel_health`, `output_status`, and `recent_events` — OR `GET /api/crash-report`.
2. Check `docs/KNOWN_ISSUES.md` (`GET /known-issues`) before filing a new bug.
3. If an upload fails codec matching, re-upload with header `X-Prepare: conform` (Auto-Conform) so FFmpeg normalizes it to Clip 1's H.264/AAC profile once.

### 2. Configure Twitch & YouTube 24/7 + Affiliate Commerce
1. Update channel metadata, multi-platform chat listeners, and geo Amazon tags via `POST /api/settings`:
   ```json
   {
     "channelName": "After Hours 24/7",
     "chatVotingChannel": "my_twitch_login",
     "kickChatChannel": "my_kick_slug",
     "youtubeLiveChatId": "my_yt_video_or_chat_id",
     "amazonTag": "mychannel-20",
     "amazonGeoTags": "UK=mychannel-21, DE=mychannelde-21, CA=mychannel-20"
   }
   ```
2. Always lint affiliate copy via `POST /api/affiliate/preview` before saving cues so Amazon Associates TOS traps (e.g., *"support the stream at no extra cost"*) are caught upfront.
3. Save timed drops via `POST /api/cues` and rotating sponsor slates via `POST /api/sponsors/slot`. Export brand reports via `GET /api/sponsors/report.csv`.

### 3. Add Closed Captions & Safe-Zone OBS Overlays
- Upload `.srt` or `.vtt` via `POST /api/captions` with header `X-Video-Id: <id>`.
- Give the streamer the right OBS Browser Source URL for their platform:
  - Twitch safe zone: `/watch?overlay=1&safe=twitch`
  - YouTube safe zone: `/watch?overlay=1&safe=youtube`
  - Dual Twitch + YouTube 4K + Live CC: `/watch?overlay=1&safe=both&scale=1.25&cc=1`

### 4. Pair Phone Remote (Zero-Trust)
- Start with `node bin/247.mjs start --lan` (or `--tailscale`) and run `node bin/247.mjs pair` to display the fragment-safe QR code.
- If Stream-Safe Mode is enabled, approve pending phones via `node bin/247.mjs approve <code>`.
