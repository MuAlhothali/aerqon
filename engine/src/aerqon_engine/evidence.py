"""Runtime validation of untrusted evidence objects."""

from __future__ import annotations

from typing import Any, Final

from .jsonsafe import BoundedJsonError, copy_bounded_json, is_timestamp, js_trim

STRING_FIELDS: Final = (
    "evidenceId", "assessmentId", "sourceId", "service", "resourceType", "resourceId",
    "resourceName", "accountPlaceholder", "region", "sourceApi", "observedAt",
)
_ALLOWED: Final = frozenset(
    {*STRING_FIELDS, "observedFields", "expectedFields", "completeness", "retrievalState", "validationState", "limitations"}
)
BOOLEAN_FIELDS: Final = (
    "publicAccessBlockEnabled", "isPublic", "defaultEncryptionEnabled", "publiclyAccessible", "storageEncrypted", "noAddressIngress", "aclPublic",
)
COMPLETENESS: Final = ("COMPLETE", "PARTIAL", "INSUFFICIENT")
RETRIEVAL: Final = ("RETRIEVED", "ACCESS_DENIED", "UNAVAILABLE")

Evidence = dict[str, Any]


def validate_evidence(value: object) -> Evidence | None:
    """Return a validated copy of one evidence object, or ``None`` if it is unsafe.

    Validation establishes shape, never authenticity. The caller-supplied
    ``COMPLETE`` flag alone never establishes PASS: rules check their own fields.
    """
    try:
        data = copy_bounded_json(value)
    except BoundedJsonError:
        return None
    if not isinstance(data, dict) or any(key not in _ALLOWED for key in data):
        return None
    for key in STRING_FIELDS:
        field = data.get(key)
        if not isinstance(field, str) or not js_trim(field):
            return None
    if not is_timestamp(data["observedAt"]):
        return None
    observed = data.get("observedFields")
    if not isinstance(observed, dict):
        return None
    if any(key in observed and not isinstance(observed[key], bool) for key in BOOLEAN_FIELDS):
        return None
    for key in ("expectedFields", "limitations"):
        items = data.get(key)
        if not isinstance(items, list) or not all(isinstance(item, str) and item for item in items):
            return None
    if data.get("completeness") not in COMPLETENESS or data.get("retrievalState") not in RETRIEVAL:
        return None
    if data.get("validationState") != "VALID":
        return None
    return data
