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
mkdir -p bin src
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
2f950c2a15fdb9c1c42b304eb0e158547948baf91d4b0d37335e86f1fbc5fe92  src/studio.mjs
483ce084888250b4e6b516de6355ff11e4ee9dc3f42fd82bd7c7f30bdbf9a654  src/reliability.mjs
ce40967938b686fada9685024b06d9da3292d7f80941fc60edaef0fe194610ab  src/intake.mjs
53eb42af6d258a07493f0ea9f7476bf495bccd3840513005ba987f0e87433fdd  src/obs.mjs
075d8a1d4e4cc8bc989fc3dd9d2650c78af3db6277c4aa48a2462d009c6e042e  src/vault.mjs
0a459cc3591ab1d76be8d0debc0c341c885065a8181d38aa0e555478d91f91d9  src/conform.mjs
6eba402787047ce765ef3b203e5d271acfc46da57702511a6a0a22a167b8e991  src/bus.mjs
64a6a252816de019f62be5b3687e8c0dce527bcbfd11da3f67c356c3cfb7870f  src/diagnostic-tools.mjs
7423d69ccacebc9b263027d13745031b4764fd9c96f4463e0ea7d1fa1aad561a  src/audience.mjs
97537181930015f0dec422d63cd4216c50e0c9ed97012ae7e45f025d6e7ffbf5  src/platforms.mjs
72669989476469f10bf3ddc61f01e51c59f306b82a5d26713d51a74a972ed75d  src/library.mjs
34fdd2aa6a9d7031d8d2e7fa2b16e109657845118f794651a662d9eebd7fc71f  src/analyze.mjs
dedcaa9af9302b94a89c0e0f18f23036cba40230bc75f13640e828c59debe948  src/manifest.mjs
e019fe1ecf7cd1be074c26d4a4cc09c5c970175e71174bc5c4a52424c4d7688b  src/qr.mjs
e58fcac4418be2988ee2750955a3b48ff16159a7044ae1c36de11bdcbfcd72c3  src/epg.mjs
52f0cc76c3cb2183fb9df7989a94f7585dd530852ba15ef26e57244e1fd3c879  src/cues.mjs
65496946e0a87b8f99def2dbcde58b983d56df31978cef73bb0bd16b72ea8ab1  src/hotspots.mjs
a2e8ee3a5e0c2f0c963f3a9d366e0fbd8e2ecbd5c5dc69a30ecebf17742e2f48  src/pairing.mjs
292e29cec25b7070ea7b8bcbc4ea9e034a9ff94a5adb85ce00a4fd2a1e35686c  public/style.css
d0916d23cdff026a0b4839b1f82fe47e5f21855e0da7ee318d03d3a12a39c3c7  public/intake.js
836f9571a6df9ab7ad7aa6d6c9d1dea3300457f05ca0f4b5655e7af314899526  public/launch.js
009ea2d4b38916731e69b535b2ad225ee6e73009d0c8d07b574836ad2223d6b9  public/dashboard.js
1fc15e6b08e7c2735af7388b401943a5382947ce699b2665c849ee2bba557230  public/watch.html
3e480a2c26de9d375d6153c210006975073f4fdad032d67ba7beb1fdf060738d  public/watch.js
fdceb5454965a5d6576844a6359502c468b9f6e5b7f65167302527e2736e3ea8  public/remote.js
6157681828dc44216cd528bbe8d86411798ff77f2078e35d1b0e551745ddd96b  public/state.js
c740b4abce26d9dde8cde8f0f54d2a27173f9a002c46450fec66ea05ac821939  public/remote.css
e14cec833ca61e4fc9207e49a13bcf9cffb5fcd1d871c5ec442d20f6ca2b0d5b  public/pair.js
36a1f286d12e3e18aabad32d8387c3e502496fdda233aea8c39df69376503a8e  public/channel-mode.js
dd34d577a789bcc6ff38272d1fa13a8d3ea6da50b61977b6aa8f3d308cd1e136  public/channel-mode.css
85083b3cc1b781c353744e8444fe89aa875aa3fb90c0f6821db51f3770f7021a  src/workflow.mjs
0041c9088803655212d09a4df19af2e52702271cc36c496e4575de17705716f1  src/youtube-events.mjs
ecfb436fa76e21219f98317e66e28db04efe8ce35aaa9de8ad67e4a2bccf3b61  src/channel-services.mjs
7117eef43a17eb377abbe1ed0010a0aa6838734c9c93704797b9e8d774827c6a  public/archive.css
124dacc1230ae5802fac19a01e7d73914991e29d7fe0035174627408c4da6bf2  public/archive.js
8fb13755979332c6c6b5c07f62b06fd452b8b4fadb2b570f162f9c3a9c4116c6  watch-channel.mjs
eabfd53836d0c59afa332a3f58d1860bcb29712b9b1efc7a4c347a7c5a2f7bea  src/operations.mjs
3c90df3c5946162559118b3ddeeb14ddc670a7e17a202bfd3c75cba68f1b07be  src/renditions.mjs
db80edf197734279adc1164419529dff9b60e1787e169680a0109406ba58de22  src/program.mjs
c679f16aa0968d74cca69afd08217435092be9e200627dac111cb5fc20fcd8f9  src/archive.mjs
2e7109a90d7ebddc4bd1f87fcdd5263a92f48267a33c2be618b46acbfde0d1e2  src/variety.mjs
e826ef72b82500b5001942bfd6ac4df21dc302fda72f38072973c3de578b2288  public/workflow.js
50f137576a7afedf1cfbf18f18df767ac934f2f0e833b0de81cdfac26aa424d6  public/workflow.css
7df6d12327a14315cf85d39772bd9b0c64717af634cdfac51d99f4907b92ebb3  src/continuity.mjs
4f273d3505e423f4f5d01fd934ef67a1a2432207cba092781a77a5d449747010  src/links.mjs
cb6eec1461583bd24e5bfd7a74ddce90558d7d4919ddd9b0fa6b93d114bd204d  prepare.mjs
e6d955303b94b8fdb719c6d8325cf8ac48f9a0825e8780924273c4db0d1016ef  server.js
e2f0d925ebcb435a37a96725942accf839eabeb2221f56a795c28c0711e74d99  src/playlists.mjs
e91b2fc705d659ba2649386b65b0fe7ddf8bc081dc435c04ac30a24a7e075baf  src/relay.js
30709e4473d822fa1cdc6ede92f3c77ecba13384606cc08bd408420f94303dd9  src/playout.mjs
1a86821a028f097e3a85c0dfe7ee692b2e1283a9facd8b533d6de5ecb213b83f  src/assistant.mjs
dba8a9e3b52e1a0a7769a4eb86f09091e3772ccfad77c5be26dd26ddeb2db059  public/remote.html
9c5fcbc6e93a7596fd2700b334ee063c926b59dcf90d595f2a0d827a24c7696d  src/supervisor.js
d27d0dc8eea4fa8380870eec22af9184cedd794d29d0f67ed116177dec7103e1  src/affiliate.mjs
c46de5aef808dabedef83c9ee7377271366029c090001914cecb56c3b6889e3b  public/icons.js
b2128894049fecf83f05b675198b7218f0211248b3f3df42731c26567624872e  src/rotator.mjs
04edb5f9b73ceb33c145d85caf3876625b3c856aa4d18a6a9d8c3857cf9495a1  src/providers.mjs
0da76f92983e8722363fc1b91c1d6a64dd89efdd6729f3b697236d1a46018455  src/captions.mjs
f336a584e176f34a9133ba1758a983fdf5ca630f8d782a3106af1af395e5fbf9  public/sw.js
0d96a4ff68ad6d4b6f1f30f713b18d5184912ba8dd389f86aa7710db079abcb0  LICENSE
595e59edb41d2fd09ffd7cd65b726bed72d8c31c424b5676f76a763a4ffe1926  src/archive-media.mjs
cadc96ff4fdf76a94d32c059cc3a7d2da1a545518279f66bcba7c03b03d63fc8  src/archive-search.mjs
c21def885c53d32d0a76249bb5e4dbbd9169d887f954047fe251d6a45c3eca6b  src/editorial.mjs
b027b94cf7e49c96805da01d9785b53b8098692f187c21aa1e03874ebf1767d4  src/scheduling.mjs
2f49ec416d4ae1e4e8c64f615f174f3cd9279819627da42a883648bf0544f34b  bin/build-fit.mjs
9f8faa67cd178bd766e4cde5b2cb973b004d525ead51e86dad0d2014f0306e26  bin/fit.cpp
86995b7df66ffc320b8fd151cd1402f9b752574a641d091fe017fe1a9755e5f9  bin/fit.wasm
459ca29ceac6658792f4a4513872a8bd9c7cd2542211a3573d70b0a9b50146e5  src/whisper-setup.mjs
WORKFLOW
)
while read -r digest asset; do
 # Resume at the first missing or damaged file. A partial response must
 # never replace a working file, even if an older service is still enabled.
 if [[ -f $asset ]] && printf '%s  %s\n' "$digest" "$asset" | sha256sum --check --status; then
  continue
 fi
 curl -fsSL --retry 4 --max-time 60 "https://raw.githubusercontent.com/itsanderz/247ctrl/f6acaea7d42e62a24ee272087638d19ce1e7df6b/$asset" -o "$asset.tmp"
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
