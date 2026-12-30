#!/bin/bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
cd /opt/247
ip=$(ip -4 -j route get 1.1.1.1 | python3 -c 'import json,sys,ipaddress;print(ipaddress.IPv4Address(json.load(sys.stdin)[0]["prefsrc"]))')
apt-get -o Acquire::Retries=4 update -qq
apt-get -o DPkg::Lock::Timeout=180 -o Acquire::Retries=4 install -y --no-install-recommends ca-certificates curl xz-utils ffmpeg nginx python3-venv ufw
ufw default deny incoming
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
# Only the ACME challenge is available on cleartext HTTP.
cat >/etc/nginx/sites-available/default <<'NGINX'
server {
 listen 80 default_server;
 location ^~ /.well-known/acme-challenge/ { root /var/www/html; }
 location / { return 404; }
}
NGINX
mkdir -p /var/www/html
systemctl enable --now nginx
nginx -t
systemctl reload nginx
curl -fsSL --retry 4 https://nodejs.org/dist/v22.24.0/node-v22.24.0-linux-x64.tar.xz -o /opt/247/node.tar.xz
echo 'd97f6cf3dcda8aac8401ffc168b0e6b6debb387a10816752e40e4bc88de33fa2  node.tar.xz' | sha256sum -c -
tar -xJf node.tar.xz --strip-components=2 -C /usr/local/bin node-v22.24.0-linux-x64/bin/node
rm node.tar.xz
python3 -m venv /opt/247/tools
tools/bin/pip install --no-cache-dir 'certbot>=5.4,<7'
tools/bin/pip install --no-cache-dir yt-dlp || echo 'Optional Twitch downloader unavailable'
# Fetch only pinned public runtime files. Verify before running the service.
for asset in studio.mjs reliability.mjs intake.mjs obs.mjs public/intake.js public/launch.js workflow.mjs public/workflow.js public/workflow.css continuity.mjs links.mjs prepare.mjs server.js relay.js supervisor.js; do
 curl -fsSL --retry 4 --max-time 60 "https://raw.githubusercontent.com/itsanderz/247ctrl/4be9ce3195bc64316a0b3d147c5fee11a9be12f5/$asset" -o "$asset"
done
sha256sum -c - <<'WORKFLOW'
475781c256b27885a05ad0ea9c68563514a45bec394af208e392d98e6dc91a5b  studio.mjs
aa5721c5c243c086a5714a9fa6a99b39ee3159c3905adfa8475fe6ae51a48bb3  reliability.mjs
236c25c1708ba3edf64169fd8b25ec5ba88259de88f34bfe077e02b276841143  intake.mjs
53eb42af6d258a07493f0ea9f7476bf495bccd3840513005ba987f0e87433fdd  obs.mjs
d0916d23cdff026a0b4839b1f82fe47e5f21855e0da7ee318d03d3a12a39c3c7  public/intake.js
49af3ee5dd19deaa4b7c323708d17a105e79f5166e1c38e54854f2df9167f541  public/launch.js
d2d0f4165cfa7a36fa047ee32eca3c5b0de41ca1c4c878284649edc6f0545085  workflow.mjs
1b502d8632e92f135cca2ff002c55d9ca2185fb6cb18a6c9c1d30dda834e3bae  public/workflow.js
e0497c87920cfead4a85321b8595c52ee4412d29cb12b6b04de00eb949ae71ea  public/workflow.css
41c0b436f0583dd625c4b79067d13ecb91d60137c847e75259609515d9f360cf  continuity.mjs
4f273d3505e423f4f5d01fd934ef67a1a2432207cba092781a77a5d449747010  links.mjs
cb6eec1461583bd24e5bfd7a74ddce90558d7d4919ddd9b0fa6b93d114bd204d  prepare.mjs
4cdb696a99355e8022b9b8ca19c9b552e8720a0b9b632f78caf80ad994e4461d  server.js
e628e938eee139f4028f4a585bcba977f436f660416043c7773468b54a5ea6f8  relay.js
59352f76d3150f9ab3d903bd4f6143897a8c2665a1732fa4157cf4d57218d75c  supervisor.js
WORKFLOW
curl -fsSL --retry 3 https://www.gnu.org/licenses/agpl-3.0.txt -o LICENSE
echo '0d96a4ff68ad6d4b6f1f30f713b18d5184912ba8dd389f86aa7710db079abcb0  LICENSE' | sha256sum -c -
id stream247 >/dev/null 2>&1 || useradd --system --home-dir /var/lib/stream247 --shell /usr/sbin/nologin stream247
cat >/etc/systemd/system/stream247.service <<UNIT
[Unit]
After=network-online.target
Wants=network-online.target
[Service]
User=stream247
WorkingDirectory=/opt/247
StateDirectory=stream247
StateDirectoryMode=0700
Environment=DATA_DIR=/var/lib/stream247
Environment=PATH=/opt/247/tools/bin:/usr/local/bin:/usr/bin:/bin
Environment=PUBLIC_ORIGIN=https://$ip
Environment=RESUME_BROADCAST=1
EnvironmentFile=/etc/247-auth
ExecStart=/usr/local/bin/node server.js
Restart=always
RestartSec=5
KillMode=control-group
NoNewPrivileges=yes
PrivateTmp=yes
ProtectHome=yes
ProtectSystem=strict
IPAddressDeny=169.254.169.254/32
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now stream247
curl -fsS --retry-connrefused --retry 5 -H "Host: $ip" http://127.0.0.1:3247/_ready
tools/bin/certbot certonly --non-interactive --agree-tos --register-unsafely-without-email --preferred-profile shortlived --webroot -w /var/www/html --cert-name stream247 --ip-address "$ip" --keep-until-expiring
cat >/etc/nginx/conf.d/stream247.conf <<'NGINX'
limit_req_zone $binary_remote_addr zone=login247:1m rate=20r/s;
server {
 listen 443 ssl;
 ssl_certificate /etc/letsencrypt/live/stream247/fullchain.pem;
 ssl_certificate_key /etc/letsencrypt/live/stream247/privkey.pem;
 ssl_protocols TLSv1.2 TLSv1.3;
 client_max_body_size 10000m;
 proxy_set_header Host $host;
 proxy_http_version 1.1;
 proxy_request_buffering off;
 proxy_buffering off;
 location = /_ready {
  add_header Access-Control-Allow-Origin "*" always;
  proxy_pass http://127.0.0.1:3247;
 }
 location / {
  limit_req zone=login247 burst=60 nodelay;
  proxy_pass http://127.0.0.1:3247;
 }
}
NGINX
nginx -t
systemctl reload nginx
cat >/etc/systemd/system/renew247.service <<'UNIT'
[Unit]
After=network-online.target
[Service]
Type=oneshot
ExecStart=/opt/247/tools/bin/certbot renew --quiet --deploy-hook "/usr/bin/systemctl reload nginx"
UNIT
cat >/etc/systemd/system/renew247.timer <<'UNIT'
[Timer]
OnCalendar=*-*-* 00,06,12,18:15:00
RandomizedDelaySec=10min
Persistent=true
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now renew247.timer
curl -fsS --retry 4 "https://$ip/_ready"
systemctl disable install247.service
