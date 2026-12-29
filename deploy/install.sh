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
for asset in workflow.mjs public/workflow.js public/workflow.css links.mjs prepare.mjs server.js relay.js supervisor.js; do
 curl -fsSL --retry 4 --max-time 60 "https://raw.githubusercontent.com/itsanderz/247ctrl/02c323c4097bb81bba17f4dd0160106805bc8664/$asset" -o "$asset"
done
sha256sum -c - <<'WORKFLOW'
314443b8c86a4dbb729a56703b578d6b243764278499ca331eff5cd497899d51  workflow.mjs
ae2b5ad66ffec2b04f5f73f1cc939c19d246207ab17b172a0b3e096a14d48712  public/workflow.js
2abffd3be3c57f73624d354799f2f8eab842da1ddbcb9963d756845c599e8ae1  public/workflow.css
4f273d3505e423f4f5d01fd934ef67a1a2432207cba092781a77a5d449747010  links.mjs
aa15c45fd3bf9d436f7a7c4db52b31cbb767aa269ff94ebd6fef00a0946f8f5e  prepare.mjs
7c5cd11afb1b0e5aa53da71d946944d7fd4e5e0722e5aed1400fb7012e4c8300  server.js
d160bc7fcd828d54a4df8fe1de11dc44ed18559ad2389a1389f5bbb94c3cf16c  relay.js
ab0b60c2e9f5e9ad39ba524d4a3c7a93a9d400d544d7ca7822997100564decee  supervisor.js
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
