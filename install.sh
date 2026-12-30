#!/usr/bin/env bash
# 247ctrl Self-Hosted Quick Installer (AGPL-3.0)
# Auditable, zero-dependency Node.js 22+ broadcast engine.
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/itsanderz/247ctrl/main/install.sh | bash
#   curl -fsSL https://raw.githubusercontent.com/itsanderz/247ctrl/main/install.sh | bash -s -- --lan
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/itsanderz/247ctrl.git}"
INSTALL_DIR="${INSTALL_DIR:-$HOME/.247ctrl}"
PORT="${PORT:-3247}"
LAN_FLAG=""
TAILSCALE_FLAG=""
START_NOW="1"

while [ $# -gt 0 ]; do
  case "$1" in
    --lan) LAN_FLAG="--lan" ;;
    --tailscale) TAILSCALE_FLAG="--tailscale" ;;
    --port) shift; PORT="${1:-3247}" ;;
    --dir) shift; INSTALL_DIR="${1:-$INSTALL_DIR}" ;;
    --no-start) START_NOW="0" ;;
    -h|--help)
      cat <<'EOF'
247ctrl Self-Hosted Installer

Options:
  --lan        Bind 0.0.0.0 with zero-trust fragment QR pairing for Wi-Fi phones
  --tailscale  Bind 0.0.0.0 and prefer your Tailscale MagicDNS URL for Pocket Remote
  --port NUM   Listening port (default: 3247)
  --dir PATH   Installation directory (default: ~/.247ctrl)
  --no-start   Install or update without starting the server
EOF
      exit 0
      ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
  shift
done

say() { printf '\033[1;35m[247ctrl]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[247ctrl]\033[0m %s\n' "$*" >&2; }
die() { printf '\033[1;31m[247ctrl]\033[0m %s\n' "$*" >&2; exit 1; }

need_cmd() { command -v "$1" >/dev/null 2>&1; }

say "Checking runtime requirements (Node.js 22+, FFmpeg, Git)..."
if ! need_cmd node; then
  die "Node.js 22+ is required. Install from https://nodejs.org or via Homebrew (brew install node)."
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$NODE_MAJOR" -lt 22 ]; then
  die "Node.js 22+ is required (found $(node -v)). Please upgrade Node.js."
fi

if ! need_cmd ffmpeg || ! need_cmd ffprobe; then
  warn "FFmpeg/ffprobe not found in PATH. Install with 'brew install ffmpeg' (macOS) or 'sudo apt install ffmpeg' (Ubuntu/Debian)."
fi

if [ -f "./server.js" ] && [ -f "./bin/247.mjs" ]; then
  INSTALL_DIR="$(pwd)"
  say "Detected local 247ctrl repository at $INSTALL_DIR"
elif [ -d "$INSTALL_DIR/.git" ]; then
  say "Updating existing installation in $INSTALL_DIR..."
  git -C "$INSTALL_DIR" pull --ff-only || warn "Could not fast-forward git repo; continuing with local files."
else
  need_cmd git || die "git is required to clone 247ctrl."
  say "Cloning 247ctrl into $INSTALL_DIR..."
  git clone --depth 1 "$REPO_URL" "$INSTALL_DIR"
fi

say "Running system diagnostics..."
(cd "$INSTALL_DIR" && node bin/247.mjs doctor) || true

cat <<EOF

247ctrl is ready at: $INSTALL_DIR

Useful commands:
  cd "$INSTALL_DIR"
  PORT=$PORT node bin/247.mjs start --lan      # Start with zero-trust phone pairing
  PORT=$PORT node bin/247.mjs pair             # Print terminal QR for Pocket Remote
  node bin/247.mjs doctor                      # Verify FFmpeg, yt-dlp, disk & vault

EOF

if [ "$START_NOW" = "1" ]; then
  say "Starting 247ctrl on port $PORT..."
  cd "$INSTALL_DIR"
  # shellcheck disable=SC2086
  exec env PORT="$PORT" node bin/247.mjs start $LAN_FLAG $TAILSCALE_FLAG
fi
