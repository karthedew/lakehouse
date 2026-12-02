#!/usr/bin/env bash
# One-time setup: data directories and a private .env with generated dev secrets.
set -euo pipefail
cd "$(dirname "$(realpath "${BASH_SOURCE[0]}")")"
data="${LAKEHOUSE_DATA:-/data1/lakehouse}"

mkdir -p "$data/postgres" "$data/rustfs"
chmod 700 "$data/postgres"

if [[ -e .env ]]; then
  echo ".env already exists; leaving secrets unchanged."
else
  umask 077
  cat > .env <<ENV
LAKEHOUSE_DATA=$data
LAKEHOUSE_UID=$(id -u)
LAKEHOUSE_GID=$(id -g)
POLARIS_SERVER_IMAGE=lakehouse/polaris:local
POLARIS_ADMIN_IMAGE=lakehouse/polaris-admin-tool:local
POLARIS_URL=http://localhost:8181
POLARIS_REALM=POLARIS
POLARIS_ROOT_CLIENT_ID=root
POLARIS_ROOT_CLIENT_SECRET=$(openssl rand -hex 32)
POSTGRES_PASSWORD=$(openssl rand -hex 32)
S3_ENDPOINT=http://localhost:9000
S3_INTERNAL_ENDPOINT=http://rustfs:9000
S3_REGION=us-east-1
S3_BUCKET=lakehouse
RUSTFS_ACCESS_KEY=lakehouse$(openssl rand -hex 8)
RUSTFS_SECRET_KEY=$(openssl rand -hex 32)
CATALOG=lakehouse
NAMESPACE=demo
ENV
  echo "Wrote .env (mode 600). Secret values are not printed."
fi
echo "Data directory: $data"
