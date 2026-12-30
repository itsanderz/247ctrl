#!/bin/sh
# Run from the repository root on Debian or Ubuntu.
set -eu
version=$(python3 -c 'import json; print(json.load(open("package.json"))["version"])')
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
root=$work/package
app=$root/usr/lib/247ctrl
mkdir -p "$root/DEBIAN" "$app" "$root/usr/share/applications" "$root/usr/share/icons/hicolor/scalable/apps"
python3 - "$app" <<'PY'
from pathlib import Path
import json,shutil,sys
root=Path(sys.argv[1])
for name in json.load(open('docs/source.json')):
 dest=root/name
 dest.parent.mkdir(parents=True, exist_ok=True)
 shutil.copy2(name,dest)
PY
chmod 755 "$app/Start 247.sh"
cp public/mark.svg "$root/usr/share/icons/hicolor/scalable/apps/247ctrl.svg"
cat > "$root/DEBIAN/control" <<CONTROL
Package: 247ctrl
Version: $version
Section: video
Priority: optional
Architecture: all
Maintainer: 247ctrl contributors <itsanderz@users.noreply.github.com>
Depends: ffmpeg, curl, ca-certificates, xz-utils, xdg-utils, x-terminal-emulator
Description: Run a private streaming dashboard and schedule video replays
 First launch offers a verified Node.js download if required.
CONTROL
cat > "$root/usr/share/applications/247ctrl.desktop" <<'ENTRY'
[Desktop Entry]
Name=247ctrl
Comment=Open your local channel dashboard
Type=Application
Exec="/usr/lib/247ctrl/Start 247.sh"
Icon=247ctrl
Terminal=true
Categories=AudioVideo;Video;
ENTRY
desktop-file-validate "$root/usr/share/applications/247ctrl.desktop"
dpkg-deb --root-owner-group --build "$root" 247ctrl-linux.deb
