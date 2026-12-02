# /// script
# requires-python = ">=3.12"
# dependencies = ["boto3>=1.40,<2", "icechunk>=1.1", "zarr>=3.1", "numpy>=2"]
# ///
"""End-to-end check of the Generic-Table-backed Icechunk extension against RustFS.

Uses its own catalog (`gt_smoke`) and bucket (`polaris-gt-smoke`) and removes both afterwards,
so the lakehouse catalog and its data are not touched.

Usage against the kind deployment, from ~/repo/lakehouse:

    set -a; . k8s/.env; set +a
    SMOKE_ENV=k8s/.env SMOKE_POLARIS_URL=$POLARIS_URL \
      SMOKE_CLIENT_ID=$POLARIS_ROOT_CLIENT_ID SMOKE_CLIENT_SECRET=$POLARIS_ROOT_CLIENT_SECRET \
      uv run k8s/smoke.py
"""

import json
import os
import sys
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

import boto3
import icechunk
import numpy as np
import zarr
from botocore.config import Config
from botocore.exceptions import ClientError

POLARIS = os.environ.get("SMOKE_POLARIS_URL", "http://localhost:8191")
REALM = "POLARIS"
CLIENT_ID, CLIENT_SECRET = os.environ["SMOKE_CLIENT_ID"], os.environ["SMOKE_CLIENT_SECRET"]
BUCKET, CATALOG, NS = "polaris-gt-smoke", "gt_smoke", "demo"
MGMT = "/api/management/v1"
REPOS = f"/api/catalog/polaris/v1/{CATALOG}/namespaces/{NS}/icechunk-repositories"
GENERIC = f"/api/catalog/polaris/v1/{CATALOG}/namespaces/{NS}/generic-tables"
DELEGATION = {"Polaris-Icechunk-Repository-Access-Delegation": "vended-credentials"}

env = dict(
    line.split("=", 1)
    for line in Path(os.environ.get("SMOKE_ENV", Path.home() / "repo/lakehouse/.env")).read_text().splitlines()
    if "=" in line
)
results = []


def check(name, ok, detail=""):
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}  {name}{'  -- ' + detail if detail else ''}")


class Api:
    def __init__(self):
        self.token = None
        form = urlencode({"grant_type": "client_credentials", "client_id": CLIENT_ID,
                          "client_secret": CLIENT_SECRET, "scope": "PRINCIPAL_ROLE:ALL"}).encode()
        self.token = self.send("POST", "/api/catalog/v1/oauth/tokens", form,
                               "application/x-www-form-urlencoded")[1]["access_token"]

    def send(self, method, path, data=None, content_type="application/json", headers=None):
        h = {"Polaris-Realm": REALM, "Accept": "application/json", "Content-Type": content_type}
        if self.token:
            h["Authorization"] = f"Bearer {self.token}"
        h.update(headers or {})
        try:
            with urlopen(Request(POLARIS + path, data=data, method=method, headers=h),
                         timeout=60) as r:
                body = r.read()
                return r.status, (json.loads(body) if body else {})
        except HTTPError as e:
            body = e.read().decode(errors="replace")
            try:
                return e.code, json.loads(body)
            except ValueError:
                return e.code, {"raw": body[:300]}

    def call(self, method, path, body=None, headers=None):
        data = json.dumps(body).encode() if body is not None else None
        return self.send(method, path, data, headers=headers)


def s3_client(access_key, secret_key, token=None, endpoint=None):
    return boto3.client(
        "s3", endpoint_url=endpoint or env["S3_ENDPOINT"], region_name=env["S3_REGION"],
        aws_access_key_id=access_key, aws_secret_access_key=secret_key, aws_session_token=token,
        config=Config(signature_version="s3v4", s3={"addressing_style": "path"}))


