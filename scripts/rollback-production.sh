#!/usr/bin/env bash
# Ubuntu Server rollback script: restores the previously tagged local Docker images without reverting DB migrations.
set -Eeuo pipefail

cd "$(dirname "$0")/.."

if [[ ! -s .previous-release-tag ]]; then
  printf '[rollback] No previous successful release tag recorded in .previous-release-tag.\n' >&2
  exit 1
fi

previous_tag=$(tr -d '\r\n' < .previous-release-tag)
compose=(docker compose --env-file .env -f docker-compose.prod.yml)

printf '[rollback] Restoring release %s (no rebuild, no schema revert).\n' "$previous_tag"
RELEASE_TAG="$previous_tag" "${compose[@]}" up -d --no-build --wait --wait-timeout 180 api web proxy

printf '%s\n' "$previous_tag" > .release-tag.tmp
mv .release-tag.tmp .release-tag
printf '[rollback] Release %s is active.\n' "$previous_tag"
