from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from typing import Any, Optional

SCHEMA = """
CREATE TABLE IF NOT EXISTS audit_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    case_id TEXT NOT NULL,
    timestamp TEXT NOT NULL,
    agent TEXT NOT NULL,
    payload_hash TEXT NOT NULL,
    rule_versions TEXT NOT NULL,
    confidence REAL,
    threshold REAL,
    disposition TEXT NOT NULL,
    reviewer TEXT,
    decision TEXT,
    rationale TEXT,
    prev_hash TEXT NOT NULL,
    entry_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS case_trails (
    case_id TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS gate_actions (
    id TEXT PRIMARY KEY,
    case_id TEXT NOT NULL,
    status TEXT NOT NULL,
    pay_affecting INTEGER NOT NULL,
    payload_hash TEXT,
    created_at TEXT NOT NULL,
    reviewer TEXT,
    rationale TEXT,
    decided_at TEXT
);

CREATE TABLE IF NOT EXISTS training_lessons (
    lesson_id TEXT PRIMARY KEY,
    completed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS training_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    case_id TEXT NOT NULL,
    passed INTEGER NOT NULL,
    feedback TEXT NOT NULL,
    checks_answer TEXT NOT NULL,
    escalate_answer TEXT NOT NULL,
    created_at TEXT NOT NULL
);
"""


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def connect(db_path: str) -> sqlite3.Connection:
    conn = sqlite3.connect(db_path, timeout=10)
    conn.row_factory = sqlite3.Row
    return conn


def init_db(db_path: str) -> None:
    conn = connect(db_path)
    try:
        conn.executescript(SCHEMA)
        conn.commit()
    finally:
        conn.close()


def save_case(db_path: str, case_id: str, payload: dict[str, Any]) -> None:
    conn = connect(db_path)
    try:
        conn.execute(
            """
            INSERT INTO case_trails (case_id, payload, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(case_id) DO UPDATE SET
                payload = excluded.payload,
                updated_at = excluded.updated_at
            """,
            (case_id, json.dumps(payload, ensure_ascii=False), now_iso()),
        )
        conn.commit()
    finally:
        conn.close()


def get_case(db_path: str, case_id: str) -> Optional[dict[str, Any]]:
    conn = connect(db_path)
    try:
        row = conn.execute(
            "SELECT payload FROM case_trails WHERE case_id = ?", (case_id,)
        ).fetchone()
    finally:
        conn.close()
    if row is None:
        return None
    return json.loads(row["payload"])
