# /// script
# requires-python = ">=3.12"
# dependencies = [
#     "marimo>=0.19",
#     "pyiceberg[pyarrow]>=0.9",
#     "icechunk>=1.1",
#     "zarr>=3.1",
#     "numpy>=2",
# ]
# ///
"""Walk through the local lakehouse: Polaris catalog + RustFS object store.

Open with:  marimo edit --sandbox notebook.py
"""

import marimo

__generated_with = "0.25.2"
app = marimo.App(width="medium", app_title="Lakehouse tour")


@app.cell
def _():
    import json
    from datetime import UTC, datetime
    from pathlib import Path
    from urllib.error import HTTPError
    from urllib.parse import urlencode, urlsplit
    from urllib.request import Request, urlopen

    import icechunk
    import marimo as mo
    import numpy as np
    import pyarrow as pa
    import zarr
    from pyiceberg.catalog import load_catalog

    # Settings and dev secrets written by ./init.sh. Secret values are never displayed below.
    env = dict(
        line.split("=", 1)
        for line in (Path(__file__).resolve().parent.parent / ".env").read_text().splitlines()
        if "=" in line
    )
    return (
        HTTPError,
        Request,
        UTC,
        datetime,
        env,
        icechunk,
        json,
        load_catalog,
        mo,
        np,
        pa,
        urlencode,
        urlopen,
        urlsplit,
        zarr,
    )


@app.cell(hide_code=True)
def _(env, mo):
    mo.md(f"""
    # Lakehouse tour

    Two services make up the lakehouse:

    - **Polaris** at `{env["POLARIS_URL"]}` is the catalog. It knows which tables and
      repositories exist, who may touch them, and hands out short-lived storage credentials.
    - **RustFS** at `{env["S3_ENDPOINT"]}` is the S3-compatible object store that holds the bytes.

    This notebook talks to Polaris three ways: the management API (plain HTTP), an Iceberg
    table through PyIceberg, and an Icechunk repository through the Icechunk Repository API.
    Every cell can be re-run; nothing is created twice.
    """)
    return


@app.cell
def _(HTTPError, Request, env, json, urlencode, urlopen):
    def _send(method, path, data, headers):
        request = Request(env["POLARIS_URL"] + path, data=data, method=method, headers={
            "Polaris-Realm": env["POLARIS_REALM"], "Accept": "application/json", **headers,
        })
        with urlopen(request, timeout=60) as response:
            body = response.read()
            return json.loads(body) if body else {}

    # OAuth client-credentials flow: trade the root principal's id and secret for a bearer token.
    _token = _send(
        "POST", "/api/catalog/v1/oauth/tokens",
        urlencode({
            "grant_type": "client_credentials",
            "client_id": env["POLARIS_ROOT_CLIENT_ID"],
            "client_secret": env["POLARIS_ROOT_CLIENT_SECRET"],
            "scope": "PRINCIPAL_ROLE:ALL",
        }).encode(),
        {"Content-Type": "application/x-www-form-urlencoded"},
    )["access_token"]

    def polaris(method, path, body=None, headers=None, ok=()):
        """Call Polaris with JSON. HTTP statuses in `ok` (such as 409) return None."""
        try:
            return _send(
                method, path, json.dumps(body).encode() if body is not None else None,
                {"Authorization": f"Bearer {_token}", "Content-Type": "application/json",
                 **(headers or {})},
            )
        except HTTPError as error:
            if error.code in ok:
                return None
            detail = error.read().decode(errors="replace")[:400]
            raise RuntimeError(f"Polaris {method} {path}: HTTP {error.code} {detail}") from None

    return (polaris,)


