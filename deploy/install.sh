#!/bin/bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
cd /opt/247
# Re-arm the lost timer before any downloads. Network failures must not
# consume the retry budget while we are waiting for the issuer.
retry=.cert-retry
defer_order(){
 local delay=$(( $1 - $(date +%s) ))
 if ((delay>0)); then
  # Allow the current oneshot to exit before a very short timer fires.
  if ((delay<5)); then delay=5; fi
  echo "Certificate issuance delayed. Retrying in $delay seconds." >&2
  systemd-run --on-active="${delay}s" --timer-property=AccuracySec=1s /bin/bash -c '
   systemctl is-enabled --quiet install247.service || exit 0
   systemctl reset-failed install247.service || :
   systemctl start --no-block install247.service'
  exit 0
 fi
}
if [[ -s $retry ]]; then
 read -r deadline < "$retry"
 if [[ $deadline =~ ^[1-9][0-9]{0,10}$ ]]; then defer_order "$deadline"; fi
fi
ip=$(ip -4 -j route get 1.1.1.1 | python3 -c 'import json,sys,ipaddress;print(ipaddress.IPv4Address(json.load(sys.stdin)[0]["prefsrc"]))')
# Begin package setup
apt_options=(-o DPkg::Lock::Timeout=180 -o Acquire::Retries=4)
packages=(ca-certificates curl xz-utils ffmpeg nginx python3-venv ufw)
apt-get "${apt_options[@]}" update -qq
# An interrupted unpack can leave unconfigured packages even after dpkg
# has merged its journal. Never delete package manager locks or state.
audit=$(dpkg --audit)
if [[ -n $audit ]] || compgen -G '/var/lib/dpkg/updates/[0-9]*' >/dev/null; then
 echo 'Resuming interrupted package setup'
 if ! dpkg --configure -a; then
  # Some dependencies may still be in the part of the batch not unpacked.
  apt-get "${apt_options[@]}" --fix-broken --no-remove -y --no-install-recommends install "${packages[@]}"
  dpkg --configure -a
 fi
fi
apt-get "${apt_options[@]}" install -y --no-remove --no-install-recommends "${packages[@]}"
apt-get "${apt_options[@]}" check
audit=$(dpkg --audit)
if [[ -n $audit ]]; then
 printf '%s\n' "$audit" >&2
 exit 1
