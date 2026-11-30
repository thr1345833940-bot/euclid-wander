"""Small, optional SIMBAD region-query service for the local sky browser.

Only catalog records are fetched here; image tiles remain a separate service.
Input errors raise ValueError, while unavailable/malformed upstream responses
raise CatalogServiceError. No failed request is cached as an empty success.
"""

from collections import OrderedDict
from concurrent.futures import Future, TimeoutError as FutureTimeoutError
from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import json
import math
from pathlib import Path
import threading
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


TAP_URL = "https://simbad.cfa.harvard.edu/simbad/sim-tap/sync"
SIMBAD_URL = "https://simbad.cfa.harvard.edu/simbad/sim-tap/"
SOURCE = "SIMBAD · Harvard镜像"
REQUEST_TIMEOUT = 12
QUEUE_TIMEOUT = 1
CACHE_TTL = 6 * 60 * 60
CACHE_LIMIT = 96
_MAX_RESPONSE_BYTES = 2 * 1024 * 1024
_cache = OrderedDict()
_cache_lock = threading.RLock()
_network_slots = threading.BoundedSemaphore(2)
_inflight = {}


class CatalogServiceError(RuntimeError):
    """The optional external catalog could not supply a valid response."""


# Exact SIMBAD codes only: unrecognized/candidate types are not inferred from
# punctuation or a partial name. GiC/GiG express direction, not membership.
_TYPE_DATA = Path(__file__).resolve().parents[1] / "docs" / "data" / "simbad-types.json"
_TYPES = json.loads(_TYPE_DATA.read_text(encoding="utf-8"))


def _classify(code):
    if code in _TYPES:
        return _TYPES[code]
    if "?" in code:
        return "other", f"类型待确认（{code}）"
    return "other", f"其他类型（{code}）" if code else "类型未提供"


def _finite(value, name):
    if isinstance(value, bool):
        raise ValueError(f"{name} 必须是有限数值")
    try:
        number = float(value)
    except (ValueError, TypeError, OverflowError) as exc:
        raise ValueError(f"{name} 必须是有限数值") from exc
    if not math.isfinite(number):
        raise ValueError(f"{name} 必须是有限数值")
    return number


def _validate(ra, dec, radius, limit):
    ra = _finite(ra, "赤经")
    dec = _finite(dec, "赤纬")
    radius = _finite(radius, "查询半径")
    count = _finite(limit, "结果数量")
    if not 0 <= ra < 360:
        raise ValueError("赤经须满足 0 ≤ RA < 360°")
    if not -90 <= dec <= 90:
        raise ValueError("赤纬须在 −90° 到 +90° 之间")
    if not 0 < radius <= 1.5:
        raise ValueError("查询半径须大于 0° 且不超过 1.5°")
    if not count.is_integer() or not 1 <= count <= 300:
        raise ValueError("结果数量须为 1 到 300 之间的整数")
    return ra, dec, radius, int(count)


def _optional_number(value):
    if value is None or isinstance(value, bool):
        return None
    try:
        result = float(value)
    except (ValueError, TypeError, OverflowError):
        return None
    return result if math.isfinite(result) else None


def _object_from_row(row):
    name = row.get("main_id")
    ra = _optional_number(row.get("ra"))
    dec = _optional_number(row.get("dec"))
    if not isinstance(name, str) or not name.strip() or ra is None or dec is None:
        return None
    if not 0 <= ra < 360 or not -90 <= dec <= 90:
        return None
    name = name.strip()
    code = row.get("otype")
    code = code.strip() if isinstance(code, str) else ""
    category, subtype = _classify(code)
    references = _optional_number(row.get("nbref"))
    references = int(references) if references is not None and references >= 0 and references.is_integer() else None
    spectrum = row.get("sp_type")
    spectrum = spectrum.strip() or None if isinstance(spectrum, str) else None
    source_url = "https://simbad.cfa.harvard.edu/simbad/sim-id?" + urlencode({"Ident": name})
    return {
        "id": "simbad-" + hashlib.sha256(name.encode("utf-8")).hexdigest()[:16],
        "name": name,
        "aliases": [],
        "category": category,
        "subtype": subtype,
        "typeCode": code,
        "ra": ra,
        "dec": dec,
        "coordinateFrame": "ICRS",
        "spectralType": spectrum,
        "redshift": _optional_number(row.get("rvz_redshift")),
        "references": references,
        "separation": _optional_number(row.get("separation")),
        "source": "SIMBAD",
        "sourceUrl": source_url,
        "coordinateSourceUrl": source_url,
    }


