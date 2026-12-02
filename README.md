# Lakehouse

Local data lakehouse: Apache Polaris (catalog) + RustFS (S3 object store) + Postgres (Polaris
metastore). Polaris runs a local build of the `icechunk-table-entity` branch in `~/repo/polaris`.

| Service | Address |
| --- | --- |
| Polaris catalog and management API | http://localhost:8181 |
| Polaris health | http://localhost:8182/q/health |
| RustFS S3 API | http://localhost:9000 |
| RustFS web console | http://localhost:9001 |

Data lives in `/data1/lakehouse`. Settings and generated dev secrets live in `.env` (not committed).

## Everyday use

```bash
docker compose up -d                  # start
docker compose ps                     # status
docker compose logs -f polaris        # follow Polaris logs
docker compose stop                   # stop, keep data
marimo edit --sandbox notebook.py     # open the tour notebook
```

## First-time setup

```bash
./init.sh                 # data directories + .env
docker compose up -d
uv run bootstrap.py       # bucket, catalog "lakehouse", namespace "demo"
```

## Rebuild Polaris after changing the branch

The build needs a full Java 21 JDK. The system `java` is a newer runtime without a compiler.

```bash
export JAVA_HOME=$HOME/.jdk/jdk-21.0.8 PATH=$HOME/.jdk/jdk-21.0.8/bin:$PATH
make -C ~/repo/polaris build-server build-admin
docker tag apache/polaris:latest lakehouse/polaris:local
docker tag apache/polaris-admin-tool:latest lakehouse/polaris-admin-tool:local
docker compose up -d      # recreates the containers whose image changed
```

## Kubernetes (kind)

`k8s/` runs the same stack on a local kind cluster named `lakehouse`: Postgres, RustFS and Polaris
installed from the Helm chart in `~/repo/polaris/helm/polaris`. Polaris is built from the
`icechunk-generic-table` branch, where an Icechunk repository is a Generic Table of the format
`icechunk`. Stop the Compose stack first (`docker compose stop`); both use ports 8181 and 8182.

| Service | Address |
| --- | --- |
| Explorer web app (`web/`, with `inspector/`) | http://localhost:3000 |
| Polaris catalog and management API | http://localhost:8181 |
| Polaris health | http://localhost:8182/q/health |
| RustFS S3 API | http://localhost:9100 |
| RustFS web console | http://localhost:9101/rustfs/console/ |

Data lives in `/data1/lakehouse-k8s`. The cluster has its own kubeconfig, `k8s/kubeconfig`, so the
default `kubectl` context is not changed. `k8s/.env` is `.env` with the RustFS port of this
deployment.

```bash
# Build and tag the images (needs the Java 21 JDK, see below).
make -C ~/repo/polaris build-server build-admin
docker tag apache/polaris:latest lakehouse/polaris:generic-table
docker tag apache/polaris-admin-tool:latest lakehouse/polaris-admin-tool:generic-table

k8s/up.sh                                        # cluster, images, Postgres, RustFS, Polaris
LAKEHOUSE_ENV=k8s/.env uv run bootstrap.py       # bucket, catalog "lakehouse", namespace "demo"
uv run k8s/smoke.py                              # end-to-end check; set the variables in its header first

KUBECONFIG=k8s/kubeconfig kubectl -n lakehouse get pods
KUBECONFIG=k8s/kubeconfig kubectl -n lakehouse logs deploy/polaris -f
k8s/down.sh                                      # delete the cluster, keep the data
```

After rebuilding the images, run `k8s/up.sh` again and restart Polaris:
`KUBECONFIG=k8s/kubeconfig kubectl -n lakehouse rollout restart deploy/polaris`.

## Start over with empty data

```bash
docker compose down
rm -rf /data1/lakehouse/postgres /data1/lakehouse/rustfs
./init.sh && docker compose up -d && uv run bootstrap.py
```
