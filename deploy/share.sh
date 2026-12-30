#!/usr/bin/env bash
# يشغّل المشروع على جهازك ببيانات تجريبية، ويطلع لينك عام بـngrok (لموقع «صافي»).
# محتاج: Docker شغال، وngrok متسجل (ngrok config add-authtoken ...).
#   ./deploy/share.sh                      يشغّل ngrok بنفسه
#   ./deploy/share.sh https://x.example    لو عندك لينك جاهز بيوصل لبورت 3003
set -euo pipefail
cd "$(dirname "$0")/.."
url="${1:-}"
if [ -z "$url" ]; then
  command -v ngrok >/dev/null || { echo "نزّلي ngrok الأول: https://ngrok.com/download"; exit 1; }
  ngrok http 3003 --log=stdout >/tmp/ngrok.log 2>&1 &
  trap 'kill $! 2>/dev/null || true' EXIT
  for _ in $(seq 20); do
    url=$(grep -o 'url=https://[^ ]*' /tmp/ngrok.log | head -1 | cut -d= -f2 || true)
    [ -n "$url" ] && break
    sleep 1
  done
  [ -n "$url" ] || { echo "ngrok ما اشتغلش:"; tail -5 /tmp/ngrok.log; exit 1; }
fi
secret() { head -c 48 /dev/urandom | base64 | tr -d '/+=\n'; }
export LINK_SECRET; LINK_SECRET=$(secret)
export SAFI_URL="${url%/}"
password=$(secret | cut -c1-14)
dc() { docker compose -p booking-share -f docker-compose.yml -f docker-compose.apps.yml "$@"; }
dc down -v >/dev/null 2>&1 || true   # كل تشغيلة بقاعدة تجريبية جديدة
dc up -d --build db migrate api worker safi
dc run --rm -e NODE_ENV=development -e DEMO_PASSWORD="$password" migrate npm --prefix /app/packages/db run --silent seed
echo
echo "صفحة الحجز:  $SAFI_URL/beit-nour"
echo "دخول الفريق: $SAFI_URL/team   (owner أو reception أو mona)"
echo "كلمة السر:   $password"
echo
echo "سيبي النافذة مفتوحة. Ctrl+C يقفل اللينك."
if [ -z "${1:-}" ]; then wait; fi
