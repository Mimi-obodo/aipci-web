from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Optional

RULE_CONFIDENCE = {
    "WT-001": 0.95,
    "WT-002": 0.95,
    "WT-003": 0.65,
    "PEN-001": 0.6,
    "GDPR-001": 0.85,
    "GDPR-002": 0.8,
}

ANSWERS = {
    "WT-001": (
        "Wage tax is withheld from gross pay in bands. The first band uses "
        "[bracket rate, to verify]. For this case, confirm the taxable wage first, "
        "then apply the band rate. This prototype does not calculate a final amount."
    ),
    "WT-002": (
        "The payroll tax credit reduces the wage tax that is withheld. The credit is "
        "[credit amount, to verify]. Confirm the worker qualifies before applying it."
    ),
    "WT-003": (
        "The worker classification can change whether wage tax is withheld and at "
        "which rate. Confirm the classification from the contract and the facts before "
        "any change. This is a judgement for a qualified reviewer, not an automatic answer."
    ),
    "PEN-001": (
        "Sector pension contributions are split between the employee and the employer. "
        "The split is [employee share, to verify] and [employer share, to verify]. "
        "Whether the scheme applies is a judgement and needs a human to confirm."
    ),
    "GDPR-001": (
        "Personal data must be minimised. The audit trail stores a hash of the payroll "
        "data and redacted fields, not raw personal data. Keep only what the review needs."
    ),
    "GDPR-002": (
        "An automated decision with a significant effect on a person must involve a human. "
        "A pay-affecting determination stops at the human gate before anything is released."
    ),
}


class RuleStore:
    def __init__(self, data: dict[str, Any]) -> None:
        self.data = data
        self.rules: list[dict[str, Any]] = list(data.get("rules", []))
        self.index: dict[str, dict[str, Any]] = {
            rule["id"]: rule for rule in self.rules
        }
        self.version: str = data.get("version", "unknown")
        self.version_date: str = data.get("version_date", "")
        self.status: str = data.get("status", "illustrative")
        self.jurisdictions: list[str] = list(data.get("jurisdictions", []))

    @classmethod
    def load(cls, path: str) -> "RuleStore":
        raw = json.loads(Path(path).read_text(encoding="utf-8"))
        return cls(raw)

    def get(self, rule_id: str) -> Optional[dict[str, Any]]:
        return self.index.get(rule_id)

    def public(self) -> dict[str, Any]:
        return {
            "version": self.version,
            "version_date": self.version_date,
            "status": self.status,
            "jurisdictions": self.jurisdictions,
            "rules": self.rules,
        }

    def match(
        self,
        topic: str,
        question: str,
        jurisdiction: str | None = None,
        limit: int = 2,
    ) -> list[dict[str, Any]]:
        topic_norm = (topic or "").strip().lower()
        text = (question or "").lower()
        selected = (jurisdiction or "").strip().lower()
        scored: list[tuple[int, int, dict[str, Any]]] = []
        for order, rule in enumerate(self.rules):
            if (rule.get("topic") or "").strip().lower() != topic_norm:
                continue
            rule_jurisdiction = str(rule.get("jurisdiction") or "All").strip().lower()
            if selected and rule_jurisdiction != "all" and rule_jurisdiction != selected:
                continue
            keywords = [str(word).lower() for word in rule.get("keywords", [])]
            score = sum(1 for word in keywords if word and word in text)
            if score > 0:
                scored.append((score, -order, rule))
        scored.sort(key=lambda item: (item[0], item[1]), reverse=True)
        return [rule for _, _, rule in scored[:limit]]
