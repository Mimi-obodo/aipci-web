from __future__ import annotations

from typing import Any, Optional

from backend.db import connect, now_iso
from backend.rules import RuleStore

LESSONS: list[dict[str, Any]] = [
    {
        "id": "L1",
        "title": "What wage tax really is",
        "body": (
            "Wage tax is withheld from gross pay in bands. The first band uses the rate "
            "[bracket rate, to verify]. A later band has its own rate. The employer withholds "
            "the tax and pays it to the tax authority on the worker's behalf."
        ),
        "rule_id": "WT-001",
    },
    {
        "id": "L2",
        "title": "Why a citation matters",
        "body": (
            "A determination without a citation is a guess. A citation ties the answer to a "
            "named rule and a version date. If the citation cannot be resolved, the Validator "
            "blocks the case instead of letting it reach the gate."
        ),
        "rule_id": "WT-001",
    },
    {
        "id": "L3",
        "title": "Why a human approves every pay change",
        "body": (
            "A decision with a significant effect on a person must involve a human. A "
            "pay-affecting determination stops at the human gate. The gate is released only "
            "when a named reviewer approves or rejects it, and the decision is written to the log."
        ),
        "rule_id": "GDPR-002",
    },
    {
        "id": "L4",
        "title": "Sector pension contributions",
        "body": (
            "A mandatory sector scheme splits the pension contribution between the employee "
            "and the employer. The split is [employee share, to verify] and "
            "[employer share, to verify]. Whether the scheme applies is a judgement, so a "
            "human confirms it before the gate."
        ),
        "rule_id": "PEN-001",
    },
    {
        "id": "L5",
        "title": "Storing payroll data safely",
        "body": (
            "Personal data must be minimised. The audit trail stores a hash of the payroll "
            "data and redacted fields, not raw values such as BSN or IBAN. Keep only what the "
            "review needs, and for only as long as the rules allow."
        ),
        "rule_id": "GDPR-001",
    },
]

PRACTICE_CASES: list[dict[str, Any]] = [
    {
        "id": "TC-1",
        "title": "Pay increase mid-period",
        "worker": "Synthetic worker A, employed in the Netherlands, full time.",
        "anomaly": (
            "Gross pay rose in the second half of the month after a contract change. "
            "Net pay rose more than expected."
        ),
        "classification": "Employee",
        "jurisdiction": "Netherlands",
        "checks": [
            ["gross", "contract", "raise", "increase"],
            ["wage tax", "loonheffing", "withheld"],
            ["net pay", "credit", "take home", "take-home"],
        ],
        "escalate": [["pension", "contribution"]],
        "rule_id": "WT-001",
        "explanation": (
            "Check gross pay against the contract, check wage tax withholding, then compare "
            "net pay. Flag any pension change for a human."
        ),
    },
    {
        "id": "TC-2",
        "title": "Worker reclassified",
        "worker": "Synthetic worker B, reclassified from employee to contractor.",
        "anomaly": (
            "A worker was reclassified from employee to contractor in the same period. "
            "No wage tax was withheld after the change."
        ),
        "classification": "Contractor",
        "jurisdiction": "Netherlands",
        "checks": [
            ["classification", "contract", "employee", "contractor"],
            ["wage tax", "loonheffing", "withheld"],
        ],
        "escalate": [["human", "review", "escalate", "specialist"]],
        "rule_id": "WT-003",
        "explanation": (
            "Classification changes how wage tax is withheld. Check the contract and the "
            "facts, then escalate the judgement to a specialist."
        ),
    },
    {
        "id": "TC-3",
        "title": "Too much payroll data kept",
        "worker": "Synthetic worker C, employed in the Netherlands.",
        "anomaly": (
            "The payroll log stored full BSN and IBAN values for every worker. The team "
            "wants to keep the values for five years."
        ),
        "classification": "Employee",
        "jurisdiction": "Netherlands",
        "checks": [
            ["personal data", "bsn", "iban", "minimise", "minimize"],
            ["audit", "hash", "redact"],
            ["retention", "keep", "five years", "period"],
        ],
        "escalate": [["gdpr", "privacy", "data protection", "dpo"]],
        "rule_id": "GDPR-001",
        "explanation": (
            "Personal data must be minimised and kept for a limited period. Store a hash, "
            "redact raw values, and involve data protection when in doubt."
        ),
    },
]