def storage(location, vended):
    parsed = urlsplit(location)
    return icechunk.s3_storage(
        bucket=parsed.netloc, prefix=parsed.path.strip("/") + "/",
        region=vended["client.region"], endpoint_url=vended["s3.endpoint"],
        allow_http=vended["s3.endpoint"].startswith("http://"), force_path_style=True,
        access_key_id=vended["s3.access-key-id"],
        secret_access_key=vended["s3.secret-access-key"],
        session_token=vended["s3.session-token"])


def main():
    admin_s3 = s3_client(env["RUSTFS_ACCESS_KEY"], env["RUSTFS_SECRET_KEY"])
    if BUCKET not in {b["Name"] for b in admin_s3.list_buckets()["Buckets"]}:
        admin_s3.create_bucket(Bucket=BUCKET)

    api = Api()
    root = f"s3://{BUCKET}/"
    status, body = api.call("POST", f"{MGMT}/catalogs", {"catalog": {
        "name": CATALOG, "type": "INTERNAL",
        "properties": {"default-base-location": root,
                       "polaris.config.allow.client-specified.table.location": "true",
                       "polaris.config.enable.credential.vending": "true"},
        "storageConfigInfo": {
            "storageType": "S3", "allowedLocations": [root],
            "endpoint": env["S3_ENDPOINT"], "endpointInternal": env["S3_INTERNAL_ENDPOINT"],
            "stsEndpoint": env["S3_INTERNAL_ENDPOINT"], "region": env["S3_REGION"],
            "pathStyleAccess": True, "kmsUnavailable": True, "stsUnavailable": False}}})
    check("create catalog", status in (201, 409), f"HTTP {status} {body if status >= 400 else ''}")
    api.call("PUT", f"{MGMT}/catalogs/{CATALOG}/catalog-roles/catalog_admin/grants",
             {"grant": {"type": "catalog", "privilege": "CATALOG_MANAGE_CONTENT"}})
    api.call("PUT", f"{MGMT}/principal-roles/service_admin/catalog-roles/{CATALOG}",
             {"catalogRole": {"name": "catalog_admin"}})
    status, _ = api.call("POST", f"/api/catalog/v1/{CATALOG}/namespaces",
                         {"namespace": [NS], "properties": {}})
    check("create namespace", status in (200, 409), f"HTTP {status}")

    status, body = api.call("GET", f"/api/catalog/v1/config?warehouse={CATALOG}")
    advertised = [e for e in body.get("endpoints", []) if "icechunk-repositories" in e]
    check("/config advertises the Icechunk endpoints", len(advertised) == 5,
          f"{len(advertised)} endpoints")

    location = f"{root}{NS}/weather"
    status, body = api.call("POST", REPOS, {"name": "weather", "location": location},
                            headers=DELEGATION)
    check("create repository with delegation", status == 200, f"HTTP {status} {body if status >= 400 else ''}")
    if status != 200:
        return
    repo_location = body["repository"]["location"]
    check("location normalized with trailing slash", repo_location == location + "/", repo_location)
    rw = body["storage-access-configs"][0]["config"]
    check("create vends temporary credentials", bool(rw.get("s3.session-token")))

    # Real Icechunk write with the vended read-write credentials.
    repo = icechunk.Repository.open_or_create(storage(repo_location, rw))
    session = repo.writable_session("main")
    group = zarr.group(session.store)
    data = np.arange(24, dtype="float32").reshape(4, 6)
    array = group.create_array("temperature", shape=data.shape, dtype=data.dtype, chunks=(2, 3))
    array[:] = data
    snapshot = session.commit("smoke test write")
    check("Icechunk commit with read-write credentials", bool(snapshot), str(snapshot))

    # Read-only credentials: can read, cannot write.
    status, body = api.call("GET", f"{REPOS}/weather?access-mode=read", headers=DELEGATION)
    check("load with read delegation", status == 200, f"HTTP {status}")
    ro = body["storage-access-configs"][0]["config"]
    ro_repo = icechunk.Repository.open(storage(repo_location, ro))
    read_back = zarr.open_group(ro_repo.readonly_session("main").store, mode="r")["temperature"][:]
    check("Icechunk read with read-only credentials", np.array_equal(read_back, data))
    parsed = urlsplit(repo_location)
    prefix = parsed.path.strip("/") + "/"
    ro_s3 = s3_client(ro["s3.access-key-id"], ro["s3.secret-access-key"], ro["s3.session-token"],
                      ro["s3.endpoint"])
    try:
        ro_s3.put_object(Bucket=BUCKET, Key=prefix + "should-not-exist", Body=b"x")
        check("read-only credentials cannot write", False, "PUT succeeded")
    except ClientError as e:
        check("read-only credentials cannot write", True, e.response["Error"]["Code"])

    # Read-write credentials are scoped to the repository prefix.
    rw_s3 = s3_client(rw["s3.access-key-id"], rw["s3.secret-access-key"], rw["s3.session-token"],
                      rw["s3.endpoint"])
    try:
        rw_s3.put_object(Bucket=BUCKET, Key=f"{NS}/elsewhere/outside", Body=b"x")
        check("read-write credentials are scoped to the repository", False, "PUT outside succeeded")
    except ClientError as e:
        check("read-write credentials are scoped to the repository", True,
              e.response["Error"]["Code"])

    status, body = api.call("GET", f"{REPOS}/weather/credentials?access-mode=read-write")
    check("credentials endpoint", status == 200 and bool(body.get("storage-access-configs")),
          f"HTTP {status}")
    status, body = api.call("GET", f"{REPOS}/weather")
    check("load without delegation vends nothing",
          status == 200 and not body.get("storage-access-configs"), f"HTTP {status}")

    # The repository is a Generic Table of the icechunk format.
    status, body = api.call("GET", f"{GENERIC}/weather")
    table = body.get("table", {})
    check("visible as Generic Table with format icechunk",
          status == 200 and table.get("format") == "icechunk", f"HTTP {status} {table.get('format')}")
    status, body = api.call("POST", GENERIC, {"name": "other", "format": "delta",
                                              "base-location": f"{root}{NS}/other"})
    check("create Generic Table of another format", status == 200, f"HTTP {status} {body if status >= 400 else ''}")
    status, body = api.call("GET", REPOS)
    names = [i["name"] for i in body.get("identifiers", [])]
    check("list returns only Icechunk repositories", names == ["weather"], str(names))
    status, _ = api.call("GET", f"{REPOS}/other")
    check("another format is not found through the Icechunk API", status == 404, f"HTTP {status}")
    status, body = api.call("POST", REPOS, {"name": "overlap", "location": location + "/nested"})
    check("overlapping location is rejected", status in (403, 409),
          f"HTTP {status} {body.get('error', {}).get('message', '')[:120]}")

    status, _ = api.call("DELETE", f"{REPOS}/weather")
    check("drop repository", status == 204, f"HTTP {status}")
    status, _ = api.call("GET", f"{REPOS}/weather")
    check("dropped repository is gone", status == 404, f"HTTP {status}")
    listed = admin_s3.list_objects_v2(Bucket=BUCKET, Prefix=prefix).get("KeyCount", 0)
    check("drop leaves the repository data in place", listed > 0, f"{listed}+ objects")

    # Clean up the catalog and the bucket.
    api.call("DELETE", f"{GENERIC}/other")
    api.call("DELETE", f"/api/catalog/v1/{CATALOG}/namespaces/{NS}")
    api.call("DELETE", f"{MGMT}/catalogs/{CATALOG}")
    paginator = admin_s3.get_paginator("list_objects_v2")
    for page in paginator.paginate(Bucket=BUCKET):
        keys = [{"Key": o["Key"]} for o in page.get("Contents", [])]
        if keys:
            admin_s3.delete_objects(Bucket=BUCKET, Delete={"Objects": keys})
    admin_s3.delete_bucket(Bucket=BUCKET)


if __name__ == "__main__":
    main()
    print(f"\n{sum(results)}/{len(results)} checks passed")
    sys.exit(0 if all(results) else 1)
