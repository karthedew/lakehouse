#!/usr/bin/env bash
# Delete the kind cluster. Data under /data1/lakehouse-k8s is kept.
set -euo pipefail
here="$(dirname "$(realpath "${BASH_SOURCE[0]}")")"
kind delete cluster --name lakehouse --kubeconfig "$here/kubeconfig"