@app.cell
def _(mo, polaris):
    _catalogs = polaris("GET", "/api/management/v1/catalogs")["catalogs"]
    _principals = polaris("GET", "/api/management/v1/principals")["principals"]
    _roles = polaris("GET", "/api/management/v1/principal-roles")["roles"]
    mo.vstack([
        mo.md("""
    ## 1. Management API: what is in this Polaris?

    `GET /api/management/v1/catalogs`, `/principals` and `/principal-roles`. A catalog's
    storage config tells Polaris which bucket it owns and how to mint credentials for it.
    """),
        mo.ui.table(
            [{"catalog": c["name"], "type": c["type"],
              "base location": c["properties"].get("default-base-location", ""),
              "storage": c["storageConfigInfo"]["storageType"],
              "client endpoint": c["storageConfigInfo"].get("endpoint", "")}
             for c in _catalogs],
            selection=None,
        ),
        mo.md(f"**Principals:** {', '.join(p['name'] for p in _principals)} · "
              f"**Principal roles:** {', '.join(r['name'] for r in _roles)}"),
    ])
    return


@app.cell
def _(env, load_catalog):
    # PyIceberg speaks the Iceberg REST protocol, which Polaris serves under /api/catalog.
    # The delegation header asks Polaris to vend storage credentials with each table it loads,
    # so this client never sees the RustFS root keys.
    iceberg = load_catalog(
        "lakehouse",
        **{
            "type": "rest",
            "uri": env["POLARIS_URL"] + "/api/catalog",
            "warehouse": env["CATALOG"],
            "credential": f'{env["POLARIS_ROOT_CLIENT_ID"]}:{env["POLARIS_ROOT_CLIENT_SECRET"]}',
            "scope": "PRINCIPAL_ROLE:ALL",
            "header.Polaris-Realm": env["POLARIS_REALM"],
            "header.X-Iceberg-Access-Delegation": "vended-credentials",
            "s3.region": env["S3_REGION"],
        },
    )
    return (iceberg,)


@app.cell
def _(env, iceberg, mo, pa):
    _name = f'{env["NAMESPACE"]}.city_temperatures'
    _rows = pa.table({
        "city": ["Boulder", "Lisbon", "Nairobi", "Sapporo"],
        "day": ["2026-11-20"] * 4,
        "temp_c": [4.5, 17.0, 23.5, 2.0],
    })
    table = iceberg.create_table_if_not_exists(_name, schema=_rows.schema)
    if table.current_snapshot() is None:
        table.append(_rows)  # writes Parquet + metadata to RustFS, then commits through Polaris

    mo.vstack([
        mo.md(f"""
    ## 2. An Iceberg table through PyIceberg

    Created `{_name}` if it was missing, appended four rows on the first run, and scanned it
    back. The data files live at `{table.location()}`.
    """),
        mo.ui.table(table.scan().to_arrow().to_pylist(), selection=None),
        mo.md(f"Snapshots: **{len(table.snapshots())}** · "
              f"Storage keys vended with the table: "
              f"`{'`, `'.join(sorted(k for k in table.io.properties if k.startswith('s3.')))}`"),
    ])
    return


