"""AERQON evidence engine (Python).

DEMO DATA / SYNTHETIC ENVIRONMENT / NOT CUSTOMER DATA / NO LIVE AWS.
Validation establishes shape, not authenticity. Same contract as the TypeScript
domain, pinned by contracts/parity/cases.json.
"""

from .evaluate import EVALUATION_STATES, EvaluationContextError, evaluate_assessment, evaluate_rule
from .evidence import validate_evidence
from .frameworks import FRAMEWORKS, framework_coverage
from .metrics import MetricsError, compute_metrics
from .rules import RULE_IDS, RULES

__all__ = [
    "EVALUATION_STATES", "FRAMEWORKS", "RULES", "RULE_IDS", "EvaluationContextError", "MetricsError",
    "compute_metrics", "evaluate_assessment", "framework_coverage", "evaluate_rule", "validate_evidence",
]
__version__ = "1.4.0"
