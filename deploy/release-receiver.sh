#!/bin/bash
# Cloud-init for the disposable, isolated major-release receiver only.
set -euo pipefail
test -d /var/lib/cloud/instance
[[ $(hostname -s) =~ ^qa-247-[a-f0-9]{12}-receiver$ ]]
umask 022
install -d /opt/receive247
cd /opt/receive247
cat >bind.sh <<'SH'
#!/bin/bash
for i in {1..120}; do
  ip=$(ip -o -4 addr show | awk '$4 ~ /^10[.]247[.]1[.]/ {split($4,a,"/");print a[1];exit}')
  if [[ -n "$ip" ]]; then echo "$ip"; exit 0; fi
  sleep 1
done
exit 1
SH
bound=$(bash bind.sh)
export DEBIAN_FRONTEND=noninteractive
apt-get -o Acquire::Retries=4 update -qq
apt-get -o DPkg::Lock::Timeout=180 -o Acquire::Retries=4 install -y --no-install-recommends ca-certificates curl ffmpeg iproute2 ufw python3
ufw default deny incoming
for port in 33255 38766; do
  ufw allow from 10.247.1.0/24 to "$bound" port "$port" proto tcp
done
ufw --force enable

curl -fsSL --retry 4 --max-time 120 https://github.com/bluenviron/mediamtx/releases/download/v1.23.0/mediamtx_v1.23.0_linux_amd64.tar.gz -o archive
echo 'cd82c51ba450f2a495a54e3a2780c63cfe06fc2686ef453171b71759f1c30bbc  archive' | sha256sum -c -
tar -xzf archive --no-same-owner mediamtx
cat >mtx.yml <<CONFIG
rtsp: false
rtmpAddress: $bound:33255
hls: false
webrtc: false
srt: false
moq: false
paths:
  live/check:
    runOnOnline: /opt/receive247/sample.sh
CONFIG

cat >sample.sh <<'SH'
#!/bin/bash
set -euo pipefail
cd /run/receive247
bound=$(bash /opt/receive247/bind.sh)
# Each connection gets fresh output files, even if a previous decoder is exiting.
sample=$(mktemp -d ./sample.XXXXXXXX)
ss -ntH state established '( sport = :33255 )' | awk '{print $NF}' | cut -d: -f1 > "$sample/peers"
ss -lntH '( sport = :33255 )' | awk '{print $4}' > "$sample/listener"
date +%s%N > "$sample/generation"
touch "$sample/luma" "$sample/audio"
ln -s "$sample" "$sample/link"
mv -Tf "$sample/link" current
cd "$sample"
exec ffmpeg -nostdin -y -v error -analyzeduration 500000 -threads 2 -i "rtmp://$bound:33255/live/check" \
  -t 18 -map 0:v:0 -vf fps=4,scale=2:2,format=gray -threads 1 -flush_packets 1 -f rawvideo luma \
  -t 18 -map 0:a:0 -ac 1 -ar 8000 -flush_packets 1 -f s16le audio
SH

cat >metrics.py <<'PY'
import http.server
from pathlib import Path
import subprocess


class Proof(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        key = self.path.removeprefix('/receive247/').removeprefix('/')
        try:
            if key == 'active':
                body = subprocess.check_output(['ss', '-ntH', 'state', 'established', '( sport = :33255 )'])
            elif key == 'boot':
                body = Path('/proc/sys/kernel/random/boot_id').read_bytes()
            elif key in ('generation', 'luma', 'audio', 'listener', 'peers'):
                body = (Path('current') / key).read_bytes()
            else:
                return self.send_error(404)
        except FileNotFoundError:
            return self.send_error(404)
        self.send_response(200)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(body)


ip = subprocess.check_output(['bash', '/opt/receive247/bind.sh'], text=True).strip()
http.server.ThreadingHTTPServer((ip, 38766), Proof).serve_forever()
PY
chmod 755 sample.sh mediamtx
useradd --system --no-create-home --shell /usr/sbin/nologin receive247
cat >/etc/systemd/system/receive247.service <<'UNIT'
[Unit]
After=network-online.target
Wants=network-online.target
[Service]
User=receive247
RuntimeDirectory=receive247
WorkingDirectory=/run/receive247
ExecStart=/opt/receive247/mediamtx /opt/receive247/mtx.yml
Restart=always
RestartSec=2s
NoNewPrivileges=true
ProtectSystem=strict
PrivateTmp=true
IPAddressDeny=any
IPAddressAllow=localhost
IPAddressAllow=10.247.1.0/24
[Install]
WantedBy=multi-user.target
UNIT
sed 's@ExecStart=.*@ExecStart=/usr/bin/python3 /opt/receive247/metrics.py@' /etc/systemd/system/receive247.service >/etc/systemd/system/measure247.service
systemctl daemon-reload
systemctl enable --now receive247 measure247
