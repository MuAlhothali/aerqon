"""Bounded JSON copying and JavaScript-compatible primitives.

The TypeScript domain is the reference implementation. These helpers reproduce
the JavaScript semantics the contract depends on (UTF-16 string length and
ordering, ``String.prototype.trim``, ``JSON.stringify`` and ISO timestamp
validation) so that both engines reach identical conclusions and identifiers.
"""

from __future__ import annotations

import json
import math
import re
from typing import Any, Final

Json = None | bool | int | float | str | list["Json"] | dict[str, "Json"]

LIMITS: Final = {"depth": 16, "keys": 128, "array": 256, "string": 10_000, "nodes": 5_000, "totalText": 100_000}
_FORBIDDEN_KEYS: Final = frozenset({"__proto__", "prototype", "constructor"})
_MAX_SAFE_INTEGER: Final = 2**53 - 1
_TIMESTAMP: Final = re.compile(r"([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})\.[0-9]{3}Z")
# Characters removed by JavaScript's String.prototype.trim (WhiteSpace + LineTerminator).
_JS_WHITESPACE: Final = (
    "\u0009\u000a\u000b\u000c\u000d         "
    "         　﻿"
)


class BoundedJsonError(ValueError):
    """Input is not plain JSON data or exceeds the documented limits."""


def utf16_length(value: str) -> int:
    """String length as JavaScript counts it (UTF-16 code units)."""
    return len(value.encode("utf-16-le", "surrogatepass")) // 2


def utf16_key(value: str) -> bytes:
    """Sort key reproducing JavaScript's code-unit string ordering."""
    return value.encode("utf-16-be", "surrogatepass")


def js_trim(value: str) -> str:
    return value.strip(_JS_WHITESPACE)


def nonempty(value: object) -> bool:
    return isinstance(value, str) and len(js_trim(value)) > 0


def is_number(value: object) -> bool:
    """``typeof value === "number"``: booleans are not numbers in JavaScript."""
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def is_integer(value: object) -> bool:
    """``Number.isInteger`` for values produced by :func:`copy_bounded_json`."""
    return isinstance(value, int) and not isinstance(value, bool)


def stringify(value: Any) -> str:
    """``JSON.stringify`` for the plain data this engine produces."""
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def _days_in_month(year: int, month: int) -> int:
    if month == 2:
        leap = year % 4 == 0 and (year % 100 != 0 or year % 400 == 0)
        return 29 if leap else 28
    return 30 if month in (4, 6, 9, 11) else 31


def is_timestamp(value: object) -> bool:
    """Canonical UTC ISO-8601 with milliseconds, as ``Date#toISOString`` emits it."""
    if not isinstance(value, str):
        return False
    match = _TIMESTAMP.fullmatch(value)
    if not match:
        return False
    year, month, day, hour, minute, second = (int(part) for part in match.groups())
    return 1 <= month <= 12 and 1 <= day <= _days_in_month(year, month) and hour < 24 and minute < 60 and second < 60


def copy_bounded_json(value: Any) -> Json:
    """Return a defensive copy of JSON data, enforcing the evidence limits.

    Integral floats become ints because JavaScript cannot tell ``22`` from
    ``22.0``; non-finite numbers, non-JSON types and oversized data are rejected.
    """
    nodes = 0
    text = 0

    def copy(item: Any, depth: int) -> Json:
        nonlocal nodes, text
        nodes += 1
        if depth > LIMITS["depth"] or nodes > LIMITS["nodes"]:
            raise BoundedJsonError("Input exceeds structural limits.")
        if isinstance(item, str):
            length = utf16_length(item)
            text += length
            if length > LIMITS["string"] or text > LIMITS["totalText"]:
                raise BoundedJsonError("Input exceeds text limits.")
            return item
        if item is None or isinstance(item, bool):
            return item
        if isinstance(item, int):
            if abs(item) > _MAX_SAFE_INTEGER:
                raise BoundedJsonError("Integer exceeds the safe JSON range.")
            return item
        if isinstance(item, float):
            if not math.isfinite(item):
                raise BoundedJsonError("Expected a finite number.")
            if item.is_integer() and abs(item) <= _MAX_SAFE_INTEGER:
                return int(item)
            return item
        if isinstance(item, list):
            if len(item) > LIMITS["array"]:
                raise BoundedJsonError("Invalid array.")
            return [copy(entry, depth + 1) for entry in item]
        if isinstance(item, dict):
            if len(item) > LIMITS["keys"]:
                raise BoundedJsonError("Too many keys.")
            output: dict[str, Json] = {}
            for key, entry in item.items():
                if not isinstance(key, str) or key in _FORBIDDEN_KEYS or utf16_length(key) > LIMITS["string"]:
                    raise BoundedJsonError("Invalid key.")
                text += utf16_length(key)
                if text > LIMITS["totalText"]:
                    raise BoundedJsonError("Input exceeds text limits.")
                output[key] = copy(entry, depth + 1)
            return output
        raise BoundedJsonError("Expected JSON data.")

    return copy(value, 0)


def parse_bounded(raw: bytes | str, max_bytes: int) -> Json:
    """Parse request bytes into bounded JSON, refusing oversized bodies first."""
    data = raw.encode("utf-8") if isinstance(raw, str) else raw
    if len(data) > max_bytes:
        raise BoundedJsonError("Request body exceeds the size limit.")

    def reject_constant(name: str) -> Any:
        raise BoundedJsonError("Non-finite numbers are not JSON.")

    try:
        parsed = json.loads(data.decode("utf-8"), parse_constant=reject_constant)
    # ValueError covers JSONDecodeError and integers past Python's digit limit,
    # which would otherwise escape as an unhandled server error.
    except (UnicodeDecodeError, ValueError, RecursionError) as error:
        raise BoundedJsonError("Malformed JSON.") from error
    return copy_bounded_json(parsed)
