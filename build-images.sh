#!/usr/bin/env bash
# Build every local image of the stack: Polaris server, Polaris admin tool, explorer, inspector.
# Only Docker (with buildx) is needed; Polaris is compiled inside a container.
#
# POLARIS_SRC is the Polaris source: a local checkout (default ~/repo/polaris) or a git URL such
# as https://github.com/<owner>/polaris.git#<branch>. The first Polaris build downloads its
# dependencies and takes a while; later builds reuse the cache.
set -euo pipefail
cd "$(dirname "$(realpath "${BASH_SOURCE[0]}")")"

polaris_src="${POLARIS_SRC:-$HOME/repo/polaris}"
server_image="${K8S_POLARIS_SERVER_IMAGE:-lakehouse/polaris:generic-table}"
admin_image="${K8S_POLARIS_ADMIN_IMAGE:-lakehouse/polaris-admin-tool:generic-table}"

for target in server admin; do
  image_var="${target}_image"
  docker buildx build --load -f polaris/Containerfile --build-context "polaris=$polaris_src" \
    --target "$target" -t "${!image_var}" polaris
done
docker build -t lakehouse/web:local -f web/Containerfile web
docker build -t lakehouse/inspector:local -f inspector/Containerfile inspector
echo "Built: $server_image $admin_image lakehouse/web:local lakehouse/inspector:local"
