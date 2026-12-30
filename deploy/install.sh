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
manifest=$(cat <<'WORKFLOW'
2f950c2a15fdb9c1c42b304eb0e158547948baf91d4b0d37335e86f1fbc5fe92  studio.mjs
aa5721c5c243c086a5714a9fa6a99b39ee3159c3905adfa8475fe6ae51a48bb3  reliability.mjs
236c25c1708ba3edf64169fd8b25ec5ba88259de88f34bfe077e02b276841143  intake.mjs
53eb42af6d258a07493f0ea9f7476bf495bccd3840513005ba987f0e87433fdd  obs.mjs
075d8a1d4e4cc8bc989fc3dd9d2650c78af3db6277c4aa48a2462d009c6e042e  vault.mjs
3ac99d6d2212a039e4ae4f6dc403af5296432184d3f16c4c7d8b722358842c8b  conform.mjs
6eba402787047ce765ef3b203e5d271acfc46da57702511a6a0a22a167b8e991  bus.mjs
502f43f6353cb62053782256709cf558489379ea3ee4d8559324dcf1638c06fb  stinger.mjs
211390330f6b98bf90c828e7063d0150e8dceb781e3bc3ee85119deddfb1f648  audience.mjs
01dc1b1c1775c8871c632e445c550e15202b3a3ee7dbf51ddc182bdb929e8b23  platforms.mjs
c2a34b0c2651b6210a18aec326f46d636d38c4d28713cad468efe060f6f26968  library.mjs
af7d78956c5b1fded51b360367c781300a345e2a24da912e43d61ca2a1ca4021  analyze.mjs
dedcaa9af9302b94a89c0e0f18f23036cba40230bc75f13640e828c59debe948  manifest.mjs
8dd2afdb9805dda7c5715081c6389a3e72b03beb0c406dae3da52bbe25936647  qr.mjs
83864b2ecc991dc4630083ca71799d08723740d253bf49301ce04aef68bab92d  epg.mjs
f2e9073ee2a162ff9abfe3a921b06c6381cbc753e4b5eb947aaf8cd84bc8df05  cues.mjs
65496946e0a87b8f99def2dbcde58b983d56df31978cef73bb0bd16b72ea8ab1  hotspots.mjs
a2e8ee3a5e0c2f0c963f3a9d366e0fbd8e2ecbd5c5dc69a30ecebf17742e2f48  pairing.mjs
b2873492693a342e7d9ce989ef8fa6cc277862a6bba6d009a30df3d2e35aa211  public/style.css
d0916d23cdff026a0b4839b1f82fe47e5f21855e0da7ee318d03d3a12a39c3c7  public/intake.js
9780f57a946bc2c60563033568327f30796f154146e526d3a3a333e59d712043  public/launch.js
3f54dff0a6b73387c5a699b1b5c3024b59e69dbeffab689b77e57b3a52393608  public/watch.html
8c5ec1f8fa5c5ce1af4d4267cec518b48e0a388a015781b95edb07f3ee0ec608  public/watch.js
4088c78f910e95b0961bb76406f1ba8d4b85d4945ab70bdb84c85468ff51621f  public/remote.html
61139a3235c710569c1231caeec43c22f863f02354f0af236d091d1f566ff3c0  public/remote.js
d4ecb7096db67682b405e7613ad8426772a87695df5b01d450f01dfbb4125868  public/remote.css
009adaedc58d4253ad327e6ebb7b4aef2578c1d2c4c843e72bff8340bdbe12c8  public/manifest.webmanifest
a3c15c58740c46eb65886ca3a8852c10d1a4dc3917e43cfb6ca4a236c7f6a12f  public/pair.html
e14cec833ca61e4fc9207e49a13bcf9cffb5fcd1d871c5ec442d20f6ca2b0d5b  public/pair.js
2675556a1411d0fed166fd056cecf52f12a756b7c1941f20803f1b350327df07  public/channel-mode.js
c884844b033bc50f5ae464334bea091362daf411a32a05fdd36b7a7cf5f15f01  public/channel-mode.css
841903f4cc67d7e2a4ea3cf582d0226e515f38612e9c5218d811f7fc75cfca81  workflow.mjs
5ba910693b27ee62e03d25e53a53ea37792c81cf65ea69d271b5eb3f1691ac4b  public/workflow.js
f1696bfb9546b0361577024e7b3974135b00fd7df948a9bb9c34cdee86d16f51  public/workflow.css
41c0b436f0583dd625c4b79067d13ecb91d60137c847e75259609515d9f360cf  continuity.mjs
4f273d3505e423f4f5d01fd934ef67a1a2432207cba092781a77a5d449747010  links.mjs
cb6eec1461583bd24e5bfd7a74ddce90558d7d4919ddd9b0fa6b93d114bd204d  prepare.mjs
7029783374090411cd9432479efb4ad8355d79aaa2c53741dc9b8d41d5678b96  server.js
4375decd5a4071a96d6495ebab7d6b22a5b879d021ed26a8f0021188139304d5  relay.js
150c7d6e5f206f659de34dbf5a2e2ddd4bff65467d2131a8d10c879a9639de1e  supervisor.js
d27d0dc8eea4fa8380870eec22af9184cedd794d29d0f67ed116177dec7103e1  affiliate.mjs
7aaf17f53d67c0cbf4036cb9906989ed6e66a7d8fc2bb16afcf0c95fc33ac0de  public/icons.js
b2128894049fecf83f05b675198b7218f0211248b3f3df42731c26567624872e  rotator.mjs
6c553cd7117f1c72b31662cde47419f7043b3b6524e9b33c59c34f9bf1ea7058  providers.mjs
d87ae3b6a05f4aabc95114a8107f9ed69577b37c6992135ed472717de69371f0  captions.mjs
9dfb9ca633f37f777fa985fcf941de034cd3ba3676dcb5bb2e08f3eb0bd546ef  public/sw.js
WORKFLOW
)
while read -r _ asset; do
 curl -fsSL --retry 4 --max-time 60 "https://raw.githubusercontent.com/itsanderz/247ctrl/4510143d1c27efc783c12c2db74542224ec4157c/$asset" -o "$asset"
done <<<"$manifest"
printf '%s\n' "$manifest" | sha256sum -c -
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
