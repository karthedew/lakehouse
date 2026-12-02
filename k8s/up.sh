#!/usr/bin/env bash
# Bring up the lakehouse on a local kind cluster: Postgres, RustFS and Polaris (Helm chart).
# Uses its own kubeconfig, so your default kubectl context is left alone. Safe to re-run.
#
# Usage: k8s/up.sh            then: KUBECONFIG=k8s/kubeconfig kubectl -n lakehouse get pods
set -euo pipefail
here="$(dirname "$(realpath "${BASH_SOURCE[0]}")")"
cd "$here"
set -a; . ../.env; set +a

cluster=lakehouse
data="${LAKEHOUSE_K8S_DATA:-/data1/lakehouse-k8s}"
server_image="${K8S_POLARIS_SERVER_IMAGE:-lakehouse/polaris:generic-table}"
admin_image="${K8S_POLARIS_ADMIN_IMAGE:-lakehouse/polaris-admin-tool:generic-table}"
chart="${POLARIS_CHART:-$HOME/repo/polaris/helm/polaris}"
web_image=lakehouse/web:local
inspector_image=lakehouse/inspector:local
# Catalogs the explorer offers to principals that may not list catalogs.
explorer_catalogs="${EXPLORER_CATALOGS:-lakehouse,noaa}"
# Organizations: each is a Polaris realm with its own principals, roles and catalogs. The first
# is the default realm. Set LAKEHOUSE_REALMS in ../.env, comma-separated.
realms="${LAKEHOUSE_REALMS:-POLARIS}"
export KUBECONFIG="$here/kubeconfig"

mkdir -p "$data/postgres" "$data/rustfs"
chmod 700 "$data/postgres"

if ! kind get clusters 2>/dev/null | grep -qx "$cluster"; then
  sed "s|HOST_DATA|$data|" kind-config.yaml | kind create cluster --config - --kubeconfig "$KUBECONFIG"
fi
chmod 600 "$KUBECONFIG"

docker build -q -t "$web_image" -f ../web/Containerfile ../web
docker build -q -t "$inspector_image" -f ../inspector/Containerfile ../inspector
kind load docker-image --name "$cluster" "$server_image" "$admin_image" "$web_image" "$inspector_image"

kubectl create namespace lakehouse --dry-run=client -o yaml | kubectl apply -f -
kubectl -n lakehouse create secret generic lakehouse --dry-run=client -o yaml \
  --from-literal=postgres-password="$POSTGRES_PASSWORD" \
  --from-literal=rustfs-access-key="$RUSTFS_ACCESS_KEY" \
  --from-literal=rustfs-secret-key="$RUSTFS_SECRET_KEY" \
  --from-literal=root-client-id="$POLARIS_ROOT_CLIENT_ID" \
  --from-literal=root-client-secret="$POLARIS_ROOT_CLIENT_SECRET" | kubectl apply -f -
kubectl -n lakehouse create secret generic polaris-persistence --dry-run=client -o yaml \
  --from-literal=username=postgres \
  --from-literal=password="$POSTGRES_PASSWORD" \
  --from-literal=jdbcUrl="jdbc:postgresql://postgres:5432/POLARIS" | kubectl apply -f -

sed -e "s|RUN_AS_UID|$(id -u)|g" -e "s|RUN_AS_GID|$(id -g)|g" -e "s|S3_REGION|$S3_REGION|g" infra.yaml \
  | kubectl apply -f -
kubectl -n lakehouse rollout status deployment/postgres deployment/rustfs --timeout=180s

kubectl -n lakehouse delete job polaris-bootstrap --ignore-not-found
bootstrap_args=""
for realm in ${realms//,/ }; do
  bootstrap_args+="            - --realm=$realm\n            - --credential=$realm,\$(ROOT_CLIENT_ID),\$(ROOT_CLIENT_SECRET)\n"
done
sed "s|ADMIN_IMAGE|$admin_image|" bootstrap-job.yaml \
  | awk -v args="$bootstrap_args" '$0 == "BOOTSTRAP_ARGS" { printf "%s", args; next } { print }' \
  | kubectl apply -f -
kubectl -n lakehouse wait --for=condition=complete job/polaris-bootstrap --timeout=180s

helm upgrade --install polaris "$chart" -n lakehouse -f polaris-values.yaml \
  --set image.repository="${server_image%:*}" --set image.tag="${server_image##*:}" \
  --set "realmContext.realms={$realms}" \
  --set-string "extraEnv[0].name=AWS_REGION" --set-string "extraEnv[0].value=$S3_REGION" \
  --wait --timeout 300s

sed -e "s|WEB_IMAGE|$web_image|" -e "s|INSPECTOR_IMAGE|$inspector_image|" -e "s|EXPLORER_CATALOG_LIST|$explorer_catalogs|" -e "s|EXPLORER_REALM_LIST|$realms|" explorer.yaml \
  | kubectl apply -f -
# The image tag does not change between builds, so restart to pick up a rebuilt image.
kubectl -n lakehouse rollout restart deployment/web deployment/inspector
kubectl -n lakehouse rollout status deployment/web deployment/inspector --timeout=180s

# Client settings for this deployment: the same as ../.env, but RustFS is on host port 9100
# (9000 is commonly taken by other services).
umask 077
sed -e 's|^S3_ENDPOINT=.*|S3_ENDPOINT=http://localhost:9100|' ../.env > .env

echo "Explorer: http://localhost:3000   Polaris: http://localhost:8181   RustFS: http://localhost:9100 (console: http://localhost:9101/rustfs/console/)"
echo "Next: LAKEHOUSE_ENV=k8s/.env uv run bootstrap.py   (bucket, catalog, namespace)"
