#!/usr/bin/env bash
# 247ctrl Self-Hosted Quick Installer (AGPL-3.0)
# Auditable, zero-dependency Node.js 22+ broadcast engine.
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/itsanderz/247ctrl/main/install.sh | bash
#   curl -fsSL https://raw.githubusercontent.com/itsanderz/247ctrl/main/install.sh | bash -s -- --lan
set -euo pipefail
umask 077

# Generated from release/stable.json by npm run release:sync.
VERSION=0.12.1
REVISION=8d2417982e49d304d95a529fd88861dde2eba8f9

REPO_URL="${REPO_URL:-https://github.com/itsanderz/247ctrl.git}"
INSTALL_DIR="${INSTALL_DIR:-$HOME/.247ctrl}"
PORT="${PORT:-3247}"
LAN_FLAG=""
TAILSCALE_FLAG=""
START_NOW="1"
ACTION=install

while [ $# -gt 0 ]; do
  case "$1" in
    --lan) LAN_FLAG="--lan" ;;
    --tailscale) TAILSCALE_FLAG="--tailscale" ;;
    --port) shift; PORT="${1:?Give --port a port number.}" ;;
    --dir) shift; INSTALL_DIR="${1:?Give --dir an installation folder.}" ;;
    --no-start) START_NOW="0" ;;
    --rollback|--start-current)
      if [ "$ACTION" != install ]; then echo "Choose either --rollback or --start-current." >&2; exit 1; fi
      ACTION="${1#--}" ;;
    -h|--help)
      cat <<'EOF'
247ctrl Self-Hosted Installer

Options:
  --lan        Bind 0.0.0.0 with zero-trust fragment QR pairing for Wi-Fi phones
  --tailscale  Bind 0.0.0.0 and prefer your Tailscale MagicDNS URL for Pocket Remote
  --port NUM   Listening port (default: 3247)
  --dir PATH   Installation directory (default: ~/.247ctrl)
  --start-current  Start the installed version without downloading anything
  --rollback   Switch to the previous installed version offline and start it
  --no-start   Install or update without starting the server

Stop the running server before switching versions. Rollback leaves your library
and settings in place. Use --rollback --no-start to switch without launching.
EOF
      exit 0
      ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
  shift
done

say() { printf '\033[1;35m[247ctrl]\033[0m %s\n' "$*"; }
die() { printf '\033[1;31m[247ctrl]\033[0m %s\n' "$*" >&2; exit 1; }

need_cmd() { command -v "$1" >/dev/null 2>&1; }

for tool in node ffmpeg ffprobe git; do
  need_cmd "$tool" || die "Install $tool before continuing. Your existing channel has not changed."
done
[ "$(node -p "Number(process.versions.node.split('.')[0])>=22")" = true ] || die "Install Node.js 22 or later."
[[ "$PORT" =~ ^[1-9][0-9]{0,4}$ ]] && [ "$PORT" -le 65535 ] || die "Choose a port between 1 and 65535."
[ -n "$INSTALL_DIR" ] && [ "$INSTALL_DIR" != / ] || die "Choose a dedicated installation directory."
if [ "$ACTION" = install ]; then mkdir -p -- "$INSTALL_DIR"; fi
[ -d "$INSTALL_DIR" ] || die "No installation found. Check the folder passed to --dir."
cd -P -- "$INSTALL_DIR"
INSTALL_DIR="$PWD"
[ "$INSTALL_DIR" != / ] || die "Choose a dedicated installation directory."
if [ -e .git ] || [ -f server.js ]; then
  die "This is a source or portable installation. Keep it intact. Use --dir with a separate folder for a managed installation."
fi
case "$INSTALL_DIR" in *$'\n'*) die "Invalid installation path." ;; esac
[ ! -L versions ] && [ ! -L current ] && [ ! -L previous ] || die "Unexpected link in installation directory."
for marker in current previous; do
  if [ -e "$marker" ] && [ ! -f "$marker" ]; then die "Unexpected installation marker. No changes made."; fi
done
read_marker() {
  local value
  value="$(cat "$1")" && [[ "$value" =~ ^[0-9a-f]{40}$ ]] && printf '%s' "$value"
}