fi
# End package setup
ufw default deny incoming
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
# Only the ACME challenge is available on cleartext HTTP.
cat >/etc/nginx/sites-available/default.tmp <<'NGINX'
server {
 listen 80 default_server;
 location ^~ /.well-known/acme-challenge/ { root /var/www/html; }
 location / { return 404; }
}
NGINX
mv -f /etc/nginx/sites-available/default.tmp /etc/nginx/sites-available/default
mkdir -p /var/www/html
systemctl enable --now nginx
nginx -t
systemctl reload nginx
curl -fsSL --retry 4 https://nodejs.org/dist/v22.24.0/node-v22.24.0-linux-x64.tar.xz -o /opt/247/node.tar.xz
echo 'd97f6cf3dcda8aac8401ffc168b0e6b6debb387a10816752e40e4bc88de33fa2  node.tar.xz' | sha256sum -c -
tar -xJOf node.tar.xz node-v22.24.0-linux-x64/bin/node >/usr/local/bin/node.247.tmp
chmod 755 /usr/local/bin/node.247.tmp
mv -f /usr/local/bin/node.247.tmp /usr/local/bin/node
rm node.tar.xz
python3 -m venv /opt/247/tools
tools/bin/pip install --no-cache-dir 'certbot>=5.4,<7'
tools/bin/pip install --no-cache-dir yt-dlp || echo 'Optional Twitch downloader unavailable'
# Fetch only pinned public runtime files. Verify before running the service.
mkdir -p bin
manifest=$(cat <<'WORKFLOW'
a61e6c81744ffbabae3b0fffca3e2369e6512c91ec9dcb762e4c24bd7ee53999  public/geist-mono.woff2
3e202996e48d06daec2a1e70414902897107df770d6330c4c599190fa3fa9831  public/geist.woff2
efc382ffca1c5cf8e351fd00714d377bdfe36432678aa60e5be8e7936fe01bf9  bin/build-wasm.mjs
96905278c29cdebf6179633c4516ee0235dfa8d62297db63b5c60f1f6426a53f  bin/build-qr.mjs
d466728ad9baa2cf87f5fe5f31aa3d2dedae85b03b825f9c2999cb3eee761432  bin/build-rank.mjs
5d37ca5a2311a39478b5afe14b0a771a3656abf3aae995db07a1fd1d3a26d849  bin/rank.cpp
1d94977930b11ede67ccd440333839f2309843945ec5107c71283877d8cd3b3e  bin/rank.wasm
6adb3f63d7a5a11991671fc046d7647a0d0664a72d188916abaec2c9c7687957  bin/qr-encode.cpp
736c6492305e1e6e92e4c0b8566a0d1b7b9da0155f4306018eef1044a47d829c  bin/qr-encode.wasm
2f950c2a15fdb9c1c42b304eb0e158547948baf91d4b0d37335e86f1fbc5fe92  studio.mjs
483ce084888250b4e6b516de6355ff11e4ee9dc3f42fd82bd7c7f30bdbf9a654  reliability.mjs
925ef0aff483faa9d3103bc0bc734b1c133078a3369abf81e29c4a7de1aba68c  intake.mjs
53eb42af6d258a07493f0ea9f7476bf495bccd3840513005ba987f0e87433fdd  obs.mjs
075d8a1d4e4cc8bc989fc3dd9d2650c78af3db6277c4aa48a2462d009c6e042e  vault.mjs
d259a72988e48fd7bf1c3655f0eeebd31f08a0aadd9653cb2fe975a38a7850ed  conform.mjs
6eba402787047ce765ef3b203e5d271acfc46da57702511a6a0a22a167b8e991  bus.mjs
72b0e96d2aba5782a2f7d0bbf56cb77117cf373b1f1c64470df6d4a6a6150195  diagnostic-tools.mjs
07e60af0aae7edf722b4933d2f00a076bcd9abc2bf40c3577cdca940b1dcf80b  audience.mjs
919375bc1b77dc6dd2bf2ed9dabc18ebbeaa4ab4dec1a33bb1067b3cf7c0e2b9  platforms.mjs
6b91648b2b32308d2cc7cd9413b659db3b630837e194c720436ab634cd1f3651  library.mjs
34fdd2aa6a9d7031d8d2e7fa2b16e109657845118f794651a662d9eebd7fc71f  analyze.mjs
dedcaa9af9302b94a89c0e0f18f23036cba40230bc75f13640e828c59debe948  manifest.mjs
d9cfd17e00c514b281f4e5714ee3cb6b5fa91f68baa11b9f5f941eff68fdc4b2  qr.mjs
0f5d91811860ee3ca2f39f7ac8b8557b6d9c7c1ad64c179122b226089ff5e0b3  epg.mjs
52f0cc76c3cb2183fb9df7989a94f7585dd530852ba15ef26e57244e1fd3c879  cues.mjs
65496946e0a87b8f99def2dbcde58b983d56df31978cef73bb0bd16b72ea8ab1  hotspots.mjs
a2e8ee3a5e0c2f0c963f3a9d366e0fbd8e2ecbd5c5dc69a30ecebf17742e2f48  pairing.mjs
c3c646dcc8a44aa3bf52deb448c14168e9726297454023c3414f9397fe2205a1  public/style.css
d0916d23cdff026a0b4839b1f82fe47e5f21855e0da7ee318d03d3a12a39c3c7  public/intake.js
81a2cd16911ff1f68d91b254f145851604c08f201b8a12658eeb39ef81ac0d03  public/launch.js
1612761d04b019f628b1797c444d5f3f62db06e9b032a2f6d92b5b2560df6c94  public/watch.html
1aa15bf0385f0c9177ecd09af1074ab68928122980f0beb94b4213247a94a3e1  public/watch.js
fdceb5454965a5d6576844a6359502c468b9f6e5b7f65167302527e2736e3ea8  public/remote.js
0203ecfa5a3dab57681b301062acb6324c4a30eb71f5734e20cdea37bfb92584  public/state.js
c740b4abce26d9dde8cde8f0f54d2a27173f9a002c46450fec66ea05ac821939  public/remote.css
e14cec833ca61e4fc9207e49a13bcf9cffb5fcd1d871c5ec442d20f6ca2b0d5b  public/pair.js
65994fe7b4e6c69a2c39acd897b734e31ec171370abc573ff566167caa790e1b  public/channel-mode.js
71d513978df7c22de83cfeccd2f8e1515fa389a853f9d1e4c4d4666e0abf5010  public/channel-mode.css
8dcb4dc711085dcdd47e3531329a460fb92c640cdcb1abf816773d7ecdea94ec  workflow.mjs
564e367fc8b60ce454e884e3d1277f173320a07c887c6feb7528b829ad526c13  public/workflow.js
fa1c574e29a10f5644bfcf539057846e7995db286a512a4306f99401c5e81766  public/workflow.css
7df6d12327a14315cf85d39772bd9b0c64717af634cdfac51d99f4907b92ebb3  continuity.mjs
4f273d3505e423f4f5d01fd934ef67a1a2432207cba092781a77a5d449747010  links.mjs
cb6eec1461583bd24e5bfd7a74ddce90558d7d4919ddd9b0fa6b93d114bd204d  prepare.mjs
87e592f81075258a37daf3562e214c7b05a01f0ddd1fb93d5c6ef12212914d25  server.js
e2f0d925ebcb435a37a96725942accf839eabeb2221f56a795c28c0711e74d99  playlists.mjs
a8d4706d7c926d835dee80d43a0c42aa64432c5a9570bd2736ae5e2fa5c9a67b  relay.js
30709e4473d822fa1cdc6ede92f3c77ecba13384606cc08bd408420f94303dd9  playout.mjs
1a86821a028f097e3a85c0dfe7ee692b2e1283a9facd8b533d6de5ecb213b83f  assistant.mjs
dba8a9e3b52e1a0a7769a4eb86f09091e3772ccfad77c5be26dd26ddeb2db059  public/remote.html
c8a41705a910e0cfbec151fe751ae64c3754d6b23c7f34bba1ed855a179caa78  supervisor.js
d27d0dc8eea4fa8380870eec22af9184cedd794d29d0f67ed116177dec7103e1  affiliate.mjs
53f203429d7189883845aca17e88435d024368b2484d67f2cc5346c744710e68  public/icons.js
b2128894049fecf83f05b675198b7218f0211248b3f3df42731c26567624872e  rotator.mjs
04edb5f9b73ceb33c145d85caf3876625b3c856aa4d18a6a9d8c3857cf9495a1  providers.mjs
d87ae3b6a05f4aabc95114a8107f9ed69577b37c6992135ed472717de69371f0  captions.mjs
f336a584e176f34a9133ba1758a983fdf5ca630f8d782a3106af1af395e5fbf9  public/sw.js
0d96a4ff68ad6d4b6f1f30f713b18d5184912ba8dd389f86aa7710db079abcb0  LICENSE
WORKFLOW
)
while read -r digest asset; do
 # Resume at the first missing or damaged file. A partial response must
 # never replace a working file, even if an older service is still enabled.
 if [[ -f $asset ]] && printf '%s  %s\n' "$digest" "$asset" | sha256sum --check --status; then
  continue
 fi
 curl -fsSL --retry 4 --max-time 60 "https://raw.githubusercontent.com/itsanderz/247ctrl/a07fc5c84f040598e906c556fb7125696048abe5/$asset" -o "$asset.tmp"
 printf '%s  %s\n' "$digest" "$asset.tmp" | sha256sum --check --quiet
 mv -f "$asset.tmp" "$asset"
