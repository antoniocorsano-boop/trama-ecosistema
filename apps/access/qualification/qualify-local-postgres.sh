#!/usr/bin/env bash
# Reproduction of disposable synthetic LF2 lab; no production endpoint.
set -euo pipefail
[[ $# == 2 && $(id -u) == 0 ]] || { echo 'Usage: sudo bash qualify-lf2.sh /path/to/qualified-access-repo /path/to/extracted-postgres-root'; exit 2; }
SRC=$(cd "$(dirname "$0")" && pwd)
REPO=$(realpath "$1"); PGROOT=$(realpath "$2"); B="$PGROOT/usr/lib/postgresql/17/bin"; L="$PGROOT/usr/lib/x86_64-linux-gnu"
BASE=f9fbd4b11376da4f98ca4e1e06016ce2befad542
[[ $(git -C "$REPO" rev-parse "$BASE^{tree}") == 056ff8aa5b9d30e0f7d31fdc3a49abfe5bbfee39 ]]
[[ -x "$REPO/apps/access/node_modules/.bin/tsx" ]]; id oai; id nobody; getent group oai_shared
W=$(mktemp -d /tmp/trama-lf2.XXXXXX); chmod 755 "$W"
export PGHOST="$W/socket" PGPORT=55441
pg(){ runuser -u nobody -- env LD_LIBRARY_PATH="$L" PGHOST="$PGHOST" PGPORT="$PGPORT" "$B/$@"; }
stop(){ pg pg_ctl -D "$W/data" -m fast -w stop; }
cleanup(){ if [[ -f "$W/data/postmaster.pid" ]]; then stop || true; fi; rm -rf -- "$W"; }
trap cleanup EXIT
mkdir -p "$W/data" "$W/socket"
chown nobody:nogroup "$W/data"; chmod 700 "$W/data"; chown nobody:oai_shared "$W/socket"; chmod 2770 "$W/socket"
pg initdb -D "$W/data" -A peer --no-locale -E UTF8
cat > "$W/data/pg_hba.conf" <<'EOF'
local all nobody peer
local access_lf2 lf2_runtime peer map=lf2
local all all reject
EOF
printf 'lf2 oai lf2_runtime\n' > "$W/data/pg_ident.conf"
start(){ pg pg_ctl -D "$W/data" -l "$W/data/server.log" -o "-h '' -k $W/socket -p $PGPORT -c unix_socket_permissions=0770" -w start || { cat "$W/data/server.log"; return 1; }; [[ $(stat -c %G "$W/socket/.s.PGSQL.$PGPORT") == oai_shared ]]; }
start
pg psql -X -v ON_ERROR_STOP=1 -d postgres -c 'CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN; CREATE ROLE lf2_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;'
pg createdb access_lf2
for f in "$REPO/apps/access/supabase/migrations/"*.sql; do pg psql -X -v ON_ERROR_STOP=1 -d access_lf2 -f "$f"; done
pg psql -X -v ON_ERROR_STOP=1 -d access_lf2 <<'SQL'
REVOKE CONNECT ON DATABASE access_lf2 FROM PUBLIC;
GRANT CONNECT ON DATABASE access_lf2 TO lf2_runtime;
GRANT USAGE ON SCHEMA public TO lf2_runtime;
GRANT EXECUTE ON FUNCTION public.access_find_alias_by_email(text),public.access_find_alias_by_external_identity(text,text),public.access_get_alias(text),public.access_get_principal(text),public.access_list_active_contexts(text),public.access_list_entitlements(text,text,timestamptz),public.access_session_create(text,text,text,text,text,text,timestamptz,timestamptz,timestamptz,text,timestamptz),public.access_session_find(text),public.access_session_revoke(text,timestamptz),public.access_rate_limit_consume(text,text,integer,integer) TO lf2_runtime;
INSERT INTO trama_access_private.principals VALUES ('lf2-p','ACTIVE');
INSERT INTO trama_access_private.login_aliases VALUES ('lf2-a','lf2-p','EMAIL','lf2@example.test','ACTIVE','https://synthetic.example.test/auth/v1','lf2-sub',true);
INSERT INTO trama_access_private.institutional_contexts VALUES ('lf2-c','lf2-p','INSTITUTION','lf2-synthetic','ACTIVE');
INSERT INTO trama_access_private.application_entitlements VALUES ('lf2-e','lf2-p','lf2-c','DOCENTE_OS','USE','ACTIVE','2026-01-01',NULL);
DO $$ BEGIN
 IF has_schema_privilege('lf2_runtime','trama_access_private','USAGE') OR has_table_privilege('lf2_runtime','trama_access_private.access_sessions','SELECT') OR has_function_privilege('lf2_runtime','public.access_claim_pilot(text)','EXECUTE') OR NOT has_function_privilege('lf2_runtime','public.access_session_find(text)','EXECUTE') THEN RAISE EXCEPTION 'role contract failed'; END IF;
END $$;
SQL
cd "$REPO/apps/access"
node_modules/.bin/tsc --noEmit --target ES2022 --module esnext --moduleResolution bundler --allowImportingTsExtensions --strict --skipLibCheck src/infrastructure/postgres/local-postgres.ts qualification/local-postgres-real.test.ts
run(){ runuser -u oai -- env LF2_SOCKET="$W/socket" LF2_PHASE="$1" node_modules/.bin/tsx --test qualification/local-postgres-real.test.ts; }
run first; run domain; run http
pg psql -X -v ON_ERROR_STOP=1 -d access_lf2 -c "BEGIN; LOCK TABLE trama_access_private.login_aliases IN ACCESS EXCLUSIVE MODE; SELECT pg_sleep(9); ROLLBACK;" & locker=$!
count=0; for i in $(seq 1 30); do count=$(pg psql -X -At -d access_lf2 -c "SELECT count(*) FROM pg_locks WHERE relation='trama_access_private.login_aliases'::regclass AND mode='AccessExclusiveLock' AND granted"); [[ "$count" == 1 ]] && break; sleep .1; done; test "$count" = 1
run locked; wait "$locker"; run recovered
stop; run down; start; run restart; stop
printf '\nLF2-PROD-01: native driver checks completed; role contract and targeted TypeScript PASS.\n'
