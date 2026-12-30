#!/usr/bin/env bash
# نشر أو تحديث. من فولدر المشروع على السيرفر:
#   ./deploy/up.sh 203.0.113.10          (عنوان السيرفر؛ بياخد دومينات sslip.io مؤقتة)
#   ./deploy/up.sh example.com           (دومينك: glass. و soft. و safi. لازم يشاوروا على السيرفر)
set -euo pipefail
cd "$(dirname "$0")"
if [ ! -f .env ]; then
  host="${1:?اكتبي عنوان السيرفر (IP) أو الدومين}"
  if [[ "$host" =~ ^[0-9]+(\.[0-9]+){3}$ ]]; then host="$host.sslip.io"; fi
  secret() { head -c 48 /dev/urandom | base64 | tr -d '/+=\n'; }
  umask 077
  cat > .env <<ENV
GLASS_DOMAIN=glass.$host
SOFT_DOMAIN=soft.$host
SAFI_DOMAIN=safi.$host
DB_PASSWORD=$(secret)
LINK_SECRET=$(secret)
ENV
  echo "اتعمل deploy/.env. احتفظي بنسخة منه في مكان آمن."
fi
docker compose up -d --build
. ./.env
for d in "$GLASS_DOMAIN" "$SOFT_DOMAIN" "$SAFI_DOMAIN"; do echo "https://$d"; done
echo "أول مكان:  ./deploy/new-venue.sh <slug> \"اسم المكان\" \"اسم صاحبة المكان\""
