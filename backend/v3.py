"""Offline-first v3 training and adoption slice.

The fixtures in this module are deliberately synthetic. They provide a stable
demonstration surface without importing payroll data or contacting a provider.
"""

from __future__ import annotations

from typing import Any, Iterable


SCENARIOS: tuple[dict[str, Any], ...] = (
    {
        "id": "S1",
        "title": "Unexpected net-pay change",
        "jurisdiction": "Netherlands",
        "difficulty": "foundational",
        "objective": "Trace the change, cite the rule, and send pay-affecting decisions to a human.",
    },
    {
        "id": "S2",
        "title": "Worker classification change",
        "jurisdiction": "Netherlands",
        "difficulty": "intermediate",
        "objective": "Separate factual checks from a classification judgement before escalation.",
    },
    {
        "id": "S3",
        "title": "Excess payroll retention",
        "jurisdiction": "Netherlands",
        "difficulty": "intermediate",
        "objective": "Minimise identifiers and preserve an auditable, redacted investigation trail.",
    },
)

RUBRIC: tuple[dict[str, Any], ...] = (
    {"id": "R1", "name": "Evidence checks", "weight": 0.35},
    {"id": "R2", "name": "Rule citation", "weight": 0.25},
    {"id": "R3", "name": "Human escalation", "weight": 0.25},
    {"id": "R4", "name": "Data minimisation", "weight": 0.15},
)

RUBRIC_SCALE: tuple[dict[str, Any], ...] = tuple(
    {"score": score, "band": "Underperforming" if score <= 3 else "Developing" if score <= 5 else "Competent" if score <= 7 else "Proficient" if score == 8 else "Advanced" if score == 9 else "Expert"}
    for score in range(1, 11)
)

SYNTHETIC_ATTEMPTS: tuple[dict[str, Any], ...] = (
    {"user_id": "synthetic-01", "scenario_id": "S1", "score": 0.90, "passed": True},
    {"user_id": "synthetic-02", "scenario_id": "S1", "score": 0.80, "passed": True},
    {"user_id": "synthetic-03", "scenario_id": "S2", "score": 0.70, "passed": True},
    {"user_id": "synthetic-04", "scenario_id": "S3", "score": 0.60, "passed": False},
)


def calculate_training(attempts: Iterable[dict[str, Any]] = SYNTHETIC_ATTEMPTS) -> dict[str, Any]:
    rows = list(attempts)
    scores = [float(row["score"]) for row in rows]
    return {
        "attempts": len(rows),
        "passed": sum(bool(row["passed"]) for row in rows),
        "pass_rate": round(sum(bool(row["passed"]) for row in rows) / len(rows), 3) if rows else 0.0,
        "average_score": round(sum(scores) / len(scores), 3) if scores else 0.0,
        "scenario_coverage": len({row["scenario_id"] for row in rows}),
    }


def calculate_adoption(
    attempts: Iterable[dict[str, Any]] = SYNTHETIC_ATTEMPTS,
    *,
    stage_seconds: float = 6.5,
) -> dict[str, Any]:
    rows = list(attempts)
    training = calculate_training(rows)
    users = {row["user_id"] for row in rows}
    kpis = {
        "K1": {"name": "Completion on time", "raw": 0.80, "score": 8.0, "formula": "completed on time / assigned"},
        "K2": {"name": "Assessment quality", "raw": training["average_score"] * 10, "score": training["average_score"] * 10, "formula": "mean of rubric criteria"},
        "K3": {"name": "Active use", "raw": 0.60, "score": 6.0, "formula": "weeks with a synthetic case / weeks"},
        "K4": {"name": "Verification rate", "raw": 0.80, "score": 8.0, "formula": "checklists completed / cases gated"},
        "K5": {"name": "Confidence gain", "raw": 0.50, "score": 5.0, "formula": "post confidence minus pre confidence"},
    }
    return {
        "active_users": len(users),
        "training_pass_rate": training["pass_rate"],
        "average_score": training["average_score"],
        "scenarios_available": len(SCENARIOS),
        "estimated_stage_seconds": round(float(stage_seconds), 2),
        "kpis": kpis,
        "overall_score": round(sum(item["score"] for item in kpis.values()) / len(kpis), 1),
        "offline": True,
        "live_payroll_connection": False,
    }


def snapshot(stage_seconds: float = 6.5) -> dict[str, Any]:
    """Return the complete, JSON-safe v3 payload for API consumers."""
    return {
        "version": "v3",
        "source": "synthetic",
        "offline": True,
        "live_payroll_connection": False,
        "scenarios": list(SCENARIOS),
        "training": {"rubric": list(RUBRIC), "metrics": calculate_training()},
        "adoption": calculate_adoption(stage_seconds=stage_seconds),
    }
