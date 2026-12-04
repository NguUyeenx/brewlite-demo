#!/usr/bin/env bash
# Ubuntu Server deployment script for BrewLite (Docker Compose + Caddy + optional Cloudflare Tunnel).
# Usage:
#   bash scripts/deploy-production.sh            # Build, backup DB, migrate, seed, start web+api+caddy
#   bash scripts/deploy-production.sh --tunnel   # Also start ephemeral Cloudflare Tunnel HTTPS container
set -Eeuo pipefail

cd "$(dirname "$0")/.."

if [[ ! -f .env ]]; then
  printf '[deploy] Missing .env in %s. Copy docs/production.env.example to .env first.\n' "$(pwd)" >&2
  exit 2
fi

ENABLE_TUNNEL=0
for arg in "$@"; do
  case "$arg" in
    --tunnel) ENABLE_TUNNEL=1 ;;
    *)
      printf '[deploy] Unknown option: %s\n' "$arg" >&2
      exit 2
      ;;
  esac
done

read_env_value() {
  local key="$1"
  local default_val="${2:-}"
  local line
  if line=$(grep -m1 "^${key}=" .env 2>/dev/null); then
    printf '%s' "${line#*=}" | tr -d '\r'
  else
    printf '%s' "$default_val"
  fi
}

HTTP_PORT="$(read_env_value HTTP_PORT 80)"
RELEASE_TAG="${RELEASE_TAG:-$(git rev-parse --short HEAD 2>/dev/null || date -u +%Y%m%d%H%M%S)}"
compose=(docker compose --env-file .env -f docker-compose.prod.yml)

previous_tag=''
if [[ -s .release-tag ]]; then
  previous_tag=$(tr -d '\r\n' < .release-tag)
fi
release_activated=0

smoke_check() {
  local base_url="http://127.0.0.1:${HTTP_PORT}"
  curl --fail --silent --show-error --retry 10 --retry-connrefused --retry-delay 2 "${base_url}/api/health" > /dev/null
  curl --fail --silent --show-error --retry 10 --retry-connrefused --retry-delay 2 "${base_url}/api/products" > /dev/null
  curl --fail --silent --show-error --retry 10 --retry-connrefused --retry-delay 2 "${base_url}/" > /dev/null
}

on_error() {
  local exit_code=$?
  trap - ERR
  if (( release_activated )); then
    if [[ -n "$previous_tag" && "$previous_tag" != "$RELEASE_TAG" ]]; then
      printf '[deploy] Release %s failed; rolling back to %s.\n' "$RELEASE_TAG" "$previous_tag" >&2
      if ! RELEASE_TAG="$previous_tag" "${compose[@]}" up -d --no-build --wait --wait-timeout 180 api web proxy; then
        printf '[deploy] Rollback failed; inspect docker compose logs.\n' >&2
      elif ! smoke_check; then
        printf '[deploy] Previous containers started, but smoke checks failed.\n' >&2
      fi
    else
      printf '[deploy] Initial release failed; stopping application containers.\n' >&2
      "${compose[@]}" stop api web proxy || true
    fi
  else
    printf '[deploy] Aborted before rollout; running release left untouched.\n' >&2
  fi
  exit "$exit_code"
}
trap on_error ERR

printf '[deploy] Building images for release tag %s.\n' "$RELEASE_TAG"
RELEASE_TAG="$RELEASE_TAG" "${compose[@]}" build api web proxy

printf '[deploy] Starting PostgreSQL and waiting for healthy status.\n'
"${compose[@]}" up -d --wait --wait-timeout 120 db

install -d -m 700 backups
umask 077
backup_file="backups/pre-migration-${RELEASE_TAG}-$(date -u +%Y%m%dT%H%M%SZ).dump"
printf '[deploy] Backing up PostgreSQL to %s.\n' "$backup_file"
"${compose[@]}" exec -T db sh -c 'pg_dump --format=custom --no-owner --no-acl --username="$POSTGRES_USER" "$POSTGRES_DB"' > "$backup_file"
if [[ ! -s "$backup_file" ]]; then
  printf '[deploy] Database dump is empty; refusing to migrate.\n' >&2
  exit 1
fi

printf '[deploy] Running TypeORM migrations.\n'
RELEASE_TAG="$RELEASE_TAG" "${compose[@]}" run --rm --no-deps migrate

printf '[deploy] Running idempotent catalog/demo seed.\n'
RELEASE_TAG="$RELEASE_TAG" "${compose[@]}" run --rm --no-deps seed

release_activated=1
printf '[deploy] Starting api, web, and Caddy proxy.\n'
RELEASE_TAG="$RELEASE_TAG" "${compose[@]}" up -d --no-build --wait --wait-timeout 180 api web proxy

printf '[deploy] Running HTTP smoke checks on 127.0.0.1:%s.\n' "$HTTP_PORT"
smoke_check

if (( ENABLE_TUNNEL )); then
  printf '[deploy] Starting Cloudflare Tunnel container.\n'
  RELEASE_TAG="$RELEASE_TAG" "${compose[@]}" --profile tunnel up -d tunnel
  printf '[deploy] Run "docker compose -f docker-compose.prod.yml logs -f tunnel" to read your https://*.trycloudflare.com URL.\n'
fi

if [[ -n "$previous_tag" && "$previous_tag" != "$RELEASE_TAG" ]]; then
  printf '%s\n' "$previous_tag" > .previous-release-tag.tmp
  mv .previous-release-tag.tmp .previous-release-tag
fi
printf '%s\n' "$RELEASE_TAG" > .release-tag.tmp
mv .release-tag.tmp .release-tag
printf '[deploy] Release %s is healthy.\n' "$RELEASE_TAG"
