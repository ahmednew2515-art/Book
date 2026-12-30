#!/usr/bin/env bash
# يعمل مكان جديد ويطبع لينك دعوة صاحبته (مرة واحدة)
set -euo pipefail
cd "$(dirname "$0")"
docker compose exec api npm --prefix /app/packages/db run --silent venue:create -- --slug "${1:?slug}" --name "${2:?اسم المكان}" --owner "${3:?اسم صاحبة المكان}"
