from __future__ import annotations

import uuid
from pathlib import Path
from typing import Any, Optional

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend.agents.issue_analyser import IssueAnalyser, SUPPORTED_JURISDICTIONS
from backend.agents.processor import Processor
from backend.agents.tutor import Tutor
from backend.agents.validator import Validator
from backend.audit_log import AuditLog, payload_hash
from backend.bb import BBChat
from backend.config import Settings, load_settings
from backend.db import get_case, init_db, now_iso, save_case
from backend.gate import HumanGate
from backend.llm import LLMClient
from backend.rules import RuleStore
from backend.v3 import SCENARIOS, RUBRIC, RUBRIC_SCALE, calculate_adoption, calculate_training

_FRONTEND_DIR = Path(__file__).resolve().parents[1] / "frontend"


class CaseRequest(BaseModel):
    anomaly_description: str = Field(default="")
    entity: str = Field(default="AIPCI Netherlands BV")
    period_year: int = Field(default=2026, ge=2000, le=2100)
    period_month: int = Field(default=1, ge=1, le=12)
    worker_classification: str = Field(default="Employee")
    jurisdiction: str = Field(default="Netherlands")
    changes_pay: bool = Field(default=True)


class DecisionRequest(BaseModel):
    reviewer: str = Field(default="Trainee reviewer")
    rationale: str = Field(default="")


class AnswerRequest(BaseModel):
    case_id: str
    checks: str = Field(default="")
    escalate: str = Field(default="")


class BBChatRequest(BaseModel):
    message: str = Field(default="")
    history: list[dict[str, Any]] = Field(default_factory=list)


