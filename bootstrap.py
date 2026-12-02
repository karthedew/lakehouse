# /// script
# requires-python = ">=3.12"
# dependencies = ["boto3>=1.40,<2"]
# ///
"""Create the S3 bucket, the Polaris catalog and a first namespace. Safe to re-run.

Usage: uv run bootstrap.py
"""

import json
import os
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import boto3
from botocore.config import Config

HERE = Path(__file__).resolve().parent
MANAGEMENT = "/api/management/v1"


def load_env(path=None):
    # LAKEHOUSE_ENV selects another settings file, e.g. k8s/.env for the kind deployment.
    path = Path(path or os.environ.get("LAKEHOUSE_ENV") or HERE / ".env")
    pairs = (line.split("=", 1) for line in path.read_text().splitlines() if "=" in line)
    return {key.strip(): value.strip() for key, value in pairs}


class Polaris:
    """Minimal Polaris REST client: one OAuth token, JSON in and out."""

    def __init__(self, env):
        self.url, self.realm = env["POLARIS_URL"].rstrip("/"), env["POLARIS_REALM"]
        form = urlencode({
            "grant_type": "client_credentials",
            "client_id": env["POLARIS_ROOT_CLIENT_ID"],
            "client_secret": env["POLARIS_ROOT_CLIENT_SECRET"],
            "scope": "PRINCIPAL_ROLE:ALL",
        }).encode()
        self.token = self._send("POST", "/api/catalog/v1/oauth/tokens", form,
                                "application/x-www-form-urlencoded")["access_token"]

    def _send(self, method, path, data, content_type):
        headers = {"Polaris-Realm": self.realm, "Accept": "application/json",
                   "Content-Type": content_type}
        if getattr(self, "token", None):
            headers["Authorization"] = f"Bearer {self.token}"
        with urlopen(Request(self.url + path, data=data, method=method, headers=headers),
                     timeout=60) as response:
            body = response.read()
            return json.loads(body) if body else {}

    def request(self, method, path, body=None, ok=()):
        """Send JSON; HTTP statuses listed in `ok` (e.g. 409 already exists) are not errors."""
        data = json.dumps(body).encode() if body is not None else None
        try:
            return self._send(method, path, data, "application/json")
        except HTTPError as error:
            if error.code in ok:
                return None
            raise RuntimeError(f"Polaris {method} {path}: HTTP {error.code} "
                               f"{error.read().decode(errors='replace')[:500]}") from None


def ensure_bucket(env):
    s3 = boto3.client(
        "s3", endpoint_url=env["S3_ENDPOINT"], region_name=env["S3_REGION"],
        aws_access_key_id=env["RUSTFS_ACCESS_KEY"],
        aws_secret_access_key=env["RUSTFS_SECRET_KEY"],
        config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
    )
    if env["S3_BUCKET"] not in {b["Name"] for b in s3.list_buckets()["Buckets"]}:
        s3.create_bucket(Bucket=env["S3_BUCKET"])


def catalog_definition(env):
    root = f"s3://{env['S3_BUCKET']}/"
    return {
        "name": env["CATALOG"], "type": "INTERNAL",
        "properties": {
            "default-base-location": root,
            # Icechunk repositories are registered at a location the client chooses.
            "polaris.config.allow.client-specified.table.location": "true",
            "polaris.config.enable.credential.vending": "true",
        },
        "storageConfigInfo": {
            "storageType": "S3", "allowedLocations": [root],
            # `endpoint` is handed to clients; the internal ones are what Polaris itself uses.
            "endpoint": env["S3_ENDPOINT"],
            "endpointInternal": env["S3_INTERNAL_ENDPOINT"],
            "stsEndpoint": env["S3_INTERNAL_ENDPOINT"],
            "region": env["S3_REGION"], "pathStyleAccess": True,
            "kmsUnavailable": True, "stsUnavailable": False,
        },
    }


def main():
    env = load_env()
    catalog, namespace = env["CATALOG"], env["NAMESPACE"]
    ensure_bucket(env)
    api = Polaris(env)

    api.request("POST", f"{MANAGEMENT}/catalogs", {"catalog": catalog_definition(env)}, ok=(409,))
    # The root principal holds service_admin, which manages the service but not catalog content.
    # Give catalog_admin content access and attach it to service_admin.
    api.request("PUT", f"{MANAGEMENT}/catalogs/{catalog}/catalog-roles/catalog_admin/grants",
                {"grant": {"type": "catalog", "privilege": "CATALOG_MANAGE_CONTENT"}})
    api.request("PUT", f"{MANAGEMENT}/principal-roles/service_admin/catalog-roles/{catalog}",
                {"catalogRole": {"name": "catalog_admin"}})
    api.request("POST", f"/api/catalog/v1/{catalog}/namespaces",
                {"namespace": [namespace], "properties": {}}, ok=(409,))

    catalogs = [c["name"] for c in api.request("GET", f"{MANAGEMENT}/catalogs")["catalogs"]]
    namespaces = api.request("GET", f"/api/catalog/v1/{catalog}/namespaces")["namespaces"]
    print(f"bucket:     s3://{env['S3_BUCKET']}/")
    print(f"catalogs:   {catalogs}")
    print(f"namespaces: {['.'.join(n) for n in namespaces]}")


if __name__ == "__main__":
    main()
