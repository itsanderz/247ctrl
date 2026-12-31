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
925ef0aff483faa9d3103bc0bc734b1c133078a3369abf81e29c4a7de1aba68c  intake.mjs
53eb42af6d258a07493f0ea9f7476bf495bccd3840513005ba987f0e87433fdd  obs.mjs
075d8a1d4e4cc8bc989fc3dd9d2650c78af3db6277c4aa48a2462d009c6e042e  vault.mjs
d259a72988e48fd7bf1c3655f0eeebd31f08a0aadd9653cb2fe975a38a7850ed  conform.mjs
6eba402787047ce765ef3b203e5d271acfc46da57702511a6a0a22a167b8e991  bus.mjs
72b0e96d2aba5782a2f7d0bbf56cb77117cf373b1f1c64470df6d4a6a6150195  diagnostic-tools.mjs
07e60af0aae7edf722b4933d2f00a076bcd9abc2bf40c3577cdca940b1dcf80b  audience.mjs
f0349a25511d19ab9f0eb8d685a53b8cc23ff080bc878d8709bd436d814c63a6  platforms.mjs
6b91648b2b32308d2cc7cd9413b659db3b630837e194c720436ab634cd1f3651  library.mjs
e9693f22961897ca7bb4ce0f939d2ca09b0e0f8dd7923ccc6a88c5045efd3d98  analyze.mjs
dedcaa9af9302b94a89c0e0f18f23036cba40230bc75f13640e828c59debe948  manifest.mjs
8dd2afdb9805dda7c5715081c6389a3e72b03beb0c406dae3da52bbe25936647  qr.mjs
81e39d84be3a3e9fff3de2346ae66f21953a0b3bcbb0f613fb0e1ff1d3fb62d3  epg.mjs
52f0cc76c3cb2183fb9df7989a94f7585dd530852ba15ef26e57244e1fd3c879  cues.mjs
65496946e0a87b8f99def2dbcde58b983d56df31978cef73bb0bd16b72ea8ab1  hotspots.mjs
a2e8ee3a5e0c2f0c963f3a9d366e0fbd8e2ecbd5c5dc69a30ecebf17742e2f48  pairing.mjs
b2873492693a342e7d9ce989ef8fa6cc277862a6bba6d009a30df3d2e35aa211  public/style.css
d0916d23cdff026a0b4839b1f82fe47e5f21855e0da7ee318d03d3a12a39c3c7  public/intake.js
3b4b96b969701d5b7171ce065eecbd6feb4fea36a2da1171909217464c649c1b  public/launch.js
1612761d04b019f628b1797c444d5f3f62db06e9b032a2f6d92b5b2560df6c94  public/watch.html
1aa15bf0385f0c9177ecd09af1074ab68928122980f0beb94b4213247a94a3e1  public/watch.js
35f05099b50c87686d4138409d427cb5bd99062732aa70557a8a55fd7aa5a92e  public/remote.js
b48811c36ea33bf6f81f6b001cf79f38cc6fa566ebee40a4035e61c67a6618eb  public/state.js
d4ecb7096db67682b405e7613ad8426772a87695df5b01d450f01dfbb4125868  public/remote.css
e14cec833ca61e4fc9207e49a13bcf9cffb5fcd1d871c5ec442d20f6ca2b0d5b  public/pair.js
60dc9d8bf36f0e74383ef215a138d9ba05894fb49a790cc374052060b63fec92  public/channel-mode.js
dedf4563155484f63d79aaba560e430b636175a45d008750c17ae1e507fc3f55  public/channel-mode.css
f11b986f22a69e32083cbfce77cf0eda94bdd2c999e1798245a055e818800622  workflow.mjs
d719b9975fba6fcdc17355f3263ed08f4828c523bce49684343d9b5a661211ce  public/workflow.js
f1696bfb9546b0361577024e7b3974135b00fd7df948a9bb9c34cdee86d16f51  public/workflow.css
9d2e1e5e8345bdc3ea04d19d078cd5a6b86193c628c6e2fe2fbe7248b45e43e2  continuity.mjs
4f273d3505e423f4f5d01fd934ef67a1a2432207cba092781a77a5d449747010  links.mjs
cb6eec1461583bd24e5bfd7a74ddce90558d7d4919ddd9b0fa6b93d114bd204d  prepare.mjs
7a45b1f041c03fdc942c8baa854fdad45b46d817288775bfc72cbde92662276a  server.js
e2f0d925ebcb435a37a96725942accf839eabeb2221f56a795c28c0711e74d99  playlists.mjs
3d135ca04cfc71f91b31de1d0fdf16be0a62b285608de3fb3067ab038dc6a159  relay.js
30709e4473d822fa1cdc6ede92f3c77ecba13384606cc08bd408420f94303dd9  playout.mjs
1a86821a028f097e3a85c0dfe7ee692b2e1283a9facd8b533d6de5ecb213b83f  assistant.mjs
3198723298f22bd836cd45c1597515b3aef5359d6874a4a5f83d5120c0661ad7  public/remote.html
675d518305e4ce870f0478bc853d0a983bfcb822682dc21db1992f67b353c6ab  supervisor.js
d27d0dc8eea4fa8380870eec22af9184cedd794d29d0f67ed116177dec7103e1  affiliate.mjs
7aaf17f53d67c0cbf4036cb9906989ed6e66a7d8fc2bb16afcf0c95fc33ac0de  public/icons.js
b2128894049fecf83f05b675198b7218f0211248b3f3df42731c26567624872e  rotator.mjs
6c553cd7117f1c72b31662cde47419f7043b3b6524e9b33c59c34f9bf1ea7058  providers.mjs
d87ae3b6a05f4aabc95114a8107f9ed69577b37c6992135ed472717de69371f0  captions.mjs
f336a584e176f34a9133ba1758a983fdf5ca630f8d782a3106af1af395e5fbf9  public/sw.js
0d96a4ff68ad6d4b6f1f30f713b18d5184912ba8dd389f86aa7710db079abcb0  LICENSE
WORKFLOW
)
while read -r _ asset; do
 curl -fsSL --retry 4 --max-time 60 "https://raw.githubusercontent.com/itsanderz/247ctrl/3b9827c075cf28a2b24d3ad4884b69c050fca96e/$asset" -o "$asset"
done <<<"$manifest"
printf '%s\n' "$manifest" | sha256sum -c -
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
