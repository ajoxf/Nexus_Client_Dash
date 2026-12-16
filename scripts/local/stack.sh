#!/usr/bin/env bash
# LOCAL DEVELOPMENT / TEST ONLY.
# Usage: scripts/local/stack.sh reset   -> drop + recreate the local DB, start auth + API, apply migrations
#        scripts/local/stack.sh migrate -> apply migrations to the existing local DB
#        scripts/local/stack.sh stop
# Needs: local Postgres on 127.0.0.1:5432 (superuser access via `sudo -u postgres` or PG* env), Docker.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
node scripts/local/gen-env.mjs
set -a; source .env.local; set +a
PSQL_SU=(psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U postgres)
export PGPASSWORD="${LOCAL_PG_SUPERUSER_PASSWORD:-postgres}"

migrate() {
  # Local bookkeeping of applied migrations (hosted Supabase keeps its own history).
  "${PSQL_SU[@]}" -d "$LOCAL_DB_NAME" -c "create schema if not exists local_meta; create table if not exists local_meta.applied (name text primary key, at timestamptz default now())" >/dev/null 2>&1
  for f in supabase/migrations/*.sql; do
    name="$(basename "$f")"
    done_already=$("${PSQL_SU[@]}" -At -d "$LOCAL_DB_NAME" -c "select 1 from local_meta.applied where name = '$name'")
    [ "$done_already" = "1" ] && continue
    "${PSQL_SU[@]}" -d "$LOCAL_DB_NAME" -1 -f "$f" >/dev/null
    "${PSQL_SU[@]}" -d "$LOCAL_DB_NAME" -c "insert into local_meta.applied (name) values ('$name')" >/dev/null
    echo "applied $name"
  done
  "${PSQL_SU[@]}" -d "$LOCAL_DB_NAME" -c "notify pgrst, 'reload schema'" >/dev/null || true
}

stop() {
  docker rm -f nexus-gotrue nexus-postgrest nexus-mailpit >/dev/null 2>&1 || true
  pkill -f "postgrest$" 2>/dev/null || true
  pkill -f scripts/local/gateway.mjs >/dev/null 2>&1 || true
}

case "${1:-}" in
  stop) stop ;;
  migrate) migrate ;;
  reset)
    stop
    "${PSQL_SU[@]}" -d postgres -c "drop database if exists $LOCAL_DB_NAME with (force)" >/dev/null
    for r in authenticator supabase_auth_admin service_role authenticated anon; do
      "${PSQL_SU[@]}" -d postgres -c "drop owned by $r cascade" >/dev/null 2>&1 || true
      "${PSQL_SU[@]}" -d postgres -c "drop role if exists $r" >/dev/null 2>&1 || true
    done
    "${PSQL_SU[@]}" -d postgres -v authenticator_pw="$LOCAL_AUTHENTICATOR_PASSWORD" \
      -v auth_admin_pw="$LOCAL_AUTH_ADMIN_PASSWORD" -f scripts/local/bootstrap-roles.sql >/dev/null
    "${PSQL_SU[@]}" -d postgres -c "create database $LOCAL_DB_NAME" >/dev/null
    "${PSQL_SU[@]}" -d "$LOCAL_DB_NAME" -f scripts/local/bootstrap-db.sql >/dev/null

    # Local mail catcher: emails are captured at http://127.0.0.1:54324, never sent.
    docker run -d --name nexus-mailpit --network host \
      -e MP_SMTP_BIND_ADDR=127.0.0.1:54325 -e MP_UI_BIND_ADDR=127.0.0.1:54324 axllent/mailpit:v1.31.3 >/dev/null
    docker run -d --name nexus-gotrue --network host \
      -e GOTRUE_API_HOST=127.0.0.1 -e PORT=9999 \
      -e API_EXTERNAL_URL="$NEXT_PUBLIC_SUPABASE_URL/auth/v1" \
      -e GOTRUE_SITE_URL=http://127.0.0.1:3000 \
      -e GOTRUE_DB_DRIVER=postgres \
      -e GOTRUE_DB_DATABASE_URL="postgres://supabase_auth_admin:$LOCAL_AUTH_ADMIN_PASSWORD@127.0.0.1:5432/$LOCAL_DB_NAME?search_path=auth" \
      -e GOTRUE_JWT_SECRET="$LOCAL_JWT_SECRET" -e GOTRUE_JWT_EXP=3600 -e GOTRUE_JWT_AUD=authenticated \
      -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated -e GOTRUE_JWT_ADMIN_ROLES=service_role \
      -e GOTRUE_DISABLE_SIGNUP=true -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_MAILER_AUTOCONFIRM=true \
      -e GOTRUE_PASSWORD_MIN_LENGTH=12 \
      -e GOTRUE_MFA_TOTP_ENROLL_ENABLED=true -e GOTRUE_MFA_TOTP_VERIFY_ENABLED=true \
      -e GOTRUE_MFA_MAX_ENROLLED_FACTORS=10 \
      -e GOTRUE_SMTP_HOST=127.0.0.1 -e GOTRUE_SMTP_PORT=54325 -e GOTRUE_SMTP_ADMIN_EMAIL=no-reply@nexus.local \
      -e GOTRUE_SMTP_SENDER_NAME="Nordstar Access" \
      -e GOTRUE_MAILER_URLPATHS_INVITE=/auth/v1/verify -e GOTRUE_MAILER_URLPATHS_RECOVERY=/auth/v1/verify \
      -e GOTRUE_MAILER_TEMPLATES_INVITE=http://127.0.0.1:54321/templates/invite.html \
      -e GOTRUE_MAILER_TEMPLATES_RECOVERY=http://127.0.0.1:54321/templates/recovery.html \
      -e GOTRUE_MAILER_SUBJECTS_INVITE="You have been invited to Nordstar Access" \
      -e GOTRUE_MAILER_SUBJECTS_RECOVERY="Reset your Nordstar Access password" \
      -e GOTRUE_URI_ALLOW_LIST="http://127.0.0.1:3000/**" \
      supabase/gotrue:v2.199.0 >/dev/null
    for i in $(seq 1 60); do
      curl -sf http://127.0.0.1:9999/health >/dev/null && break
      sleep 1
    done
    curl -sf http://127.0.0.1:9999/health >/dev/null || { docker logs nexus-gotrue 2>&1 | tail -20; exit 1; }
    echo "auth server up"
    migrate
    export PGRST_DB_URI="postgres://authenticator:$LOCAL_AUTHENTICATOR_PASSWORD@127.0.0.1:5432/$LOCAL_DB_NAME" \
      PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon PGRST_JWT_SECRET="$LOCAL_JWT_SECRET" \
      PGRST_SERVER_PORT=54331 PGRST_SERVER_HOST=127.0.0.1 PGRST_DB_USE_LEGACY_GUCS=false
    if [ -n "${POSTGREST_BIN:-}" ]; then
      # Same PostgREST version as a single binary (GitHub release), for when the image cannot be pulled.
      (nohup "$POSTGREST_BIN" >/tmp/nexus-postgrest.log 2>&1 &)
    else
      docker run -d --name nexus-postgrest --network host \
        -e PGRST_DB_URI -e PGRST_DB_SCHEMAS -e PGRST_DB_ANON_ROLE -e PGRST_JWT_SECRET \
        -e PGRST_SERVER_PORT -e PGRST_SERVER_HOST -e PGRST_DB_USE_LEGACY_GUCS \
        postgrest/postgrest:v16.7 >/dev/null
    fi
    (nohup node scripts/local/gateway.mjs >/tmp/nexus-gateway.log 2>&1 &)
    sleep 2
    curl -s -o /dev/null -w "gateway rest status %{http_code}\n" "$NEXT_PUBLIC_SUPABASE_URL/rest/v1/" -H "apikey: $NEXT_PUBLIC_SUPABASE_ANON_KEY"
    ;;
  *) echo "usage: $0 reset|migrate|stop"; exit 2 ;;
esac
