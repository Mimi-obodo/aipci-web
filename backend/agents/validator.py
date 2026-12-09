from __future__ import annotations

from typing import Any

from backend.rules import RuleStore

REQUIRED_KEYS = (
    "topic",
    "question",
    "kind",
    "answer",
    "rule_ids",
    "confidence",
    "status",
)

PAY_AFFECTING_CLASSIFICATIONS = {
    "contractor",
    "self-employed",
    "self employed",
    "freelancer",
    "zzp",
    "director",
    "director_major_shareholder",
}


class Validator:
    """Checks every determination before the gate: schema, citations, confidence
    and the human gate. It never approves a pay change itself. Low confidence
    routes the case to a human instead of blocking it outright."""

    def __init__(self, store: RuleStore, threshold: float = 0.7) -> None:
        self.store = store
        self.threshold = threshold

    def evaluate(
        self,
        determinations: list[dict[str, Any]],
        changes_pay: bool,
        classification: str,
    ) -> dict[str, Any]:
        schema_ok = self._schema_ok(determinations)
        gate_results = [
            {
                "gate": "Gate 1: Schema",
                "outcome": "pass" if schema_ok else "fail",
                "detail": (
                    "Every determination has the required fields."
                    if schema_ok
                    else "A determination is missing required fields or is not a list."
                ),
            }
        ]

        unknown_ids: list[str] = []
        no_rule_questions: list[str] = []
        confidences: list[float] = []

        for determination in determinations if isinstance(determinations, list) else []:
            if not isinstance(determination, dict):
                continue
            if determination.get("status") == "no rule found":
                no_rule_questions.append(str(determination.get("question", "")))
                continue
            for rule_id in determination.get("rule_ids", []) or []:
                if rule_id not in self.store.index:
                    unknown_ids.append(str(rule_id))
            confidence = determination.get("confidence")
            if isinstance(confidence, (int, float)):
                confidences.append(float(confidence))

        citations_ok = not unknown_ids and not no_rule_questions
        if unknown_ids:
            citation_detail = "Unknown rule ids: " + ", ".join(sorted(set(unknown_ids)))
        elif no_rule_questions:
            citation_detail = "No matching rule for: " + "; ".join(no_rule_questions)
        else:
            citation_detail = "Every cited rule resolves to the rule store."
        gate_results.append(
            {
                "gate": "Gate 2: Citations",
                "outcome": "pass" if citations_ok else "fail",
                "detail": citation_detail,
            }
        )

        min_confidence = min(confidences) if confidences else 0.0
        confidence_ok = min_confidence >= self.threshold
        gate_results.append(
            {
                "gate": "Gate 3: Confidence",
                "outcome": "pass" if confidence_ok else "review",
                "detail": (
                    f"Lowest confidence {min_confidence:.2f} against threshold "
                    f"{self.threshold:.2f}. "
                    + (
                        "High enough to proceed to the gate."
                        if confidence_ok
                        else "Too low to proceed without a human."
                    )
                ),
            }
        )

        pay_affecting = bool(changes_pay) or (
            classification.strip().lower() in PAY_AFFECTING_CLASSIFICATIONS
        )
        gate_results.append(
            {
                "gate": "Gate 4: Human gate",
                "outcome": "pending_human" if pay_affecting else "not_required",
                "detail": (
                    "This case changes pay or classification, so a human must approve."
                    if pay_affecting
                    else "This case does not change pay, so no pay gate is required."
                ),
            }
        )

        if not schema_ok:
            status, disposition, label = (
                "blocked_schema",
                "REFUSED",
                "Blocked: malformed determination",
            )
        elif unknown_ids:
            status, disposition, label = (
                "blocked_citation",
                "REFUSED",
                "Blocked: unknown rule citation",
            )
        elif no_rule_questions:
            status, disposition, label = (
                "blocked_no_rule",
                "REFUSED",
                "Blocked: no rule found",
            )
        elif pay_affecting or not confidence_ok:
            status, disposition, label = (
                "ready_for_review",
                "AWAITING_HUMAN_REVIEW",
                "Ready for human review",
            )
        else:
            status, disposition, label = (
                "ready_no_gate",
                "READY",
                "Ready, no pay change",
            )

        return {
            "agent": "Validator",
            "input_from": "Processor.determinations",
            "threshold": self.threshold,
            "confidence": round(min_confidence, 4),
            "pay_affecting": pay_affecting,
            "status": status,
            "status_label": label,
            "disposition": disposition,
            "gate_results": gate_results,
        }

    def _schema_ok(self, determinations: Any) -> bool:
        if not isinstance(determinations, list) or not determinations:
            return False
        for determination in determinations:
            if not isinstance(determination, dict):
                return False
            if any(key not in determination for key in REQUIRED_KEYS):
                return False
            if not isinstance(determination.get("rule_ids"), list):
                return False
            if not isinstance(determination.get("confidence"), (int, float)):
                return False
        return True