done <<<"$manifest"
printf '%s\n' "$manifest" | sha256sum -c -
id stream247 >/dev/null 2>&1 || useradd --system --home-dir /var/lib/stream247 --shell /usr/sbin/nologin stream247
cat >/etc/systemd/system/stream247.service.tmp <<UNIT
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
mv -f /etc/systemd/system/stream247.service.tmp /etc/systemd/system/stream247.service
systemctl daemon-reload
systemctl enable --now stream247
curl -fsS --retry-connrefused --retry 5 --max-time 15 -H "Host: $ip" http://127.0.0.1:3247/_ready
# Begin certificate setup
if ! message=$(tools/bin/certbot certonly --non-interactive --agree-tos --register-unsafely-without-email --preferred-profile shortlived --webroot -w /var/www/html --cert-name stream247 --ip-address "$ip" --keep-until-expiring 2>&1); then
 printf '%s\n' "$message" >&2
 if [[ $message =~ retry\ after\ ([0-9-]{10}\ [0-9:]{8}\ UTC) ]]; then
  deadline=$(date -d "${BASH_REMATCH[1]}" +%s)
  printf '%s\n' "$deadline" > "$retry.tmp"
  mv -f "$retry.tmp" "$retry"
  defer_order "$deadline"
 fi
 exit 1
fi
rm -f "$retry"
# End certificate setup
cat >/etc/nginx/conf.d/stream247.conf.tmp <<'NGINX'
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
  # Large resumable uploads are verified on disk before the final response.
  proxy_read_timeout 30m;
  proxy_pass http://127.0.0.1:3247;
 }
}
NGINX
mv -f /etc/nginx/conf.d/stream247.conf.tmp /etc/nginx/conf.d/stream247.conf
nginx -t
systemctl reload nginx
cat >/etc/systemd/system/renew247.service.tmp <<'UNIT'
[Unit]
After=network-online.target
[Service]
Type=oneshot
ExecStart=/opt/247/tools/bin/certbot renew --quiet --deploy-hook "/usr/bin/systemctl reload nginx"
UNIT
mv -f /etc/systemd/system/renew247.service.tmp /etc/systemd/system/renew247.service
cat >/etc/systemd/system/renew247.timer.tmp <<'UNIT'
[Timer]
OnCalendar=*-*-* 00,06,12,18:15:00
RandomizedDelaySec=10min
Persistent=true
[Install]
WantedBy=timers.target
UNIT
mv -f /etc/systemd/system/renew247.timer.tmp /etc/systemd/system/renew247.timer
systemctl daemon-reload
systemctl enable --now renew247.timer
curl -fsS --retry-connrefused --retry 5 --max-time 15 "https://$ip/_ready"
systemctl disable install247.service