def create_app(settings: Optional[Settings] = None) -> FastAPI:
    settings = settings or load_settings()
    init_db(settings.db_path)

    store = RuleStore.load(settings.rules_path)
    llm = LLMClient(settings)
    audit = AuditLog(settings.db_path)
    analyser = IssueAnalyser(llm)
    processor = Processor(store, llm)
    validator = Validator(store, settings.confidence_threshold)
    gate = HumanGate(settings.db_path, audit)
    tutor = Tutor(settings.db_path, store)
    bb = BBChat(llm)

    app = FastAPI(
        title="AIPCI",
        description=(
            "AI Payroll Compliance Investigator for ten jurisdictions. "
            "Sample rules only. A human makes every pay decision."
        ),
        version="1.0.0",
    )
    app.state.settings = settings
    app.state.rule_store = store

    def _decorate(trail: dict[str, Any]) -> dict[str, Any]:
        data = dict(trail)
        data["audit"] = audit.entries_for_case(data["case_id"])
        action = gate.get_for_case(data["case_id"])
        if action is not None:
            data["gate_action"] = action
        return data

    def _persist(trail: dict[str, Any]) -> None:
        save_case(
            settings.db_path,
            trail["case_id"],
            {key: value for key, value in trail.items() if key != "audit"},
        )

    @app.get("/api/health")
    def health() -> dict[str, Any]:
        return {
            "status": "ok",
            "offline": settings.offline,
            "model": llm.model,
            "confidence_threshold": settings.confidence_threshold,
            "rule_version": store.version,
            "rule_status": store.status,
            "stage_seconds": settings.stage_seconds,
        }

    @app.get("/api/rules")
    def rules() -> dict[str, Any]:
        return store.public()

    @app.post("/api/cases")
    def create_case(request: CaseRequest) -> dict[str, Any]:
        case_id = "case_" + uuid.uuid4().hex[:10]
        created_at = now_iso()
        jurisdiction = SUPPORTED_JURISDICTIONS.get(
            request.jurisdiction.strip().lower(), request.jurisdiction
        )
        case_input = {
            "anomaly_description": request.anomaly_description,
            "entity": request.entity,
            "period_year": request.period_year,
            "period_month": request.period_month,
            "worker_classification": request.worker_classification,
            "jurisdiction": jurisdiction,
            "changes_pay": request.changes_pay,
        }

        analyser_out = analyser.analyse(
            request.anomaly_description,
            request.worker_classification,
            jurisdiction,
        )
        audit.append(
            case_id=case_id,
            agent="Issue Analyser",
            payload_hash_value=payload_hash(analyser_out),
            rule_versions=store.version,
            disposition="ESCALATED" if analyser_out["status"] == "escalate" else "QUESTIONS_READY",
        )

        trail: dict[str, Any] = {
            "case_id": case_id,
            "created_at": created_at,
            "input": case_input,
            "analyser": analyser_out,
            "processor": None,
            "validator": None,
            "gate_action": None,
            "status": analyser_out["status"],
            "status_label": analyser_out["status_label"],
        }

        if analyser_out["status"] == "escalate":
            _persist(trail)
            return _decorate(trail)

        processor_out = processor.process(analyser_out["questions"], jurisdiction)
        for determination in processor_out["determinations"]:
            audit.append(
                case_id=case_id,
                agent="Processor",
                payload_hash_value=payload_hash(determination),
                rule_versions=store.version,
                confidence=determination.get("confidence"),
                disposition=(
                    "NO_RULE_FOUND"
                    if determination.get("status") == "no rule found"
                    else "DETERMINATION"
                ),
            )

        validator_out = validator.evaluate(
            processor_out["determinations"],
            request.changes_pay,
            request.worker_classification,
        )
        audit.append(
            case_id=case_id,
            agent="Validator",
            payload_hash_value=payload_hash(validator_out),
            rule_versions=store.version,
            confidence=validator_out["confidence"],
            threshold=settings.confidence_threshold,
            disposition=validator_out["disposition"],
        )

        if validator_out["disposition"] == "AWAITING_HUMAN_REVIEW":
            trail["gate_action"] = gate.create(
                case_id,
                validator_out["pay_affecting"],
                payload_hash(
                    {
                        "case_id": case_id,
                        "disposition": validator_out["disposition"],
                        "confidence": validator_out["confidence"],
                    }
                ),
            )

        trail["processor"] = processor_out
        trail["validator"] = validator_out
        trail["status"] = validator_out["status"]
        trail["status_label"] = validator_out["status_label"]
        _persist(trail)
        return _decorate(trail)

    @app.get("/api/cases/{case_id}")
    def read_case(case_id: str) -> dict[str, Any]:
        trail = get_case(settings.db_path, case_id)
        if trail is None:
            raise HTTPException(status_code=404, detail="case not found")
        return _decorate(trail)

    def _decide(action_id: str, status: str, body: Optional[DecisionRequest]) -> dict[str, Any]:
        reviewer = body.reviewer if body else "Trainee reviewer"
        rationale = body.rationale if body else ""
        try:
            if status == "approved":
                action = gate.approve(action_id, reviewer, rationale)
            else:
                action = gate.reject(action_id, reviewer, rationale)
        except KeyError:
            raise HTTPException(status_code=404, detail="gate action not found")
        except ValueError as exc:
            raise HTTPException(status_code=409, detail=str(exc))

        trail = get_case(settings.db_path, action["case_id"])
        if trail is not None:
            trail["gate_action"] = action
            trail["status"] = action["status"]
            trail["status_label"] = (
                "Approved by human" if status == "approved" else "Rejected by human"
            )
            _persist(trail)

        return {
            "gate_action": action,
            "case_id": action["case_id"],
            "status": action["status"],
        }

    @app.post("/api/gate/{action_id}/approve")
    def approve_gate(
        action_id: str, body: Optional[DecisionRequest] = None
    ) -> dict[str, Any]:
        return _decide(action_id, "approved", body)

    @app.post("/api/gate/{action_id}/reject")
    def reject_gate(
        action_id: str, body: Optional[DecisionRequest] = None
    ) -> dict[str, Any]:
        return _decide(action_id, "rejected", body)

    @app.get("/api/log/verify")
    def verify_log() -> dict[str, Any]:
        return audit.verify_chain()

    @app.get("/api/log/entries")
    def log_entries(case_id: Optional[str] = None) -> dict[str, Any]:
        entries = (
            audit.entries_for_case(case_id) if case_id else audit.all_entries()
        )
        return {"entries": entries, "count": len(entries)}

    @app.get("/api/training/lessons")
    def training_lessons() -> dict[str, Any]:
        return tutor.lessons()

    @app.post("/api/training/lessons/{lesson_id}/complete")
    def complete_lesson(lesson_id: str) -> dict[str, Any]:
        try:
            progress = tutor.complete_lesson(lesson_id)
        except KeyError:
            raise HTTPException(status_code=404, detail="lesson not found")
        return {"completed": lesson_id, "progress": progress}

    @app.get("/api/training/next-case")
    def training_next_case() -> dict[str, Any]:
        return tutor.next_case()

    @app.post("/api/training/answer")
    def training_answer(request: AnswerRequest) -> dict[str, Any]:
        try:
            return tutor.answer(request.case_id, request.checks, request.escalate)
        except KeyError:
            raise HTTPException(status_code=404, detail="practice case not found")

    @app.get("/api/training/progress")
    def training_progress() -> dict[str, Any]:
        return tutor.progress()

    @app.get("/api/v3/scenarios")
    @app.get("/api/scenarios")
    def v3_scenarios() -> dict[str, Any]:
        return {
            "version": "v3",
            "source": "synthetic",
            "offline": True,
            "live_payroll_connection": False,
            "scenarios": list(SCENARIOS),
        }

    @app.get("/api/v3/training/rubric")
    @app.get("/api/training/rubric")
    def v3_training_rubric() -> dict[str, Any]:
        return {
            "version": "v3",
            "source": "synthetic",
            "rubric": list(RUBRIC),
            "scale": list(RUBRIC_SCALE),
            "metrics": calculate_training(),
        }

    @app.get("/api/v3/adoption")
    @app.get("/api/adoption")
    def v3_adoption() -> dict[str, Any]:
        return {
            "version": "v3",
            "source": "synthetic",
            "kpis": calculate_adoption(stage_seconds=settings.stage_seconds),
        }

    @app.post("/api/bb/chat")
    def bb_chat(request: BBChatRequest) -> dict[str, Any]:
        return bb.answer(request.message, request.history)

    app.mount("/", StaticFiles(directory=str(_FRONTEND_DIR), html=True), name="frontend")
    return app


app = create_app()
