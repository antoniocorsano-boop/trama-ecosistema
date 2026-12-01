#!/usr/bin/env bash
# Disposable hosted-runner qualification only. No live credentials or endpoints.
set -euo pipefail
ROOT=$(pwd); E="$ROOT/lf3-c3-evidence"; mkdir -p "$E"
D=$(mktemp -d /tmp/lf3c3.XXXXXX); chmod 755 "$D"
KCPID= APPPID=; PG_STARTED=0
PGROOT=$(find /usr/lib/postgresql -maxdepth 2 -type d -name bin | sort -V | tail -1)
[[ -x "$PGROOT/initdb" && -x "$PGROOT/pg_ctl" ]]
export PGPORT=55483 PGHOST="$D/pgsocket"
export LF3C5_PGROOT="$PGROOT"
PGROLE=lf3c_runtime; RUNNER_NAME=$(id -un); RUNNER_GROUP=$(id -gn)
[[ "$RUNNER_NAME" =~ ^[a-zA-Z0-9_-]+$ ]]
pg(){ sudo -u postgres env PGHOST="$PGHOST" PGPORT="$PGPORT" "$PGROOT/$@"; }
cleanup(){
  set +e
  if [[ -n "$APPPID" ]];then kill -- -"$APPPID" 2>/dev/null; wait "$APPPID" 2>/dev/null;fi
  if [[ -n "$KCPID" ]];then kill -- -"$KCPID" 2>/dev/null;wait "$KCPID" 2>/dev/null;fi
  if [[ "$PG_STARTED" == 1 ]];then pg pg_ctl -D "$D/pgdata" -m fast -w stop >/dev/null 2>&1;fi
  rm -rf -- "$D"
}
trap cleanup EXIT
# Verify exact Access source subtree, not a reconstruction from mutable refs.
echo '40912c9127097de36d8b9d852aa01ae05ec51ea77511f21708d3741a3fb799ac  lab/lf3-c3/access-c4.tar.gz' | sha256sum -c | tee "$E/source-integrity.log"
mkdir "$D/source"; tar -xzf lab/lf3-c3/access-c4.tar.gz -C "$D/source"
git -C "$D/source" init -q; git -C "$D/source" add -f apps/access
TREE=$(git -C "$D/source" write-tree); SUB=$(git -C "$D/source" rev-parse "$TREE:apps/access")
[[ "$SUB" == 1879d52a21a08cd67d2829cf97aded114c91b22c ]];echo "Access subtree $SUB PASS; local candidate af21a29e16d2d2ad25c7063715ddc7d334f82c88" | tee -a "$E/source-integrity.log"
APP="$D/source/apps/access"; cd "$APP"
npm ci --no-audit --no-fund > "$E/npm-install.log" 2>&1
NEXT_TELEMETRY_DISABLED=1 npm run build > "$E/build.log" 2>&1
npx playwright install chromium > "$E/browser-install.log" 2>&1
# Private runner-only DNS names, trusted CA; no browser policy override or certificate bypass.
echo '127.0.0.1 access.lf3c3.test idp.lf3c3.test' | sudo tee -a /etc/hosts >/dev/null
export NO_PROXY="${NO_PROXY:-},access.lf3c3.test,idp.lf3c3.test,127.0.0.1" no_proxy="${no_proxy:-},access.lf3c3.test,idp.lf3c3.test,127.0.0.1"
export ACCESS_ORIGIN=https://access.lf3c3.test:8444 ACCESS_OIDC_ISSUER=https://idp.lf3c3.test:8443/realms/trama-lab ACCESS_OIDC_CLIENT_ID=trama-lab
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=LF3C3 ephemeral CA' -keyout "$D/ca.key" -out "$D/ca.crt" >/dev/null 2>&1
openssl req -new -newkey rsa:2048 -nodes -subj '/CN=access.lf3c3.test' -keyout "$D/server.key" -out "$D/server.csr" >/dev/null 2>&1
printf 'subjectAltName=DNS:access.lf3c3.test,DNS:idp.lf3c3.test\nextendedKeyUsage=serverAuth\n' > "$D/leaf.ext"
openssl x509 -req -in "$D/server.csr" -CA "$D/ca.crt" -CAkey "$D/ca.key" -CAcreateserial -days 1 -extfile "$D/leaf.ext" -out "$D/server.crt" >/dev/null 2>&1
sudo cp "$D/ca.crt" /usr/local/share/ca-certificates/lf3c3-lab.crt; sudo update-ca-certificates >/dev/null 2>&1
if ! command -v certutil >/dev/null; then sudo apt-get update -qq >/dev/null && sudo apt-get install -y -qq libnss3-tools >/dev/null; fi
mkdir -p "$HOME/.pki/nssdb"; if [[ ! -f "$HOME/.pki/nssdb/cert9.db" ]];then certutil -N --empty-password -d "sql:$HOME/.pki/nssdb";fi
certutil -A -d "sql:$HOME/.pki/nssdb" -n 'LF3C3 ephemeral CA' -t 'C,,' -i "$D/ca.crt"
export NODE_EXTRA_CA_CERTS="$D/ca.crt" LF3C3_CERT="$D/server.crt" LF3C3_KEY="$D/server.key" LF3C3_FAULT="$D/drop-notification" LF3C3_RECEIPT="$D/backchannel.log"
mkdir "$D/pgdata" "$D/pgsocket"; sudo chown postgres:postgres "$D/pgdata"; sudo chmod 700 "$D/pgdata"; sudo chown "postgres:$RUNNER_GROUP" "$D/pgsocket"; sudo chmod 2770 "$D/pgsocket"
pg initdb -D "$D/pgdata" -A peer --no-locale -E UTF8 > "$E/pg-init.log" 2>&1
sudo tee "$D/pgdata/pg_hba.conf" >/dev/null <<HBA
local all postgres peer
local access_lf3c3 lf3c_runtime peer map=lf3c3
local all all reject
host keycloak_lf3c3 kc_lf3c3 127.0.0.1/32 scram-sha-256
host all all 127.0.0.1/32 reject
HBA
printf 'lf3c3 %s lf3c_runtime\n' "$RUNNER_NAME" | sudo tee "$D/pgdata/pg_ident.conf" >/dev/null
pg pg_ctl -D "$D/pgdata" -l "$D/pgdata/server.log" -o "-h 127.0.0.1 -k $D/pgsocket -p $PGPORT -c unix_socket_permissions=0770" -w start >/dev/null; PG_STARTED=1
pg psql -X -At -d postgres -c 'show server_version;' | tee "$E/postgres-version.txt"
DBPASS=$(openssl rand -hex 32); export LAB_PASS=$(openssl rand -hex 24) LAB_ADMIN_PASS=$(openssl rand -hex 24)
export LAB_USER_ID=17c9c8bd-1885-41e1-9e03-64ace7723551
pg psql -X -v ON_ERROR_STOP=1 -d postgres > "$E/pg-roles.log" <<SQL
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN; CREATE ROLE lf3c_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
CREATE ROLE kc_lf3c3 LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT PASSWORD '$DBPASS';
CREATE DATABASE keycloak_lf3c3 OWNER kc_lf3c3;
REVOKE CONNECT ON DATABASE keycloak_lf3c3 FROM PUBLIC;
GRANT CONNECT ON DATABASE keycloak_lf3c3 TO kc_lf3c3;
SQL
pg createdb access_lf3c3
for f in "$APP/supabase/migrations/"*.sql;do pg psql -X -v ON_ERROR_STOP=1 -d access_lf3c3 -f "$f" >> "$E/migration.log" 2>&1;done
pg psql -X -v ON_ERROR_STOP=1 -d access_lf3c3 >> "$E/pg-roles.log" <<SQL
REVOKE CONNECT ON DATABASE access_lf3c3 FROM PUBLIC;
GRANT CONNECT ON DATABASE access_lf3c3 TO lf3c_runtime;
GRANT USAGE ON SCHEMA public TO lf3c_runtime;
GRANT EXECUTE ON FUNCTION public.access_find_alias_by_email(text),public.access_find_alias_by_external_identity(text,text),public.access_get_alias(text),public.access_get_principal(text),public.access_list_active_contexts(text),public.access_list_entitlements(text,text,timestamptz),public.access_session_create(text,text,text,text,text,text,timestamptz,timestamptz,timestamptz,text,timestamptz),public.access_session_find(text),public.access_session_revoke(text,timestamptz),public.access_rate_limit_consume(text,text,integer,integer),public.access_oidc_transaction_create(text,text,text,text),public.access_oidc_transaction_consume(text,text),public.access_oidc_session_create(text,text,text,text,text,text,timestamptz,timestamptz,timestamptz,text,timestamptz,text),public.access_oidc_session_revoke(text,text) TO lf3c_runtime;
INSERT INTO trama_access_private.principals VALUES ('lab-p','ACTIVE');
INSERT INTO trama_access_private.login_aliases VALUES ('lab-a','lab-p','EMAIL','pilot@example.test','ACTIVE','$ACCESS_OIDC_ISSUER','$LAB_USER_ID',true);
INSERT INTO trama_access_private.institutional_contexts VALUES ('lab-c','lab-p','INSTITUTION','synthetic-lab','ACTIVE');
INSERT INTO trama_access_private.application_entitlements VALUES ('lab-e','lab-p','lab-c','DOCENTE_OS','USE','ACTIVE','2026-01-01',NULL);
SQL
# Recover only pinned upstream package; no actual user credentials or external database.
curl --fail --location --retry 2 --max-time 240 -sS -o "$D/keycloak.tar.gz" https://github.com/keycloak/keycloak/releases/download/26.8.2/keycloak-26.8.2.tar.gz
echo "dd124787283918bc597628887168333465ee2a811a389e0003569e52be7e487f  $D/keycloak.tar.gz" | sha256sum -c | sed "s|$D/||" > "$E/keycloak-integrity.log"
tar -xzf "$D/keycloak.tar.gz" -C "$D"; KC="$D/keycloak-26.8.2"; mkdir -p "$KC/data/import"
python3 - "$KC/data/import/realm.json" <<'PY'
import json,os,sys
r=dict(realm='trama-lab',enabled=True,sslRequired='all',registrationAllowed=False,resetPasswordAllowed=False,bruteForceProtected=True,clients=[dict(clientId='trama-lab',enabled=True,protocol='openid-connect',publicClient=True,standardFlowEnabled=True,implicitFlowEnabled=False,directAccessGrantsEnabled=False,serviceAccountsEnabled=False,redirectUris=[os.environ['ACCESS_ORIGIN']+'/auth/oidc/callback'],attributes={'pkce.code.challenge.method':'S256','post.logout.redirect.uris':os.environ['ACCESS_ORIGIN']+'/','backchannel.logout.url':os.environ['ACCESS_ORIGIN']+'/auth/oidc/backchannel-logout','backchannel.logout.session.required':'true','backchannel.logout.revoke.offline.tokens':'false'})],users=[dict(id=os.environ['LAB_USER_ID'],username='lab-pilot',email='pilot@example.test',firstName='Synthetic',lastName='Pilot',emailVerified=True,enabled=True,requiredActions=[],credentials=[dict(type='password',value=os.environ['LAB_PASS'],temporary=False)])])
with open(sys.argv[1],'w') as f:json.dump(r,f)
PY
export NODE_ENV=production ACCESS_PROVIDER_KIND=oidc ACCESS_STORE_KIND=postgres ACCESS_LOCAL_POSTGRES_SOCKET="$PGHOST" ACCESS_LOCAL_POSTGRES_PORT="$PGPORT" ACCESS_LOCAL_POSTGRES_DATABASE=access_lf3c3 ACCESS_LOCAL_POSTGRES_ROLE="$PGROLE"
cp "$ROOT/lab/lf3-c3/server.mjs" "$APP/lf3c3-server.mjs"; cp "$ROOT/lab/lf3-c3/browser.mjs" "$APP/lf3c3-browser.mjs"
setsid env KC_BOOTSTRAP_ADMIN_USERNAME=lab-admin KC_BOOTSTRAP_ADMIN_PASSWORD="$LAB_ADMIN_PASS" KC_DB_PASSWORD="$DBPASS" JAVA_OPTS_APPEND='-Xms128m -Xmx768m' "$KC/bin/kc.sh" start --cache=local --import-realm --db=postgres --db-url="jdbc:postgresql://127.0.0.1:$PGPORT/keycloak_lf3c3" --db-username=kc_lf3c3 --http-host=127.0.0.1 --http-enabled=false --https-port=8443 --https-certificate-file="$D/server.crt" --https-certificate-key-file="$D/server.key" --hostname=https://idp.lf3c3.test:8443 --hostname-strict=true --truststore-paths="$D/ca.crt" > "$D/kc.log" 2>&1 & KCPID=$!
READY=0; for i in $(seq 1 120);do if curl --cacert "$D/ca.crt" -fsS --max-time 2 "$ACCESS_OIDC_ISSUER/.well-known/openid-configuration" >/dev/null 2>&1;then READY=1;break;fi; kill -0 "$KCPID" 2>/dev/null || break;sleep 1;done
if [[ "$READY" != 1 ]];then echo 'Keycloak HTTPS initialization failed (sensitive server logs not exported)' | tee "$E/service-status.log";exit 1;fi
echo 'Keycloak HTTPS ready' | tee "$E/service-status.log"
setsid node "$APP/lf3c3-server.mjs" > "$D/access.log" 2>&1 & APPPID=$!
READY=0;for i in $(seq 1 40);do if curl --cacert "$D/ca.crt" -fsS --max-time 2 "$ACCESS_ORIGIN/" >/dev/null 2>&1;then READY=1;break;fi;kill -0 "$APPPID" 2>/dev/null || break;sleep 1;done
if [[ "$READY" != 1 ]];then echo 'Access HTTPS initialization failed (sensitive server logs not exported)' | tee -a "$E/service-status.log";exit 1;fi
echo 'Access Next.js HTTPS ready' | tee -a "$E/service-status.log"
# Count-only, no tokens or credentials in logs, screenshots or artifacts.
set +e
node "$APP/lf3c3-browser.mjs" | tee "$E/browser.log"; RESULT=${PIPESTATUS[0]}
set -e
printf '%s\n' "$RESULT" > "$E/browser-exit-code.txt"
if [[ -f "$LF3C3_RECEIPT" ]];then cp "$LF3C3_RECEIPT" "$E/backchannel-statuses.log";fi
pg psql -X -At -v ON_ERROR_STOP=1 -d access_lf3c3 -c "SELECT count(*) AS total,count(*) FILTER (WHERE revoked_at IS NOT NULL) AS revoked,count(*) FILTER (WHERE auth_method='OIDC_AUTH_CODE') AS oidc FROM trama_access_private.access_sessions;" > "$E/session-counts.txt"
exit "$RESULT"
