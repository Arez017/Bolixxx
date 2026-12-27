#!/usr/bin/env bash
# Prueba el SQL en un PostgreSQL 16 temporal: base vacía, v1 con id uuid y v1 con id bigint.
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=${PGBIN:-/usr/lib/postgresql/16/bin}; DIR=$(mktemp -d); chmod 777 "$DIR"
run() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }
run "$BIN/initdb -D $DIR/d -A trust -U postgres --locale=C.UTF-8 >/dev/null"
run "$BIN/pg_ctl -D $DIR/d -o '-p 5499 -k $DIR -c listen_addresses=' -w start >/dev/null"
trap 'run "$BIN/pg_ctl -D $DIR/d -m immediate stop >/dev/null"; rm -rf "$DIR"' EXIT
export PGHOST=$DIR PGPORT=5499 PGUSER=postgres PGOPTIONS='-c client_min_messages=warning'
for caso in vacia uuid bigint; do
  createdb "$caso"
  p() { psql -q -v ON_ERROR_STOP=1 -d "$caso" "$@"; }
  p -f pruebas/supabase_falso.sql
  colid=""; valid=""
  case $caso in
    uuid)   p -v tipo=uuid -f pruebas/base_v1.sql; colid=",id"; valid=",gen_random_uuid()";;
    bigint) p -v tipo=bigint -v idviejo=1 -f pruebas/base_v1.sql; colid=",id"; valid=",2";;
  esac
  p -f supabase/00_respaldo.sql >/dev/null
  p -f supabase/01_bolix_v2.sql >/dev/null
  p -f supabase/01_bolix_v2.sql >/dev/null   # se puede repetir
  echo "== base $caso"; PGOPTIONS='-c client_min_messages=notice' p -v colid="$colid" -v valid="$valid" -f pruebas/base.sql | sed '/^\s*$/d'
done
