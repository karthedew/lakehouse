"""Read-only Icechunk inspector for the lakehouse explorer.

The web server asks Polaris for short-lived, read-only storage credentials for one repository
and passes them here with the repository location. This service opens the repository with
those credentials and answers with its branches, tags, snapshot history and Zarr hierarchy.
It keeps nothing between requests, has no credentials of its own and never writes.

It has no authentication: run it where only the web server can reach it (a ClusterIP service).
"""

import json
import os
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlsplit

import icechunk
import numpy as np
import zarr
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

# Polaris hands clients the endpoint that browsers and laptops use. Inside the cluster the
# object store has another address; when set, it replaces the vended endpoint.
ENDPOINT_OVERRIDE = os.environ.get("INSPECTOR_S3_ENDPOINT") or None
MAX_HISTORY = 100
MAX_CHILDREN = 500
MAX_ATTRIBUTE_CHARS = 2000
SAMPLE_VALUES = 12
# Text values can be whole documents: fewer of them are sampled, and each is shortened.
SAMPLE_TEXT_VALUES = 5
MAX_TEXT_CHARS = 4000

app = FastAPI(title="Lakehouse Icechunk inspector", docs_url=None, redoc_url=None)


class Access(BaseModel):
    """A repository root and the vended configuration for it, as Polaris returns them."""

    location: str
    config: dict[str, str]


class Ref(BaseModel):
    branch: str | None = None
    tag: str | None = None
    snapshot: str | None = None


class RepositoryRequest(BaseModel):
    access: Access
    ref: Ref = Field(default_factory=Ref)


class NodesRequest(RepositoryRequest):
    path: str = ""


def open_repository(access: Access) -> icechunk.Repository:
    parts = urlsplit(access.location)
    config = access.config
    if parts.scheme != "s3" or not parts.netloc:
        raise HTTPException(422, "Only s3:// repository locations are supported")
    for key in ("s3.access-key-id", "s3.secret-access-key", "s3.session-token"):
        if not config.get(key):
            raise HTTPException(422, f"Missing vended configuration key: {key}")
    endpoint = ENDPOINT_OVERRIDE or config.get("s3.endpoint")
    storage = icechunk.s3_storage(
        bucket=parts.netloc,
        prefix=parts.path.strip("/") + "/",
        region=config.get("client.region") or "us-east-1",
        endpoint_url=endpoint,
        allow_http=bool(endpoint and endpoint.startswith("http://")),
        force_path_style=str(config.get("s3.path-style-access", "")).lower() == "true"
        or endpoint is not None,
        access_key_id=config["s3.access-key-id"],
        secret_access_key=config["s3.secret-access-key"],
        session_token=config["s3.session-token"],
    )
    try:
        return icechunk.Repository.open(storage)
    except icechunk.IcechunkError as error:
        # Typically: registered in the catalog, but no repository was written there yet.
        raise HTTPException(404, f"No Icechunk repository at this location: {short(error)}")


def short(error: Exception) -> str:
    return str(error).strip().splitlines()[0][:300] if str(error).strip() else type(error).__name__


def selected(repository: icechunk.Repository, ref: Ref, branches: list[str]) -> dict[str, str]:
    """The reference to read: the one asked for, else `main`, else the first branch."""
    chosen = [(kind, value) for kind, value in ref.model_dump().items() if value]
    if len(chosen) > 1:
        raise HTTPException(422, "Select only one of branch, tag and snapshot")
    if chosen:
        kind, value = chosen[0]
        return {"kind": kind, "name": value}
    if not branches:
        raise HTTPException(404, "The repository has no branches")
    return {"kind": "branch", "name": "main" if "main" in branches else branches[0]}


def session_for(repository: icechunk.Repository, ref: dict[str, str]) -> icechunk.Session:
    try:
        if ref["kind"] == "branch":
            return repository.readonly_session(branch=ref["name"])
        if ref["kind"] == "tag":
            return repository.readonly_session(tag=ref["name"])
        return repository.readonly_session(snapshot_id=ref["name"])
    except icechunk.IcechunkError as error:
        raise HTTPException(404, f"Unknown {ref['kind']}: {short(error)}")


def repository_metadata(repo: icechunk.Repository) -> dict[str, Any]:
    """The repository's own key-value metadata, which is not part of any snapshot."""
    try:
        return plain(dict(repo.metadata or {}))
    except (AttributeError, icechunk.IcechunkError):
        # Older Icechunk versions and repository formats have no repository metadata.
        return {}


def iso(moment: datetime | None) -> str | None:
    return None if moment is None else moment.astimezone(UTC).isoformat()