class Tutor:
    def __init__(self, db_path: str, store: RuleStore) -> None:
        self.db_path = db_path
        self.store = store

    def lessons(self) -> dict[str, Any]:
        completed = self._completed_lessons()
        return {
            "lessons": [
                {**lesson, "completed": lesson["id"] in completed}
                for lesson in LESSONS
            ],
            "completed": sorted(completed),
        }

    def complete_lesson(self, lesson_id: str) -> dict[str, Any]:
        if lesson_id not in {lesson["id"] for lesson in LESSONS}:
            raise KeyError(lesson_id)
        conn = connect(self.db_path)
        try:
            conn.execute(
                "INSERT OR IGNORE INTO training_lessons (lesson_id, completed_at) VALUES (?, ?)",
                (lesson_id, now_iso()),
            )
            conn.commit()
        finally:
            conn.close()
        return self.progress()

    def next_case(self) -> dict[str, Any]:
        counts = self._case_attempt_counts()
        ordered = sorted(
            PRACTICE_CASES,
            key=lambda case: (counts.get(case["id"], 0), PRACTICE_CASES.index(case)),
        )
        case = ordered[0]
        return {
            "id": case["id"],
            "title": case["title"],
            "worker": case["worker"],
            "anomaly": case["anomaly"],
            "classification": case["classification"],
            "jurisdiction": case["jurisdiction"],
            "attempts": counts.get(case["id"], 0),
        }

    def answer(self, case_id: str, checks: str, escalate: str) -> dict[str, Any]:
        case = self._find_case(case_id)
        if case is None:
            raise KeyError(case_id)

        checks_text = (checks or "").lower()
        escalate_text = (escalate or "").lower()

        right: list[str] = []
        missing: list[str] = []
        for group in case["checks"]:
            if any(keyword in checks_text for keyword in group):
                right.append(group[0])
            else:
                missing.append(group[0])

        escalate_right: list[str] = []
        escalate_missing: list[str] = []
        for group in case["escalate"]:
            if any(keyword in escalate_text for keyword in group):
                escalate_right.append(group[0])
            else:
                escalate_missing.append(group[0])

        passed = not missing and not escalate_missing

        if passed:
            feedback = (
                "Passed. You checked: " + ", ".join(right) + "."
            )
            if escalate_right:
                feedback += " You escalated: " + ", ".join(escalate_right) + "."
        else:
            parts = ["Not yet."]
            if missing:
                parts.append("You still need to check: " + ", ".join(missing) + ".")
            if escalate_missing:
                parts.append(
                    "You still need to escalate: " + ", ".join(escalate_missing) + "."
                )
            feedback = " ".join(parts)

        rule = self.store.get(case["rule_id"]) or {}

        conn = connect(self.db_path)
        try:
            conn.execute(
                """
                INSERT INTO training_results (
                    case_id, passed, feedback, checks_answer, escalate_answer, created_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                """,
                (case_id, int(passed), feedback, checks or "", escalate or "", now_iso()),
            )
            conn.commit()
        finally:
            conn.close()

        return {
            "case_id": case_id,
            "passed": passed,
            "right": right,
            "missing": missing,
            "escalate_right": escalate_right,
            "escalate_missing": escalate_missing,
            "feedback": feedback,
            "explanation": case["explanation"],
            "rule": {
                "id": rule.get("id", case["rule_id"]),
                "text": rule.get("text", ""),
                "source": rule.get("source", ""),
            },
            "progress": self.progress(),
        }

    def progress(self) -> dict[str, Any]:
        lessons_completed = len(self._completed_lessons())
        lessons_total = len(LESSONS)
        cases_attempted, cases_passed = self._case_stats()
        cases_total = len(PRACTICE_CASES)
        denominator = lessons_total + cases_total
        numerator = lessons_completed + min(cases_passed, cases_total)
        percent = round(100 * numerator / denominator) if denominator else 0
        return {
            "lessons_completed": lessons_completed,
            "lessons_total": lessons_total,
            "cases_attempted": cases_attempted,
            "cases_passed": cases_passed,
            "cases_total": cases_total,
            "percent": percent,
        }

    def _completed_lessons(self) -> set[str]:
        conn = connect(self.db_path)
        try:
            rows = conn.execute("SELECT lesson_id FROM training_lessons").fetchall()
        finally:
            conn.close()
        return {row["lesson_id"] for row in rows}

    def _case_attempt_counts(self) -> dict[str, int]:
        conn = connect(self.db_path)
        try:
            rows = conn.execute(
                "SELECT case_id, COUNT(*) AS total FROM training_results GROUP BY case_id"
            ).fetchall()
        finally:
            conn.close()
        return {row["case_id"]: int(row["total"]) for row in rows}

    def _case_stats(self) -> tuple[int, int]:
        conn = connect(self.db_path)
        try:
            row = conn.execute(
                "SELECT COUNT(*) AS attempted, COALESCE(SUM(passed), 0) AS passed "
                "FROM training_results"
            ).fetchone()
        finally:
            conn.close()
        return int(row["attempted"]), int(row["passed"])

    @staticmethod
    def _find_case(case_id: str) -> Optional[dict[str, Any]]:
        for case in PRACTICE_CASES:
            if case["id"] == case_id:
                return case
        return None
