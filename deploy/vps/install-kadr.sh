#!/usr/bin/env bash
# Kadr saytı: JobMatch-ın Kadr (HR) bölməsi ayrıca sayt kimi (öz qovluğu, bazası, portu, servisi, alt domeni).
# JobMatch-a toxunmur. Root ilə işlədin:
#   bash install-kadr.sh <domen> <e-poçt> [kadr-site-release.tar.gz]
# Nümunə: bash install-kadr.sh kadr.jobmatch.az info@digilabs.az /root/kadr-site-release.tar.gz
# Əvvəlcə DNS-də domen üçün A qeydi (203.161.44.162) yaradın. JobMatch artıq quraşdırılıbsa node və nginx hazırdır.
set -euo pipefail
DOMAIN="${1:?Domen lazımdır (məs. kadr.jobmatch.az)}"
EMAIL="${2:?SSL bildirişləri üçün e-poçt lazımdır}"
RELEASE="${3:-/root/kadr-site-release.tar.gz}"
ROOT=/opt/kadr; APP=$ROOT/app; DATA=$ROOT/data; ENVF=/etc/kadr/env; PORT=8788
[ "$(id -u)" = 0 ] || { echo "Root ilə işlədin (sudo -i)."; exit 1; }
[ -f "$RELEASE" ] || { echo "Release faylı tapılmadı: $RELEASE"; exit 1; }
tar -tzf "$RELEASE" | grep -q 'dist/server/wrangler.json' || { echo "Bu Kadr release faylı deyil."; exit 1; }
command -v node >/dev/null && [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ] || { echo "Node 22 lazımdır (JobMatch quraşdırması onu qurur)."; exit 1; }
command -v nginx >/dev/null || { dnf -y install epel-release nginx certbot python3-certbot-nginx sqlite curl tar >/dev/null; }

echo "[1/5] İstifadəçi və qovluqlar"
id kadr >/dev/null 2>&1 || useradd --system --home $ROOT --shell /sbin/nologin kadr
mkdir -p "$APP" "$DATA" /etc/kadr /var/backups/kadr $ROOT/bin

echo "[2/5] Proqram faylları"
systemctl stop kadr 2>/dev/null || true
[ -d "$DATA" ] && [ -n "$(ls -A "$DATA" 2>/dev/null)" ] && tar -czf "/var/backups/kadr/before-update-$(date +%Y%m%d-%H%M).tar.gz" -C "$DATA" . || true
rm -rf "$APP"/dist "$APP"/drizzle
tar -xzf "$RELEASE" -C "$APP"
(cd "$APP" && npm install --omit=dev --no-audit --no-fund 2>&1 | tail -1)

echo "[3/5] Gizli ayarlar ($ENVF)"
if [ ! -f "$ENVF" ]; then
  cat > "$ENVF" <<EOF
SITE_URL=https://$DOMAIN
TRUST_PROXY=1
NEXT_PUBLIC_KADR_APP=1
CRON_SECRET=$(head -c 32 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 40)
# E-poçt (Resend): açar olmadan e-poçt göndərilmir (parol sıfırlama və s.)
EMAIL_FROM=
RESEND_API_KEY=
# Şəxsi məlumat şifrələməsi: bir dəfə yaradılır, İTİRMƏYİN
DATA_KEY=$(head -c 32 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 43)
PLATFORM_EMAIL=info@digilabs.az
EOF
  chmod 640 "$ENVF"; chown root:kadr "$ENVF"
fi

echo "[4/5] Servis"
cat > /etc/systemd/system/kadr.service <<EOF
[Unit]
Description=Kadr sayt
After=network-online.target
Wants=network-online.target
[Service]
User=kadr
Group=kadr
WorkingDirectory=$APP
Environment=NODE_OPTIONS=--max-old-space-size=384 WRANGLER_SEND_METRICS=false WRANGLER_LOG_PATH=$ROOT/wrangler-logs CI=1
ExecStartPre=/bin/bash -c 'grep -E "^[A-Z_]+=.+" $ENVF > $APP/dist/server/.dev.vars'
ExecStartPre=/usr/bin/node node_modules/wrangler/bin/wrangler.js d1 migrations apply joblink-career-db --local --persist-to $DATA -c wrangler.external.json
ExecStart=/usr/bin/node node_modules/wrangler/bin/wrangler.js dev -c dist/server/wrangler.json --local --persist-to $DATA --port $PORT --ip 127.0.0.1
Restart=always
RestartSec=5
MemoryHigh=700M
[Install]
WantedBy=multi-user.target
EOF
cat > /etc/systemd/system/kadr-backup.service <<EOF
[Unit]
Description=Kadr ehtiyat nüsxə
[Service]
Type=oneshot
ExecStart=/bin/bash -c 'S=\$(date +%%Y%%m%%d-%%H%%M); tar -czf /var/backups/kadr/kadr-\$S.tar.gz -C $DATA . ; find /var/backups/kadr -name "kadr-*.tar.gz" -mtime +14 -delete'
EOF
cat > /etc/systemd/system/kadr-backup.timer <<EOF
[Unit]
Description=Kadr gündəlik ehtiyat nüsxə
[Timer]
OnCalendar=*-*-* 03:30:00
Persistent=true
[Install]
WantedBy=timers.target
EOF
chmod 755 $ROOT "$APP"; chown -R kadr:kadr $ROOT /var/backups/kadr
systemctl daemon-reload
systemctl enable --now kadr.service kadr-backup.timer

echo "[5/5] Nginx və SSL"
cat > /etc/nginx/conf.d/kadr.conf <<EOF
server {
    listen 80;
    server_name $DOMAIN;
    client_max_body_size 25m;
    gzip on;
    gzip_types text/css application/javascript application/json image/svg+xml text/plain;
    location = /__cron { return 404; }
    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 120s;
    }
}
EOF
setsebool -P httpd_can_network_connect 1 2>/dev/null || true
nginx -t && systemctl reload nginx
if getent hosts "$DOMAIN" | grep -q "$(curl -fsS https://ifconfig.me 2>/dev/null || echo none)"; then
  certbot --nginx -d "$DOMAIN" -m "$EMAIL" --agree-tos --no-eff-email --redirect -n || echo "SSL alınmadı: sonra 'certbot --nginx -d $DOMAIN' təkrarlayın."
else
  echo "Domen $DOMAIN hələ bu serverə yönəlməyib. Yönləndirdikdən sonra: certbot --nginx -d $DOMAIN -m $EMAIL --agree-tos --redirect"
fi
sleep 20
curl -fsS -o /dev/null -w "Kadr cavabı: %{http_code}\n" http://127.0.0.1:$PORT/ || echo "Hələ açılmayıb: journalctl -u kadr -n 50"
echo "Yeniləmə üçün eyni əmri yeni release ilə təkrar işlədin (məlumat qorunur)."
