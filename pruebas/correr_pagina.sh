#!/usr/bin/env bash
# Prueba la página completa en Chromium. Necesita PostgreSQL 16, ffmpeg y Playwright.
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=${PGBIN:-/usr/lib/postgresql/16/bin}; DIR=$(mktemp -d); chmod 777 "$DIR"; mkdir "$DIR/archivos"
run() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }
run "$BIN/initdb -D $DIR/d -A trust -U postgres --locale=C.UTF-8 >/dev/null"
run "$BIN/pg_ctl -D $DIR/d -o '-p 5498 -k $DIR -c listen_addresses=' -w start >/dev/null"
trap 'run "$BIN/pg_ctl -D $DIR/d -m immediate stop >/dev/null"; rm -rf "$DIR"' EXIT
export PGHOST=$DIR PGPORT=5498 PGUSER=postgres PGOPTIONS='-c client_min_messages=warning' TMP_PRUEBA=$DIR
createdb web; psql -q -d web -f pruebas/supabase_falso.sql; psql -q -v ON_ERROR_STOP=1 -d web -f supabase/01_bolix_v2.sql >/dev/null
f() { ffmpeg -v error -y "$@"; }
f -f lavfi -i "gradients=s=640x360:c0=0x2b1055:c1=0xff7a59:c2=0x34f5d4:n=3:d=6:speed=0.02:r=15" -pix_fmt yuv420p -c:v libvpx -b:v 300k "$DIR/ancho.webm"
f -f lavfi -i "gradients=s=360x640:c0=0x0b3d4a:c1=0xffc46b:c2=0xff3ec9:n=3:d=6:speed=0.03:r=15" -pix_fmt yuv420p -c:v libvpx -b:v 300k "$DIR/alto.webm"
COL=(1b4965:ffb703 5f0f40:fb8b24 0b525b:80ed99 3a0ca3:f72585 283618:dda15e 03045e:90e0ef 6a040f:ffba08 2d6a4f:d8f3dc 7f5539:ede0d4 240046:c77dff)
for i in 0 1 2 3 4 5 6 7 8 9; do IFS=: read -r a b <<<"${COL[$i]}"; f -f lavfi -i "gradients=s=640x360:c0=0x$a:c1=0x$b:n=2:seed=$i:x0=$((i*60)):y0=0:x1=$((640-i*50)):y1=360" -frames:v 1 "$DIR/c$i.jpg"; done
cp "$DIR/c2.jpg" "$DIR/foto.jpg"
node pruebas/pagina.js
