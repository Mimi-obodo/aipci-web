from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from typing import Any, Optional

from backend.db import connect, now_iso

GENESIS_PREV_HASH = "0" * 64

HASHED_COLUMNS = (
    "id",
    "case_id",
    "timestamp",
    "agent",
    "payload_hash",
    "rule_versions",
    "confidence",
    "threshold",
    "disposition",
    "reviewer",
    "decision",
    "rationale",
    "prev_hash",
)


def canonical_json(value: Any) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def sha256_hex(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def payload_hash(payload: Any) -> str:
    return sha256_hex(canonical_json(payload))


def compute_entry_hash(entry: dict[str, Any]) -> str:
    body = {name: entry.get(name) for name in HASHED_COLUMNS}
    return sha256_hex(canonical_json(body))


class AuditLog:
    def __init__(self, db_path: str) -> None:
        self.db_path = db_path

    def append(
        self,
        *,
        case_id: str,
        agent: str,
        payload_hash_value: str,
        rule_versions: Any = (),
        confidence: Optional[float] = None,
        threshold: Optional[float] = None,
        disposition: str = "RECORDED",
        reviewer: Optional[str] = None,
        decision: Optional[str] = None,
        rationale: Optional[str] = None,
    ) -> int:
        if not isinstance(rule_versions, str):
            rule_versions = canonical_json(list(rule_versions))

        conn = connect(self.db_path)
        try:
            conn.execute("BEGIN IMMEDIATE")
            max_row = conn.execute(
                "SELECT COALESCE(MAX(id), 0) AS max_id FROM audit_entries"
            ).fetchone()
            next_id = int(max_row["max_id"]) + 1

            last_row = conn.execute(
                "SELECT entry_hash FROM audit_entries ORDER BY id DESC LIMIT 1"
            ).fetchone()
            prev = last_row["entry_hash"] if last_row else GENESIS_PREV_HASH

            entry = {
                "id": next_id,
                "case_id": case_id,
                "timestamp": now_iso(),
                "agent": agent,
                "payload_hash": payload_hash_value,
                "rule_versions": rule_versions,
                "confidence": confidence,
                "threshold": threshold,
                "disposition": disposition,
                "reviewer": reviewer,
                "decision": decision,
                "rationale": rationale,
                "prev_hash": prev,
            }
            entry["entry_hash"] = compute_entry_hash(entry)

            conn.execute(
                """
                INSERT INTO audit_entries (
                    id, case_id, timestamp, agent, payload_hash, rule_versions,
                    confidence, threshold, disposition, reviewer, decision,
                    rationale, prev_hash, entry_hash
                ) VALUES (
                    :id, :case_id, :timestamp, :agent, :payload_hash, :rule_versions,
                    :confidence, :threshold, :disposition, :reviewer, :decision,
                    :rationale, :prev_hash, :entry_hash
                )
                """,
                entry,
            )
            conn.commit()
            return next_id
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def entries_for_case(self, case_id: str) -> list[dict[str, Any]]:
        conn = connect(self.db_path)
        try:
            rows = conn.execute(
                "SELECT * FROM audit_entries WHERE case_id = ? ORDER BY id",
                (case_id,),
            ).fetchall()
        finally:
            conn.close()
        return [dict(row) for row in rows]

    def all_entries(self) -> list[dict[str, Any]]:
        conn = connect(self.db_path)
        try:
            rows = conn.execute("SELECT * FROM audit_entries ORDER BY id").fetchall()
        finally:
            conn.close()
        return [dict(row) for row in rows]

    def verify_chain(self) -> dict[str, Any]:
        entries = self.all_entries()
        previous = GENESIS_PREV_HASH
        for entry in entries:
            if entry["prev_hash"] != previous:
                return {
                    "ok": False,
                    "entries": len(entries),
                    "broken_id": entry["id"],
                    "reason": "prev_hash does not match the previous entry",
                }
            if entry["entry_hash"] != compute_entry_hash(entry):
                return {
                    "ok": False,
                    "entries": len(entries),
                    "broken_id": entry["id"],
                    "reason": "entry_hash does not match the stored content",
                }
            previous = entry["entry_hash"]
        return {
            "ok": True,
            "entries": len(entries),
            "broken_id": None,
            "reason": "hash chain is intact",
        }


def utc_stamp() -> str:
    return datetime.now(timezone.utc).isoformat()
