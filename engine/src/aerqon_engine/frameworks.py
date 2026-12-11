"""Saudi framework references and coverage, mirroring ``src/domain/frameworks.ts``
and ``src/application/framework-coverage.ts``.

Generated from the TypeScript source and checked by the parity contract.
A mapped rule supplies partial technical evidence for a reference. It never
establishes that the control is met, and AERQON does not certify compliance.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any, Final

FRAMEWORK_IDS: Final = ("NCNICC-1:2025", "ECC-2:2024", "CCC-2:2024", "PDPL")
REFERENCE_STATUSES: Final = ("FAILURE_OBSERVED", "EVIDENCE_GAP", "NO_FAILURE_OBSERVED", "NOT_ASSESSED")

FRAMEWORKS: Final[dict[str, dict[str, Any]]] = {
    "NCNICC-1:2025": {
        "frameworkId": "NCNICC-1:2025",
        "name": "Non-CNI Private Sector Entities Cybersecurity Controls",
        "nameAr": "ضوابط الأمن السيبراني لجهات القطاع الخاص من غير البنى التحتية الحساسة",
        "issuer": "National Cybersecurity Authority (NCA)",
        "appliesTo": "Private sector entities that are not critical national infrastructure",
        "appliesToAr": "جهات القطاع الخاص غير المصنفة بنى تحتية حساسة",
        "publishedMainControls": 65
    },
    "ECC-2:2024": {
        "frameworkId": "ECC-2:2024",
        "name": "Essential Cybersecurity Controls",
        "nameAr": "الضوابط الأساسية للأمن السيبراني",
        "issuer": "National Cybersecurity Authority (NCA)",
        "appliesTo": "Government entities, CNI operators and entities serving them",
        "appliesToAr": "الجهات الحكومية ومشغلو البنى التحتية الحساسة ومن يخدمهم",
        "publishedMainControls": 108
    },
    "CCC-2:2024": {
        "frameworkId": "CCC-2:2024",
        "name": "Cloud Cybersecurity Controls (tenant)",
        "nameAr": "ضوابط الأمن السيبراني للحوسبة السحابية (المستأجر)",
        "issuer": "National Cybersecurity Authority (NCA)",
        "appliesTo": "Cloud service tenants within the ECC scope",
        "appliesToAr": "مستأجرو الخدمات السحابية ضمن نطاق الضوابط الأساسية",
        "publishedMainControls": None
    },
    "PDPL": {
        "frameworkId": "PDPL",
        "name": "Personal Data Protection Law",
        "nameAr": "نظام حماية البيانات الشخصية",
        "issuer": "Saudi Data and AI Authority (SDAIA)",
        "appliesTo": "Any entity processing personal data in the Kingdom",
        "appliesToAr": "كل جهة تعالج بيانات شخصية في المملكة",
        "publishedMainControls": None
    }
}

REFERENCES: Final[dict[str, dict[str, Any]]] = {
    "NCNICC-1:2025 2-2-1-3": {
        "referenceId": "NCNICC-1:2025 2-2-1-3",
        "frameworkId": "NCNICC-1:2025",
        "controlId": "2-2-1-3",
        "level": "SUBCONTROL",
        "title": "Authorization by need-to-know, least privilege and segregation of duties",
        "titleAr": "منح الصلاحيات وفق الحاجة إلى المعرفة والحد الأدنى من الصلاحيات وفصل المهام"
    },
    "NCNICC-1:2025 2-5-1-2": {
        "referenceId": "NCNICC-1:2025 2-5-1-2",
        "frameworkId": "NCNICC-1:2025",
        "controlId": "2-5-1-2",
        "level": "SUBCONTROL",
        "title": "Network segmentation",
        "titleAr": "عزل الشبكات وتقسيمها"
    },
    "NCNICC-1:2025 2-5-1-5": {
        "referenceId": "NCNICC-1:2025 2-5-1-5",
        "frameworkId": "NCNICC-1:2025",
        "controlId": "2-5-1-5",
        "level": "SUBCONTROL",
        "title": "Restriction of network ports, protocols and services",
        "titleAr": "تقييد منافذ الشبكة وبروتوكولاتها وخدماتها"
    },
    "NCNICC-1:2025 2-8-1-1": {
        "referenceId": "NCNICC-1:2025 2-8-1-1",
        "frameworkId": "NCNICC-1:2025",
        "controlId": "2-8-1-1",
        "level": "SUBCONTROL",
        "title": "Encryption of data at rest and in transit",
        "titleAr": "تشفير البيانات أثناء التخزين والنقل"
    },
    "ECC-2:2024 2-5": {
        "referenceId": "ECC-2:2024 2-5",
        "frameworkId": "ECC-2:2024",
        "controlId": "2-5",
        "level": "SUBDOMAIN",
        "title": "Networks Security Management",
        "titleAr": "إدارة أمن الشبكات"
    },
    "ECC-2:2024 2-7": {
        "referenceId": "ECC-2:2024 2-7",
        "frameworkId": "ECC-2:2024",
        "controlId": "2-7",
        "level": "SUBDOMAIN",
        "title": "Data and Information Protection",
        "titleAr": "حماية البيانات والمعلومات"
    },
    "ECC-2:2024 2-8": {
        "referenceId": "ECC-2:2024 2-8",
        "frameworkId": "ECC-2:2024",
        "controlId": "2-8",
        "level": "SUBDOMAIN",
        "title": "Cryptography",
        "titleAr": "التشفير"
    },
    "CCC-2:2024 2-4": {
        "referenceId": "CCC-2:2024 2-4",
        "frameworkId": "CCC-2:2024",
        "controlId": "2-4",
        "level": "SUBDOMAIN",
        "title": "Networks Security Management",
        "titleAr": "إدارة أمن الشبكات"
    },
    "CCC-2:2024 2-6": {
        "referenceId": "CCC-2:2024 2-6",
        "frameworkId": "CCC-2:2024",
        "controlId": "2-6",
        "level": "SUBDOMAIN",
        "title": "Data and Information Protection",
        "titleAr": "حماية البيانات والمعلومات"
    },
    "CCC-2:2024 2-7-T-1-1": {
        "referenceId": "CCC-2:2024 2-7-T-1-1",
        "frameworkId": "CCC-2:2024",
        "controlId": "2-7-T-1-1",
        "level": "SUBCONTROL",
        "title": "Strong encryption per the advanced level of NCS-1:2020",
        "titleAr": "التشفير القوي وفق المستوى المتقدم من المعايير الوطنية للتشفير"
    },
    "PDPL Art. 19": {
        "referenceId": "PDPL Art. 19",
        "frameworkId": "PDPL",
        "controlId": "Art. 19",
        "level": "ARTICLE",
        "title": "Organizational, administrative and technical measures to protect personal data",
        "titleAr": "التدابير التنظيمية والإدارية والتقنية لحماية البيانات الشخصية"
    }
}

RULE_MAP: Final[dict[str, list[str]]] = {
    "SG-001": [
        "NCNICC-1:2025 2-5-1-5",
        "ECC-2:2024 2-5",
        "CCC-2:2024 2-4"
    ],
    "SG-002": [
        "NCNICC-1:2025 2-5-1-5",
        "ECC-2:2024 2-5",
        "CCC-2:2024 2-4"
    ],
    "S3-001": [
        "NCNICC-1:2025 2-2-1-3",
        "ECC-2:2024 2-7",
        "CCC-2:2024 2-6",
        "PDPL Art. 19"
    ],
    "S3-002": [
        "NCNICC-1:2025 2-8-1-1",
        "ECC-2:2024 2-8",
        "CCC-2:2024 2-7-T-1-1",
        "PDPL Art. 19"
    ],
    "RDS-001": [
        "NCNICC-1:2025 2-5-1-2",
        "ECC-2:2024 2-5",
        "CCC-2:2024 2-4",
        "PDPL Art. 19"
    ],
    "RDS-002": [
        "NCNICC-1:2025 2-8-1-1",
        "ECC-2:2024 2-8",
        "CCC-2:2024 2-7-T-1-1",
        "PDPL Art. 19"
    ]
}


def framework_coverage(evaluations: Sequence[dict[str, Any]]) -> list[dict[str, Any]]:
    """Per-framework reference statuses. NOT_APPLICABLE is excluded; one FAIL
    gives FAILURE_OBSERVED; any inconclusive state gives EVIDENCE_GAP; only an
    all-PASS reference is NO_FAILURE_OBSERVED (never "met")."""
    rules_by_reference: dict[str, list[str]] = {}
    for rule_id, reference_ids in RULE_MAP.items():
        for reference_id in reference_ids:
            rules_by_reference.setdefault(reference_id, []).append(rule_id)
    applicable = [item for item in evaluations if item["evaluationState"] != "NOT_APPLICABLE"]
    references = []
    for reference in REFERENCES.values():
        rule_ids = sorted(rules_by_reference.get(reference["referenceId"], []))
        mapped = [item for item in applicable if item["ruleId"] in rule_ids]
        passed = sum(item["evaluationState"] == "PASS" for item in mapped)
        failed = sum(item["evaluationState"] == "FAIL" for item in mapped)
        inconclusive = len(mapped) - passed - failed
        status = ("NOT_ASSESSED" if not mapped else "FAILURE_OBSERVED" if failed
                  else "EVIDENCE_GAP" if inconclusive else "NO_FAILURE_OBSERVED")
        references.append({"referenceId": reference["referenceId"], "frameworkId": reference["frameworkId"],
                           "controlId": reference["controlId"], "ruleIds": rule_ids, "pass": passed, "fail": failed,
                           "inconclusive": inconclusive, "status": status})
    result = []
    for framework_id in FRAMEWORK_IDS:
        items = sorted((item for item in references if item["frameworkId"] == framework_id), key=lambda item: item["controlId"])
        result.append({"frameworkId": framework_id,
                       "publishedMainControls": FRAMEWORKS[framework_id]["publishedMainControls"],
                       "referencesMapped": len(items),
                       "statusCounts": {status: sum(item["status"] == status for item in items) for status in REFERENCE_STATUSES},
                       "references": items})
    return result
