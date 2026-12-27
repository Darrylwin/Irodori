#!/bin/sh
# Deploys the API version declared by this checkout.
set -eu
cd "$(dirname "$0")"

API_VERSION=$(sed -nE 's/^ *"version": *"([^"]+)".*/\1/p' ../apps/api/package.json)
owner=$(git remote get-url origin | sed -nE 's#.*github\.com[:/]([^/]+)/.*#\1#p' | tr '[:upper:]' '[:lower:]')
if [ -z "$API_VERSION" ] || [ -z "$owner" ]; then
  echo "Cannot read the version or the repository owner" >&2
  exit 1
fi
IMAGE_PREFIX="ghcr.io/$owner"
export API_VERSION IMAGE_PREFIX

docker compose --env-file production.env -f compose.prod.yml pull
docker compose --env-file production.env -f compose.prod.yml up -d
