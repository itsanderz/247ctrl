#!/bin/sh
set -eu
cd "$(dirname "$0")"
printf '\n  247ctrl  /  Local setup\n  -----------------------\n  1 of 3   Checking your computer...\n'
stop_setup(){
  printf '\n  %s\n  Help: https://github.com/itsanderz/247ctrl/blob/main/docs/guide.md#local-setup\n' "$1" >&2
  if [ -t 0 ] && [ "${NO_BROWSER:-0}" != 1 ]; then printf '  Press Enter to close.'; read -r _ || :; fi
  exit 1
}
[ -f bin/desktop.mjs ] && [ -f server.js ] || stop_setup 'Extract the entire download before opening Start 247.sh.'
tools=${XDG_DATA_HOME:-"$HOME/.local/share"}/247ctrl/tools
export PATH="$tools:$PATH"
if ! node -e 'process.exit(+process.versions.node.split(".")[0]<22?1:0)' 2>/dev/null; then
  case "$(uname -m)" in
    x86_64) arch=x64; sha=d97f6cf3dcda8aac8401ffc168b0e6b6debb387a10816752e40e4bc88de33fa2 ;;
    aarch64|arm64) arch=arm64; sha=2c80687029b236cb3db838be270e061391b6cee0bf32ac9aa303a3f15c405152 ;;
    *) stop_setup 'Install Node.js 22 or newer for your processor, then reopen 247ctrl.' ;;
  esac
  for tool in curl sha256sum tar xz; do command -v "$tool" >/dev/null || stop_setup "Install $tool with your software manager, then reopen 247ctrl."; done
  if [ "${SETUP_ACCEPT_DOWNLOADS:-0}" != 1 ]; then
    printf '  Install a private copy of Node.js from nodejs.org? About 32 MB. [y/N] '
    read -r reply || exit 0
    case "$reply" in y|Y|yes|Yes) ;; *) printf '  Cancelled. Reopen 247ctrl when ready.\n'; exit 0;; esac
  fi
  mkdir -p "$tools" || stop_setup 'Check write access to your home folder.'
  temp=$(mktemp -d "$tools/setup.XXXXXXXX") || stop_setup 'Check free disk space.'
  trap 'rm -f "$temp/node.tar.xz" "$temp/node"; rmdir "$temp"' EXIT
  name=node-v22.24.0-linux-$arch
  curl --proto '=https' --retry 2 --connect-timeout 15 --max-time 600 -fL# "https://nodejs.org/dist/v22.24.0/$name.tar.xz" -o "$temp/node.tar.xz" || stop_setup 'Download interrupted. Check your connection and reopen 247ctrl.'
  printf '  Verifying the download...\n'
  (cd "$temp" && printf '%s  node.tar.xz\n' "$sha" | sha256sum -c -) || stop_setup 'Verification failed. Nothing was installed. Retry on a trusted network.'
  tar -xJf "$temp/node.tar.xz" -C "$temp" --strip-components=2 "$name/bin/node" && "$temp/node" -v && mv "$temp/node" "$tools/node" || stop_setup 'This version of Linux needs a compatible Node.js 22 or newer from your software manager.'
  rm -f "$temp/node.tar.xz"; rmdir "$temp"; trap - EXIT
fi
node bin/desktop.mjs || stop_setup 'Follow the message above and reopen 247ctrl.'
