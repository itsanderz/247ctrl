# 247ctrl Workspace — Universal Agent Instructions

This repository is designed to be **100% Agent- and LLM-agnostic** (Claude Code, Codex, Cursor, Windsurf, Cline, Gemini CLI, Antigravity, OpenCode, or local LLMs).

## Skills & Machine-Readable Specs
- **Setup & First Launch:** Read [`skills/setup-247/SKILL.md`](skills/setup-247/SKILL.md). Do not run setup solely because the project opened.
- **Operating & Automating a Channel:** Read [`skills/operate-247/SKILL.md`](skills/operate-247/SKILL.md).
- **APIs & Zero-Dep SDKs:** [`openapi.json`](openapi.json) (`GET /openapi.json`), [`sdk/client.mjs`](sdk/client.mjs) (`sdk/client.d.ts`), [`sdk/client.py`](sdk/client.py), and `GET /llms.txt`.
- **Architecture, Glossary & Known Issues:** [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/GLOSSARY.md`](docs/GLOSSARY.md), and [`docs/KNOWN_ISSUES.md`](docs/KNOWN_ISSUES.md).
- **Read-Only Diagnostics (MCP):** `node mcp.mjs` (stdio) or `GET /mcp` (Streamable HTTP) — exposes `channel_health`, `output_status`, `recent_events`, `capacity_estimate`.

## Hard Safety & Contribution Rules
- Keep the private dashboard on loopback (`127.0.0.1`) unless explicitly starting zero-trust LAN/Tailscale mode (`247 start --lan`).
- Preserve existing data, keys, and Docker volumes. Never paste stream keys, cloud tokens, passwords, or private names into chat or GitHub issues.
- Deployment, assistant registration, importing, and going live are separate user decisions.
- For code changes, read [`CONTRIBUTING.md`](CONTRIBUTING.md). Keep zero runtime npm dependencies, use bespoke SVGs from `public/icons.js` (no emojis in product UI), run `npm test`, update `docs/source.json` and `deploy/install.sh` hashes, and rebuild `deploy/payload.js` (`npm run build:deploy`, must remain `< 32,768` bytes).
