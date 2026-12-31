#!/bin/bash
# Append to the disposable sender's cloud-init. No observer in regular installs.
set -eu
test -d /var/lib/cloud/instance
[[ $(hostname -s) =~ ^qa-247-[a-f0-9]{12}-sender$ ]]
[[ RECEIVER_IP =~ ^10[.]247[.]1[.][0-9]+$ ]]
install -d /opt/receive247 /etc/systemd/system/nginx.service.d
cd /opt/receive247
cat >locations <<'NGINX'
 location = /check-access {
  internal;
  proxy_pass_request_body off;
  proxy_set_header Content-Length "";
  proxy_set_header Host $host;
  proxy_pass http://127.0.0.1:3247/dashboard;
 }
 location = /qa-boot {
  auth_request /check-access;
  limit_req zone=login247 burst=60 nodelay;
  root /run;
  default_type application/octet-stream;
  add_header Cache-Control no-store always;
 }
 location ~ ^/receive247/(active|boot|generation|luma|audio|listener|peers)$ {
  auth_request /check-access;
  limit_req zone=login247 burst=60 nodelay;
  proxy_pass_request_headers off;
  proxy_pass_request_body off;
  proxy_set_header Content-Length "";
  proxy_set_header Host RECEIVER_IP;
  proxy_connect_timeout 2s;
  proxy_read_timeout 4s;
  proxy_pass http://RECEIVER_IP:38766;
 }
NGINX
cat >/etc/systemd/system/nginx.service.d/qa.conf <<'UNIT'
[Service]
ExecStartPre=/bin/cp /proc/sys/kernel/random/boot_id /run/qa-boot
UNIT
cat >setup.sh <<'SH'
#!/bin/bash
set -eu
cfg=/etc/nginx/conf.d/stream247.conf
grep -q 'listen 443 ssl;' "$cfg"
cp /proc/sys/kernel/random/boot_id /run/qa-boot
if ! grep -q 'receive247/locations' "$cfg"; then
  sed -i '/listen 443 ssl;/a\ include /opt/receive247/locations;' "$cfg"
fi
nginx -t
systemctl reload nginx
SH
cat >/etc/systemd/system/prepare247qa.service <<'UNIT'
[Unit]
After=install247.service cloud-final.service nginx.service
[Service]
Type=oneshot
ExecStart=/bin/bash /opt/receive247/setup.sh
Restart=on-failure
RestartSec=20
UNIT
systemctl daemon-reload
# Only queue setup once. The nginx configuration survives reboots.
systemctl start --no-block prepare247qa