check_tree() {
  local head changes
  [ ! -L "$1" ] && [ ! -L "$1/.git" ] && [ -d "$1/.git" ] || return 1
  head="$(git -C "$1" rev-parse --verify HEAD)" && [ "$head" = "$2" ] || return 1
  # A failed status command can produce empty output. Check its exit code too.
  changes="$(git -C "$1" status --porcelain --untracked-files=all --ignored)" && [ -z "$changes" ] || return 1
  node -e '
    const fs = require("node:fs")
    const [folder, expected] = process.argv.slice(1)
    process.chdir(folder)
    const json = file => JSON.parse(fs.readFileSync(file, "utf8"))
    const {version} = json("package.json")
    if (!version || (expected && version !== expected)) process.exit(1)
    const runtime = json("docs/runtime.json")
    if (!Array.isArray(runtime) || !runtime.includes("public/dashboard.html")) process.exit(1)
    for (const file of runtime) {
      if (!fs.lstatSync(file).isFile()) process.exit(1)
      if (file.endsWith(".wasm") && !WebAssembly.validate(fs.readFileSync(file))) process.exit(1)
    }
    process.stdout.write(version)
  ' "$1" "$3" &&
  node --check "$1/server.js" && node --check "$1/bin/247.mjs"
}
mkdir .install-lock 2>/dev/null || die "An installation is already in progress. Retry once it finishes."
stage=""
cleanup() {
  if [ -n "$stage" ] && [[ "$stage" == versions/.staging.* ]]; then rm -rf -- "$stage"; fi
  rm -f .install-lock/current .install-lock/previous
  rmdir .install-lock
}
trap cleanup EXIT
current=""
if [ -f current ]; then
  current="$(read_marker current)" || die "Unknown installation. No changes made."
fi
previous=""
if [ -f previous ] && [ "$ACTION" != start-current ]; then
  previous="$(read_marker previous)" || die "Invalid previous version. No changes made."
  [ -n "$current" ] || die "Missing current version. No changes made."
fi
revision="$REVISION"
expected="$VERSION"
if [ "$ACTION" != install ]; then
  [ -n "$current" ] || die "No managed installation found. Check the folder passed to --dir."
  expected=""
  revision="$current"
  if [ "$ACTION" = rollback ]; then
    [ -n "$previous" ] && [ "$previous" != "$current" ] ||
      die "There is no previous version to restore. Your installation is unchanged."
    revision="$previous"
  fi
fi
target="versions/$revision"
if [ "$ACTION" = install ] && [ ! -e "$target" ] && [ ! -L "$target" ]; then
  mkdir -p versions
  stage="$(mktemp -d versions/.staging.XXXXXXXX)"
  say "Preparing 247ctrl $VERSION. Your existing channel stays in place."
  git init -q "$stage"
  git -C "$stage" fetch --quiet --no-tags --depth=1 "$REPO_URL" "$REVISION" || die "Download failed. No version was activated."
  git -C "$stage" checkout --quiet --detach FETCH_HEAD
  version="$(check_tree "$stage" "$revision" "$expected")" || die "Release verification failed. The previous version is unchanged."
  mv "$stage" "$target"
  stage=""
else
  version="$(check_tree "$target" "$revision" "$expected")" || die "The installed version is missing, changed or unreadable. Your files have been left intact."
fi
if [ "$START_NOW" = "1" ]; then
  export PORT
  export BIND=127.0.0.1
  if [ -n "$LAN_FLAG$TAILSCALE_FLAG" ]; then export BIND=0.0.0.0; fi
  node -e '
    const probe = require("node:net").createServer()
    probe.on("error", () => process.exit(1))
    probe.listen(Number(process.env.PORT), process.env.BIND, () => probe.close())
  ' || die "Port $PORT is unavailable. Stop the running server before trying again. No version was switched."
  # The server changes its working directory. Always pass an absolute native path.
  export DATA_DIR="${DATA_DIR:-$INSTALL_DIR/data}"
  data_path="$(node -p 'require("node:path").resolve(process.env.DATA_DIR)')"
  export DATA_DIR="$data_path"
fi
if [ "$current" = "$revision" ]; then
  say "247ctrl $version is already installed."
else
  printf '%s\n' "$revision" > .install-lock/current
  if [ -n "$current" ]; then
    printf '%s\n' "$current" > .install-lock/previous
    mv -f .install-lock/previous previous
  fi
  # On Windows another program can temporarily lock current. Keep the old
  # rollback target available even if the final rename fails.
  if ! mv -f .install-lock/current current; then
    if [ -n "$previous" ]; then
      printf '%s\n' "$previous" > .install-lock/previous
      mv -f .install-lock/previous previous
    elif [ -n "$current" ]; then
      rm -f previous
    fi
    die "Could not switch versions. Close any programs using this folder and try again."
  fi
  say "247ctrl $version is ready. Your library is separate from the app."
fi
cleanup
trap - EXIT
if [ "$START_NOW" = "1" ]; then
  exec node "$target/bin/247.mjs" start $LAN_FLAG $TAILSCALE_FLAG
fi
