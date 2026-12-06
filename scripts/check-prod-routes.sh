#!/usr/bin/env bash
# Fails if the rendered prod overlay still contains the placeholder host in any IngressRoute match.
# The overlay patches routes by index, so adding a route to the base without updating
# deploy/overlays/prod/kustomization.yaml leaves one route on swiftdrop.example.com.
set -euo pipefail
cd "$(dirname "$0")/.."
out="$(kubectl kustomize deploy/overlays/prod)"
if grep -n 'match: .*swiftdrop\.example\.com' <<<"$out"; then
  echo "ERROR: prod overlay renders IngressRoute routes with the placeholder host (see lines above)." >&2
  exit 1
fi
echo "OK: all IngressRoute routes use the production host."