@app.cell
def _(UTC, datetime, env, icechunk, mo, polaris, urlsplit):
    _repo_name = "weather"
    _collection = (f'/api/catalog/polaris/v1/{env["CATALOG"]}/namespaces/'
                   f'{env["NAMESPACE"]}/icechunk-repositories')
    _delegation = {"Polaris-Icechunk-Repository-Access-Delegation": "vended-credentials"}

    # Register the repository root with Polaris. Polaris stores only name + location;
    # it never reads or writes the repository itself. 409 means it is already registered.
    polaris("POST", _collection, {
        "name": _repo_name,
        "location": f's3://{env["S3_BUCKET"]}/{env["NAMESPACE"]}/{_repo_name}/',
    }, ok=(409,))

    # Load it with the delegation header to get read-write credentials scoped to its prefix.
    _loaded = polaris("GET", f"{_collection}/{_repo_name}?access-mode=read-write",
                      headers=_delegation)
    repo_location = _loaded["repository"]["location"]
    _vended = _loaded["storage-access-configs"][0]["config"]
    _expires = datetime.fromtimestamp(int(_vended["s3.session-token-expires-at-ms"]) / 1000, UTC)

    _parsed = urlsplit(repo_location)
    weather_repo = icechunk.Repository.open_or_create(icechunk.s3_storage(
        bucket=_parsed.netloc,
        prefix=_parsed.path.strip("/") + "/",
        region=_vended["client.region"],
        endpoint_url=_vended["s3.endpoint"],
        allow_http=_vended["s3.endpoint"].startswith("http://"),
        force_path_style=True,
        access_key_id=_vended["s3.access-key-id"],
        secret_access_key=_vended["s3.secret-access-key"],
        session_token=_vended["s3.session-token"],
    ))

    mo.md(f"""
    ## 3. An Icechunk repository through the Icechunk Repository API

    This is the API added on the `icechunk-table-entity` branch.

    1. `POST {_collection}` registered `{_repo_name}` at `{repo_location}`.
    2. `GET …/{_repo_name}?access-mode=read-write` with the
       `Polaris-Icechunk-Repository-Access-Delegation` header returned temporary credentials.
    3. Icechunk opened (or initialized) the repository on RustFS with those credentials.

    Vended config keys: `{'`, `'.join(sorted(_vended))}`
    Session expires: **{_expires:%Y-%m-%d %H:%M:%S} UTC**
    """)
    return repo_location, weather_repo


@app.cell
def _(mo, np, weather_repo, zarr):
    # Write once: a small (day, lat, lon) temperature cube, committed as one Icechunk snapshot.
    _session = weather_repo.writable_session("main")
    _root = zarr.open_group(_session.store, mode="a")
    if "temperature" not in _root:
        _array = _root.create_array("temperature", shape=(7, 18, 36), chunks=(1, 18, 36), dtype="f4")
        _array.attrs["units"] = "degC"
        _array[:] = (15 + 10 * np.random.default_rng(0).standard_normal((7, 18, 36))).astype("f4")
        _session.commit("Add a week of synthetic temperatures")

    # Read back through a read-only session pinned to the tip of main.
    _readonly = zarr.open_group(weather_repo.readonly_session("main").store, mode="r")
    temperature = _readonly["temperature"]
    _data = temperature[:]

    mo.vstack([
        mo.md(f"""
    ## 4. Write and read Zarr data in that repository

    `temperature` has shape `{temperature.shape}`, dtype `{temperature.dtype}`, units
    `{temperature.attrs["units"]}`. Mean over the whole cube: **{_data.mean():.2f}**.
    Daily means: {", ".join(f"{v:.1f}" for v in _data.mean(axis=(1, 2)))}

    Snapshot history on `main`:
    """),
        mo.ui.table(
            [{"snapshot": s.id, "written": s.written_at.strftime("%Y-%m-%d %H:%M:%S"),
              "message": s.message}
             for s in weather_repo.ancestry(branch="main")],
            selection=None,
        ),
    ])
    return


@app.cell
def _(env, iceberg, mo, polaris, repo_location):
    _tables = iceberg.list_tables(env["NAMESPACE"])
    _repos = polaris("GET", f'/api/catalog/polaris/v1/{env["CATALOG"]}/namespaces/'
                            f'{env["NAMESPACE"]}/icechunk-repositories')["identifiers"]
    mo.vstack([
        mo.md(f"""
    ## 5. What the namespace `{env["NAMESPACE"]}` holds now

    Iceberg tables and Icechunk repositories share one namespace and one name space: both are
    `TABLE_LIKE` entities in Polaris, told apart by subtype.
    """),
        mo.ui.table(
            [{"kind": "Iceberg table", "name": ".".join(t)} for t in _tables]
            + [{"kind": "Icechunk repository", "name": ".".join([*r["namespace"], r["name"]])}
               for r in _repos],
            selection=None,
        ),
        mo.md(f"The Icechunk repository's objects are under `{repo_location}`. Browse the bucket "
              f"in the RustFS console at http://localhost:9001 (keys are in `.env`)."),
    ])
    return


if __name__ == "__main__":
    app.run()
