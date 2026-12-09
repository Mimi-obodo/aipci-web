from __future__ import annotations

import secrets
from typing import Any, Optional

from backend.audit_log import AuditLog
from backend.db import connect, now_iso


class HumanGate:
    """Records a pending action and releases it only when a named human approves
    or rejects. Every decision is written to the append-only audit log."""

    def __init__(self, db_path: str, audit: AuditLog) -> None:
        self.db_path = db_path
        self.audit = audit

    def create(
        self,
        case_id: str,
        pay_affecting: bool,
        payload_hash_value: str,
    ) -> dict[str, Any]:
        action_id = "gate_" + secrets.token_hex(6)
        conn = connect(self.db_path)
        try:
            conn.execute(
                """
                INSERT INTO gate_actions (
                    id, case_id, status, pay_affecting, payload_hash, created_at
                ) VALUES (?, ?, 'pending', ?, ?, ?)
                """,
                (
                    action_id,
                    case_id,
                    int(bool(pay_affecting)),
                    payload_hash_value,
                    now_iso(),
                ),
            )
            conn.commit()
        finally:
            conn.close()
        return self.get(action_id)

    def get(self, action_id: str) -> Optional[dict[str, Any]]:
        conn = connect(self.db_path)
        try:
            row = conn.execute(
                "SELECT * FROM gate_actions WHERE id = ?", (action_id,)
            ).fetchone()
        finally:
            conn.close()
        return self._row_to_dict(row) if row else None

    def get_for_case(self, case_id: str) -> Optional[dict[str, Any]]:
        conn = connect(self.db_path)
        try:
            row = conn.execute(
                """
                SELECT * FROM gate_actions WHERE case_id = ?
                ORDER BY created_at DESC, rowid DESC LIMIT 1
                """,
                (case_id,),
            ).fetchone()
        finally:
            conn.close()
        return self._row_to_dict(row) if row else None

    def approve(
        self, action_id: str, reviewer: str, rationale: str
    ) -> dict[str, Any]:
        return self._decide(action_id, "approved", reviewer, rationale)

    def reject(
        self, action_id: str, reviewer: str, rationale: str
    ) -> dict[str, Any]:
        return self._decide(action_id, "rejected", reviewer, rationale)

    def _decide(
        self, action_id: str, status: str, reviewer: str, rationale: str
    ) -> dict[str, Any]:
        action = self.get(action_id)
        if action is None:
            raise KeyError(action_id)
        if action["status"] != "pending":
            raise ValueError(f"gate action {action_id} is already {action['status']}")

        reviewer = (reviewer or "").strip() or "Unnamed reviewer"
        rationale = (rationale or "").strip()
        decided_at = now_iso()

        conn = connect(self.db_path)
        try:
            cursor = conn.execute(
                """
                UPDATE gate_actions
                SET status = ?, reviewer = ?, rationale = ?, decided_at = ?
                WHERE id = ? AND status = 'pending'
                """,
                (status, reviewer, rationale, decided_at, action_id),
            )
            conn.commit()
            if cursor.rowcount == 0:
                raise ValueError(f"gate action {action_id} is no longer pending")
        finally:
            conn.close()

        self.audit.append(
            case_id=action["case_id"],
            agent="Human gate",
            payload_hash_value=action["payload_hash"] or "",
            rule_versions=(),
            disposition="APPROVED" if status == "approved" else "REJECTED",
            reviewer=reviewer,
            decision=status,
            rationale=rationale,
        )
        return self.get(action_id)

    @staticmethod
    def _row_to_dict(row: Any) -> dict[str, Any]:
        data = dict(row)
        data["pay_affecting"] = bool(data.get("pay_affecting"))
        return data
