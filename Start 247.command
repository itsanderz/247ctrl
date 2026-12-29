#!/bin/sh
set -eu
cd "$(dirname "$0")"
PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:/Library/Frameworks/Python.framework/Versions/Current/bin:$HOME/.local/bin:/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS"
export PATH
url=http://127.0.0.1:3247
ready() { curl --noproxy '*' -fsS --max-time 2 "$url/api/health" 2>/dev/null | grep -q '"app":"247","ready":true'; }
show() {
  echo "247 is ready at $url/dashboard"
  if [ "${NO_BROWSER:-0}" != 1 ]; then
    case "$(uname)" in
      Darwin) open "$url/dashboard" || true ;;
      Linux) if [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then xdg-open "$url/dashboard" || true; fi ;;
    esac
  fi
}
if ready; then show; exit 0; fi
if curl --noproxy '*' -s --max-time 2 -o /dev/null "$url/api/health"; then
  echo "Port 3247 already responds. Check the existing service before launching." >&2
  exit 1
fi
native() { node -e 'process.exit(Number(process.versions.node.split(".")[0])<22?1:0)' 2>/dev/null && ffmpeg -version >/dev/null 2>&1 && ffprobe -version >/dev/null 2>&1; }
compose() { docker compose version >/dev/null 2>&1 && docker info >/dev/null 2>&1; }
mode=${SETUP_MODE:-auto}
if [ "$mode" = auto ]; then
  if [ -f data/state.json ]; then mode=native
  elif command -v docker >/dev/null && docker compose ps -aq stream 2>/dev/null | grep -q .; then mode=docker
  elif native; then mode=native
  elif compose; then mode=docker
  elif command -v brew >/dev/null; then mode=native
  else echo "Install Node 22+ and FFmpeg, or start Docker with Compose, then reopen 247." >&2; exit 1
  fi
fi
case "$mode" in
 native)
  if ! native && command -v brew >/dev/null; then
    if ! node -e 'process.exit(+process.versions.node.split(".")[0]<22?1:0)' 2>/dev/null; then
      brew install node@22
      PATH="$(brew --prefix node@22)/bin:$PATH"
    fi
    if ! command -v ffmpeg >/dev/null || ! command -v ffprobe >/dev/null; then brew install ffmpeg; fi
  fi
  native || { echo "Node 22+ and FFmpeg with ffprobe are required." >&2; exit 1; }
  echo "Native mode. Keep this window open. Press Ctrl-C to stop 247."
  export BIND=127.0.0.1 PORT=3247 SITE_ONLY=0 OPEN_247=1
  exec node server.js
  ;;
 docker)
  compose || { echo "Start Docker with Compose and try again." >&2; exit 1; }
  docker compose up -d --wait --wait-timeout 90
  ready || { echo "Check docker compose logs stream." >&2; exit 1; }
  show ;;
 *) echo "Use SETUP_MODE=native or SETUP_MODE=docker." >&2; exit 1 ;;
esac