def plain(value: Any) -> Any:
    """Attribute values as JSON; NumPy scalars and non-finite numbers become plain values."""
    if isinstance(value, dict):
        return {str(k): plain(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [plain(v) for v in value]
    if isinstance(value, np.generic):
        value = value.item()
    if isinstance(value, float) and not np.isfinite(value):
        return str(value)
    # Browsers read JSON numbers as 64-bit floats: a larger integer is sent as text, exactly.
    if isinstance(value, int) and not isinstance(value, bool) and abs(value) > 2**53:
        return str(value)
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    return str(value)


def attributes(node: zarr.Array | zarr.Group) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in node.attrs.asdict().items():
        value = plain(value)
        text = str(value)
        result[key] = value if len(text) <= MAX_ATTRIBUTE_CHARS else text[:MAX_ATTRIBUTE_CHARS] + "…"
    return result


def describe_array(name: str, array: zarr.Array) -> dict[str, Any]:
    dimensions = getattr(array.metadata, "dimension_names", None)
    return {
        "kind": "array",
        "name": name,
        "shape": list(array.shape),
        "dtype": str(array.dtype),
        "chunks": list(array.chunks),
        "dimensions": list(dimensions) if dimensions else None,
        "attributes": attributes(array),
    }


@app.get("/healthz")
def healthz() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/repository")
def repository(request: RepositoryRequest) -> dict[str, Any]:
    """Branches, tags, the selected reference and its snapshot history."""
    repo = open_repository(request.access)
    branches = sorted(repo.list_branches())
    tags = sorted(repo.list_tags())
    ref = selected(repo, request.ref, branches)
    session = session_for(repo, ref)
    history = []
    truncated = False
    for index, snapshot in enumerate(repo.ancestry(snapshot_id=session.snapshot_id)):
        if index >= MAX_HISTORY:
            truncated = True
            break
        history.append({
            "id": snapshot.id,
            "message": snapshot.message,
            "writtenAt": iso(snapshot.written_at),
            "metadata": plain(dict(snapshot.metadata or {})),
        })
    return {
        "branches": [{"name": name, "snapshot": repo.lookup_branch(name)} for name in branches],
        "tags": [{"name": name, "snapshot": repo.lookup_tag(name)} for name in tags],
        "ref": ref,
        "snapshot": session.snapshot_id,
        "history": history,
        "historyTruncated": truncated,
        "metadata": repository_metadata(repo),
    }


@app.post("/nodes")
def nodes(request: NodesRequest) -> dict[str, Any]:
    """One group of the hierarchy at the selected reference, with its direct children."""
    repo = open_repository(request.access)
    ref = selected(repo, request.ref, sorted(repo.list_branches()))
    session = session_for(repo, ref)
    path = request.path.strip("/")
    if any(part in ("", ".", "..") for part in path.split("/")) and path:
        raise HTTPException(422, "Invalid path")
    try:
        node = zarr.open(session.store, path=path, mode="r")
    except (FileNotFoundError, KeyError, ValueError) as error:
        raise HTTPException(404, f"No group or array at this path: {short(error)}")
    if isinstance(node, zarr.Array):
        detail = describe_array(path.rsplit("/", 1)[-1], node)
        detail["sample"] = sample(node)
        return {"ref": ref, "snapshot": session.snapshot_id, "path": path, "array": detail}
    children = []
    truncated = False
    for name, child in sorted(node.members(), key=lambda member: member[0]):
        if len(children) >= MAX_CHILDREN:
            truncated = True
            break
        if isinstance(child, zarr.Array):
            children.append(describe_array(name, child))
        else:
            children.append({"kind": "group", "name": name, "attributes": attributes(child)})
    return {
        "ref": ref,
        "snapshot": session.snapshot_id,
        "path": path,
        "group": {"attributes": attributes(node), "children": children, "truncated": truncated},
    }


def sample(array: zarr.Array) -> dict[str, Any] | None:
    """The first few values, read from the first chunk only; None for an empty array."""
    if array.size == 0:
        return None
    wanted = SAMPLE_VALUES if _is_numeric(array.dtype) else SAMPLE_TEXT_VALUES
    count = min(wanted, array.shape[0]) if array.ndim else 1
    index: tuple[Any, ...] = (slice(0, count), *([0] * (array.ndim - 1))) if array.ndim else ()
    try:
        values = np.asarray(array[index]).reshape(-1)
    except Exception as error:  # noqa: BLE001 - a preview must never fail the page
        return {"error": short(error)}
    return {
        "values": [sample_value(v) for v in values],
        "index": "first %d along the first dimension, index 0 of the others" % count
        if array.ndim > 1 else "first %d" % count,
    }


def _is_numeric(dtype: Any) -> bool:
    """Numbers, booleans and times; anything else, such as strings, counts as text."""
    try:
        return np.dtype(dtype).kind in "biufcmM"
    except TypeError:
        return False


def sample_value(value: Any) -> Any:
    """One sampled value. Text that holds a JSON document is returned as that document."""
    if isinstance(value, bytes):
        value = value.decode(errors="replace")
    if isinstance(value, np.generic):
        value = value.item()
    if isinstance(value, str):
        stripped = value.lstrip()
        if stripped[:1] in ("{", "["):
            try:
                return shorten(json.loads(value))
            except ValueError:
                pass
        return shorten(value)
    return plain(value)


def shorten(value: Any) -> Any:
    """Long text inside a sampled value is cut, so that one record cannot fill the page."""
    if isinstance(value, str):
        return value if len(value) <= MAX_TEXT_CHARS else value[:MAX_TEXT_CHARS] + "\n… (shortened)"
    if isinstance(value, dict):
        return {str(k): shorten(v) for k, v in value.items()}
    if isinstance(value, list):
        return [shorten(v) for v in value]
    return plain(value)
