#!/usr/bin/env bash
# Yeni versiyanı yükləmək: yeni release faylını serverə qoyun və işlədin:  bash /opt/jobmatch/bin/update.sh /root/jobmatch-release.tar.gz
set -euo pipefail
RELEASE="${1:?release.tar.gz yolu lazımdır}"
APP=/opt/jobmatch/app
# Fayl yoxdursa və ya zədəlidirsə heç nəyi dayandırmırıq və silmirik (sayt işləməyə davam edir)
[ -f "$RELEASE" ] || { echo "XƏTA: $RELEASE tapılmadı. Heç nə dəyişdirilmədi."; exit 1; }
tar -tzf "$RELEASE" >/dev/null 2>&1 || { echo "XƏTA: $RELEASE zədəlidir (tam yüklənməyib?). Heç nə dəyişdirilmədi."; exit 1; }
tar -tzf "$RELEASE" | grep -q 'dist/server/wrangler.json' || { echo "XƏTA: $RELEASE JobMatch release faylı deyil. Heç nə dəyişdirilmədi."; exit 1; }
/opt/jobmatch/bin/backup.sh || true
systemctl stop jobmatch
rm -rf "$APP"/dist "$APP"/drizzle
tar -xzf "$RELEASE" -C "$APP"
(cd "$APP" && npm install --omit=dev --no-audit --no-fund 2>&1 | tail -1)
chmod 755 /opt/jobmatch "$APP"
chown -R jobmatch:jobmatch /opt/jobmatch
systemctl start jobmatch
# Köhnə açılış səhifəsi keşdə qalmasın (yeni fayl adları ilə uyğunsuz olar)
rm -rf /var/cache/nginx/jobmatch/* 2>/dev/null || true
sleep 15
curl -fsS -o /dev/null -w "Sayt cavabı: %{http_code}\n" http://127.0.0.1:8787/