def _fetch_region(ra, dec, radius, limit):
    # Values are validated numeric values; no user-provided ADQL is accepted.
    center = f"POINT('ICRS', {ra:.12g}, {dec:.12g})"
    query = (
        f"SELECT TOP {limit} main_id, ra, dec, otype, sp_type, rvz_redshift, nbref, "
        f"DISTANCE(POINT('ICRS', ra, dec), {center}) AS separation "
        "FROM basic WHERE 1=CONTAINS(POINT('ICRS', ra, dec), "
        f"CIRCLE('ICRS', {ra:.12g}, {dec:.12g}, {radius:.12g})) "
        "ORDER BY nbref DESC, separation ASC"
    )
    parameters = urlencode({"request": "doQuery", "lang": "adql", "format": "json", "maxrec": limit, "query": query})
    request = Request(TAP_URL + "?" + parameters, headers={
        "Accept": "application/json",
        "User-Agent": "EuclidWander-local-prototype/0.1",
    })
    try:
        with urlopen(request, timeout=REQUEST_TIMEOUT) as response:
            body = response.read(_MAX_RESPONSE_BYTES + 1)
        if len(body) > _MAX_RESPONSE_BYTES:
            raise CatalogServiceError("SIMBAD 返回的数据过大，请缩小查询范围。")
        payload = json.loads(body)
    except CatalogServiceError:
        raise
    except (HTTPError, URLError, TimeoutError, OSError) as exc:
        raise CatalogServiceError("SIMBAD 目录服务暂时无法连接，请稍后重试；本地精选仍可浏览。") from exc
    except (ValueError, UnicodeError) as exc:
        raise CatalogServiceError("SIMBAD 返回了无法读取的数据，请稍后重试。") from exc
    if not isinstance(payload, dict) or not isinstance(payload.get("metadata"), list) or not isinstance(payload.get("data"), list):
        raise CatalogServiceError("SIMBAD 返回的数据格式不符合预期。")
    metadata = payload["metadata"]
    if any(not isinstance(column, dict) or not isinstance(column.get("name"), str) for column in metadata):
        raise CatalogServiceError("SIMBAD 返回了无效的目录列信息。")
    columns = [column["name"].lower() for column in metadata]
    if not {"main_id", "ra", "dec", "otype"}.issubset(columns):
        raise CatalogServiceError("SIMBAD 返回的数据缺少名称或坐标。")
    raw_rows = payload["data"]
    objects = []
    seen = set()
    for values in raw_rows[:limit]:
        if not isinstance(values, list) or len(values) != len(columns):
            raise CatalogServiceError("SIMBAD 返回了无效的目录记录。")
        obj = _object_from_row(dict(zip(columns, values)))
        if obj is not None and obj["id"] not in seen:
            objects.append(obj)
            seen.add(obj["id"])
    return {
        "objects": objects,
        "query": {"ra": ra, "dec": dec, "radius": radius, "limit": limit, "frame": "ICRS", "order": "references"},
        "source": SOURCE,
        "sourceUrl": SIMBAD_URL,
        "matchedCount": len(objects),
        "truncated": len(raw_rows) >= limit,
        "cached": False,
        "fetchedAt": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
    }


def _copy_result(result, cached):
    result = deepcopy(result)
    result["cached"] = cached
    return result


def query_region(ra, dec, radius, limit=180):
    """Return a bounded SIMBAD cone query, with a six-hour memory cache.

    Both network-slot queues and waits on an identical in-flight query are
    bounded to one second. Only two upstream queries may run simultaneously.
    Caller mutation cannot alter a cached response.
    """
    key = _validate(ra, dec, radius, limit)
    now = time.monotonic()
    with _cache_lock:
        expired = [item for item, (deadline, _) in _cache.items() if deadline <= now]
        for item in expired:
            del _cache[item]
        entry = _cache.get(key)
        if entry is not None:
            _cache.move_to_end(key)
            return _copy_result(entry[1], True)
        future = _inflight.get(key)
        owner = future is None
        if owner:
            future = Future()
            _inflight[key] = future
    if not owner:
        try:
            return _copy_result(future.result(timeout=QUEUE_TIMEOUT), True)
        except FutureTimeoutError as exc:
            raise CatalogServiceError("目录查询正在处理中，请稍后重试。") from exc
    try:
        if not _network_slots.acquire(timeout=QUEUE_TIMEOUT):
            raise CatalogServiceError("目录查询较忙，请稍后重试。")
        try:
            result = _fetch_region(*key)
        finally:
            _network_slots.release()
        with _cache_lock:
            _cache[key] = (time.monotonic() + CACHE_TTL, result)
            _cache.move_to_end(key)
            while len(_cache) > CACHE_LIMIT:
                _cache.popitem(last=False)
            future.set_result(result)
            _inflight.pop(key, None)
        return _copy_result(result, False)
    except Exception as exc:
        with _cache_lock:
            future.set_exception(exc)
            _inflight.pop(key, None)
        raise
